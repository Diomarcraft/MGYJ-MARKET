import { useEffect, useState } from "react";
import { api } from "../../lib/api";

interface Entrada {
  id: number;
  admin: string;
  accion: string;
  tipo: string | null;
  objetivo: string | null;
  detalles: Record<string, unknown> | null;
  ip: string | null;
  fecha: string;
}

const fecha = (s: string) =>
  new Date(String(s).replace(" ", "T")).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Registro de auditoría: quién hizo qué en el panel y cuándo
// (backend/src/services/audit.service.js).
export function AdminRegistro() {
  const [lista, setLista] = useState<Entrada[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = async (antesDe?: number) => {
    setCargando(true);
    try {
      const { entries } = await api.get<{ entries: Entrada[] }>(`/admin/audit?limit=50${antesDe ? `&before=${antesDe}` : ""}`);
      setLista((prev) => (antesDe ? [...prev, ...entries] : entries));
      setHayMas(entries.length === 50);
    } catch {
      /* sin registro */
    }
    setCargando(false);
  };
  useEffect(() => { cargar(); }, []);

  return (
    <div className="p-6 space-y-4">
      <div>
        <h3 className="font-semibold text-foreground mb-1">Registro de acciones</h3>
        <p className="text-sm text-muted-foreground">
          Cada cambio hecho por un administrador: quién, qué, sobre qué y cuándo. No se puede editar ni borrar desde aquí.
        </p>
      </div>
      {lista.length === 0 && !cargando ? (
        <p className="text-sm text-muted-foreground text-center py-8">Aún no hay acciones registradas.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr><th className="py-2 pr-3">Fecha</th><th className="pr-3">Administrador</th><th className="pr-3">Acción</th><th className="pr-3">Sobre</th><th>Detalle</th></tr>
            </thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.id} className="border-t border-border align-top">
                  <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">{fecha(e.fecha)}</td>
                  <td className="pr-3">{e.admin}</td>
                  <td className="pr-3 font-medium">{e.accion}</td>
                  <td className="pr-3 whitespace-nowrap">{e.tipo ? `${e.tipo} #${e.objetivo}` : "—"}</td>
                  <td className="text-xs text-muted-foreground break-words max-w-xs">
                    {e.detalles ? Object.entries(e.detalles).map(([k, v]) => `${k}: ${String(v)}`).join(" · ") : "—"}
                    {e.ip && <span className="block">IP {e.ip}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hayMas && (
        <button onClick={() => cargar(lista[lista.length - 1]?.id)} disabled={cargando} className="px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted disabled:opacity-50">
          {cargando ? "Cargando…" : "Ver más"}
        </button>
      )}
    </div>
  );
}
