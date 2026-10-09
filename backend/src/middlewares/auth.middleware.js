const { verifyToken } = require("../utils/jwt");
const userModel = require("../models/user.model");
const { roleCodeToApp } = require("../utils/roles");

// Requiere JWT válido. Carga el usuario fresco desde la BD en cada
// petición (así un bloqueo o cambio de rol por parte de un admin se
// refleja de inmediato, sin esperar a que expire el token).
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "No autenticado" });

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    return res.status(401).json({ error: "Token inválido o expirado" });
  }
  // El token intermedio de la verificación en dos pasos NO es una sesión.
  if (payload.purpose) return res.status(401).json({ error: "Token inválido o expirado" });

  // Un fallo de la base de datos NO es un token inválido: sale como 500
  // (si saliera 401, el navegador cerraría la sesión del usuario).
  try {
    const row = await userModel.findById(payload.uid);
    if (!row) return res.status(401).json({ error: "Usuario no encontrado" });
    if (!row.is_active) return res.status(403).json({ error: "Cuenta bloqueada" });
    // Token emitido antes del último cambio de contraseña: esa sesión
    // ya no es válida (los tokens viejos, sin "tv", cuentan como versión 0).
    if (Number(payload.tv || 0) !== Number(row.token_version || 0)) {
      return res.status(401).json({ error: "Tu sesión se cerró porque la contraseña de la cuenta cambió. Inicia sesión de nuevo.", code: "SESSION_REVOKED" });
    }

    req.userId = String(row.id);
    const { Sentry } = require("../instrument");
    if (Sentry) Sentry.setUser({ id: req.userId });
    req.userRow = row;
    req.userRole = roleCodeToApp(row.role_code);
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.userRole)) {
      return res.status(403).json({ error: "No tienes permisos para esta acción" });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
