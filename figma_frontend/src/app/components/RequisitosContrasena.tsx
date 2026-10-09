import { Check, X } from "lucide-react";

// Requisitos de la contraseña, en vivo mientras se escribe. Son los
// mismos de backend/src/utils/passwordPolicy.js; el servidor revisa
// además las contraseñas comunes, las filtradas y las últimas usadas.

export interface DatosPersona {
  email?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  documentNumber?: string;
  isAdmin?: boolean;
}

const strip = (s?: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function requisitos(pw: string, persona: DatosPersona = {}) {
  const min = persona.isAdmin ? 12 : 10;
  const lower = strip(pw);
  const personales = [
    strip(persona.email).split("@")[0],
    strip(persona.username),
    ...strip(persona.firstName).split(/\s+/),
    ...strip(persona.lastName).split(/\s+/),
    strip(persona.documentNumber),
  ].filter((p) => p.length >= 4);
  return [
    { ok: pw.length >= min && pw.length <= 72, texto: `${min} caracteres o más` },
    { ok: /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(pw) && /\d/.test(pw), texto: "Letras y números" },
    { ok: !!pw && !/(.)\1{3,}/.test(pw), texto: "Sin repetir un carácter 4 veces" },
    { ok: !!pw && !personales.some((p) => lower.includes(p)), texto: "Sin tu nombre, correo, usuario ni documento" },
  ];
}

export const cumpleRequisitos = (pw: string, persona?: DatosPersona) => requisitos(pw, persona).every((r) => r.ok);

// 0 a 4: para la barra de fortaleza.
function fortaleza(pw: string, persona?: DatosPersona) {
  if (!pw) return 0;
  let n = requisitos(pw, persona).filter((r) => r.ok).length - 1;
  if (pw.length >= 14) n += 1;
  if (/[^A-Za-z0-9]/.test(pw) || /\s/.test(pw)) n += 0.5;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) n += 0.5;
  return Math.max(0, Math.min(4, Math.floor(n)));
}

const NIVELES = [
  { txt: "Muy débil", cls: "bg-red-500" },
  { txt: "Débil", cls: "bg-orange-500" },
  { txt: "Aceptable", cls: "bg-amber-500" },
  { txt: "Buena", cls: "bg-lime-600" },
  { txt: "Muy buena", cls: "bg-green-600" },
];

export function RequisitosContrasena({ password, persona, id }: { password: string; persona?: DatosPersona; id?: string }) {
  const nivel = fortaleza(password, persona);
  return (
    <div id={id} className="mt-2 space-y-2" aria-live="polite">
      {password && (
        <div className="flex items-center gap-2">
          <div className="flex-1 grid grid-cols-4 gap-1" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-1.5 rounded-full ${i < nivel ? NIVELES[nivel].cls : "bg-slate-200"}`} />
            ))}
          </div>
          <span className="text-xs font-medium text-muted-foreground w-20 text-right">{NIVELES[nivel].txt}</span>
        </div>
      )}
      <ul className="grid sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
        {requisitos(password, persona).map((r) => (
          <li key={r.texto} className={`flex items-center gap-1.5 ${r.ok ? "text-green-700" : "text-muted-foreground"}`}>
            {r.ok ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <X className="w-3.5 h-3.5" aria-hidden="true" />}
            {r.texto}
            <span className="sr-only">{r.ok ? "(cumple)" : "(falta)"}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Tip: una frase de varias palabras es fácil de recordar y difícil de adivinar.</p>
    </div>
  );
}
