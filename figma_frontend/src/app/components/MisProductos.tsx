import { motion } from "motion/react";
import { ArrowLeft, Edit, Trash2, Eye, Plus, Pause, Play, Star } from "lucide-react";
import { useState } from "react";
import { useProducts, useMyProducts } from "../context/ProductContext";
import { useUser } from "../context/UserContext";
import { BarraPagina } from "./BarraPagina";

interface MisProductosProps {
  onNavigate: (view: string) => void;
}

export function MisProductos({ onNavigate }: MisProductosProps) {
  const { deleteProduct, updateProduct } = useProducts();
  // Solo mis publicaciones (activas y pausadas), pedidas al servidor.
  const { products, loading } = useMyProducts();
  const { currentUser } = useUser();
  const [busyId, setBusyId] = useState<number | null>(null);

  const misProductos = products.filter(
    (p) =>
      p.sellerId === currentUser?.id && p.estado !== "eliminado"
  );

  const activos = misProductos.filter((p) => p.estado === "activo").length;
  const pausados = misProductos.filter((p) => p.estado === "pausado").length;
  const totalVistas = misProductos.reduce((s, p) => s + p.views, 0);

  const handleDelete = async (id: number) => {
    if (!confirm("¿Estás seguro de que deseas eliminar este producto?")) return;
    setBusyId(id);
    try {
      await deleteProduct(id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "No se pudo eliminar el producto. Intenta de nuevo.");
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePausa = async (id: number, estado: "activo" | "pausado" | "eliminado") => {
    setBusyId(id);
    try {
      await updateProduct(id, { estado: estado === "activo" ? "pausado" : "activo" });
    } catch (err) {
      alert(err instanceof Error ? err.message : "No se pudo actualizar el producto. Intenta de nuevo.");
    } finally {
      setBusyId(null);
    }
  };

  const avgRating = (reviews: { rating: number }[]) => {
    if (reviews.length === 0) return null;
    return reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  };

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <button aria-label="Volver"
              onClick={() => onNavigate("dashboard")}
              className="p-2 hover:bg-muted rounded-lg transition-colors"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h1 className="text-foreground">Mis Productos</h1>
              <p className="text-sm text-muted-foreground">
                Administra tus publicaciones
              </p>
            </div>
          </div>

          <motion.button
            onClick={() => onNavigate("publicar-producto")}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow hover:shadow-md transition-all"
          >
            <Plus className="w-5 h-5" />
            Publicar Producto
          </motion.button>
        </div>

        {/* Estadísticas */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { label: "Total publicaciones", value: misProductos.length, color: "text-foreground" },
            { label: "Activos", value: activos, color: "text-green-600" },
            { label: "Pausados", value: pausados, color: "text-yellow-600" },
            { label: "Total vistas", value: totalVistas.toLocaleString("es-CO"), color: "text-[#1a2e5a]" },
          ].map((stat) => (
            <div key={stat.label} className="bg-white rounded-xl p-4 border border-border shadow-sm">
              <p className="text-xs text-muted-foreground mb-1">{stat.label}</p>
              <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Lista / vacío */}
        {misProductos.length === 0 && loading ? (
          <p className="text-center py-20 text-sm text-muted-foreground">Cargando tus productos...</p>
        ) : misProductos.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-20 bg-white rounded-2xl border border-border shadow-sm"
          >
            <div className="w-20 h-20 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
              <Plus className="w-10 h-10 text-muted-foreground" />
            </div>
            <h3 className="text-foreground mb-2">No tienes productos publicados</h3>
            <p className="text-muted-foreground text-sm mb-6">
              Comienza a vender publicando tu primer producto
            </p>
            <motion.button
              onClick={() => onNavigate("publicar-producto")}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className="px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow"
            >
              Publicar Producto
            </motion.button>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {misProductos.map((producto, index) => {
              const rating = avgRating(producto.reviews);
              return (
                <motion.div
                  key={producto.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className={`bg-white rounded-2xl shadow-md border overflow-hidden flex flex-col hover:shadow-xl transition-all group ${
                    producto.estado === "pausado"
                      ? "border-yellow-300 opacity-80"
                      : "border-border"
                  }`}
                >
                  {/* Imagen */}
                  <div className="relative aspect-square bg-muted overflow-hidden">
                    <img
                      src={producto.image}
                      alt={producto.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-2 left-2">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium ${
                          producto.estado === "activo"
                            ? "bg-green-100 text-green-700"
                            : "bg-yellow-100 text-yellow-700"
                        }`}
                      >
                        {producto.estado === "activo" ? "Activo" : "Pausado"}
                      </span>
                    </div>
                    <div className="absolute top-2 right-2">
                      <span className="bg-black/60 text-white text-xs px-2 py-1 rounded-full">
                        {producto.views} vistas
                      </span>
                    </div>
                  </div>

                  {/* Info */}
                  <div className="p-4 flex flex-col flex-1">
                    <h3 className="text-sm font-semibold text-foreground mb-1 line-clamp-2">
                      {producto.name}
                    </h3>
                    <p className="text-lg font-bold text-[#1a2e5a] mb-1">
                      ${producto.price.toLocaleString("es-CO")}
                      <span className="text-xs font-normal text-muted-foreground ml-1">COP</span>
                    </p>

                    {rating !== null && (
                      <div className="flex items-center gap-1 mb-2">
                        <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
                        <span className="text-xs text-muted-foreground">
                          {rating.toFixed(1)} ({producto.reviews.length})
                        </span>
                      </div>
                    )}

                    <p className={`text-xs font-medium mb-1 ${producto.stock > 0 ? "text-foreground" : "text-red-600"}`}>
                      {producto.stock > 0
                        ? `${producto.stock} ${producto.stock === 1 ? "unidad disponible" : "unidades disponibles"}`
                        : "Agotado · edítalo para agregar unidades"}
                    </p>
                    <p className="text-xs text-muted-foreground mb-3">{producto.published}</p>

                    {/* Acciones */}
                    <div className="grid grid-cols-2 gap-2 mt-auto">
                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => onNavigate(`producto-${producto.id}`)}
                        className="flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors text-xs"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Ver
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => onNavigate(`editar-producto-${producto.id}`)}
                        className="flex items-center justify-center gap-1.5 px-3 py-2 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 transition-colors text-xs"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        Editar
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => handleTogglePausa(producto.id, producto.estado)}
                        disabled={busyId === producto.id}
                        className="flex items-center justify-center gap-1.5 px-3 py-2 bg-yellow-50 text-yellow-700 rounded-lg hover:bg-yellow-100 transition-colors text-xs disabled:opacity-50"
                      >
                        {producto.estado === "activo" ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            Pausar
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            Activar
                          </>
                        )}
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => handleDelete(producto.id)}
                        disabled={busyId === producto.id}
                        className="flex items-center justify-center gap-1.5 px-3 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors text-xs disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Eliminar
                      </motion.button>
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
