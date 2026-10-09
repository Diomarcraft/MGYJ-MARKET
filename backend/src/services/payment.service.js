const pool = require("../config/database");
const wompi = require("../config/wompi");
const finance = require("../config/finance");
const settings = require("./settings.service");
const stock = require("./stock.service");
const { lockWallet, applyMovement, releaseOrderSales, settleCodSales } = require("./ledger.service");
const { isAdminUser } = require("../utils/roles");

// ============================================================
// Procesa una transacción de Wompi (venga del webhook o de una
// consulta directa a la API de Wompi) y, si quedó APROBADA:
//   1. registra el pago (tabla payments)
//   2. marca la orden como pagada
//   3. liquida cada línea de pedido: bruto, 5% comisión, neto
//      (tabla seller_sales)
//   4. acredita el neto en la billetera del vendedor (ledger)
//
// Todo dentro de UNA transacción de MySQL con la orden bloqueada
// (SELECT ... FOR UPDATE). Si el webhook y la confirmación del
// navegador llegan al mismo tiempo, el segundo espera al primero y
// encuentra la orden ya pagada: no se acredita dos veces.
//
// IMPORTANTE: `tx` debe venir de una fuente confiable — la API oficial
// de Wompi o un evento cuya firma ya se verificó. Nunca del navegador.
// ============================================================

const FINAL_PAID = ["PAID", "COD_PENDING"];

function expectedAmountInCents(order) {
  if (order.ord_amount_in_cents != null) return Number(order.ord_amount_in_cents);
  // Órdenes creadas antes de la migración 07.
  const isCod = order.ord_payment_method === "COD";
  return Math.round((isCod ? Number(order.ord_shipping) : Number(order.ord_total)) * 100);
}

function extractPaymentMethod(tx) {
  return tx?.payment_method_type || tx?.payment_method?.type || null;
}

async function upsertPayment(conn, order, tx, { expected, mismatch, source }) {
  const isFinal = ["APPROVED", "DECLINED", "VOIDED", "ERROR"].includes(tx.status);
  // Un estado final nunca se reemplaza por PENDING (eventos fuera de
  // orden); un APPROVED solo puede pasar a VOIDED (anulación).
  await conn.query(
    `INSERT INTO payments
       (pay_order_id, pay_buyer_id, pay_environment, pay_wompi_transaction_id, pay_reference,
        pay_amount_in_cents, pay_expected_amount_in_cents, pay_currency, pay_status, pay_status_message,
        pay_method_type, pay_amount_mismatch, pay_last_source, pay_finalized_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${isFinal ? "NOW(6)" : "NULL"})
     ON DUPLICATE KEY UPDATE
       pay_status = IF(pay_status = 'PENDING' OR (pay_status = 'APPROVED' AND VALUES(pay_status) = 'VOIDED'),
                       VALUES(pay_status), pay_status),
       pay_status_message = COALESCE(VALUES(pay_status_message), pay_status_message),
       pay_method_type = COALESCE(VALUES(pay_method_type), pay_method_type),
       pay_last_source = VALUES(pay_last_source),
       pay_finalized_at = COALESCE(pay_finalized_at, VALUES(pay_finalized_at))`,
    [
      order.ord_id, order.ord_buyer_id, wompi.ENV, tx.id, tx.reference,
      Number(tx.amount_in_cents), expected, tx.currency || "COP", tx.status,
      tx.status_message ? String(tx.status_message).slice(0, 255) : null,
      extractPaymentMethod(tx), mismatch ? 1 : 0, source,
    ]
  );
  const [rows] = await conn.query(`SELECT * FROM payments WHERE pay_wompi_transaction_id = ?`, [tx.id]);
  return rows[0];
}

// Liquida las líneas de una orden pagada 100% en línea.
async function settleOrder(conn, order, payment) {
  const [items] = await conn.query(
    `SELECT oit_id, oit_seller_id, oit_quantity, oit_unit_price
     FROM order_items WHERE oit_order_id = ? AND oit_seller_id IS NOT NULL
     ORDER BY oit_seller_id, oit_id`,
    [order.ord_id]
  );
  // (__skipItems lo usa el script de migración para no liquidar líneas
  // que ya se pagaron con el sistema de retiros anterior.)
  const skip = new Set(order.__skipItems || []);
  const toSettle = items.filter((i) => !skip.has(i.oit_id));
  if (toSettle.length === 0) return [];

  // Bloquea las billeteras en orden de id (evita interbloqueos).
  const sellerIds = [...new Set(toSettle.map((i) => Number(i.oit_seller_id)))].sort((a, b) => a - b);
  const wallets = {};
  for (const sellerId of sellerIds) wallets[sellerId] = await lockWallet(conn, sellerId);

  const hold = finance.saleHold();
  // El administrador no tiene tiempos de espera: sus ventas quedan
  // disponibles para retirar de inmediato. Los demás vendedores, según
  // la regla general (entrega confirmada o el plazo automático).
  const adminSellers = new Set();
  for (const sellerId of sellerIds) if (await isAdminUser(conn, sellerId)) adminSellers.add(sellerId);
  // Comisión vigente (la fija el admin). Queda congelada en cada venta.
  const commissionBps = await settings.getCommissionBps(conn);
  const credited = [];

  for (const item of toSettle) {
    const [existing] = await conn.query(`SELECT sale_id FROM seller_sales WHERE sale_order_item_id = ?`, [item.oit_id]);
    if (existing.length) continue; // ya liquidada: idempotente

    const { gross, commission, net, rate } = finance.splitSale(Number(item.oit_quantity) * Number(item.oit_unit_price), commissionBps);
    const isAdminSeller = adminSellers.has(Number(item.oit_seller_id));
    const bucket = isAdminSeller ? "AVAILABLE" : hold.bucket;
    const holdDays = isAdminSeller ? 0 : hold.days;

    const [result] = await conn.query(
      `INSERT INTO seller_sales
         (sale_order_id, sale_order_item_id, sale_payment_id, sale_wompi_transaction_id, sale_buyer_id,
          sale_seller_id, sale_gross_amount, sale_commission_rate, sale_commission_amount, sale_net_amount,
          sale_payment_status, sale_status, sale_available_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, DATE_ADD(NOW(6), INTERVAL ? DAY))`,
      [
        order.ord_id, item.oit_id, payment.pay_id, payment.pay_wompi_transaction_id, order.ord_buyer_id,
        item.oit_seller_id, gross, rate, commission, net,
        bucket === "PENDING" ? "PENDING_RELEASE" : "AVAILABLE", holdDays,
      ]
    );
    const saleId = result.insertId;

    await applyMovement(conn, wallets[Number(item.oit_seller_id)], {
      type: "SALE_CREDIT",
      idempotencyKey: `SALE_CREDIT:${saleId}`,
      description: `Venta pedido #${order.ord_id}: bruto $${gross} − comisión MGYJ $${commission} = $${net}`,
      deltas: { [bucket]: net },
      totals: { salesGross: gross, commission, net },
      saleId,
    });
    credited.push({ saleId, sellerId: Number(item.oit_seller_id), gross, commission, net, rate, bucket });
  }
  return credited;
}

// Envío: cada vendedor despacha y le paga a la transportadora, así que
// el envío que cobró en este pedido (order_shipping_charges) se le
// abona SIN comisión, con las mismas reglas de liberación que la venta.
// También en contraentrega: el envío sí se pagó en línea.
// Pedidos anteriores a la migración 18 no tienen cargos: nada que abonar.
async function creditShipping(conn, order, payment) {
  const [charges] = await conn.query(
    `SELECT osc_seller_id, osc_amount FROM order_shipping_charges
     WHERE osc_order_id = ? AND osc_amount > 0 ORDER BY osc_seller_id`,
    [order.ord_id]
  );
  const hold = finance.saleHold();
  const credited = [];
  for (const ch of charges) {
    const sellerId = Number(ch.osc_seller_id);
    const [existing] = await conn.query(
      `SELECT sale_id FROM seller_sales WHERE sale_order_id = ? AND sale_seller_id = ? AND sale_kind = 'SHIPPING'`,
      [order.ord_id, sellerId]
    );
    if (existing.length) continue; // idempotente
    const wallet = await lockWallet(conn, sellerId);
    const isAdminSeller = await isAdminUser(conn, sellerId);
    const bucket = isAdminSeller ? "AVAILABLE" : hold.bucket;
    const amount = Number(ch.osc_amount);
    const [result] = await conn.query(
      `INSERT INTO seller_sales
         (sale_order_id, sale_order_item_id, sale_kind, sale_payment_id, sale_wompi_transaction_id, sale_buyer_id,
          sale_seller_id, sale_gross_amount, sale_commission_rate, sale_commission_amount, sale_net_amount,
          sale_payment_status, sale_status, sale_available_at)
       VALUES (?, NULL, 'SHIPPING', ?, ?, ?, ?, ?, 0, 0, ?, 'APPROVED', ?, DATE_ADD(NOW(6), INTERVAL ? DAY))`,
      [
        order.ord_id, payment.pay_id, payment.pay_wompi_transaction_id, order.ord_buyer_id, sellerId, amount, amount,
        bucket === "PENDING" ? "PENDING_RELEASE" : "AVAILABLE", isAdminSeller ? 0 : hold.days,
      ]
    );
    await applyMovement(conn, wallet, {
      type: "SALE_CREDIT",
      idempotencyKey: `SHIPPING_CREDIT:${result.insertId}`,
      description: `Envío pedido #${order.ord_id}: $${amount} (sin comisión)`,
      deltas: { [bucket]: amount },
      totals: { salesGross: amount, commission: 0, net: amount },
      saleId: result.insertId,
    });
    credited.push({ saleId: result.insertId, sellerId, gross: amount, commission: 0, net: amount, rate: 0, bucket, shipping: true });
  }
  return credited;
}

// Contraentrega: por Wompi solo pasó el envío; el valor de los
// productos lo cobra el vendedor en efectivo al entregar. Aun así la
// venta queda registrada (comprador, vendedor, valor, comisión) como
// COD_PENDING; la comisión se le descuenta al confirmarse la entrega
// (ledger.service → settleCodSales).
async function registerCodSales(conn, order, payment) {
  const [items] = await conn.query(
    `SELECT oit_id, oit_seller_id, oit_quantity, oit_unit_price
     FROM order_items WHERE oit_order_id = ? AND oit_seller_id IS NOT NULL
     ORDER BY oit_seller_id, oit_id`,
    [order.ord_id]
  );
  const commissionBps = await settings.getCommissionBps(conn);
  const registered = [];
  for (const item of items) {
    const [existing] = await conn.query(`SELECT sale_id FROM seller_sales WHERE sale_order_item_id = ?`, [item.oit_id]);
    if (existing.length) continue; // idempotente
    const { gross, commission, net, rate } = finance.splitSale(Number(item.oit_quantity) * Number(item.oit_unit_price), commissionBps);
    const [result] = await conn.query(
      `INSERT INTO seller_sales
         (sale_order_id, sale_order_item_id, sale_payment_id, sale_wompi_transaction_id, sale_buyer_id,
          sale_seller_id, sale_gross_amount, sale_commission_rate, sale_commission_amount, sale_net_amount,
          sale_payment_status, sale_status, sale_available_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COD', 'COD_PENDING', DATE_ADD(NOW(6), INTERVAL ? DAY))`,
      [
        order.ord_id, item.oit_id, payment.pay_id, payment.pay_wompi_transaction_id, order.ord_buyer_id,
        item.oit_seller_id, gross, rate, commission, net, finance.AUTO_RELEASE_DAYS,
      ]
    );
    registered.push({ saleId: result.insertId, sellerId: Number(item.oit_seller_id), gross, commission, net, rate, bucket: "COD" });
  }
  return registered;
}

// Anulación (VOIDED) de un pago que ya se había acreditado.
async function reverseOrder(conn, order, description = null) {
  const [sales] = await conn.query(
    `SELECT sale_id, sale_seller_id, sale_status, sale_gross_amount, sale_commission_amount, sale_net_amount
     FROM seller_sales WHERE sale_order_id = ? AND sale_status <> 'REVERSED' ORDER BY sale_seller_id`,
    [order.ord_id]
  );
  const sellerIds = [...new Set(sales.map((s) => Number(s.sale_seller_id)))].sort((a, b) => a - b);
  const wallets = {};
  for (const sellerId of sellerIds) wallets[sellerId] = await lockWallet(conn, sellerId);

  for (const sale of sales) {
    const net = Number(sale.sale_net_amount);
    if (sale.sale_status === "COD_PENDING") {
      // Contraentrega aún no liquidada: no hubo movimiento en la
      // billetera, solo se anula el registro de la venta.
      await conn.query(`UPDATE seller_sales SET sale_status = 'REVERSED', sale_payment_status = 'VOIDED' WHERE sale_id = ?`, [sale.sale_id]);
      continue;
    }
    if (sale.sale_status === "COD_SETTLED") {
      // Contraentrega ya liquidada: se devuelve la comisión descontada.
      const commission = Number(sale.sale_commission_amount);
      await applyMovement(conn, wallets[Number(sale.sale_seller_id)], {
        type: "COD_COMMISSION_REVERSAL",
        idempotencyKey: `COD_COMMISSION_REVERSAL:${sale.sale_id}`,
        description: description || `Pedido contraentrega #${order.ord_id} anulado: se devuelve la comisión`,
        deltas: { AVAILABLE: commission },
        totals: { salesGross: -Number(sale.sale_gross_amount), commission: -commission, net: -net },
        saleId: sale.sale_id,
      });
      await conn.query(`UPDATE seller_sales SET sale_status = 'REVERSED', sale_payment_status = 'VOIDED' WHERE sale_id = ?`, [sale.sale_id]);
      continue;
    }
    const bucket = sale.sale_status === "PENDING_RELEASE" ? "PENDING" : "AVAILABLE";
    await applyMovement(conn, wallets[Number(sale.sale_seller_id)], {
      type: "SALE_REVERSAL",
      idempotencyKey: `SALE_REVERSAL:${sale.sale_id}`,
      description: description || `Pago anulado en Wompi — se reversa la venta del pedido #${order.ord_id}`,
      deltas: { [bucket]: -net },
      totals: {
        salesGross: -Number(sale.sale_gross_amount),
        commission: -Number(sale.sale_commission_amount),
        net: -net,
      },
      saleId: sale.sale_id,
      // Si el vendedor ya retiró ese dinero, su saldo queda negativo
      // (deuda) y no podrá retirar hasta compensarlo.
      allowNegativeAvailable: true,
    });
    await conn.query(
      `UPDATE seller_sales SET sale_status = 'REVERSED', sale_payment_status = 'VOIDED' WHERE sale_id = ?`,
      [sale.sale_id]
    );
  }
}

/**
 * @param tx      objeto "transaction" de Wompi (API o evento firmado)
 * @param source  'WEBHOOK' | 'API_CHECK'
 * @returns { found, order, status, transitionedToPaid, credited, mismatch }
 */
async function processWompiTransaction(tx, source) {
  if (!tx?.id || !tx?.reference) return { found: false };

  const conn = await pool.getConnection();
  let outcome;
  try {
    await conn.beginTransaction();

    const [orders] = await conn.query(`SELECT * FROM orders WHERE ord_wompi_reference = ? FOR UPDATE`, [tx.reference]);
    const order = orders[0];
    if (!order) {
      await conn.commit();
      return { found: false };
    }

    const expected = expectedAmountInCents(order);
    const mismatch = Number(tx.amount_in_cents) !== expected || (tx.currency && tx.currency !== "COP");
    const payment = await upsertPayment(conn, order, tx, { expected, mismatch, source });

    const isCod = order.ord_payment_method === "COD";
    const prev = order.ord_status;
    let next = prev;
    let transitionedToPaid = false;
    let credited = [];
    let stockShortages = [];

    if (tx.status === "APPROVED") {
      if (mismatch) {
        // Wompi cobró un monto distinto al de la orden: no se acredita
        // nada y queda para revisión manual.
        if (!FINAL_PAID.includes(prev)) next = "REVIEW";
        console.error(`⚠️  Monto no coincide en orden ${order.ord_id}: Wompi=${tx.amount_in_cents} esperado=${expected}`);
      } else if (!FINAL_PAID.includes(prev) && prev !== "CANCELLED") {
        next = isCod ? "COD_PENDING" : "PAID";
        transitionedToPaid = true;
        await require("./coupon.service").markUsed(conn, order.ord_id);
        // Si la reserva ya se había devuelto (orden vencida o intento
        // rechazado antes), se vuelven a descontar las unidades.
        stockShortages = await stock.reReserveForLatePayment(conn, order);
        await conn.query(
          `UPDATE orders SET ord_status = ?, ord_wompi_transaction_id = ?, ord_paid_at = NOW(6),
                  ord_payment_method = COALESCE(?, ord_payment_method)
           WHERE ord_id = ?`,
          [next, tx.id, isCod ? null : extractPaymentMethod(tx), order.ord_id]
        );
        // En línea: se acredita el neto en la billetera del vendedor.
        // Contraentrega: se registra la venta y su comisión (se cobra al
        // confirmarse la entrega; el vendedor recibe el efectivo).
        credited = isCod ? await registerCodSales(conn, order, payment) : await settleOrder(conn, order, payment);
        credited = credited.concat(await creditShipping(conn, order, payment));
      }
    } else if (tx.status === "DECLINED" || tx.status === "ERROR") {
      if (prev === "PENDING") next = "DECLINED";
    } else if (tx.status === "VOIDED") {
      // También contraentrega (COD_PENDING): se anulan las ventas
      // registradas y el envío abonado; el pedido se cancela y sus
      // unidades vuelven al stock.
      if (FINAL_PAID.includes(prev) && order.ord_wompi_transaction_id === tx.id) {
        await reverseOrder(conn, order);
        next = "CANCELLED";
      } else if (prev === "PENDING") {
        next = "CANCELLED";
      }
    }

    // Pago rechazado, anulado o vencido: las unidades vuelven al stock
    // y el cupón (si lo había) queda libre.
    if (next !== prev && ["DECLINED", "CANCELLED"].includes(next)) {
      await stock.restoreOrder(conn, order);
      await require("./coupon.service").releaseForOrder(conn, order.ord_id);
    }

    if (next !== prev && !transitionedToPaid) {
      await conn.query(
        `UPDATE orders SET ord_status = ?, ord_wompi_transaction_id = COALESCE(ord_wompi_transaction_id, ?) WHERE ord_id = ?`,
        [next, tx.id, order.ord_id]
      );
    }

    await conn.commit();
    outcome = { found: true, order: { ...order, ord_status: next }, status: next, transitionedToPaid, credited, mismatch, stockShortages };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return outcome;
}

class DeliveryError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

/**
 * Confirma la entrega de un pedido pagado en línea: las ventas del
 * pedido pasan de saldo "pendiente" a "disponible". Idempotente.
 * @param buyerId  si se indica, el pedido debe ser de ese comprador
 *                 (un admin lo confirma sin este filtro)
 * Contraentrega: además se liquida la venta (se descuenta la comisión).
 * @returns { changed, released: [{ sellerId, net }], codSettled: [{ sellerId, gross, commission, net }] }
 */
async function confirmDelivery(orderId, { actorId, buyerId = null }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [orders] = await conn.query(`SELECT * FROM orders WHERE ord_id = ? FOR UPDATE`, [orderId]);
    const order = orders[0];
    if (!order || (buyerId !== null && String(order.ord_buyer_id) !== String(buyerId))) {
      throw new DeliveryError("Pedido no encontrado.", 404);
    }
    if (!FINAL_PAID.includes(order.ord_status)) {
      throw new DeliveryError("Solo se puede confirmar la entrega de un pedido pagado.");
    }
    if (order.ord_delivered_at) {
      await conn.commit();
      return { changed: false, released: [], codSettled: [] };
    }
    const [openClaims] = await conn.query(
      `SELECT clm_id FROM order_claims WHERE clm_order_id = ? AND clm_status = 'OPEN' LIMIT 1`,
      [orderId]
    );
    if (openClaims.length) {
      throw new DeliveryError("Este pedido tiene un reclamo abierto. Se debe resolver el reclamo antes de liberar el dinero.");
    }
    await conn.query(`UPDATE orders SET ord_delivered_at = NOW(6), ord_delivered_by = ? WHERE ord_id = ?`, [actorId, orderId]);
    const released = await releaseOrderSales(conn, orderId);
    const codSettled = await settleCodSales(conn, orderId);
    await conn.commit();
    return { changed: true, released, codSettled };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { processWompiTransaction, expectedAmountInCents, settleOrder, registerCodSales, confirmDelivery, DeliveryError, reverseOrder, FINAL_PAID };
