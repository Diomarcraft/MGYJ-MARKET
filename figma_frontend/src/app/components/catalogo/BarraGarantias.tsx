import { ShieldCheck, HandCoins, Undo2, BadgeCheck } from "lucide-react";

// Garantías de la tienda. Todas existen de verdad en la plataforma
// (pagos por Wompi, contraentrega, retracto legal, reclamos con el
// dinero retenido): nada de promesas sin respaldo.
const ITEMS = [
  { icon: ShieldCheck, titulo: "Pago seguro", texto: "Tarjeta, PSE o Nequi con Wompi" },
  { icon: HandCoins, titulo: "Contraentrega", texto: "Paga al recibir tu pedido" },
  { icon: BadgeCheck, titulo: "Compra protegida", texto: "Si hay un problema, el pago se retiene" },
  { icon: Undo2, titulo: "Derecho de retracto", texto: "5 días hábiles desde la entrega" },
];

export function BarraGarantias() {
  return (
    <section aria-label="Garantías de compra" className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
      {ITEMS.map(({ icon: Icon, titulo, texto }) => (
        <div key={titulo} className="flex items-center gap-2.5 sm:gap-3 bg-white border border-border rounded-2xl p-2.5 sm:p-4 shadow-sm">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-[#1a2e5a]/10 to-[#2d7a3a]/15 text-[#1a2e5a] flex items-center justify-center flex-shrink-0">
            <Icon className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground leading-tight">{titulo}</p>
            <p className="hidden sm:block text-xs text-muted-foreground leading-snug">{texto}</p>
          </div>
        </div>
      ))}
    </section>
  );
}
