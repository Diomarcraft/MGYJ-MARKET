const pool = require("../config/database");
const wompi = require("../config/wompi");

// ============================================================
// Costo de envío por vendedor. Cada vendedor cobra SU envío (es quien
// despacha y le paga a la transportadora):
//   • local: el comprador está en el mismo municipio que el vendedor
//   • nacional: cualquier otro municipio
//   • gratis: si lo que le compran a ese vendedor llega a "gratis desde"
// Sin configuración propia rige la tarifa general (SHIPPING_FLAT_COP y
// SHIPPING_LOCAL_COP del .env). El envío se le paga al vendedor sin
// comisión (ver payment.service → creditShipping).
// ============================================================

const MAX_COP = 300000;

class ShippingError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
    this.expose = true;
  }
}

function defaults() {
  const national = wompi.SHIPPING_FLAT_COP;
  const local = Number.isFinite(Number(process.env.SHIPPING_LOCAL_COP)) && process.env.SHIPPING_LOCAL_COP !== ""
    ? Math.round(Number(process.env.SHIPPING_LOCAL_COP))
    : national;
  return { national, local, freeFrom: null, custom: false };
}

async function getSettings(sellerId, db = pool) {
  const [[row]] = await db.query(`SELECT * FROM seller_shipping WHERE ssh_seller_id = ?`, [sellerId]);
  if (!row) return defaults();
  return {
    national: Number(row.ssh_national_cop),
    local: Number(row.ssh_local_cop),
    freeFrom: row.ssh_free_from_cop === null ? null : Number(row.ssh_free_from_cop),
    custom: true,
  };
}

function money(v, label, { allowEmpty = false } = {}) {
  if (allowEmpty && (v === null || v === undefined || v === "")) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > MAX_COP) throw new ShippingError(`${label}: escribe un valor entre $0 y $${MAX_COP.toLocaleString("es-CO")} (sin decimales).`);
  return n;
}

async function saveSettings(sellerId, body = {}) {
  const national = money(body.national, "Envío nacional");
  const local = money(body.local, "Envío local");
  const freeFrom = money(body.freeFrom, "Envío gratis desde", { allowEmpty: true });
  if (freeFrom !== null && freeFrom === 0) throw new ShippingError("Para envío gratis en todo, pon las tarifas en $0.");
  await pool.query(
    `INSERT INTO seller_shipping (ssh_seller_id, ssh_national_cop, ssh_local_cop, ssh_free_from_cop)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE ssh_national_cop = VALUES(ssh_national_cop), ssh_local_cop = VALUES(ssh_local_cop),
       ssh_free_from_cop = VALUES(ssh_free_from_cop)`,
    [sellerId, national, local, freeFrom]
  );
  return getSettings(sellerId);
}

/**
 * Envío de un carrito. `items`: [{ sellerId, price, quantity, weightKg?, lengthCm?, widthCm?, heightCm? }].
 * Devuelve { total, bySeller: [{ sellerId, amount, rule, subtotal, freeFrom, options, choice }] }
 * rule: LOCAL | NATIONAL | FREE | CARRIER
 *
 * Con Envia.com configurado (envia.service) cada vendedor muestra las
 * tarifas reales de las transportadoras: `options`, y `choice` es la que
 * eligió el comprador (opts.choices[sellerId]) o la más barata. Si Envia
 * no responde, rige la tarifa fija del vendedor como antes.
 */
async function quote(items, buyerCityCode, db = pool, opts = {}) {
  const groups = new Map();
  for (const it of items) {
    const key = String(it.sellerId);
    if (!groups.has(key)) groups.set(key, { subtotal: 0, items: [] });
    const g = groups.get(key);
    g.subtotal += Number(it.price) * Number(it.quantity);
    g.items.push(it);
  }
  const ids = [...groups.keys()];
  const sellers = new Map();
  if (ids.length) {
    const [rows] = await db.query(
      `SELECT user_id, user_city_dane_code, user_address, user_phone_number, user_first_name, user_last_name FROM users WHERE user_id IN (?)`,
      [ids]
    );
    for (const r of rows) sellers.set(String(r.user_id), r);
  }
  const envia = require("./envia.service");
  const choices = opts.choices && typeof opts.choices === "object" ? opts.choices : {};
  const bySeller = [];
  for (const [sellerId, g] of groups) {
    const { subtotal } = g;
    const s = await getSettings(sellerId, db);
    const seller = sellers.get(sellerId) || {};
    const sellerCity = seller.user_city_dane_code || null;
    const local = !!buyerCityCode && sellerCity === String(buyerCityCode);
    let rule = local ? "LOCAL" : "NATIONAL";
    let amount = local ? s.local : s.national;
    let options = [];
    let choice = null;
    if (s.freeFrom !== null && subtotal >= s.freeFrom) {
      rule = "FREE";
      amount = 0;
    } else if (envia.isConfigured() && sellerCity && buyerCityCode) {
      options = await envia.rates({
        origin: {
          name: `${seller.user_first_name || ""} ${seller.user_last_name || ""}`.trim(),
          phone: seller.user_phone_number, street: seller.user_address, cityCode: sellerCity,
        },
        destination: { ...(opts.destination || {}), cityCode: String(buyerCityCode) },
        items: g.items,
        declaredValue: subtotal,
      }, opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : undefined);
      if (options.length) {
        choice = options.find((o) => o.id === choices[sellerId]) || options[0];
        rule = "CARRIER";
        amount = choice.price;
      }
    }
    bySeller.push({ sellerId, amount, rule, subtotal, freeFrom: s.freeFrom, options, choice });
  }
  return { total: bySeller.reduce((sum, x) => sum + x.amount, 0), bySeller };
}

module.exports = { getSettings, saveSettings, quote, defaults, ShippingError, MAX_COP };
