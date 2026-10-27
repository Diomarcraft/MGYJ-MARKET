import { ArrowLeft, Truck, PackageCheck, MapPin, Phone, AlertTriangle, ClipboardList } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { BarraPagina } from "./BarraPagina";
import { TarifasEnvio } from "./TarifasEnvio";
import { ExportarVentas } from "./ExportarVentas";

interface MisVentasProps {
  onNavigate: (view: string) => void;
}

interface Venta {
  id: number;
  status: string;
  paymentMethod: string;
  createdAt: string;
  deliveredAt: string | null;
  cancelledAt?: string | null;
  buyerName: string;
  address: string;
  city: string;
  region: string;
  phone: string;
  items: { productId: number; name: string; quantity: number; unitPrice: number }[];
  total: number;
  shippingCharge?: number;
  carrierChosen?: { carrier: string; service: string | null; days: string | null } | null;
  claimOpen: boolean;
  shipment: { carrier: string; trackingNumber: string; note: string; shippedAt: string } | null;
}

const cop = (n: number) => `$${Number(n || 0).toLocaleString("es-CO")} COP`;
const fecha = (s: string) => new Date(String(s).replace(" ", "T")).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

type Filtro = "por-enviar" | "enviados" | "entregados" | "todos";

// Pedidos con productos del vendedor: datos de entrega y envío con guía.
export function MisVentas({ onNavigate }: MisVentasProps) {
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [carriers, setCarriers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("por-enviar");
  const [editing, setEditing] = useState<number | null>(null);
  const [form, setForm] = useState({ carrier: "", trackingNumber: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [{ orders }, { carriers }] = await Promise.all([
        api.get<{ orders: Venta[] }>("/sales/orders"),
        api.get<{ carriers: string[] }>("/sales/carriers"),
      ]);
      setVentas(orders);
      setCarriers(carriers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudieron cargar tus ventas.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const activa = (v: Venta) => (v.status === "PAID" || v.status === "COD_PENDING") && !v.deliveredAt;
  const grupos: Record<Filtro, Venta[]> = {
    "por-enviar": ventas.filter((v) => activa(v) && !v.shipment),
    enviados: ventas.filter((v) => activa(v) && !!v.shipment),
    entregados: ventas.filter((v) => !!v.deliveredAt),
    todos: ventas,
  };
  const lista = grupos[filtro];

  const abrir = (v: Venta) => {
    setEditing(v.id);
    setFormError(null);
    setForm({ carrier: v.shipment?.carrier ?? "", trackingNumber: v.shipment?.trackingNumber ?? "", note: v.shipment?.note ?? "" });
  };

  const enviar = async (id: number) => {
    setBusy(true);
    setFormError(null);
    try {
      await api.post(`/sales/orders/${id}/ship`, form);
      setEditing(null);
      await load();
      setFiltro("enviados");
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "No se pudo guardar el envío.");
    } finally {
      setBusy(false);
    }
  };

  const fieldCls = "w-full px-3 py-2.5 text-sm bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40";
  const TABS: { id: Filtro; label: string }[] = [
    { id: "por-enviar", label: "Por enviar" },
    { id: "enviados", label: "Enviados" },
    { id: "entregados", label: "Entregados" },
    { id: "todos", label: "Todos" },
  ];

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-6">
          <button onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors" aria-label="Volver">
            <ArrowLeft className="w-6 h-6" aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-foreground">Mis ventas</h1>
            <p className="text-sm text-muted-foreground">Despacha tus pedidos y comparte el número de guía con el comprador</p>
          </div>
        </div>

        <TarifasEnvio />

        <div className="bg-white rounded-2xl shadow-sm border border-border p-5 mb-6">
          <h2 className="font-semibold text-foreground mb-1">Mis ventas en Excel</h2>
          <p className="text-sm text-muted-foreground mb-3">Para tu contabilidad: cada venta y cada envío con comisión y neto.</p>
          <ExportarVentas ruta="/sales/export.csv" />
        </div>

        <div className="flex flex-wrap gap-2 mb-6" role="tablist" aria-label="Filtrar ventas">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={filtro === t.id}
              onClick={() => setFiltro(t.id)}
              className={`px-4 py-2 rounded-full text-sm font-medium border transition-all ${
                filtro === t.id ? "bg-[#1a2e5a] text-white border-[#1a2e5a] shadow-md" : "bg-white border-border hover:bg-[#1a2e5a]/5"
              }`}
            >
              {t.label} <span className={filtro === t.id ? "text-white/80" : "text-muted-foreground"}>({grupos[t.id].length})</span>
            </button>
          ))}
        </div>

        {error && <p role="alert" className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>}

        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando ventas…</p>
        ) : lista.length === 0 ? (
          <div className="text-center py-16 px-4 bg-white rounded-2xl border border-dashed border-border">
            <div className="w-16 h-16 rounded-2xl bg-[#1a2e5a]/5 text-[#1a2e5a] flex items-center justify-center mx-auto mb-4">
              <ClipboardList className="w-8 h-8" aria-hidden="true" />
            </div>
            <h2 className="text-foreground mb-2">{filtro === "por-enviar" ? "No tienes pedidos por enviar" : "No hay ventas aquí"}</h2>
            <p className="text-sm text-muted-foreground">Cuando alguien compre tus productos, los verás en esta pantalla.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {lista.map((v) => (
              <article key={v.id} className="bg-white rounded-2xl shadow-sm border border-border p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div>
                    <p className="font-semibold text-foreground">Pedido #{v.id} · {v.buyerName}</p>
                    <p className="text-xs text-muted-foreground">
                      {fecha(v.createdAt)} · {v.paymentMethod === "COD" ? "Contraentrega: cobra al entregar" : "Pagado en línea"}
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                    v.cancelledAt ? "bg-red-100 text-red-700"
                      : v.deliveredAt ? "bg-green-100 text-green-700"
                      : v.status === "REFUNDED" ? "bg-muted text-muted-foreground"
                      : v.shipment ? "bg-[#2d7a3a]/10 text-[#2d7a3a]"
                      : "bg-amber-100 text-amber-800"
                  }`}>
                    {v.cancelledAt ? "Cancelado" : v.deliveredAt ? "Entregado" : v.status === "REFUNDED" ? "Reembolsado" : v.shipment ? "Enviado" : "Por enviar"}
                  </span>
                </div>

                {v.claimOpen && (
                  <p className="flex items-center gap-2 text-sm text-orange-800 bg-orange-50 border border-orange-200 rounded-lg p-3 mb-3">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    El comprador abrió un reclamo en este pedido. Escríbele por el chat para resolverlo.
                  </p>
                )}

                <ul className="text-sm space-y-1 mb-3">
                  {v.items.map((it, idx) => (
                    <li key={`${it.productId}-${idx}`} className="flex justify-between gap-3">
                      <span className="truncate">{it.quantity} × {it.name}</span>
                      <span className="text-muted-foreground whitespace-nowrap">{cop(it.quantity * it.unitPrice)}</span>
                    </li>
                  ))}
                </ul>

                <div className="grid sm:grid-cols-2 gap-2 text-sm bg-muted/50 rounded-xl p-3 mb-3">
                  <p className="flex items-start gap-2"><MapPin className="w-4 h-4 mt-0.5 text-[#1a2e5a] flex-shrink-0" aria-hidden="true" />
                    <span>{v.address}, {v.city}{v.region ? `, ${v.region}` : ""}</span></p>
                  <p className="flex items-center gap-2"><Phone className="w-4 h-4 text-[#1a2e5a] flex-shrink-0" aria-hidden="true" />
                    {v.phone ? <a href={`tel:${v.phone.replace(/\s/g, "")}`} className="hover:underline">{v.phone}</a> : <span className="text-muted-foreground">Sin teléfono</span>}</p>
                </div>

                {v.shipment && editing !== v.id && (
                  <p className="flex flex-wrap items-center gap-2 text-sm mb-3">
                    <Truck className="w-4 h-4 text-[#2d7a3a]" aria-hidden="true" />
                    Enviado con <strong>{v.shipment.carrier}</strong>
                    {v.shipment.trackingNumber && <>· Guía <strong>{v.shipment.trackingNumber}</strong></>}
                    <span className="text-muted-foreground">· {fecha(v.shipment.shippedAt)}</span>
                  </p>
                )}

                {editing === v.id ? (
                  <form
                    onSubmit={(e) => { e.preventDefault(); enviar(v.id); }}
                    className="border-t border-border pt-4 space-y-3"
                  >
                    <div className="grid sm:grid-cols-2 gap-3">
                      <label className="block">
                        <span className="block text-sm font-medium mb-1">Transportadora *</span>
                        <select value={form.carrier} onChange={(e) => setForm((p) => ({ ...p, carrier: e.target.value }))} className={fieldCls} required>
                          <option value="">Selecciona…</option>
                          {carriers.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-sm font-medium mb-1">
                          Número de guía {form.carrier !== "Entrega personal" && "*"}
                        </span>
                        <input
                          value={form.trackingNumber}
                          onChange={(e) => setForm((p) => ({ ...p, trackingNumber: e.target.value }))}
                          placeholder={form.carrier === "Entrega personal" ? "Opcional" : "Ej. 7001234567"}
                          maxLength={60}
                          className={fieldCls}
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="block text-sm font-medium mb-1">Nota para el comprador (opcional)</span>
                      <input
                        value={form.note}
                        onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                        placeholder="Ej. Llega en 2 a 3 días hábiles"
                        maxLength={255}
                        className={fieldCls}
                      />
                    </label>
                    {formError && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{formError}</p>}
                    <div className="flex gap-2 justify-end">
                      <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm rounded-xl border border-border hover:bg-muted">Cancelar</button>
                      <button type="submit" disabled={busy} className="flex items-center gap-2 px-4 py-2 text-sm rounded-xl bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white shadow disabled:opacity-50">
                        <Truck className="w-4 h-4" aria-hidden="true" /> {busy ? "Guardando…" : v.shipment ? "Guardar cambios" : "Marcar como enviado"}
                      </button>
                    </div>
                  </form>
                ) : activa(v) && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <div>
                      <p className="text-sm">Tu parte: <strong>{cop(v.total)}</strong>{!!v.shippingCharge && <span className="text-muted-foreground"> + envío {cop(v.shippingCharge)}</span>}</p>
                      {v.carrierChosen && (
                        <p className="text-xs text-[#1a2e5a] mt-0.5">El comprador eligió <strong>{v.carrierChosen.carrier}</strong>{v.carrierChosen.days ? ` (${v.carrierChosen.days})` : ""}: despacha con esa transportadora.</p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => onNavigate("mensajes")}
                        className="px-3 py-2 text-sm rounded-xl border border-border hover:bg-[#1a2e5a]/5"
                      >
                        Escribir al comprador
                      </button>
                      <button
                        onClick={() => abrir(v)}
                        className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-[#1a2e5a] text-white hover:bg-[#243d75]"
                      >
                        {v.shipment ? <><PackageCheck className="w-4 h-4" aria-hidden="true" /> Corregir guía</> : <><Truck className="w-4 h-4" aria-hidden="true" /> Marcar como enviado</>}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
