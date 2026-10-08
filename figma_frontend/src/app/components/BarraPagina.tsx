import { Home } from "lucide-react";
import mgyjLogo from "@/imports/logo-mgyj.png";

// Franja superior común de las pantallas internas (perfil, compras,
// billetera, admin…): el logo lleva siempre al inicio, igual que en el
// catálogo, para que todas se sientan parte de la misma tienda.
export function BarraPagina({ onNavigate }: { onNavigate: (view: string) => void }) {
  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-border">
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
        <button onClick={() => onNavigate("dashboard")} className="flex items-center gap-2 rounded-lg focus-visible:ring-2 focus-visible:ring-[#1a2e5a]/40" aria-label="MGYJ MARKET — ir al inicio">
          <img src={mgyjLogo} alt="" className="h-9 w-auto" />
        </button>
        <button
          onClick={() => onNavigate("dashboard")}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <Home className="w-4 h-4" aria-hidden="true" /> Ir a la tienda
        </button>
      </div>
    </header>
  );
}
