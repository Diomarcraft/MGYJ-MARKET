import { Package } from "lucide-react";
import type { PaqueteEnvio } from "../context/ProductContext";

export interface PaqueteForm { weightKg: string; lengthCm: string; widthCm: string; heightCm: string }

export const paqueteVacio = (): PaqueteForm => ({ weightKg: "", lengthCm: "", widthCm: "", heightCm: "" });

export const paqueteDesde = (p?: PaqueteEnvio | null): PaqueteForm =>
  p ? { weightKg: String(p.weightKg), lengthCm: String(p.lengthCm), widthCm: String(p.widthCm), heightCm: String(p.heightCm) } : paqueteVacio();

/** null si está vacío; un texto de error si está incompleto o fuera de rango. */
export function paquetePayload(f: PaqueteForm): PaqueteEnvio | null | string {
  const vals = [f.weightKg, f.lengthCm, f.widthCm, f.heightCm].map((v) => v.trim());
  if (vals.every((v) => !v)) return null;
  if (vals.some((v) => !v)) return "Para el envío completa el peso y las tres medidas del paquete (o déjalos todos vacíos).";
  const weightKg = Number(vals[0].replace(",", "."));
  const [lengthCm, widthCm, heightCm] = vals.slice(1).map(Number);
  if (!(weightKg >= 0.01 && weightKg <= 150)) return "El peso del paquete debe estar entre 0,01 y 150 kg.";
  if (![lengthCm, widthCm, heightCm].every((n) => Number.isInteger(n) && n >= 1 && n <= 300)) return "Las medidas del paquete van en centímetros enteros, entre 1 y 300.";
  return { weightKg, lengthCm, widthCm, heightCm };
}

const inputCls = "w-full px-3 py-2.5 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40";

// Peso y medidas del paquete ya empacado: con ellos las transportadoras
// cotizan el envío real en el checkout.
export function CamposPaquete({ value, onChange }: { value: PaqueteForm; onChange: (v: PaqueteForm) => void }) {
  const campo = (key: keyof PaqueteForm, label: string, unidad: string, step: string) => (
    <div>
      <label htmlFor={`paquete-${key}`} className="block text-xs text-muted-foreground mb-1">{label} ({unidad})</label>
      <input id={`paquete-${key}`} type="number" inputMode="decimal" min="0" step={step} value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })} className={inputCls} />
    </div>
  );
  return (
    <fieldset className="rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-medium text-foreground flex items-center gap-1.5">
        <Package className="w-4 h-4 text-[#2d7a3a]" aria-hidden="true" /> Paquete para el envío
      </legend>
      <p className="text-xs text-muted-foreground mb-3">
        Peso y medidas del producto ya empacado. Con esto las transportadoras le muestran al comprador el precio real del envío.
        Si lo dejas vacío, se cotiza como un paquete pequeño (1 kg, 20×20×10 cm).
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {campo("weightKg", "Peso", "kg", "0.01")}
        {campo("lengthCm", "Largo", "cm", "1")}
        {campo("widthCm", "Ancho", "cm", "1")}
        {campo("heightCm", "Alto", "cm", "1")}
      </div>
    </fieldset>
  );
}
