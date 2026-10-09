import { Cookie } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ANALITICA_ACTIVA, aplicarConsentimientoAnalitica } from "../../lib/analitica";

// Aviso de cookies. Hoy MGYJ MARKET solo guarda lo estrictamente
// necesario (sesión, carrito, pago en curso) y NO usa analítica ni
// publicidad: por eso "Aceptar" y "Solo esenciales" funcionan igual. La
// elección queda guardada; si algún día se agregan cookies opcionales,
// consentimientoOpcional() dirá si se pueden activar.
const KEY = "mgyj_cookie_consent";
// Si se activa la analítica cambia la versión: se vuelve a preguntar a todos.
const VERSION = ANALITICA_ACTIVA ? "2026-10-09-analitica" : "2026-10-05";
const EVENT = "mgyj-cookie-preferences";

type Eleccion = { opcionales: boolean; version: string; fecha: string };

function leer(): Eleccion | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && v.version === VERSION ? v : null;
  } catch {
    return null;
  }
}

export function consentimientoOpcional(): boolean {
  return !!leer()?.opcionales;
}

// Vuelve a mostrar el aviso (enlace "Preferencias de cookies").
export function abrirPreferenciasCookies() {
  window.dispatchEvent(new Event(EVENT));
}

export function AvisoCookies() {
  const [visible, setVisible] = useState(() => !leer());

  // Al cargar la página se respeta la elección que ya estaba guardada.
  useEffect(() => { aplicarConsentimientoAnalitica(consentimientoOpcional()); }, []);
  const primerBoton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const abrir = () => setVisible(true);
    window.addEventListener(EVENT, abrir);
    return () => window.removeEventListener(EVENT, abrir);
  }, []);

  useEffect(() => {
    if (visible) primerBoton.current?.focus();
  }, [visible]);

  const guardar = (opcionales: boolean) => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ opcionales, version: VERSION, fecha: new Date().toISOString() }));
    } catch {
      /* navegador sin almacenamiento: se vuelve a preguntar la próxima vez */
    }
    aplicarConsentimientoAnalitica(opcionales);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="aviso-cookies-titulo"
      aria-describedby="aviso-cookies-texto"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-[9998] bg-white border border-border rounded-2xl shadow-2xl p-5"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#1a2e5a]/10 text-[#1a2e5a] flex items-center justify-center flex-shrink-0">
          <Cookie className="w-5 h-5" aria-hidden="true" />
        </div>
        <div>
          <p id="aviso-cookies-titulo" className="font-semibold text-foreground mb-1">Usamos solo lo necesario</p>
          <p id="aviso-cookies-texto" className="text-sm text-muted-foreground">
            Guardamos en tu navegador tu sesión, tu carrito y el pago en curso para que la tienda funcione.{" "}
            {ANALITICA_ACTIVA
              ? "Si aceptas, contamos visitas de forma anónima con Plausible (sin cookies ni datos personales); con \"Solo esenciales\" no lo hacemos. No usamos publicidad. Al pagar, Wompi puede usar sus propias cookies."
              : "No usamos cookies de publicidad ni de analítica. Al pagar, Wompi puede usar sus propias cookies."}{" "}
            <a
              href="/cookies"
              target="_blank"
              rel="noopener"
              className="text-[#1a2e5a] font-medium underline underline-offset-2"
            >
              Política de cookies<span className="sr-only"> (se abre en una pestaña nueva)</span>
            </a>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-4 justify-end">
        <button
          onClick={() => guardar(false)}
          className="px-4 py-2 text-sm rounded-xl border-2 border-[#1a2e5a] text-[#1a2e5a] hover:bg-[#1a2e5a]/5 transition-colors"
        >
          Solo esenciales
        </button>
        <button
          ref={primerBoton}
          onClick={() => guardar(true)}
          className="px-4 py-2 text-sm rounded-xl bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white shadow hover:shadow-md transition-all"
        >
          Aceptar
        </button>
      </div>
    </div>
  );
}
