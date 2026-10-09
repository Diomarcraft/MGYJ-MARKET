import { createContext, useContext, useState, ReactNode, useEffect } from "react";
import { api, getToken, AUTH_CHANGE_EVENT, ApiError } from "../../lib/api";

export interface CartItem {
  id: number;
  name: string;
  price: number;
  image: string;
  seller: string;
  quantity: number;
  stock?: number; // unidades disponibles (del producto o de la variante elegida)
  // Talla/color elegidos (0 o vacío = el producto no tiene variantes).
  variantId?: number;
  variantLabel?: string;
  available?: boolean;
}

// Una línea del carrito = producto + variante.
const mismaLinea = (a: { id: number; variantId?: number }, id: number, variantId = 0) =>
  a.id === id && (a.variantId || 0) === (variantId || 0);

interface CartContextType {
  items: CartItem[];
  // Devuelve false si ya no hay más unidades disponibles para agregar.
  addItem: (item: Omit<CartItem, "quantity">) => boolean;
  removeItem: (id: number, variantId?: number) => void;
  updateQuantity: (id: number, quantity: number, variantId?: number) => void;
  clearCart: () => void;
  total: number;
  itemCount: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const LOCAL_KEY = "mgyjmarket_cart";

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(!!getToken());

  // ── Persistencia local para invitados ─────────────────────
  const loadLocalCart = () => {
    const saved = localStorage.getItem(LOCAL_KEY);
    setItems(saved ? JSON.parse(saved) : []);
  };

  const saveLocalCart = (newItems: CartItem[]) => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(newItems));
  };

  // ── Carrito remoto (usuario con sesión) ───────────────────
  const loadRemoteCart = async () => {
    try {
      const { items: remote } = await api.get<{ items: CartItem[] }>("/cart");
      setItems(remote);
    } catch {
      setItems([]);
    }
  };

  useEffect(() => {
    if (isLoggedIn) loadRemoteCart();
    else loadLocalCart();

    const onAuthChange = (e: Event) => {
      const token = (e as CustomEvent).detail?.token as string | null;
      setIsLoggedIn(!!token);
      if (token) loadRemoteCart();
      else loadLocalCart();
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // El backend valida stock, precio y disponibilidad. Si rechaza el
  // cambio (p. ej. ya no hay unidades), se avisa y se recarga el carrito
  // real para no mostrar una cantidad que no se puede comprar.
  const syncItem = async (item: CartItem) => {
    try {
      const { items: remote } = await api.put<{ items: CartItem[] }>("/cart/items", { productId: item.id, variantId: item.variantId || 0, quantity: item.quantity });
      setItems(remote);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "No se pudo actualizar el carrito.");
      loadRemoteCart();
    }
  };

  const removeRemoteItem = async (productId: number, variantId = 0) => {
    await api.delete(`/cart/items/${productId}?variant=${variantId}`);
  };

  const clearRemoteCart = async () => {
    await api.delete("/cart");
  };

  // ── Acciones del carrito ───────────────────────────────────
  const addItem = (item: Omit<CartItem, "quantity">) => {
    const v = item.variantId || 0;
    const existing = items.find((i) => mismaLinea(i, item.id, v));
    const stock = item.stock ?? existing?.stock;
    const nextQty = (existing?.quantity ?? 0) + 1;
    if (stock !== undefined && nextQty > stock) return false;

    setItems((prev) => {
      const found = prev.find((i) => mismaLinea(i, item.id, v));
      const newItems = found
        ? prev.map((i) => (mismaLinea(i, item.id, v) ? { ...i, stock: stock ?? i.stock, quantity: i.quantity + 1 } : i))
        : [...prev, { ...item, variantId: v, quantity: 1 }];

      const updated = newItems.find((i) => mismaLinea(i, item.id, v))!;
      if (isLoggedIn) syncItem(updated);
      else saveLocalCart(newItems);
      return newItems;
    });
    return true;
  };

  const removeItem = (id: number, variantId = 0) => {
    setItems((prev) => {
      const newItems = prev.filter((i) => !mismaLinea(i, id, variantId));
      if (isLoggedIn) removeRemoteItem(id, variantId);
      else saveLocalCart(newItems);
      return newItems;
    });
  };

  const updateQuantity = (id: number, quantity: number, variantId = 0) => {
    if (quantity <= 0) { removeItem(id, variantId); return; }
    const current = items.find((i) => mismaLinea(i, id, variantId));
    if (current?.stock !== undefined && quantity > current.stock) return; // no hay más unidades
    setItems((prev) => {
      const newItems = prev.map((i) => (mismaLinea(i, id, variantId) ? { ...i, quantity } : i));
      const updated = newItems.find((i) => mismaLinea(i, id, variantId))!;
      if (isLoggedIn) syncItem(updated);
      else saveLocalCart(newItems);
      return newItems;
    });
  };

  const clearCart = () => {
    setItems([]);
    if (isLoggedIn) clearRemoteCart();
    else localStorage.removeItem(LOCAL_KEY);
  };

  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);

  return (
    <CartContext.Provider value={{ items, addItem, removeItem, updateQuantity, clearCart, total, itemCount }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
