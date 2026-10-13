// El vendedor publica (con foto y con tallas/colores), edita y ve sus ventas.
const { test, expect } = require("@playwright/test");
const path = require("path");
const { api, crearUsuario, conSesion, vigilarErrores, revisarAccesibilidad } = require("../ayudas");

const FOTO = path.join(__dirname, "../fixtures/foto.png");
let vendedor;

test.beforeAll(async () => {
  vendedor = await crearUsuario({ rol: "vendedor", nombre: "Carolina" });
});

async function llenarBasico(page, { nombre, precio, cantidad }) {
  await page.locator("#nombre").fill(nombre);
  await page.locator("#categoria").selectOption({ index: 1 });
  await page.locator("#precio").fill(String(precio));
  if (cantidad !== undefined) await page.locator("#cantidad").fill(String(cantidad));
  await page.locator("#ubicacion").fill("Medellín");
  await page.locator("#descripcion").fill(`${nombre}: producto de prueba publicado desde el navegador.`);
  await page.locator('input[type="file"]').setInputFiles(FOTO);
  await expect(page.getByText("Principal", { exact: true })).toBeVisible(); // la foto ya se procesó
  await page.getByText("Declaro que las fotos son mías").click();
}

test("publica un producto con foto y aparece en Mis productos", async ({ page }) => {
  const errores = vigilarErrores(page);
  await conSesion(page, vendedor.token);
  await page.goto("/publicar");
  await expect(page.getByRole("heading", { name: "Publicar Nuevo Producto" })).toBeVisible();
  await revisarAccesibilidad(page, "publicar producto");
  await llenarBasico(page, { nombre: "Lámpara de escritorio LED", precio: 65000, cantidad: 3 });
  await page.getByRole("button", { name: "Publicar Producto" }).click();
  await expect(page).toHaveURL(/\/mis-productos$/);
  await expect(page.getByText("Lámpara de escritorio LED")).toBeVisible();
  await revisarAccesibilidad(page, "mis productos");
  expect(errores).toEqual([]);
});

test("edita el precio y el cambio queda guardado", async ({ page }) => {
  await conSesion(page, vendedor.token);
  await page.goto("/mis-productos");
  await page.getByRole("button", { name: "Editar" }).first().click();
  await expect(page).toHaveURL(/\/editar-producto\/\d+$/);
  await revisarAccesibilidad(page, "editar producto");
  const id = Number(page.url().split("/").pop());
  await page.locator("#precio").fill("59900");
  await page.getByRole("button", { name: /Guardar Cambios/i }).click();
  await expect(page).toHaveURL(/\/mis-productos$/);
  const { product } = await api(`/products/${id}`);
  expect(product.price).toBe(59900);
});

test("publica con tallas y colores; el comprador debe elegir la combinación", async ({ page, browser }) => {
  await conSesion(page, vendedor.token);
  await page.goto("/publicar");
  await llenarBasico(page, { nombre: "Camiseta deportiva dry-fit", precio: 49000 });
  await page.getByText("Este producto tiene tallas, colores u otras opciones").click();
  await page.getByPlaceholder("S, M, L, XL").fill("S, M");
  await page.getByPlaceholder("Color").fill("Color");
  await page.getByPlaceholder("Negro, Blanco, Azul").fill("Negro, Blanco");
  await page.getByLabel("Unidades de S / Negro").fill("2");
  await page.getByLabel("Unidades de M / Blanco").fill("1");
  await expect(page.getByText("Total: 3 unidades")).toBeVisible();
  await page.getByRole("button", { name: "Publicar Producto" }).click();
  await expect(page).toHaveURL(/\/mis-productos$/);

  // Un comprador abre el producto: elige talla y color antes de agregar.
  const comprador = await crearUsuario({ nombre: "Andrés" });
  const { products } = await api("/products?search=Camiseta%20deportiva");
  const camiseta = products.find((p) => p.name === "Camiseta deportiva dry-fit");
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await conSesion(p2, comprador.token);
  await p2.goto(`/producto/${camiseta.id}`);
  await expect(p2.getByText("Elige talla y color")).toBeVisible();
  await p2.getByRole("button", { name: "Agregar al carrito" }).click();
  await expect(p2.getByText(/Elige talla y color/).last()).toBeVisible();
  await p2.getByRole("button", { name: "M", exact: true }).click();
  await p2.getByRole("button", { name: "Blanco", exact: true }).click();
  await expect(p2.getByText("1 unidad disponible en esta opción")).toBeVisible();
  await revisarAccesibilidad(p2, "producto con variantes");
  const guardado = p2.waitForResponse((r) => r.url().includes("/api/cart/items") && r.request().method() === "PUT");
  await p2.getByRole("button", { name: "Agregar al carrito" }).click();
  expect((await guardado).ok()).toBe(true);
  await p2.goto("/carrito");
  await expect(p2.getByText("Talla: M · Color: Blanco")).toBeVisible();
  await ctx.close();
});

test("Mis ventas: tarifa de envío y exportar a Excel", async ({ page }) => {
  await conSesion(page, vendedor.token);
  await page.goto("/mis-ventas");
  await expect(page.getByRole("heading", { name: "Mis ventas", exact: true })).toBeVisible();
  await revisarAccesibilidad(page, "mis ventas");
  await page.getByRole("button", { name: "Cambiar tarifa" }).click();
  await page.locator("#tarifa-nacional").fill("14000");
  await page.locator("#tarifa-local").fill("6000");
  await page.getByRole("button", { name: "Guardar tarifa" }).click();
  await expect(page.getByText(/Nacional \$14\.000 · En tu ciudad \$6\.000/)).toBeVisible();
  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: /Exportar ventas a Excel/ }).click();
  expect((await descarga).suggestedFilename()).toMatch(/^mis-ventas-mgyj_.*\.csv$/);
});
