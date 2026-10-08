import { motion } from "motion/react";
import { ArrowLeft, Package, ShoppingBag, MessageSquare, Star, Eye, TrendingUp } from "lucide-react";
import { useState, useEffect } from "react";
import { api } from "../../lib/api";
import { useUser } from "../context/UserContext";
import { BarraPagina } from "./BarraPagina";

interface MisEstadisticasProps {
  onNavigate: (view: string) => void;
}

export function MisEstadisticas({ onNavigate }: MisEstadisticasProps) {
  const { currentUser } = useUser();
  const [stats, setStats] = useState({
    productos_publicados: 0,
    productos_activos: 0,
    total_vistas: 0,
    compras_realizadas: 0,
    mensajes_enviados: 0,
    conversaciones: 0,
    calificacion_promedio: 0,
    total_vendido: 0,
  });
  const [loading, setLoading] = useState(true);
  const [topProductos, setTopProductos] = useState<{ name: string; views: number; price: number }[]>([]);

  useEffect(() => {
    if (!currentUser) return;
    const load = async () => {
      setLoading(true);

      try {
        const { stats: fetchedStats, topProductos: fetchedTop } = await api.get<{
          stats: typeof stats;
          topProductos: { name: string; views: number; price: number }[];
        }>("/stats/mine");
        setStats(fetchedStats);
        setTopProductos(fetchedTop);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [currentUser]);

  const isVendedor = currentUser?.rol === "vendedor" || currentUser?.rol === "admin";

  const cards = [
    ...(isVendedor ? [
      { icon: <Package className="w-6 h-6 text-blue-600" />, label: "Productos publicados", value: stats.productos_publicados, sub: `${stats.productos_activos} activos`, color: "blue" },
      { icon: <Eye className="w-6 h-6 text-purple-600" />, label: "Vistas totales", value: stats.total_vistas, color: "purple" },
      { icon: <TrendingUp className="w-6 h-6 text-green-600" />, label: "Total vendido", value: `$${stats.total_vendido.toLocaleString("es-CO")}`, color: "green" },
      { icon: <Star className="w-6 h-6 text-yellow-500" />, label: "Calificacion promedio", value: stats.calificacion_promedio > 0 ? `${stats.calificacion_promedio} ⭐` : "Sin calificaciones", color: "yellow" },
    ] : []),
    { icon: <ShoppingBag className="w-6 h-6 text-indigo-600" />, label: "Compras realizadas", value: stats.compras_realizadas, color: "indigo" },
    { icon: <MessageSquare className="w-6 h-6 text-orange-600" />, label: "Mensajes enviados", value: stats.mensajes_enviados, sub: `${stats.conversaciones} conversaciones`, color: "orange" },
  ];

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-8">
          <button aria-label="Volver" onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground">Mis Estadísticas</h1>
            <p className="text-sm text-muted-foreground">{currentUser?.nombre}</p>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-16 text-muted-foreground">Cargando estadísticas...</div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
              {cards.map((card, i) => (
                <motion.div
                  key={card.label}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.08 }}
                  className="bg-white rounded-xl p-5 border border-border shadow-sm"
                >
                  <div className="mb-3">{card.icon}</div>
                  <p className="text-xs text-muted-foreground mb-1">{card.label}</p>
                  <p className="text-2xl font-bold text-foreground">{card.value}</p>
                  {card.sub && <p className="text-xs text-muted-foreground mt-1">{card.sub}</p>}
                </motion.div>
              ))}
            </div>

            {isVendedor && topProductos.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="bg-white rounded-xl border border-border shadow-sm p-6"
              >
                <h3 className="font-semibold text-foreground mb-4">Productos mas vistos</h3>
                <div className="space-y-3">
                  {topProductos.map((p, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-[#1a2e5a]/10 text-[#1a2e5a] text-xs font-bold flex items-center justify-center flex-shrink-0">
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{p.name}</p>
                        <div className="w-full h-1.5 bg-muted rounded-full mt-1 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${topProductos[0].views > 0 ? (p.views / topProductos[0].views) * 100 : 0}%` }}
                            transition={{ duration: 0.8, delay: i * 0.1 }}
                            className="h-full bg-[#1a2e5a] rounded-full"
                          />
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-bold text-foreground">{p.views} vistas</p>
                        <p className="text-xs text-muted-foreground">${p.price.toLocaleString("es-CO")}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
