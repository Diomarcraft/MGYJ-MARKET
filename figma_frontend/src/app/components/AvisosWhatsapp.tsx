import { MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";

interface Estado { disponible: boolean; activo: boolean; celularValido: boolean }

// Activar/desactivar avisos importantes por WhatsApp (ventas, preguntas,
// envíos…). Solo aparece si la tienda configuró WhatsApp.
export function AvisosWhatsapp() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get<Estado>("/auth/whatsapp").then(setEstado).catch(() => {}); }, []);
  if (!estado?.disponible) return null;

  const cambiar = async (activo: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.put("/auth/whatsapp", { activo });
      setEstado({ ...estado, activo });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
    }
    setBusy(false);
  };

  return (
    <div className="bg-white rounded-2xl shadow-lg p-8 border border-border mb-6">
      <h3 className="text-foreground mb-2 flex items-center gap-2">
        <MessageCircle className="w-5 h-5 text-[#25D366]" aria-hidden="true" /> Avisos por WhatsApp
      </h3>
      <p className="text-sm text-muted-foreground mb-4">
        Te escribimos a tu celular solo cuando algo importante pasa: una venta, una pregunta en tu producto, el envío de tu
        pedido, una cancelación o tu verificación. Nunca publicidad. Puedes desactivarlo cuando quieras.
      </p>
      <label className="flex items-center gap-3 cursor-pointer w-fit">
        <input
          type="checkbox"
          checked={estado.activo}
          disabled={busy}
          onChange={(e) => cambiar(e.target.checked)}
          className="w-5 h-5 accent-[#25D366]"
        />
        <span className="text-sm font-medium">{estado.activo ? "Activados" : "Recibir avisos por WhatsApp"}</span>
      </label>
      {!estado.celularValido && (
        <p className="text-xs text-muted-foreground mt-2">Necesitas un celular colombiano en tu información personal (arriba).</p>
      )}
      {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
    </div>
  );
}
