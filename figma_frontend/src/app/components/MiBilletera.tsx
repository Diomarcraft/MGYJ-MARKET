import { motion } from "motion/react";
import {
  ArrowLeft, Wallet, Building2, Smartphone, Clock, CheckCircle2, AlertCircle, History,
  TrendingUp, Percent, Hourglass, ArrowDownToLine, FlaskConical, RefreshCw, ShieldCheck,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { BarraPagina } from "./BarraPagina";
import { VerificacionIdentidad } from "./VerificacionIdentidad";
import { useUser } from "../context/UserContext";

interface MiBilleteraProps {
  onNavigate: (view: string) => void;
}

// La billetera es CONTABLE: muestra lo que MGYJ MARKET le debe al
// vendedor por sus ventas confirmadas. Todos los montos los calcula el
// backend; esta pantalla solo los muestra y pide retiros.

type AccountType = "BANK" | "NEQUI" | "DAVIPLATA";
type WithdrawalStatus = "PENDING" | "PROCESSING" | "PAID" | "FAILED" | "REJECTED";

interface PayoutAccount {
  type: AccountType;
  bankName: string;
  accountType: string;
  numberLast4: string;
  holderName: string;
  holderDocType: string;
  holderDocumentLast4: string;
}

interface WithdrawalRow {
  id: number;
  amount: number;
  grossAmount: number;
  commission: number;
  status: WithdrawalStatus;
  mode: "LEGACY" | "SIMULATED" | "MANUAL" | "WOMPI_PAYOUTS";
  isTestMode: boolean;
  failureReason: string | null;
  destination: { type: AccountType; bankName: string; numberLast4: string } | null;
  requestedAt: string;
  processedAt: string | null;
}

interface Movement {
  id: number;
  type: string;
  label: string;
  bucket: "AVAILABLE" | "PENDING" | "PROCESSING";
  amount: number;
  description: string;
  createdAt: string;
  sale: { orderId: number; kind?: "ITEM" | "SHIPPING"; gross: number; commission: number; commissionRate: number; net: number } | null;
}

interface PendingRelease {
  orderId: number;
  products: string;
  net: number;
  availableAt: string | null;
  claimOpen: boolean;
}

interface Summary {
  commissionRate: number;
  holdDays: number;
  releaseMode?: "delivery" | "time";
  cooldownDays: number;
  minWithdrawal: number;
  paymentsEnvironment: "sandbox" | "production";
  payout: { mode: string; isTestMode: boolean; configured: boolean };
  balances: {
    available: number;
    pending: number;
    processing: number;
    withdrawn: number;
    salesGross: number;
    commission: number;
    net: number;
  };
  payoutAccount: PayoutAccount | null;
  encryptionReady: boolean;
  nextAvailableAt: string | null;
  pendingReleases?: PendingRelease[];
  withdrawAnytime?: boolean; // administrador: sin tiempos de espera
  serverTime?: string;
  hasActiveWithdrawal: boolean;
  canWithdrawNow: boolean;
  withdrawals: WithdrawalRow[];
  movements: Movement[];
}

const fieldCls = "w-full px-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]";

const cop = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;
const toDate = (s: string | null) => (s ? new Date(String(s).replace(" ", "T")) : null);

// "2 días 4 h 15 min" / "3 h 20 min 5 s" / "45 s"
function formatRemaining(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (d > 0) return `${d} día${d !== 1 ? "s" : ""} ${h} h ${m} min`;
  if (h > 0) return `${h} h ${m} min ${sec} s`;
  if (m > 0) return `${m} min ${sec} s`;
  return `${sec} s`;
}

const fmtDateTime = (d: Date) =>
  d.toLocaleString("es-CO", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
const fmtDate = (s: string | null) =>
  toDate(s)?.toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) ?? "";

const STATUS_LABEL: Record<WithdrawalStatus, { text: string; cls: string }> = {
  PENDING: { text: "Solicitado", cls: "bg-amber-100 text-amber-700" },
  PROCESSING: { text: "En proceso", cls: "bg-blue-100 text-blue-700" },
  PAID: { text: "Pagado", cls: "bg-green-100 text-green-700" },
  FAILED: { text: "Fallido", cls: "bg-red-100 text-red-700" },
  REJECTED: { text: "Rechazado", cls: "bg-red-100 text-red-700" },
};

const MOVEMENT_SIGN: Record<string, number> = {
  SALE_CREDIT: 1,
  SALE_RELEASE: 0,
  SALE_REVERSAL: -1,
  WITHDRAWAL_HOLD: -1,
  WITHDRAWAL_PAID: 0,
  WITHDRAWAL_RELEASE: 1,
  COD_COMMISSION: -1,
  COD_COMMISSION_REVERSAL: 1,
};

const ACCOUNT_LABEL: Record<AccountType, string> = { BANK: "Cuenta bancaria", NEQUI: "Nequi", DAVIPLATA: "Daviplata" };

export function MiBilletera({ onNavigate }: MiBilleteraProps) {
  const { currentUser } = useUser();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [accType, setAccType] = useState<AccountType>("NEQUI");
  const [bankName, setBankName] = useState("");
  const [accountType, setAccountType] = useState("AHORROS");
  const [accountNumber, setAccountNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [holderName, setHolderName] = useState("");
  const [holderDocType, setHolderDocType] = useState("CC");
  const [holderDocument, setHolderDocument] = useState("");
  const [editingAccount, setEditingAccount] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);

  const [amount, setAmount] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [refreshingId, setRefreshingId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [accountMsg, setAccountMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Diferencia entre el reloj del servidor y el del navegador, para que la
  // cuenta regresiva sea correcta aunque el computador tenga la hora mal.
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const serverNow = now + clockOffset;

  const load = async () => {
    setError(null);
    try {
      const data = await api.get<Summary>("/wallet/summary");
      if (data.serverTime) setClockOffset(new Date(data.serverTime).getTime() - Date.now());
      setSummary(data);
      setAmount(data.balances.available > 0 ? String(data.balances.available) : "");
      if (data.payoutAccount) {
        setAccType(data.payoutAccount.type);
        setBankName(data.payoutAccount.type === "BANK" ? data.payoutAccount.bankName : "");
        setAccountType(data.payoutAccount.accountType || "AHORROS");
        setHolderName(data.payoutAccount.holderName);
        setHolderDocType(data.payoutAccount.holderDocType || "CC");
      } else {
        setEditingAccount(true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar tu billetera.");
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const reloadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!summary) return;
    const targets = [
      ...(summary.pendingReleases ?? []).filter((r) => !r.claimOpen).map((r) => r.availableAt),
      summary.nextAvailableAt,
    ].filter((x): x is string => !!x);
    const due = targets.find((t) => new Date(t).getTime() <= serverNow);
    if (due && reloadedFor.current !== due) {
      reloadedFor.current = due;
      load();
    }
  }, [serverNow, summary]);

  const handleSaveAccount = async () => {
    setAccountMsg(null);
    if (!holderName.trim() || !holderDocument.trim()) {
      setAccountMsg({ type: "error", text: "Escribe el nombre y el documento del titular." });
      return;
    }
    if (accType === "BANK" && (!bankName.trim() || !accountNumber.trim())) {
      setAccountMsg({ type: "error", text: "Completa el banco y el número de cuenta." });
      return;
    }
    if (accType !== "BANK" && !/^3\d{9}$/.test(phone)) {
      setAccountMsg({ type: "error", text: "Escribe el celular de 10 dígitos (empieza por 3)." });
      return;
    }
    setSavingAccount(true);
    try {
      await api.put("/wallet/payout-account", {
        type: accType, bankName, accountType, accountNumber, phone, holderName, holderDocType, holderDocument,
      });
      setAccountMsg({ type: "ok", text: "Método de retiro guardado. El número se guarda cifrado." });
      setAccountNumber("");
      setPhone("");
      setHolderDocument("");
      setEditingAccount(false);
      await load();
    } catch (err) {
      setAccountMsg({ type: "error", text: err instanceof ApiError ? err.message : "No se pudo guardar el método de retiro." });
    }
    setSavingAccount(false);
  };

  const handleWithdraw = async () => {
    if (!summary) return;
    setActionMsg(null);
    const value = Number(amount);
    if (!Number.isInteger(value) || value <= 0) {
      setActionMsg({ type: "error", text: "Escribe un monto válido, sin puntos ni decimales." });
      return;
    }
    setWithdrawing(true);
    try {
      const { withdrawal } = await api.post<{ withdrawal: WithdrawalRow }>("/wallet/withdrawals", { amount: value });
      const text =
        withdrawal.status === "PAID"
          ? withdrawal.isTestMode
            ? `Retiro de ${cop(withdrawal.amount)} COP completado en MODO PRUEBA (no se movió dinero real).`
            : `Retiro de ${cop(withdrawal.amount)} COP pagado.`
          : withdrawal.status === "FAILED"
            ? `El retiro falló: ${withdrawal.failureReason || "intenta de nuevo"}. El dinero volvió a tu saldo.`
            : `Retiro de ${cop(withdrawal.amount)} COP en proceso. Te avisaremos cuando se complete.`;
      setActionMsg({ type: withdrawal.status === "FAILED" ? "error" : "ok", text });
      await load();
    } catch (err) {
      setActionMsg({ type: "error", text: err instanceof ApiError ? err.message : "No se pudo solicitar el retiro." });
    }
    setWithdrawing(false);
  };

  const refreshWithdrawal = async (id: number) => {
    setRefreshingId(id);
    try {
      await api.get(`/wallet/withdrawals/${id}`);
      await load();
    } catch {
      /* el estado se muestra igual con lo que haya */
    }
    setRefreshingId(null);
  };

  if (loading) {
    return <div className="size-full flex items-center justify-center text-muted-foreground">Cargando…</div>;
  }

  const b = summary?.balances;
  const pct = summary ? `${Number((summary.commissionRate * 100).toFixed(2))}%` : "5%";
  const nextDate = toDate(summary?.nextAvailableAt ?? null);
  const inCooldown = !!nextDate && nextDate.getTime() > serverNow;
  const releases = (summary?.pendingReleases ?? []).filter((r) => r.availableAt);
  const nextRelease = releases.find((r) => !r.claimOpen) ?? null;
  const nextReleaseAt = nextRelease ? new Date(nextRelease.availableAt as string) : null;

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-8">
          <button aria-label="Volver" onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-foreground">Mi Billetera</h1>
          {summary?.payout.isTestMode && (
            <span className="ml-auto flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-purple-100 text-purple-700">
              <FlaskConical className="w-3.5 h-3.5" />
              Modo prueba
            </span>
          )}
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>
        )}

        {summary && b && (
          <>
            {/* Saldo disponible */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
              className="bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] rounded-2xl shadow-lg p-6 text-white mb-6">
              <div className="flex items-center gap-2 mb-1 text-white/80">
                <Wallet className="w-4 h-4" />
                <span className="text-sm">Saldo disponible</span>
              </div>
              <p className="text-3xl font-bold mb-4">{cop(b.available)} COP</p>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/80">
                <span>Disponible para retirar: {cop(Math.max(b.available, 0))} COP</span>
                <span>Comisión actual: {pct} para ventas nuevas (cada venta conserva la tasa con la que se cobró)</span>
              </div>
            </motion.div>

            {/* Resumen */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 }}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              {[
                { icon: <TrendingUp className="w-4 h-4 text-[#2d7a3a]" />, label: "Ventas", value: b.salesGross },
                { icon: <Percent className="w-4 h-4 text-[#1a2e5a]" />, label: "Comisiones cobradas", value: b.commission },
                { icon: <Hourglass className="w-4 h-4 text-amber-600" />, label: "Pendiente", value: b.pending + b.processing },
                { icon: <ArrowDownToLine className="w-4 h-4 text-green-600" />, label: "Retirado", value: b.withdrawn },
              ].map((card) => (
                <div key={card.label} className="bg-white rounded-2xl shadow-sm border border-border p-4">
                  <div className="flex items-center gap-1.5 mb-1">
                    {card.icon}
                    <span className="text-xs text-muted-foreground">{card.label}</span>
                  </div>
                  <p className="text-foreground font-semibold">{cop(card.value)}</p>
                </div>
              ))}
            </motion.div>
            {(b.pending > 0 || b.processing > 0) && (
              <p className="text-xs text-muted-foreground -mt-4 mb-6">
                Pendiente = {cop(b.pending)} de ventas {summary.releaseMode === "delivery"
                  ? `por confirmar entrega (se liberan solas a los ${summary.holdDays} días)`
                  : `en retención${summary.holdDays > 0 ? ` (${summary.holdDays} días)` : ""}`} + {cop(b.processing)} en retiros en curso.
              </p>
            )}

            {/* Cuándo puedo retirar: cuenta regresiva */}
            {(releases.length > 0 || inCooldown) && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 }}
                className="bg-white rounded-2xl shadow-sm border border-border p-6 mb-6">
                <h3 className="text-foreground mb-3 flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-600" />
                  ¿Cuándo puedo retirar?
                </h3>

                {nextRelease && nextReleaseAt && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 mb-3">
                    <p className="text-xs text-amber-800 mb-1">Tu próximo dinero estará disponible para retirar en</p>
                    <p className="text-2xl font-bold text-amber-900">{formatRemaining(nextReleaseAt.getTime() - serverNow)}</p>
                    <p className="text-sm text-amber-800 mt-1">
                      {cop(nextRelease.net)} COP · {fmtDateTime(nextReleaseAt)}
                    </p>
                    {summary.releaseMode === "delivery" && (
                      <p className="text-xs text-amber-700 mt-2">
                        Puede ser antes: se libera en cuanto el comprador confirme que recibió el pedido.
                      </p>
                    )}
                  </div>
                )}

                {inCooldown && nextDate && (
                  <p className="text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg p-3 mb-3">
                    Además, entre un retiro y otro deben pasar {summary.cooldownDays} días: podrás solicitar el próximo en{" "}
                    <strong>{formatRemaining(nextDate.getTime() - serverNow)}</strong>.
                  </p>
                )}

                {releases.length > 0 && (
                  <div className="divide-y divide-border">
                    {releases.map((r) => {
                      const at = new Date(r.availableAt as string);
                      return (
                        <div key={r.orderId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                          <div className="min-w-0">
                            <p className="text-foreground truncate">Pedido #{r.orderId} · {r.products}</p>
                            <p className="text-xs text-muted-foreground">
                              {r.claimOpen
                                ? "Retenido: el pedido tiene un reclamo abierto (se libera cuando se resuelva)"
                                : `Se libera el ${fmtDateTime(at)}`}
                            </p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="font-semibold text-foreground">{cop(r.net)}</p>
                            <p className={`text-xs ${r.claimOpen ? "text-orange-600" : "text-amber-700"}`}>
                              {r.claimOpen ? "En reclamo" : `en ${formatRemaining(at.getTime() - serverNow)}`}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {/* Verificación de identidad (antes del primer retiro) */}
            <VerificacionIdentidad esEmpresa={!!currentUser?.isCompany} />

            {/* Retirar */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
              className="bg-white rounded-2xl shadow-sm border border-border p-6 mb-6">
              <h3 className="text-foreground mb-3">Solicitar retiro</h3>

              {summary.payout.isTestMode && (
                <p className="text-sm text-purple-700 bg-purple-50 border border-purple-200 rounded-lg p-3 mb-3 flex items-start gap-2">
                  <FlaskConical className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  {summary.payout.mode === "SIMULATED"
                    ? "Modo prueba: el retiro se registra y descuenta de tu saldo, pero no se envía dinero real."
                    : "Sandbox de Wompi Pagos a terceros: las transacciones son simuladas por Wompi."}
                </p>
              )}
              {summary.withdrawAnytime && (
                <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg p-3 mb-3 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  Como administrador puedes retirar en cualquier momento: tus ventas quedan disponibles al instante y no hay días de espera entre retiros.
                </p>
              )}
              {!summary.payout.configured && (
                <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  Los retiros todavía no están habilitados en la plataforma.
                </p>
              )}
              {!summary.payoutAccount && (
                <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  Primero configura tu método de retiro más abajo.
                </p>
              )}
              {summary.hasActiveWithdrawal && (
                <p className="text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg p-3 mb-3 flex items-start gap-2">
                  <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  Tienes un retiro en proceso. Podrás solicitar otro cuando termine.
                </p>
              )}
              {inCooldown && nextDate && (
                <p className="text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg p-3 mb-3 flex items-start gap-2">
                  <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>
                    Solo puedes retirar cada {summary.cooldownDays} días. Podrás solicitar tu próximo retiro en{" "}
                    <strong>{formatRemaining(nextDate.getTime() - serverNow)}</strong> ({fmtDateTime(nextDate)}).
                  </span>
                </p>
              )}
              {actionMsg && (
                <p className={`text-sm rounded-lg p-3 mb-3 flex items-start gap-2 ${actionMsg.type === "ok" ? "text-green-700 bg-green-50 border border-green-200" : "text-red-700 bg-red-50 border border-red-200"}`}>
                  {actionMsg.type === "ok" ? <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />}
                  {actionMsg.text}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
                <div className="relative flex-1">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                  <input
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
                    inputMode="numeric"
                    placeholder="Monto a retirar"
                    aria-label="Monto a retirar en pesos"
                    className={`${fieldCls} pl-8`}
                    disabled={!summary.canWithdrawNow}
                  />
                </div>
                <motion.button
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                  onClick={handleWithdraw}
                  disabled={!summary.canWithdrawNow || withdrawing}
                  className="px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-lg disabled:opacity-50"
                >
                  {withdrawing ? "Solicitando…" : "Solicitar retiro"}
                </motion.button>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Mínimo {cop(summary.minWithdrawal)} COP · máximo tu saldo disponible ({cop(Math.max(b.available, 0))} COP).
              </p>
            </motion.div>

            {/* Método de retiro */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
              className="bg-white rounded-2xl shadow-sm border border-border p-6 mb-6">
              <h3 className="text-foreground mb-4">Método de retiro</h3>

              {summary.payoutAccount && !editingAccount ? (
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#1a2e5a]/6 flex items-center justify-center">
                      {summary.payoutAccount.type === "BANK"
                        ? <Building2 className="w-5 h-5 text-[#1a2e5a]" />
                        : <Smartphone className="w-5 h-5 text-[#1a2e5a]" />}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {summary.payoutAccount.type === "BANK"
                          ? `${summary.payoutAccount.bankName} · ${summary.payoutAccount.accountType === "CORRIENTE" ? "Corriente" : "Ahorros"}`
                          : ACCOUNT_LABEL[summary.payoutAccount.type]}{" "}
                        •••• {summary.payoutAccount.numberLast4}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {summary.payoutAccount.holderName} · {summary.payoutAccount.holderDocType} ••••{summary.payoutAccount.holderDocumentLast4}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => { setEditingAccount(true); setAccountMsg(null); }}
                    className="px-4 py-2 border-2 border-[#1a2e5a] text-[#1a2e5a] rounded-lg text-sm hover:bg-[#1a2e5a]/6 transition-colors"
                  >
                    Cambiar
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-3 mb-4">
                    {(["NEQUI", "DAVIPLATA", "BANK"] as AccountType[]).map((t) => (
                      <button key={t} onClick={() => setAccType(t)}
                        className={`p-3 rounded-xl border-2 text-center transition-all ${accType === t ? "border-[#1a2e5a] bg-[#1a2e5a]/6" : "border-border hover:border-[#1a2e5a]/40"}`}>
                        {t === "BANK"
                          ? <Building2 className="w-5 h-5 mx-auto mb-1 text-[#1a2e5a]" />
                          : <Smartphone className="w-5 h-5 mx-auto mb-1 text-[#1a2e5a]" />}
                        <span className="text-xs font-medium">{ACCOUNT_LABEL[t]}</span>
                      </button>
                    ))}
                  </div>

                  <div className="space-y-3">
                    {accType === "BANK" ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Banco (ej. Bancolombia)" aria-label="Banco" className={fieldCls} />
                        <select value={accountType} onChange={(e) => setAccountType(e.target.value)} aria-label="Tipo de cuenta" className={fieldCls}>
                          <option value="AHORROS">Ahorros</option>
                          <option value="CORRIENTE">Corriente</option>
                        </select>
                        <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="Número de cuenta" aria-label="Número de cuenta" className={`${fieldCls} sm:col-span-2`} />
                      </div>
                    ) : (
                      <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, "").slice(0, 10))} inputMode="numeric" placeholder={`Celular registrado en ${ACCOUNT_LABEL[accType]}`} aria-label={`Celular registrado en ${ACCOUNT_LABEL[accType]}`} className={fieldCls} />
                    )}
                    <input value={holderName} onChange={(e) => setHolderName(e.target.value)} placeholder="Nombre completo del titular" aria-label="Nombre completo del titular" className={fieldCls} />
                    <div className="grid grid-cols-3 gap-3">
                      <select value={holderDocType} onChange={(e) => setHolderDocType(e.target.value)} aria-label="Tipo de documento del titular" className={fieldCls}>
                        <option value="CC">CC</option>
                        <option value="CE">CE</option>
                        <option value="NIT">NIT</option>
                      </select>
                      <input value={holderDocument} onChange={(e) => setHolderDocument(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="Documento del titular" aria-label="Documento del titular" className={`${fieldCls} col-span-2`} />
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground mt-3 flex items-start gap-1.5">
                    <ShieldCheck className="w-4 h-4 flex-shrink-0 text-[#2d7a3a]" />
                    Nunca te pediremos claves, tarjetas ni códigos. El número se guarda cifrado y solo mostramos los últimos 4 dígitos.
                  </p>

                  {accountMsg && (
                    <p className={`text-sm rounded-lg p-3 mt-3 flex items-start gap-2 ${accountMsg.type === "ok" ? "text-green-700 bg-green-50 border border-green-200" : "text-red-700 bg-red-50 border border-red-200"}`}>
                      {accountMsg.type === "ok" ? <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />}
                      {accountMsg.text}
                    </p>
                  )}

                  <div className="flex gap-3 mt-4">
                    <motion.button
                      whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                      onClick={handleSaveAccount}
                      disabled={savingAccount || !summary.encryptionReady}
                      className="px-6 py-3 bg-[#1a2e5a] text-white rounded-lg disabled:opacity-50"
                    >
                      {savingAccount ? "Guardando…" : "Guardar método de retiro"}
                    </motion.button>
                    {summary.payoutAccount && (
                      <button onClick={() => setEditingAccount(false)} className="px-4 py-3 text-sm text-muted-foreground hover:text-foreground">
                        Cancelar
                      </button>
                    )}
                  </div>
                </>
              )}
              {accountMsg && !editingAccount && (
                <p className="text-sm text-green-700 mt-3">{accountMsg.text}</p>
              )}
            </motion.div>

            {/* Historial de movimientos */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}
              className="bg-white rounded-2xl shadow-sm border border-border p-6 mb-6">
              <div className="flex items-center gap-2 mb-4">
                <History className="w-5 h-5 text-[#1a2e5a]" />
                <h3 className="text-foreground">Historial de movimientos</h3>
              </div>
              {summary.movements.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aún no tienes movimientos. Cuando un comprador pague uno de tus productos, la venta aparecerá aquí.</p>
              ) : (
                <div className="divide-y divide-border">
                  {summary.movements.map((m) => {
                    // Signo según cómo afecta lo que el vendedor puede retirar.
                    const sign = MOVEMENT_SIGN[m.type] ?? 0;
                    const amountTxt = `${sign > 0 ? "+" : sign < 0 ? "−" : ""}${cop(Math.abs(m.amount))}`;
                    return (
                      <div key={m.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground">{m.label}</p>
                          <p className="text-xs text-muted-foreground break-words">
                            {m.sale
                              ? m.sale.kind === "SHIPPING"
                                ? `Pedido #${m.sale.orderId} · envío que cobraste (sin comisión)`
                                : `Pedido #${m.sale.orderId} · venta ${cop(m.sale.gross)} − comisión ${cop(m.sale.commission)} (${Number((m.sale.commissionRate * 100).toFixed(2))}%)`
                              : m.description}
                          </p>
                          <p className="text-xs text-muted-foreground">{fmtDate(m.createdAt)}</p>
                        </div>
                        <span className={`text-sm font-semibold flex-shrink-0 ${sign > 0 ? "text-green-600" : sign < 0 ? "text-foreground" : "text-muted-foreground"}`}>
                          {amountTxt}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>

            {/* Retiros */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
              className="bg-white rounded-2xl shadow-sm border border-border p-6">
              <div className="flex items-center gap-2 mb-4">
                <ArrowDownToLine className="w-5 h-5 text-[#1a2e5a]" />
                <h3 className="text-foreground">Retiros</h3>
              </div>
              {summary.withdrawals.length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no has solicitado ningún retiro.</p>
              ) : (
                <div className="divide-y divide-border">
                  {summary.withdrawals.map((w) => (
                    <div key={w.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          {cop(w.amount)} COP
                          {w.isTestMode && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 align-middle">PRUEBA</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {fmtDate(w.requestedAt)}
                          {w.destination && ` · ${ACCOUNT_LABEL[w.destination.type] ?? w.destination.type} ••••${w.destination.numberLast4}`}
                          {w.mode === "LEGACY" && w.commission > 0 && ` · bruto ${cop(w.grossAmount)} − comisión ${cop(w.commission)}`}
                        </p>
                        {w.status === "FAILED" && w.failureReason && (
                          <p className="text-xs text-red-600">{w.failureReason}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {(w.status === "PENDING" || w.status === "PROCESSING") && w.mode === "WOMPI_PAYOUTS" && (
                          <button onClick={() => refreshWithdrawal(w.id)} title="Actualizar estado" aria-label="Actualizar estado" className="p-1.5 hover:bg-muted rounded-lg">
                            <RefreshCw className={`w-4 h-4 text-muted-foreground ${refreshingId === w.id ? "animate-spin" : ""}`} />
                          </button>
                        )}
                        <span className={`text-xs px-2.5 py-1 rounded-full ${STATUS_LABEL[w.status]?.cls ?? "bg-muted"}`}>
                          {STATUS_LABEL[w.status]?.text ?? w.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </>
        )}
      </div>
    </div>
  );
}
