// Panel de administración (cada pestaña), registro de acciones y las demás
// pantallas con sesión: billetera, notificaciones, favoritos y estadísticas.
const { test, expect } = require("@playwright/test");
const { crearUsuario, obtenerAdmin, conSesion, vigilarErrores, revisarAccesibilidad } = require("../ayudas");

test("panel admin: todas las pestañas cargan y son accesibles", async ({ page }) => {
  const admin = await obtenerAdmin();
  const errores = vigilarErrores(page);
  await conSesion(page, admin.token);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Panel de administración" })).toBeVisible();
  // Los datos del negocio sin completar solo se le avisan al admin.
  await expect(page.getByText("Faltan datos del negocio")).toBeVisible();
  await revisarAccesibilidad(page, "admin · usuarios");
  for (const pestaña of ["Productos", "Estadísticas", "Finanzas y comisión", "Reclamos", "Cupones", "Retiros", "Devoluciones", "Verificaciones", "Reseñas", "Registro"]) {
    await page.getByRole("button", { name: new RegExp(`^${pestaña}`) }).click();
    await page.waitForTimeout(400);
    await revisarAccesibilidad(page, `admin · ${pestaña}`);
  }
  expect(errores).toEqual([]);
});

test("admin crea un cupón y la acción queda en el registro", async ({ page }) => {
  const admin = await obtenerAdmin();
  await conSesion(page, admin.token);
  await page.goto("/admin");
  await page.getByRole("button", { name: /^Cupones/ }).click();
  await page.getByLabel("Código *").fill("NAVIDAD15");
  await page.getByLabel("Porcentaje (1 a 90) *").fill("15");
  await page.getByRole("button", { name: "Crear cupón" }).click();
  await expect(page.getByRole("status")).toHaveText("Cupón creado.");
  await expect(page.getByRole("cell", { name: "NAVIDAD15" })).toBeVisible();
  await page.getByRole("button", { name: /^Registro/ }).click();
  await expect(page.getByRole("cell", { name: "Crear cupón" }).first()).toBeVisible();
});

test("billetera del vendedor: verificación de identidad antes de retirar", async ({ page }) => {
  const vendedor = await crearUsuario({ rol: "vendedor", nombre: "Mateo" });
  await conSesion(page, vendedor.token);
  await page.goto("/billetera");
  await expect(page.getByRole("heading", { name: "Verifica tu identidad" })).toBeVisible();
  await revisarAccesibilidad(page, "billetera");
  await page.getByRole("button", { name: "Verificar ahora" }).click();
  await revisarAccesibilidad(page, "billetera · formulario de verificación");
});

test("notificaciones, favoritos y estadísticas cargan y son accesibles", async ({ page }) => {
  const vendedor = await crearUsuario({ rol: "vendedor", nombre: "Sara" });
  const errores = vigilarErrores(page);
  await conSesion(page, vendedor.token);
  for (const [ruta, titulo] of [["/notificaciones", "Notificaciones"], ["/favoritos", "Favoritos"], ["/mis-estadisticas", /Estadísticas/]]) {
    await page.goto(ruta);
    await expect(page.getByRole("heading", { name: titulo }).first()).toBeVisible();
    await revisarAccesibilidad(page, ruta);
  }
  expect(errores).toEqual([]);
});
