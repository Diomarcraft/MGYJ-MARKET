// Servidor de las pruebas: deja VACÍA la base de pruebas y arranca la
// tienda en modo producción (start-prod crea la estructura y los catálogos).
const fs = require("fs");
const os = require("os");
const path = require("path");
const mysql = require("mysql2/promise");
const entorno = require("./entorno");

(async () => {
  const { DB } = entorno;
  if (!/^mgyj_e2e/.test(DB.database)) throw new Error("Por seguridad, la base de pruebas debe llamarse mgyj_e2e…");
  const conn = await mysql.createConnection({ host: DB.host, port: DB.port, user: DB.user, password: DB.password });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB.database}\``);
  await conn.query(`CREATE DATABASE \`${DB.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
  fs.rmSync(path.join(os.tmpdir(), "mgyj-e2e"), { recursive: true, force: true });

  Object.assign(process.env, entorno.serverEnv());
  process.chdir(path.join(__dirname, "../backend"));
  require("../backend/scripts/start-prod.js");
})().catch((err) => {
  console.error("No se pudo preparar el servidor de pruebas:", err.message);
  process.exit(1);
});
