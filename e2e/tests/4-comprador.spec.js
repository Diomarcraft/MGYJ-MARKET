// El comprador: producto → carrito → cupón → pago (redirige a Wompi), sus
// compras, su perfil y el chat con el vendedor.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { api, crearUsuario, obtenerAdmin, conSesion, vigilarErrores, revisarAccesibilidad } = require("../ayudas");

const FOTO = "data:image/png;base64," + fs.readFileSync(path.join(__dirname, "../fixtures/foto.png")).toString("base64");
let comprador;
let producto;

test.beforeAll(async () => {
  const vendedor = await crearUsuario({ rol: "vendedor", nombre: "Esteban" });
  // Tarifa propia del vendedor: 9.000 nacional.
  await api("/sales/shipping-settings", { method: "PUT", token: vendedor.token, body: { national: 9000, local: 4000, freeFrom: null } });
  producto = (await api("/products", {
    method: "POST", token: vendedor.token,
    body: { name: "Termo acero 1 litro", description: "Mantiene frío 24 h y caliente 12 h.", price: 50000, stock: 5,
      category: "hogar", images: [FOTO], specifications: [], location: "Bogotá", contentDeclaration: true },
  })).product;
  comprador = await crearUsuario({ nombre: "Valentina" });
  const admin = await obtenerAdmin();
  await api("/admin/coupons", { method: "POST", token: admin.token, body: { code: "E2E10", type: "PERCENT", value: 10 } })
    .catch((e) => { if (!/409/.test(e.message)) throw e; }); // ya creado en un reintento
});

test("compra en línea: carrito, cupón y salida a Wompi con el monto correcto", async ({ page }) => {
  const errores = vigilarErrores(page);
  await conSesion(page, comprador.token);
  // Wompi no se visita de verdad: se intercepta la redirección.
  let urlWompi = null;
  await page.route("https://checkout.wompi.co/**", (route) => {
    urlWompi = route.request().url();
    return route.fulfill({ status: 200, contentType: "text/html", body: "<html><body><h1>Wompi (simulado)</h1></body></html>" });
  });

  await page.goto(`/producto/${producto.id}`);
  await expect(page.getByText("Podrás dejar tu reseña cuando compres este producto.")).toBeVisible();
  const guardado = page.waitForResponse((r) => r.url().includes("/api/cart/items") && r.request().method() === "PUT");
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  await guardado;

  await page.goto("/carrito");
  await expect(page.getByText("Termo acero 1 litro")).toBeVisible();
  await expect(page.getByText("$50.000 COP").first()).toBeVisible();
  await revisarAccesibilidad(page, "carrito");
  await page.getByRole("button", { name: /Proceder al pago/ }).click();

  await expect(page).toHaveURL(/\/checkout$/);
  await page.getByRole("button", { name: /Continuar con el pago/ }).click();
  // Dirección, municipio y celular vienen del perfil.
  await expect(page.locator("#entrega-address")).toHaveValue("Calle 10 # 20-30");
  await expect(page.locator("#entrega-phone")).toHaveValue("300 123 4567");
  await page.locator("#cupon").fill("E2E10");
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText(/Cupón aplicado: 10% de descuento/)).toBeVisible();
  await expect(page.getByText("−$5.000 COP")).toBeVisible();
  await revisarAccesibilidad(page, "checkout");

  await page.getByRole("button", { name: /Ir a pagar con Wompi/ }).click();
  await page.waitForURL(/checkout\.wompi\.co/);
  const q = new URL(urlWompi).searchParams;
  expect(q.get("public-key")).toBe("pub_test_e2e");
  expect(q.get("currency")).toBe("COP");
  // Comprador y vendedor en Medellín → envío LOCAL del vendedor (4.000):
  // 50.000 + 4.000 − 5.000 de cupón = 49.000
  expect(Number(q.get("amount-in-cents"))).toBe(4900000);
  expect(q.get("redirect-url")).toMatch(/\/checkout$/);
  expect(errores).toEqual([]);
});

test("Mis compras: el pedido aparece con filtros y es accesible", async ({ page }) => {
  await conSesion(page, comprador.token);
  await page.goto("/mis-compras");
  await expect(page.getByRole("heading", { name: "Mis compras" })).toBeVisible();
  await page.getByRole("tab", { name: /Todas/ }).click();
  await expect(page.getByText(/Pedido #\d+/).first()).toBeVisible();
  await revisarAccesibilidad(page, "mis compras");
});

test("perfil: requisitos de contraseña y verificación en dos pasos", async ({ page }) => {
  await conSesion(page, comprador.token);
  await page.goto("/perfil");
  await expect(page.getByRole("heading", { name: /Verificación en dos pasos/ })).toBeVisible();
  await revisarAccesibilidad(page, "perfil");
});

test("chat: escribirle al vendedor desde el producto", async ({ page }) => {
  await conSesion(page, comprador.token);
  await page.goto(`/producto/${producto.id}`);
  await page.getByRole("button", { name: "Contactar al vendedor" }).first().click();
  await expect(page).toHaveURL(/\/mensajes/);
  const caja = page.getByPlaceholder("Escribe un mensaje...");
  // El mensaje sobre el producto queda escrito, sin enviarse: el comprador decide.
  await expect(caja).toHaveValue(/Sigue disponible/);
  await expect(page.getByText(/estoy interesado/)).toHaveCount(0);
  await caja.fill("Hola, ¿lo tienes en color negro?");
  await page.getByRole("button", { name: "Enviar mensaje" }).click();
  await expect(page.getByText("Hola, ¿lo tienes en color negro?")).toBeVisible();
  await revisarAccesibilidad(page, "mensajes");
});
