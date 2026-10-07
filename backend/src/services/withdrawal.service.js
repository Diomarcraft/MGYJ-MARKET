const crypto = require("crypto");
const pool = require("../config/database");
const finance = require("../config/finance");
const walletModel = require("../models/wallet.model");
const notificationModel = require("../models/notification.model");
const { lockWallet, applyMovement, releaseMaturedSales, LedgerError } = require("./ledger.service");
const providers = require("./payoutProviders");

// ============================================================
// Retiros (desembolso del saldo contable del vendedor).
//
//   solicitar ─► PENDING ─► PROCESSING ─► PAID      (saldo sale de "en proceso")
//                                   └──► FAILED    (saldo vuelve a "disponible")
//
// 1. En UNA transacción: se bloquea la billetera, se valida el monto
//    contra el saldo REAL de la base de datos y se mueve de
//    "disponible" a "en proceso" (movimiento WITHDRAWAL_HOLD).
// 2. Fuera de la transacción: se envía al proveedor (simulado, manual
//    o Wompi Payouts) con una referencia única que sirve también de
//    llave de idempotencia.
// 3. El resultado final (inmediato, por webhook o por consulta) pasa
//    por finalizeWithdrawal(), que es idempotente.
// ============================================================

class WithdrawalError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.status = 409;
    this.expose = true;
  }
}

function newReference(sellerId) {
  // Solo letras, números y guiones (exigencia del idempotency-key de Wompi), ≤ 64.
  return `MGYJWD-${sellerId}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
}

async function getSellerEmail(sellerId) {
  const [rows] = await pool.query(`SELECT user_email FROM users WHERE user_id = ?`, [sellerId]);
  return rows[0]?.user_email || "";
}

async function requestWithdrawal(sellerId, { amount, simulateResult } = {}) {
  const provider = providers.getProvider(finance.PAYOUT_MODE);
  if (!provider.isConfigured()) {
    throw new WithdrawalError("El sistema de desembolsos no está configurado todavía. Contacta al administrador.", "PROVIDER_NOT_CONFIGURED");
  }

  const accountRow = await walletModel.getPayoutAccount(sellerId);
  if (!accountRow) throw new WithdrawalError("Primero configura tu método de retiro.", "NO_ACCOUNT");
  const destination = walletModel.rowToDestination(accountRow, await getSellerEmail(sellerId));
  if (!destination.number) throw new WithdrawalError("Tu método de retiro está incompleto. Vuelve a guardarlo.", "NO_ACCOUNT");

  await releaseMaturedSales(pool, sellerId);

  const conn = await pool.getConnection();
  let withdrawal;
  try {
    await conn.beginTransaction();
    const wallet = await lockWallet(conn, sellerId);

    const [active] = await conn.query(
      `SELECT wdrl_id FROM withdrawals WHERE wdrl_seller_id = ? AND wdrl_status IN ('PENDING','PROCESSING') LIMIT 1`,
      [sellerId]
    );
    if (active.length) throw new WithdrawalError("Ya tienes un retiro en proceso. Espera a que termine.", "ACTIVE_WITHDRAWAL");

    const [lastRows] = await conn.query(
      `SELECT * FROM withdrawals WHERE wdrl_seller_id = ? AND wdrl_status NOT IN ('FAILED','REJECTED')
       ORDER BY wdrl_requested_at DESC LIMIT 1`,
      [sellerId]
    );
    // El administrador puede retirar cuando quiera (sin días de espera).
    const next = (await require("../utils/roles").isAdminUser(conn, sellerId)) ? null : walletModel.nextAvailableDate(lastRows[0]);
    if (next && next > new Date()) {
      throw new WithdrawalError(`Solo puedes retirar cada ${finance.WITHDRAWAL_COOLDOWN_DAYS} días. Próximo retiro: ${next.toLocaleDateString("es-CO")}.`, "COOLDOWN");
    }

    const available = Number(wallet.wal_available_balance);
    // Monto: el que pidió el vendedor (entero COP) o todo lo disponible.
    const requested = amount === undefined || amount === null || amount === "" ? available : Number(amount);
    if (!Number.isSafeInteger(requested) || requested <= 0) {
      throw new WithdrawalError("Monto de retiro inválido.", "INVALID_AMOUNT");
    }
    if (requested < finance.WITHDRAWAL_MIN_COP) {
      throw new WithdrawalError(`El retiro mínimo es $${finance.WITHDRAWAL_MIN_COP.toLocaleString("es-CO")} COP.`, "BELOW_MINIMUM");
    }
    if (requested > available) {
      throw new WithdrawalError("No tienes saldo disponible suficiente.", "NO_BALANCE");
    }

    const reference = newReference(sellerId);
    const snapshot = {
      type: destination.type,
      bankName: destination.bankName || "",
      numberLast4: accountRow.poac_number_last4 || String(destination.number).replace(/\D/g, "").slice(-4),
      holderName: destination.holderName,
    };
    const [result] = await conn.query(
      `INSERT INTO withdrawals
         (wdrl_seller_id, wdrl_gross_amount, wdrl_commission, wdrl_net_amount, wdrl_status, wdrl_mode,
          wdrl_reference, wdrl_payout_snapshot)
       VALUES (?, ?, 0, ?, 'PENDING', ?, ?, ?)`,
      [sellerId, requested, requested, provider.mode, reference, JSON.stringify(snapshot)]
    );
    const withdrawalId = result.insertId;

    await applyMovement(conn, wallet, {
      type: "WITHDRAWAL_HOLD",
      idempotencyKey: `WITHDRAWAL_HOLD:${withdrawalId}`,
      description: `Retiro #${withdrawalId} solicitado${provider.mode === "SIMULATED" ? " (MODO PRUEBA)" : ""}`,
      deltas: { AVAILABLE: -requested, PROCESSING: requested },
      withdrawalId,
    });

    await conn.commit();
    withdrawal = await walletModel.findWithdrawal(withdrawalId);
  } catch (err) {
    await conn.rollback();
    if (err instanceof LedgerError) throw new WithdrawalError("No tienes saldo disponible suficiente.", "NO_BALANCE");
    throw err;
  } finally {
    conn.release();
  }

  // Envío al proveedor (fuera de la transacción de base de datos).
  await dispatch(withdrawal, destination, provider, { simulateResult });
  return walletModel.rowToWithdrawal(await walletModel.findWithdrawal(withdrawal.wdrl_id));
}

async function dispatch(withdrawal, destination, provider, options) {
  try {
    const result = await provider.dispatch(withdrawal, destination, options);
    await applyProviderResult(withdrawal.wdrl_id, result);
  } catch (err) {
    if (err instanceof providers.ProviderError && err.definitive) {
      // El proveedor rechazó la orden: el dinero no salió → se devuelve.
      await finalizeWithdrawal(withdrawal.wdrl_id, { state: "FAILED", providerStatus: "REJECTED_BY_PROVIDER", reason: err.message });
    } else {
      // Resultado incierto (red/5xx): se queda PROCESSING y se resuelve
      // con el webhook o con la consulta de estado. Nunca se devuelve el
      // saldo a ciegas, porque el desembolso pudo haber salido.
      console.error(`⚠️  Retiro ${withdrawal.wdrl_id}: resultado incierto con el proveedor:`, err.message);
      await pool.query(
        `UPDATE withdrawals SET wdrl_status = 'PROCESSING', wdrl_failure_reason = ? WHERE wdrl_id = ? AND wdrl_status = 'PENDING'`,
        [String(err.message).slice(0, 255), withdrawal.wdrl_id]
      );
    }
  }
}

async function applyProviderResult(withdrawalId, result) {
  if (result.state === "PAID" || result.state === "FAILED") {
    return finalizeWithdrawal(withdrawalId, result);
  }
  await pool.query(
    `UPDATE withdrawals SET wdrl_status = 'PROCESSING',
       wdrl_provider_status = COALESCE(?, wdrl_provider_status),
       wdrl_provider_payout_id = COALESCE(?, wdrl_provider_payout_id),
       wdrl_provider_transaction_id = COALESCE(?, wdrl_provider_transaction_id)
     WHERE wdrl_id = ? AND wdrl_status IN ('PENDING','PROCESSING')`,
    [result.providerStatus || null, result.payoutId || null, result.transactionId || null, withdrawalId]
  );
  return false;
}

// Cierra un retiro. Idempotente: si ya está PAID/FAILED/REJECTED no hace nada.
async function finalizeWithdrawal(withdrawalId, { state, providerStatus, transactionId, payoutId, reason }) {
  if (!["PAID", "FAILED"].includes(state)) throw new Error(`Estado final inválido: ${state}`);
  const conn = await pool.getConnection();
  let changed = false;
  let row;
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(`SELECT * FROM withdrawals WHERE wdrl_id = ? FOR UPDATE`, [withdrawalId]);
    row = rows[0];
    if (!row || !["PENDING", "PROCESSING"].includes(row.wdrl_status)) {
      await conn.commit();
      return false;
    }
    const amount = Number(row.wdrl_net_amount);
    const wallet = await lockWallet(conn, row.wdrl_seller_id);

    if (state === "PAID") {
      await applyMovement(conn, wallet, {
        type: "WITHDRAWAL_PAID",
        idempotencyKey: `WITHDRAWAL_PAID:${withdrawalId}`,
        description: `Retiro #${withdrawalId} desembolsado${row.wdrl_mode === "SIMULATED" ? " (MODO PRUEBA — sin dinero real)" : ""}`,
        deltas: { PROCESSING: -amount },
        totals: { withdrawn: amount },
        withdrawalId,
      });
    } else {
      await applyMovement(conn, wallet, {
        type: "WITHDRAWAL_RELEASE",
        idempotencyKey: `WITHDRAWAL_RELEASE:${withdrawalId}`,
        description: `Retiro #${withdrawalId} fallido: el saldo vuelve a estar disponible`,
        deltas: { PROCESSING: -amount, AVAILABLE: amount },
        withdrawalId,
      });
    }

    await conn.query(
      `UPDATE withdrawals SET wdrl_status = ?, wdrl_processed_at = NOW(6),
         wdrl_provider_status = COALESCE(?, wdrl_provider_status),
         wdrl_provider_transaction_id = COALESCE(?, wdrl_provider_transaction_id),
         wdrl_provider_payout_id = COALESCE(?, wdrl_provider_payout_id),
         wdrl_failure_reason = ?
       WHERE wdrl_id = ?`,
      [state, providerStatus || null, transactionId || null, payoutId || null, state === "FAILED" ? String(reason || "Desembolso fallido").slice(0, 255) : null, withdrawalId]
    );
    await conn.commit();
    changed = true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  if (changed) {
    const amountTxt = `$${Number(row.wdrl_net_amount).toLocaleString("es-CO")} COP`;
    await notificationModel.create({
      userId: row.wdrl_seller_id,
      title: state === "PAID" ? "Retiro pagado" : "Retiro fallido",
      content: state === "PAID"
        ? `Tu retiro de ${amountTxt} fue desembolsado${row.wdrl_mode === "SIMULATED" ? " (modo prueba, sin dinero real)" : ""}.`
        : `Tu retiro de ${amountTxt} no se pudo completar. El dinero volvió a tu saldo disponible.`,
    }).catch(() => {});
  }
  return changed;
}

// Consulta el estado en el proveedor y lo aplica (para retiros en curso).
async function syncWithdrawal(row) {
  if (!row || !["PENDING", "PROCESSING"].includes(row.wdrl_status)) return row;
  const provider = providers.providerForWithdrawal(row);
  if (!provider) return row;
  try {
    const status = await provider.fetchStatus(row);
    if (status) await applyProviderResult(row.wdrl_id, status);
  } catch (err) {
    console.error(`No se pudo consultar el estado del retiro ${row.wdrl_id}:`, err.message);
  }
  return walletModel.findWithdrawal(row.wdrl_id);
}

module.exports = { WithdrawalError, requestWithdrawal, finalizeWithdrawal, syncWithdrawal, applyProviderResult };
