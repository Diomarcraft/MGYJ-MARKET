import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

type EstadoRetiro = "PENDING" | "PROCESSING" | "PAID" | "FAILED" | "REJECTED";
type TipoCuenta = "BANK" | "NEQUI" | "DAVIPLATA";

interface Retiro {
  id: number;
  amount: number;
  status: EstadoRetiro;
  mode: "MANUAL" | "SIMULATED" | "WOMPI_PAYOUTS";
  reference: string;
  providerStatus: string | null;
  failureReason: string | null;
  destination: { type: TipoCuenta; bankName: string; numberLast4: string } | null;
  requestedAt: string;
  processedAt: string | null;
  sellerId: number;
  sellerEmail: string;
  holderName: string | null;
}

interface DatosDesembolso {
  destination: {
    type: TipoCuenta;
    bankName: string;
    accountType: string;
    number: string;
    holderName: string;
    holderDocType: string;
    holderDocument: string;
  };
  changedSinceRequest: boolean;
}

const cop = (n: number) => `$${Number(n || 0).toLocaleString("es-CO")} COP`;
const fecha = (s: string | null) => (s ? new Date(s).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : "");
const TIPO: Record<TipoCuenta, string> = { BANK: "Cuenta bancaria", NEQUI: "Nequi", DAVIPLATA: "Daviplata" };
const ESTADO: Record<EstadoRetiro, { text: string; cls: string }> = {
  PENDING: { text: "Por pagar", cls: "bg-orange-100 text-orange-700" },
  PROCESSING: { text: "En proceso", cls: "bg-blue-100 text-blue-700" },
  PAID: { text: "Pagado", cls: "bg-green-100 text-green-700" },
  FAILED: { text: "Fallido (saldo devuelto)", cls: "bg-red-100 text-red-700" },
  REJECTED: { text: "Rechazado", cls: "bg-muted text-muted-foreground" },
};

// Retiros de vendedores con PAYOUT_MODE=manual: el admin hace la
// transferencia por fuera (Nequi, Daviplata o banco) y aquí la registra.
// "Marcar pagado" descuenta el saldo en proceso del vendedor; "No se pudo
// pagar" le devuelve el dinero a su saldo disponible. Todo queda en el
// ledger y en el registro de auditoría.
export function AdminRetiros({ onChange }: { onChange?: () => void }) {
  const [filtro, setFiltro] = useState<"OPEN" | "PAID" | "FAILED">("OPEN");
  const [lista, setLista] = useState<Retiro[]>([]);
  const [refs, setRefs] = useState<Record<number, string>>({});
  const [datos, setDatos] = useState<Record<number, DatosDesembolso>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const cargar = () =>
    api.get<{ withdrawals: Retiro[] }>(`/admin/withdrawals?status=${filtro}`)
      .then((r) => setLista(r.withdrawals))
      .catch((err) => {
        setLista([]);
        setMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudieron cargar los retiros." });
      });
  useEffect(() => { setMsg(null); cargar(); }, [filtro]);

  const verDatos = async (id: number) => {
    setMsg(null);
    try {
      const d = await api.get<DatosDesembolso>(`/admin/withdrawals/${id}/destination`);
      setDatos((p) => ({ ...p, [id]: d }));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudieron leer los datos de la cuenta." });
    }
  };

  const resolver = async (r: Retiro, state: "PAID" | "FAILED") => {
    const comprobante = (refs[r.id] || "").trim();
    let reason: string | undefined;
    if (state === "PAID") {
      if (!comprobante) {
        setMsg({ ok: false, text: "Escribe el número de comprobante de la transferencia antes de marcarlo como pagado." });
        return;
      }
      if (!window.confirm(`¿Confirmas que ya le transferiste ${cop(r.amount)} a ${r.holderName || r.sellerEmail}?`)) return;
    } else {
      const motivo = window.prompt("¿Por qué no se pudo pagar? (el vendedor recibe este aviso y el dinero vuelve a su saldo disponible)", "Los datos de la cuenta no son válidos");
      if (motivo === null) return;
      reason = motivo.trim() || "Desembolso fallido";
    }
    setBusy(r.id);
    setMsg(null);
    try {
      await api.patch(`/admin/withdrawals/${r.id}`, { state, externalReference: comprobante || undefined, reason });
      setMsg({ ok: true, text: state === "PAID" ? `Retiro #${r.id} marcado como pagado. Se le avisó al vendedor.` : `Retiro #${r.id} marcado como fallido. El dinero volvió al saldo del vendedor.` });
      setDatos((p) => { const n = { ...p }; delete n[r.id]; return n; });
      await cargar();
      onChange?.();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudo guardar." });
    }
    setBusy(null);
  };

  return (
    <div className="p-6 space-y-4">
      <div>
        <h3 className="font-semibold text-foreground mb-1">Retiros de vendedores</h3>
        <p className="text-sm text-muted-foreground">
          Los pagos a vendedores se hacen a mano: pulsa <strong>Ver datos para pagar</strong>, transfiere desde la cuenta de la tienda
          por Nequi, Daviplata o banco, y luego escribe el comprobante y pulsa <strong>Marcar pagado</strong>.
        </p>
      </div>
      <div className="flex gap-2">
        {([["OPEN", "Por pagar"], ["PAID", "Pagados"], ["FAILED", "Fallidos"]] as const).map(([s, label]) => (
          <button key={s} onClick={() => setFiltro(s)}
            className={`px-3 py-1.5 rounded-full text-sm border ${filtro === s ? "bg-[#1a2e5a] text-white border-[#1a2e5a]" : "border-border hover:bg-muted"}`}>
            {label}
          </button>
        ))}
      </div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-sm rounded-lg p-3 ${msg.ok ? "text-green-700 bg-green-50 border border-green-200" : "text-red-700 bg-red-50 border border-red-200"}`}>
          {msg.text}
        </p>
      )}
      {lista.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">No hay retiros en este grupo.</p>
      ) : lista.map((r) => {
        const abierto = r.status === "PENDING" || r.status === "PROCESSING";
        const manual = r.mode === "MANUAL";
        const d = datos[r.id];
        return (
          <article key={r.id} className="border border-border rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <p className="font-semibold">Retiro #{r.id} · {cop(r.amount)}</p>
                <p className="text-xs text-muted-foreground">
                  {r.holderName || "—"} · {r.sellerEmail} · solicitado {fecha(r.requestedAt)}
                </p>
                {r.destination && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Destino: {TIPO[r.destination.type] || r.destination.type}
                    {r.destination.type === "BANK" && r.destination.bankName ? ` ${r.destination.bankName}` : ""} ····{r.destination.numberLast4}
                  </p>
                )}
                {r.status === "PAID" && r.processedAt && (
                  <p className="text-xs text-muted-foreground mt-0.5">Pagado {fecha(r.processedAt)}{r.providerStatus ? ` · ${r.providerStatus}` : ""}</p>
                )}
                {r.status === "FAILED" && r.failureReason && <p className="text-xs text-muted-foreground mt-0.5">Motivo: {r.failureReason}</p>}
              </div>
              <span className={`self-start text-xs px-2 py-1 rounded-full ${ESTADO[r.status]?.cls || ""}`}>{ESTADO[r.status]?.text || r.status}</span>
            </div>

            {abierto && !manual && (
              <p className="text-xs text-muted-foreground">
                Este retiro va por {r.mode === "SIMULATED" ? "el modo de prueba simulado" : "Wompi"} y se resuelve solo; no se marca a mano.
              </p>
            )}

            {abierto && manual && (
              <>
                {d ? (
                  <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-0.5">
                    {d.changedSinceRequest && (
                      <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded p-2 mb-2 text-xs">
                        El vendedor cambió su cuenta después de pedir el retiro. Confírmale los datos antes de transferir.
                      </p>
                    )}
                    <p><strong>{TIPO[d.destination.type] || d.destination.type}</strong>{d.destination.type === "BANK" ? ` · ${d.destination.bankName} · ${d.destination.accountType}` : ""}</p>
                    <p>Número: <strong className="font-mono select-all">{d.destination.number}</strong></p>
                    <p>Titular: {d.destination.holderName} · {d.destination.holderDocType} {d.destination.holderDocument}</p>
                    <p>Monto a transferir: <strong>{cop(r.amount)}</strong></p>
                  </div>
                ) : (
                  <button onClick={() => verDatos(r.id)} className="px-3 py-2 text-sm rounded-lg border border-border hover:bg-muted">
                    Ver datos para pagar
                  </button>
                )}
                <div className="flex flex-wrap gap-2">
                  <input
                    value={refs[r.id] || ""}
                    onChange={(e) => setRefs((p) => ({ ...p, [r.id]: e.target.value }))}
                    placeholder="Comprobante de la transferencia"
                    aria-label={`Comprobante de la transferencia del retiro ${r.id}`}
                    maxLength={64}
                    className="flex-1 min-w-[200px] px-3 py-2 text-sm rounded-lg border border-border bg-input-background"
                  />
                  <button disabled={busy === r.id} onClick={() => resolver(r, "PAID")}
                    className="px-3 py-2 text-sm rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50">
                    Marcar pagado
                  </button>
                  <button disabled={busy === r.id} onClick={() => resolver(r, "FAILED")}
                    className="px-3 py-2 text-sm rounded-lg border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50">
                    No se pudo pagar
                  </button>
                </div>
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
