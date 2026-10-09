import { BadgeCheck, Clock, IdCard, Upload, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { optimizarImagen } from "../../lib/imagenes";

interface Estado {
  required: boolean;
  status: "NONE" | "PENDING" | "APPROVED" | "REJECTED" | "NOT_NEEDED";
  verification: { reviewNote: string | null; createdAt: string } | null;
}

const TIPOS = [
  { v: "CC", t: "Cédula de ciudadanía" },
  { v: "CE", t: "Cédula de extranjería" },
  { v: "PPT", t: "Permiso por Protección Temporal" },
  { v: "PAS", t: "Pasaporte" },
  { v: "NIT", t: "NIT (empresa)" },
];

const fieldCls = "w-full px-3 py-2.5 text-sm bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40";

// Lee un archivo como data URL: las fotos se comprimen; un PDF va tal cual.
async function leerArchivo(file: File) {
  if (file.type.startsWith("image/")) return optimizarImagen(file, { maxLado: 2000, calidad: 0.88 });
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function Adjunto({ label, value, onChange, opcional }: { label: string; value: string; onChange: (v: string) => void; opcional?: boolean }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium mb-1">{label}{!opcional && " *"}</span>
      <span className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border border-dashed cursor-pointer text-sm ${value ? "border-green-400 bg-green-50 text-green-800" : "border-border hover:bg-muted"}`}>
        <Upload className="w-4 h-4" aria-hidden="true" /> {value ? "Archivo listo (toca para cambiar)" : "Elegir foto o PDF"}
      </span>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) onChange(await leerArchivo(f)); e.target.value = ""; }}
      />
    </label>
  );
}

// Tarjeta de la billetera: el vendedor verifica su identidad antes de
// su primer retiro (ver backend/src/services/verification.service.js).
export function VerificacionIdentidad({ esEmpresa = false, onCambio }: { esEmpresa?: boolean; onCambio?: () => void }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState({ fullName: "", docType: esEmpresa ? "NIT" : "CC", docNumber: "", front: "", back: "", rut: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cargar = () => api.get<Estado>("/verification").then(setEstado).catch(() => {});
  useEffect(() => { cargar(); }, []);

  if (!estado || estado.status === "NOT_NEEDED" || (!estado.required && estado.status === "NONE")) return null;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/verification", form);
      setAbierto(false);
      await cargar();
      onCambio?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudieron enviar los documentos.");
    }
    setBusy(false);
  };

  if (estado.status === "APPROVED") {
    return (
      <div className="flex items-center gap-3 bg-white rounded-2xl shadow-sm border border-green-200 p-4 mb-6">
        <BadgeCheck className="w-6 h-6 text-green-600" aria-hidden="true" />
        <p className="text-sm"><strong>Identidad verificada.</strong> Puedes retirar el dinero de tus ventas.</p>
      </div>
    );
  }

  return (
    <div className={`bg-white rounded-2xl shadow-sm border p-6 mb-6 ${estado.status === "REJECTED" ? "border-red-300" : "border-amber-300"}`}>
      <h3 className="text-foreground mb-2 flex items-center gap-2">
        <IdCard className="w-5 h-5" aria-hidden="true" /> Verifica tu identidad
      </h3>

      {estado.status === "PENDING" ? (
        <p className="flex items-start gap-2 text-sm text-amber-900">
          <Clock className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
          Recibimos tus documentos y los estamos revisando (normalmente 1 día hábil). Te avisaremos por correo.
        </p>
      ) : (
        <>
          {estado.status === "REJECTED" && (
            <p role="alert" className="flex items-start gap-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3 mb-3">
              <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
              <span><strong>No pudimos aprobarla.</strong> Motivo: {estado.verification?.reviewNote}</span>
            </p>
          )}
          <p className="text-sm text-muted-foreground mb-4">
            Antes de tu primer retiro necesitamos confirmar quién eres: así protegemos a los compradores y a tu dinero.
            Tus documentos se guardan cifrados y solo los ve el equipo de MGYJ MARKET.
          </p>
          {!abierto ? (
            <button onClick={() => setAbierto(true)} className="px-5 py-2.5 text-sm rounded-xl bg-[#1a2e5a] text-white hover:bg-[#243d75]">
              {estado.status === "REJECTED" ? "Enviar de nuevo" : "Verificar ahora"}
            </button>
          ) : (
            <form onSubmit={enviar} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block sm:col-span-2">
                  <span className="block text-sm font-medium mb-1">Nombre completo (como aparece en el documento) *</span>
                  <input value={form.fullName} onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))} required maxLength={150} className={fieldCls} />
                </label>
                <label className="block">
                  <span className="block text-sm font-medium mb-1">Tipo de documento *</span>
                  <select value={form.docType} onChange={(e) => setForm((p) => ({ ...p, docType: e.target.value }))} className={fieldCls}>
                    {TIPOS.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-sm font-medium mb-1">Número *</span>
                  <input value={form.docNumber} onChange={(e) => setForm((p) => ({ ...p, docNumber: e.target.value }))} required maxLength={20} inputMode="numeric" className={fieldCls} />
                </label>
                <Adjunto label="Foto del frente" value={form.front} onChange={(v) => setForm((p) => ({ ...p, front: v }))} />
                <Adjunto label="Foto del respaldo" value={form.back} onChange={(v) => setForm((p) => ({ ...p, back: v }))} opcional />
                {form.docType === "NIT" && (
                  <Adjunto label="RUT" value={form.rut} onChange={(v) => setForm((p) => ({ ...p, rut: v }))} />
                )}
              </div>
              <p className="text-xs text-muted-foreground">Foto nítida, sin reflejos, con los cuatro bordes visibles. Máximo 6 MB por archivo.</p>
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => setAbierto(false)} className="px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted">Cancelar</button>
                <button type="submit" disabled={busy || !form.front} className="px-4 py-2 text-sm rounded-lg bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white disabled:opacity-50">
                  {busy ? "Enviando…" : "Enviar documentos"}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
