import { Plus, Trash2 } from "lucide-react";

// Especificaciones técnicas de un producto ("Marca" → "Lenovo").
// Este archivo lo comparten PublicarProducto, EditarProducto (el
// formulario) y DetalleProducto (los recuadros de la publicación), para
// que las reglas sean idénticas en los tres lugares. El backend aplica
// las mismas reglas (backend/src/utils/specifications.js).

export const MAX_SPECS = 10;

export interface Spec {
  label: string;
  value: string;
}

export const emptySpec = (): Spec => ({ label: "", value: "" });

// Devuelve las especificaciones listas para enviar, o un mensaje de
// error. Antes, una fila con solo el nombre (o solo el valor) se
// descartaba en silencio — por eso parecía que "solo se guardaban dos".
export function validateSpecs(specs: Spec[]): { valid: Spec[]; error: string | null } {
  const valid: Spec[] = [];
  for (let i = 0; i < specs.length; i++) {
    const label = specs[i].label.trim();
    const value = specs[i].value.trim();
    if (!label && !value) continue; // fila vacía: se ignora
    if (!label || !value) {
      return {
        valid: [],
        error: `La especificación #${i + 1} está incompleta: escribe el nombre (ej: RAM) y su valor (ej: 16 GB).`,
      };
    }
    valid.push({ label, value });
  }
  if (valid.length > MAX_SPECS) {
    return { valid: [], error: `Puedes agregar máximo ${MAX_SPECS} especificaciones técnicas.` };
  }
  return { valid, error: null };
}

interface EditorProps {
  specs: Spec[];
  onChange: (specs: Spec[]) => void;
}

// Formulario: una fila por especificación, cada fila con su nombre y
// su valor. Máximo 10 filas.
export function EspecificacionesEditor({ specs, onChange }: EditorProps) {
  const filled = specs.filter((s) => s.label.trim() || s.value.trim()).length;
  const canAdd = specs.length < MAX_SPECS;

  const add = () => {
    if (canAdd) onChange([...specs, emptySpec()]);
  };
  const remove = (index: number) => {
    const next = specs.filter((_, i) => i !== index);
    onChange(next.length ? next : [emptySpec()]);
  };
  const update = (index: number, field: keyof Spec, val: string) =>
    onChange(specs.map((s, i) => (i === index ? { ...s, [field]: val } : s)));

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="block text-foreground text-sm font-medium">
          Especificaciones técnicas{" "}
          <span className="text-muted-foreground font-normal">
            ({filled}/{MAX_SPECS})
          </span>
        </label>
        <button
          type="button"
          onClick={add}
          disabled={!canAdd}
          className="flex items-center gap-1 text-sm text-[#1a2e5a] hover:text-[#2d7a3a] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" />
          Agregar
        </button>
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        Cada fila es una especificación: escribe el nombre a la izquierda y su valor a la derecha
        (ej: <span className="font-medium">RAM</span> → <span className="font-medium">16 GB</span>).
      </p>
      <div className="space-y-3">
        {specs.map((spec, idx) => (
          <div key={idx} className="flex gap-3 items-center">
            <span className="w-5 text-xs text-muted-foreground text-right flex-shrink-0">{idx + 1}.</span>
            <input
              type="text"
              value={spec.label}
              maxLength={60}
              aria-label={`Nombre de la especificación ${idx + 1}`}
              onChange={(e) => update(idx, "label", e.target.value)}
              placeholder="Nombre (ej: Procesador)"
              className="flex-1 min-w-0 px-3 py-2 text-sm bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
            />
            <input
              type="text"
              value={spec.value}
              maxLength={120}
              aria-label={`Valor de la especificación ${idx + 1}`}
              onChange={(e) => update(idx, "value", e.target.value)}
              placeholder="Valor (ej: Intel Core i7)"
              className="flex-1 min-w-0 px-3 py-2 text-sm bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
            />
            <button
              type="button"
              onClick={() => remove(idx)}
              title="Eliminar especificación"
              aria-label="Eliminar especificación"
              className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
      {!canAdd && (
        <p className="text-xs text-muted-foreground mt-2">Llegaste al máximo de {MAX_SPECS} especificaciones.</p>
      )}
    </div>
  );
}

// Publicación: un recuadro independiente por especificación. Solo se
// pintan las que existen (1 → 1 recuadro, 10 → 10), nunca vacíos.
export function EspecificacionesGrid({ specs }: { specs: Spec[] }) {
  const items = specs.filter((s) => s.label?.trim() && s.value?.trim());
  if (items.length === 0) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {items.map((spec, index) => (
        <div key={index} className="bg-muted rounded-xl border border-border px-4 py-3 min-w-0">
          <p className="text-xs text-muted-foreground mb-0.5 break-words">{spec.label}</p>
          <p className="text-sm text-foreground font-medium break-words">{spec.value}</p>
        </div>
      ))}
    </div>
  );
}
