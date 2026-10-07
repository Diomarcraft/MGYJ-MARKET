import { motion } from "motion/react";
import { Heart, Star, Building2, MapPin } from "lucide-react";
import type { Producto } from "../../context/ProductContext";
import { useFavorites } from "../../context/FavoritesContext";

interface TarjetaProductoProps {
  product: Producto;
  index?: number;
  onNavigate: (view: string) => void;
}

// Tarjeta de producto del catálogo (visitante y con sesión, favoritos).
export function TarjetaProducto({ product, index = 0, onNavigate }: TarjetaProductoProps) {
  const { isFavorite, toggle, canUse } = useFavorites();
  const fav = isFavorite(product.id);
  const reviews = product.reviews.length;
  const avg = reviews ? product.reviews.reduce((s, r) => s + r.rating, 0) / reviews : 0;
  const sellerRating = product.sellerInfo.rating;
  const open = () => onNavigate(`producto-${product.id}`);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.4) }}
      whileHover={{ y: -4 }}
      onClick={open}
      role="link"
      tabIndex={0}
      aria-label={`Ver ${product.name}`}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}
      className="group bg-white rounded-2xl shadow-sm overflow-hidden cursor-pointer border border-border hover:shadow-xl hover:border-[#1a2e5a]/20 transition-all flex flex-col"
    >
      <div className="relative aspect-[4/3] bg-muted overflow-hidden">
        <img
          src={product.image}
          alt={product.name}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
        {product.stock <= 0 && (
          <span className="absolute top-2 left-2 px-2 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
            Agotado
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!canUse) { onNavigate("login"); return; }
            toggle(product.id);
          }}
          aria-pressed={fav}
          aria-label={fav ? `Quitar ${product.name} de favoritos` : `Guardar ${product.name} en favoritos`}
          title={fav ? "Quitar de favoritos" : canUse ? "Guardar en favoritos" : "Inicia sesión para guardar favoritos"}
          className="absolute top-2 right-2 w-9 h-9 rounded-full bg-white/90 backdrop-blur flex items-center justify-center shadow hover:scale-110 transition-transform"
        >
          <Heart className={`w-4.5 h-4.5 ${fav ? "fill-red-500 text-red-500" : "text-[#1a2e5a]"}`} aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 flex flex-col flex-1">
        <h3 className="text-sm font-semibold text-foreground leading-snug line-clamp-2 min-h-[2.5rem]" style={{ fontFamily: "var(--font-body)" }}>
          {product.name}
        </h3>

        <button
          onClick={(e) => { e.stopPropagation(); onNavigate(`vendedor-${product.sellerId}`); }}
          className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-[#1a2e5a] transition-colors text-left w-full min-w-0"
        >
          <span className="truncate">{product.seller}</span>
          {product.sellerInfo.isCompany && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1a2e5a]/10 text-[#1a2e5a] text-[10px] font-semibold flex-shrink-0">
              <Building2 className="w-2.5 h-2.5" aria-hidden="true" /> Empresa
            </span>
          )}
        </button>

        <div className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground min-h-[1.25rem]">
          {avg > 0 && (
            <span className="flex items-center gap-1" title="Calificación del producto">
              <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" aria-hidden="true" />
              <span className="font-medium text-foreground">{avg.toFixed(1)}</span> ({reviews})
            </span>
          )}
          {!avg && sellerRating && sellerRating.count > 0 && (
            <span className="flex items-center gap-1" title="Calificación del vendedor">
              <Star className="w-3.5 h-3.5 fill-[#2d7a3a] text-[#2d7a3a]" aria-hidden="true" />
              Vendedor {sellerRating.average.toFixed(1)}
            </span>
          )}
          {product.location && (
            <span className="flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">{product.location}</span>
            </span>
          )}
        </div>

        <p className="mt-auto pt-3 text-lg font-bold text-[#1a2e5a]" style={{ fontFamily: "var(--font-heading)" }}>
          ${product.price.toLocaleString("es-CO")}
          <span className="text-xs font-medium text-muted-foreground ml-1">COP</span>
        </p>
      </div>
    </motion.div>
  );
}

// Esqueleto mientras carga la página del catálogo.
export function TarjetaProductoCargando() {
  return (
    <div className="bg-white rounded-2xl border border-border overflow-hidden" aria-hidden="true">
      <div className="aspect-[4/3] bg-muted animate-pulse" />
      <div className="p-4 space-y-2.5">
        <div className="h-3.5 bg-muted rounded animate-pulse w-11/12" />
        <div className="h-3.5 bg-muted rounded animate-pulse w-2/3" />
        <div className="h-3 bg-muted rounded animate-pulse w-1/2" />
        <div className="h-5 bg-muted rounded animate-pulse w-1/3 mt-4" />
      </div>
    </div>
  );
}
