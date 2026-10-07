// Liquida (5% comisión + crédito en billetera) las órdenes que ya
// estaban PAGADAS antes de la migración 07 y que no se habían
// retirado con el sistema anterior. Idempotente: una línea de pedido
// se liquida una sola vez (UNIQUE sale_order_item_id).
//   npm run wallet:backfill
require("dotenv").config();
const pool = require("../src/config/database");
const { settleOrder } = require("../src/services/payment.service");

(async () => {
  const [orders] = await pool.query(
    `SELECT o.* FROM orders o
     WHERE o.ord_status = 'PAID' AND o.ord_wompi_transaction_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM order_items oi WHERE oi.oit_order_id = o.ord_id AND oi.oit_withdrawal_id IS NULL)`
  );
  let credited = 0;
  for (const order of orders) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(`SELECT ord_id FROM orders WHERE ord_id = ? FOR UPDATE`, [order.ord_id]);
      const amount = Math.round(Number(order.ord_total) * 100);
      await conn.query(
        `INSERT INTO payments (pay_order_id, pay_buyer_id, pay_environment, pay_wompi_transaction_id, pay_reference,
           pay_amount_in_cents, pay_expected_amount_in_cents, pay_status, pay_last_source, pay_finalized_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'APPROVED', 'BACKFILL', COALESCE(?, NOW(6)))
         ON DUPLICATE KEY UPDATE pay_id = pay_id`,
        [order.ord_id, order.ord_buyer_id, (process.env.WOMPI_ENV || "sandbox"), order.ord_wompi_transaction_id,
         order.ord_wompi_reference, amount, amount, order.ord_updated_at]
      );
      const [[payment]] = await conn.query(`SELECT * FROM payments WHERE pay_wompi_transaction_id = ?`, [order.ord_wompi_transaction_id]);
      // Excluye líneas ya pagadas con un retiro LEGACY (versión 06).
      const [legacy] = await conn.query(`SELECT oit_id FROM order_items WHERE oit_order_id = ? AND oit_withdrawal_id IS NOT NULL`, [order.ord_id]);
      if (legacy.length) {
        console.log(`ℹ️  Orden ${order.ord_id}: ${legacy.length} línea(s) ya retiradas con el sistema anterior, se omiten.`);
      }
      const result = await settleOrder(conn, { ...order, __skipItems: legacy.map((l) => l.oit_id) }, payment);
      credited += result.length;
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      console.error(`❌ Orden ${order.ord_id}:`, err.message);
    } finally {
      conn.release();
    }
  }
  console.log(`✅ ${orders.length} orden(es) revisadas, ${credited} venta(s) liquidadas.`);
  await pool.end();
})().catch((err) => { console.error(err); process.exit(1); });
