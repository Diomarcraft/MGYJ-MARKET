// Pruebas de navegador de MGYJ MARKET.
//   cd e2e && npm test            (sin ventana)
//   cd e2e && npm run test:ver    (viendo el navegador)
// Antes: compila el frontend (cd figma_frontend && npm run build).
const { defineConfig } = require("@playwright/test");
const path = require("path");
const entorno = require("./entorno");

module.exports = defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // los flujos comparten la base de prueba y van en orden
  retries: process.env.CI ? 1 : 0,
  // "github": cada falla aparece también como anotación en el PR (sin abrir el registro).
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : [["list"]],
  globalSetup: require.resolve("./global-setup"),
  globalTeardown: require.resolve("./global-teardown"),
  use: {
    baseURL: entorno.BASE_URL,
    locale: "es-CO",
    timezoneId: "America/Bogota",
    viewport: { width: 1366, height: 800 },
    reducedMotion: "reduce", // sin animaciones: revisiones de accesibilidad estables
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    // En tu PC se usa Microsoft Edge (ya instalado); en GitHub, Chromium.
    channel: process.env.CI ? undefined : "msedge",
  },
  projects: [
    { name: "escritorio" },
    // La mayoría compra desde el celular: visitante y compra también en 390 px.
    {
      name: "celular",
      testMatch: /(1-visitante|4-comprador)\.spec\.js$/,
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: "node servidor.js",
    cwd: __dirname,
    url: `${entorno.BASE_URL}/api/health`,
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
