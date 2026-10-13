// Genera database/esquema_actual.sql: la ESTRUCTURA completa de tu base
// (tablas y vistas) + los catálogos (roles, categorías, tipos de
// documento…), sin ningún dato de usuarios, productos ni pedidos.
//
//   npm run db:schema-snapshot
//
// Sirve para:
//  • el CI de GitHub (crea la base de pruebas desde aquí),
//  • crear la base de un compañero nuevo en un solo paso:
//      mysql -u root -p -e "CREATE DATABASE mgyj_market_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
//      mysql -u root -p mgyj_market_db < backend/database/esquema_actual.sql
// Vuelve a generarlo (y súbelo a git) cada vez que agregues una migración.
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
require("../src/config/dbEnv");
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

const CATALOG_TABLES = ["roles", "permissions", "roles_permissions", "categories", "document_types", "sexes", "genders"];
const OUT = path.join(__dirname, "../database/esquema_actual.sql");

(async () => {
  const db = process.env.DB_NAME || "mgyj_market_db";
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: db,
    charset: "utf8mb4",
    dateStrings: true,
  });
  const out = [
    "-- ============================================================",
    "-- MGYJ MARKET: estructura completa + catálogos (SIN datos de usuarios).",
    "-- Generado con: cd backend && npm run db:schema-snapshot",
    "-- No lo edites a mano: crea una migración y vuelve a generarlo.",
    "-- ============================================================",
    "SET NAMES utf8mb4;",
    "SET FOREIGN_KEY_CHECKS = 0;",
    "",
  ];
  const [objs] = await conn.query(
    "SELECT table_name AS name, table_type AS type FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name",
    [db]
  );
  for (const { name } of objs.filter((o) => o.type === "BASE TABLE")) {
    const [[row]] = await conn.query(`SHOW CREATE TABLE \`${name}\``);
    out.push(`DROP TABLE IF EXISTS \`${name}\`;`, row["Create Table"].replace(/\sAUTO_INCREMENT=\d+/, "") + ";", "");
    if (CATALOG_TABLES.includes(name)) {
      const [rows] = await conn.query(`SELECT * FROM \`${name}\``);
      if (rows.length) {
        const values = rows.map((r) => `(${Object.values(r).map((v) => conn.escape(v)).join(", ")})`);
        out.push(`INSERT INTO \`${name}\` VALUES\n${values.join(",\n")};`, "");
      }
    }
  }
  for (const { name } of objs.filter((o) => o.type === "VIEW")) {
    const [[row]] = await conn.query(`SHOW CREATE VIEW \`${name}\``);
    const sql = row["Create View"].replace(/DEFINER=`[^`]+`@`[^`]+`\s*/g, "").replace(/SQL SECURITY DEFINER\s*/g, "").split(`\`${db}\`.`).join("");
    out.push(`DROP VIEW IF EXISTS \`${name}\`;`, sql + ";", "");
  }
  out.push("SET FOREIGN_KEY_CHECKS = 1;", "");
  fs.writeFileSync(OUT, out.join("\n"));
  await conn.end();
  console.log(`✅ ${path.relative(process.cwd(), OUT)}: ${objs.length} tablas/vistas, catálogos incluidos.`);
})().catch((err) => {
  console.error("❌", err.message);
  process.exit(1);
});
