import { motion } from "motion/react";
import { ArrowLeft, Users, Package, BarChart3, Ban, Trash2, FileText, Edit2, CheckCircle, RefreshCw, ShoppingBag, MessageSquare, Percent, AlertTriangle, Star, IdCard, Undo2, Ticket, ScrollText, Wallet } from "lucide-react";
import { useState, useEffect } from "react";
import { api, ApiError } from "../../lib/api";
import { useProducts } from "../context/ProductContext";
import { BarraPagina } from "./BarraPagina";
import { AdminVerificaciones } from "./AdminVerificaciones";
import { AdminDevoluciones } from "./AdminDevoluciones";
import { AdminRetiros } from "./AdminRetiros";
import { AdminCupones } from "./AdminCupones";
import { AdminRegistro } from "./AdminRegistro";
import { ExportarVentas } from "./ExportarVentas";
import { datosPendientes, camposPendientes } from "../legal/negocio";

interface AdminProps {
  onNavigate: (view: string) => void;
}

interface UsuarioAdmin {
  id: string;
  nombre: string;
  email: string;
  phone: string;
  role: "comprador" | "vendedor" | "admin";
  is_active: boolean;
  created_at: string;
  productos_count?: number;
}

interface ProductoAdmin {
  id: number;
  name: string;
  price: number;
  estado: string;
  location: string;
  created_at: string;
  seller_name: string;
  seller_email: string;
  category_name: string;
  views: number;
}

interface Stats {
  total_users: number;
  active_products: number;
  total_purchases: number;
  total_conversations: number;
  total_messages: number;
  total_sales: number;
}

interface CommissionSettings {
  commissionPercent: number;
  maxCommissionPercent: number;
  history: { percent: number; changedBy: string | null; changedAt: string }[];
}

interface FinanceOverview {
  buyerPayments: { count: number; total: number };
  sales: { gross: number; platformCommission: number; sellersNet: number };
  sellerBalances: { available: number; pending: number; processing: number; withdrawn: number };
}

interface WebhookEvent {
  id: number;
  provider: string;
  event: string;
  objectId: string | null;
  objectStatus: string | null;
  status: string;
  attempts: number;
  error: string | null;
  receivedAt: string;
}

interface ClaimAdmin {
  id: number;
  orderId: number;
  reasonLabel: string;
  description: string;
  status: "OPEN" | "RESOLVED_SELLER" | "RESOLVED_REFUND" | "CANCELLED";
  resolutionNote: string | null;
  refundReference: string | null;
  createdAt: string;
  buyerEmail: string;
  sellerEmails: string;
  itemsText: string;
  orderTotal: number;
}

const CLAIM_STATUS_LABEL: Record<ClaimAdmin["status"], { text: string; cls: string }> = {
  OPEN: { text: "Abierto", cls: "bg-orange-100 text-orange-700" },
  RESOLVED_SELLER: { text: "A favor del vendedor", cls: "bg-blue-100 text-blue-700" },
  RESOLVED_REFUND: { text: "Reembolsado", cls: "bg-purple-100 text-purple-700" },
  CANCELLED: { text: "Retirado", cls: "bg-muted text-muted-foreground" },
};

const cop = (n: number) => `$${Number(n || 0).toLocaleString("es-CO")}`;

export function Admin({ onNavigate }: AdminProps) {
  const { refresh: refreshCatalog } = useProducts();
  const [activeTab, setActiveTab] = useState<"usuarios" | "productos" | "estadisticas" | "finanzas" | "reclamos" | "resenas" | "verificaciones" | "devoluciones" | "retiros" | "cupones" | "registro">("usuarios");

  // ── Moderación de reseñas ──
  interface ReviewAdmin {
    id: number; productId: number; productName: string; authorName: string; authorEmail: string;
    rating: number | null; comment: string; createdAt: string; reports: number; reasons: string;
  }
  const [reviews, setReviews] = useState<ReviewAdmin[]>([]);
  const [reviewFilter, setReviewFilter] = useState<"reported" | "all">("reported");
  const [reviewMsg, setReviewMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [reviewBusy, setReviewBusy] = useState<number | null>(null);
  const loadReviews = async (filter = reviewFilter) => {
    try {
      const data = await api.get<{ reviews: ReviewAdmin[] }>(`/admin/reviews?filter=${filter}`);
      setReviews(data.reviews);
    } catch (err) {
      setReviewMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudieron cargar las reseñas." });
    }
  };
  useEffect(() => { loadReviews(reviewFilter); }, [reviewFilter]);
  const removeReview = async (id: number) => {
    const reason = window.prompt("Motivo para retirar la reseña (se le enviará al autor):", "Reseña falsa o que incumple las condiciones de uso");
    if (reason === null) return;
    setReviewBusy(id);
    setReviewMsg(null);
    try {
      await api.delete(`/admin/reviews/${id}`, { reason });
      setReviewMsg({ ok: true, text: "Reseña retirada. Quedó registrada la moderación." });
      await loadReviews();
      refreshCatalog();
    } catch (err) {
      setReviewMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudo retirar la reseña." });
    }
    setReviewBusy(null);
  };
  const [claims, setClaims] = useState<ClaimAdmin[]>([]);
  const [claimNote, setClaimNote] = useState<Record<number, string>>({});
  const [claimRefundRef, setClaimRefundRef] = useState<Record<number, string>>({});
  const [claimBusy, setClaimBusy] = useState<number | null>(null);
  const [claimMsg, setClaimMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadClaims = async () => {
    try {
      const data = await api.get<{ claims: ClaimAdmin[] }>("/admin/claims");
      setClaims(data.claims);
    } catch (err) {
      setClaimMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudieron cargar los reclamos." });
    }
  };

  // SELLER: se libera el dinero al vendedor. REFUND: se reversa la venta
  // (el admin ya devolvió el dinero al comprador y anota el comprobante).
  const resolveClaim = async (id: number, decision: "SELLER" | "REFUND") => {
    setClaimBusy(id);
    setClaimMsg(null);
    try {
      await api.patch(`/admin/claims/${id}`, { decision, note: claimNote[id] || "", refundReference: claimRefundRef[id] || "" });
      setClaimMsg({ ok: true, text: decision === "SELLER" ? "Reclamo cerrado: se liberó el dinero al vendedor." : "Reclamo cerrado: la venta se reversó." });
      await loadClaims();
    } catch (err) {
      setClaimMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudo resolver el reclamo." });
    }
    setClaimBusy(null);
  };
  const [commission, setCommission] = useState<CommissionSettings | null>(null);
  const [financeData, setFinanceData] = useState<FinanceOverview | null>(null);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEvent[]>([]);
  const [commissionInput, setCommissionInput] = useState("");
  const [savingCommission, setSavingCommission] = useState(false);
  const [commissionMsg, setCommissionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadFinance = async () => {
    try {
      const [settings, fin, ev] = await Promise.all([
        api.get<CommissionSettings>("/admin/settings"),
        api.get<FinanceOverview>("/admin/finance"),
        api.get<{ events: WebhookEvent[] }>("/admin/webhook-events?limit=30"),
      ]);
      setCommission(settings);
      setCommissionInput(String(settings.commissionPercent));
      setFinanceData(fin);
      setWebhookEvents(ev.events);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "No se pudieron cargar las finanzas.");
    }
  };

  const handleSaveCommission = async () => {
    setSavingCommission(true);
    setCommissionMsg(null);
    try {
      // El backend valida el rango y guarda quién hizo el cambio.
      const updated = await api.put<CommissionSettings>("/admin/settings/commission", { percent: commissionInput.replace(",", ".") });
      setCommission(updated);
      setCommissionInput(String(updated.commissionPercent));
      setCommissionMsg({ ok: true, text: `Comisión actualizada a ${updated.commissionPercent}%. Aplica a las ventas nuevas.` });
    } catch (err) {
      setCommissionMsg({ ok: false, text: err instanceof ApiError ? err.message : "No se pudo guardar la comisión." });
    }
    setSavingCommission(false);
  };
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [productos, setProductos] = useState<ProductoAdmin[]>([]);
  const [stats, setStats] = useState<Stats>({ total_users: 0, active_products: 0, total_purchases: 0, total_conversations: 0, total_messages: 0, total_sales: 0 });
  const [loading, setLoading] = useState(true);
  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [tempRole, setTempRole] = useState<string>("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [confirmBlockId, setConfirmBlockId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [need2fa, setNeed2fa] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const { usuarios: fetchedUsuarios, productos: fetchedProductos, stats: fetchedStats } =
        await api.get<{ usuarios: UsuarioAdmin[]; productos: ProductoAdmin[]; stats: Stats }>("/admin/overview");
      setUsuarios(fetchedUsuarios);
      setProductos(fetchedProductos);
      setStats(fetchedStats);
    } catch (err) {
      if (err instanceof ApiError && err.code === "2FA_REQUIRED") setNeed2fa(true);
      setErrorMsg(err instanceof ApiError ? err.message : "No se pudieron cargar los datos de administración.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); loadFinance(); loadClaims(); }, []);

  const handleToggleBlock = async (userId: string, currentActive: boolean) => {
    setConfirmBlockId(null);
    setUsuarios((prev) => prev.map((u) => u.id === userId ? { ...u, is_active: !currentActive } : u));
    try {
      await api.patch(`/admin/users/${userId}/active`, { isActive: !currentActive });
    } catch {
      setUsuarios((prev) => prev.map((u) => u.id === userId ? { ...u, is_active: currentActive } : u));
    }
  };

  const handleSaveRole = async (userId: string) => {
    const prevRole = usuarios.find((u) => u.id === userId)?.role;
    // Optimista
    setUsuarios((prev) => prev.map((u) => u.id === userId ? { ...u, role: tempRole as UsuarioAdmin["role"] } : u));
    setEditingUser(null);
    try {
      await api.patch(`/admin/users/${userId}/role`, { role: tempRole });
    } catch (err) {
      // Revertir
      setUsuarios((prev) => prev.map((u) => u.id === userId ? { ...u, role: prevRole! } : u));
      const message = err instanceof ApiError ? err.message : "Error desconocido";
      alert(`Error al cambiar rol: ${message}`);
    }
  };

  const handleDeleteProduct = async (productId: number) => {
    setConfirmDeleteId(null);
    setErrorMsg(null);
    // Optimista
    const prevProductos = productos;
    setProductos((prev) => prev.filter((p) => p.id !== productId));
    setStats((s) => ({ ...s, active_products: Math.max(0, s.active_products - 1) }));

    try {
      await api.delete(`/admin/products/${productId}`);
      // Refrescar el catálogo global para que desaparezca del Dashboard también
      refreshCatalog();
    } catch (err) {
      setProductos(prevProductos);
      setStats((s) => ({ ...s, active_products: s.active_products + 1 }));
      const message = err instanceof ApiError ? err.message : "Error desconocido";
      setErrorMsg(`Error al eliminar el producto: ${message}`);
    }
  };

  const tabClass = (tab: string) =>
    `px-4 py-2 rounded-lg whitespace-nowrap transition-all text-sm font-medium ${
      activeTab === tab ? "bg-[#1a2e5a] text-white shadow-md" : "bg-white hover:bg-muted border border-border"
    }`;

  if (need2fa) {
    return (
      <div className="size-full bg-[#f6f7fb] overflow-auto">
        <main className="max-w-xl mx-auto px-4 py-16 text-center">
          <div className="bg-white rounded-2xl shadow-sm border border-amber-300 p-8">
            <h1 className="text-foreground mb-3">Activa la verificación en dos pasos</h1>
            <p className="text-sm text-muted-foreground mb-6">
              Por seguridad, el panel de administración solo se abre con la verificación en dos pasos activa.
              Actívala en tu perfil con una app como Google Authenticator; toma un minuto.
            </p>
            <button onClick={() => onNavigate("perfil")} className="px-5 py-3 rounded-xl bg-[#1a2e5a] text-white hover:bg-[#243d75]">Ir a mi perfil</button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <button aria-label="Volver" onClick={() => onNavigate("dashboard")} className="p-2 hover:bg-muted rounded-lg transition-colors">
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h1 className="text-foreground text-xl font-bold">Panel de administración</h1>
              <p className="text-sm text-muted-foreground">MGYJ MARKET</p>
            </div>
          </div>
          <button onClick={() => { loadData(); loadFinance(); }} className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg hover:bg-muted transition-colors text-sm">
            <RefreshCw className="w-4 h-4" />
            Actualizar
          </button>
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start justify-between gap-3">
            <p className="text-sm text-red-700">{errorMsg}</p>
            <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-red-600 flex-shrink-0 text-lg leading-none">✕</button>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { icon: <Users className="w-6 h-6 text-blue-600" />, label: "Usuarios", value: stats.total_users, color: "blue" },
            { icon: <Package className="w-6 h-6 text-green-600" />, label: "Productos activos", value: stats.active_products, color: "green" },
            { icon: <ShoppingBag className="w-6 h-6 text-purple-600" />, label: "Compras", value: stats.total_purchases, color: "purple" },
            { icon: <MessageSquare className="w-6 h-6 text-orange-600" />, label: "Conversaciones", value: stats.total_conversations, color: "orange" },
          ].map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              className="bg-white rounded-xl p-5 border border-border"
            >
              <div className="mb-2">{stat.icon}</div>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="text-2xl font-bold text-foreground">{loading ? "..." : stat.value}</p>
            </motion.div>
          ))}
        </div>

        {/* Ventas totales */}
        <div className="bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] rounded-xl p-5 mb-8 text-white flex items-center justify-between">
          <div>
            <p className="text-sm opacity-80">Ventas totales del sistema</p>
            <p className="text-3xl font-bold">${loading ? "..." : stats.total_sales.toLocaleString("es-CO")} COP</p>
          </div>
          <BarChart3 className="w-12 h-12 opacity-40" />
        </div>

        {datosPendientes && (
          <div role="alert" className="mb-6 p-4 rounded-2xl border border-amber-300 bg-amber-50 text-amber-900 text-sm">
            <strong>Faltan datos del negocio:</strong> {camposPendientes.join(", ")}. La ley (Ley 1480, art. 50) exige mostrarlos
            en la tienda; mientras tanto no se muestran a los clientes. Complétalos en{" "}
            <code className="bg-amber-100 px-1 rounded">figma_frontend/src/app/legal/negocio.ts</code>.
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          <button onClick={() => setActiveTab("usuarios")} className={tabClass("usuarios")}>
            <span className="flex items-center gap-2"><Users className="w-4 h-4" /> Usuarios ({stats.total_users})</span>
          </button>
          <button onClick={() => setActiveTab("productos")} className={tabClass("productos")}>
            <span className="flex items-center gap-2"><Package className="w-4 h-4" /> Productos ({stats.active_products})</span>
          </button>
          <button onClick={() => setActiveTab("estadisticas")} className={tabClass("estadisticas")}>
            <span className="flex items-center gap-2"><BarChart3 className="w-4 h-4" /> Estadísticas</span>
          </button>
          <button onClick={() => setActiveTab("finanzas")} className={tabClass("finanzas")}>
            <span className="flex items-center gap-2"><Percent className="w-4 h-4" /> Finanzas y comisión</span>
          </button>
          <button onClick={() => setActiveTab("reclamos")} className={tabClass("reclamos")}>
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> Reclamos ({claims.filter((c) => c.status === "OPEN").length})
            </span>
          </button>
          <button onClick={() => setActiveTab("cupones")} className={tabClass("cupones")}>
            <span className="flex items-center gap-2">
              <Ticket className="w-4 h-4" /> Cupones
            </span>
          </button>
          <button onClick={() => setActiveTab("retiros")} className={tabClass("retiros")}>
            <span className="flex items-center gap-2">
              <Wallet className="w-4 h-4" /> Retiros
            </span>
          </button>
          <button onClick={() => setActiveTab("devoluciones")} className={tabClass("devoluciones")}>
            <span className="flex items-center gap-2">
              <Undo2 className="w-4 h-4" /> Devoluciones
            </span>
          </button>
          <button onClick={() => setActiveTab("verificaciones")} className={tabClass("verificaciones")}>
            <span className="flex items-center gap-2">
              <IdCard className="w-4 h-4" /> Verificaciones
            </span>
          </button>
          <button onClick={() => setActiveTab("resenas")} className={tabClass("resenas")}>
            <span className="flex items-center gap-2">
              <Star className="w-4 h-4" /> Reseñas{reviewFilter === "reported" ? ` reportadas (${reviews.length})` : ""}
            </span>
          </button>
          <button onClick={() => setActiveTab("registro")} className={tabClass("registro")}>
            <span className="flex items-center gap-2">
              <ScrollText className="w-4 h-4" /> Registro
            </span>
          </button>
        </div>

        {/* Contenido */}
        <div className="bg-white rounded-2xl shadow-lg border border-border overflow-hidden">

          {/* USUARIOS */}
          {activeTab === "usuarios" && (
            loading ? (
              <div className="p-12 text-center text-muted-foreground">Cargando usuarios...</div>
            ) : usuarios.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">No hay usuarios registrados aún.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted">
                    <tr>
                      <th className="px-5 py-3 text-left font-medium">Nombre</th>
                      <th className="px-5 py-3 text-left font-medium">Email</th>
                      <th className="px-5 py-3 text-left font-medium">Telefono</th>
                      <th className="px-5 py-3 text-left font-medium">Rol</th>
                      <th className="px-5 py-3 text-left font-medium">Estado</th>
                      <th className="px-5 py-3 text-left font-medium">Productos</th>
                      <th className="px-5 py-3 text-left font-medium">Registro</th>
                      <th className="px-5 py-3 text-left font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usuarios.map((user) => (
                      <tr key={user.id} className="border-t border-border hover:bg-muted/30">
                        <td className="px-5 py-3 font-medium">{user.nombre || "Sin nombre"}</td>
                        <td className="px-5 py-3 text-muted-foreground">{user.email}</td>
                        <td className="px-5 py-3 text-muted-foreground">{user.phone || "—"}</td>
                        <td className="px-5 py-3">
                          {editingUser === user.id ? (
                            <div className="flex items-center gap-1">
                              <select
                                value={tempRole}
                                onChange={(e) => setTempRole(e.target.value)}
                                className="px-2 py-1 text-xs border border-border rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                              >
                                <option value="comprador">Comprador</option>
                                <option value="vendedor">Vendedor</option>
                                <option value="admin">Admin</option>
                              </select>
                              <button onClick={() => handleSaveRole(user.id)} className="p-1 text-green-600 hover:bg-green-50 rounded">
                                <CheckCircle className="w-4 h-4" />
                              </button>
                              <button onClick={() => setEditingUser(null)} className="p-1 text-red-500 hover:bg-red-50 rounded text-xs">✕</button>
                            </div>
                          ) : (
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                              user.role === "admin" ? "bg-purple-100 text-purple-700" :
                              user.role === "vendedor" ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700"
                            }`}>
                              {user.role}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <span className={`px-2 py-1 rounded-full text-xs ${user.is_active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                            {user.is_active ? "Activo" : "Bloqueado"}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-center">{user.productos_count}</td>
                        <td className="px-5 py-3 text-muted-foreground text-xs">
                          {new Date(user.created_at).toLocaleDateString("es-CO")}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex gap-1">
                            <button
                              onClick={() => { setEditingUser(user.id); setTempRole(user.role); }}
                              className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Cambiar rol"
                              aria-label="Cambiar rol"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {confirmBlockId === user.id ? (
                              <>
                                <button
                                  onClick={() => handleToggleBlock(user.id, user.is_active)}
                                  className={`px-2 py-1 text-xs rounded-lg font-medium text-white transition-colors ${user.is_active ? "bg-red-600 hover:bg-red-700" : "bg-green-600 hover:bg-green-700"}`}
                                >
                                  {user.is_active ? "Bloquear" : "Activar"}
                                </button>
                                <button
                                  onClick={() => setConfirmBlockId(null)}
                                  className="px-2 py-1 text-xs bg-muted text-muted-foreground rounded-lg hover:bg-muted/80 transition-colors"
                                >
                                  ✕
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => setConfirmBlockId(user.id)}
                                className={`p-1.5 rounded-lg transition-colors ${user.is_active ? "text-red-600 hover:bg-red-50" : "text-green-600 hover:bg-green-50"}`}
                                title={user.is_active ? "Bloquear usuario" : "Desbloquear usuario"}
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* PRODUCTOS */}
          {activeTab === "productos" && (
            loading ? (
              <div className="p-12 text-center text-muted-foreground">Cargando productos...</div>
            ) : productos.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">No hay productos publicados aún.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted">
                    <tr>
                      <th className="px-5 py-3 text-left font-medium">Producto</th>
                      <th className="px-5 py-3 text-left font-medium">Categoría</th>
                      <th className="px-5 py-3 text-left font-medium">Vendedor</th>
                      <th className="px-5 py-3 text-left font-medium">Precio</th>
                      <th className="px-5 py-3 text-left font-medium">Estado</th>
                      <th className="px-5 py-3 text-left font-medium">Vistas</th>
                      <th className="px-5 py-3 text-left font-medium">Fecha</th>
                      <th className="px-5 py-3 text-left font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productos.map((prod) => (
                      <tr key={prod.id} className="border-t border-border hover:bg-muted/30">
                        <td className="px-5 py-3 font-medium max-w-[180px] truncate">{prod.name}</td>
                        <td className="px-5 py-3 text-muted-foreground">{prod.category_name}</td>
                        <td className="px-5 py-3 text-muted-foreground">{prod.seller_name || prod.seller_email}</td>
                        <td className="px-5 py-3 font-medium">${prod.price.toLocaleString("es-CO")}</td>
                        <td className="px-5 py-3">
                          <span className={`px-2 py-1 rounded-full text-xs ${
                            prod.estado === "activo" ? "bg-green-100 text-green-700" :
                            prod.estado === "pausado" ? "bg-yellow-100 text-yellow-700" : "bg-red-100 text-red-700"
                          }`}>
                            {prod.estado}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-center">{prod.views}</td>
                        <td className="px-5 py-3 text-muted-foreground text-xs">
                          {new Date(prod.created_at).toLocaleDateString("es-CO")}
                        </td>
                        <td className="px-5 py-3">
                          {confirmDeleteId === prod.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDeleteProduct(prod.id)}
                                className="px-2 py-1 text-xs bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium"
                              >
                                Eliminar
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs bg-muted text-muted-foreground rounded-lg hover:bg-muted/80 transition-colors"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteId(prod.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Eliminar producto"
                              aria-label="Eliminar producto"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* ESTADISTICAS */}
          {activeTab === "estadisticas" && (
            <div className="p-8 space-y-6">
              <h3 className="font-semibold text-foreground">Estadísticas del Sistema</h3>

              {[
                { label: "Usuarios registrados", value: stats.total_users, max: Math.max(stats.total_users, 1), color: "bg-blue-500" },
                { label: "Productos activos", value: stats.active_products, max: Math.max(stats.active_products, 1), color: "bg-green-500" },
                { label: "Compras realizadas", value: stats.total_purchases, max: Math.max(stats.total_purchases, 1), color: "bg-purple-500" },
                { label: "Mensajes enviados", value: stats.total_messages, max: Math.max(stats.total_messages, 1), color: "bg-orange-500" },
              ].map((item) => (
                <div key={item.label}>
                  <div className="flex justify-between mb-2 text-sm">
                    <span className="text-foreground">{item.label}</span>
                    <span className="text-muted-foreground font-medium">{loading ? "..." : item.value}</span>
                  </div>
                  <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min((item.value / item.max) * 100, 100)}%` }}
                      transition={{ duration: 1 }}
                      className={`h-full ${item.color} rounded-full`}
                    />
                  </div>
                </div>
              ))}

              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                  <p className="text-xs text-blue-600 font-medium mb-1">Total conversaciones</p>
                  <p className="text-2xl font-bold text-blue-900">{loading ? "..." : stats.total_conversations}</p>
                </div>
                <div className="p-4 bg-green-50 border border-green-200 rounded-xl">
                  <p className="text-xs text-green-700 font-medium mb-1">Ingresos totales</p>
                  <p className="text-2xl font-bold text-green-900">${loading ? "..." : stats.total_sales.toLocaleString("es-CO")} COP</p>
                </div>
              </div>
            </div>
          )}

          {/* FINANZAS */}
          {activeTab === "finanzas" && (
            <div className="p-8 space-y-8">
              {/* Exportar para contabilidad */}
              <div>
                <h3 className="font-semibold text-foreground mb-1">Ventas para contabilidad</h3>
                <p className="text-sm text-muted-foreground mb-3">
                  Todas las ventas y envíos con vendedor, comisión y neto, en un archivo que abre Excel. La descarga queda en el registro.
                </p>
                <ExportarVentas ruta="/admin/sales/export.csv" />
              </div>

              {/* Comisión */}
              <div>
                <h3 className="font-semibold text-foreground mb-1">Comisión de MGYJ MARKET por venta</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Se descuenta de cada venta nueva al aprobarse el pago. Las ventas ya registradas conservan el porcentaje con el que se liquidaron.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={commission?.maxCommissionPercent ?? 30}
                      step="0.01"
                      value={commissionInput}
                      onChange={(e) => setCommissionInput(e.target.value)}
                      aria-label="Comisión por venta (porcentaje)"
                      className="w-32 pl-3 pr-8 py-2 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">%</span>
                  </div>
                  <button
                    onClick={handleSaveCommission}
                    disabled={savingCommission || !commission || commissionInput === String(commission.commissionPercent)}
                    className="px-4 py-2 bg-[#1a2e5a] text-white rounded-lg text-sm font-medium disabled:opacity-50"
                  >
                    {savingCommission ? "Guardando..." : "Guardar comision"}
                  </button>
                  {commission && (
                    <span className="text-sm text-muted-foreground">
                      Vigente: <strong className="text-foreground">{commission.commissionPercent}%</strong> · maximo {commission.maxCommissionPercent}%
                    </span>
                  )}
                </div>
                {commissionMsg && (
                  <p className={`mt-3 text-sm ${commissionMsg.ok ? "text-green-700" : "text-red-700"}`}>{commissionMsg.text}</p>
                )}
                {commission && commission.history.length > 0 && (
                  <div className="mt-4 text-xs text-muted-foreground space-y-1">
                    <p className="font-medium text-foreground">Historial de cambios</p>
                    {commission.history.slice(0, 5).map((h, i) => (
                      <p key={i}>
                        {new Date(h.changedAt).toLocaleString("es-CO")} — {h.percent}% {h.changedBy ? `por ${h.changedBy}` : ""}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Totales */}
              {financeData && (
                <div>
                  <h3 className="font-semibold text-foreground mb-3">Dinero de la plataforma</h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { label: `Pagos aprobados (${financeData.buyerPayments.count})`, value: financeData.buyerPayments.total },
                      { label: "Ventas brutas", value: financeData.sales.gross },
                      { label: "Comision MGYJ", value: financeData.sales.platformCommission },
                      { label: "Neto de vendedores", value: financeData.sales.sellersNet },
                      { label: "Vendedores: pendiente", value: financeData.sellerBalances.pending },
                      { label: "Vendedores: disponible", value: financeData.sellerBalances.available },
                      { label: "Retiros en proceso", value: financeData.sellerBalances.processing },
                      { label: "Ya desembolsado", value: financeData.sellerBalances.withdrawn },
                    ].map((c) => (
                      <div key={c.label} className="p-4 bg-muted/40 border border-border rounded-xl">
                        <p className="text-xs text-muted-foreground mb-1">{c.label}</p>
                        <p className="font-semibold text-foreground">{cop(c.value)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Webhooks */}
              <div>
                <h3 className="font-semibold text-foreground mb-3">Últimos eventos de Wompi (webhooks)</h3>
                {webhookEvents.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aun no ha llegado ningun evento con firma valida.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted">
                        <tr>
                          <th className="px-4 py-2 text-left font-medium">Recibido</th>
                          <th className="px-4 py-2 text-left font-medium">Origen</th>
                          <th className="px-4 py-2 text-left font-medium">Evento</th>
                          <th className="px-4 py-2 text-left font-medium">Estado en Wompi</th>
                          <th className="px-4 py-2 text-left font-medium">Resultado</th>
                          <th className="px-4 py-2 text-left font-medium">Intentos</th>
                        </tr>
                      </thead>
                      <tbody>
                        {webhookEvents.map((ev) => (
                          <tr key={ev.id} className="border-t border-border">
                            <td className="px-4 py-2 text-xs text-muted-foreground">{new Date(ev.receivedAt).toLocaleString("es-CO")}</td>
                            <td className="px-4 py-2">{ev.provider === "WOMPI_PAYOUTS" ? "Retiros" : "Pagos"}</td>
                            <td className="px-4 py-2 text-muted-foreground">{ev.event}</td>
                            <td className="px-4 py-2">{ev.objectStatus || "—"}</td>
                            <td className="px-4 py-2" title={ev.error || ""}>
                              <span className={`px-2 py-1 rounded-full text-xs ${
                                ev.status === "PROCESSED" ? "bg-green-100 text-green-700" :
                                ev.status === "FAILED" ? "bg-red-100 text-red-700" : "bg-yellow-100 text-yellow-700"
                              }`}>
                                {ev.status}
                              </span>
                            </td>
                            <td className="px-4 py-2 text-center">{ev.attempts}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* RECLAMOS */}
          {activeTab === "reclamos" && (
            <div className="p-6 space-y-4">
              <div>
                <h3 className="font-semibold text-foreground mb-1">Reclamos de compradores</h3>
                <p className="text-sm text-muted-foreground">
                  Mientras un reclamo está abierto, el dinero de esa venta no se libera al vendedor. Si das la razón al comprador,
                  primero devuélvele el dinero (transferencia o anulación en el panel de Wompi) y anota el comprobante.
                </p>
              </div>
              {claimMsg && (
                <p className={`text-sm ${claimMsg.ok ? "text-green-700" : "text-red-700"}`}>{claimMsg.text}</p>
              )}
              {claims.length === 0 ? (
                <p className="text-sm text-muted-foreground">No hay reclamos.</p>
              ) : (
                claims.map((c) => (
                  <div key={c.id} className="border border-border rounded-xl p-4">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <p className="font-medium text-foreground">Pedido #{c.orderId} · {c.reasonLabel}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(String(c.createdAt).replace(" ", "T")).toLocaleString("es-CO")} · Comprador {c.buyerEmail} · Vendedor {c.sellerEmails}
                        </p>
                      </div>
                      <span className={`px-2 py-1 rounded-full text-xs font-medium flex-shrink-0 ${CLAIM_STATUS_LABEL[c.status].cls}`}>
                        {CLAIM_STATUS_LABEL[c.status].text}
                      </span>
                    </div>
                    <p className="text-sm text-foreground mb-1">{c.itemsText} · Total pagado {cop(c.orderTotal)} COP</p>
                    <p className="text-sm text-muted-foreground bg-muted rounded-lg p-3 mb-3">{c.description}</p>
                    {c.status === "OPEN" ? (
                      <div className="space-y-2">
                        <input
                          value={claimNote[c.id] || ""}
                          onChange={(e) => setClaimNote((p) => ({ ...p, [c.id]: e.target.value }))}
                          placeholder="Nota de la decisión (la verán comprador y vendedor)"
                          className="w-full px-3 py-2 text-sm bg-muted rounded-lg border border-border"
                        />
                        <input
                          value={claimRefundRef[c.id] || ""}
                          onChange={(e) => setClaimRefundRef((p) => ({ ...p, [c.id]: e.target.value }))}
                          placeholder="Comprobante de la devolución (obligatorio para reembolsar)"
                          className="w-full px-3 py-2 text-sm bg-muted rounded-lg border border-border"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => resolveClaim(c.id, "SELLER")}
                            disabled={claimBusy === c.id}
                            className="px-4 py-2 text-sm bg-[#1a2e5a] text-white rounded-lg disabled:opacity-50"
                          >
                            A favor del vendedor (liberar dinero)
                          </button>
                          <button
                            onClick={() => resolveClaim(c.id, "REFUND")}
                            disabled={claimBusy === c.id || !(claimRefundRef[c.id] || "").trim()}
                            className="px-4 py-2 text-sm bg-purple-600 text-white rounded-lg disabled:opacity-50"
                          >
                            A favor del comprador (reembolso)
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {c.resolutionNote || "Sin nota"}{c.refundReference ? ` · Comprobante: ${c.refundReference}` : ""}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === "verificaciones" && <AdminVerificaciones />}
          {activeTab === "devoluciones" && <AdminDevoluciones />}
          {activeTab === "retiros" && <AdminRetiros onChange={loadFinance} />}
          {activeTab === "cupones" && <AdminCupones />}
          {activeTab === "registro" && <AdminRegistro />}

          {/* RESEÑAS */}
          {activeTab === "resenas" && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-foreground mb-1">Moderación de reseñas</h3>
                  <p className="text-sm text-muted-foreground">
                    Los usuarios pueden reportar reseñas falsas u ofensivas. Al retirar una, deja de verse, se avisa al autor y queda registrada la moderación.
                  </p>
                </div>
                <select
                  value={reviewFilter}
                  onChange={(e) => setReviewFilter(e.target.value as "reported" | "all")}
                  aria-label="Qué reseñas mostrar"
                  className="px-3 py-2 text-sm bg-white rounded-xl border border-border"
                >
                  <option value="reported">Solo reportadas</option>
                  <option value="all">Todas</option>
                </select>
              </div>
              {reviewMsg && (
                <p role="status" className={`text-sm ${reviewMsg.ok ? "text-green-700" : "text-red-700"}`}>{reviewMsg.text}</p>
              )}
              {reviews.length === 0 ? (
                <p className="text-sm text-muted-foreground">{reviewFilter === "reported" ? "No hay reseñas reportadas." : "No hay reseñas."}</p>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="border border-border rounded-xl p-4">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <p className="font-medium text-foreground">{r.productName} · {r.rating ?? "—"} ★</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(String(r.createdAt).replace(" ", "T")).toLocaleString("es-CO")} · {r.authorName} ({r.authorEmail})
                        </p>
                      </div>
                      {r.reports > 0 && (
                        <span className="px-2 py-1 rounded-full text-xs font-medium flex-shrink-0 bg-orange-100 text-orange-700">
                          {r.reports} reporte{r.reports !== 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-foreground bg-muted rounded-lg p-3 mb-2">{r.comment}</p>
                    {r.reasons && <p className="text-xs text-muted-foreground mb-3">Motivos: {r.reasons}</p>}
                    <button
                      onClick={() => removeReview(r.id)}
                      disabled={reviewBusy === r.id}
                      className="flex items-center gap-1.5 px-3 py-2 text-sm text-red-600 bg-red-50 rounded-xl hover:bg-red-100 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" /> Retirar reseña
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
