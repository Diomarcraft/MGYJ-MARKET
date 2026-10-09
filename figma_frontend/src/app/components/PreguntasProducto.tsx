import { MessageCircleQuestion, CornerDownRight, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

interface Pregunta {
  id: number;
  question: string;
  answer: string | null;
  askedBy: string;
  askedById: string;
  createdAt: string;
  answeredAt: string | null;
}

interface Props {
  productId: number;
  sellerId: string;
  currentUserId?: string;
  isAdmin?: boolean;
  onLogin: () => void;
}

const fecha = (s: string) => new Date(String(s).replace(" ", "T")).toLocaleDateString("es-CO", { day: "numeric", month: "short" });

// Preguntas públicas al vendedor: quedan para que el siguiente comprador
// no tenga que preguntar lo mismo.
export function PreguntasProducto({ productId, sellerId, currentUserId, isAdmin, onLogin }: Props) {
  const [preguntas, setPreguntas] = useState<Pregunta[]>([]);
  const [texto, setTexto] = useState("");
  const [respuestas, setRespuestas] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const esVendedor = !!currentUserId && currentUserId === sellerId;

  const cargar = () => api.get<{ questions: Pregunta[] }>(`/products/${productId}/questions`).then((r) => setPreguntas(r.questions)).catch(() => {});
  useEffect(() => { cargar(); }, [productId]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await fn(); await cargar(); } catch (err) { setError(err instanceof ApiError ? err.message : "No se pudo completar."); }
    setBusy(false);
  };

  return (
    <section className="bg-white rounded-2xl shadow-lg border border-border p-6" aria-labelledby="preguntas-titulo">
      <h2 id="preguntas-titulo" className="text-foreground mb-4 flex items-center gap-2">
        <MessageCircleQuestion className="w-5 h-5 text-[#1a2e5a]" aria-hidden="true" /> Preguntas al vendedor ({preguntas.length})
      </h2>

      {!esVendedor && (
        currentUserId ? (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api.post(`/products/${productId}/questions`, { question: texto }); setTexto(""); }); }} className="mb-5">
            <label htmlFor="nueva-pregunta" className="sr-only">Escribe tu pregunta</label>
            <div className="flex gap-2">
              <input
                id="nueva-pregunta"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                maxLength={500}
                placeholder="Pregúntale al vendedor (talla, garantía, envío…)"
                className="flex-1 px-4 py-2.5 text-sm bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
              />
              <button type="submit" disabled={busy || texto.trim().length < 5} className="px-4 py-2.5 text-sm rounded-lg bg-[#1a2e5a] text-white disabled:opacity-50">Preguntar</button>
            </div>
            <p className="text-xs text-muted-foreground mt-1">Tu pregunta y la respuesta serán públicas. No escribas teléfonos ni correos.</p>
          </form>
        ) : (
          <button onClick={onLogin} className="mb-5 text-sm text-[#1a2e5a] font-medium hover:underline">Inicia sesión para preguntar</button>
        )
      )}

      {error && <p role="alert" className="text-sm text-red-700 mb-3">{error}</p>}

      {preguntas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nadie ha preguntado todavía.</p>
      ) : (
        <ul className="space-y-4">
          {preguntas.map((q) => (
            <li key={q.id} className="border-b border-border last:border-0 pb-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-foreground">{q.question}</p>
                {((q.askedById === currentUserId && !q.answer) || esVendedor || isAdmin) && (
                  <button
                    onClick={() => run(() => api.delete(`/products/questions/${q.id}`))}
                    className="p-1 text-muted-foreground hover:text-red-600"
                    aria-label="Borrar pregunta"
                    title="Borrar pregunta"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{q.askedBy} · {fecha(q.createdAt)}</p>
              {q.answer ? (
                <p className="mt-1.5 flex items-start gap-1.5 text-sm text-foreground/90">
                  <CornerDownRight className="w-4 h-4 mt-0.5 text-[#2d7a3a] flex-shrink-0" aria-hidden="true" />
                  <span>{q.answer} <span className="text-xs text-muted-foreground">· {q.answeredAt ? fecha(q.answeredAt) : ""}</span></span>
                </p>
              ) : (esVendedor || isAdmin) ? (
                <form onSubmit={(e) => { e.preventDefault(); run(() => api.post(`/products/questions/${q.id}/answer`, { answer: respuestas[q.id] || "" })); }} className="mt-2 flex gap-2">
                  <input
                    value={respuestas[q.id] || ""}
                    onChange={(e) => setRespuestas((p) => ({ ...p, [q.id]: e.target.value }))}
                    maxLength={1000}
                    placeholder="Escribe tu respuesta"
                    aria-label={`Responder: ${q.question}`}
                    className="flex-1 px-3 py-2 text-sm bg-input-background rounded-lg border border-border"
                  />
                  <button type="submit" disabled={busy || !(respuestas[q.id] || "").trim()} className="px-3 py-2 text-sm rounded-lg bg-[#2d7a3a] text-white disabled:opacity-50">Responder</button>
                </form>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground italic">Esperando respuesta del vendedor.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
