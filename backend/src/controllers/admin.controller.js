const { asyncHandler } = require("../middlewares/error.middleware");
const userModel = require("../models/user.model");
const productModel = require("../models/product.model");
const statsModel = require("../models/stats.model");
const pool = require("../config/database");
const walletModel = require("../models/wallet.model");
const withdrawalService = require("../services/withdrawal.service");
const audit = require("../services/audit.service");
const paymentService = require("../services/payment.service");
const settings = require("../services/settings.service");
const webhookEvents = require("../services/webhookEvents.service");
const { notifyDelivery } = require("./payment.controller");

// Igual forma que Admin.tsx espera de Supabase (usuarios + productos + stats)
const overview = asyncHandler(async (req, res) => {
  const [userRows, productos, stats] = await Promise.all([
    userModel.listAllForAdmin(),
    productModel.listAllForAdmin(),
    statsModel.adminOverview(),
  ]);

  const prodCounts = {};
  productos.forEach((p) => { prodCounts[p.seller_email] = (prodCounts[p.seller_email] || 0) + 1; });

  const usuarios = userRows.map((row) => {
    const user = userModel.rowToUser(row);
    return {
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      phone: user.telefono,
      role: user.rol,
      is_active: !!row.is_active,
      created_at: row.created_at,
      productos_count: prodCounts[user.email] || 0,
    };
  });

  res.json({ usuarios, productos, stats });
});

const setUserActive = asyncHandler(async (req, res) => {
  const { isActive } = req.body;
  await userModel.setActive(req.params.id, !!isActive);
  res.json({ ok: true });
});

const setUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!["comprador", "vendedor", "admin"].includes(role)) {
    return res.status(400).json({ error: "Rol no válido." });
  }
  await userModel.setRole(req.params.id, role);
  res.json({ ok: true });
});

const deleteProduct = asyncHandler(async (req, res) => {
  await productModel.softDelete(req.params.id);
  require("../services/productSearch.service").invalidate();
  res.json({ ok: true });
});

// ---------------- Finanzas de la plataforma ----------------
// Separa claramente: lo que pagaron los compradores, la comisión que
// conserva MGYJ MARKET, lo que se les debe a los vendedores y lo que
// ya se les desembolsó.
const finance = asyncHandler(async (req, res) => {
  const [[payments]] = await pool.query(
    `SELECT COUNT(*) AS count, COALESCE(SUM(pay_amount_in_cents),0) AS cents
     FROM payments WHERE pay_status = 'APPROVED' AND pay_amount_mismatch = 0`
  );
  const [[sales]] = await pool.query(
    `SELECT COALESCE(SUM(sale_gross_amount),0) AS gross, COALESCE(SUM(sale_commission_amount),0) AS commission,
            COALESCE(SUM(sale_net_amount),0) AS net
     FROM seller_sales WHERE sale_status <> 'REVERSED'`
  );
  const [[wallets]] = await pool.query(
    `SELECT COALESCE(SUM(wal_available_balance),0) AS available, COALESCE(SUM(wal_pending_balance),0) AS pending,
            COALESCE(SUM(wal_processing_balance),0) AS processing, COALESCE(SUM(wal_withdrawn_total),0) AS withdrawn
     FROM seller_wallets`
  );
  const [byDay] = await pool.query(`SELECT * FROM v_platform_commissions ORDER BY sale_date DESC LIMIT 30`);
  res.json({
    buyerPayments: { count: Number(payments.count), total: Number(payments.cents) / 100 },
    sales: { gross: Number(sales.gross), platformCommission: Number(sales.commission), sellersNet: Number(sales.net) },
    sellerBalances: {
      available: Number(wallets.available),
      pending: Number(wallets.pending),
      processing: Number(wallets.processing),
      withdrawn: Number(wallets.withdrawn),
    },
    commissionsByDay: byDay,
  });
});

// ?status=OPEN → los que esperan acción (PENDING o PROCESSING).
const listWithdrawals = asyncHandler(async (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const where = status === "OPEN" ? "WHERE w.wdrl_status IN ('PENDING','PROCESSING')" : status ? "WHERE w.wdrl_status = ?" : "";
  const [rows] = await pool.query(
    `SELECT w.*, u.user_email FROM withdrawals w JOIN users u ON u.user_id = w.wdrl_seller_id
     ${where} ORDER BY w.wdrl_id DESC LIMIT 100`,
    status && status !== "OPEN" ? [status] : []
  );
  res.json({
    withdrawals: rows.map((r) => ({
      ...walletModel.rowToWithdrawal(r),
      sellerId: r.wdrl_seller_id,
      sellerEmail: r.user_email,
      holderName: snapshotOf(r)?.holderName || null,
    })),
  });
});

function snapshotOf(row) {
  try {
    return typeof row.wdrl_payout_snapshot === "string" ? JSON.parse(row.wdrl_payout_snapshot) : row.wdrl_payout_snapshot;
  } catch {
    return null;
  }
}

// GET /api/admin/withdrawals/:id/destination — número COMPLETO de la
// cuenta del vendedor, para que el admin haga la transferencia a mano
// (PAYOUT_MODE=manual). Solo admin con 2FA; cada consulta queda en el
// registro de auditoría y la respuesta nunca se guarda en caché.
const withdrawalDestination = asyncHandler(async (req, res) => {
  const row = await walletModel.findWithdrawal(req.params.id);
  if (!row) return res.status(404).json({ error: "Retiro no encontrado." });
  if (row.wdrl_mode !== "MANUAL") {
    return res.status(409).json({ error: "Solo los retiros en modo MANUAL se pagan a mano." });
  }
  const account = await walletModel.getPayoutAccount(row.wdrl_seller_id);
  if (!account) return res.status(404).json({ error: "El vendedor ya no tiene una cuenta de desembolso registrada." });
  let dest;
  try {
    dest = walletModel.rowToDestination(account, null);
  } catch {
    return res.status(409).json({
      error: "No se pudo leer el número de la cuenta (la llave PAYOUT_ENCRYPTION_KEY cambió después de que el vendedor la registró). Pídele que vuelva a guardar su cuenta en su billetera.",
    });
  }
  await audit.registrar({ adminId: req.userId, accion: "Ver datos de desembolso", tipo: "retiro", id: row.wdrl_id, ip: req.ip });
  const snapLast4 = snapshotOf(row)?.numberLast4 || null;
  const currentLast4 = String(dest.number || "").replace(/\D/g, "").slice(-4);
  res.set("Cache-Control", "no-store");
  res.json({
    destination: {
      type: dest.type,
      bankName: dest.bankName || "",
      accountType: dest.accountType || "",
      number: dest.number,
      holderName: dest.holderName,
      holderDocType: dest.holderDocType,
      holderDocument: dest.holderDocument,
    },
    // Si el vendedor cambió su cuenta después de pedir el retiro, se avisa.
    changedSinceRequest: !!snapLast4 && snapLast4 !== currentLast4,
  });
});

// Solo para PAYOUT_MODE=manual: el admin hizo la transferencia por
// fuera (o falló) y lo registra aquí. Queda en el ledger igual que
// cualquier otro movimiento.
const resolveWithdrawal = asyncHandler(async (req, res) => {
  const { state, reason, externalReference } = req.body || {};
  if (!["PAID", "FAILED"].includes(state)) return res.status(400).json({ error: "state debe ser PAID o FAILED." });
  const row = await walletModel.findWithdrawal(req.params.id);
  if (!row) return res.status(404).json({ error: "Retiro no encontrado." });
  if (row.wdrl_mode !== "MANUAL") {
    return res.status(409).json({ error: "Solo los retiros en modo MANUAL se resuelven a mano." });
  }
  const changed = await withdrawalService.finalizeWithdrawal(row.wdrl_id, {
    state,
    providerStatus: `MANUAL_${state}`,
    transactionId: externalReference ? String(externalReference).slice(0, 64) : null,
    reason: reason || null,
  });
  res.json({ ok: true, changed, withdrawal: walletModel.rowToWithdrawal(await walletModel.findWithdrawal(row.wdrl_id)) });
});

// ---------------- Ajustes: comisión de la plataforma ----------------
async function commissionPayload() {
  const bps = await settings.getCommissionBps();
  return {
    commissionPercent: bps / 100,
    maxCommissionPercent: settings.MAX_COMMISSION_BPS / 100,
    history: await settings.commissionHistory(),
  };
}

const getSettings = asyncHandler(async (req, res) => {
  res.json(await commissionPayload());
});

// PUT /api/admin/settings/commission  { percent: 5 }
// Aplica a las ventas que se paguen de aquí en adelante; las ya
// liquidadas conservan el porcentaje con el que se registraron.
const setCommission = asyncHandler(async (req, res) => {
  await settings.setCommissionPercent(req.body?.percent, req.userId);
  res.json(await commissionPayload());
});

// GET /api/admin/webhook-events — bitácora de eventos de Wompi.
const listWebhookEvents = asyncHandler(async (req, res) => {
  res.json({ events: await webhookEvents.list(req.query.limit) });
});

// PATCH /api/admin/orders/:id/delivered — el admin confirma la entrega
// cuando el comprador no lo hizo (soporte / disputa resuelta).
const markOrderDelivered = asyncHandler(async (req, res) => {
  const result = await paymentService.confirmDelivery(req.params.id, { actorId: req.userId });
  if (result.changed) await notifyDelivery(req.params.id, result.released, result.codSettled);
  res.json({ ok: true, changed: result.changed });
});

// ---------------- Reclamos ----------------
const claimService = require("../services/claim.service");

const listClaims = asyncHandler(async (req, res) => {
  const status = ["OPEN", "RESOLVED_SELLER", "RESOLVED_REFUND", "CANCELLED"].includes(req.query.status) ? req.query.status : null;
  res.json({ claims: await claimService.listForAdmin(status) });
});

// PATCH /claims/:id  { decision: 'SELLER' | 'REFUND', note?, refundReference? }
const resolveClaim = asyncHandler(async (req, res) => {
  const { decision, note, refundReference } = req.body || {};
  await claimService.resolveClaim({ claimId: req.params.id, adminId: req.userId, decision, note, refundReference });
  res.json({ ok: true });
});

// ---------------- Moderación de reseñas ----------------
// GET /api/admin/reviews?filter=reported|all
const listReviews = asyncHandler(async (req, res) => {
  const onlyReported = req.query.filter !== "all";
  const [rows] = await pool.query(
    `SELECT c.comm_id, c.comm_content, c.comm_rating, c.comm_created_at, c.comm_prod_id, p.prod_name,
            u.user_id, u.user_first_name, u.user_last_name, u.user_email,
            (SELECT COUNT(*) FROM reports r WHERE r.repo_type = CONCAT('REVIEW:', c.comm_id)) AS reports,
            (SELECT GROUP_CONCAT(r.repo_description ORDER BY r.repo_id DESC SEPARATOR ' | ') FROM reports r
              WHERE r.repo_type = CONCAT('REVIEW:', c.comm_id)) AS reasons
     FROM comments c
     JOIN products p ON p.prod_id = c.comm_prod_id
     JOIN users u ON u.user_id = c.comm_user_id
     WHERE c.comm_is_active = 1
     ${onlyReported ? "HAVING reports > 0" : ""}
     ORDER BY reports DESC, c.comm_id DESC LIMIT 200`
  );
  res.json({
    reviews: rows.map((r) => ({
      id: r.comm_id,
      productId: r.comm_prod_id,
      productName: r.prod_name,
      authorId: r.user_id,
      authorName: `${r.user_first_name || ""} ${r.user_last_name || ""}`.trim(),
      authorEmail: r.user_email,
      rating: r.comm_rating,
      comment: r.comm_content,
      createdAt: r.comm_created_at,
      reports: Number(r.reports),
      reasons: r.reasons || "",
    })),
  });
});

// DELETE /api/admin/reviews/:id { reason } — retira la reseña (queda
// guardada como inactiva) y deja constancia en `moderations`.
const deleteReview = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason || "").trim().slice(0, 500) || "Incumple las condiciones de uso";
  const [[review]] = await pool.query(`SELECT * FROM comments WHERE comm_id = ? AND comm_is_active = 1`, [req.params.id]);
  if (!review) return res.status(404).json({ error: "Reseña no encontrada." });
  await pool.query(`UPDATE comments SET comm_is_active = 0, comm_deleted_at = NOW(6) WHERE comm_id = ?`, [review.comm_id]);
  await pool.query(
    `INSERT INTO moderations (mode_admin_id, mode_action, mode_reason, mode_affected_user_id, mode_prod_id, mode_comm_id)
     VALUES (?, 'DELETE_REVIEW', ?, ?, ?, ?)`,
    [req.userId, reason, review.comm_user_id, review.comm_prod_id, review.comm_id]
  );
  await require("../models/notification.model").create({
    userId: review.comm_user_id,
    title: "Reseña retirada",
    content: `Una de tus reseñas fue retirada por moderación. Motivo: ${reason}`,
  }).catch(() => {});
  res.json({ ok: true });
});

module.exports = {
  listReviews, deleteReview,
  listClaims, resolveClaim,
  overview, setUserActive, setUserRole, deleteProduct, finance, listWithdrawals, withdrawalDestination, resolveWithdrawal,
  getSettings, setCommission, listWebhookEvents, markOrderDelivered,
};
