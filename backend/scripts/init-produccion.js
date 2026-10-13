// Crea una base de datos LIMPIA para producción a partir de la tuya de
// desarrollo: copia la ESTRUCTURA (tablas y vistas) y solo los catálogos
// (roles, permisos, categorías, tipos de documento…). No copia usuarios,
// productos, pedidos, mensajes ni nada de las pruebas. Después crea la
// cuenta de administrador con una contraseña aleatoria que se muestra
// UNA sola vez.
//
//   npm run db:init-produccion -- <base_nueva> <correo_admin> "<Nombre Apellido>"
//
// No modifica la base de origen (DB_NAME). Si la base nueva ya tiene
// tablas, se detiene.
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
require("../src/config/dbEnv");
const crypto = require("crypto");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

const CATALOG_TABLES = ["roles", "permissions", "roles_permissions", "categories", "document_types", "sexes", "genders"];

(async () => {
  const [target, email, fullName] = process.argv.slice(2);
  if (!target || !email || !fullName) {
    console.log('Uso: npm run db:init-produccion -- <base_nueva> <correo_admin> "<Nombre Apellido>"');
    process.exit(1);
  }
  const source = process.env.DB_NAME || "mgyj_market_db";
  if (!/^[A-Za-z0-9_]+$/.test(target)) throw new Error("Nombre de base inválido (solo letras, números y _).");
  if (target === source) throw new Error("La base nueva no puede ser la misma de desarrollo.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Correo inválido.");

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    charset: "utf8mb4",
    multipleStatements: true,
  });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${target}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?", [target]);
    if (n > 0) throw new Error(`La base "${target}" ya tiene ${n} tablas. Usa un nombre nuevo.`);

    const [objs] = await conn.query(
      "SELECT table_name AS name, table_type AS type FROM information_schema.tables WHERE table_schema = ? ORDER BY table_type, table_name",
      [source]
    );
    await conn.query(`USE \`${target}\``);
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const { name, type } of objs.filter((o) => o.type === "BASE TABLE")) {
      const [[row]] = await conn.query(`SHOW CREATE TABLE \`${source}\`.\`${name}\``);
      // Los contadores AUTO_INCREMENT arrancan de nuevo.
      await conn.query(row["Create Table"].replace(/\sAUTO_INCREMENT=\d+/, ""));
      if (CATALOG_TABLES.includes(name)) {
        await conn.query(`INSERT INTO \`${name}\` SELECT * FROM \`${source}\`.\`${name}\``);
      }
    }
    // Vistas: se reescriben para apuntar a la base nueva y sin DEFINER.
    for (const { name } of objs.filter((o) => o.type === "VIEW")) {
      const [[row]] = await conn.query(`SHOW CREATE VIEW \`${source}\`.\`${name}\``);
      const sql = row["Create View"]
        .replace(/DEFINER=`[^`]+`@`[^`]+`\s*/g, "")
        .split(`\`${source}\`.`).join("");
      await conn.query(sql);
    }
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  } finally {
    await conn.end();
  }

  // Migraciones aditivas (por si la base de origen no las tenía todas).
  await require("./migrate").run(target);

  // Administrador inicial.
  process.env.DB_NAME = target;
  const userModel = require("../src/models/user.model");
  const pool = require("../src/config/database");
  const password = crypto.randomBytes(12).toString("base64url") + "-A1";
  const parts = String(fullName).trim().split(/\s+/);
  await userModel.createUserTx({
    firstName: parts[0], lastName: parts.slice(1).join(" ") || "-", email: email.toLowerCase(), phone: null,
    passwordHash: await bcrypt.hash(password, 10), appRole: "admin", username: email.toLowerCase(),
  });
  await pool.end();

  console.log(`\n✅ Base "${target}" lista: estructura + catálogos, sin datos de prueba.`);
  console.log(`   Administrador: ${email}`);
  console.log(`   Contraseña temporal (se muestra UNA vez): ${password}`);
  console.log("   Entra, cámbiala en tu perfil y activa la verificación en dos pasos.\n");
})().catch((err) => {
  console.error("❌", err.message);
  process.exit(1);
});
