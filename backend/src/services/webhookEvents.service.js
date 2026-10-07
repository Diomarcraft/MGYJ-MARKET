const pool = require("../config/database");

// Bitácora de webhooks de Wompi (tabla webhook_events, migración 08).
// Solo se registran eventos cuya firma YA se verificó. Sirve para
// auditar qué llegó, y para no reprocesar un evento que Wompi reintenta.
//
// La bitácora nunca debe tumbar un pago: si la tabla no existe todavía
// o falla la escritura, se avisa por consola y el evento se procesa igual
// (el procesamiento es idempotente por sí mismo).

// El evento de Payouts trae documento y número de cuenta del
// beneficiario: no se guardan en la bitácora.
function redact(body) {
  const copy = JSON.parse(JSON.stringify(body || {}));
  const payee = copy?.data?.transaction?.payee;
  if (payee) {
    copy.data.transaction.payee = {
      bank: payee.bank,
      accountType: payee.accountType,
      accountLast4: String(payee.accountNumber || "").slice(-4),
    };
  }
  return copy;
}

/**
 * Registra la llegada de un evento.
 * @returns { id, alreadyProcessed } — id es null si no se pudo registrar.
 */
async function begin(provider, body) {
  const object = body?.data?.transaction || body?.data?.payout || {};
  const dedupeKey = `${provider}:${body?.signature?.checksum}`.slice(0, 100);
  try {
    const [result] = await pool.query(
      `INSERT INTO webhook_events (wev_provider, wev_event, wev_dedupe_key, wev_object_id, wev_object_status, wev_payload)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE wev_attempts = wev_attempts + 1, wev_id = LAST_INSERT_ID(wev_id)`,
      [
        provider,
        String(body?.event || "unknown").slice(0, 40),
        dedupeKey,
        object.id ? String(object.id).slice(0, 64) : null,
        object.status ? String(object.status).slice(0, 30) : null,
        JSON.stringify(redact(body)),
      ]
    );
    const id = result.insertId;
    const [rows] = await pool.query(`SELECT wev_status FROM webhook_events WHERE wev_id = ?`, [id]);
    return { id, alreadyProcessed: ["PROCESSED", "IGNORED"].includes(rows[0]?.wev_status) };
  } catch (err) {
    console.error("⚠️  No se pudo registrar el webhook en la bitácora (se procesa igual):", err.message);
    return { id: null, alreadyProcessed: false };
  }
}

async function finish(id, status, error = null) {
  if (!id) return;
  try {
    await pool.query(
      `UPDATE webhook_events SET wev_status = ?, wev_error = ?, wev_processed_at = NOW(6) WHERE wev_id = ?`,
      [status, error ? String(error).slice(0, 255) : null, id]
    );
  } catch (err) {
    console.error("⚠️  No se pudo actualizar la bitácora de webhooks:", err.message);
  }
}

// Envuelve el procesamiento de un evento ya autenticado.
// `handler` devuelve true si el evento produjo algo, false si se ignoró.
// Si falla, queda FAILED y el error se propaga (respuesta 500 → Wompi reintenta).
async function track(provider, body, handler) {
  const { id, alreadyProcessed } = await begin(provider, body);
  if (alreadyProcessed) return;
  try {
    const handled = await handler();
    await finish(id, handled === false ? "IGNORED" : "PROCESSED");
  } catch (err) {
    await finish(id, "FAILED", err.message);
    throw err;
  }
}

async function list(limit = 50) {
  const [rows] = await pool.query(
    `SELECT wev_id, wev_provider, wev_event, wev_object_id, wev_object_status, wev_status, wev_attempts,
            wev_error, wev_received_at, wev_processed_at
     FROM webhook_events ORDER BY wev_id DESC LIMIT ?`,
    [Math.min(Number(limit) || 50, 200)]
  );
  return rows.map((r) => ({
    id: r.wev_id,
    provider: r.wev_provider,
    event: r.wev_event,
    objectId: r.wev_object_id,
    objectStatus: r.wev_object_status,
    status: r.wev_status,
    attempts: r.wev_attempts,
    error: r.wev_error,
    receivedAt: r.wev_received_at,
    processedAt: r.wev_processed_at,
  }));
}

module.exports = { redact, begin, finish, track, list };
