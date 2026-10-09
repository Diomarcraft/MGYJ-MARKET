import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

interface Devolucion {
  id: number;
  orderId: number;
  buyerName: string;
  email: string;
  amount: number;
  status: "PENDING" | "DONE";
  reference: string | null;
  paymentMethod: string;
  wompiTransactionId: string | null;
  reason: string | null;
  createdAt: string;
  processedAt: string | null;
}

const cop = (n: number) => `$${Number(n || 0).toLocaleString("es-CO")} COP`;

// Pedidos cancelados por el comprador antes del envío: la venta ya se
// anuló sola; aquí el admin hace la devolución del dinero y anota el
// comprobante (transferencia o anulación en el panel de Wompi).
export function AdminDevoluciones() {
  const [filtro, setFiltro] = useState<"PENDING" | "DONE">("PENDING");
  const [lista, setLista] = useState<Devolucion[]>([]);
  const [refs, setRefs] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);

  const cargar = () => api.get<{ refunds: Devolucion[] }>(`/admin/refunds?status=${filtro}`).then((r) => setLista(r.refunds)).catch(() => setLista([]));
  useEffect(() => { cargar(); }, [filtro]);

  const marcar = async (id: number) => {
    setError(null);
    try {
      await api.patch(`/admin/refunds/${id}`, { reference: refs[id] || "" });
      cargar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
    }
  };

  return (
    <div className="p-6 space-y-4">
      <div>
        <h3 className="font-semibold text-foreground mb-1">Devoluciones por cancelación</h3>
        <p className="text-sm text-muted-foreground">
          El comprador canceló antes del envío: la venta y el stock ya se ajustaron solos. Devuelve el dinero por el mismo medio
          (en Wompi: Transacciones → la transacción → Anular/Reembolsar, o transferencia) y anota el comprobante.
        </p>
      </div>
      <div className="flex gap-2">
        {(["PENDING", "DONE"] as const).map((s) => (
          <button key={s} onClick={() => setFiltro(s)}
            className={`px-3 py-1.5 rounded-full text-sm border ${filtro === s ? "bg-[#1a2e5a] text-white border-[#1a2e5a]" : "border-border hover:bg-muted"}`}>
            {s === "PENDING" ? "Por devolver" : "Hechas"}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {lista.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">No hay devoluciones en este grupo.</p>
      ) : lista.map((d) => (
        <article key={d.id} className="border border-border rounded-xl p-4">
          <div className="flex flex-wrap justify-between gap-2 mb-2">
            <div>
              <p className="font-semibold">Pedido #{d.orderId} · {cop(d.amount)}</p>
              <p className="text-xs text-muted-foreground">
                {d.buyerName} · {d.email} · {d.paymentMethod === "COD" ? "contraentrega (solo el envío)" : d.paymentMethod}
                {d.wompiTransactionId && <> · Wompi {d.wompiTransactionId}</>}
              </p>
              {d.reason && <p className="text-xs text-muted-foreground mt-0.5">Motivo: {d.reason}</p>}
            </div>
          </div>
          {d.status === "PENDING" ? (
            <div className="flex flex-wrap gap-2">
              <input
                value={refs[d.id] || ""}
                onChange={(e) => setRefs((p) => ({ ...p, [d.id]: e.target.value }))}
                placeholder="Comprobante de la devolución"
                aria-label={`Comprobante de la devolución del pedido ${d.orderId}`}
                className="flex-1 min-w-[200px] px-3 py-2 text-sm rounded-lg border border-border bg-input-background"
              />
              <button onClick={() => marcar(d.id)} className="px-3 py-2 text-sm rounded-lg bg-green-600 text-white hover:bg-green-700">Marcar devuelto</button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Comprobante: {d.reference}</p>
          )}
        </article>
      ))}
    </div>
  );
}
