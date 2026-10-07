// La tabla `roles` guarda códigos en inglés (BUYER/SELLER/ADMIN).
// El frontend de Figma trabaja con "comprador" | "vendedor" | "admin".
// Estas funciones traducen en ambos sentidos.

const CODE_TO_APP = {
  BUYER: "comprador",
  SELLER: "vendedor",
  ADMIN: "admin",
};

const APP_TO_CODE = {
  comprador: "BUYER",
  vendedor: "SELLER",
  admin: "ADMIN",
};

function roleCodeToApp(code) {
  return CODE_TO_APP[code] || "comprador";
}

function appRoleToCode(appRole) {
  return APP_TO_CODE[appRole] || "BUYER";
}

// ¿El usuario tiene el rol de administrador? `db` es el pool o una
// conexión con transacción abierta.
async function isAdminUser(db, userId) {
  const [rows] = await db.query(
    `SELECT 1 FROM users_roles ur JOIN roles r ON r.role_id = ur.role_id
     WHERE ur.user_id = ? AND r.role_code = 'ADMIN' LIMIT 1`,
    [userId]
  );
  return rows.length > 0;
}

module.exports = { roleCodeToApp, appRoleToCode, isAdminUser };
