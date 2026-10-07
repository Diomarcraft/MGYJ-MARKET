const pool = require("../config/database");
const { syncWithdrawal } = require("./withdrawal.service");
const { expireStaleReservations } = require("./stock.service");

// Conciliación periódica de retiros.
//
// Wompi Payouts reintenta un webhook solo 3 veces. Si el servidor
// estuvo caído (o ngrok cambió de URL), el retiro quedaría "en proceso"
// para siempre. Esta tarea le pregunta a Wompi el estado real de cada
// retiro en curso y lo cierra con finalizeWithdrawal (idempotente).

function intervalSeconds() {
  const n = Number(process.env.RECONCILE_INTERVAL_SECONDS);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 120; // 0 = desactivada
}

async function reconcileWithdrawals() {
  const [rows] = await pool.query(
    `SELECT * FROM withdrawals
     WHERE wdrl_mode = 'WOMPI_PAYOUTS' AND wdrl_status IN ('PENDING','PROCESSING')
       AND wdrl_requested_at < NOW() - INTERVAL 1 MINUTE
     ORDER BY wdrl_id LIMIT 50`
  );
  let closed = 0;
  for (const row of rows) {
    const fresh = await syncWithdrawal(row);
    if (fresh && !["PENDING", "PROCESSING"].includes(fresh.wdrl_status)) closed += 1;
  }
  return { checked: rows.length, closed };
}

let running = false;
async function tick() {
  if (running) return; // una pasada a la vez
  running = true;
  try {
    const { checked, closed } = await reconcileWithdrawals();
    if (closed) console.log(`🔄 Conciliación de retiros: ${closed} de ${checked} cerrados.`);
  } catch (err) {
    console.error("Conciliación de retiros falló:", err.message);
  }
  try {
    // Órdenes abandonadas en la página de pago: devuelven su stock.
    const { processWompiTransaction } = require("./payment.service");
    const { afterPaid } = require("../controllers/payment.controller");
    const { expired } = await expireStaleReservations({
      processTransaction: async (tx, source) => afterPaid(await processWompiTransaction(tx, source)),
    });
    if (expired) console.log(`📦 ${expired} orden(es) sin pagar vencidas: su stock volvió a estar disponible.`);
  } catch (err) {
    console.error("Vencimiento de reservas de stock falló:", err.message);
  } finally {
    running = false;
  }
  // Historial de intentos de inicio de sesión: solo se guardan 90 días.
  require("./loginGuard.service").purgeOld().catch((err) => console.error("Depuración de login_attempts falló:", err.message));
}

function start() {
  const seconds = intervalSeconds();
  if (seconds === 0) return null;
  const timer = setInterval(tick, seconds * 1000);
  timer.unref();
  return timer;
}

module.exports = { reconcileWithdrawals, start };
