import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, ShoppingCart, Trash2, Plus, Minus, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { useCart } from "../context/CartContext";
import { useUser } from "../context/UserContext";
import { api } from "../../lib/api";
import { BarraPagina } from "./BarraPagina";

interface CarritoProps {
  onNavigate: (view: string) => void;
}

export function Carrito({ onNavigate }: CarritoProps) {
  const { items, removeItem, updateQuantity, total, clearCart } = useCart();
  const [shipping, setShipping] = useState<number | null>(null);
  const { currentUser } = useUser();

  useEffect(() => {
    // Envío de cada vendedor según la ciudad del perfil (en el pago se
    // confirma con la dirección de entrega elegida).
    const general = () => api.get<{ shipping: number }>("/payments/config").then((c) => setShipping(c.shipping)).catch(() => setShipping(null));
    if (!currentUser) { general(); return; }
    api.post<{ total: number }>("/payments/shipping-quote", { cityCode: currentUser.cityCode || null })
      .then((q) => setShipping(q.total))
      .catch(general);
  }, [currentUser?.id, currentUser?.cityCode, items.length, total]);

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <button aria-label="Volver"
            onClick={() => onNavigate("dashboard")}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-foreground">Carrito de compras</h1>
            <p className="text-sm text-muted-foreground">
              {items.length === 0 ? "Sin productos" : `${items.length} producto${items.length !== 1 ? "s" : ""}`}
            </p>
          </div>
        </div>

        {items.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center py-24 text-center"
          >
            <div className="w-24 h-24 bg-muted rounded-full flex items-center justify-center mb-6">
              <ShoppingCart className="w-12 h-12 text-muted-foreground" />
            </div>
            <h2 className="text-foreground mb-2">Tu carrito está vacío</h2>
            <p className="text-muted-foreground mb-8">Agrega productos desde el catálogo</p>
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => onNavigate("dashboard")}
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg"
            >
              <ShoppingBag className="w-5 h-5" />
              Ver productos
            </motion.button>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Lista de items */}
            <div className="lg:col-span-2 space-y-4">
              <AnimatePresence>
                {items.map((item) => (
                  <motion.div
                    key={`${item.id}-${item.variantId || 0}`}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20, height: 0 }}
                    className="bg-white rounded-2xl shadow-sm border border-border p-4 flex gap-4"
                  >
                    <div className="w-24 h-24 rounded-xl overflow-hidden flex-shrink-0 bg-muted flex items-center justify-center">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                        />
                      ) : (
                        <ShoppingBag className="w-8 h-8 text-muted-foreground" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <h3 className="text-foreground truncate mb-1">{item.name}</h3>
                      {item.variantLabel && <p className="text-xs text-foreground mb-0.5">{item.variantLabel}</p>}
                      {item.available === false && <p className="text-xs text-red-600 mb-0.5">Esta opción ya no está disponible: quítala.</p>}
                      <p className="text-sm text-muted-foreground mb-2">Por {item.seller}</p>
                      <p className="text-[#1a2e5a] font-semibold">
                        ${item.price.toLocaleString("es-CO")} COP
                      </p>
                      {item.stock !== undefined && (
                        <p className={`text-xs mt-1 ${item.stock <= 0 || item.quantity > item.stock ? "text-red-600" : "text-muted-foreground"}`}>
                          {item.stock <= 0
                            ? "Agotado: quítalo para poder pagar"
                            : item.quantity > item.stock
                              ? `Solo quedan ${item.stock}: baja la cantidad`
                              : `${item.stock} disponible${item.stock === 1 ? "" : "s"}`}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end justify-between gap-2">
                      <button
                        onClick={() => removeItem(item.id, item.variantId || 0)}
                        aria-label={`Quitar ${item.name} del carrito`}
                        className="p-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <div className="flex items-center gap-2 bg-muted rounded-lg p-1">
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity - 1, item.variantId || 0)}
                          aria-label={`Quitar una unidad de ${item.name}`}
                          className="w-7 h-7 flex items-center justify-center hover:bg-white rounded-md transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-sm font-medium" aria-live="polite" aria-label={`Cantidad: ${item.quantity}`}>{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity + 1, item.variantId || 0)}
                          aria-label={`Agregar una unidad de ${item.name}`}
                          disabled={item.stock !== undefined && item.quantity >= item.stock}
                          className="w-7 h-7 flex items-center justify-center hover:bg-white rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <p className="text-sm font-semibold text-foreground">
                        ${(item.price * item.quantity).toLocaleString("es-CO")}
                      </p>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              <button
                onClick={() => { if (confirm("¿Vaciar el carrito?")) clearCart(); }}
                className="text-sm text-red-700 hover:text-red-800 hover:underline transition-colors"
              >
                Vaciar carrito
              </button>
            </div>

            {/* Resumen del pedido */}
            <div className="lg:col-span-1">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="bg-white rounded-2xl shadow-sm border border-border p-6 sticky top-6"
              >
                <h3 className="text-foreground mb-6">Resumen del pedido</h3>

                <div className="space-y-3 mb-6">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>${total.toLocaleString("es-CO")} COP</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Envío</span>
                    <span>{shipping == null ? "…" : shipping === 0 ? "Gratis" : `$${shipping.toLocaleString("es-CO")} COP`}</span>
                  </div>
                  <div className="border-t border-border pt-3 flex justify-between font-semibold">
                    <span>Total</span>
                    <span className="text-[#1a2e5a]">${(total + (shipping || 0)).toLocaleString("es-CO")} COP</span>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground -mt-3 mb-4">
                  Envío estimado según la ciudad de tu perfil; se confirma con la dirección de entrega. Cada vendedor fija su tarifa.
                </p>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onNavigate("checkout")}
                  className="w-full py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg hover:shadow-xl transition-all"
                >
                  Proceder al pago
                </motion.button>

                <button
                  onClick={() => onNavigate("dashboard")}
                  className="w-full mt-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  Seguir comprando
                </button>
              </motion.div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
