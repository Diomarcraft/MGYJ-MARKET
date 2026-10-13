import { Download } from "lucide-react";
import { useState } from "react";
import { descargar } from "../../lib/descargas";

// Botón "Exportar a Excel" con rango de fechas opcional.
export function ExportarVentas({ ruta, titulo = "Exportar ventas a Excel" }: { ruta: string; titulo?: string }) {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bajar = async () => {
    setBusy(true);
    setError(null);
    const q = new URLSearchParams();
    if (desde) q.set("desde", desde);
    if (hasta) q.set("hasta", hasta);
    const err = await descargar(`${ruta}${q.toString() ? `?${q}` : ""}`, "ventas.csv");
    if (err) setError(err);
    setBusy(false);
  };

  const inputCls = "px-2 py-1.5 text-sm rounded-lg border border-border bg-white";
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs text-muted-foreground">
        Desde
        <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={`block ${inputCls}`} />
      </label>
      <label className="text-xs text-muted-foreground">
        Hasta
        <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`block ${inputCls}`} />
      </label>
      <button onClick={bajar} disabled={busy} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl border border-[#2d7a3a] text-[#2d7a3a] hover:bg-[#2d7a3a]/5 disabled:opacity-50">
        <Download className="w-4 h-4" aria-hidden="true" /> {busy ? "Preparando…" : titulo}
      </button>
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </div>
  );
}
