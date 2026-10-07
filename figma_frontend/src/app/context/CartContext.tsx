import { createContext, useContext, useState, ReactNode, useEffect } from "react";
import { api, getToken, AUTH_CHANGE_EVENT, ApiError } from "../../lib/api";

export interface CartItem {
  id: number;
  name: string;
  price: number;
  image: string;
  seller: string;
  quantity: number;
  stock?: number; // unidades disponibles del producto (las envía el backend)
}

interface CartContextType {
  items: CartItem[];
  // Devuelve false si ya no hay más unidades disponibles para agregar.
  addItem: (item: Omit<CartItem, "quantity">) => boolean;
  removeItem: (id: number) => void;
  updateQuantity: (id: number, quantity: number) => void;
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
      const { items: remote } = await api.put<{ items: CartItem[] }>("/cart/items", { productId: item.id, quantity: item.quantity });
      setItems(remote);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "No se pudo actualizar el carrito.");
      loadRemoteCart();
    }
  };

  const removeRemoteItem = async (productId: number) => {
    await api.delete(`/cart/items/${productId}`);
  };

  const clearRemoteCart = async () => {
    await api.delete("/cart");
  };

  // ── Acciones del carrito ───────────────────────────────────
  const addItem = (item: Omit<CartItem, "quantity">) => {
    const existing = items.find((i) => i.id === item.id);
    const stock = item.stock ?? existing?.stock;
    const nextQty = (existing?.quantity ?? 0) + 1;
    if (stock !== undefined && nextQty > stock) return false;

    setItems((prev) => {
      const found = prev.find((i) => i.id === item.id);
      const newItems = found
        ? prev.map((i) => (i.id === item.id ? { ...i, stock: stock ?? i.stock, quantity: i.quantity + 1 } : i))
        : [...prev, { ...item, quantity: 1 }];

      const updated = newItems.find((i) => i.id === item.id)!;
      if (isLoggedIn) syncItem(updated);
      else saveLocalCart(newItems);
      return newItems;
    });
    return true;
  };

  const removeItem = (id: number) => {
    setItems((prev) => {
      const newItems = prev.filter((i) => i.id !== id);
      if (isLoggedIn) removeRemoteItem(id);
      else saveLocalCart(newItems);
      return newItems;
    });
  };

  const updateQuantity = (id: number, quantity: number) => {
    if (quantity <= 0) { removeItem(id); return; }
    const current = items.find((i) => i.id === id);
    if (current?.stock !== undefined && quantity > current.stock) return; // no hay más unidades
    setItems((prev) => {
      const newItems = prev.map((i) => (i.id === id ? { ...i, quantity } : i));
      const updated = newItems.find((i) => i.id === id)!;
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
