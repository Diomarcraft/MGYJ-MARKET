import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { useUser } from "./UserContext";

// Favoritos ("guardar para después"). Se guardan en el servidor, así se
// conservan entre dispositivos. Sin sesión, el corazón pide iniciarla.
interface FavoritesContextType {
  ids: Set<number>;
  isFavorite: (productId: number) => boolean;
  toggle: (productId: number) => Promise<boolean>; // devuelve el nuevo estado
  canUse: boolean;
}

const FavoritesContext = createContext<FavoritesContextType | undefined>(undefined);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useUser();
  const [ids, setIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!currentUser) { setIds(new Set()); return; }
    let cancelled = false;
    api.get<{ ids: number[] }>("/favorites/ids")
      .then((r) => { if (!cancelled) setIds(new Set(r.ids)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [currentUser?.id]);

  const toggle = useCallback(async (productId: number) => {
    const was = ids.has(productId);
    // Cambio inmediato en pantalla; si el servidor falla, se revierte.
    setIds((prev) => { const n = new Set(prev); was ? n.delete(productId) : n.add(productId); return n; });
    try {
      if (was) await api.delete(`/favorites/${productId}`);
      else await api.put(`/favorites/${productId}`);
      return !was;
    } catch {
      setIds((prev) => { const n = new Set(prev); was ? n.add(productId) : n.delete(productId); return n; });
      return was;
    }
  }, [ids]);

  return (
    <FavoritesContext.Provider value={{ ids, isFavorite: (id) => ids.has(id), toggle, canUse: !!currentUser }}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used within FavoritesProvider");
  return ctx;
}
