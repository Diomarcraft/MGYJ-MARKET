import { ArrowLeft, Heart } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { Producto } from "../context/ProductContext";
import { useFavorites } from "../context/FavoritesContext";
import { TarjetaProducto, TarjetaProductoCargando } from "./catalogo/TarjetaProducto";
import { BarraPagina } from "./BarraPagina";

interface FavoritosProps {
  onNavigate: (view: string) => void;
}

// Productos guardados para después.
export function Favoritos({ onNavigate }: FavoritosProps) {
  const { ids } = useFavorites();
  const [products, setProducts] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.get<{ products: Producto[] }>("/favorites")
      .then((r) => { if (!cancelled) setProducts(r.products); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Al quitar un corazón, el producto sale de la lista sin recargar.
  const visibles = products.filter((p) => ids.has(p.id));

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="flex items-center gap-4 mb-8">
          <button onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors" aria-label="Volver">
            <ArrowLeft className="w-6 h-6" aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-foreground">Favoritos</h1>
            <p className="text-sm text-muted-foreground">Productos que guardaste para después</p>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
            {Array.from({ length: 4 }).map((_, i) => <TarjetaProductoCargando key={i} />)}
          </div>
        ) : visibles.length === 0 ? (
          <div className="text-center py-16 px-4 bg-white rounded-2xl border border-dashed border-border">
            <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-4">
              <Heart className="w-8 h-8" aria-hidden="true" />
            </div>
            <h2 className="text-foreground mb-2">Aún no tienes favoritos</h2>
            <p className="text-sm text-muted-foreground mb-5">Toca el corazón de cualquier producto para guardarlo aquí.</p>
            <button
              onClick={() => onNavigate("dashboard")}
              className="px-5 py-2.5 text-sm rounded-xl bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white shadow hover:shadow-md transition-all"
            >
              Explorar el catálogo
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
            {visibles.map((p, i) => <TarjetaProducto key={p.id} product={p} index={i} onNavigate={onNavigate} />)}
          </div>
        )}
      </main>
    </div>
  );
}
