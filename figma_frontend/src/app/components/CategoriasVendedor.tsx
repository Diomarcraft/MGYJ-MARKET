import { Tag } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

interface Categoria { id: string; code: string; name: string }
interface Estado { elegidas: Categoria[]; deProductos: Categoria[]; maximo: number }

// El vendedor elige las categorías que se muestran en su perfil público.
// Si no elige ninguna, se muestran las de sus productos.
export function CategoriasVendedor() {
  const [todas, setTodas] = useState<Categoria[]>([]);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    api.get<{ categories: Categoria[] }>("/categories").then((r) => setTodas(r.categories)).catch(() => {});
    api.get<Estado>("/auth/categories").then((e) => {
      setEstado(e);
      setSeleccion(e.elegidas.map((c) => String(c.id)));
    }).catch(() => {});
  }, []);

  if (!estado || todas.length === 0) return null;

  const cambiar = (id: string) => {
    setMensaje(null);
    setSeleccion((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= estado.maximo ? s : [...s, id]));
  };

  const guardar = async () => {
    setBusy(true);
    setMensaje(null);
    try {
      const r = await api.put<{ elegidas: Categoria[] }>("/auth/categories", { categorias: seleccion.map(Number) });
      setEstado({ ...estado, elegidas: r.elegidas });
      setMensaje({ ok: true, texto: r.elegidas.length ? "Categorías guardadas." : "Listo: tu perfil mostrará las categorías de tus productos." });
    } catch (err) {
      setMensaje({ ok: false, texto: err instanceof ApiError ? err.message : "No se pudo guardar." });
    }
    setBusy(false);
  };

  const automaticas = estado.deProductos.map((c) => c.name).join(", ");

  return (
    <div className="bg-white rounded-2xl shadow-lg p-8 border border-border mb-6">
      <h3 className="text-foreground mb-2 flex items-center gap-2">
        <Tag className="w-5 h-5 text-[#2d7a3a]" aria-hidden="true" /> Categorías de mi tienda
      </h3>
      <p className="text-sm text-muted-foreground mb-4">
        Elige hasta {estado.maximo} categorías para mostrar en tu perfil de vendedor. Si no eliges ninguna, mostramos las de tus
        productos{automaticas ? ` (ahora: ${automaticas})` : ""}.
      </p>
      <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Categorías">
        {todas.map((c) => {
          const activa = seleccion.includes(String(c.id));
          const lleno = !activa && seleccion.length >= estado.maximo;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={activa}
              disabled={busy || lleno}
              onClick={() => cambiar(String(c.id))}
              className={`px-3 py-1.5 rounded-full text-sm border transition-colors disabled:opacity-40 ${
                activa ? "bg-[#2d7a3a] text-white border-[#2d7a3a]" : "bg-white text-foreground border-border hover:border-[#2d7a3a]"
              }`}
            >
              {c.name}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={guardar}
          disabled={busy}
          className="px-5 py-2.5 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl text-sm disabled:opacity-50"
        >
          {busy ? "Guardando…" : "Guardar categorías"}
        </button>
        {seleccion.length > 0 && (
          <button type="button" disabled={busy} onClick={() => { setSeleccion([]); setMensaje(null); }} className="text-sm text-muted-foreground hover:underline">
            Quitar todas (usar las de mis productos)
          </button>
        )}
      </div>
      {mensaje && (
        <p role={mensaje.ok ? "status" : "alert"} className={`text-sm mt-3 ${mensaje.ok ? "text-[#2d7a3a]" : "text-red-700"}`}>{mensaje.texto}</p>
      )}
    </div>
  );
}
