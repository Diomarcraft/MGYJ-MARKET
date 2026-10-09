import { Check, Eye, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError, getToken } from "../../lib/api";

interface Verificacion {
  id: number;
  userId: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  fullName: string;
  docType: string;
  docNumber: string;
  hasBack: boolean;
  hasRut: boolean;
  reviewNote: string | null;
  createdAt: string;
  email: string;
  accountName: string;
  accountDoc: string | null;
}

const API_URL = (import.meta as any).env?.VITE_API_URL || "/api";

// Las fotos del documento llegan por la API (con el token del admin),
// nunca desde una dirección pública. Se abren en una pestaña aparte.
async function verArchivo(id: number, kind: "front" | "back" | "rut") {
  const res = await fetch(`${API_URL}/admin/verifications/${id}/files/${kind}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) return alert("No se pudo abrir el archivo.");
  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function AdminVerificaciones() {
  const [filtro, setFiltro] = useState<"PENDING" | "APPROVED" | "REJECTED">("PENDING");
  const [lista, setLista] = useState<Verificacion[]>([]);
  const [notas, setNotas] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);

  const cargar = () => api.get<{ verifications: Verificacion[] }>(`/admin/verifications?status=${filtro}`)
    .then((r) => setLista(r.verifications)).catch(() => setLista([]));
  useEffect(() => { cargar(); }, [filtro]);

  const decidir = async (id: number, action: "approve" | "reject") => {
    setError(null);
    try {
      await api.patch(`/admin/verifications/${id}`, { action, note: notas[id] || "" });
      cargar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
    }
  };

  return (
    <div className="p-6 space-y-4">
      <div>
        <h3 className="font-semibold text-foreground mb-1">Verificación de vendedores</h3>
        <p className="text-sm text-muted-foreground">
          Compara el nombre y el número con la foto del documento y con los datos de la cuenta. Sin aprobación, el vendedor no puede retirar.
        </p>
      </div>
      <div className="flex gap-2">
        {(["PENDING", "APPROVED", "REJECTED"] as const).map((s) => (
          <button key={s} onClick={() => setFiltro(s)}
            className={`px-3 py-1.5 rounded-full text-sm border ${filtro === s ? "bg-[#1a2e5a] text-white border-[#1a2e5a]" : "border-border hover:bg-muted"}`}>
            {s === "PENDING" ? "Por revisar" : s === "APPROVED" ? "Aprobadas" : "Rechazadas"}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {lista.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">No hay verificaciones en este grupo.</p>
      ) : lista.map((v) => {
        const docDistinto = !!v.accountDoc && v.accountDoc !== v.docNumber;
        return (
          <article key={v.id} className="border border-border rounded-xl p-4">
            <div className="flex flex-wrap justify-between gap-2 mb-2">
              <div>
                <p className="font-semibold">{v.fullName} <span className="text-muted-foreground font-normal">· {v.docType} {v.docNumber}</span></p>
                <p className="text-xs text-muted-foreground">Cuenta: {v.accountName} · {v.email} · enviado {new Date(String(v.createdAt).replace(" ", "T")).toLocaleString("es-CO")}</p>
                {docDistinto && <p className="text-xs text-orange-700 mt-1">Ojo: el número no coincide con el del registro ({v.accountDoc}).</p>}
              </div>
              <div className="flex gap-2 text-sm">
                <button onClick={() => verArchivo(v.id, "front")} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted"><Eye className="w-4 h-4" aria-hidden="true" /> Frente</button>
                {v.hasBack && <button onClick={() => verArchivo(v.id, "back")} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted"><Eye className="w-4 h-4" aria-hidden="true" /> Respaldo</button>}
                {v.hasRut && <button onClick={() => verArchivo(v.id, "rut")} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted"><Eye className="w-4 h-4" aria-hidden="true" /> RUT</button>}
              </div>
            </div>
            {v.status === "PENDING" ? (
              <div className="flex flex-wrap gap-2 items-center">
                <input
                  value={notas[v.id] || ""}
                  onChange={(e) => setNotas((p) => ({ ...p, [v.id]: e.target.value }))}
                  placeholder="Motivo (obligatorio si rechazas)"
                  aria-label={`Motivo para ${v.fullName}`}
                  className="flex-1 min-w-[200px] px-3 py-2 text-sm rounded-lg border border-border bg-input-background"
                />
                <button onClick={() => decidir(v.id, "reject")} className="flex items-center gap-1 px-3 py-2 text-sm rounded-lg border border-red-300 text-red-700 hover:bg-red-50"><X className="w-4 h-4" aria-hidden="true" /> Rechazar</button>
                <button onClick={() => decidir(v.id, "approve")} className="flex items-center gap-1 px-3 py-2 text-sm rounded-lg bg-green-600 text-white hover:bg-green-700"><Check className="w-4 h-4" aria-hidden="true" /> Aprobar</button>
              </div>
            ) : v.reviewNote && <p className="text-sm text-muted-foreground">Nota: {v.reviewNote}</p>}
          </article>
        );
      })}
    </div>
  );
}
