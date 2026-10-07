// Libro contable de la billetera del vendedor.
//
// Regla de oro: los saldos de seller_wallets SOLO cambian a través de
// applyMovement(), siempre dentro de una transacción de MySQL con la
// fila de la billetera bloqueada (SELECT ... FOR UPDATE), y cada cambio
// deja un registro inmutable en wallet_transactions con una llave de
// idempotencia única. Si el mismo evento llega dos veces (Wompi
// reintenta webhooks), el segundo intento encuentra la llave y no hace
// nada. No existe ningún endpoint que permita a un usuario escribir un
// saldo: todo nace de pagos confirmados o retiros.

const BUCKET_COLUMNS = {
  AVAILABLE: "wal_available_balance",
  PENDING: "wal_pending_balance",
  PROCESSING: "wal_processing_balance",
};

class LedgerError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.status = 409;
    this.expose = true;
  }
}

// Crea la billetera si no existe y la devuelve BLOQUEADA hasta el
// commit/rollback de `conn`.
async function lockWallet(conn, userId) {
  await conn.query(
    `INSERT INTO seller_wallets (wal_user_id) VALUES (?)
     ON DUPLICATE KEY UPDATE wal_user_id = wal_user_id`,
    [userId]
  );
  const [rows] = await conn.query(`SELECT * FROM seller_wallets WHERE wal_user_id = ? FOR UPDATE`, [userId]);
  return rows[0];
}

async function movementExists(conn, idempotencyKey) {
  const [rows] = await conn.query(
    `SELECT wtx_id FROM wallet_transactions WHERE wtx_idempotency_key = ? LIMIT 1`,
    [idempotencyKey]
  );
  return rows.length > 0;
}

/**
 * Aplica un movimiento a una billetera ya bloqueada.
 * @param conn         conexión con transacción abierta
 * @param wallet       fila devuelta por lockWallet (se actualiza en memoria)
 * @param movement     {
 *   type, description, idempotencyKey,
 *   deltas: { AVAILABLE?, PENDING?, PROCESSING? }   (enteros COP, con signo)
 *   totals: { withdrawn?, salesGross?, commission?, net? } (acumulados)
 *   saleId?, withdrawalId?, allowNegativeAvailable?
 * }
 * @returns true si se aplicó, false si ya existía (idempotente)
 */
async function applyMovement(conn, wallet, movement) {
  if (await movementExists(conn, movement.idempotencyKey)) return false;

  const deltas = movement.deltas || {};
  const totals = movement.totals || {};
  const next = {
    AVAILABLE: Number(wallet.wal_available_balance) + (deltas.AVAILABLE || 0),
    PENDING: Number(wallet.wal_pending_balance) + (deltas.PENDING || 0),
    PROCESSING: Number(wallet.wal_processing_balance) + (deltas.PROCESSING || 0),
  };

  for (const [bucket, value] of Object.entries(next)) {
    if (!Number.isSafeInteger(value)) throw new Error(`Saldo inválido en ${bucket}.`);
    const negativeAllowed = bucket === "AVAILABLE" && movement.allowNegativeAvailable;
    // Solo se rechaza un movimiento que BAJA un saldo por debajo de cero.
    // Un saldo que ya era negativo (deuda por comisiones de contraentrega o
    // reversos) no debe impedir otros movimientos, como acreditar una venta.
    const decreases = (deltas[bucket] || 0) < 0;
    if (value < 0 && decreases && !negativeAllowed) {
      throw new LedgerError("Saldo insuficiente para este movimiento.", "INSUFFICIENT_FUNDS");
    }
  }

  await conn.query(
    `UPDATE seller_wallets SET
       wal_available_balance = ?, wal_pending_balance = ?, wal_processing_balance = ?,
       wal_withdrawn_total = wal_withdrawn_total + ?,
       wal_sales_gross_total = wal_sales_gross_total + ?,
       wal_commission_total = wal_commission_total + ?,
       wal_net_total = wal_net_total + ?
     WHERE wal_id = ?`,
    [
      next.AVAILABLE, next.PENDING, next.PROCESSING,
      totals.withdrawn || 0, totals.salesGross || 0, totals.commission || 0, totals.net || 0,
      wallet.wal_id,
    ]
  );

  // El "bucket" principal es el primero con cambio distinto de cero.
  const mainBucket = Object.keys(BUCKET_COLUMNS).find((b) => (deltas[b] || 0) !== 0) || "AVAILABLE";

  await conn.query(
    `INSERT INTO wallet_transactions
       (wtx_wallet_id, wtx_type, wtx_bucket, wtx_amount, wtx_available_after, wtx_pending_after,
        wtx_processing_after, wtx_sale_id, wtx_withdrawal_id, wtx_idempotency_key, wtx_description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      wallet.wal_id, movement.type, mainBucket, deltas[mainBucket] || 0,
      next.AVAILABLE, next.PENDING, next.PROCESSING,
      movement.saleId || null, movement.withdrawalId || null,
      movement.idempotencyKey, String(movement.description).slice(0, 255),
    ]
  );

  wallet.wal_available_balance = next.AVAILABLE;
  wallet.wal_pending_balance = next.PENDING;
  wallet.wal_processing_balance = next.PROCESSING;
  return true;
}

// Mueve a "disponible" las ventas cuyo periodo de retención ya venció.
// Se llama al consultar la billetera y antes de un retiro (no hace falta
// un cron para que el saldo esté correcto cuando el vendedor lo mira).
async function releaseMaturedSales(pool, sellerId) {
  const conn = await pool.getConnection();
  let releasedCount = 0;
  try {
    await conn.beginTransaction();
    const wallet = await lockWallet(conn, sellerId);
    // El administrador no espera el plazo de liberación (solo los reclamos lo frenan).
    const noWait = await require("../utils/roles").isAdminUser(conn, sellerId);
    const [sales] = await conn.query(
      `SELECT s.sale_id, s.sale_net_amount FROM seller_sales s
       WHERE s.sale_seller_id = ? AND s.sale_status = 'PENDING_RELEASE' AND (? = 1 OR s.sale_available_at <= NOW(6))
         -- un pedido con reclamo abierto no libera su dinero (migración 09)
         AND NOT EXISTS (SELECT 1 FROM order_claims c WHERE c.clm_order_id = s.sale_order_id AND c.clm_status = 'OPEN')
       FOR UPDATE`,
      [sellerId, noWait ? 1 : 0]
    );
    for (const sale of sales) {
      const net = Number(sale.sale_net_amount);
      await applyMovement(conn, wallet, {
        type: "SALE_RELEASE",
        idempotencyKey: `SALE_RELEASE:${sale.sale_id}`,
        description: `Venta #${sale.sale_id} disponible para retiro`,
        deltas: { PENDING: -net, AVAILABLE: net },
        saleId: sale.sale_id,
      });
      await conn.query(`UPDATE seller_sales SET sale_status = 'AVAILABLE' WHERE sale_id = ?`, [sale.sale_id]);
    }
    releasedCount = sales.length;
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  // Ventas contraentrega cuyo plazo venció sin confirmación de entrega.
  const cod = await settleMaturedCodSales(pool, sellerId);
  return releasedCount + cod;
}

// Libera las ventas pendientes de un pedido (entrega confirmada).
// `conn` trae la transacción abierta con la orden ya bloqueada. Usa la
// misma llave de idempotencia que la liberación por tiempo, así una
// venta nunca se libera dos veces.
async function releaseOrderSales(conn, orderId) {
  const [sales] = await conn.query(
    `SELECT sale_id, sale_seller_id, sale_net_amount FROM seller_sales
     WHERE sale_order_id = ? AND sale_status = 'PENDING_RELEASE' ORDER BY sale_seller_id, sale_id`,
    [orderId]
  );
  // Billeteras en orden de id de vendedor (evita interbloqueos).
  const wallets = {};
  for (const sellerId of [...new Set(sales.map((s) => Number(s.sale_seller_id)))].sort((a, b) => a - b)) {
    wallets[sellerId] = await lockWallet(conn, sellerId);
  }
  const released = [];
  for (const sale of sales) {
    // Se relee con la billetera bloqueada: releaseMaturedSales pudo adelantarse.
    const [fresh] = await conn.query(`SELECT sale_status FROM seller_sales WHERE sale_id = ? FOR UPDATE`, [sale.sale_id]);
    if (fresh[0]?.sale_status !== "PENDING_RELEASE") continue;
    const net = Number(sale.sale_net_amount);
    await applyMovement(conn, wallets[Number(sale.sale_seller_id)], {
      type: "SALE_RELEASE",
      idempotencyKey: `SALE_RELEASE:${sale.sale_id}`,
      description: `Entrega confirmada del pedido #${orderId}: venta #${sale.sale_id} disponible para retiro`,
      deltas: { PENDING: -net, AVAILABLE: net },
      saleId: sale.sale_id,
    });
    await conn.query(`UPDATE seller_sales SET sale_status = 'AVAILABLE' WHERE sale_id = ?`, [sale.sale_id]);
    released.push({ sellerId: Number(sale.sale_seller_id), net });
  }
  return released;
}

// ------------------------------------------------------------
// Contraentrega. El comprador le paga el valor de los productos en
// efectivo a quien entrega (el vendedor), así que ese dinero NUNCA pasa
// por la billetera. Lo que sí se registra es la venta y la comisión de
// MGYJ MARKET, que se le DESCUENTA al vendedor de su saldo disponible
// cuando la entrega se confirma (puede quedar negativo: es una deuda que
// se cubre con sus siguientes ventas en línea, y mientras tanto no puede
// retirar). Ejemplo: venta $100.000 → comisión $5.000 → el vendedor se
// queda con $95.000 (cobró $100.000 y se le descuentan $5.000).
// ------------------------------------------------------------
async function settleCodSalesRows(conn, sales, describe) {
  const wallets = {};
  for (const sellerId of [...new Set(sales.map((s) => Number(s.sale_seller_id)))].sort((a, b) => a - b)) {
    wallets[sellerId] = await lockWallet(conn, sellerId);
  }
  const settled = [];
  for (const sale of sales) {
    // Se relee con la billetera bloqueada: otra liquidación pudo adelantarse.
    const [fresh] = await conn.query(`SELECT sale_status FROM seller_sales WHERE sale_id = ? FOR UPDATE`, [sale.sale_id]);
    if (fresh[0]?.sale_status !== "COD_PENDING") continue;
    const gross = Number(sale.sale_gross_amount);
    const commission = Number(sale.sale_commission_amount);
    const net = Number(sale.sale_net_amount);
    await applyMovement(conn, wallets[Number(sale.sale_seller_id)], {
      type: "COD_COMMISSION",
      idempotencyKey: `COD_COMMISSION:${sale.sale_id}`,
      description: describe(sale, { gross, commission, net }),
      deltas: { AVAILABLE: -commission },
      totals: { salesGross: gross, commission, net },
      saleId: sale.sale_id,
      allowNegativeAvailable: true,
    });
    await conn.query(`UPDATE seller_sales SET sale_status = 'COD_SETTLED' WHERE sale_id = ?`, [sale.sale_id]);
    settled.push({ saleId: sale.sale_id, sellerId: Number(sale.sale_seller_id), gross, commission, net });
  }
  return settled;
}

const codDescription = (sale, { gross, commission, net }) =>
  `Contraentrega pedido #${sale.sale_order_id}: cobraste $${gross} en efectivo − comisión MGYJ $${commission} = $${net} tuyos`;

// Liquida las ventas contraentrega de un pedido (entrega confirmada).
// `conn` trae la transacción abierta con la orden ya bloqueada.
async function settleCodSales(conn, orderId) {
  const [sales] = await conn.query(
    `SELECT sale_id, sale_order_id, sale_seller_id, sale_gross_amount, sale_commission_amount, sale_net_amount
     FROM seller_sales WHERE sale_order_id = ? AND sale_status = 'COD_PENDING' ORDER BY sale_seller_id, sale_id`,
    [orderId]
  );
  return settleCodSalesRows(conn, sales, codDescription);
}

// Si nadie confirma la entrega de un pedido contraentrega, se liquida
// solo pasado el mismo plazo que las ventas en línea (sale_available_at),
// salvo que tenga un reclamo abierto.
async function settleMaturedCodSales(pool, sellerId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [sales] = await conn.query(
      `SELECT s.sale_id, s.sale_order_id, s.sale_seller_id, s.sale_gross_amount, s.sale_commission_amount, s.sale_net_amount
       FROM seller_sales s
       WHERE s.sale_seller_id = ? AND s.sale_status = 'COD_PENDING' AND s.sale_available_at <= NOW(6)
         AND NOT EXISTS (SELECT 1 FROM order_claims c WHERE c.clm_order_id = s.sale_order_id AND c.clm_status = 'OPEN')`,
      [sellerId]
    );
    const settled = await settleCodSalesRows(conn, sales, codDescription);
    await conn.commit();
    return settled.length;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { LedgerError, lockWallet, applyMovement, releaseMaturedSales, releaseOrderSales, settleCodSales, settleMaturedCodSales };
