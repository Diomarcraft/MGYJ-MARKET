import { SearchX, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCatalog } from "../../context/ProductContext";
import { Paginacion } from "../Paginacion";
import { CATEGORIAS, RANGOS_PRECIO } from "./categorias";
import { TarjetaProducto, TarjetaProductoCargando } from "./TarjetaProducto";

interface SeccionCatalogoProps {
  search: string;
  onClearSearch: () => void;
  onNavigate: (view: string) => void;
  /** Texto y acción cuando todavía no hay ningún producto publicado. */
  emptyAction?: { label: string; view: string };
}

// Catálogo: categorías, filtros, orden, resultados y paginación. La
// búsqueda, los filtros y el orden los resuelve el servidor.
export function SeccionCatalogo({ search, onClearSearch, onNavigate, emptyAction }: SeccionCatalogoProps) {
  const [category, setCategory] = useState("todos");
  const [priceFilter, setPriceFilter] = useState("all");
  const [sortBy, setSortBy] = useState("reciente");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [page, setPage] = useState(1);
  const topRef = useRef<HTMLDivElement>(null);

  // Al escribir una búsqueda se ordena por relevancia; al borrarla, por recientes.
  useEffect(() => {
    if (search.trim() && sortBy === "reciente") setSortBy("relevancia");
    if (!search.trim() && sortBy === "relevancia") setSortBy("reciente");
  }, [search]);

  useEffect(() => { setPage(1); }, [search, category, priceFilter, minPrice, maxPrice, sortBy]);

  const catalog = useCatalog({ search, category, priceFilter, minPrice, maxPrice, sortBy, page, limit: 20 });
  const products = catalog.products;
  const filtersActive = priceFilter !== "all" || sortBy !== (search.trim() ? "relevancia" : "reciente") || !!search.trim() || category !== "todos";

  const clearAll = () => {
    setPriceFilter("all"); setSortBy("reciente"); setCategory("todos"); setMinPrice(""); setMaxPrice("");
    onClearSearch();
  };

  const goToPage = (p: number) => {
    setPage(p);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const selectCls = "px-3 py-2 text-sm bg-white rounded-xl border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40";

  return (
    <section aria-label="Catálogo de productos">
      <div ref={topRef} className="scroll-mt-24" />

      {/* Categorías */}
      <nav aria-label="Categorías" className="flex items-center gap-2 mb-5 overflow-x-auto pb-1 scrollbar-none">
        {CATEGORIAS.map(({ label, value, icon: Icon }) => (
          <button
            key={value}
            onClick={() => setCategory(value)}
            aria-pressed={category === value}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-full whitespace-nowrap text-sm font-medium transition-all border ${
              category === value
                ? "bg-[#1a2e5a] text-white border-[#1a2e5a] shadow-md"
                : "bg-white text-foreground border-border hover:border-[#1a2e5a]/40 hover:bg-[#1a2e5a]/5"
            }`}
          >
            <Icon className="w-4 h-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      {/* Filtros */}
      <div className="flex flex-wrap gap-3 mb-5 items-end">
        <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground mr-1 self-center">
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" /> Filtros
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground font-medium">Precio</span>
          <select
            value={priceFilter}
            onChange={(e) => { setPriceFilter(e.target.value); setMinPrice(""); setMaxPrice(""); }}
            className={`${selectCls} min-w-[200px]`}
          >
            {RANGOS_PRECIO.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>

        {priceFilter === "custom" && (
          <div className="flex items-center gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground font-medium">Mínimo $</span>
              <input type="number" min={0} value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="0" className={`${selectCls} w-36`} />
            </label>
            <span className="text-muted-foreground mt-5" aria-hidden="true">—</span>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground font-medium">Máximo $</span>
              <input type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Sin límite" className={`${selectCls} w-36`} />
            </label>
          </div>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground font-medium">Ordenar por</span>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={selectCls}>
            {search.trim() && <option value="relevancia">Más relevantes</option>}
            <option value="reciente">Más recientes</option>
            <option value="precio-asc">Precio: menor a mayor</option>
            <option value="precio-desc">Precio: mayor a menor</option>
            <option value="mas-visto">Más vistos</option>
          </select>
        </label>

        {filtersActive && (
          <button onClick={clearAll} className="px-3 py-2 text-sm text-red-600 bg-red-50 rounded-xl hover:bg-red-100 transition-colors">
            Limpiar filtros
          </button>
        )}
      </div>

      {/* Resultados */}
      <div className="flex items-center justify-between mb-4" aria-live="polite">
        <p className="text-sm text-muted-foreground">
          {catalog.loading && products.length === 0
            ? "Buscando productos…"
            : search.trim()
              ? <>{catalog.total} resultado{catalog.total !== 1 ? "s" : ""} para <strong className="text-foreground">“{search.trim()}”</strong></>
              : `${catalog.total} producto${catalog.total !== 1 ? "s" : ""}`}
        </p>
      </div>

      {catalog.loading && products.length === 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
          {Array.from({ length: 8 }).map((_, i) => <TarjetaProductoCargando key={i} />)}
        </div>
      ) : products.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white rounded-2xl border border-dashed border-border">
          <div className="w-16 h-16 rounded-2xl bg-[#1a2e5a]/5 text-[#1a2e5a] flex items-center justify-center mx-auto mb-4">
            <SearchX className="w-8 h-8" aria-hidden="true" />
          </div>
          <h3 className="text-foreground mb-2">
            {search.trim() || filtersActive ? "No encontramos productos" : "Aún no hay productos publicados"}
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mb-5">
            {search.trim()
              ? "No encontramos productos relacionados con tu búsqueda. Prueba con otras palabras o revisa la ortografía."
              : filtersActive
                ? "Ningún producto coincide con esos filtros. Prueba con otra categoría o rango de precio."
                : "Vuelve pronto: los vendedores están publicando sus productos."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {filtersActive && (
              <button onClick={clearAll} className="px-5 py-2.5 text-sm rounded-xl border-2 border-[#1a2e5a] text-[#1a2e5a] hover:bg-[#1a2e5a]/5 transition-colors">
                Ver todo el catálogo
              </button>
            )}
            {!filtersActive && emptyAction && (
              <button onClick={() => onNavigate(emptyAction.view)} className="px-5 py-2.5 text-sm rounded-xl bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white shadow hover:shadow-md transition-all">
                {emptyAction.label}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={`grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 transition-opacity ${catalog.loading ? "opacity-60" : ""}`}>
          {products.map((product, index) => (
            <TarjetaProducto key={product.id} product={product} index={index} onNavigate={onNavigate} />
          ))}
        </div>
      )}

      <Paginacion page={catalog.page} totalPages={catalog.totalPages} onChange={goToPage} />
    </section>
  );
}
