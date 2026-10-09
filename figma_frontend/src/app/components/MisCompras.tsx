import { useEffect, useState } from "react";
import { ArrowLeft, PackageCheck, ShoppingBag, Star, AlertTriangle, Truck, Copy } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { BarraPagina } from "./BarraPagina";

interface MisComprasProps {
  onNavigate: (view: string) => void;
}

interface Order {
  id: number;
  status: string;
  total: number;
  shipping: number;
  paymentMethod: string;
  createdAt: string;
  paidAt: string | null;
  deliveredAt: string | null;
  items: { productId: number; name: string; quantity: number; unitPrice: number }[];
  sellers: { id: number; name: string; rated: boolean; score: number | null }[];
  shipments?: { sellerId: string; carrier: string; trackingNumber: string; note: string; shippedAt: string }[];
  cancelledAt?: string | null;
  discount?: number;
  refund?: { amount: number; status: "PENDING" | "DONE"; reference: string | null } | null;
  claim: {
    id: number;
    reasonLabel: string;
    description: string;
    status: "OPEN" | "RESOLVED_SELLER" | "RESOLVED_REFUND" | "CANCELLED";
    resolutionNote: string | null;
    refundReference: string | null;
  } | null;
}

const CLAIM_REASONS = [
  { value: "NOT_RECEIVED", label: "No recibí el producto" },
  { value: "NOT_AS_DESCRIBED", label: "No es lo que decía la publicación" },
  { value: "DAMAGED", label: "Llegó dañado o incompleto" },
  { value: "OTHER", label: "Otro problema" },
];

const CLAIM_STATUS: Record<string, { text: string; cls: string }> = {
  OPEN: { text: "Reclamo abierto: el pago al vendedor está retenido mientras lo revisamos.", cls: "bg-orange-50 border-orange-200 text-orange-800" },
  // Contraentrega: no hay pago retenido en línea; la venta queda en revisión.
  OPEN_COD: { text: "Reclamo abierto: la venta contraentrega queda en revisión mientras lo resolvemos.", cls: "bg-orange-50 border-orange-200 text-orange-800" },
  RESOLVED_SELLER: { text: "Reclamo resuelto a favor del vendedor.", cls: "bg-muted border-border text-foreground" },
  RESOLVED_REFUND: { text: "Reclamo resuelto a tu favor: se aprobó la devolución.", cls: "bg-green-50 border-green-200 text-green-800" },
  CANCELLED: { text: "Retiraste este reclamo.", cls: "bg-muted border-border text-muted-foreground" },
};

// Grupos de "Mis compras": los intentos de pago abandonados no deben
// tapar los pedidos que sí están en camino.
const pagada = (o: Order) => o.status === "PAID" || o.status === "COD_PENDING";
const FILTROS: { id: string; label: string; test: (o: Order) => boolean }[] = [
  { id: "curso", label: "En curso", test: (o) => pagada(o) && !o.deliveredAt },
  { id: "entregadas", label: "Entregadas", test: (o) => !!o.deliveredAt },
  { id: "sin-pagar", label: "Sin pagar o canceladas", test: (o) => !pagada(o) && !o.deliveredAt },
  { id: "todas", label: "Todas", test: () => true },
];

const cop = (n: number) => `$${Number(n || 0).toLocaleString("es-CO")} COP`;

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  PENDING: { text: "Pago pendiente", cls: "bg-yellow-100 text-yellow-700" },
  PAID: { text: "Pagado", cls: "bg-green-100 text-green-700" },
  COD_PENDING: { text: "Contraentrega", cls: "bg-blue-100 text-blue-700" },
  DECLINED: { text: "Pago rechazado", cls: "bg-red-100 text-red-700" },
  CANCELLED: { text: "Cancelado", cls: "bg-red-100 text-red-700" },
  REVIEW: { text: "En revisión", cls: "bg-orange-100 text-orange-700" },
  EXPIRED: { text: "Pago no completado", cls: "bg-muted text-muted-foreground" },
  REFUNDED: { text: "Reembolsado", cls: "bg-purple-100 text-purple-700" },
};

// Historial de compras del comprador. Confirmar la entrega es lo que
// libera el dinero al vendedor; el backend decide si procede.
export function MisCompras({ onNavigate }: MisComprasProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [cancelFor, setCancelFor] = useState<number | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [filtroElegido, setFiltro] = useState<string | null>(null);
  // Por defecto: "En curso" si hay pedidos en camino; si no, todas.
  const filtro = filtroElegido ?? (orders.some(FILTROS[0].test) ? "curso" : "todas");
  const visibles = orders.filter((FILTROS.find((f) => f.id === filtro) ?? FILTROS[3]).test);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  // Reclamo en edición
  const [claimFor, setClaimFor] = useState<number | null>(null);
  const [claimReason, setClaimReason] = useState("NOT_RECEIVED");
  const [claimText, setClaimText] = useState("");
  // Calificaciones en edición: llave `${orderId}-${sellerId}`
  const [stars, setStars] = useState<Record<string, number>>({});
  const [ratingText, setRatingText] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      const data = await api.get<{ orders: Order[] }>("/payments/orders");
      setOrders(data.orders);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudieron cargar tus compras.");
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const confirmDelivery = async (orderId: number) => {
    setConfirmId(null);
    setBusyId(orderId);
    setError(null);
    try {
      await api.post(`/payments/orders/${orderId}/delivered`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo confirmar la entrega.");
    }
    setBusyId(null);
  };

  const submitClaim = async (orderId: number) => {
    setError(null);
    setBusyId(orderId);
    try {
      await api.post(`/payments/orders/${orderId}/claims`, { reason: claimReason, description: claimText });
      setClaimFor(null);
      setClaimText("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo enviar el reclamo.");
    }
    setBusyId(null);
  };

  const cancelClaim = async (claimId: number, orderId: number) => {
    setError(null);
    setBusyId(orderId);
    try {
      await api.post(`/payments/claims/${claimId}/cancel`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo retirar el reclamo.");
    }
    setBusyId(null);
  };

  const submitRating = async (orderId: number, sellerId: number) => {
    const key = `${orderId}-${sellerId}`;
    if (!stars[key]) {
      setError("Selecciona de 1 a 5 estrellas.");
      return;
    }
    setError(null);
    try {
      await api.post(`/payments/orders/${orderId}/ratings`, { sellerId, score: stars[key], comment: ratingText[key] || "" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar la calificación.");
    }
  };

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-6">
          <button aria-label="Volver" onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-foreground text-xl font-bold">Mis compras</h1>
            <p className="text-sm text-muted-foreground">Sigue tus pedidos, confirma la entrega y califica al vendedor</p>
          </div>
        </div>

        {!loading && orders.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-5" role="tablist" aria-label="Filtrar compras">
            {FILTROS.map((f) => {
              const n = orders.filter(f.test).length;
              return (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={filtro === f.id}
                  onClick={() => setFiltro(f.id)}
                  className={`px-4 py-2 rounded-full text-sm font-medium border transition-all ${
                    filtro === f.id ? "bg-[#1a2e5a] text-white border-[#1a2e5a] shadow-md" : "bg-white border-border hover:bg-[#1a2e5a]/5"
                  }`}
                >
                  {f.label} <span className={filtro === f.id ? "text-white/80" : "text-muted-foreground"}>({n})</span>
                </button>
              );
            })}
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
        )}

        {loading ? (
          <p className="text-center text-muted-foreground py-12">Cargando tus compras...</p>
        ) : orders.length === 0 ? (
          <div className="text-center text-muted-foreground py-12">
            <ShoppingBag className="w-10 h-10 mx-auto mb-3 opacity-40" />
            Aún no has hecho ninguna compra.
          </div>
        ) : (
          <div className="space-y-4">
            {visibles.length === 0 && (
              <p className="text-center text-sm text-muted-foreground bg-white border border-dashed border-border rounded-2xl py-10">No hay compras en este grupo.</p>
            )}
            {visibles.map((o) => {
              const label = STATUS_LABEL[o.status] || { text: o.status, cls: "bg-muted text-muted-foreground" };
              const openClaim = o.claim?.status === "OPEN";
              const canConfirm = (o.status === "PAID" || o.status === "COD_PENDING") && !o.deliveredAt && !openClaim;
              // En línea y contraentrega: mientras no se haya confirmado la entrega.
              const canClaim = (o.status === "PAID" || o.status === "COD_PENDING") && !o.deliveredAt && !openClaim && o.claim?.status !== "RESOLVED_REFUND";
              const claimKey = o.claim?.status === "OPEN" && o.status === "COD_PENDING" ? "OPEN_COD" : o.claim?.status ?? "";
              const canRate = o.status === "PAID" || o.status === "COD_PENDING";
              // Cancelar: mientras ningún vendedor lo haya enviado.
              const canCancel = canConfirm && !(o.shipments ?? []).length;
              return (
                <div key={o.id} className="bg-white rounded-2xl shadow-sm border border-border p-5">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <p className="font-semibold text-foreground">Pedido #{o.id}</p>
                      <p className="text-xs text-muted-foreground">{new Date(o.createdAt).toLocaleString("es-CO")}</p>
                    </div>
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${o.deliveredAt ? "bg-green-100 text-green-700" : label.cls}`}>
                      {o.cancelledAt ? "Cancelado" : o.deliveredAt ? "Entregado" : (o.shipments ?? []).length && (o.status === "PAID" || o.status === "COD_PENDING") ? "Enviado" : label.text}
                    </span>
                  </div>

                  <ul className="text-sm text-foreground space-y-1 mb-3">
                    {o.items.map((it, idx) => (
                      <li key={`${it.productId}-${idx}`} className="flex justify-between gap-3">
                        <span className="truncate">{it.quantity} × {it.name}</span>
                        <span className="text-muted-foreground whitespace-nowrap">{cop(it.unitPrice * it.quantity)}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Seguimiento del envío (uno por vendedor) */}
                  {(o.status === "PAID" || o.status === "COD_PENDING") && !o.deliveredAt && (
                    <div className="mb-3 space-y-2">
                      {(o.shipments ?? []).length === 0 ? (
                        <p className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/60 rounded-lg px-3 py-2">
                          <Truck className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                          El vendedor está preparando tu pedido. Te avisaremos cuando lo envíe.
                        </p>
                      ) : (
                        (o.shipments ?? []).map((sh) => {
                          const seller = o.sellers.find((sl) => String(sl.id) === sh.sellerId);
                          return (
                            <div key={sh.sellerId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs bg-[#2d7a3a]/5 border border-[#2d7a3a]/20 rounded-lg px-3 py-2">
                              <span className="flex items-center gap-1.5 font-semibold text-[#2d7a3a]">
                                <Truck className="w-4 h-4" aria-hidden="true" /> Enviado
                              </span>
                              <span className="text-foreground">
                                {seller ? `${seller.name} · ` : ""}{sh.carrier}
                                {sh.trackingNumber && <> · Guía <strong>{sh.trackingNumber}</strong></>}
                              </span>
                              {sh.trackingNumber && (
                                <button
                                  type="button"
                                  onClick={() => navigator.clipboard?.writeText(sh.trackingNumber)}
                                  className="flex items-center gap-1 text-[#1a2e5a] hover:underline"
                                  aria-label={`Copiar número de guía ${sh.trackingNumber}`}
                                >
                                  <Copy className="w-3 h-3" aria-hidden="true" /> Copiar
                                </button>
                              )}
                              <span className="text-muted-foreground ml-auto">
                                {new Date(String(sh.shippedAt).replace(" ", "T")).toLocaleDateString("es-CO")}
                              </span>
                              {sh.note && <span className="w-full text-muted-foreground">{sh.note}</span>}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
                    <p className="text-sm">
                      Total <strong>{cop(o.total)}</strong>
                      <span className="text-muted-foreground"> (envío {cop(o.shipping)}{o.discount ? <>, cupón −{cop(o.discount)}</> : null})</span>
                    </p>
                    {o.deliveredAt ? (
                      <span className="text-xs text-muted-foreground">
                        Entrega confirmada el {new Date(o.deliveredAt).toLocaleDateString("es-CO")}
                      </span>
                    ) : canConfirm && confirmId === o.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => confirmDelivery(o.id)}
                          className="px-3 py-1.5 text-xs bg-[#2d7a3a] text-white rounded-lg font-medium"
                        >
                          Sí, ya lo recibí
                        </button>
                        <button onClick={() => setConfirmId(null)} className="px-3 py-1.5 text-xs bg-muted rounded-lg">
                          Cancelar
                        </button>
                      </div>
                    ) : canConfirm ? (
                      <button
                        onClick={() => setConfirmId(o.id)}
                        disabled={busyId === o.id}
                        className="flex items-center gap-2 px-3 py-1.5 text-sm border border-[#2d7a3a] text-[#2d7a3a] rounded-lg hover:bg-green-50 disabled:opacity-50"
                      >
                        <PackageCheck className="w-4 h-4" />
                        {busyId === o.id ? "Confirmando..." : "Confirmar entrega"}
                      </button>
                    ) : null}
                  </div>
                  {canConfirm && confirmId === o.id && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Al confirmar, el pago queda disponible para el vendedor. Hazlo solo cuando tengas el pedido.
                    </p>
                  )}

                  {/* Reclamo */}
                  {o.claim && (
                    <div className={`mt-3 p-3 rounded-lg border text-sm ${CLAIM_STATUS[claimKey]?.cls ?? ""}`}>
                      <p className="font-medium">{CLAIM_STATUS[claimKey]?.text}</p>
                      <p className="text-xs mt-1">Motivo: {o.claim.reasonLabel}</p>
                      {o.claim.resolutionNote && <p className="text-xs mt-1">{o.claim.resolutionNote}</p>}
                      {o.claim.refundReference && <p className="text-xs mt-1">Comprobante de devolución: {o.claim.refundReference}</p>}
                      {openClaim && (
                        <button
                          onClick={() => cancelClaim(o.claim!.id, o.id)}
                          disabled={busyId === o.id}
                          className="mt-2 text-xs underline disabled:opacity-50"
                        >
                          Retirar reclamo (el problema se solucionó)
                        </button>
                      )}
                    </div>
                  )}
                  {o.cancelledAt && (
                    <p className="mt-3 text-sm bg-muted rounded-lg p-3">
                      Cancelaste este pedido.{" "}
                      {o.refund && (o.refund.status === "DONE"
                        ? <>Te devolvimos <strong>{cop(o.refund.amount)}</strong> (comprobante {o.refund.reference}).</>
                        : <>Te devolveremos <strong>{cop(o.refund.amount)}</strong> en hasta 5 días hábiles.</>)}
                    </p>
                  )}
                  {canCancel && cancelFor !== o.id && (
                    <button onClick={() => { setCancelFor(o.id); setCancelReason(""); }} className="mt-3 mr-4 text-xs text-muted-foreground hover:text-red-700 hover:underline">
                      Cancelar pedido
                    </button>
                  )}
                  {cancelFor === o.id && (
                    <div className="mt-3 p-3 rounded-lg border border-red-200 bg-red-50 space-y-2">
                      <p className="text-sm text-red-900">
                        ¿Cancelar el pedido #{o.id}? Le avisaremos al vendedor para que no lo envíe
                        {o.status === "COD_PENDING" ? " y te devolveremos lo que pagaste por el envío." : " y te devolveremos lo que pagaste."}
                      </p>
                      <input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        maxLength={255}
                        placeholder="Motivo (opcional)"
                        aria-label="Motivo de la cancelación"
                        className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-border"
                      />
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => setCancelFor(null)} className="px-3 py-1.5 text-sm rounded-lg border border-border bg-white">No, mantener</button>
                        <button
                          disabled={cancelBusy}
                          onClick={async () => {
                            setCancelBusy(true);
                            try {
                              await api.post(`/payments/orders/${o.id}/cancel`, { reason: cancelReason });
                              setCancelFor(null);
                              await load();
                            } catch (err) {
                              alert(err instanceof ApiError ? err.message : "No se pudo cancelar.");
                            }
                            setCancelBusy(false);
                          }}
                          className="px-3 py-1.5 text-sm rounded-lg bg-red-600 text-white disabled:opacity-50"
                        >
                          {cancelBusy ? "Cancelando…" : "Sí, cancelar"}
                        </button>
                      </div>
                    </div>
                  )}
                  {canClaim && claimFor !== o.id && (
                    <button
                      onClick={() => { setClaimFor(o.id); setClaimText(""); setClaimReason("NOT_RECEIVED"); }}
                      className="mt-3 flex items-center gap-1.5 text-xs text-orange-700 hover:underline"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Tengo un problema con este pedido
                    </button>
                  )}
                  {claimFor === o.id && (
                    <div className="mt-3 p-3 rounded-lg border border-orange-200 bg-orange-50 space-y-2">
                      <select
                        value={claimReason}
                        onChange={(e) => setClaimReason(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-border"
                      >
                        {CLAIM_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                      <textarea
                        value={claimText}
                        onChange={(e) => setClaimText(e.target.value)}
                        rows={3}
                        maxLength={1000}
                        placeholder="Cuéntanos qué pasó (mínimo 10 caracteres)"
                        className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-border resize-none"
                      />
                      <p className="text-xs text-orange-800">
                        Mientras revisamos el reclamo, el pago al vendedor queda retenido.
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={() => submitClaim(o.id)}
                          disabled={busyId === o.id || claimText.trim().length < 10}
                          className="px-3 py-1.5 text-xs bg-orange-600 text-white rounded-lg font-medium disabled:opacity-50"
                        >
                          {busyId === o.id ? "Enviando..." : "Enviar reclamo"}
                        </button>
                        <button onClick={() => setClaimFor(null)} className="px-3 py-1.5 text-xs bg-white border border-border rounded-lg">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Calificar vendedores */}
                  {canRate && o.sellers.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-border space-y-3">
                      {o.sellers.map((sl) => {
                        const key = `${o.id}-${sl.id}`;
                        return (
                          <div key={sl.id}>
                            <p className="text-xs text-muted-foreground mb-1">Califica a {sl.name}</p>
                            {sl.rated ? (
                              <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <Star key={n} className={`w-4 h-4 ${n <= (sl.score ?? 0) ? "fill-yellow-400 text-yellow-400" : "text-gray-300"}`} />
                                ))}
                                <span className="text-xs text-muted-foreground ml-2">Gracias por calificar</span>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex gap-0.5">
                                  {[1, 2, 3, 4, 5].map((n) => (
                                    <button key={n} onClick={() => setStars((p) => ({ ...p, [key]: n }))} aria-label={`${n} estrellas`}>
                                      <Star className={`w-5 h-5 ${n <= (stars[key] || 0) ? "fill-yellow-400 text-yellow-400" : "text-gray-300"}`} />
                                    </button>
                                  ))}
                                </div>
                                <input
                                  value={ratingText[key] || ""}
                                  onChange={(e) => setRatingText((p) => ({ ...p, [key]: e.target.value }))}
                                  maxLength={500}
                                  placeholder="Comentario (opcional)"
                                  className="flex-1 min-w-[140px] px-3 py-1.5 text-xs bg-muted rounded-lg border border-border"
                                />
                                <button
                                  onClick={() => submitRating(o.id, sl.id)}
                                  className="px-3 py-1.5 text-xs bg-[#1a2e5a] text-white rounded-lg"
                                >
                                  Calificar
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
