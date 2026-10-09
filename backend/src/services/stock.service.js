const pool = require("../config/database");
const wompi = require("../config/wompi");

// ============================================================
// Stock (unidades disponibles de cada producto).
//
//  publicar      → el vendedor indica cuántas unidades tiene (prod_stock)
//  checkout      → se RESERVAN las unidades de la orden (se descuentan ya)
//  pago aprobado → quedan vendidas (no se devuelven)
//  rechazado / anulado / la orden vence sin pagarse
//                → se DEVUELVEN al stock
//
// La reserva se hace con un UPDATE condicional (prod_stock >= cantidad)
// dentro de la transacción que crea la orden: si dos compradores van
// por la última unidad al mismo tiempo, solo uno la obtiene.
// ============================================================

const MAX_STOCK = 9999;

function reservationMinutes() {
  const n = Number(process.env.STOCK_RESERVATION_MINUTES);
  return Number.isFinite(n) && n >= 5 ? Math.floor(n) : 60;
}

class StockError extends Error {
  constructor(message) {
    super(message);
    this.status = 409;
    this.expose = true;
    this.code = "OUT_OF_STOCK";
  }
}

// Valida la cantidad que escribe el vendedor. `min` = 1 al publicar, 0 al editar.
function parseStock(value, { min = 1 } = {}) {
  const n = Number(value);
  if (value === "" || value === null || value === undefined || !Number.isInteger(n) || n < min || n > MAX_STOCK) {
    const err = new Error(`La cantidad disponible debe ser un número entero entre ${min} y ${MAX_STOCK}.`);
    err.status = 400;
    err.expose = true;
    throw err;
  }
  return n;
}

// Descuenta las unidades de cada línea. `items` = [{ id, quantity, name }]
async function reserveItems(conn, items) {
  for (const it of items) {
    // Talla/color: primero la combinación elegida (si no alcanza, 409).
    if (it.variantId) {
      const [vr] = await conn.query(
        `UPDATE product_variants SET pvar_stock = pvar_stock - ?
         WHERE pvar_id = ? AND pvar_prod_id = ? AND pvar_stock >= ? AND pvar_is_active = 1`,
        [it.quantity, it.variantId, it.id, it.quantity]
      );
      if (vr.affectedRows === 0) {
        const [[row]] = await conn.query(`SELECT pvar_stock FROM product_variants WHERE pvar_id = ?`, [it.variantId]);
        const left = Number(row?.pvar_stock || 0);
        const name = it.variantLabel ? `${it.name} (${it.variantLabel})` : it.name;
        throw new StockError(left > 0
          ? `Solo quedan ${left} unidad(es) de "${name}". Ajusta la cantidad en tu carrito.`
          : `"${name}" está agotado. Quítalo de tu carrito.`);
      }
    }
    const [result] = await conn.query(
      `UPDATE products SET prod_stock = prod_stock - ?
       WHERE prod_id = ? AND prod_stock >= ? AND prod_is_active = 1 AND prod_deleted_at IS NULL`,
      [it.quantity, it.id, it.quantity]
    );
    if (result.affectedRows === 0) {
      const [[row]] = await conn.query(`SELECT prod_name, prod_stock FROM products WHERE prod_id = ?`, [it.id]);
      const left = Number(row?.prod_stock || 0);
      throw new StockError(
        left > 0
          ? `Solo quedan ${left} unidad(es) de "${row.prod_name}". Ajusta la cantidad en tu carrito.`
          : `"${row?.prod_name || it.name}" está agotado. Quítalo de tu carrito.`
      );
    }
  }
}

async function orderItems(conn, orderId) {
  const [rows] = await conn.query(
    `SELECT oit_product_id AS id, oit_variant_id AS variantId, oit_quantity AS quantity FROM order_items WHERE oit_order_id = ?`,
    [orderId]
  );
  return rows;
}

// Devuelve al stock las unidades de una orden (rechazada, anulada o
// vencida). `conn` tiene la orden bloqueada. Idempotente.
async function restoreOrder(conn, order) {
  if (!Number(order.ord_stock_reserved)) return false;
  for (const it of await orderItems(conn, order.ord_id)) {
    await conn.query(
      `UPDATE products SET prod_stock = LEAST(prod_stock + ?, ?) WHERE prod_id = ?`,
      [it.quantity, MAX_STOCK, it.id]
    );
    if (it.variantId) {
      await conn.query(`UPDATE product_variants SET pvar_stock = LEAST(pvar_stock + ?, ?) WHERE pvar_id = ?`, [it.quantity, MAX_STOCK, it.variantId]);
    }
  }
  await conn.query(`UPDATE orders SET ord_stock_reserved = 0 WHERE ord_id = ?`, [order.ord_id]);
  order.ord_stock_reserved = 0;
  return true;
}

// Un pago se aprobó para una orden cuya reserva ya se había devuelto
// (venció o se rechazó un intento anterior). El dinero ya se cobró, así
// que la venta se respeta: se descuenta lo que haya y, si no alcanzaba,
// se avisa para que el vendedor/admin lo resuelva.
async function reReserveForLatePayment(conn, order) {
  if (Number(order.ord_stock_reserved)) return [];
  const shortages = [];
  for (const it of await orderItems(conn, order.ord_id)) {
    const [[row]] = await conn.query(`SELECT prod_name, prod_stock FROM products WHERE prod_id = ? FOR UPDATE`, [it.id]);
    if (Number(row?.prod_stock || 0) < it.quantity) shortages.push({ productId: it.id, name: row?.prod_name, missing: it.quantity - Number(row?.prod_stock || 0) });
    await conn.query(`UPDATE products SET prod_stock = GREATEST(prod_stock - ?, 0) WHERE prod_id = ?`, [it.quantity, it.id]);
    if (it.variantId) {
      await conn.query(`UPDATE product_variants SET pvar_stock = GREATEST(pvar_stock - ?, 0) WHERE pvar_id = ?`, [it.quantity, it.variantId]);
    }
  }
  await conn.query(`UPDATE orders SET ord_stock_reserved = 1 WHERE ord_id = ?`, [order.ord_id]);
  order.ord_stock_reserved = 1;
  if (shortages.length) console.error(`⚠️  Orden ${order.ord_id} pagada tarde sin stock suficiente:`, shortages);
  return shortages;
}

// Órdenes que se quedaron en PENDING (el comprador abandonó la página
// de pago): pasado el tiempo de reserva se marcan EXPIRED y sus
// unidades vuelven al stock. Antes se le pregunta a Wompi por si el
// pago sí se hizo y el aviso no llegó.
async function expireStaleReservations({ processTransaction } = {}) {
  const minutes = reservationMinutes();
  const [rows] = await pool.query(
    `SELECT ord_id, ord_wompi_reference, ord_created_at FROM orders
     WHERE ord_status = 'PENDING'
       AND ((ord_stock_reserved = 1 AND ord_created_at < NOW(6) - INTERVAL ? MINUTE)
         -- Órdenes sin reserva (creadas antes de que existiera, o que ya la
         -- devolvieron): se cierran al día siguiente para que no queden
         -- para siempre como "Pago pendiente".
         OR (ord_stock_reserved = 0 AND ord_created_at < NOW(6) - INTERVAL 24 HOUR))
     ORDER BY ord_id LIMIT 50`,
    [minutes]
  );
  let expired = 0;
  for (const row of rows) {
    let stillPendingAtWompi = false;
    if (processTransaction) {
      try {
        const txs = await wompi.findTransactionsByReference(row.ord_wompi_reference);
        for (const tx of txs) {
          if (tx.status === "PENDING") stillPendingAtWompi = true;
          else await processTransaction(tx, "API_CHECK");
        }
      } catch (err) {
        console.error(`No se pudo consultar Wompi para la orden ${row.ord_id}:`, err.message);
      }
    }
    // Un pago que Wompi aún procesa (PSE, Nequi) conserva la reserva hasta 24 h.
    const ageHours = (Date.now() - new Date(String(row.ord_created_at).replace(" ", "T")).getTime()) / 36e5;
    if (stillPendingAtWompi && ageHours < 24) continue;

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[order]] = await conn.query(`SELECT * FROM orders WHERE ord_id = ? FOR UPDATE`, [row.ord_id]);
      if (order && order.ord_status === "PENDING") {
        await restoreOrder(conn, order);
        await conn.query(`UPDATE orders SET ord_status = 'EXPIRED' WHERE ord_id = ?`, [order.ord_id]);
        await require("./coupon.service").releaseForOrder(conn, order.ord_id);
        expired += 1;
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      console.error(`No se pudo vencer la orden ${row.ord_id}:`, err.message);
    } finally {
      conn.release();
    }
  }
  return { checked: rows.length, expired };
}

// Un comprador solo mantiene UNA reserva sin pagar: al crear una orden
// nueva, sus órdenes anteriores que nunca llegaron a Wompi (sin ningún
// intento de pago registrado) se vencen y devuelven su stock. Así nadie
// acapara el inventario repitiendo el checkout sin pagar. Quedan EXPIRED
// y no CANCELLED a propósito: si después llegara un pago aprobado, una
// orden vencida todavía se respeta (ver reReserveForLatePayment).
async function releaseUnpaidOrdersOfBuyer(buyerId) {
  const [rows] = await pool.query(
    `SELECT o.ord_id FROM orders o
     WHERE o.ord_buyer_id = ? AND o.ord_status = 'PENDING' AND o.ord_stock_reserved = 1
       AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.pay_order_id = o.ord_id)
     ORDER BY o.ord_id`,
    [buyerId]
  );
  let released = 0;
  for (const row of rows) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[order]] = await conn.query(`SELECT * FROM orders WHERE ord_id = ? FOR UPDATE`, [row.ord_id]);
      // Con la orden bloqueada se vuelve a mirar: pudo entrar un pago.
      const [paid] = await conn.query(`SELECT 1 FROM payments WHERE pay_order_id = ? LIMIT 1`, [row.ord_id]);
      if (order && order.ord_status === "PENDING" && paid.length === 0) {
        await restoreOrder(conn, order);
        await conn.query(`UPDATE orders SET ord_status = 'EXPIRED' WHERE ord_id = ?`, [order.ord_id]);
        await require("./coupon.service").releaseForOrder(conn, order.ord_id);
        released += 1;
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }
  return released;
}

module.exports = {
  releaseUnpaidOrdersOfBuyer,
  MAX_STOCK,
  StockError,
  parseStock,
  reserveItems,
  restoreOrder,
  reReserveForLatePayment,
  expireStaleReservations,
};
