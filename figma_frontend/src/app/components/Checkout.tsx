import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, MapPin, CreditCard, CheckCircle, XCircle, Star, Package, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCart } from "../context/CartContext";
import { useUser } from "../context/UserContext";
import { useColombia } from "../data/colombia";
import { api, ApiError } from "../../lib/api";
import { validarEntrega, type ErroresEntrega } from "../../lib/entrega";

interface CheckoutProps {
  onNavigate: (view: string) => void;
}

type Step = "resumen" | "pago" | "procesando" | "completado" | "fallido";

type PaymentMethod = "online" | "contraentrega";

interface CheckoutResponse {
  orderId: number;
  reference: string;
  amountInCents: number;
  currency: string;
  publicKey: string;
  signature: string;
  subtotal: number;
  shipping: number;
  total: number;
  isCod: boolean;
}

interface PaymentConfig {
  configured: boolean;
  shipping: number;
}

interface OrderStatus {
  id: number;
  status: string;
  subtotal: number;
  shipping: number;
  total: number;
  paymentMethod: string;
  // Vendedores del pedido (para calificarlos); lo envía el backend.
  sellers?: { id: number; name: string; rated: boolean }[];
}

// Lo que necesitamos recordar mientras el comprador está en la
// página de Wompi (fuera de nuestra SPA) y hasta que regresa.
const PENDING_KEY = "mgyjmarket_pending_order";

interface OpcionEnvio { id: string; carrier: string; carrierName: string; service: string; label: string; price: number; days: string | null }

interface CotizacionEnvio {
  total: number;
  bySeller: {
    sellerId: string; sellerName: string; amount: number; rule: "LOCAL" | "NATIONAL" | "FREE" | "CARRIER";
    subtotal: number; freeFrom: number | null;
    // Tarifas reales de transportadoras (Envia.com) y la elegida.
    options?: OpcionEnvio[]; choice?: OpcionEnvio | null;
  }[];
}

interface PendingOrder {
  orderId: number;
  sellers: string[];
  address: string;
  city: string;
}

export function Checkout({ onNavigate }: CheckoutProps) {
  const { items, total, clearCart } = useCart();
  const { currentUser } = useUser();

  const [step, setStep] = useState<Step>("resumen");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [deliveryErrors, setDeliveryErrors] = useState<ErroresEntrega>({});
  // Departamento y municipio de la lista oficial (DANE); los nombres se
  // envían como ciudad y región de entrega.
  const { departamentos, municipiosDe } = useColombia();
  const [deliveryDept, setDeliveryDept] = useState("");
  const [deliveryCity, setDeliveryCity] = useState("");
  useEffect(() => {
    const dept = departamentos.find((d) => d.code === deliveryDept);
    const town = dept?.cities.find((c) => c.code === deliveryCity);
    setRegion(dept?.name ?? "");
    setCity(town?.name ?? "");
  }, [deliveryDept, deliveryCity, departamentos]);
  // Se llena con los datos del perfil (el comprador puede cambiarlos).
  const prefilled = useRef(false);
  useEffect(() => {
    if (!currentUser || prefilled.current) return;
    prefilled.current = true;
    if (currentUser.address) setAddress(currentUser.address);
    if (currentUser.telefono) setDeliveryPhone(currentUser.telefono);
    if (currentUser.cityCode) { setDeliveryDept(currentUser.departmentCode || currentUser.cityCode.slice(0, 2)); setDeliveryCity(currentUser.cityCode); }
  }, [currentUser]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("online");
  const [isLoading, setIsLoading] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [completedOrder, setCompletedOrder] = useState<OrderStatus | null>(null);
  const [completedSellers, setCompletedSellers] = useState<string[]>([]);
  const [sellerIds, setSellerIds] = useState<Record<string, number>>({});

  useEffect(() => {
    api.get<PaymentConfig>("/payments/config").then(setPaymentConfig).catch(() => setPaymentConfig(null));
  }, []);

  useEffect(() => {
    if (currentUser?.telefono && !deliveryPhone) setDeliveryPhone(currentUser.telefono);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.telefono]);

  // Post-purchase rating
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [hoverRatings, setHoverRatings] = useState<Record<string, number>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [ratingsSubmitted, setRatingsSubmitted] = useState<Record<string, boolean>>({});

  // Envío real: cada vendedor tiene su tarifa (nacional, local o gratis
  // desde cierto monto). Se cotiza con el municipio de entrega elegido.
  const [cotizacion, setCotizacion] = useState<CotizacionEnvio | null>(null);
  useEffect(() => {
    let cancel = false;
    api.post<CotizacionEnvio>("/payments/shipping-quote", { cityCode: deliveryCity || null })
      .then((q) => { if (!cancel) setCotizacion(q); })
      .catch(() => { if (!cancel) setCotizacion(null); });
    return () => { cancel = true; };
  }, [deliveryCity, items.length]);
  // Transportadora elegida por vendedor (si hay tarifas reales). El servidor
  // vuelve a cotizar al pagar: aquí solo se muestra y se manda la elección.
  const [elecciones, setElecciones] = useState<Record<string, string>>({});
  const costoVendedor = (b: CotizacionEnvio["bySeller"][number]) => {
    const op = b.options?.find((o) => o.id === elecciones[b.sellerId]);
    return op ? op.price : b.amount;
  };
  const shipping = cotizacion ? cotizacion.bySeller.reduce((sum, b) => sum + costoVendedor(b), 0) : paymentConfig?.shipping ?? 0;
  // Cupón (solo pagos en línea; lo valida y lo aplica el servidor).
  const [cuponTexto, setCuponTexto] = useState("");
  const [cupon, setCupon] = useState<{ code: string; discount: number; label: string } | null>(null);
  const [cuponError, setCuponError] = useState<string | null>(null);
  const [cuponBusy, setCuponBusy] = useState(false);
  const aplicarCupon = async () => {
    setCuponBusy(true);
    setCuponError(null);
    try {
      setCupon(await api.post<{ code: string; discount: number; label: string }>("/payments/coupon", { code: cuponTexto }));
    } catch (err) {
      setCupon(null);
      setCuponError(err instanceof ApiError ? err.message : "No se pudo validar el cupón.");
    }
    setCuponBusy(false);
  };
  const descuento = cupon && paymentMethod === "online" ? cupon.discount : 0;
  const grandTotal = total + shipping - descuento;
  // Contraentrega: por Wompi solo pasa el envío; si es gratis, no hay cobro posible.
  const codDisponible = shipping > 0;
  useEffect(() => { if (!codDisponible && paymentMethod === "contraentrega") setPaymentMethod("online"); }, [codDisponible, paymentMethod]);
  const hayTransportadoras = !!cotizacion?.bySeller.some((b) => (b.options?.length ?? 0) > 0);
  const detalleEnvio = cotizacion && (hayTransportadoras || cotizacion.bySeller.length > 1 || cotizacion.bySeller.some((b) => b.rule !== "NATIONAL")) && (
    <ul className="text-xs text-muted-foreground space-y-2 pl-3">
      {cotizacion.bySeller.map((b) => (
        <li key={b.sellerId}>
          <div className="flex justify-between gap-2">
            <span className="truncate">
              {b.sellerName} · {b.rule === "FREE" ? "envío gratis" : b.rule === "CARRIER" ? "elige la transportadora" : b.rule === "LOCAL" ? "en tu ciudad" : "nacional"}
            </span>
            <span>{costoVendedor(b) ? `$${costoVendedor(b).toLocaleString("es-CO")}` : "Gratis"}</span>
          </div>
          {!!b.options?.length && (
            <fieldset className="mt-1.5 space-y-1">
              <legend className="sr-only">Transportadora para el pedido de {b.sellerName}</legend>
              {b.options.map((o) => {
                const elegida = (elecciones[b.sellerId] ?? b.choice?.id ?? b.options![0].id) === o.id;
                return (
                  <label key={o.id} className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer ${elegida ? "border-[#1a2e5a] bg-[#1a2e5a]/5 text-foreground" : "border-border"}`}>
                    <span className="flex items-center gap-2 min-w-0">
                      <input type="radio" name={`envio-${b.sellerId}`} value={o.id} checked={elegida}
                        onChange={() => setElecciones((e) => ({ ...e, [b.sellerId]: o.id }))} className="accent-[#1a2e5a]" />
                      <span className="truncate"><strong>{o.carrierName}</strong> · {o.label}{o.days ? ` · ${o.days}` : ""}</span>
                    </span>
                    <span className="font-medium">${o.price.toLocaleString("es-CO")}</span>
                  </label>
                );
              })}
            </fieldset>
          )}
        </li>
      ))}
    </ul>
  );
  const sellers = [...new Set(items.map((i) => i.seller).filter(Boolean))];

  // ── Regreso desde la página de pago de Wompi ─────────────────
  // El backend consulta la transacción en la API de Wompi (nunca se
  // confía en lo que diga esta página). Nequi y PSE pueden quedar unos
  // segundos en PENDING: en ese caso se vuelve a consultar el estado.
  const confirmReturn = async (pending: PendingOrder, wompiTransactionId: string) => {
    setStep("procesando");
    const finish = (order: OrderStatus) => {
      window.history.replaceState({}, "", window.location.pathname);
      localStorage.removeItem(PENDING_KEY);
      if (order.status === "PAID" || order.status === "COD_PENDING") {
        clearCart();
        setCompletedOrder(order);
        if (order.sellers?.length) {
          setCompletedSellers(order.sellers.map((sl) => sl.name));
          setSellerIds(Object.fromEntries(order.sellers.map((sl) => [sl.name, sl.id])));
          setRatingsSubmitted(Object.fromEntries(order.sellers.filter((sl) => sl.rated).map((sl) => [sl.name, true])));
        } else {
          setCompletedSellers(pending.sellers);
        }
        setStep("completado");
      } else {
        setPaymentError(
          order.status === "PENDING"
            ? "Wompi todavía no confirma tu pago. Si se aprueba, te llegará una notificación y verás la compra confirmada."
            : order.status === "REVIEW"
              ? "Tu pago quedó en revisión. Te avisaremos apenas se confirme."
              : "Tu pago no fue aprobado. Puedes intentarlo de nuevo."
        );
        setStep("fallido");
      }
    };
    try {
      let { order } = await api.post<{ order: OrderStatus }>(
        `/payments/orders/${pending.orderId}/confirm`,
        { wompiTransactionId }
      );
      for (let attempt = 0; order.status === "PENDING" && attempt < 10; attempt++) {
        await new Promise((r) => setTimeout(r, 3000));
        ({ order } = await api.get<{ order: OrderStatus }>(
          `/payments/orders/${pending.orderId}/status?transactionId=${encodeURIComponent(wompiTransactionId)}`
        ));
      }
      finish(order);
    } catch (err) {
      window.history.replaceState({}, "", window.location.pathname);
      const message = err instanceof ApiError ? err.message : "No pudimos confirmar el pago.";
      setPaymentError(message);
      setStep("fallido");
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const txId = params.get("id");
    const raw = localStorage.getItem(PENDING_KEY);
    if (txId && raw) {
      try {
        confirmReturn(JSON.parse(raw) as PendingOrder, txId);
      } catch {
        localStorage.removeItem(PENDING_KEY);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConfirmPurchase = async () => {
    const errores = validarEntrega({ address, cityCode: deliveryCity, phone: deliveryPhone });
    setDeliveryErrors(errores);
    if (Object.keys(errores).length) {
      document.getElementById(`entrega-${Object.keys(errores)[0]}`)?.focus();
      return;
    }
    setPaymentError(null);
    setIsLoading(true);
    try {
      const resp = await api.post<CheckoutResponse>("/payments/checkout", {
        address: address.trim(),
        city: city.trim(),
        region: region.trim(),
        departmentCode: deliveryDept,
        cityCode: deliveryCity,
        phone: deliveryPhone.trim(),
        paymentMethod,
        couponCode: paymentMethod === "online" && cupon ? cupon.code : undefined,
        shippingChoices: elecciones,
      });

      const pending: PendingOrder = { orderId: resp.orderId, sellers, address, city };
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));

      // Usa la URL con la que se abrió la app (ngrok en desarrollo, tu
      // dominio real en producción) — nunca "localhost", porque Wompi
      // bloquea esa palabra dentro de redirect-url.
      const redirectUrl = `${window.location.origin}/checkout`;

      const params = new URLSearchParams({
        "public-key": resp.publicKey,
        currency: resp.currency,
        "amount-in-cents": String(resp.amountInCents),
        reference: resp.reference,
        "signature:integrity": resp.signature,
        "redirect-url": redirectUrl,
        "shipping-address:address-line-1": address.trim(),
        "shipping-address:city": city.trim(),
        "shipping-address:region": region.trim(),
        "shipping-address:phone-number": deliveryPhone.trim(),
        "shipping-address:country": "CO",
      });

      if (currentUser?.email) params.set("customer-data:email", currentUser.email);
      if (currentUser?.nombre) params.set("customer-data:full-name", currentUser.nombre);
      if (currentUser?.telefono) {
        params.set("customer-data:phone-number", currentUser.telefono);
        params.set("customer-data:phone-number-prefix", "+57");
      }

      // Página de pago hospedada por Wompi: ahí el comprador escoge su
      // banco (PSE), ingresa su tarjeta o su Nequi con la seguridad de
      // Wompi — esos datos nunca pasan por nuestro servidor.
      window.location.href = `https://checkout.wompi.co/p/?${params.toString()}`;
    } catch (err) {
      setIsLoading(false);
      // Errores de entrega del servidor: junto a cada campo.
      if (err instanceof ApiError && err.fields) {
        setDeliveryErrors(err.fields as ErroresEntrega);
        setPaymentError("Revisa los datos de entrega.");
        return;
      }
      const message = err instanceof ApiError ? err.message : "No se pudo iniciar el pago. Intenta de nuevo.";
      setPaymentError(message);
    }

  };

  // La calificación se guarda en el backend (una por vendedor y pedido).
  const handleSubmitRating = async (seller: string) => {
    if (!ratings[seller]) {
      alert("Selecciona una calificación");
      return;
    }
    const sellerId = sellerIds[seller];
    if (!completedOrder || !sellerId) {
      alert("No se pudo identificar al vendedor. Puedes calificarlo desde Mis compras.");
      return;
    }
    try {
      await api.post(`/payments/orders/${completedOrder.id}/ratings`, {
        sellerId,
        score: ratings[seller],
        comment: comments[seller] || "",
      });
      setRatingsSubmitted((prev) => ({ ...prev, [seller]: true }));
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "No se pudo guardar la calificación.");
    }
  };

  if (step === "resumen" && items.length === 0) {
    return (
      <div className="size-full bg-background flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-foreground mb-4">No hay productos en el carrito</h2>
          <button
            onClick={() => onNavigate("dashboard")}
            className="px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl"
          >
            Ir al catálogo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="size-full bg-background overflow-auto">
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Header */}
        {step !== "completado" && step !== "procesando" && step !== "fallido" && (
          <div className="flex items-center gap-4 mb-8">
            <button aria-label="Volver"
              onClick={() => (step === "pago" ? setStep("resumen") : onNavigate("carrito"))}
              className="p-2 hover:bg-muted rounded-lg transition-colors"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h1 className="text-foreground">
                {step === "resumen" ? "Finalizar compra" : "Datos de entrega y pago"}
              </h1>
              <p className="text-sm text-muted-foreground">
                Paso {step === "resumen" ? "1" : "2"} de 2
              </p>
            </div>
          </div>
        )}

        {step !== "completado" && step !== "procesando" && step !== "fallido" && (
          <div className="flex gap-2 mb-8">
            <div className="flex-1 h-1 rounded-full bg-[#1a2e5a]" />
            <div className={`flex-1 h-1 rounded-full transition-colors ${step === "pago" ? "bg-[#1a2e5a]" : "bg-muted"}`} />
          </div>
        )}

        <AnimatePresence mode="wait">
          {/* Paso 1: Resumen */}
          {step === "resumen" && (
            <motion.div key="resumen" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <div className="bg-white rounded-2xl border border-border shadow-sm overflow-hidden mb-6">
                <div className="p-4 bg-muted/50 border-b border-border">
                  <h3 className="text-foreground">Productos ({items.length})</h3>
                </div>
                <div className="divide-y divide-border">
                  {items.map((item) => (
                    <div key={`${item.id}-${item.variantId || 0}`} className="p-4 flex gap-3 items-center">
                      <div className="w-14 h-14 rounded-lg overflow-hidden bg-muted flex-shrink-0 flex items-center justify-center">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-full h-full object-cover"
                            onError={(e) => { e.currentTarget.style.display = "none"; e.currentTarget.parentElement?.classList.add("p-3"); }}
                          />
                        ) : (
                          <Package className="w-6 h-6 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-foreground text-sm font-medium truncate">{item.name}</p>
                        {item.variantLabel && <p className="text-xs text-muted-foreground">{item.variantLabel}</p>}
                        <p className="text-xs text-muted-foreground">Cantidad: {item.quantity}</p>
                      </div>
                      <p className="text-sm font-semibold text-[#1a2e5a] flex-shrink-0">
                        ${(item.price * item.quantity).toLocaleString("es-CO")}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="p-4 bg-muted/30 space-y-1.5">
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>Subtotal</span>
                    <span>${total.toLocaleString("es-CO")} COP</span>
                  </div>
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>Envío{!deliveryCity && " (estimado)"}</span>
                    <span>{cotizacion || paymentConfig ? (shipping ? `$${shipping.toLocaleString("es-CO")} COP` : "Gratis") : "…"}</span>
                  </div>
                  {detalleEnvio}
                  <div className="flex justify-between font-semibold pt-1.5 border-t border-border">
                    <span>Total a pagar</span>
                    <span className="text-[#1a2e5a]">${grandTotal.toLocaleString("es-CO")} COP</span>
                  </div>
                </div>
              </div>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setStep("pago")}
                className="w-full py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg"
              >
                Continuar con el pago
              </motion.button>
            </motion.div>
          )}

          {/* Paso 2: Pago */}
          {step === "pago" && (
            <motion.div key="pago" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
              <div className="bg-white rounded-2xl border border-border shadow-sm p-6">
                <div className="flex items-center gap-2 mb-4">
                  <MapPin className="w-5 h-5 text-[#1a2e5a]" />
                  <h3 className="text-foreground">Dirección de entrega</h3>
                </div>
                <div className="space-y-3">
                  <input
                    id="entrega-address"
                    type="text"
                    value={address}
                    onChange={(e) => { setAddress(e.target.value); setDeliveryErrors((p) => ({ ...p, address: undefined })); }}
                    placeholder="Dirección completa (ej.: Calle 10 # 20-30, apto 401)"
                    aria-label="Dirección de entrega"
                    aria-invalid={!!deliveryErrors.address}
                    aria-describedby={deliveryErrors.address ? "entrega-address-error" : undefined}
                    maxLength={150}
                    autoComplete="street-address"
                    className="w-full px-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]"
                  />
                  {deliveryErrors.address && <p id="entrega-address-error" role="alert" className="text-sm text-red-700">{deliveryErrors.address}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={deliveryDept}
                      onChange={(e) => { setDeliveryDept(e.target.value); setDeliveryCity(""); }}
                      aria-label="Departamento de entrega"
                      className="w-full px-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]"
                    >
                      <option value="">Departamento</option>
                      {departamentos.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
                    </select>
                    <select
                      id="entrega-city"
                      value={deliveryCity}
                      onChange={(e) => { setDeliveryCity(e.target.value); setDeliveryErrors((p) => ({ ...p, city: undefined })); }}
                      aria-invalid={!!deliveryErrors.city}
                      disabled={!deliveryDept}
                      aria-label="Ciudad o municipio de entrega"
                      className="w-full px-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]"
                    >
                      <option value="">{deliveryDept ? "Ciudad o municipio" : "Primero el departamento"}</option>
                      {municipiosDe(deliveryDept).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                    </select>
                  </div>
                  {deliveryErrors.city && <p role="alert" className="text-sm text-red-700">{deliveryErrors.city}</p>}
                  <input
                    id="entrega-phone"
                    type="tel"
                    inputMode="tel"
                    value={deliveryPhone}
                    onChange={(e) => { setDeliveryPhone(e.target.value); setDeliveryErrors((p) => ({ ...p, phone: undefined })); }}
                    aria-invalid={!!deliveryErrors.phone}
                    aria-describedby={deliveryErrors.phone ? "entrega-phone-error" : undefined}
                    placeholder="Teléfono de contacto para la entrega"
                    aria-label="Teléfono de contacto para la entrega"
                    autoComplete="tel"
                    className="w-full px-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]"
                  />
                  {deliveryErrors.phone && <p id="entrega-phone-error" role="alert" className="text-sm text-red-700">{deliveryErrors.phone}</p>}
                  <p className="text-xs text-muted-foreground">
                    Comprador: {currentUser?.nombre}
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-border shadow-sm p-6">
                <div className="flex items-center gap-2 mb-2">
                  <CreditCard className="w-5 h-5 text-[#1a2e5a]" />
                  <h3 className="text-foreground">Método de pago</h3>
                </div>
                <p className="text-xs text-muted-foreground mb-5 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                  Eliges PSE, tarjeta, Nequi o Bancolombia dentro de la página segura de Wompi — nunca compartes tu tarjeta o clave bancaria con nosotros.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("online")}
                    className={`relative p-4 rounded-xl border-2 text-left transition-all ${
                      paymentMethod === "online"
                        ? "border-[#1a2e5a] bg-[#1a2e5a]/6"
                        : "border-border hover:border-[#1a2e5a]/40 hover:bg-muted/40"
                    }`}
                  >
                    <span className="text-sm font-semibold text-foreground">Pagar todo en línea</span>
                    <p className="text-xs text-muted-foreground mt-1 leading-tight">
                      PSE, tarjeta, Nequi o Bancolombia — eliges dentro de Wompi
                    </p>
                    {paymentMethod === "online" && (
                      <div className="absolute top-2.5 right-2.5 w-4 h-4 bg-[#1a2e5a] rounded-full flex items-center justify-center">
                        <CheckCircle className="w-3 h-3 text-white" />
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("contraentrega")}
                    disabled={!codDisponible}
                    title={codDisponible ? undefined : "Con envío gratis, el pedido se paga en línea"}
                    className={`relative p-4 rounded-xl border-2 text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                      paymentMethod === "contraentrega"
                        ? "border-[#1a2e5a] bg-[#1a2e5a]/6"
                        : "border-border hover:border-[#1a2e5a]/40 hover:bg-muted/40"
                    }`}
                  >
                    <span className="text-sm font-semibold text-foreground">Pago contraentrega</span>
                    <p className="text-xs text-muted-foreground mt-1 leading-tight">
                      {codDisponible ? "Pagas el envío ahora; el resto, en efectivo al recibir" : "No disponible con envío gratis"}
                    </p>
                    {paymentMethod === "contraentrega" && (
                      <div className="absolute top-2.5 right-2.5 w-4 h-4 bg-[#1a2e5a] rounded-full flex items-center justify-center">
                        <CheckCircle className="w-3 h-3 text-white" />
                      </div>
                    )}
                  </button>
                </div>

                {paymentMethod === "contraentrega" && (
                  <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800">
                    Pagas el envío (${shipping.toLocaleString("es-CO")} COP) ahora mismo por Wompi. El valor de los
                    productos (${total.toLocaleString("es-CO")} COP) lo pagas en efectivo (o con el medio que acepte el vendedor) cuando
                    recibas tu pedido.
                  </div>
                )}

                {paymentConfig && !paymentConfig.configured && (
                  <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    La pasarela de pago todavía no está configurada por el administrador de MGYJ MARKET. Intenta más tarde.
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-border shadow-sm p-4 space-y-1.5">
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>Subtotal</span>
                  <span>${total.toLocaleString("es-CO")} COP</span>
                </div>
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>Envío</span>
                  <span>{shipping ? `$${shipping.toLocaleString("es-CO")} COP` : "Gratis"}</span>
                </div>
                {detalleEnvio}
                {descuento > 0 && (
                  <div className="flex justify-between text-sm text-green-700">
                    <span>Cupón {cupon?.code}</span>
                    <span>−${descuento.toLocaleString("es-CO")} COP</span>
                  </div>
                )}
                <div className="flex justify-between font-semibold pt-1.5 border-t border-border">
                  <span>{paymentMethod === "contraentrega" ? "Pagas ahora" : "Total"}</span>
                  <span className="text-[#1a2e5a]">
                    ${(paymentMethod === "contraentrega" ? shipping : grandTotal).toLocaleString("es-CO")} COP
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-border shadow-sm p-4">
                <label htmlFor="cupon" className="block text-sm font-medium text-foreground mb-1.5">¿Tienes un cupón?</label>
                <div className="flex gap-2">
                  <input
                    id="cupon"
                    value={cuponTexto}
                    onChange={(e) => { setCuponTexto(e.target.value.toUpperCase()); setCuponError(null); }}
                    maxLength={30}
                    placeholder="Ej.: LANZAMIENTO"
                    autoComplete="off"
                    disabled={paymentMethod !== "online"}
                    aria-invalid={!!cuponError}
                    aria-describedby="cupon-ayuda"
                    className="flex-1 px-3 py-2.5 text-sm bg-input-background rounded-lg border border-border uppercase disabled:opacity-50"
                  />
                  {cupon ? (
                    <button type="button" onClick={() => { setCupon(null); setCuponTexto(""); }} className="px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted">Quitar</button>
                  ) : (
                    <button type="button" onClick={aplicarCupon} disabled={cuponBusy || cuponTexto.trim().length < 3 || paymentMethod !== "online"} className="px-4 py-2 text-sm rounded-lg bg-[#1a2e5a] text-white disabled:opacity-50">
                      {cuponBusy ? "…" : "Aplicar"}
                    </button>
                  )}
                </div>
                <p id="cupon-ayuda" className={`text-xs mt-1 ${cuponError ? "text-red-700" : cupon ? "text-green-700" : "text-muted-foreground"}`} role={cuponError ? "alert" : undefined}>
                  {cuponError ?? (cupon ? `Cupón aplicado: ${cupon.label}.` : paymentMethod === "online" ? "Los cupones aplican a pagos en línea." : "Los cupones no aplican a contraentrega.")}
                </p>
              </div>

              {paymentError && (
                <p role="alert" className="text-sm text-destructive text-center">{paymentError}</p>
              )}

              <p className="text-xs text-muted-foreground text-center">
                Al confirmar aceptas los{" "}
                <a href="/terminos" target="_blank" rel="noopener" className="text-[#1a2e5a] underline underline-offset-2">
                  Términos y condiciones<span className="sr-only"> (se abre en una pestaña nueva)</span>
                </a>{" "}
                y la{" "}
                <a href="/reembolsos" target="_blank" rel="noopener" className="text-[#1a2e5a] underline underline-offset-2">
                  Política de reembolsos<span className="sr-only"> (se abre en una pestaña nueva)</span>
                </a>
                . Tienes derecho de retracto de 5 días hábiles desde que recibes el producto.
              </p>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleConfirmPurchase}
                disabled={isLoading || !paymentConfig?.configured}
                className="w-full py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg disabled:opacity-60"
              >
                {isLoading ? (
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                    className="w-5 h-5 border-2 border-white border-t-transparent rounded-full mx-auto"
                  />
                ) : (
                  "Ir a pagar con Wompi"
                )}
              </motion.button>
            </motion.div>
          )}

          {/* Procesando: regreso desde Wompi */}
          {step === "procesando" && (
            <motion.div key="procesando" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-24">
              <Loader2 className="w-12 h-12 text-[#1a2e5a] mx-auto mb-4 animate-spin" />
              <h2 className="text-foreground mb-2">Confirmando tu pago…</h2>
              <p className="text-muted-foreground">No cierres esta ventana.</p>
            </motion.div>
          )}

          {/* Pago no aprobado */}
          {step === "fallido" && (
            <motion.div key="fallido" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-16">
              <div className="w-24 h-24 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <XCircle className="w-14 h-14 text-red-600" />
              </div>
              <h2 className="text-foreground mb-2">No pudimos confirmar tu pago</h2>
              <p className="text-muted-foreground mb-8">{paymentError || "Intenta de nuevo con otro método de pago."}</p>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => { setPaymentError(null); setStep("pago"); }}
                className="px-8 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg"
              >
                Intentar de nuevo
              </motion.button>
            </motion.div>
          )}

          {/* Paso completado: calificación */}
          {step === "completado" && (
            <motion.div key="completado" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
                className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6"
              >
                <CheckCircle className="w-14 h-14 text-green-600" />
              </motion.div>

              <h2 className="text-foreground mb-2">¡Compra realizada!</h2>
              <p className="text-muted-foreground mb-2">
                {completedOrder?.status === "COD_PENDING"
                  ? `Pagaste el envío. Recuerda tener $${completedOrder.subtotal.toLocaleString("es-CO")} COP en efectivo o datáfono para cuando llegue tu pedido.`
                  : "Tu pedido ha sido confirmado. Recibirás una confirmación pronto."}
              </p>
              {completedOrder && (
                <p className="text-xs text-muted-foreground mb-10">Pedido #{completedOrder.id}</p>
              )}

              {completedSellers.length > 0 && (
                <div className="text-left space-y-4 mb-8">
                  <div className="flex items-center gap-2 mb-4">
                    <Package className="w-5 h-5 text-[#1a2e5a]" />
                    <h3 className="text-foreground">Califica a los vendedores</h3>
                  </div>
                  {completedSellers.map((seller) => (
                    <motion.div key={seller} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white rounded-2xl border border-border shadow-sm p-5">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-10 h-10 bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] rounded-full flex items-center justify-center text-white text-sm font-bold">
                          {seller.charAt(0)}
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{seller}</p>
                          <p className="text-xs text-muted-foreground">Vendedor</p>
                        </div>
                      </div>

                      {ratingsSubmitted[seller] ? (
                        <div className="flex items-center gap-2 text-green-600">
                          <CheckCircle className="w-4 h-4" />
                          <span className="text-sm">¡Gracias por tu calificación!</span>
                        </div>
                      ) : (
                        <>
                          <p className="text-sm text-muted-foreground mb-3">¿Cómo fue tu experiencia?</p>
                          <div className="flex gap-1 mb-3">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                onClick={() => setRatings((prev) => ({ ...prev, [seller]: star }))}
                                onMouseEnter={() => setHoverRatings((prev) => ({ ...prev, [seller]: star }))}
                                onMouseLeave={() => setHoverRatings((prev) => ({ ...prev, [seller]: 0 }))}
                                className="transition-transform hover:scale-110"
                              >
                                <Star
                                  className={`w-7 h-7 transition-colors ${
                                    star <= (hoverRatings[seller] || ratings[seller] || 0)
                                      ? "fill-yellow-400 text-yellow-400"
                                      : "text-muted-foreground"
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={comments[seller] || ""}
                            onChange={(e) => setComments((prev) => ({ ...prev, [seller]: e.target.value }))}
                            placeholder="Cuéntanos sobre tu experiencia (opcional)"
                            rows={2}
                            className="w-full px-3 py-2 text-sm bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a] resize-none mb-3"
                          />
                          <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => handleSubmitRating(seller)}
                            className="px-4 py-2 bg-[#1a2e5a] text-white text-sm rounded-lg"
                          >
                            Enviar calificación
                          </motion.button>
                        </>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onNavigate("dashboard")}
                className="px-8 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg"
              >
                Volver al inicio
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
