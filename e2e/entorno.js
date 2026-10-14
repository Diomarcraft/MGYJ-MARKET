// Configuración compartida de las pruebas de navegador.
// Usa una base de datos PROPIA (se crea vacía y se borra al final): tu base
// de desarrollo no se toca. Credenciales de MySQL: backend/.env o variables
// de entorno (en GitHub Actions).
const path = require("path");
const os = require("os");
require("dotenv").config({ path: path.join(__dirname, "../backend/.env") });

const PORT = Number(process.env.E2E_PORT || 4130);

module.exports = {
  PORT,
  BASE_URL: `http://127.0.0.1:${PORT}`,
  DB: {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.E2E_DB_NAME || "mgyj_e2e_navegador",
  },
  ADMIN_EMAIL: "admin@e2e.test",
  CLAVE: "Barco.Azul.77",
  // Variables del servidor de prueba: modo producción (como el real), sin
  // correos reales y con llaves de Wompi de mentira (sandbox).
  serverEnv() {
    const tmp = path.join(os.tmpdir(), "mgyj-e2e");
    return {
      NODE_ENV: "production",
      PORT: String(PORT),
      DB_HOST: this.DB.host,
      DB_PORT: String(this.DB.port),
      DB_USER: this.DB.user,
      DB_PASSWORD: this.DB.password,
      DB_NAME: this.DB.database,
      JWT_SECRET: process.env.JWT_SECRET || "secreto-de-pruebas-de-navegador-0123456789abcdef",
      PAYOUT_ENCRYPTION_KEY: "a".repeat(64),
      FRONTEND_URL: `http://127.0.0.1:${PORT}`,
      CORS_ORIGIN: `http://127.0.0.1:${PORT}`,
      INITIAL_ADMIN_EMAIL: this.ADMIN_EMAIL,
      ADMIN_REQUIRE_2FA: "false",
      SMTP_HOST: "",
      WOMPI_ENV: "sandbox",
      WOMPI_PUBLIC_KEY: "pub_test_e2e",
      WOMPI_PRIVATE_KEY: "prv_test_e2e",
      WOMPI_INTEGRITY_SECRET: "test_integrity_e2e",
      WOMPI_EVENTS_SECRET: "test_events_e2e",
      PAYOUT_MODE: "simulated",
      // Las pruebas crean decenas de cuentas desde la misma IP; con los límites
      // reales (10 registros por hora) chocaban con 429. En producción siguen activos.
      RATE_LIMIT_DISABLED: "true",
      RECONCILE_INTERVAL_SECONDS: "0",
      UPLOADS_DIR: path.join(tmp, "uploads"),
      PRIVATE_UPLOADS_DIR: path.join(tmp, "private"),
      BACKUP_DIR: path.join(tmp, "backups"),
      SENTRY_DSN: "",
      WHATSAPP_TOKEN: "",
    };
  },
};
