import { motion } from "motion/react";
import { ArrowLeft, Mail, CheckCircle } from "lucide-react";
import { useState } from "react";
import { useUser } from "../context/UserContext";
import mgyjLogo from "@/imports/logo-mgyj.png";

interface RecuperarPasswordProps {
  onNavigate: (view: string) => void;
}

export function RecuperarPassword({ onNavigate }: RecuperarPasswordProps) {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const { sendPasswordReset } = useUser();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const success = await sendPasswordReset(email);
    if (success) {
      setEmailSent(true);
    } else {
      alert("No se pudo procesar la solicitud. Revisa tu conexión o intenta de nuevo en unos minutos.");
    }
    setIsLoading(false);
  };

  if (emailSent) {
    return (
      <div className="size-full overflow-auto bg-gradient-to-br from-[#1a2e5a]/5 via-white to-[#2d7a3a]/10">
        <div className="min-h-full flex items-center justify-center py-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md mx-4"
        >
          <div className="bg-white rounded-2xl shadow-2xl p-8 border border-border text-center">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
              className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6"
            >
              <CheckCircle className="w-12 h-12 text-green-600" />
            </motion.div>

            <h2 className="text-foreground mb-4">Revisa tu correo</h2>

            <p className="text-muted-foreground mb-6">
              Si existe una cuenta con este correo, enviamos allí el enlace para crear una contraseña nueva:
            </p>

            <div className="p-4 bg-[#1a2e5a]/5 rounded-lg mb-6">
              <p className="text-[#1a2e5a]">{email}</p>
            </div>

            <div className="space-y-3 text-sm text-muted-foreground mb-8">
              <p>📧 Revisa tu bandeja de entrada</p>
              <p>📁 No olvides revisar tu carpeta de spam</p>
              <p>⏰ El enlace vence en 1 hora y sirve una sola vez</p>
            </div>

            <motion.button
              onClick={() => onNavigate("login")}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="w-full px-6 py-3 bg-[#1a2e5a] text-white rounded-lg hover:bg-[#243d75] transition-colors"
            >
              Volver al inicio de sesión
            </motion.button>
          </div>
        </motion.div>
        </div>
      </div>
    );
  }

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
          {/* Header */}
          <div className="flex items-center gap-4 mb-8">
            <button aria-label="Volver"
              onClick={() => onNavigate("login")}
              className="p-2 hover:bg-muted rounded-lg transition-colors"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h2 className="text-foreground">Recuperar Contraseña</h2>
              <p className="text-sm text-muted-foreground">
                Te enviaremos un correo para restablecer tu contraseña
              </p>
            </div>
          </div>

          {/* Logo */}
          <div className="flex justify-center mb-8">
            <img src={mgyjLogo} alt="MGYJ MARKET" className="w-36 h-auto" />
          </div>

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="email" className="block text-foreground mb-2">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="tu@email.com"
                  className="w-full pl-11 pr-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
                />
              </div>
            </div>

            <motion.button
              type="submit"
              disabled={isLoading}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="w-full bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white py-3 rounded-lg shadow-lg hover:shadow-xl transition-all disabled:opacity-50"
            >
              {isLoading ? (
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                  className="w-6 h-6 border-3 border-white border-t-transparent rounded-full mx-auto"
                />
              ) : (
                "Enviar Correo de Recuperación"
              )}
            </motion.button>
          </form>

          <div className="mt-6 p-4 bg-[#1a2e5a]/5 border border-[#1a2e5a]/15 rounded-lg">
            <p className="text-xs text-[#1a2e5a]">
              💡 <strong>Importante:</strong> Solo puedes recuperar tu contraseña si tu cuenta existe. Si eliminaste tu cuenta, deberás crear una nueva.
            </p>
          </div>
        </div>
      </motion.div>
      </div>
    </div>
  );
}
