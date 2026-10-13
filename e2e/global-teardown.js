// Al terminar: se borra la base de pruebas (en GitHub se deja, el contenedor se destruye igual).
const mysql = require("mysql2/promise");
const { DB } = require("./entorno");

module.exports = async () => {
  if (process.env.E2E_CONSERVAR_BASE === "1") return;
  const conn = await mysql.createConnection({ host: DB.host, port: DB.port, user: DB.user, password: DB.password });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB.database}\``);
  await conn.end();
};
