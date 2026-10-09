const pool = require("../config/database");
const wompi = require("../config/wompi");
const finance = require("../config/finance");
const { asyncHandler } = require("../middlewares/error.middleware");
const walletModel = require("../models/wallet.model");
const secureField = require("../utils/secureField");
const { releaseMaturedSales } = require("../services/ledger.service");
const withdrawalService = require("../services/withdrawal.service");
const providers = require("../services/payoutProviders");
const settings = require("../services/settings.service");
const webhookEvents = require("../services/webhookEvents.service");

const VALID_TYPES = ["BANK", "NEQUI", "DAVIPLATA"];
const VALID_DOC_TYPES = ["CC", "CE", "NIT"];

function payoutModeInfo() {
  const provider = providers.getProvider(finance.PAYOUT_MODE);
  return {
    mode: provider.mode, // SIMULATED | MANUAL | WOMPI_PAYOUTS
    isTestMode: provider.mode === "SIMULATED" || (provider.mode === "WOMPI_PAYOUTS" && providers.WompiPayoutsProvider.env === "sandbox"),
    configured: provider.isConfigured(),
  };
}

// GET /api/wallet/summary — todo lo que muestra "Mi billetera".
const getSummary = asyncHandler(async (req, res) => {
  await releaseMaturedSales(pool, req.userId);

  const [wallet, accountRow, last, withdrawals, movements, commissionBps, pendingReleases] = await Promise.all([
    walletModel.getWallet(req.userId),
    walletModel.getPayoutAccount(req.userId),
    walletModel.getLastCountingWithdrawal(req.userId),
    walletModel.listWithdrawals(req.userId, 20),
    walletModel.listMovements(req.userId, { limit: 30 }),
    settings.getCommissionBps(),
    walletModel.listPendingReleases(req.userId),
  ]);

  // El administrador retira cuando quiera: sin espera entre retiros.
  const withdrawAnytime = req.userRole === "admin";
  const next = withdrawAnytime ? null : walletModel.nextAvailableDate(last);
  const hasActive = withdrawals.some((w) => w.status === "PENDING" || w.status === "PROCESSING");
  const payout = payoutModeInfo();
  const canWithdrawNow =
    payout.configured && !!accountRow && !hasActive &&
    (!next || next <= new Date()) && wallet.available >= finance.WITHDRAWAL_MIN_COP;

  res.json({
    currency: "COP",
    commissionRate: commissionBps / 10000, // vigente para ventas NUEVAS
    releaseMode: finance.RELEASE_MODE,     // delivery | time
    holdDays: finance.saleHold().days,
    cooldownDays: finance.WITHDRAWAL_COOLDOWN_DAYS,
    minWithdrawal: finance.WITHDRAWAL_MIN_COP,
    paymentsEnvironment: wompi.ENV,
    payout,
    balances: {
      available: wallet.available,   // disponible para retirar
      pending: wallet.pending,       // ventas en periodo de retención
      processing: wallet.processing, // reservado por retiros en curso
      withdrawn: wallet.withdrawn,   // ya desembolsado
      salesGross: wallet.salesGross, // ventas brutas
      commission: wallet.commission, // comisiones de MGYJ MARKET
      net: wallet.net,               // neto ganado
    },
    // Compatibilidad con la versión anterior de la pantalla.
    availableBalance: wallet.available,
    payoutAccount: walletModel.rowToPayoutAccount(accountRow),
    encryptionReady: secureField.isAvailable(),
    nextAvailableAt: next,
    withdrawAnytime,
    // Cuándo se libera cada venta pendiente (para la cuenta regresiva) y la
    // hora del servidor, para que el contador no dependa del reloj del navegador.
    pendingReleases,
    serverTime: new Date().toISOString(),
    hasActiveWithdrawal: hasActive,
    canWithdrawNow,
    withdrawals,
    movements,
  });
});

// GET /api/wallet/movements?limit=&offset=
const getMovements = asyncHandler(async (req, res) => {
  const movements = await walletModel.listMovements(req.userId, { limit: req.query.limit, offset: req.query.offset });
  res.json({ movements });
});

// GET /api/wallet/sales
const getSales = asyncHandler(async (req, res) => {
  res.json({ sales: await walletModel.listSales(req.userId, req.query.limit) });
});

// GET /api/wallet/payout-account
const getPayoutAccount = asyncHandler(async (req, res) => {
  res.json({ payoutAccount: walletModel.rowToPayoutAccount(await walletModel.getPayoutAccount(req.userId)) });
});

// PUT /api/wallet/payout-account
const savePayoutAccount = asyncHandler(async (req, res) => {
  if (!secureField.isAvailable()) {
    return res.status(503).json({ error: "El servidor no tiene configurada la llave de cifrado (PAYOUT_ENCRYPTION_KEY). Contacta al administrador." });
  }
  const { type, bankName, accountType, accountNumber, phone, holderName, holderDocType = "CC", holderDocument } = req.body;

  if (!VALID_TYPES.includes(type)) return res.status(400).json({ error: "Tipo de método de retiro inválido." });
  if (!VALID_DOC_TYPES.includes(holderDocType)) return res.status(400).json({ error: "Tipo de documento inválido." });
  if (!String(holderName || "").trim() || !/^[0-9]{5,15}$/.test(String(holderDocument || "").trim())) {
    return res.status(400).json({ error: "Escribe el nombre del titular y un número de documento válido (solo números)." });
  }

  let number;
  if (type === "BANK") {
    number = String(accountNumber || "").replace(/\s/g, "");
    if (!String(bankName || "").trim() || !["AHORROS", "CORRIENTE"].includes(accountType)) {
      return res.status(400).json({ error: "Completa el banco y el tipo de cuenta." });
    }
    if (!/^[0-9]{6,20}$/.test(number) || /^0+$/.test(number)) {
      return res.status(400).json({ error: "Número de cuenta inválido (solo números)." });
    }
  } else {
    number = String(phone || "").replace(/\D/g, "");
    if (!/^3[0-9]{9}$/.test(number)) {
      return res.status(400).json({ error: `Escribe el celular de ${type === "NEQUI" ? "Nequi" : "Daviplata"} (10 dígitos, empieza por 3).` });
    }
  }

  await walletModel.upsertPayoutAccount(req.userId, {
    type,
    bankName: type === "BANK" ? String(bankName).trim() : type === "NEQUI" ? "Nequi" : "Daviplata",
    accountType: type === "BANK" ? accountType : "AHORROS",
    number,
    holderName: String(holderName).trim(),
    holderDocType,
    holderDocument: String(holderDocument).trim(),
  });

  res.json({ payoutAccount: walletModel.rowToPayoutAccount(await walletModel.getPayoutAccount(req.userId)) });
});

// POST /api/wallet/withdrawals  { amount?: number }
// El monto se valida contra el saldo en la base de datos; si no se
// envía, se retira todo lo disponible.
const requestWithdrawal = asyncHandler(async (req, res) => {
  const { amount, simulateResult } = req.body || {};
  const options = { amount };
  // Solo en modo simulado se permite forzar un fallo para probar el flujo.
  if (finance.PAYOUT_MODE === "simulated" && ["APPROVED", "FAILED"].includes(String(simulateResult || "").toUpperCase())) {
    options.simulateResult = String(simulateResult).toUpperCase();
  }
  // Antes del primer retiro: identidad verificada (los admins no la necesitan).
  await require("../services/verification.service").assertCanWithdraw(req.userId);
  const withdrawal = await withdrawalService.requestWithdrawal(req.userId, options);
  res.status(201).json({ withdrawal });
});

// GET /api/wallet/withdrawals
const listWithdrawals = asyncHandler(async (req, res) => {
  res.json({ withdrawals: await walletModel.listWithdrawals(req.userId, req.query.limit) });
});

// GET /api/wallet/withdrawals/:id — si está en curso, consulta al proveedor.
const getWithdrawal = asyncHandler(async (req, res) => {
  let row = await walletModel.findWithdrawal(req.params.id, req.userId);
  if (!row) return res.status(404).json({ error: "Retiro no encontrado." });
  row = await withdrawalService.syncWithdrawal(row);
  res.json({ withdrawal: walletModel.rowToWithdrawal(row) });
});

// POST /api/wallet/payouts/webhook — eventos de Wompi "Pagos a terceros".
// Se verifica la firma con el secreto de eventos de Payouts y, por
// seguridad adicional, el estado final se vuelve a consultar en la API.
const payoutsWebhook = asyncHandler(async (req, res) => {
  const provider = providers.WompiPayoutsProvider;
  if (!wompi.verifyEventChecksum(req.body, provider.eventsSecret, req.get("X-Event-Checksum"))) {
    return res.status(401).json({ error: "Firma de evento inválida." });
  }
  // Dos eventos (https://docs.wompi.co/en/docs/colombia/eventos-pagos-a-terceros/):
  //   payout.updated      → data.payout { id, reference, status, amountInCents }
  //   transaction.updated → data.transaction { id, payoutId, status, amountInCents, failureReason }
  // El de transacción NO trae nuestra referencia: se ubica por el id del lote.
  const { payout, transaction } = req.body?.data || {};

  await webhookEvents.track("WOMPI_PAYOUTS", req.body, async () => {
    const payoutId = payout?.id || transaction?.payoutId;
    const reference = String(payout?.reference || "").replace(/^L-/, "");
    const row =
      (reference && (await walletModel.findWithdrawalByReference(reference))) ||
      (payoutId && (await walletModel.findWithdrawalByPayoutId(String(payoutId))));
    if (!row) return false;

    const synced = await withdrawalService.syncWithdrawal(row);
    if (!synced || !["PENDING", "PROCESSING"].includes(synced.wdrl_status)) return true;

    // La consulta no dio un estado final: se usa el del evento firmado,
    // siempre que el monto sea el del retiro.
    const source = transaction || payout;
    const expected = Number(row.wdrl_net_amount) * 100;
    if (Number(source.amountInCents) !== expected) {
      throw new Error(`Monto del evento (${source.amountInCents}) distinto al del retiro ${row.wdrl_id} (${expected}).`);
    }
    await withdrawalService.applyProviderResult(row.wdrl_id, {
      state: transaction ? providers.mapTransactionStatus(transaction.status) : providers.mapPayoutStatus(payout.status),
      providerStatus: String(source.status || "").slice(0, 30),
      transactionId: transaction?.id ? String(transaction.id) : null,
      payoutId: payoutId ? String(payoutId) : null,
      reason: providers.failureText(transaction?.failureReason),
    });
    return true;
  });
  res.json({ ok: true });
});

module.exports = {
  getSummary,
  getMovements,
  getSales,
  getPayoutAccount,
  savePayoutAccount,
  requestWithdrawal,
  listWithdrawals,
  getWithdrawal,
  payoutsWebhook,
};
