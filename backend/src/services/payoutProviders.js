// ============================================================
// Proveedores de desembolso (retiro del vendedor).
//
// Todos exponen la misma interfaz, así el resto del backend no cambia
// al pasar de pruebas a producción:
//   dispatch(withdrawal, destination) → { state, providerStatus, payoutId?, transactionId?, reason? }
//   fetchStatus(withdrawal)           → mismo formato (o null si no aplica)
// donde state ∈ PROCESSING | PAID | FAILED.
//
// - SimulatedProvider: MODO PRUEBA. No mueve dinero. Se usa mientras el
//   comercio no tenga activo el producto "Pagos a terceros" de Wompi.
// - ManualProvider: el admin hace la transferencia por fuera y la
//   marca pagada/fallida desde /api/admin/withdrawals/:id.
// - WompiPayoutsProvider: API oficial "Pagos a terceros" de Wompi.
//   https://docs.wompi.co/en/docs/colombia/crea-tu-primer-lote/
//   https://docs.wompi.co/en/docs/colombia/sandbox-pagos-a-terceros/
// ============================================================

const PAYOUTS_ENV = (process.env.WOMPI_PAYOUTS_ENV || process.env.WOMPI_ENV || "sandbox").toLowerCase() === "production"
  ? "production"
  : "sandbox";
const PAYOUTS_BASE = PAYOUTS_ENV === "production"
  ? "https://api.payouts.wompi.co/v1"
  : "https://api.sandbox.payouts.wompi.co/v1";

const PAYOUTS_API_KEY = process.env.WOMPI_PAYOUTS_API_KEY || "";
const PAYOUTS_PRINCIPAL_ID = process.env.WOMPI_PAYOUTS_USER_PRINCIPAL_ID || "";
const PAYOUTS_ACCOUNT_ID = process.env.WOMPI_PAYOUTS_ACCOUNT_ID || ""; // de GET /accounts
const PAYOUTS_EVENTS_SECRET = process.env.WOMPI_PAYOUTS_EVENTS_SECRET || "";
// Solo sandbox: fuerza el resultado simulado por Wompi (APPROVED | FAILED).
const PAYOUTS_SANDBOX_STATUS = (process.env.WOMPI_PAYOUTS_SANDBOX_STATUS || "").toUpperCase();

class ProviderError extends Error {
  // definitive = true → el proveedor rechazó la solicitud (el dinero no
  // salió): se puede devolver el saldo al vendedor con seguridad.
  constructor(message, definitive) {
    super(message);
    this.definitive = definitive;
  }
}

// ---------------- Simulado ----------------
const SimulatedProvider = {
  mode: "SIMULATED",
  isConfigured: () => true,
  async dispatch(withdrawal, _destination, { simulateResult } = {}) {
    const result = (simulateResult || process.env.SIMULATED_PAYOUT_RESULT || "APPROVED").toUpperCase();
    if (result === "FAILED") {
      return { state: "FAILED", providerStatus: "SIMULATED_FAILED", reason: "Fallo simulado (modo prueba)." };
    }
    return { state: "PAID", providerStatus: "SIMULATED_APPROVED", transactionId: `SIM-${withdrawal.wdrl_reference}` };
  },
  async fetchStatus() {
    return null;
  },
};

// ---------------- Manual ----------------
const ManualProvider = {
  mode: "MANUAL",
  isConfigured: () => true,
  async dispatch() {
    return { state: "PROCESSING", providerStatus: "AWAITING_ADMIN" };
  },
  async fetchStatus() {
    return null;
  },
};

// ---------------- Wompi Pagos a terceros ----------------
function payoutsHeaders(idempotencyKey) {
  const headers = {
    "Content-Type": "application/json",
    "x-api-key": PAYOUTS_API_KEY,
    "user-principal-id": PAYOUTS_PRINCIPAL_ID,
  };
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
  return headers;
}

async function payoutsRequest(method, path, { body, idempotencyKey } = {}) {
  let resp;
  try {
    resp = await fetch(`${PAYOUTS_BASE}${path}`, {
      method,
      headers: payoutsHeaders(idempotencyKey),
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    // Error de red: no sabemos si Wompi recibió la orden → NO definitivo.
    throw new ProviderError(`No se pudo contactar a Wompi Payouts: ${err.message}`, false);
  }
  const text = await resp.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!resp.ok) {
    const detail = data?.error?.reason || data?.error?.messages || data?.message || text;
    const msg = `Wompi Payouts respondió ${resp.status}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`;
    // 4xx (salvo 409/429) = solicitud rechazada → definitivo. 5xx = incierto.
    const definitive = resp.status >= 400 && resp.status < 500 && ![408, 409, 429].includes(resp.status);
    throw new ProviderError(msg.slice(0, 250), definitive);
  }
  return data;
}

let banksCache = null;
async function listBanks() {
  if (banksCache && banksCache.expires > Date.now()) return banksCache.list;
  const data = await payoutsRequest("GET", "/banks");
  const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  banksCache = { list, expires: Date.now() + 6 * 60 * 60 * 1000 };
  return list;
}

const normalize = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

// bankId que exige Wompi. Para Nequi/Daviplata se busca la entidad con
// ese nombre en GET /banks. Si no aparece, se falla con un mensaje
// claro en vez de adivinar un id.
async function resolveBankId(destination) {
  if (destination.providerBankId) return destination.providerBankId;
  const wanted = destination.type === "BANK" ? normalize(destination.bankName) : destination.type;
  const banks = await listBanks();
  const match = banks.find((b) => normalize(b.name || b.bankName || b.description).includes(wanted));
  const id = match && (match.id || match.bankId || match.code);
  if (!id) {
    throw new ProviderError(
      `No se encontró "${wanted}" en la lista de bancos de Wompi Payouts (GET /banks). Configura el bankId de la cuenta.`,
      true
    );
  }
  return id;
}

function mapTransactionStatus(status) {
  const s = String(status || "").toUpperCase();
  if (s === "APPROVED") return "PAID";
  if (["FAILED", "CANCELLED", "REJECTED"].includes(s)) return "FAILED";
  return "PROCESSING"; // PENDING | PROCESSING
}

// Estado del LOTE (evento payout.updated). Cada retiro es un lote de
// una sola transacción, así que el pago total equivale a pagado.
function mapPayoutStatus(status) {
  const s = String(status || "").toUpperCase();
  if (s === "TOTAL_PAYMENT") return "PAID";
  if (["REJECTED", "NOT_APPROVED"].includes(s)) return "FAILED";
  return "PROCESSING"; // PENDING | PENDING_APPROVAL | PARTIAL_PAYMENT
}

// failureReason llega como texto o como { code, message }.
function failureText(reason) {
  if (!reason) return null;
  if (typeof reason === "string") return reason;
  return [reason.code, reason.message].filter(Boolean).join(": ") || null;
}

// La documentación no muestra la respuesta de las consultas: se acepta
// una lista directa, una lista paginada o un objeto único.
function extractList(data) {
  const d = data?.data ?? data;
  if (Array.isArray(d)) return d;
  for (const key of ["records", "items", "transactions", "data"]) {
    if (Array.isArray(d?.[key])) return d[key];
  }
  return d && typeof d === "object" && d.status ? [d] : [];
}

const WompiPayoutsProvider = {
  mode: "WOMPI_PAYOUTS",
  env: PAYOUTS_ENV,
  baseUrl: PAYOUTS_BASE,
  eventsSecret: PAYOUTS_EVENTS_SECRET,
  isConfigured: () => !!(PAYOUTS_API_KEY && PAYOUTS_PRINCIPAL_ID && PAYOUTS_ACCOUNT_ID),

  async dispatch(withdrawal, destination) {
    if (!this.isConfigured()) {
      throw new ProviderError("Wompi Payouts no está configurado (WOMPI_PAYOUTS_API_KEY, _USER_PRINCIPAL_ID, _ACCOUNT_ID).", true);
    }
    const bankId = await resolveBankId(destination);
    const transaction = {
      legalIdType: destination.holderDocType || "CC",
      legalId: destination.holderDocument,
      bankId,
      // Nequi y Daviplata son depósitos de bajo monto que Wompi recibe
      // como cuenta de AHORROS con el número de celular. Verifícalo en
      // tu sandbox con GET /banks antes de salir a producción.
      accountType: destination.type === "BANK" ? destination.accountType : "AHORROS",
      accountNumber: destination.number,
      name: destination.holderName,
      email: destination.email,
      amount: Number(withdrawal.wdrl_net_amount) * 100, // centavos
      reference: withdrawal.wdrl_reference,
    };
    if (PAYOUTS_ENV === "sandbox" && ["APPROVED", "FAILED"].includes(PAYOUTS_SANDBOX_STATUS)) {
      transaction.transactionStatus = PAYOUTS_SANDBOX_STATUS;
    }

    const data = await payoutsRequest("POST", "/payouts", {
      idempotencyKey: withdrawal.wdrl_reference, // reintentos seguros por 24 h
      body: {
        reference: `L-${withdrawal.wdrl_reference}`,
        accountId: PAYOUTS_ACCOUNT_ID,
        paymentType: "PROVIDERS",
        transactions: [transaction],
      },
    });
    const payout = data?.data || data || {};
    return {
      state: "PROCESSING",
      providerStatus: String(payout.status || "PENDING").slice(0, 30),
      payoutId: payout.id ? String(payout.id) : null,
    };
  },

  // GET /transactions/{reference} — estado de la transacción del lote.
  async fetchStatus(withdrawal) {
    if (!this.isConfigured() || !withdrawal.wdrl_reference) return null;
    const data = await payoutsRequest("GET", `/transactions/${encodeURIComponent(withdrawal.wdrl_reference)}`);
    const tx = extractList(data)[0];
    if (!tx) return null;
    return {
      state: mapTransactionStatus(tx.status),
      providerStatus: String(tx.status || "").slice(0, 30),
      transactionId: tx.id ? String(tx.id) : null,
      reason: failureText(tx.failureReason) || tx.statusMessage || null,
    };
  },
};

const PROVIDERS = { simulated: SimulatedProvider, manual: ManualProvider, wompi: WompiPayoutsProvider };
const BY_MODE = { SIMULATED: SimulatedProvider, MANUAL: ManualProvider, WOMPI_PAYOUTS: WompiPayoutsProvider };

function getProvider(payoutModeSetting) {
  return PROVIDERS[payoutModeSetting] || SimulatedProvider;
}

function providerForWithdrawal(withdrawal) {
  return BY_MODE[withdrawal.wdrl_mode] || null;
}

module.exports = {
  ProviderError,
  SimulatedProvider,
  ManualProvider,
  WompiPayoutsProvider,
  getProvider,
  providerForWithdrawal,
  mapTransactionStatus,
  mapPayoutStatus,
  failureText,
  extractList,
};
