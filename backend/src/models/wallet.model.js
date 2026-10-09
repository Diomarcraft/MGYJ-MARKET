const pool = require("../config/database");
const finance = require("../config/finance");
const secureField = require("../utils/secureField");

// ============================================================
// Lecturas de la billetera + cuenta de desembolso.
// Los cambios de saldo NO están aquí: viven en services/ledger.service.js
// (y solo los disparan pagos confirmados o retiros).
// ============================================================

// ---------------- Cuenta de desembolso ----------------

async function getPayoutAccount(userId) {
  const [rows] = await pool.query(`SELECT * FROM payout_accounts WHERE poac_user_id = ? LIMIT 1`, [userId]);
  return rows[0] || null;
}

// Lo que ve el navegador: NUNCA el número completo, solo los últimos 4.
function rowToPayoutAccount(row) {
  if (!row) return null;
  const legacyPlain = row.poac_account_number || row.poac_phone || "";
  return {
    type: row.poac_type,
    bankName: row.poac_bank_name || "",
    accountType: row.poac_account_type || "",
    numberLast4: row.poac_number_last4 || secureField.last4(legacyPlain),
    holderName: row.poac_holder_name,
    holderDocType: row.poac_holder_doc_type || "CC",
    holderDocumentLast4: secureField.last4(row.poac_holder_document),
    encrypted: !!row.poac_number_encrypted,
  };
}

// Datos completos para enviar al proveedor de desembolso (solo backend).
function rowToDestination(row, email) {
  if (!row) return null;
  const number = row.poac_number_encrypted
    ? secureField.decrypt(row.poac_number_encrypted)
    : row.poac_account_number || row.poac_phone; // datos anteriores a la migración 07
  return {
    type: row.poac_type,
    bankName: row.poac_bank_name,
    providerBankId: row.poac_provider_bank_id || null,
    accountType: row.poac_account_type || "AHORROS",
    number,
    holderName: row.poac_holder_name,
    holderDocType: row.poac_holder_doc_type || "CC",
    holderDocument: row.poac_holder_document,
    email,
  };
}

async function upsertPayoutAccount(userId, { type, bankName, accountType, number, holderName, holderDocType, holderDocument }) {
  const encrypted = secureField.encrypt(number);
  await pool.query(
    `INSERT INTO payout_accounts
       (poac_user_id, poac_type, poac_bank_name, poac_provider_bank_id, poac_account_type,
        poac_account_number, poac_phone, poac_number_encrypted, poac_number_last4,
        poac_holder_name, poac_holder_doc_type, poac_holder_document)
     VALUES (?, ?, ?, NULL, ?, NULL, NULL, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       poac_type = VALUES(poac_type),
       poac_bank_name = VALUES(poac_bank_name),
       poac_provider_bank_id = NULL,
       poac_account_type = VALUES(poac_account_type),
       poac_account_number = NULL,
       poac_phone = NULL,
       poac_number_encrypted = VALUES(poac_number_encrypted),
       poac_number_last4 = VALUES(poac_number_last4),
       poac_holder_name = VALUES(poac_holder_name),
       poac_holder_doc_type = VALUES(poac_holder_doc_type),
       poac_holder_document = VALUES(poac_holder_document)`,
    [userId, type, bankName || null, accountType || null, encrypted, secureField.last4(number), holderName, holderDocType, holderDocument]
  );
}

// ---------------- Saldos ----------------

async function getWallet(userId) {
  const [rows] = await pool.query(`SELECT * FROM seller_wallets WHERE wal_user_id = ? LIMIT 1`, [userId]);
  const w = rows[0];
  return {
    available: Number(w?.wal_available_balance || 0),
    pending: Number(w?.wal_pending_balance || 0),
    processing: Number(w?.wal_processing_balance || 0),
    withdrawn: Number(w?.wal_withdrawn_total || 0),
    salesGross: Number(w?.wal_sales_gross_total || 0),
    commission: Number(w?.wal_commission_total || 0),
    net: Number(w?.wal_net_total || 0),
  };
}

// ---------------- Movimientos (ledger) ----------------

const MOVEMENT_LABEL = {
  SALE_CREDIT: "Venta acreditada",
  SALE_RELEASE: "Venta liberada",
  SALE_REVERSAL: "Venta reversada",
  WITHDRAWAL_HOLD: "Retiro solicitado",
  WITHDRAWAL_PAID: "Retiro pagado",
  WITHDRAWAL_RELEASE: "Retiro fallido (saldo devuelto)",
  COD_COMMISSION: "Comisión venta contraentrega",
  COD_COMMISSION_REVERSAL: "Comisión contraentrega devuelta",
};

async function listMovements(userId, { limit = 50, offset = 0 } = {}) {
  const [rows] = await pool.query(
    `SELECT t.*, s.sale_order_id, s.sale_kind, s.sale_gross_amount, s.sale_commission_amount, s.sale_commission_rate,
            s.sale_net_amount, w.wdrl_status, w.wdrl_mode
     FROM wallet_transactions t
     JOIN seller_wallets wal ON wal.wal_id = t.wtx_wallet_id
     LEFT JOIN seller_sales s ON s.sale_id = t.wtx_sale_id
     LEFT JOIN withdrawals w ON w.wdrl_id = t.wtx_withdrawal_id
     WHERE wal.wal_user_id = ?
     ORDER BY t.wtx_id DESC
     LIMIT ? OFFSET ?`,
    [userId, Math.min(Number(limit) || 50, 200), Math.max(Number(offset) || 0, 0)]
  );
  return rows.map((r) => ({
    id: r.wtx_id,
    type: r.wtx_type,
    label: MOVEMENT_LABEL[r.wtx_type] || r.wtx_type,
    bucket: r.wtx_bucket,
    amount: Number(r.wtx_amount),
    availableAfter: Number(r.wtx_available_after),
    description: r.wtx_description,
    createdAt: r.wtx_created_at,
    sale: r.wtx_sale_id
      ? {
          id: r.wtx_sale_id,
          orderId: r.sale_order_id,
          kind: r.sale_kind || "ITEM",
          gross: Number(r.sale_gross_amount),
          commission: Number(r.sale_commission_amount),
          commissionRate: Number(r.sale_commission_rate),
          net: Number(r.sale_net_amount),
        }
      : null,
    withdrawal: r.wtx_withdrawal_id ? { id: r.wtx_withdrawal_id, status: r.wdrl_status, mode: r.wdrl_mode } : null,
  }));
}

async function listSales(userId, limit = 50) {
  const [rows] = await pool.query(
    `SELECT s.*, CONCAT(p.prod_name, COALESCE(CONCAT(' (', oi.oit_variant_label, ')'), '')) AS prod_name
     FROM seller_sales s
     JOIN order_items oi ON oi.oit_id = s.sale_order_item_id
     JOIN products p ON p.prod_id = oi.oit_product_id
     WHERE s.sale_seller_id = ? ORDER BY s.sale_id DESC LIMIT ?`,
    [userId, Math.min(Number(limit) || 50, 200)]
  );
  return rows.map((s) => ({
    id: s.sale_id,
    orderId: s.sale_order_id,
    productName: s.prod_name,
    gross: Number(s.sale_gross_amount),
    commissionRate: Number(s.sale_commission_rate),
    commission: Number(s.sale_commission_amount),
    net: Number(s.sale_net_amount),
    paymentStatus: s.sale_payment_status,
    status: s.sale_status,
    wompiTransactionId: s.sale_wompi_transaction_id,
    availableAt: s.sale_available_at,
    createdAt: s.sale_created_at,
  }));
}

// ---------------- Retiros ----------------

function rowToWithdrawal(row) {
  return {
    id: row.wdrl_id,
    amount: Number(row.wdrl_net_amount),
    // Campos de la versión 06 (retiros LEGACY cobraban la comisión aquí).
    grossAmount: Number(row.wdrl_gross_amount),
    commission: Number(row.wdrl_commission),
    netAmount: Number(row.wdrl_net_amount),
    status: row.wdrl_status,
    mode: row.wdrl_mode,
    isTestMode: row.wdrl_mode === "SIMULATED",
    reference: row.wdrl_reference,
    providerStatus: row.wdrl_provider_status,
    failureReason: row.wdrl_failure_reason,
    destination: (() => {
      try {
        const snap = typeof row.wdrl_payout_snapshot === "string" ? JSON.parse(row.wdrl_payout_snapshot) : row.wdrl_payout_snapshot;
        return snap ? { type: snap.type, bankName: snap.bankName || "", numberLast4: snap.numberLast4 || secureField.last4(snap.accountNumber || snap.phone) } : null;
      } catch {
        return null;
      }
    })(),
    requestedAt: row.wdrl_requested_at,
    processedAt: row.wdrl_processed_at,
  };
}

async function listWithdrawals(sellerId, limit = 50) {
  const [rows] = await pool.query(
    `SELECT * FROM withdrawals WHERE wdrl_seller_id = ? ORDER BY wdrl_id DESC LIMIT ?`,
    [sellerId, Math.min(Number(limit) || 50, 200)]
  );
  return rows.map(rowToWithdrawal);
}

async function findWithdrawal(id, sellerId = null) {
  const [rows] = sellerId
    ? await pool.query(`SELECT * FROM withdrawals WHERE wdrl_id = ? AND wdrl_seller_id = ? LIMIT 1`, [id, sellerId])
    : await pool.query(`SELECT * FROM withdrawals WHERE wdrl_id = ? LIMIT 1`, [id]);
  return rows[0] || null;
}

async function findWithdrawalByReference(reference) {
  const [rows] = await pool.query(`SELECT * FROM withdrawals WHERE wdrl_reference = ? LIMIT 1`, [reference]);
  return rows[0] || null;
}

async function findWithdrawalByPayoutId(payoutId) {
  const [rows] = await pool.query(`SELECT * FROM withdrawals WHERE wdrl_provider_payout_id = ? LIMIT 1`, [payoutId]);
  return rows[0] || null;
}

// Último retiro que cuenta para el periodo de espera (los fallidos o
// rechazados no bloquean al vendedor).
async function getLastCountingWithdrawal(sellerId) {
  const [rows] = await pool.query(
    `SELECT * FROM withdrawals WHERE wdrl_seller_id = ? AND wdrl_status NOT IN ('FAILED','REJECTED')
     ORDER BY wdrl_requested_at DESC LIMIT 1`,
    [sellerId]
  );
  return rows[0] || null;
}

// Fecha de MySQL ("2026-10-12 08:30:00", hora del servidor) → ISO con zona.
const toIso = (value) => (value ? new Date(String(value).replace(" ", "T")).toISOString() : null);

// Ventas que todavía están pendientes (retenidas), agrupadas por pedido,
// con la fecha en que pasan solas a "disponible". Si el pedido tiene un
// reclamo abierto, no se liberan hasta que se resuelva.
async function listPendingReleases(sellerId, limit = 20) {
  const [rows] = await pool.query(
    `SELECT s.sale_order_id AS order_id, MIN(s.sale_available_at) AS available_at, SUM(s.sale_net_amount) AS net,
            GROUP_CONCAT(DISTINCT p.prod_name ORDER BY p.prod_name SEPARATOR ', ') AS products,
            EXISTS (SELECT 1 FROM order_claims c WHERE c.clm_order_id = s.sale_order_id AND c.clm_status = 'OPEN') AS claim_open
     FROM seller_sales s
     JOIN order_items oi ON oi.oit_id = s.sale_order_item_id
     JOIN products p ON p.prod_id = oi.oit_product_id
     WHERE s.sale_seller_id = ? AND s.sale_status = 'PENDING_RELEASE'
     GROUP BY s.sale_order_id
     ORDER BY available_at ASC
     LIMIT ?`,
    [sellerId, limit]
  );
  return rows.map((r) => ({
    orderId: r.order_id,
    products: r.products || "",
    net: Number(r.net),
    availableAt: toIso(r.available_at),
    claimOpen: !!Number(r.claim_open),
  }));
}

function nextAvailableDate(lastWithdrawal) {
  if (!lastWithdrawal || finance.WITHDRAWAL_COOLDOWN_DAYS === 0) return null;
  const next = new Date(String(lastWithdrawal.wdrl_requested_at).replace(" ", "T"));
  next.setDate(next.getDate() + finance.WITHDRAWAL_COOLDOWN_DAYS);
  return next;
}

module.exports = {
  getPayoutAccount,
  rowToPayoutAccount,
  rowToDestination,
  upsertPayoutAccount,
  getWallet,
  listMovements,
  listSales,
  rowToWithdrawal,
  listWithdrawals,
  findWithdrawal,
  findWithdrawalByReference,
  findWithdrawalByPayoutId,
  getLastCountingWithdrawal,
  nextAvailableDate,
  listPendingReleases,
};
