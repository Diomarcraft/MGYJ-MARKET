// Lo que ve una persona sin cuenta: catálogo, producto, login, legales y SEO.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { api, crearUsuario, aceptarCookies, vigilarErrores, revisarAccesibilidad } = require("../ayudas");

const FOTO = "data:image/png;base64," + fs.readFileSync(path.join(__dirname, "../fixtures/foto.png")).toString("base64");
let producto;

test.beforeAll(async () => {
  const vendedor = await crearUsuario({ rol: "vendedor", nombre: "Tienda" });
  const r = await api("/products", {
    method: "POST",
    token: vendedor.token,
    body: {
      name: "Morral impermeable 30L", description: "Morral resistente al agua con compartimento para portátil.",
      price: 89000, stock: 4, category: "otros", images: [FOTO], specifications: [{ label: "Capacidad", value: "30 litros" }],
      location: "Medellín", contentDeclaration: true,
    },
  });
  producto = r.product;
});

test("inicio: catálogo visible, sin errores y accesible", async ({ page }) => {
  const errores = vigilarErrores(page);
  await aceptarCookies(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Compra y vende en toda Colombia/i })).toBeVisible();
  await expect(page.getByText("Morral impermeable 30L").first()).toBeVisible();
  expect(errores).toEqual([]);
  await revisarAccesibilidad(page, "inicio");
});

test("detalle de producto: precio, especificaciones y llamado a iniciar sesión", async ({ page, request }) => {
  const errores = vigilarErrores(page);
  await aceptarCookies(page);
  await page.goto(`/producto/${producto.id}`);
  await expect(page.getByRole("heading", { name: "Morral impermeable 30L" })).toBeVisible();
  await expect(page.getByText("$89.000").first()).toBeVisible();
  await expect(page.getByText("30 litros")).toBeVisible();
  await expect(page.getByRole("button", { name: /Inicia sesión para comprar/i })).toBeVisible();
  expect(errores).toEqual([]);
  await revisarAccesibilidad(page, "detalle de producto");

  // Lo que ven Google y WhatsApp (HTML del servidor, sin JavaScript).
  const html = await (await request.get(`/producto/${producto.id}`)).text();
  expect(html).toContain('property="og:title"');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  expect(ld.offers.price).toBe(89000);
  expect(ld.offers.priceCurrency).toBe("COP");
});

test("login y páginas legales accesibles", async ({ page }) => {
  await aceptarCookies(page);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: /Ingresa a tu cuenta/i })).toBeVisible();
  await revisarAccesibilidad(page, "login");
  await page.goto("/terminos");
  await expect(page.getByRole("heading", { name: /Términos/i }).first()).toBeVisible();
  // Los campos del negocio sin completar no se muestran a los clientes.
  await expect(page.getByText("[Completar")).toHaveCount(0);
  await revisarAccesibilidad(page, "términos");
});

test("rutas privadas sin sesión piden iniciar sesión; robots, sitemap y 404", async ({ page, request }) => {
  await aceptarCookies(page);
  await page.goto("/mis-compras");
  await expect(page.getByRole("heading", { name: /Ingresa a tu cuenta/i })).toBeVisible();
  expect((await request.get("/robots.txt")).status()).toBe(200);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`/producto/${producto.id}`);
  expect(sitemap).toContain("<image:loc>");
  expect((await request.get("/assets/no-existe.js")).status()).toBe(404);
});
