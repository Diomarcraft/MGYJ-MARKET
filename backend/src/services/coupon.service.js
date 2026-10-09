const pool = require("../config/database");

// ============================================================
// Cupones de descuento (migración 22). Los crea el administrador; el
// descuento lo asume la plataforma (el vendedor cobra su venta completa)
// y solo aplica a pagos en línea.
//
// Un uso cuenta mientras está PENDING (pedido esperando el pago) o USED
// (pagado). Si el pago se rechaza, vence o el pedido se cancela, el uso
// pasa a RELEASED y deja de contar.
// ============================================================

class CouponError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

const normCode = (c) => String(c || "").trim().toUpperCase().replace(/\s+/g, "");
const cop = (n) => `$${Number(n).toLocaleString("es-CO")}`;

function computeDiscount(c, subtotal) {
  let d = c.cpn_type === "PERCENT" ? Math.floor((subtotal * Number(c.cpn_value)) / 100) : Number(c.cpn_value);
  if (c.cpn_max_discount !== null && c.cpn_max_discount !== undefined) d = Math.min(d, Number(c.cpn_max_discount));
  return Math.max(0, Math.min(d, subtotal));
}

/**
 * Valida un cupón para un comprador y un subtotal (productos, sin envío).
 * `conn` puede traer una transacción (el checkout bloquea el cupón).
 * Devuelve { coupon, discount, label }.
 */
async function evaluate(code, userId, subtotal, { conn = pool, lock = false } = {}) {
  const clean = normCode(code);
  if (!/^[A-Z0-9_-]{3,30}$/.test(clean)) throw new CouponError("Ese cupón no existe.");
  const [[c]] = await conn.query(`SELECT * FROM coupons WHERE cpn_code = ? ${lock ? "FOR UPDATE" : ""}`, [clean]);
  if (!c || !c.cpn_is_active) throw new CouponError("Ese cupón no existe o ya no está activo.");
  const now = Date.now();
  if (c.cpn_starts_at && new Date(String(c.cpn_starts_at).replace(" ", "T")).getTime() > now) throw new CouponError("Ese cupón todavía no está vigente.");
  if (c.cpn_ends_at && new Date(String(c.cpn_ends_at).replace(" ", "T")).getTime() < now) throw new CouponError("Ese cupón ya venció.");
  if (subtotal < Number(c.cpn_min_subtotal)) throw new CouponError(`Este cupón aplica a compras desde ${cop(c.cpn_min_subtotal)} en productos.`);
  const [[{ total, mine }]] = await conn.query(
    `SELECT COUNT(*) AS total, SUM(cred_user_id = ?) AS mine FROM coupon_redemptions
     WHERE cred_coupon_id = ? AND cred_status IN ('PENDING','USED')`,
    [userId, c.cpn_id]
  );
  if (c.cpn_max_uses !== null && Number(total) >= Number(c.cpn_max_uses)) throw new CouponError("Este cupón ya se agotó.");
  if (Number(mine || 0) >= Number(c.cpn_max_uses_per_user)) throw new CouponError("Ya usaste este cupón.");
  const discount = computeDiscount(c, subtotal);
  if (discount <= 0) throw new CouponError("Este cupón no aplica a tu compra.");
  const label = c.cpn_type === "PERCENT"
    ? `${c.cpn_value}% de descuento${c.cpn_max_discount ? ` (máx. ${cop(c.cpn_max_discount)})` : ""}`
    : `${cop(c.cpn_value)} de descuento`;
  return { coupon: c, discount, label };
}

async function reserve(conn, { couponId, userId, orderId, amount }) {
  await conn.query(
    `INSERT INTO coupon_redemptions (cred_coupon_id, cred_user_id, cred_order_id, cred_amount) VALUES (?, ?, ?, ?)`,
    [couponId, userId, orderId, amount]
  );
}

async function markUsed(conn, orderId) {
  await conn.query(`UPDATE coupon_redemptions SET cred_status = 'USED' WHERE cred_order_id = ? AND cred_status = 'PENDING'`, [orderId]);
}

// Pago rechazado, vencido, anulado o pedido cancelado: el uso se libera.
async function releaseForOrder(conn, orderId) {
  await conn.query(`UPDATE coupon_redemptions SET cred_status = 'RELEASED' WHERE cred_order_id = ? AND cred_status <> 'RELEASED'`, [orderId]);
}

// ── Administración ─────────────────────────────────────────
function parseCoupon(body = {}) {
  const code = normCode(body.code);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new CouponError("El código debe tener de 3 a 30 letras, números, guion o guion bajo.");
  const type = body.type === "FIXED" ? "FIXED" : body.type === "PERCENT" ? "PERCENT" : null;
  if (!type) throw new CouponError("Elige si el descuento es porcentaje o valor fijo.");
  const value = Number(body.value);
  if (!Number.isInteger(value) || value < 1 || (type === "PERCENT" && value > 90) || value > 5000000) {
    throw new CouponError(type === "PERCENT" ? "El porcentaje debe estar entre 1 y 90." : "El valor debe estar entre $1 y $5.000.000.");
  }
  const int = (v, label, min = 0) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min) throw new CouponError(`${label}: número entero desde ${min}.`);
    return n;
  };
  const date = (v, label) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) throw new CouponError(`${label}: fecha inválida.`);
    return d;
  };
  const startsAt = date(body.startsAt, "Inicio");
  const endsAt = date(body.endsAt, "Fin");
  if (startsAt && endsAt && endsAt <= startsAt) throw new CouponError("La fecha de fin debe ser posterior al inicio.");
  return {
    code, type, value,
    description: String(body.description || "").trim().slice(0, 150) || null,
    minSubtotal: int(body.minSubtotal, "Compra mínima") ?? 0,
    maxDiscount: type === "PERCENT" ? int(body.maxDiscount, "Descuento máximo", 1) : null,
    maxUses: int(body.maxUses, "Usos totales", 1),
    maxUsesPerUser: int(body.maxUsesPerUser, "Usos por persona", 1) ?? 1,
    startsAt, endsAt,
  };
}

async function create(body, adminId) {
  const c = parseCoupon(body);
  try {
    const [r] = await pool.query(
      `INSERT INTO coupons (cpn_code, cpn_description, cpn_type, cpn_value, cpn_min_subtotal, cpn_max_discount,
         cpn_starts_at, cpn_ends_at, cpn_max_uses, cpn_max_uses_per_user, cpn_created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [c.code, c.description, c.type, c.value, c.minSubtotal, c.maxDiscount, c.startsAt, c.endsAt, c.maxUses, c.maxUsesPerUser, adminId]
    );
    return r.insertId;
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") throw new CouponError("Ya existe un cupón con ese código.", 409);
    throw err;
  }
}

async function list() {
  const [rows] = await pool.query(
    `SELECT c.*,
       (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.cred_coupon_id = c.cpn_id AND r.cred_status = 'USED') AS used,
       (SELECT COALESCE(SUM(r.cred_amount), 0) FROM coupon_redemptions r WHERE r.cred_coupon_id = c.cpn_id AND r.cred_status = 'USED') AS discounted
     FROM coupons c ORDER BY c.cpn_id DESC LIMIT 200`
  );
  return rows.map((c) => ({
    id: Number(c.cpn_id), code: c.cpn_code, description: c.cpn_description, type: c.cpn_type, value: Number(c.cpn_value),
    minSubtotal: Number(c.cpn_min_subtotal), maxDiscount: c.cpn_max_discount === null ? null : Number(c.cpn_max_discount),
    startsAt: c.cpn_starts_at, endsAt: c.cpn_ends_at, maxUses: c.cpn_max_uses === null ? null : Number(c.cpn_max_uses),
    maxUsesPerUser: Number(c.cpn_max_uses_per_user), active: !!c.cpn_is_active, used: Number(c.used), discounted: Number(c.discounted),
  }));
}

async function setActive(id, active) {
  const [r] = await pool.query(`UPDATE coupons SET cpn_is_active = ? WHERE cpn_id = ?`, [active ? 1 : 0, id]);
  if (r.affectedRows !== 1) throw new CouponError("Cupón no encontrado.", 404);
}

module.exports = { evaluate, reserve, markUsed, releaseForOrder, create, list, setActive, computeDiscount, CouponError, normCode };
