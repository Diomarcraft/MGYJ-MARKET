import { useEffect, useState } from "react";
import { Sparkles, Loader2, Check, X } from "lucide-react";
import { api } from "../../lib/api";
import { MAX_SPECS, type Spec } from "./EspecificacionesTecnicas";

// "Generar con IA" en Publicar y Editar producto. Manda las fotos y lo
// que escriba el vendedor al backend (/api/ai/product-listing), muestra
// la sugerencia y SOLO la aplica al formulario si el vendedor la acepta.
// Si la IA no está activada en el servidor, el componente no se muestra.

export interface SugerenciaIA {
  name: string;
  description: string;
  category: string;
  specifications: Spec[];
}

interface AsistenteIAProps {
  nombre: string;
  categoria: string;
  imagenes: string[];
  onAplicar: (s: SugerenciaIA) => void;
}

const NOMBRES_CATEGORIA: Record<string, string> = {
  electronica: "Electrónica", ropa: "Ropa", hogar: "Hogar", deportes: "Deportes",
  juguetes: "Juguetes", libros: "Libros", alimentos: "Alimentos", otros: "Otros",
};

// Se consulta una sola vez por visita.
let estadoIA: Promise<boolean> | null = null;
function iaActivada(): Promise<boolean> {
  if (!estadoIA) {
    estadoIA = api.get<{ enabled: boolean }>("/ai/status").then((r) => !!r.enabled).catch(() => {
      estadoIA = null; // reintenta la próxima vez
      return false;
    });
  }
  return estadoIA;
}

// Las imágenes ya publicadas pueden venir con dominio; el servidor espera la ruta.
function rutaImagen(img: string): string {
  if (img.startsWith("data:")) return img;
  try { return new URL(img, window.location.origin).pathname; } catch { return img; }
}

// Conserva las especificaciones que ya escribió el vendedor y agrega las nuevas.
export function combinarSpecs(actuales: Spec[], sugeridas: Spec[]): Spec[] {
  const llenas = actuales.filter((s) => s.label.trim() && s.value.trim());
  const usadas = new Set(llenas.map((s) => s.label.trim().toLowerCase()));
  const nuevas = sugeridas.filter((s) => !usadas.has(s.label.trim().toLowerCase()));
  const resultado = [...llenas, ...nuevas].slice(0, MAX_SPECS);
  return resultado.length ? resultado : [{ label: "", value: "" }];
}

export function AsistenteIA({ nombre, categoria, imagenes, onAplicar }: AsistenteIAProps) {
  const [activa, setActiva] = useState(false);
  const [notas, setNotas] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [sugerencia, setSugerencia] = useState<SugerenciaIA | null>(null);

  useEffect(() => {
    let vivo = true;
    iaActivada().then((ok) => vivo && setActiva(ok));
    return () => { vivo = false; };
  }, []);

  if (!activa) return null;

  const generar = async () => {
    setError("");
    if (imagenes.length === 0 && !nombre.trim() && !notas.trim()) {
      setError("Sube al menos una foto o escribe el nombre del producto.");
      return;
    }
    setCargando(true);
    try {
      const { suggestion } = await api.post<{ suggestion: SugerenciaIA }>("/ai/product-listing", {
        name: nombre,
        category: categoria,
        notes: notas,
        images: imagenes.slice(0, 3).map(rutaImagen),
      });
      setSugerencia(suggestion);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar la sugerencia.");
    } finally {
      setCargando(false);
    }
  };

  const aplicar = () => {
    if (sugerencia) onAplicar(sugerencia);
    setSugerencia(null);
  };

  return (
    <div className="rounded-xl border border-[#1a2e5a]/20 bg-gradient-to-br from-[#1a2e5a]/5 to-[#2d7a3a]/5 p-4 space-y-3">
      <div className="flex items-start gap-2">
        <Sparkles className="w-5 h-5 text-[#2d7a3a] flex-shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="text-sm font-medium text-foreground">Completa tu anuncio con IA</p>
          <p className="text-xs text-muted-foreground">
            Con tus fotos y, si quieres, unas notas sobre el producto, la IA propone el nombre, la descripción, la
            categoría y las especificaciones, y llena los campos de arriba. Tú revisas todo antes de guardar.
          </p>
        </div>
      </div>

      <textarea
        value={notas}
        onChange={(e) => setNotas(e.target.value.slice(0, 1000))}
        rows={2}
        aria-label="Datos del producto para la IA"
        placeholder="Opcional. Ej: usado 6 meses, funciona perfecto, incluye cargador y caja original"
        className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 resize-none"
      />

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={generar}
          disabled={cargando}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm text-white rounded-lg bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] disabled:opacity-60"
        >
          {cargando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {cargando ? "Generando..." : "Generar con IA"}
        </button>
        <span className="text-xs text-muted-foreground">
          {imagenes.length > 0 ? `Usará ${Math.min(imagenes.length, 3)} foto(s).` : "Sin fotos funciona peor."}
        </span>
      </div>

      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}

      {sugerencia && (
        <div className="bg-white rounded-lg border border-border p-4 space-y-3 text-sm" aria-live="polite">
          <p className="text-xs font-medium text-[#2d7a3a] uppercase tracking-wide">Sugerencia de la IA</p>
          <div>
            <p className="text-xs text-muted-foreground">Nombre</p>
            <p className="font-medium text-foreground break-words">{sugerencia.name}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Categoría</p>
            <p className="text-foreground">{NOMBRES_CATEGORIA[sugerencia.category] ?? sugerencia.category}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Descripción</p>
            <p className="text-foreground whitespace-pre-line break-words">{sugerencia.description}</p>
          </div>
          {sugerencia.specifications.length > 0 && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">Especificaciones</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {sugerencia.specifications.map((s, i) => (
                  <li key={i} className="break-words">
                    <span className="text-muted-foreground">{s.label}:</span> {s.value}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Revisa que todo sea correcto: la IA puede equivocarse con marcas, modelos o medidas.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={aplicar}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-[#2d7a3a] text-white"
            >
              <Check className="w-4 h-4" /> Usar sugerencia
            </button>
            <button
              type="button"
              onClick={() => setSugerencia(null)}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-border hover:bg-muted"
            >
              <X className="w-4 h-4" /> Descartar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
