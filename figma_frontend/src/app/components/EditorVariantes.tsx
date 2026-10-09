import { Layers } from "lucide-react";
import type { VariantesProducto } from "../context/ProductContext";

// Estado del formulario de variantes (talla, color…). El vendedor
// escribe las opciones separadas por coma y se arma la tabla de
// combinaciones, cada una con su stock.
export interface VariantesForm {
  activo: boolean;
  label1: string;
  opciones1: string;
  label2: string;
  opciones2: string;
  stocks: Record<string, string>; // "M|Rojo" → "3"
}

export const variantesVacias = (): VariantesForm => ({ activo: false, label1: "Talla", opciones1: "", label2: "", opciones2: "", stocks: {} });

const lista = (s: string) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 30);
const clave = (a: string, b: string) => `${a}|${b}`;

export function combinaciones(f: VariantesForm) {
  const a = lista(f.opciones1);
  const b = f.label2.trim() ? lista(f.opciones2) : [""];
  return a.flatMap((v1) => b.map((v2) => ({ value1: v1, value2: v2, stock: Number(f.stocks[clave(v1, v2)] || 0) })));
}

// Lo que se envía al servidor (null = sin variantes).
export function variantesPayload(f: VariantesForm) {
  if (!f.activo) return null;
  return { label1: f.label1.trim(), label2: f.label2.trim() || null, items: combinaciones(f) };
}

export function stockTotal(f: VariantesForm) {
  return combinaciones(f).reduce((s, c) => s + (Number.isFinite(c.stock) ? c.stock : 0), 0);
}

// Error de validación para mostrar antes de enviar (o null).
export function problemaVariantes(f: VariantesForm): string | null {
  if (!f.activo) return null;
  if (!f.label1.trim()) return "Escribe el nombre de la característica (por ejemplo: Talla).";
  if (!lista(f.opciones1).length) return `Escribe las opciones de ${f.label1.toLowerCase()}, separadas por coma.`;
  if (f.label2.trim() && !lista(f.opciones2).length) return `Escribe las opciones de ${f.label2.toLowerCase()}, separadas por coma.`;
  const combos = combinaciones(f);
  if (combos.length > 60) return "Máximo 60 combinaciones por producto.";
  if (combos.some((c) => !Number.isInteger(c.stock) || c.stock < 0 || c.stock > 9999)) return "El stock de cada combinación debe ser un número entre 0 y 9999.";
  if (!combos.some((c) => c.stock > 0)) return "Pon stock en al menos una combinación.";
  return null;
}

// De lo que devuelve el servidor al formulario (para editar).
export function variantesDesdeProducto(v?: VariantesProducto | null): VariantesForm {
  if (!v || !v.items.length) return variantesVacias();
  const stocks: Record<string, string> = {};
  for (const it of v.items) stocks[clave(it.value1, it.value2 || "")] = String(it.stock);
  return {
    activo: true,
    label1: v.label1,
    opciones1: [...new Set(v.items.map((i) => i.value1))].join(", "),
    label2: v.label2 || "",
    opciones2: v.label2 ? [...new Set(v.items.map((i) => i.value2))].join(", ") : "",
    stocks,
  };
}

const inputCls = "w-full px-3 py-2 text-sm bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40";

export function EditorVariantes({ value, onChange }: { value: VariantesForm; onChange: (v: VariantesForm) => void }) {
  const set = (patch: Partial<VariantesForm>) => onChange({ ...value, ...patch });
  const combos = value.activo ? combinaciones(value) : [];
  return (
    <div className="rounded-xl border border-border p-4 space-y-3">
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={value.activo} onChange={(e) => set({ activo: e.target.checked })} className="w-4 h-4 accent-[#1a2e5a]" />
        <span className="text-sm font-medium flex items-center gap-1.5"><Layers className="w-4 h-4" aria-hidden="true" /> Este producto tiene tallas, colores u otras opciones</span>
      </label>
      {value.activo && (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium mb-1">Característica 1</span>
              <input value={value.label1} onChange={(e) => set({ label1: e.target.value })} maxLength={30} placeholder="Talla" className={inputCls} />
            </label>
            <label className="block">
              <span className="block text-xs font-medium mb-1">Opciones (separadas por coma)</span>
              <input value={value.opciones1} onChange={(e) => set({ opciones1: e.target.value })} placeholder="S, M, L, XL" className={inputCls} />
            </label>
            <label className="block">
              <span className="block text-xs font-medium mb-1">Característica 2 (opcional)</span>
              <input value={value.label2} onChange={(e) => set({ label2: e.target.value })} maxLength={30} placeholder="Color" className={inputCls} />
            </label>
            <label className="block">
              <span className="block text-xs font-medium mb-1">Opciones (separadas por coma)</span>
              <input value={value.opciones2} onChange={(e) => set({ opciones2: e.target.value })} disabled={!value.label2.trim()} placeholder="Negro, Blanco, Azul" className={`${inputCls} disabled:opacity-50`} />
            </label>
          </div>
          {combos.length > 0 && (
            <div>
              <p className="text-xs font-medium mb-1.5">Unidades disponibles de cada combinación</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-auto pr-1">
                {combos.map((c) => {
                  const k = clave(c.value1, c.value2);
                  const nombre = [c.value1, c.value2].filter(Boolean).join(" / ");
                  return (
                    <label key={k} className="flex items-center gap-2 bg-muted/50 rounded-lg px-2 py-1.5">
                      <span className="text-sm flex-1 truncate">{nombre}</span>
                      <input
                        inputMode="numeric"
                        value={value.stocks[k] ?? ""}
                        onChange={(e) => set({ stocks: { ...value.stocks, [k]: e.target.value.replace(/\D/g, "").slice(0, 4) } })}
                        placeholder="0"
                        aria-label={`Unidades de ${nombre}`}
                        className="w-16 px-2 py-1 text-sm text-right rounded-md border border-border bg-white"
                      />
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">Total: {stockTotal(value)} unidades. El comprador elige la opción antes de agregar al carrito.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
