const pool = require("../config/database");

// ============================================================
// Registro de acciones de los administradores (migración 23).
//
// El middleware `auditAdmin` va en el router de /api/admin: cada petición
// que CAMBIA algo (POST/PUT/PATCH/DELETE) y sale bien queda anotada con
// quién, qué, sobre qué, cuándo y desde qué IP. No hay que acordarse de
// registrar cada acción nueva. Nunca se guardan contraseñas ni códigos.
// ============================================================

// Nombre legible de cada acción (método + ruta sin /api/admin).
const ACCIONES = [
  [/^PATCH \/users\/(\d+)\/active$/, "Bloquear o activar usuario", "usuario"],
  [/^PATCH \/users\/(\d+)\/role$/, "Cambiar rol de usuario", "usuario"],
  [/^DELETE \/products\/(\d+)$/, "Eliminar producto", "producto"],
  [/^PATCH \/withdrawals\/(\d+)$/, "Resolver retiro", "retiro"],
  [/^PUT \/settings\/commission$/, "Cambiar comisión", null],
  [/^PATCH \/orders\/(\d+)\/delivered$/, "Marcar pedido entregado", "pedido"],
  [/^PATCH \/claims\/(\d+)$/, "Resolver reclamo", "reclamo"],
  [/^DELETE \/reviews\/(\d+)$/, "Retirar reseña", "reseña"],
  [/^POST \/coupons$/, "Crear cupón", "cupón"],
  [/^PATCH \/coupons\/(\d+)$/, "Activar o desactivar cupón", "cupón"],
  [/^PATCH \/refunds\/(\d+)$/, "Marcar devolución hecha", "devolución"],
  [/^PATCH \/verifications\/(\d+)$/, "Revisar verificación de vendedor", "verificación"],
];

const SENSIBLE = /pass|token|secret|code|signature|otp/i;

function limpiar(body) {
  if (!body || typeof body !== "object") return null;
  const out = {};
  for (const [k, v] of Object.entries(body)) {
    if (SENSIBLE.test(k)) continue;
    if (typeof v === "string") out[k] = v.length > 300 ? `${v.slice(0, 300)}…` : v;
    else if (typeof v === "number" || typeof v === "boolean" || v === null) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

function describir(method, path) {
  const firma = `${method} ${path.replace(/\/+$/, "")}`;
  for (const [re, accion, tipo] of ACCIONES) {
    const m = re.exec(firma);
    if (m) return { accion, tipo, id: m[1] || null };
  }
  return { accion: firma.slice(0, 60), tipo: null, id: null };
}

async function registrar({ adminId, accion, tipo = null, id = null, detalles = null, ip = null }) {
  await pool.query(
    `INSERT INTO admin_audit_log (aud_admin_id, aud_action, aud_target_type, aud_target_id, aud_details, aud_ip)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [adminId, accion.slice(0, 60), tipo, id === null ? null : String(id).slice(0, 40), detalles ? JSON.stringify(detalles) : null, ip]
  );
}

// Middleware para el router de administración.
function auditAdmin(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const body = limpiar(req.body);
  res.on("finish", () => {
    if (res.statusCode >= 400 || !req.userId) return;
    const { accion, tipo, id } = describir(req.method, req.path);
    registrar({ adminId: req.userId, accion, tipo, id, detalles: body, ip: req.ip }).catch((err) => {
      console.error("No se pudo guardar el registro de auditoría:", err.message);
    });
  });
  next();
}

async function listar({ limit = 100, before = null } = {}) {
  const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const params = [];
  let where = "";
  if (before) { where = "WHERE a.aud_id < ?"; params.push(Number(before)); }
  const [rows] = await pool.query(
    `SELECT a.*, u.user_email AS email, CONCAT(u.user_first_name, ' ', u.user_last_name) AS nombre
     FROM admin_audit_log a LEFT JOIN users u ON u.user_id = a.aud_admin_id
     ${where} ORDER BY a.aud_id DESC LIMIT ?`,
    [...params, lim]
  );
  return rows.map((r) => {
    let detalles = null;
    try { detalles = r.aud_details ? JSON.parse(r.aud_details) : null; } catch { detalles = null; }
    return {
      id: Number(r.aud_id), adminId: String(r.aud_admin_id), admin: r.nombre || r.email || `#${r.aud_admin_id}`,
      accion: r.aud_action, tipo: r.aud_target_type, objetivo: r.aud_target_id, detalles, ip: r.aud_ip, fecha: r.aud_created_at,
    };
  });
}

module.exports = { auditAdmin, registrar, listar, describir, limpiar };
