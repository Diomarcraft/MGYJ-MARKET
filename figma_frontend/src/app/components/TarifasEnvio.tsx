import { Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

interface Tarifas { national: number; local: number; freeFrom: number | null; custom: boolean }

const cop = (n: number) => `$${Number(n || 0).toLocaleString("es-CO")}`;
const fieldCls = "w-full pl-7 pr-3 py-2.5 text-sm bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40";

function CampoPesos({ id, label, value, onChange, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <label htmlFor={id} className="block">
      <span className="block text-sm font-medium mb-1">{label}</span>
      <span className="relative block">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden="true">$</span>
        <input id={id} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} className={fieldCls} />
      </span>
      {hint && <span className="block text-xs text-muted-foreground mt-1">{hint}</span>}
    </label>
  );
}

// Cada vendedor define cuánto cobra de envío (lo recibe completo, sin
// comisión). Ver backend/src/services/shipping.service.js.
export function TarifasEnvio() {
  const [tarifas, setTarifas] = useState<Tarifas | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState({ national: "", local: "", freeFrom: "" });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ settings: Tarifas }>("/sales/shipping-settings").then(({ settings }) => {
      setTarifas(settings);
      setForm({ national: String(settings.national), local: String(settings.local), freeFrom: settings.freeFrom === null ? "" : String(settings.freeFrom) });
    }).catch(() => {});
  }, []);

  if (!tarifas) return null;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setOk(false);
    try {
      const { settings } = await api.put<{ settings: Tarifas }>("/sales/shipping-settings", {
        national: Number(form.national || 0), local: Number(form.local || 0), freeFrom: form.freeFrom === "" ? null : Number(form.freeFrom),
      });
      setTarifas(settings);
      setOk(true);
      setAbierto(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
    }
    setBusy(false);
  };

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-border p-5 mb-6" aria-labelledby="tarifas-titulo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="tarifas-titulo" className="font-semibold text-foreground flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#1a2e5a]" aria-hidden="true" /> Tu tarifa de envío
          </h2>
          <p className="text-sm text-muted-foreground">
            Nacional {cop(tarifas.national)} · En tu ciudad {cop(tarifas.local)}
            {tarifas.freeFrom !== null && <> · Gratis desde {cop(tarifas.freeFrom)}</>}
            {!tarifas.custom && " (tarifa general de la tienda)"}
          </p>
          <p className="text-xs text-muted-foreground">El envío que cobras te llega completo a la billetera, sin comisión.</p>
          {ok && <p role="status" className="text-xs text-green-700 mt-1">Tarifa guardada. Se aplica a las compras nuevas.</p>}
        </div>
        {!abierto && (
          <button onClick={() => setAbierto(true)} className="px-4 py-2 text-sm rounded-xl border border-border hover:bg-[#1a2e5a]/5">Cambiar tarifa</button>
        )}
      </div>
      {abierto && (
        <form onSubmit={guardar} className="mt-4 space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <CampoPesos id="tarifa-nacional" label="Envío nacional" value={form.national} onChange={(v) => setForm((p) => ({ ...p, national: v }))} hint="A otros municipios" />
            <CampoPesos id="tarifa-local" label="Envío en tu ciudad" value={form.local} onChange={(v) => setForm((p) => ({ ...p, local: v }))} hint="Mismo municipio de tu perfil" />
            <CampoPesos id="tarifa-gratis" label="Gratis desde (opcional)" value={form.freeFrom} onChange={(v) => setForm((p) => ({ ...p, freeFrom: v }))} hint="Compra mínima para no cobrar envío" />
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setAbierto(false)} className="px-4 py-2 text-sm rounded-xl border border-border hover:bg-muted">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#1a2e5a] text-white disabled:opacity-50">{busy ? "Guardando…" : "Guardar tarifa"}</button>
          </div>
        </form>
      )}
    </section>
  );
}
