import { createContext, useContext, useState, ReactNode, useEffect, useCallback } from "react";
import { api } from "../../lib/api";

export interface Review {
  id: string;
  userId?: string;
  userEmail: string;
  userName: string;
  rating: number;
  comment: string;
  date: string;
}

// Talla, color…: cada combinación con su stock (backend: variants.service.js).
export interface VarianteProducto { id: number; value1: string; value2: string; stock: number; label: string }
export interface VariantesProducto { label1: string; label2: string | null; items: VarianteProducto[] }

// Lo que se envía al guardar (sin ids): ver EditorVariantes.tsx.
export interface VariantesPayload { label1: string; label2: string | null; items: { value1: string; value2: string; stock: number }[] }

export interface PaqueteEnvio { weightKg: number; lengthCm: number; widthCm: number; heightCm: number }

export interface Producto {
  id: number;
  name: string;
  price: number;
  stock: number; // unidades disponibles (0 = agotado)
  category: string;
  image: string;
  seller: string;
  sellerId: string; // id del vendedor (su correo ya no se publica)
  description: string;
  images: string[];
  specifications: { label: string; value: string }[];
  location: string;
  paquete?: PaqueteEnvio | null; // peso y medidas para cotizar el envío
  views: number;
  published: string;
  estado: "activo" | "pausado" | "eliminado";
  sellerInfo: {
    name: string;
    avatar: string;
    isCompany: boolean;
    companyName: string;
    // Calificación que le dieron los compradores al vendedor (pedidos pagados).
    rating?: { average: number; count: number };
  };
  reviews: Review[];
  hasVariants?: boolean;
  variants?: VariantesProducto | null;
}

// ============================================================
// El catálogo ya NO se descarga completo: cada pantalla pide al servidor
// solo lo que muestra (una página del catálogo, un producto, los
// productos de un vendedor…). Búsqueda, filtros, orden y paginación los
// hace el backend (GET /api/products). Este contexto guarda las
// operaciones (publicar, editar, eliminar, reseñar) y un contador
// `version` que, al cambiar, hace que las pantallas abiertas se recarguen.
// ============================================================

interface ProductContextType {
  version: number;
  addProduct: (product: Omit<Producto, "id" | "views" | "reviews" | "variants"> & { categoryId?: number | null; contentDeclaration?: boolean; variants?: VariantesPayload | null }) => Promise<void>;
  updateProduct: (id: number, updates: Partial<Omit<Producto, "variants">> & { variants?: VariantesPayload | null }) => Promise<void>;
  deleteProduct: (id: number) => Promise<void>;
  addReview: (productId: number, review: Omit<Review, "id" | "date">) => Promise<void>;
  incrementViews: (id: number) => void;
  refresh: () => Promise<void>;
}

const ProductContext = createContext<ProductContextType | undefined>(undefined);

export function ProductProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  const refresh = async () => bump();

  const addProduct = async (product: Omit<Producto, "id" | "views" | "reviews" | "variants"> & { categoryId?: number | null; contentDeclaration?: boolean; variants?: VariantesPayload | null }) => {
    await api.post("/products", {
      categoryId: product.categoryId ?? null,
      category: product.category,
      name: product.name,
      description: product.description,
      price: product.price,
      stock: product.stock,
      images: product.images,
      specifications: product.specifications,
      location: product.location,
      paquete: product.paquete ?? null,
      contentDeclaration: product.contentDeclaration === true,
      variants: product.variants ?? null,
    });
    bump();
  };

  const updateProduct = async (id: number, updates: Partial<Omit<Producto, "variants">> & { variants?: VariantesPayload | null }) => {
    const patch: Record<string, unknown> = {};
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.description !== undefined) patch.description = updates.description;
    if (updates.price !== undefined) patch.price = updates.price;
    if (updates.stock !== undefined) patch.stock = updates.stock;
    if (updates.images !== undefined) patch.images = updates.images;
    if (updates.specifications !== undefined) patch.specifications = updates.specifications;
    if (updates.location !== undefined) patch.location = updates.location;
    if (updates.paquete !== undefined) patch.paquete = updates.paquete;
    if (updates.estado !== undefined) patch.estado = updates.estado;
    if (updates.variants !== undefined) patch.variants = updates.variants;

    await api.patch(`/products/${id}`, patch);
    bump();
  };

  const deleteProduct = async (id: number) => {
    await api.delete(`/products/${id}`);
    bump();
  };

  const addReview = async (productId: number, review: Omit<Review, "id" | "date">) => {
    await api.post(`/products/${productId}/reviews`, {
      comment: review.comment,
      rating: review.rating,
    });
    bump();
  };

  const incrementViews = (id: number) => {
    api.post(`/products/${id}/views`).catch(() => {});
  };

  return (
    <ProductContext.Provider value={{ version, addProduct, updateProduct, deleteProduct, addReview, incrementViews, refresh }}>
      {children}
    </ProductContext.Provider>
  );
}

export function useProducts() {
  const ctx = useContext(ProductContext);
  if (!ctx) throw new Error("useProducts must be used within ProductProvider");
  return ctx;
}

// ── Catálogo paginado desde el servidor ───────────────────────

export interface CatalogQuery {
  search: string;
  category: string;   // "todos" | slug
  priceFilter: string; // "all" | "0-50000" | "10000000+" | "custom"
  minPrice: string;
  maxPrice: string;
  sortBy: string;      // relevancia | reciente | precio-asc | precio-desc | mas-visto
  page: number;
  limit?: number;
}

export interface CatalogPage {
  products: Producto[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function priceBounds(q: CatalogQuery): { minPrice?: string; maxPrice?: string } {
  if (q.priceFilter === "custom") {
    return { minPrice: q.minPrice || undefined, maxPrice: q.maxPrice || undefined };
  }
  if (q.priceFilter === "all") return {};
  if (q.priceFilter.endsWith("+")) return { minPrice: q.priceFilter.replace("+", "") };
  const [lo, hi] = q.priceFilter.split("-");
  return { minPrice: lo, maxPrice: hi };
}

export function useCatalog(query: CatalogQuery) {
  const { version } = useProducts();
  const [data, setData] = useState<CatalogPage>({ products: [], page: 1, limit: query.limit ?? 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  // La búsqueda se envía cuando el usuario deja de escribir (300 ms).
  const [debouncedSearch, setDebouncedSearch] = useState(query.search);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(query.search), 300);
    return () => clearTimeout(t);
  }, [query.search]);

  const { minPrice, maxPrice } = priceBounds(query);
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(query.page), limit: String(query.limit ?? 20), sort: query.sortBy });
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (query.category && query.category !== "todos") params.set("category", query.category);
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    setLoading(true);
    api.get<CatalogPage>(`/products?${params.toString()}`)
      .then((res) => { if (!cancelled) setData(res); })
      .catch((err) => console.error("No se pudo cargar el catálogo:", err))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [debouncedSearch, query.category, minPrice, maxPrice, query.sortBy, query.page, query.limit, version]);

  return { ...data, loading, searching: debouncedSearch !== query.search };
}

// ── Un producto ───────────────────────────────────────────────

export function useProduct(id: number | string | null | undefined) {
  const { version } = useProducts();
  const [product, setProduct] = useState<Producto | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const pid = Number(id);
    if (!Number.isInteger(pid) || pid <= 0) { setProduct(null); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    api.get<{ product: Producto }>(`/products/${pid}`)
      .then(({ product }) => { if (!cancelled) setProduct(product); })
      .catch(() => { if (!cancelled) setProduct(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id, version]);
  return { product, loading };
}

// ── Listas de un vendedor ─────────────────────────────────────

function useProductList(path: string | null) {
  const { version } = useProducts();
  const [products, setProducts] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    if (!path) { setProducts([]); setLoading(false); return () => {}; }
    let cancelled = false;
    setLoading(true);
    api.get<{ products: Producto[] }>(path)
      .then(({ products }) => { if (!cancelled) setProducts(products); })
      .catch(() => { if (!cancelled) setProducts([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [path]);
  useEffect(() => load(), [load, version]);
  return { products, loading };
}

// Mis publicaciones (activas y pausadas).
export const useMyProducts = () => useProductList("/products/mine");

// Publicaciones de un vendedor (perfil público).
export const useSellerProducts = (sellerId: string) =>
  useProductList(/^\d+$/.test(sellerId) ? `/products/seller/${sellerId}` : null);
