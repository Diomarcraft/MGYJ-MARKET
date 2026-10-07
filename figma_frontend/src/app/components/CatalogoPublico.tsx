import { motion } from "motion/react";
import { Search, LogIn, UserPlus, Store, ShoppingBag } from "lucide-react";
import { useState } from "react";
import mgyjLogo from "@/imports/logo-mgyj.png";
import { PiePagina } from "./PiePagina";
import { BarraGarantias } from "./catalogo/BarraGarantias";
import { SeccionCatalogo } from "./catalogo/SeccionCatalogo";

interface CatalogoPublicoProps {
  onNavigate: (view: string) => void;
}

// Catálogo para visitantes (sin sesión).
export function CatalogoPublico({ onNavigate }: CatalogoPublicoProps) {
  const [searchQuery, setSearchQuery] = useState("");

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
            <div className="flex items-center gap-2">
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onNavigate("login")}
                aria-label="Iniciar sesión"
                className="flex items-center gap-2 px-4 py-2 border-2 border-[#1a2e5a] text-[#1a2e5a] text-sm font-medium rounded-xl hover:bg-[#1a2e5a]/5 transition-colors"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Iniciar sesión</span>
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onNavigate("registro")}
                aria-label="Registrarse"
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white text-sm font-medium rounded-xl shadow hover:shadow-md transition-all"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Registrarse</span>
              </motion.button>
            </div>
          </div>
          {searchInput("md:hidden mt-3", "buscar-movil")}
        </div>
      </motion.header>

      {/* Encabezado principal */}
      <section className="bg-gradient-to-r from-[#1a2e5a] via-[#1f3d63] to-[#2d7a3a] text-white">
        <div className="max-w-7xl mx-auto px-4 py-10 sm:py-14 grid md:grid-cols-[1.4fr_1fr] gap-8 items-center">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider bg-white/15 rounded-full px-3 py-1 mb-4">
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" /> El mercado colombiano
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold leading-tight mb-3 text-white">
              Compra y vende en toda Colombia, con pago seguro
            </h1>
            <p className="text-white/85 text-base sm:text-lg mb-6 max-w-xl">
              Paga con tarjeta, PSE o Nequi a través de Wompi, o contraentrega. Si algo sale mal, tu pago queda retenido mientras resolvemos tu reclamo.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" })}
                className="px-6 py-3 bg-white text-[#1a2e5a] font-semibold rounded-xl shadow hover:shadow-lg transition-all"
              >
                Explorar productos
              </button>
              <button
                onClick={() => onNavigate("registro")}
                className="flex items-center gap-2 px-6 py-3 border-2 border-white/70 text-white font-semibold rounded-xl hover:bg-white/10 transition-colors"
              >
                <Store className="w-4 h-4" aria-hidden="true" /> Quiero vender
              </button>
            </div>
          </div>
          <div className="hidden md:flex justify-center">
            <div className="bg-white rounded-3xl p-8 shadow-2xl rotate-2">
              <img src={mgyjLogo} alt="" aria-hidden="true" className="w-56 h-auto" />
            </div>
          </div>
        </div>
      </section>

      <main id="catalogo" className="max-w-7xl mx-auto px-4 py-8 scroll-mt-20">
        <BarraGarantias />
        <SeccionCatalogo search={searchQuery} onClearSearch={() => setSearchQuery("")} onNavigate={onNavigate} />

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mt-12 mb-4 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] rounded-2xl p-6 sm:p-8 text-white text-center shadow-xl"
        >
          <h2 className="text-white mb-2">¿Estás listo para comprar o vender?</h2>
          <p className="text-sm text-white/85 mb-5">
            Crea tu cuenta gratis y accede a todas las funciones de MGYJ MARKET.
          </p>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <button
              onClick={() => onNavigate("registro")}
              className="px-6 py-3 bg-white text-[#1a2e5a] font-semibold rounded-xl shadow hover:shadow-md transition-all text-sm"
            >
              Crear cuenta gratis
            </button>
            <button
              onClick={() => onNavigate("login")}
              className="px-6 py-3 border-2 border-white/70 text-white rounded-xl hover:bg-white/10 transition-colors text-sm"
            >
              Iniciar sesión
            </button>
          </div>
        </motion.div>
      </main>
      <PiePagina onNavigate={onNavigate} />
    </div>
  );
}
