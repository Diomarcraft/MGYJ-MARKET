import { motion } from "motion/react";
import { ArrowLeft, MessageCircle, MapPin, Star, Package, ShoppingCart, Eye, LogIn, Building2, User, Tag } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { useSellerProducts } from "../context/ProductContext";
import { useCart } from "../context/CartContext";
import { useUser } from "../context/UserContext";

interface PerfilVendedorProps {
  onNavigate: (view: string) => void;
  sellerId: string;
  isVisitor?: boolean;
}

export function PerfilVendedor({ onNavigate, sellerId, isVisitor }: PerfilVendedorProps) {
  // Solo las publicaciones de este vendedor, pedidas al servidor.
  const { products, loading } = useSellerProducts(sellerId);
  const { addItem } = useCart();
  const { currentUser } = useUser();
  const isVendor = currentUser?.rol === "vendedor";

  // Categorías del vendedor: las que eligió en su perfil o, si no eligió,
  // las de sus productos (las calcula el servidor).
  const [categorias, setCategorias] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    api.get<{ categorias: { id: string; name: string }[] }>(`/users/${sellerId}/categories`)
      .then((r) => setCategorias(r.categorias))
      .catch(() => setCategorias([]));
  }, [sellerId]);

  const sellerProducts = useMemo(
    () => products.filter((p) => p.sellerId === sellerId && p.estado !== "eliminado"),
    [products, sellerId]
  );

  const activeProducts = sellerProducts.filter((p) => p.estado === "activo");

  const sellerInfo = sellerProducts[0]?.sellerInfo;
  const location = sellerProducts[0]?.location ?? "Colombia";

  const allReviews = sellerProducts.flatMap((p) => p.reviews);
  const avgRating =
    allReviews.length > 0
      ? allReviews.reduce((s, r) => s + r.rating, 0) / allReviews.length
      : 0;

  const totalViews = sellerProducts.reduce((s, p) => s + p.views, 0);

  if (!sellerInfo && loading) {
    return (
      <div className="size-full bg-background flex items-center justify-center">
        <p className="text-sm text-muted-foreground">Cargando vendedor...</p>
      </div>
    );
  }

  if (!sellerInfo) {
    return (
      <div className="size-full bg-background flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-foreground mb-4">Vendedor no encontrado</h2>
          <button
            onClick={() => onNavigate("dashboard")}
            className="px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl"
          >
            Volver al catálogo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="size-full bg-background overflow-auto">
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Back */}
        <div className="flex items-center gap-3 mb-8">
          <button aria-label="Volver"
            onClick={() => onNavigate("dashboard")}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-foreground">Perfil del Vendedor</h1>
        </div>

        {/* Hero del vendedor */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-2xl shadow-lg border border-border p-6 mb-8"
        >
          <div className="flex flex-col md:flex-row items-start gap-6">
            <div className="w-24 h-24 rounded-2xl flex-shrink-0 shadow-lg overflow-hidden bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] flex items-center justify-center text-white">
              {sellerInfo.avatar ? (
                <img src={sellerInfo.avatar} alt={sellerInfo.name} className="w-full h-full object-cover" />
              ) : (
                <User className="w-10 h-10" />
              )}
            </div>

            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <h2 className="text-foreground">{sellerInfo.name}</h2>
                {sellerInfo.isCompany && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-700 text-xs font-semibold rounded-full border border-blue-200">
                    <Building2 className="w-3 h-3" /> Empresa
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-4">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#1a2e5a]" />
                  <span>{location}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-[#2d7a3a]" />
                  <span>{activeProducts.length} productos activos</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-purple-500" />
                  <span>{totalViews.toLocaleString("es-CO")} vistas totales</span>
                </div>
              </div>

              {categorias.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 mb-4" aria-label="Categorías del vendedor">
                  <Tag className="w-4 h-4 text-[#2d7a3a]" aria-hidden="true" />
                  {categorias.map((c) => (
                    <span key={c.id} className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-[#2d7a3a]/10 text-[#2d7a3a] border border-[#2d7a3a]/20">
                      {c.name}
                    </span>
                  ))}
                </div>
              )}

              {allReviews.length > 0 && (
                <div className="flex items-center gap-2 mb-4">
                  <div className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-4 h-4 ${
                          s <= Math.round(avgRating)
                            ? "fill-yellow-400 text-yellow-400"
                            : "text-gray-300"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-sm font-medium">{avgRating.toFixed(1)}</span>
                  <span className="text-sm text-muted-foreground">
                    ({allReviews.length} reseña{allReviews.length !== 1 ? "s" : ""})
                  </span>
                </div>
              )}

              {(sellerInfo.rating?.count ?? 0) > 0 && (
                <p className="text-sm text-muted-foreground mb-4 flex items-center gap-1.5">
                  <Star className="w-4 h-4 fill-[#2d7a3a] text-[#2d7a3a]" />
                  Calificación de compradores:{" "}
                  <span className="font-medium text-foreground">{sellerInfo.rating!.average.toFixed(1)}</span>
                  ({sellerInfo.rating!.count} {sellerInfo.rating!.count === 1 ? "compra" : "compras"})
                </p>
              )}

              {isVisitor ? (
                <motion.button
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => onNavigate("login")}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow hover:shadow-md transition-all"
                >
                  <LogIn className="w-4 h-4" />
                  Inicia sesión para contactar
                </motion.button>
              ) : sellerId !== currentUser?.id && (
                <motion.button
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => onNavigate(`mensajes-producto-${sellerProducts[0]?.id ?? ""}`)}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow hover:shadow-md transition-all"
                >
                  <MessageCircle className="w-4 h-4" />
                  Enviar mensaje
                </motion.button>
              )}
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-3 flex-shrink-0">
              {[
                { label: "Productos", value: activeProducts.length, color: "text-[#1a2e5a]" },
                { label: "Reseñas", value: allReviews.length, color: "text-yellow-600" },
                { label: categorias.length === 1 ? "Categoría" : "Categorías", value: categorias.length || "—", color: "text-[#2d7a3a]" },
                {
                  label: "Calificación",
                  value: allReviews.length > 0 ? `${avgRating.toFixed(1)} ★` : "Sin reseñas",
                  color: "text-yellow-500",
                },
              ].map((s) => (
                <div key={s.label} className="bg-muted/60 rounded-xl p-3 text-center min-w-[90px]">
                  <p className={`text-lg font-bold ${s.color}`}>{s.value}</p>
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        {/* Catálogo del vendedor */}
        <div className="mb-6">
          <h2 className="text-foreground mb-1">Catálogo de {sellerInfo.name}</h2>
          <p className="text-sm text-muted-foreground">
            {activeProducts.length} producto{activeProducts.length !== 1 ? "s" : ""} disponible
            {activeProducts.length !== 1 ? "s" : ""}
          </p>
        </div>

        {activeProducts.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-border">
            <Package className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Este vendedor no tiene productos activos.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {activeProducts.map((product, index) => {
              const pAvg =
                product.reviews.length > 0
                  ? product.reviews.reduce((s, r) => s + r.rating, 0) / product.reviews.length
                  : 0;

              return (
                <motion.div
                  key={product.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.04 }}
                  whileHover={{ y: -4 }}
                  className="bg-white rounded-2xl shadow-sm border border-border overflow-hidden flex flex-col group hover:shadow-lg transition-all cursor-pointer"
                  onClick={() => onNavigate(`producto-${product.id}`)}
                  role="link"
                  tabIndex={0}
                  aria-label={`Ver ${product.name}`}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onNavigate(`producto-${product.id}`); } }}
                >
                  <div className="relative h-48 bg-muted overflow-hidden">
                    <img
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-2 right-2">
                      <span className="bg-black/60 text-white text-xs px-2 py-1 rounded-full">
                        {product.views} vistas
                      </span>
                    </div>
                  </div>

                  <div className="p-4 flex flex-col flex-1">
                    <h3 className="text-sm font-semibold text-foreground mb-1 line-clamp-2">
                      {product.name}
                    </h3>

                    {pAvg > 0 && (
                      <div className="flex items-center gap-1 mb-1">
                        <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
                        <span className="text-xs text-muted-foreground">
                          {pAvg.toFixed(1)} ({product.reviews.length})
                        </span>
                      </div>
                    )}

                    <p className="text-lg font-bold text-[#1a2e5a] mt-auto mb-3">
                      ${product.price.toLocaleString("es-CO")}
                      <span className="text-xs font-normal text-muted-foreground ml-1">COP</span>
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                      {isVisitor ? (
                        <motion.button
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={(e) => { e.stopPropagation(); onNavigate("login"); }}
                          className="col-span-2 flex items-center justify-center gap-1.5 py-2 bg-[#1a2e5a] text-white rounded-lg hover:bg-[#1a2e5a]/90 transition-colors text-xs font-medium"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          Inicia sesión para comprar
                        </motion.button>
                      ) : (
                        <>
                          {!isVendor && product.sellerId !== currentUser?.id && (
                            <motion.button
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.97 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                addItem({
                                  id: product.id,
                                  name: product.name,
                                  price: product.price,
                                  image: product.image,
                                  seller: product.seller,
                                });
                              }}
                              className="flex items-center justify-center gap-1.5 py-2 bg-[#1a2e5a]/8 text-[#1a2e5a] rounded-lg hover:bg-[#1a2e5a]/15 transition-colors text-xs font-medium"
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              Agregar
                            </motion.button>
                          )}
                          {product.sellerId !== currentUser?.id && (
                            <motion.button
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.97 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onNavigate(`mensajes-producto-${product.id}`);
                              }}
                              className={`flex items-center justify-center gap-1.5 py-2 bg-[#2d7a3a]/8 text-[#2d7a3a] rounded-lg hover:bg-[#2d7a3a]/15 transition-colors text-xs font-medium ${isVendor ? "col-span-2" : ""}`}
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              Contactar
                            </motion.button>
                          )}
                          {product.sellerId === currentUser?.id && (
                            <div className="col-span-2 text-center text-xs text-muted-foreground py-2">
                              Tu producto
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Últimas reseñas */}
        {allReviews.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="mt-10 bg-white rounded-2xl shadow-lg border border-border p-6"
          >
            <h3 className="text-foreground mb-5">
              Reseñas del vendedor ({allReviews.length})
            </h3>
            <div className="space-y-4">
              {allReviews.slice(0, 6).map((review) => (
                <div key={review.id} className="p-4 bg-muted/40 rounded-xl">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] rounded-full flex items-center justify-center text-white text-xs font-bold">
                        {review.userName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{review.userName}</p>
                        <p className="text-xs text-muted-foreground">{review.date}</p>
                      </div>
                    </div>
                    <div className="flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-4 h-4 ${
                            s <= review.rating
                              ? "fill-yellow-400 text-yellow-400"
                              : "text-gray-300"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">{review.comment}</p>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
