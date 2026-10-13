// Registro de un comprador desde el formulario (3 pasos), como un cliente real.
const { test, expect } = require("@playwright/test");
const { aceptarCookies, vigilarErrores, revisarAccesibilidad, unico } = require("../ayudas");

async function elegir(page, id, opcion) {
  await page.locator(`#${id}`).click();
  await page.getByRole("option", { name: opcion, exact: true }).click();
}

test("un comprador se registra paso a paso y entra a la tienda", async ({ page }) => {
  const errores = vigilarErrores(page);
  const id = unico();
  await aceptarCookies(page);
  await page.goto("/registro");
  await expect(page.getByRole("heading", { name: /Crea tu cuenta nueva/i })).toBeVisible();
  await revisarAccesibilidad(page, "registro (paso 1)");

  // Paso 1: tus datos
  await page.locator("#reg-firstName").fill("Laura");
  await page.locator("#reg-lastName").fill("Gómez Pérez");
  await page.locator("#reg-documentTypeId").click();
  await page.getByRole("option").first().click();
  await page.locator("#reg-documentNumber").fill(`10${Date.now().toString().slice(-8)}`);
  await page.locator("#reg-email").fill(`laura.${id}@e2e.test`);
  await page.locator("#reg-phoneNumber").fill("310 555 1234");
  await page.getByRole("button", { name: "Siguiente" }).click();

  // Paso 2: ubicación
  await elegir(page, "reg-departmentCode", "Antioquia");
  await elegir(page, "reg-cityCode", "Medellín");
  await page.locator("#reg-address").fill("Carrera 43A # 1-50, apto 301");
  await page.getByRole("button", { name: "Siguiente" }).click();

  // Paso 3: cuenta. La política de contraseñas se ve mientras se escribe.
  await page.locator("#reg-username").fill(`laura_${id}`.slice(0, 40));
  await page.locator("#reg-password").fill("12345678");
  await expect(page.getByText("10 caracteres o más")).toBeVisible();
  await page.locator("#reg-password").fill("Rio-Verde-2026");
  await page.locator("#reg-confirmPassword").fill("Rio-Verde-2026");
  await page.locator("#reg-acceptTerms").click();
  await revisarAccesibilidad(page, "registro (paso 3)");

  page.once("dialog", (d) => d.accept()); // "Cuenta creada exitosamente"
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();

  // Ya con sesión: el menú muestra su nombre.
  await expect(page.getByText("Laura").first()).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(errores).toEqual([]);
});
