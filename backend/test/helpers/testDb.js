// Base de datos TEMPORAL para las pruebas contra MySQL real.
//
// Al cargarse este archivo se fija la configuración de prueba en
// process.env (antes de que se cargue cualquier módulo de la app), y
// setup() crea "<DB_NAME>_it_<hora>" copiando la ESTRUCTURA de tu base
// (y los catálogos: roles, categorías…), le aplica las migraciones
// aditivas y la devuelve lista. cleanup() la borra. Tu base no se toca.
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
const mysql = require("mysql2/promise");

const RUN = process.env.RUN_DB_TESTS === "1" || process.env.npm_lifecycle_event === "test:db";
const SOURCE_DB = process.env.DB_NAME || "mgyj_market";
const TEST_DB = `${SOURCE_DB}_it_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
const CATALOG_TABLES = ["roles", "categories", "document_types", "sexes", "genders", "platform_settings"];

Object.assign(process.env, {
  DB_NAME: TEST_DB,
  JWT_SECRET: process.env.JWT_SECRET || "secreto-solo-para-pruebas",
  PAYOUT_MODE: "simulated",
  SIMULATED_PAYOUT_RESULT: "APPROVED",
  WALLET_RELEASE_MODE: "delivery",
  WALLET_AUTO_RELEASE_DAYS: "7",
  WITHDRAWAL_MIN_COP: "10000",
  WITHDRAWAL_COOLDOWN_DAYS: "3",
  PAYOUT_ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
  UPLOADS_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "mgyj-it-uploads-")),
  PRIVATE_UPLOADS_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "mgyj-it-private-")),
  RECONCILE_INTERVAL_SECONDS: "0",
  NODE_ENV: "test",
});
// Que las pruebas no usen el SMTP real de tu .env.
for (const key of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_PASS", "FRONTEND_URL", "APP_URL"]) delete process.env[key];

let admin = null;

async function setup() {
  admin = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    charset: "utf8mb4",
  });
  await admin.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  const [tables] = await admin.query(
    `SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
    [SOURCE_DB]
  );
  await admin.query(`USE \`${TEST_DB}\``);
  await admin.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const { name } of tables) {
    const [[row]] = await admin.query(`SHOW CREATE TABLE \`${SOURCE_DB}\`.\`${name}\``);
    await admin.query(row["Create Table"]);
  }
  for (const name of CATALOG_TABLES) {
    if (tables.some((t) => t.name === name)) {
      await admin.query(`INSERT INTO \`${TEST_DB}\`.\`${name}\` SELECT * FROM \`${SOURCE_DB}\`.\`${name}\``);
    }
  }
  await admin.query("SET FOREIGN_KEY_CHECKS = 1");
  // Migraciones aditivas (idempotentes) por si tu base aún no las tiene.
  await require("../../scripts/migrate").run(TEST_DB);
  return TEST_DB;
}

async function cleanup() {
  if (!admin) return;
  await admin.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await admin.end();
  admin = null;
}

module.exports = { RUN, TEST_DB, setup, cleanup, SKIP: !RUN && "pon RUN_DB_TESTS=1 (o usa npm run test:db)" };
