import { motion } from "motion/react";
import { ArrowLeft, MessageCircle, Package, Star, AlertCircle, Trash2, Bell, CheckCheck, RefreshCw } from "lucide-react";
import { useState, useEffect } from "react";
import { api, ApiError } from "../../lib/api";
import { alRecibir } from "../../lib/tiempoReal";
import { useUser } from "../context/UserContext";
import { BarraPagina } from "./BarraPagina";

interface NotificacionesProps {
  onNavigate: (view: string) => void;
}

interface Notificacion {
  id: number;
  title: string;
  content: string;
  is_read: boolean;
  created_at: string;
}

function getIcon(title: string) {
  if (title.toLowerCase().includes("mensaje")) return MessageCircle;
  if (title.toLowerCase().includes("compra") || title.toLowerCase().includes("producto")) return Package;
  if (title.toLowerCase().includes("calific") || title.toLowerCase().includes("estrella")) return Star;
  return AlertCircle;
}

function getColor(title: string) {
  if (title.toLowerCase().includes("mensaje")) return "blue";
  if (title.toLowerCase().includes("compra") || title.toLowerCase().includes("producto")) return "green";
  if (title.toLowerCase().includes("calific")) return "yellow";
  return "purple";
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Ahora";
  if (mins < 60) return `Hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `Hace ${days} dia${days > 1 ? "s" : ""}`;
}

export function Notificaciones({ onNavigate }: NotificacionesProps) {
  const { currentUser } = useUser();
  const [notifs, setNotifs] = useState<Notificacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = async () => {
    if (!currentUser) return;
    setLoading(true);
    setLoadError(null);
    try {
      const { notifications } = await api.get<{ notifications: Notificacion[] }>("/notifications");
      setNotifs(notifications ?? []);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Error desconocido";
      setLoadError(`Error al cargar: ${message}`);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();

    // Al abrir la pantalla, se marcan todas como leídas — así el
    // punto rojo del campanero no se queda encendido después de
    // haberlas visto (y no vuelven a sonar/notificar).
    if (currentUser) {
      api.patch("/notifications/read-all").catch(() => {});
    }

    // Sin websockets en este backend: sondeo corto en lugar del canal
    // realtime de Supabase.
    if (!currentUser) return;
    const poll = setInterval(load, 15000);
    const off = alRecibir((e) => { if (e.tipo === "notification") load(); });

    return () => { clearInterval(poll); off(); };
  }, [currentUser?.id]);

  const handleDelete = async (id: number) => {
    await api.delete(`/notifications/${id}`);
    setNotifs((prev) => prev.filter((n) => n.id !== id));
  };

  const handleMarkRead = async (id: number) => {
    await api.patch(`/notifications/${id}/read`);
    setNotifs((prev) => prev.map((n) => n.id === id ? { ...n, is_read: true } : n));
  };

  const handleMarkAllRead = async () => {
    if (!currentUser) return;
    await api.patch("/notifications/read-all");
    setNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const colorMap: Record<string, { unread: string; read: string }> = {
    blue:   { unread: "bg-blue-100 text-blue-600",   read: "bg-blue-50 text-blue-400" },
    green:  { unread: "bg-green-100 text-green-600", read: "bg-green-50 text-green-400" },
    yellow: { unread: "bg-yellow-100 text-yellow-600", read: "bg-yellow-50 text-yellow-400" },
    purple: { unread: "bg-purple-100 text-purple-600", read: "bg-purple-50 text-purple-400" },
  };

  const unreadCount = notifs.filter((n) => !n.is_read).length;

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <button aria-label="Volver" onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors">
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h1 className="text-foreground font-bold text-xl">Notificaciones</h1>
              {unreadCount > 0 && (
                <p className="text-sm text-blue-600">{unreadCount} sin leer</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              className="p-2 hover:bg-muted rounded-lg transition-colors text-muted-foreground"
              title="Actualizar"
              aria-label="Actualizar"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            {unreadCount > 0 && (
              <motion.button
                onClick={handleMarkAllRead}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="flex items-center gap-2 px-4 py-2 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
              >
                <CheckCheck className="w-4 h-4" />
                Marcar todas como leidas
              </motion.button>
            )}
          </div>
        </div>

        {loadError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
            {loadError}
          </div>
        )}

        {loading ? (
          <div className="text-center py-16 text-muted-foreground">Cargando notificaciones...</div>
        ) : notifs.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-16"
          >
            <div className="w-24 h-24 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
              <Bell className="w-12 h-12 text-muted-foreground" />
            </div>
            <h3 className="text-foreground mb-2">No tienes notificaciones</h3>
            <p className="text-muted-foreground text-sm">Cuando recibas mensajes o compras apareceran aqui</p>
          </motion.div>
        ) : (
          <div className="space-y-3">
            {notifs.map((notif, index) => {
              const Icon = getIcon(notif.title);
              const color = getColor(notif.title);
              const colors = colorMap[color];
              return (
                <motion.div
                  key={notif.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.04 }}
                  onClick={() => !notif.is_read && handleMarkRead(notif.id)}
                  className={`bg-white rounded-xl shadow-sm border ${notif.is_read ? "border-border" : "border-blue-200 shadow-md"} p-4 hover:shadow-lg transition-all cursor-pointer`}
                >
                  <div className="flex items-start gap-4">
                    <div className={`p-3 rounded-lg flex-shrink-0 ${notif.is_read ? colors.read : colors.unread}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <h3 className={`text-sm font-semibold text-foreground mb-1 ${notif.is_read ? "opacity-70" : ""}`}>
                            {notif.title}
                            {!notif.is_read && <span className="ml-2 inline-block w-2 h-2 bg-blue-600 rounded-full" />}
                          </h3>
                          <p className={`text-sm text-muted-foreground mb-1 ${notif.is_read ? "opacity-70" : ""}`}>
                            {notif.content}
                          </p>
                          <span className="text-xs text-muted-foreground">{timeAgo(notif.created_at)}</span>
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDelete(notif.id); }}
                          className="p-2 hover:bg-red-50 text-muted-foreground hover:text-red-600 rounded-lg transition-colors flex-shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
