import { motion } from "motion/react";
import {
  Search, Plus, ShoppingBag, MessageCircle, Bell, User, LogOut, ShoppingCart, LayoutDashboard,
  BarChart2, Wallet, Heart, ChevronDown, Package, Truck, ShieldAlert,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useUser, CLAVE_DEBIL_KEY } from "../context/UserContext";
import { useCart } from "../context/CartContext";
import { PiePagina } from "./PiePagina";
import { BarraGarantias } from "./catalogo/BarraGarantias";
import { SeccionCatalogo } from "./catalogo/SeccionCatalogo";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { api } from "../../lib/api";
import { alRecibir } from "../../lib/tiempoReal";
import mgyjLogo from "@/imports/logo-mgyj.png";

interface DashboardProps {
  onNavigate: (view: string) => void;
  onLogout: () => void;
  userRole: "comprador" | "vendedor" | "admin";
}

// Catálogo con sesión iniciada. Barra superior: acciones principales a la
// vista (carrito, mensajes, notificaciones) y el resto en el menú de la
// foto de perfil.
export function Dashboard({ onNavigate, onLogout, userRole }: DashboardProps) {
  const { currentUser } = useUser();
  const { itemCount } = useCart();
  const [searchQuery, setSearchQuery] = useState("");
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [claveDebil, setClaveDebil] = useState(() => { try { return !!sessionStorage.getItem(CLAVE_DEBIL_KEY); } catch { return false; } });
  const ocultarAviso = () => { try { sessionStorage.removeItem(CLAVE_DEBIL_KEY); } catch { /* nada */ } setClaveDebil(false); };
  const isSeller = userRole === "vendedor" || userRole === "admin";
  const canBuy = userRole !== "vendedor";

  // Puntos rojos reales: solo si de verdad hay mensajes o notificaciones sin leer.
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    const load = async () => {
      try {
        const [{ count: msgs }, { count: notifs }] = await Promise.all([
          api.get<{ count: number }>("/conversations/unread-count"),
          api.get<{ count: number }>("/notifications/unread-count"),
        ]);
        if (!cancelled) {
          setUnreadMessages(msgs);
          setUnreadNotifs(notifs);
        }
      } catch {
        // Silencioso: un fallo puntual no debe romper el encabezado.
      }
    };
    load();
    const interval = setInterval(load, 10000);
    const off = alRecibir(() => load());
    return () => { cancelled = true; clearInterval(interval); off(); };
  }, [currentUser?.id]);

  const firstName = (currentUser?.firstName || currentUser?.nombre || "").split(" ")[0];
  const iconBtn = "relative w-10 h-10 flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors text-slate-700";
  const dot = "absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center text-white text-[10px] font-bold rounded-full px-1 leading-none border-2 border-white";

  const searchInput = (cls: string, id: string) => (
    <div className={`relative ${cls}`}>
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
      <input
        id={id}
        type="search"
        aria-label="Buscar productos"
        placeholder="Buscar productos, marcas o categorías…"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        className="w-full pl-9 pr-4 py-2.5 text-sm bg-input-background rounded-xl border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
      />
    </div>
  );

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <motion.header
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="bg-white/95 backdrop-blur border-b border-border sticky top-0 z-50 shadow-sm"
      >
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-4 flex-1 min-w-0">
              <img src={mgyjLogo} alt="MGYJ MARKET" className="h-10 w-auto flex-shrink-0" />
              {searchInput("hidden md:block w-full max-w-md", "buscar-escritorio")}
            </div>

            <nav aria-label="Acciones de la cuenta" className="flex items-center gap-1.5">
              {isSeller && (
                <>
                  <motion.button
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onNavigate("mis-productos")}
                    className="hidden sm:flex items-center gap-1.5 px-3 py-2 border border-border text-[#1a2e5a] text-sm font-medium rounded-xl hover:bg-[#1a2e5a]/5 transition-colors"
                  >
                    <Package className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden lg:inline">Mis productos</span>
                  </motion.button>
                  <motion.button
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onNavigate("publicar-producto")}
                    className="hidden sm:flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white text-sm font-medium rounded-xl shadow hover:shadow-md transition-all"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden lg:inline">Publicar</span>
                  </motion.button>
                  <div className="w-px h-6 bg-border mx-1 hidden sm:block" aria-hidden="true" />
                </>
              )}

              {canBuy && (
                <button onClick={() => onNavigate("carrito")} className={iconBtn} title="Carrito de compras"
                  aria-label={`Carrito de compras${itemCount ? `, ${itemCount} producto${itemCount !== 1 ? "s" : ""}` : ""}`}>
                  <ShoppingCart className="w-5 h-5" aria-hidden="true" />
                  {itemCount > 0 && <span className={`${dot} bg-[#2d7a3a]`}>{itemCount > 99 ? "99+" : itemCount}</span>}
                </button>
              )}
              <button onClick={() => onNavigate("mensajes")} className={iconBtn} title="Mensajes"
                aria-label={`Mensajes${unreadMessages ? `, ${unreadMessages} sin leer` : ""}`}>
                <MessageCircle className="w-5 h-5" aria-hidden="true" />
                {unreadMessages > 0 && <span className={`${dot} bg-red-500`}>{unreadMessages > 99 ? "99+" : unreadMessages}</span>}
              </button>
              <button onClick={() => onNavigate("notificaciones")} className={iconBtn} title="Notificaciones"
                aria-label={`Notificaciones${unreadNotifs ? `, ${unreadNotifs} sin leer` : ""}`}>
                <Bell className="w-5 h-5" aria-hidden="true" />
                {unreadNotifs > 0 && <span className={`${dot} bg-red-500`}>{unreadNotifs > 99 ? "99+" : unreadNotifs}</span>}
              </button>

              {/* Menú de la cuenta */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl hover:bg-slate-100 transition-colors ml-1"
                    aria-label="Menú de mi cuenta"
                    title="Mi perfil"
                  >
                    {currentUser?.profileImage ? (
                      <img src={currentUser.profileImage} alt="" className="w-8 h-8 rounded-full object-cover" />
                    ) : (
                      <span className="w-8 h-8 bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] rounded-full flex items-center justify-center">
                        <User className="w-4 h-4 text-white" aria-hidden="true" />
                      </span>
                    )}
                    <span className="hidden lg:inline text-sm font-medium text-foreground max-w-[8rem] truncate">{firstName}</span>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel>
                    <p className="font-semibold text-foreground truncate">{currentUser?.nombre}</p>
                    <p className="text-xs font-normal text-muted-foreground truncate">{currentUser?.email}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => onNavigate("perfil")}><User className="w-4 h-4" aria-hidden="true" /> Mi perfil</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onNavigate("favoritos")}><Heart className="w-4 h-4" aria-hidden="true" /> Favoritos</DropdownMenuItem>
                  {canBuy && <DropdownMenuItem onSelect={() => onNavigate("mis-compras")}><ShoppingBag className="w-4 h-4" aria-hidden="true" /> Mis compras</DropdownMenuItem>}
                  {isSeller && <DropdownMenuItem onSelect={() => onNavigate("mis-ventas")}><Truck className="w-4 h-4" aria-hidden="true" /> Mis ventas y envíos</DropdownMenuItem>}
                  {isSeller && <DropdownMenuItem onSelect={() => onNavigate("mis-productos")}><Package className="w-4 h-4" aria-hidden="true" /> Mis productos</DropdownMenuItem>}
                  {isSeller && <DropdownMenuItem onSelect={() => onNavigate("publicar-producto")}><Plus className="w-4 h-4" aria-hidden="true" /> Publicar producto</DropdownMenuItem>}
                  {isSeller && <DropdownMenuItem onSelect={() => onNavigate("billetera")}><Wallet className="w-4 h-4" aria-hidden="true" /> Mi billetera</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => onNavigate("mis-estadisticas")}><BarChart2 className="w-4 h-4" aria-hidden="true" /> Mis estadísticas</DropdownMenuItem>
                  {userRole === "admin" && (
                    <DropdownMenuItem onSelect={() => onNavigate("admin")}><LayoutDashboard className="w-4 h-4" aria-hidden="true" /> Panel de administración</DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onLogout} className="text-red-600 focus:text-red-700"><LogOut className="w-4 h-4" aria-hidden="true" /> Cerrar sesión</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </nav>
          </div>
          {searchInput("md:hidden mt-3", "buscar-movil")}
        </div>
      </motion.header>

      {/* Saludo */}
      <section className="bg-gradient-to-r from-[#1a2e5a] via-[#1f3d63] to-[#2d7a3a] text-white">
        <div className="max-w-7xl mx-auto px-4 py-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Hola{firstName ? `, ${firstName}` : ""} 👋</h1>
            <p className="text-white/85 text-sm">
              {isSeller ? "Revisa tus ventas o publica un producto nuevo." : "Encuentra lo que necesitas y paga de forma segura."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isSeller ? (
              <>
                <button onClick={() => onNavigate("publicar-producto")} className="flex items-center gap-2 px-4 py-2.5 bg-white text-[#1a2e5a] text-sm font-semibold rounded-xl shadow hover:shadow-md transition-all">
                  <Plus className="w-4 h-4" aria-hidden="true" /> Publicar producto
                </button>
                <button onClick={() => onNavigate("mis-ventas")} className="flex items-center gap-2 px-4 py-2.5 border-2 border-white/70 text-white text-sm font-semibold rounded-xl hover:bg-white/10 transition-colors">
                  <Truck className="w-4 h-4" aria-hidden="true" /> Mis ventas
                </button>
                <button onClick={() => onNavigate("billetera")} className="flex items-center gap-2 px-4 py-2.5 border-2 border-white/70 text-white text-sm font-semibold rounded-xl hover:bg-white/10 transition-colors">
                  <Wallet className="w-4 h-4" aria-hidden="true" /> Mi billetera
                </button>
              </>
            ) : (
              <>
                <button onClick={() => onNavigate("mis-compras")} className="flex items-center gap-2 px-4 py-2.5 bg-white text-[#1a2e5a] text-sm font-semibold rounded-xl shadow hover:shadow-md transition-all">
                  <ShoppingBag className="w-4 h-4" aria-hidden="true" /> Mis compras
                </button>
                <button onClick={() => onNavigate("favoritos")} className="flex items-center gap-2 px-4 py-2.5 border-2 border-white/70 text-white text-sm font-semibold rounded-xl hover:bg-white/10 transition-colors">
                  <Heart className="w-4 h-4" aria-hidden="true" /> Favoritos
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {claveDebil && (
          <div role="alert" className="flex flex-wrap items-center gap-3 mb-4 p-4 rounded-2xl border border-amber-300 bg-amber-50 text-amber-900">
            <ShieldAlert className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
            <p className="text-sm flex-1 min-w-[200px]">
              <strong>Tu contraseña ya no cumple la política de seguridad.</strong> Cámbiala por una de 10 caracteres o más, con letras y números.
            </p>
            <button onClick={() => onNavigate("perfil")} className="px-4 py-2 text-sm rounded-xl bg-[#1a2e5a] text-white hover:bg-[#243d75]">Cambiar ahora</button>
            <button onClick={ocultarAviso} className="px-3 py-2 text-sm rounded-xl hover:bg-amber-100">Más tarde</button>
          </div>
        )}
        <BarraGarantias />
        <SeccionCatalogo
          search={searchQuery}
          onClearSearch={() => setSearchQuery("")}
          onNavigate={onNavigate}
          emptyAction={isSeller ? { label: "Publicar el primer producto", view: "publicar-producto" } : undefined}
        />
      </main>
      <PiePagina onNavigate={onNavigate} />
    </div>
  );
}
