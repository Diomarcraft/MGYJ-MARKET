import { ShieldCheck, Smartphone, Copy, CheckCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

interface Estado { enabled: boolean; recoveryCodesLeft: number; required: boolean }

const fieldCls = "w-full px-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40";

// Tarjeta del perfil: activar / desactivar la verificación en dos pasos
// con una app de autenticación (Google Authenticator, Microsoft
// Authenticator, Authy…).
export function DosPasos({ destacado = false }: { destacado?: boolean }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [paso, setPaso] = useState<"inicio" | "clave" | "qr" | "codigos" | "desactivar">("inicio");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [qr, setQr] = useState<{ qr: string; secret: string } | null>(null);
  const [codigos, setCodigos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const cargar = () => api.get<Estado>("/auth/2fa").then(setEstado).catch(() => {});
  useEffect(() => { cargar(); }, []);

  const reset = () => { setPaso("inicio"); setPassword(""); setCode(""); setQr(null); setError(null); };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (err) { setError(err instanceof ApiError ? err.message : "No se pudo completar. Intenta de nuevo."); }
    setBusy(false);
  };

  const generar = () => run(async () => {
    const r = await api.post<{ qr: string; secret: string }>("/auth/2fa/setup", { password });
    setQr(r);
    setPassword("");
    setPaso("qr");
  });
  const activar = () => run(async () => {
    const r = await api.post<{ recoveryCodes: string[] }>("/auth/2fa/enable", { code });
    setCodigos(r.recoveryCodes);
    setCode("");
    setPaso("codigos");
    cargar();
  });
  const desactivar = () => run(async () => {
    await api.post("/auth/2fa/disable", { password, code });
    reset();
    cargar();
  });

  if (!estado) return null;

  return (
    <div className={`bg-white rounded-2xl shadow-lg p-8 border mb-6 ${destacado && !estado.enabled ? "border-amber-300" : "border-border"}`}>
      <h3 className="text-foreground mb-2 flex items-center gap-2">
        <ShieldCheck className="w-5 h-5" aria-hidden="true" /> Verificación en dos pasos
        {estado.enabled && <span className="ml-2 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700">Activa</span>}
      </h3>
      <p className="text-sm text-muted-foreground mb-4">
        Además de tu contraseña, al iniciar sesión te pediremos un código de 6 dígitos de una app de autenticación en tu celular.
        {destacado && " Muy recomendado para administradores: protege el panel y el dinero de la plataforma."}
      </p>
      {estado.required && !estado.enabled && (
        <p role="alert" className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
          Para usar el panel de administración debes activarla.
        </p>
      )}

      {paso === "inicio" && (
        estado.enabled ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm">Te quedan <strong>{estado.recoveryCodesLeft}</strong> códigos de respaldo.</p>
            {!estado.required && (
              <button onClick={() => setPaso("desactivar")} className="px-4 py-2 text-sm rounded-lg border border-red-300 text-red-700 hover:bg-red-50">
                Desactivar
              </button>
            )}
          </div>
        ) : (
          <button onClick={() => setPaso("clave")} className="flex items-center gap-2 px-5 py-3 bg-[#1a2e5a] text-white rounded-lg hover:bg-[#243d75]">
            <Smartphone className="w-5 h-5" aria-hidden="true" /> Activar
          </button>
        )
      )}

      {paso === "clave" && (
        <form onSubmit={(e) => { e.preventDefault(); generar(); }} className="space-y-3 max-w-md">
          <label className="block">
            <span className="block text-sm font-medium mb-1">Confirma tu contraseña actual</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className={fieldCls} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={reset} className="px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm rounded-lg bg-[#1a2e5a] text-white disabled:opacity-50">Continuar</button>
          </div>
        </form>
      )}

      {paso === "qr" && qr && (
        <form onSubmit={(e) => { e.preventDefault(); activar(); }} className="space-y-4">
          <ol className="text-sm space-y-1 list-decimal pl-5">
            <li>Instala en tu celular Google Authenticator, Microsoft Authenticator o Authy.</li>
            <li>En la app, toca <strong>Agregar cuenta → Escanear código QR</strong> y escanea este código.</li>
            <li>Escribe aquí el código de 6 dígitos que aparece en la app.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-6">
            <img src={qr.qr} alt="Código QR para la app de autenticación" width={180} height={180} className="rounded-lg border border-border" />
            <div className="text-sm">
              <p className="text-muted-foreground mb-1">¿No puedes escanear? Escribe esta clave en la app:</p>
              <code className="block font-mono bg-muted rounded px-2 py-1 break-all select-all">{qr.secret}</code>
            </div>
          </div>
          <label className="block max-w-xs">
            <span className="block text-sm font-medium mb-1">Código de la app</span>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required placeholder="123456" className={`${fieldCls} text-center tracking-[0.3em] text-lg`} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={reset} className="px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted">Cancelar</button>
            <button type="submit" disabled={busy || code.trim().length < 6} className="px-4 py-2 text-sm rounded-lg bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white disabled:opacity-50">Activar</button>
          </div>
        </form>
      )}

      {paso === "codigos" && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm text-green-700 font-medium">
            <CheckCircle className="w-5 h-5" aria-hidden="true" /> ¡Listo! La verificación en dos pasos quedó activa.
          </p>
          <p className="text-sm">
            Guarda estos <strong>códigos de respaldo</strong> en un lugar seguro. Si pierdes el celular, cada uno te deja entrar una vez.
            No los volveremos a mostrar.
          </p>
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-sm">
            {codigos.map((c) => <li key={c} className="bg-muted rounded px-2 py-1 text-center">{c}</li>)}
          </ul>
          <div className="flex gap-2">
            <button
              onClick={() => { navigator.clipboard?.writeText(codigos.join("\n")); setCopiado(true); }}
              className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted"
            >
              <Copy className="w-4 h-4" aria-hidden="true" /> {copiado ? "Copiados" : "Copiar códigos"}
            </button>
            <button onClick={() => { setCodigos([]); setCopiado(false); reset(); }} className="px-4 py-2 text-sm rounded-lg bg-[#1a2e5a] text-white">Ya los guardé</button>
          </div>
        </div>
      )}

      {paso === "desactivar" && (
        <form onSubmit={(e) => { e.preventDefault(); desactivar(); }} className="space-y-3 max-w-md">
          <label className="block">
            <span className="block text-sm font-medium mb-1">Contraseña actual</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className={fieldCls} />
          </label>
          <label className="block">
            <span className="block text-sm font-medium mb-1">Código de la app o de respaldo</span>
            <input autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={11} className={fieldCls} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={reset} className="px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm rounded-lg bg-red-600 text-white disabled:opacity-50">Desactivar</button>
          </div>
        </form>
      )}
    </div>
  );
}
