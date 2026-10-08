// Canal de tiempo real (Server-Sent Events) con el backend: mensajes y
// notificaciones llegan al instante. Si el canal se cae, la app sigue
// funcionando con el sondeo periódico de siempre y se reconecta sola.
import { api, getToken } from "./api";

const API_URL = (import.meta as any).env?.VITE_API_URL || "/api";
const EVENTO = "mgyj-tiempo-real";

export type EventoTiempoReal =
  | { tipo: "message"; datos: { conversationId: number } }
  | { tipo: "notification"; datos: { id: number; title: string } };

let fuente: EventSource | null = null;
let reintento: ReturnType<typeof setTimeout> | null = null;
let activo = false;
let espera = 2000;

export const tiempoRealConectado = () => !!fuente && fuente.readyState === EventSource.OPEN;

async function abrir() {
  if (!activo || !getToken() || typeof EventSource === "undefined") return;
  try {
    const { ticket } = await api.post<{ ticket: string }>("/realtime/ticket");
    if (!activo) return;
    const es = new EventSource(`${API_URL}/realtime/stream?ticket=${ticket}`);
    fuente = es;
    es.addEventListener("ready", () => { espera = 2000; });
    for (const tipo of ["message", "notification"] as const) {
      es.addEventListener(tipo, (ev) => {
        let datos: any = {};
        try { datos = JSON.parse((ev as MessageEvent).data); } catch { /* vacío */ }
        window.dispatchEvent(new CustomEvent(EVENTO, { detail: { tipo, datos } }));
      });
    }
    es.addEventListener("logout", () => cerrarFuente());
    // El ticket es de un solo uso: ante un corte se pide uno nuevo.
    es.onerror = () => {
      cerrarFuente();
      programar();
    };
  } catch {
    programar();
  }
}

function cerrarFuente() {
  fuente?.close();
  fuente = null;
}

function programar() {
  if (!activo || reintento) return;
  reintento = setTimeout(() => {
    reintento = null;
    abrir();
  }, espera);
  espera = Math.min(espera * 2, 60000);
}

export function iniciarTiempoReal() {
  if (activo) return;
  activo = true;
  espera = 2000;
  abrir();
}

export function detenerTiempoReal() {
  activo = false;
  if (reintento) clearTimeout(reintento);
  reintento = null;
  cerrarFuente();
}

// Suscribirse desde un componente; devuelve la función para desuscribirse.
export function alRecibir(fn: (e: EventoTiempoReal) => void) {
  const h = (ev: Event) => fn((ev as CustomEvent).detail);
  window.addEventListener(EVENTO, h);
  return () => window.removeEventListener(EVENTO, h);
}
