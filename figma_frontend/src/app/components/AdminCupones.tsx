import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

interface Cupon {
  id: number;
  code: string;
  description: string | null;
  type: "PERCENT" | "FIXED";
  value: number;
  minSubtotal: number;
  maxDiscount: number | null;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  maxUsesPerUser: number;
  active: boolean;
  used: number;
  discounted: number;
}

const cop = (n: number) => `$${Number(n || 0).toLocaleString("es-CO")}`;
const vacio = { code: "", description: "", type: "PERCENT", value: "", minSubtotal: "", maxDiscount: "", maxUses: "", maxUsesPerUser: "1", startsAt: "", endsAt: "" };
const inputCls = "w-full px-3 py-2 text-sm rounded-lg border border-border bg-input-background";

// Cupones de campaña. El descuento lo asume la plataforma: el vendedor
// recibe su venta completa (ver backend/src/services/coupon.service.js).
export function AdminCupones() {
  const [lista, setLista] = useState<Cupon[]>([]);
  const [form, setForm] = useState({ ...vacio });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const cargar = () => api.get<{ coupons: Cupon[] }>("/admin/coupons").then((r) => setLista(r.coupons)).catch(() => {});
  useEffect(() => { cargar(); }, []);
  const set = (k: keyof typeof vacio, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOk(false);
    try {
      await api.post("/admin/coupons", {
        ...form,
        value: Number(form.value),
        startsAt: form.startsAt || null,
        endsAt: form.endsAt || null,
      });
      setForm({ ...vacio });
      setOk(true);
      cargar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear el cupón.");
    }
  };

  const toggle = async (c: Cupon) => {
    await api.patch(`/admin/coupons/${c.id}`, { active: !c.active }).catch(() => {});
    cargar();
  };

  const campo = (k: keyof typeof vacio, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="block text-xs font-medium mb-1">{label}</span>
      <input value={form[k]} onChange={(e) => set(k, e.target.value)} className={inputCls} {...props} />
    </label>
  );

  return (
    <div className="p-6 space-y-6">
      <div>
        <h3 className="font-semibold text-foreground mb-1">Cupones de descuento</h3>
        <p className="text-sm text-muted-foreground">El descuento lo asume MGYJ MARKET (el vendedor cobra su venta completa). Solo aplican a pagos en línea.</p>
      </div>

      <form onSubmit={crear} className="border border-border rounded-xl p-4 space-y-3">
        <div className="grid sm:grid-cols-3 gap-3">
          {campo("code", "Código *", { placeholder: "LANZAMIENTO", maxLength: 30, required: true })}
          <label className="block">
            <span className="block text-xs font-medium mb-1">Tipo *</span>
            <select value={form.type} onChange={(e) => set("type", e.target.value)} className={inputCls}>
              <option value="PERCENT">Porcentaje (%)</option>
              <option value="FIXED">Valor fijo ($)</option>
            </select>
          </label>
          {campo("value", form.type === "PERCENT" ? "Porcentaje (1 a 90) *" : "Valor en pesos *", { inputMode: "numeric", required: true })}
          {campo("minSubtotal", "Compra mínima ($)", { inputMode: "numeric", placeholder: "0" })}
          {form.type === "PERCENT" && campo("maxDiscount", "Descuento máximo ($)", { inputMode: "numeric", placeholder: "Sin tope" })}
          {campo("maxUses", "Usos totales", { inputMode: "numeric", placeholder: "Sin límite" })}
          {campo("maxUsesPerUser", "Usos por persona", { inputMode: "numeric" })}
          {campo("startsAt", "Desde", { type: "datetime-local" })}
          {campo("endsAt", "Hasta", { type: "datetime-local" })}
        </div>
        {campo("description", "Descripción interna", { maxLength: 150, placeholder: "Campaña de lanzamiento" })}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {ok && <p role="status" className="text-sm text-green-700">Cupón creado.</p>}
        <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-[#1a2e5a] text-white">Crear cupón</button>
      </form>

      {lista.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">Aún no hay cupones.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr><th className="py-2">Código</th><th>Descuento</th><th>Condiciones</th><th>Usos</th><th>Descontado</th><th></th></tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} className="border-t border-border">
                  <td className="py-2 font-mono font-semibold">{c.code}</td>
                  <td>{c.type === "PERCENT" ? `${c.value}%${c.maxDiscount ? ` (máx. ${cop(c.maxDiscount)})` : ""}` : cop(c.value)}</td>
                  <td className="text-xs text-muted-foreground">
                    {c.minSubtotal ? `Desde ${cop(c.minSubtotal)}` : "Sin mínimo"}
                    {c.endsAt && ` · hasta ${new Date(String(c.endsAt).replace(" ", "T")).toLocaleDateString("es-CO")}`}
                    {` · ${c.maxUsesPerUser} por persona`}
                  </td>
                  <td>{c.used}{c.maxUses ? ` / ${c.maxUses}` : ""}</td>
                  <td>{cop(c.discounted)}</td>
                  <td className="text-right">
                    <button onClick={() => toggle(c)} className={`px-3 py-1 rounded-lg text-xs border ${c.active ? "border-red-300 text-red-700" : "border-green-300 text-green-700"}`}>
                      {c.active ? "Desactivar" : "Activar"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
