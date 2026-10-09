import { motion } from "motion/react";
import { Lock, Eye, EyeOff, CheckCircle, AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import mgyjLogo from "@/imports/logo-mgyj.png";
import { RequisitosContrasena, cumpleRequisitos } from "./RequisitosContrasena";

interface RestablecerPasswordProps {
  token: string;
  onDone: () => void;        // contraseña cambiada → ir a iniciar sesión
  onRequestNew: () => void;  // pedir un enlace nuevo → "¿Olvidaste tu contraseña?"
}


type Estado = "validando" | "formulario" | "invalido" | "listo";

// Se abre desde el botón "Restablecer contraseña" del correo
// (/reset-password?token=…). Antes de mostrar el formulario se le
// pregunta al servidor si el enlace sigue sirviendo.
export function RestablecerPassword({ token, onDone, onRequestNew }: RestablecerPasswordProps) {
  const [estado, setEstado] = useState<Estado>("validando");
  const [linkError, setLinkError] = useState("El enlace de recuperación no es válido.");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.post("/auth/reset-password/validate", { token })
      .then(() => { if (!cancelled) setEstado("formulario"); })
      .catch((err) => {
        if (cancelled) return;
        setLinkError(err instanceof ApiError ? err.message : "No hay conexión con el servidor. Intenta de nuevo.");
        setEstado("invalido");
      });
    return () => { cancelled = true; };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!cumpleRequisitos(password)) {
      setError("La contraseña no cumple los requisitos.");
      return;
    }
    if (password !== confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setIsLoading(true);
    try {
      await api.post("/auth/reset-password", { token, newPassword: password, confirmPassword: confirm });
      setEstado("listo");
    } catch (err) {
      if (err instanceof ApiError && err.code?.startsWith("TOKEN_")) {
        // El enlace dejó de servir mientras el usuario escribía.
        setLinkError(err.message);
        setEstado("invalido");
      } else {
        setError(err instanceof ApiError ? err.message : "No hay conexión con el servidor.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="size-full overflow-auto bg-gradient-to-br from-[#1a2e5a]/5 via-white to-[#2d7a3a]/10">
      <div className="min-h-full flex items-center justify-center py-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md mx-4"
      >
        <div className="bg-white rounded-2xl shadow-2xl p-8 border border-border">
          <div className="flex justify-center mb-6">
            <img src={mgyjLogo} alt="MGYJ MARKET" className="w-36 h-auto" />
          </div>

          {estado === "validando" && (
            <p className="text-center text-sm text-muted-foreground py-6">Verificando el enlace...</p>
          )}

          {estado === "invalido" && (
            <div className="text-center">
              <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertTriangle className="w-11 h-11 text-red-600" />
              </div>
              <h2 className="text-foreground mb-4">Enlace no disponible</h2>
              <p className="text-muted-foreground mb-6">{linkError}</p>
              <button
                onClick={onRequestNew}
                className="w-full px-6 py-3 bg-[#1a2e5a] text-white rounded-lg hover:bg-[#243d75] transition-colors mb-3"
              >
                Solicitar un nuevo enlace
              </button>
              <button onClick={onDone} className="w-full text-sm text-muted-foreground hover:text-foreground">
                Volver al inicio de sesión
              </button>
            </div>
          )}

          {estado === "listo" && (
            <div className="text-center">
              <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <CheckCircle className="w-12 h-12 text-green-600" />
              </div>
              <h2 className="text-foreground mb-4">Contraseña actualizada</h2>
              <p className="text-muted-foreground mb-6">
                Por seguridad se cerraron todas las sesiones abiertas. Inicia sesión con tu contraseña nueva.
              </p>
              <button
                onClick={onDone}
                className="w-full px-6 py-3 bg-[#1a2e5a] text-white rounded-lg hover:bg-[#243d75] transition-colors"
              >
                Ir a iniciar sesión
              </button>
            </div>
          )}

          {estado === "formulario" && (
            <>
              <h2 className="text-foreground mb-2">Crea una contraseña nueva</h2>
              <p className="text-sm text-muted-foreground mb-6">Elige una contraseña que no hayas usado antes.</p>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label htmlFor="new-password" className="block text-foreground mb-2">Nueva contraseña</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                    <input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className="w-full pl-11 pr-11 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  <RequisitosContrasena password={password} />
                </div>

                <div>
                  <label htmlFor="confirm-password" className="block text-foreground mb-2">Confirmar nueva contraseña</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                    <input
                      id="confirm-password"
                      type={showPassword ? "text" : "password"}
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      required
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className="w-full pl-11 pr-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>
                )}

                <motion.button
                  type="submit"
                  disabled={isLoading}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="w-full bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white py-3 rounded-lg shadow-lg hover:shadow-xl transition-all disabled:opacity-50"
                >
                  {isLoading ? "Guardando..." : "Cambiar contraseña"}
                </motion.button>

                <button
                  type="button"
                  onClick={onDone}
                  className="w-full text-sm text-muted-foreground hover:text-foreground"
                >
                  Cancelar
                </button>
              </form>
            </>
          )}
        </div>
      </motion.div>
      </div>
    </div>
  );
}
