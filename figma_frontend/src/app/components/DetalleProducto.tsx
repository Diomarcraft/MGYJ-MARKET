import { motion } from "motion/react";
import {
  ArrowLeft,
  Star,
  MessageCircle,
  MapPin,
  Shield,
  ShoppingCart,
  Zap,
  CheckCircle,
  Send,
  Building2,
  User,
  Heart,
} from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { useProducts, useProduct } from "../context/ProductContext";
import { useCart } from "../context/CartContext";
import { useUser } from "../context/UserContext";
import { EspecificacionesGrid } from "./EspecificacionesTecnicas";
import { api, ApiError } from "../../lib/api";
import { useFavorites } from "../context/FavoritesContext";
import { PreguntasProducto } from "./PreguntasProducto";
import { BarraPagina } from "./BarraPagina";

interface DetalleProductoProps {
  onNavigate: (view: string) => void;
  productId: string;
  isVisitor?: boolean;
}

function StarRating({
  value,
  onChange,
  readonly,
}: {
  value: number;
  onChange?: (v: number) => void;
  readonly?: boolean;
}) {
  const [hover, setHover] = useState(0);
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={readonly}
          onClick={() => onChange && onChange(star)}
          onMouseEnter={() => !readonly && setHover(star)}
          onMouseLeave={() => !readonly && setHover(0)}
          className="focus:outline-none"
        >
          <Star
            className={`w-5 h-5 transition-colors ${
              star <= (hover || value)
                ? "fill-yellow-400 text-yellow-400"
                : "text-gray-300"
            }`}
          />
        </button>
      ))}
    </div>
  );
}

// Botones de una característica (Talla, Color…). Las opciones sin
// unidades se ven tachadas pero se pueden elegir para avisar.
function SelectorVariante({ titulo, opciones, valor, agotada, onElegir }: {
  titulo: string; opciones: string[]; valor: string; agotada: (v: string) => boolean; onElegir: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-foreground mb-1.5">{titulo}{valor && <span className="text-muted-foreground font-normal">: {valor}</span>}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((o) => {
          const sinStock = agotada(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={valor === o}
              onClick={() => onElegir(o)}
              className={`min-w-[44px] px-3 py-2 rounded-lg border text-sm transition-all ${
                valor === o ? "border-[#1a2e5a] bg-[#1a2e5a] text-white" : "border-border bg-white hover:border-[#1a2e5a]/50"
              } ${sinStock ? (valor === o ? "line-through" : "line-through text-slate-500 bg-slate-50") : ""}`}
            >
              {o}{sinStock && <span className="sr-only"> (agotado)</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function DetalleProducto({ onNavigate, productId, isVisitor }: DetalleProductoProps) {
  const { addReview, incrementViews } = useProducts();
  const { addItem, items: cartItems } = useCart();
  const [stockMsg, setStockMsg] = useState<string | null>(null);
  const { currentUser } = useUser();
  const isVendor = currentUser?.rol === "vendedor";
  const canBuy = !isVisitor && !isVendor;

  const [selectedImage, setSelectedImage] = useState(0);
  const [sel1, setSel1] = useState("");
  const [sel2, setSel2] = useState("");
  const [addedToCart, setAddedToCart] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState(false);
  // ¿Compró este producto? Solo así puede opinar (lo decide el servidor).
  const [puedeOpinar, setPuedeOpinar] = useState(false);
  useEffect(() => {
    if (!currentUser || isVisitor) { setPuedeOpinar(false); return; }
    let cancel = false;
    api.get<{ canReview: boolean }>(`/products/${productId}/review-eligibility`)
      .then((r) => { if (!cancel) setPuedeOpinar(r.canReview); })
      .catch(() => { if (!cancel) setPuedeOpinar(false); });
    return () => { cancel = true; };
  }, [currentUser?.id, productId, isVisitor]);

  const viewedRef = useRef(false);
  const { isFavorite, toggle: toggleFavorite, canUse: canFavorite } = useFavorites();
  const { refresh } = useProducts();
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  // Moderación: cualquiera con sesión puede reportar una reseña falsa u
  // ofensiva; el autor puede eliminar la suya.
  const reportReview = async (reviewId: string) => {
    const reason = window.prompt("¿Por qué reportas esta reseña? (por ejemplo: falsa, ofensiva, no es del producto)");
    if (reason === null) return;
    try {
      await api.post(`/products/reviews/${reviewId}/report`, { reason });
      setReviewNotice("Gracias. Un administrador revisará la reseña.");
    } catch (err) {
      setReviewNotice(err instanceof ApiError ? err.message : "No se pudo enviar el reporte.");
    }
  };
  const deleteMyReview = async (reviewId: string) => {
    if (!window.confirm("¿Eliminar tu reseña?")) return;
    try {
      await api.delete(`/products/reviews/${reviewId}`);
      setReviewNotice("Tu reseña fue eliminada.");
      refresh();
    } catch (err) {
      setReviewNotice(err instanceof ApiError ? err.message : "No se pudo eliminar la reseña.");
    }
  };

  // Se pide solo este producto al servidor (ya no se descarga el catálogo).
  const { product: loaded, loading: loadingProduct } = useProduct(productId);
  const product = loaded && loaded.estado !== "eliminado" ? loaded : undefined;

  useEffect(() => {
    if (product) document.title = `${product.name} · MGYJ MARKET`;
  }, [product?.name]);

  useEffect(() => {
    if (product && !viewedRef.current) {
      viewedRef.current = true;
      incrementViews(product.id);
    }
  }, [product?.id]);

  if (!product && loadingProduct) {
    return (
      <div className="size-full bg-background flex items-center justify-center">
        <p className="text-sm text-muted-foreground">Cargando producto...</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="size-full bg-background flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-foreground mb-4">Producto no encontrado</h2>
          <button
            onClick={() => onNavigate("dashboard")}
            className="px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl"
          >
            Volver al catálogo
          </button>
        </div>
      </div>
    );
  }

  const canReview = !!currentUser && puedeOpinar && currentUser.id !== product.sellerId;
  // Comprador que aún no ha comprado este producto: se le explica en vez de
  // mostrarle un formulario que el servidor rechazaría.
  const mostrarAvisoCompra = !!currentUser && !isVisitor && !puedeOpinar && currentUser.id !== product.sellerId && currentUser.rol !== "vendedor";

  const hasReviewed =
    currentUser &&
    product.reviews.some((r) => r.userId === currentUser.id);

  const avgRating =
    product.reviews.length > 0
      ? product.reviews.reduce((s, r) => s + r.rating, 0) / product.reviews.length
      : 0;

  // Talla/color: hay que elegir la combinación; cada una tiene su stock.
  const variantes = product.variants && product.variants.items.length ? product.variants : null;
  const valores1 = variantes ? [...new Set(variantes.items.map((v) => v.value1))] : [];
  const valores2 = variantes?.label2 ? [...new Set(variantes.items.filter((v) => !sel1 || v.value1 === sel1).map((v) => v.value2))] : [];
  const elegida = variantes ? variantes.items.find((v) => v.value1 === sel1 && (!variantes.label2 || v.value2 === sel2)) ?? null : null;
  const faltaElegir = !!variantes && !elegida;

  const inCart = cartItems.find((i) => i.id === product.id && (i.variantId || 0) === (elegida?.id || 0))?.quantity ?? 0;
  const stockTotal = product.stock ?? 0;
  const stock = variantes ? (elegida?.stock ?? 0) : stockTotal;
  const soldOut = stockTotal <= 0;
  const cartIsFull = !soldOut && !faltaElegir && inCart >= stock;

  const cartPayload = () => ({
    id: product.id,
    name: product.name,
    price: product.price,
    image: product.image,
    seller: product.seller,
    stock,
    variantId: elegida?.id ?? 0,
    variantLabel: elegida && variantes
      ? [`${variantes.label1}: ${elegida.value1}`, variantes.label2 ? `${variantes.label2}: ${elegida.value2}` : ""].filter(Boolean).join(" · ")
      : "",
  });

  const handleAddToCart = () => {
    setStockMsg(null);
    if (faltaElegir) { setStockMsg(`Elige ${[variantes!.label1, variantes!.label2].filter(Boolean).join(" y ").toLowerCase()}.`); return; }
    if (stock <= 0) { setStockMsg("Esa combinación está agotada. Elige otra."); return; }
    if (!addItem(cartPayload())) {
      setStockMsg(`Ya tienes en tu carrito todas las unidades disponibles (${stock}).`);
      return;
    }
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2500);
  };

  const handleBuyNow = () => {
    // Si ya está en el carrito no se suma otra unidad: solo se va a pagar.
    if (faltaElegir || stock <= 0) { handleAddToCart(); return; }
    if (inCart === 0 && !addItem(cartPayload())) return;
    onNavigate("checkout");
  };

  const handleContactSeller = () => {
    onNavigate(`mensajes-producto-${product.id}`);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError("");

    if (!currentUser) return;
    if (reviewRating === 0) {
      setReviewError("Selecciona una calificación antes de enviar.");
      return;
    }
    if (!reviewComment.trim()) {
      setReviewError("Escribe un comentario para tu reseña.");
      return;
    }

    // El servidor decide si se puede reseñar (solo quien compró el
    // producto); si no, se muestra su mensaje.
    try {
      await addReview(product.id, {
        userEmail: "",
        userName: currentUser.nombre,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "No se pudo guardar tu reseña.");
      return;
    }

    setReviewRating(0);
    setReviewComment("");
    setReviewSuccess(true);
    setTimeout(() => setReviewSuccess(false), 3000);
  };

  const displayImages = product.images.length > 0 ? product.images : [product.image];

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-4 mb-6">
          <button aria-label="Volver"
            onClick={() => onNavigate("dashboard")}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-foreground truncate">{product.name}</h1>
            <p className="text-sm text-muted-foreground">
              {product.published} · {product.views} vistas
            </p>
          </div>
          <button
            type="button"
            onClick={() => (canFavorite ? toggleFavorite(product.id) : onNavigate("login"))}
            aria-pressed={isFavorite(product.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-colors flex-shrink-0 ${
              isFavorite(product.id) ? "border-red-200 bg-red-50 text-red-600" : "border-border bg-white text-[#1a2e5a] hover:bg-[#1a2e5a]/5"
            }`}
          >
            <Heart className={`w-4 h-4 ${isFavorite(product.id) ? "fill-red-500 text-red-500" : ""}`} aria-hidden="true" />
            <span className="hidden sm:inline">{isFavorite(product.id) ? "En favoritos" : "Guardar"}</span>
            <span className="sm:hidden sr-only">{isFavorite(product.id) ? "Quitar de favoritos" : "Guardar en favoritos"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Galería */}
          <div>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="bg-white rounded-2xl shadow-lg overflow-hidden mb-4"
            >
              <div className="aspect-square bg-muted">
                <img
                  src={displayImages[selectedImage]}
                  alt={product.name}
                  className="w-full h-full object-cover"
                />
              </div>
            </motion.div>

            {displayImages.length > 1 && (
              <div className="grid grid-cols-4 gap-2">
                {displayImages.map((img, index) => (
                  <button
                    key={index}
                    onClick={() => setSelectedImage(index)}
                    className={`aspect-square bg-white rounded-lg overflow-hidden border-2 transition-all ${
                      selectedImage === index
                        ? "border-[#1a2e5a] shadow-md"
                        : "border-border hover:border-[#1a2e5a]/40"
                    }`}
                  >
                    <img
                      src={img}
                      alt={`Vista ${index + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info */}
          <div className="space-y-5">
            {/* Precio y acciones */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-2xl shadow-lg p-6 border border-border"
            >
              <div className="flex items-start justify-between mb-2">
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">
                    Precio
                  </p>
                  <p className="text-3xl font-bold text-[#1a2e5a]">
                    ${product.price.toLocaleString("es-CO")}
                    <span className="text-sm font-normal text-muted-foreground ml-1">
                      COP
                    </span>
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-medium ${
                    product.estado === "activo" && !soldOut
                      ? "bg-green-100 text-green-700"
                      : soldOut && product.estado === "activo"
                        ? "bg-red-100 text-red-700"
                        : "bg-yellow-100 text-yellow-700"
                  }`}
                >
                  {product.estado !== "activo" ? "Pausado" : soldOut ? "Agotado" : "Disponible"}
                </span>
              </div>

              {product.estado === "activo" && (
                <p className={`text-sm mb-3 ${soldOut ? "text-red-600" : "text-muted-foreground"}`}>
                  {soldOut
                    ? "Sin unidades disponibles por ahora"
                    : variantes
                      ? elegida
                        ? (elegida.stock > 0 ? `${elegida.stock} ${elegida.stock === 1 ? "unidad disponible" : "unidades disponibles"} en esta opción` : "Esta opción está agotada")
                        : `Elige ${[variantes.label1, variantes.label2].filter(Boolean).join(" y ").toLowerCase()}`
                      : `${stock} ${stock === 1 ? "unidad disponible" : "unidades disponibles"}`}
                </p>
              )}

              {variantes && product.estado === "activo" && !soldOut && (
                <div className="space-y-3 mb-4">
                  <SelectorVariante
                    titulo={variantes.label1}
                    opciones={valores1}
                    valor={sel1}
                    agotada={(v) => !variantes.items.some((x) => x.value1 === v && x.stock > 0)}
                    onElegir={(v) => { setSel1(v); setStockMsg(null); if (variantes.label2 && !variantes.items.some((x) => x.value1 === v && x.value2 === sel2)) setSel2(""); }}
                  />
                  {variantes.label2 && (
                    <SelectorVariante
                      titulo={variantes.label2}
                      opciones={valores2}
                      valor={sel2}
                      agotada={(v) => !variantes.items.some((x) => (!sel1 || x.value1 === sel1) && x.value2 === v && x.stock > 0)}
                      onElegir={(v) => { setSel2(v); setStockMsg(null); }}
                    />
                  )}
                </div>
              )}

              {product.reviews.length > 0 && (
                <div className="flex items-center gap-2 mb-4">
                  <StarRating value={Math.round(avgRating)} readonly />
                  <span className="text-sm text-muted-foreground">
                    {avgRating.toFixed(1)} ({product.reviews.length} reseña
                    {product.reviews.length !== 1 ? "s" : ""})
                  </span>
                </div>
              )}

              <div className="space-y-3 mt-4">
                {isVisitor ? (
                  <motion.button
                    onClick={() => onNavigate("login")}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg hover:shadow-xl transition-all"
                  >
                    <Zap className="w-5 h-5" />
                    Inicia sesión para comprar
                  </motion.button>
                ) : currentUser?.id === product.sellerId ? (
                  <div className="py-3 text-center text-sm text-muted-foreground bg-muted rounded-xl">
                    Este es tu producto
                  </div>
                ) : isVendor ? (
                  <motion.button
                    onClick={handleContactSeller}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg hover:shadow-xl transition-all"
                  >
                    <MessageCircle className="w-5 h-5" />
                    Contactar al vendedor
                  </motion.button>
                ) : soldOut ? (
                  <>
                    <div className="py-3 text-center text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
                      Producto agotado
                    </div>
                    <motion.button
                      onClick={handleContactSeller}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg hover:shadow-xl transition-all"
                    >
                      <MessageCircle className="w-5 h-5" />
                      Preguntar al vendedor
                    </motion.button>
                  </>
                ) : (
                  <>
                    {stockMsg && (
                      <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2 text-center">{stockMsg}</p>
                    )}
                    <motion.button
                      onClick={handleBuyNow}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg hover:shadow-xl transition-all"
                    >
                      <Zap className="w-5 h-5" />
                      Comprar ahora
                    </motion.button>

                    <motion.button
                      onClick={handleAddToCart}
                      disabled={cartIsFull}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className={`w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl border-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                        addedToCart
                          ? "border-[#2d7a3a] bg-green-50 text-[#2d7a3a]"
                          : "border-[#1a2e5a] text-[#1a2e5a] hover:bg-blue-50"
                      }`}
                    >
                      {addedToCart ? (
                        <>
                          <CheckCircle className="w-5 h-5" />
                          Agregado al carrito
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="w-5 h-5" />
                          Agregar al carrito
                        </>
                      )}
                    </motion.button>

                    <motion.button
                      onClick={handleContactSeller}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl shadow-lg hover:shadow-xl transition-all"
                    >
                      <MessageCircle className="w-5 h-5" />
                      Contactar al vendedor
                    </motion.button>
                  </>
                )}
              </div>
            </motion.div>

            {/* Vendedor */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="bg-white rounded-2xl shadow-lg p-6 border border-border"
            >
              <h3 className="text-foreground mb-4">Vendedor</h3>
              <div className="flex items-center gap-4 mb-3">
                <button
                  onClick={() => onNavigate(`vendedor-${product.sellerId}`)}
                  aria-label={`Ver perfil de ${product.sellerInfo.name}`}
                  className="w-14 h-14 rounded-full overflow-hidden flex-shrink-0 hover:scale-105 transition-transform bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] flex items-center justify-center text-white"
                >
                  {product.sellerInfo.avatar ? (
                    <img src={product.sellerInfo.avatar} alt={product.sellerInfo.name} className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-7 h-7" />
                  )}
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onNavigate(`vendedor-${product.sellerId}`)}
                      className="font-medium text-foreground hover:text-[#1a2e5a] transition-colors text-left"
                    >
                      {product.sellerInfo.name}
                    </button>
                    {product.sellerInfo.isCompany && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-100 text-blue-700 text-[10px] font-semibold rounded-full border border-blue-200">
                        <Building2 className="w-2.5 h-2.5" /> Empresa
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
                <MapPin className="w-4 h-4 flex-shrink-0" />
                <span>{product.location}</span>
              </div>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onNavigate(`vendedor-${product.sellerId}`)}
                className="w-full py-2 border-2 border-[#1a2e5a] text-[#1a2e5a] rounded-xl hover:bg-[#1a2e5a]/6 transition-colors text-sm font-medium"
              >
                Ver perfil del vendedor
              </motion.button>
            </motion.div>

            {/* Especificaciones */}
            {product.specifications.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="bg-white rounded-2xl shadow-lg p-6 border border-border"
              >
                <h3 className="text-foreground mb-4">Especificaciones</h3>
                <EspecificacionesGrid specs={product.specifications} />
              </motion.div>
            )}
          </div>
        </div>

        {/* Descripción */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="mt-8 bg-white rounded-2xl shadow-lg p-6 border border-border"
        >
          <h3 className="text-foreground mb-4">Descripción</h3>
          <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
            {product.description}
          </p>

          <div className="mt-6 flex items-start gap-3 p-4 bg-[#2d7a3a]/5 border border-[#2d7a3a]/20 rounded-xl">
            <Shield className="w-5 h-5 text-[#2d7a3a] flex-shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-[#1a2e5a] mb-0.5">Compra protegida</p>
              <p className="text-xs text-[#1a2e5a]">
                Tu compra está protegida. Recibirás el producto o te devolvemos tu dinero.
              </p>
            </div>
          </div>
        </motion.div>

        {/* Preguntas públicas al vendedor */}
        <div className="mt-6">
          <PreguntasProducto
            productId={product.id}
            sellerId={product.sellerId}
            currentUserId={isVisitor ? undefined : currentUser?.id}
            isAdmin={currentUser?.rol === "admin"}
            onLogin={() => onNavigate("login")}
          />
        </div>

        {/* Reseñas */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="mt-8 bg-white rounded-2xl shadow-lg p-6 border border-border"
        >
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-foreground">
              Reseñas ({product.reviews.length})
            </h3>
            {product.reviews.length > 0 && (
              <div className="flex items-center gap-2">
                <StarRating value={Math.round(avgRating)} readonly />
                <span className="text-sm font-medium">{avgRating.toFixed(1)}</span>
              </div>
            )}
          </div>

          {/* Lista de reseñas */}
          {product.reviews.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-6">
              Este producto aún no tiene reseñas. ¡Sé el primero en opinar!
            </p>
          ) : (
            <div className="space-y-4 mb-6">
              {product.reviews.map((review) => (
                <div key={review.id} className="p-4 bg-muted/40 rounded-xl">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] rounded-full flex items-center justify-center text-white text-xs font-bold">
                        {review.userName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{review.userName}</p>
                        <p className="text-xs text-muted-foreground">{review.date}</p>
                      </div>
                    </div>
                    <StarRating value={review.rating} readonly />
                  </div>
                  <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                    {review.comment}
                  </p>
                  {currentUser && (
                    <div className="mt-2 flex justify-end">
                      {review.userId === currentUser.id ? (
                        <button type="button" onClick={() => deleteMyReview(review.id)}
                          className="text-xs text-red-600 hover:underline underline-offset-2">
                          Eliminar mi reseña
                        </button>
                      ) : (
                        <button type="button" onClick={() => reportReview(review.id)}
                          className="text-xs text-muted-foreground hover:text-foreground hover:underline underline-offset-2"
                          aria-label={`Reportar la reseña de ${review.userName}`}>
                          Reportar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {reviewNotice && (
                <p role="status" className="text-sm text-[#1a2e5a] bg-[#1a2e5a]/5 rounded-lg p-3">{reviewNotice}</p>
              )}
            </div>
          )}

          {/* Formulario de reseña */}
          {mostrarAvisoCompra && (
            <p className="mt-4 pt-4 border-t border-border text-sm text-muted-foreground">
              Podrás dejar tu reseña cuando compres este producto.
            </p>
          )}

          {canReview && !hasReviewed && (
            <form onSubmit={handleSubmitReview} className="border-t border-border pt-6">
              <h4 className="text-foreground mb-4">Deja tu reseña</h4>

              {reviewError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
                  {reviewError}
                </div>
              )}

              {reviewSuccess && (
                <div className="mb-4 p-3 bg-green-50 border border-green-200 text-green-700 rounded-lg text-sm flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" />
                  Reseña publicada exitosamente.
                </div>
              )}

              <div className="mb-4">
                <p className="text-sm text-muted-foreground mb-2">Calificación *</p>
                <StarRating value={reviewRating} onChange={setReviewRating} />
              </div>

              <div className="mb-4">
                <label className="block text-sm text-muted-foreground mb-2">
                  Comentario *
                </label>
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  rows={3}
                  placeholder="Comparte tu experiencia con este producto..."
                  className="w-full px-4 py-3 bg-muted rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 resize-none text-sm"
                />
              </div>

              <motion.button
                type="submit"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-xl text-sm shadow hover:shadow-md transition-all"
              >
                <Send className="w-4 h-4" />
                Publicar reseña
              </motion.button>
            </form>
          )}

          {hasReviewed && (
            <div className="border-t border-border pt-6 flex items-center gap-2 text-sm text-[#2d7a3a]">
              <CheckCircle className="w-4 h-4" />
              Ya dejaste tu reseña para este producto.
            </div>
          )}

          {currentUser && currentUser.rol === "vendedor" && (
            <div className="border-t border-border pt-6 text-sm text-muted-foreground">
              Solo compradores y administradores pueden dejar reseñas.
            </div>
          )}

          {!currentUser && (
            <div className="border-t border-border pt-6 text-sm text-muted-foreground">
              <button
                onClick={() => onNavigate("login")}
                className="text-[#1a2e5a] hover:underline"
              >
                Inicia sesión
              </button>{" "}
              para dejar una reseña.
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
