import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { viewToPath, pathToView, requiresAuth, viewTitle } from "./rutas";
import { motion, AnimatePresence, MotionConfig, MotionGlobalConfig } from "motion/react";

// Con "reducir movimiento" activo, MotionConfig solo quita los movimientos
// (transform), pero los desvanecidos (opacity) seguían corriendo: el texto
// aparecía a medio tono un instante y era difícil de leer. Así todas las
// animaciones saltan directo a su estado final.
try {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    MotionGlobalConfig.instantAnimations = true;
  }
} catch {
  /* navegadores sin matchMedia: se dejan las animaciones normales */
}
import { Mail, Lock, Eye, EyeOff, User, Phone, ArrowLeft, Bell, MessageCircle, ShoppingBag, X, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { iniciarTiempoReal, detenerTiempoReal, alRecibir } from "../lib/tiempoReal";
import { Dashboard } from "./components/Dashboard";
import { DetalleProducto } from "./components/DetalleProducto";
import { AvisoCookies } from "./components/AvisoCookies";
import { CatalogoPublico } from "./components/CatalogoPublico";
import { UserProvider, useUser } from "./context/UserContext";
import { CartProvider } from "./context/CartContext";
import { FavoritesProvider } from "./context/FavoritesContext";
import { ProductProvider } from "./context/ProductContext";
import mgyjLogo from "@/imports/logo-mgyj.png";

// Pantallas que se descargan solo cuando se abren (el catálogo, el
// inicio y el detalle de producto van en el paquete principal).
const PublicarProducto = lazy(() => import("./components/PublicarProducto").then((m) => ({ default: m.PublicarProducto })));
const Perfil = lazy(() => import("./components/Perfil").then((m) => ({ default: m.Perfil })));
const Mensajes = lazy(() => import("./components/Mensajes").then((m) => ({ default: m.Mensajes })));
const Admin = lazy(() => import("./components/Admin").then((m) => ({ default: m.Admin })));
const Notificaciones = lazy(() => import("./components/Notificaciones").then((m) => ({ default: m.Notificaciones })));
const MisProductos = lazy(() => import("./components/MisProductos").then((m) => ({ default: m.MisProductos })));
const EditarProducto = lazy(() => import("./components/EditarProducto").then((m) => ({ default: m.EditarProducto })));
const RecuperarPassword = lazy(() => import("./components/RecuperarPassword").then((m) => ({ default: m.RecuperarPassword })));
const RestablecerPassword = lazy(() => import("./components/RestablecerPassword").then((m) => ({ default: m.RestablecerPassword })));
const PaginaLegal = lazy(() => import("./components/PaginaLegal").then((m) => ({ default: m.PaginaLegal })));
const Carrito = lazy(() => import("./components/Carrito").then((m) => ({ default: m.Carrito })));
const Checkout = lazy(() => import("./components/Checkout").then((m) => ({ default: m.Checkout })));
const PerfilVendedor = lazy(() => import("./components/PerfilVendedor").then((m) => ({ default: m.PerfilVendedor })));
const RegistroUsuario = lazy(() => import("./components/RegistroUsuario").then((m) => ({ default: m.RegistroUsuario })));
const MisEstadisticas = lazy(() => import("./components/MisEstadisticas").then((m) => ({ default: m.MisEstadisticas })));
const MiBilletera = lazy(() => import("./components/MiBilletera").then((m) => ({ default: m.MiBilletera })));
const MisCompras = lazy(() => import("./components/MisCompras").then((m) => ({ default: m.MisCompras })));
const Favoritos = lazy(() => import("./components/Favoritos").then((m) => ({ default: m.Favoritos })));
const MisVentas = lazy(() => import("./components/MisVentas").then((m) => ({ default: m.MisVentas })));

function CargandoPantalla() {
  return (
    <div className="size-full flex items-center justify-center bg-[#f6f7fb]" role="status" aria-live="polite">
      <div className="w-9 h-9 border-4 border-[#1a2e5a] border-t-transparent rounded-full animate-spin" aria-hidden="true" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}

type View = "login" | "dashboard" | "publicar-producto" | "perfil" | "mensajes" | "admin" | "notificaciones" | "recuperar-password" | string;
type UserRole = "comprador" | "vendedor" | "admin";

// ── Sonido de notificación via Web Audio API ─────────────────
function playNotifSound(type: "message" | "purchase") {
  try {
    const ctx = new AudioContext();
    const notes = type === "message"
      ? [{ f: 880, t: 0 }, { f: 1100, t: 0.13 }]
      : [{ f: 523, t: 0 }, { f: 659, t: 0.16 }, { f: 784, t: 0.32 }];
    notes.forEach(({ f, t }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = "sine"; osc.frequency.value = f;
      gain.gain.setValueAtTime(0, ctx.currentTime + t);
      gain.gain.linearRampToValueAtTime(0.28, ctx.currentTime + t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.35);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.38);
    });
  } catch (_) { /* AudioContext bloqueado */ }
}

interface ToastNotif { id: number; title: string; content: string; type: "message" | "purchase" | "info" }

// ── Sistema de toasts global — siempre montado ───────────────
function ToastSystem() {
  const { currentUser } = useUser();
  const [toasts, setToasts] = useState<ToastNotif[]>([]);
  const idRef = useRef(0);

  useEffect(() => {
    if (!currentUser) return;

    const add = (title: string, content: string, type: ToastNotif["type"]) => {
      const id = ++idRef.current;
      setToasts((p) => [...p.slice(-3), { id, title, content, type }]);
      setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 5000);
    };

    // Sondeo corto en lugar del canal realtime de Supabase: pregunta
    // solo por notificaciones nuevas desde la última vista.
    let lastId = 0;
    let ready = false; // hasta que no sepamos el último id existente, no mostramos toasts
    let cancelled = false;

    const init = async () => {
      try {
        // Arranca el contador en el id más alto que YA existe, para no
        // mostrar como "nuevo" todo el historial de notificaciones
        // apenas se inicia sesión.
        const { notifications } = await api.get<{ notifications: { id: number }[] }>("/notifications");
        if (cancelled) return;
        lastId = notifications.reduce((max, n) => Math.max(max, n.id), 0);
      } catch {
        // Si falla, arrancamos desde 0 igual (peor caso: un reintento en el próximo poll).
      } finally {
        ready = true;
      }
    };

    const poll = async () => {
      if (!ready) return;
      try {
        const { notifications } = await api.get<{ notifications: { id: number; title: string; content: string }[] }>(
          `/notifications/poll?since=${lastId}`
        );
        if (cancelled || notifications.length === 0) return;
        lastId = notifications[notifications.length - 1].id;
        for (const n of notifications) {
          const isMsg = n.title.toLowerCase().includes("mensaje");
          const isBuy = n.title.toLowerCase().includes("compra");
          const type: ToastNotif["type"] = isMsg ? "message" : isBuy ? "purchase" : "info";
          playNotifSound(isMsg ? "message" : "purchase");
          add(n.title, n.content, type);
        }
      } catch {
        // Silencioso: un fallo puntual de sondeo no debe interrumpir la UI.
      }
    };

    init();
    // Canal de tiempo real: la notificación aparece al instante. El
    // sondeo queda como respaldo, más espaciado.
    iniciarTiempoReal();
    const off = alRecibir((e) => { if (e.tipo === "notification") poll(); });
    const interval = setInterval(poll, 15000);
    return () => { cancelled = true; clearInterval(interval); off(); detenerTiempoReal(); };
  }, [currentUser?.id]);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <motion.div
          key={t.id}
          initial={{ opacity: 0, x: 80 }}
          animate={{ opacity: 1, x: 0 }}
          className="pointer-events-auto flex items-start gap-3 bg-white border border-border rounded-2xl shadow-2xl p-4 w-[300px]"
        >
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
            t.type === "message"  ? "bg-blue-100 text-blue-600"  :
            t.type === "purchase" ? "bg-green-100 text-green-600" : "bg-purple-100 text-purple-600"
          }`}>
            {t.type === "message"  ? <MessageCircle className="w-5 h-5" /> :
             t.type === "purchase" ? <ShoppingBag className="w-5 h-5" />   :
             <Bell className="w-5 h-5" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground leading-tight">{t.title}</p>
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{t.content}</p>
          </div>
          <button aria-label="Cerrar" onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))} className="text-muted-foreground hover:text-foreground flex-shrink-0 mt-0.5">
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      ))}
    </div>
  );
}

function AppContent() {
  const { currentUser, login, loginSecondStep, logout, loading } = useUser();
  // Enlace del correo de recuperación: https://…/reset-password?token=<token>
  // (también se acepta el formato anterior ?reset=<token>).
  const [resetToken, setResetToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname.replace(/\/+$/, "") === "/reset-password") return params.get("token") ?? "";
    return params.get("reset");
  });
  // Cada pantalla tiene su dirección (ver rutas.ts): la vista sale de la
  // URL al cargar y cambia con "Atrás"/"Adelante" del navegador.
  const [currentView, setViewState] = useState<View>(() => pathToView(window.location.pathname));
  const navigate = useCallback((view: string, opts: { replace?: boolean } = {}) => {
    setViewState(view);
    const path = viewToPath(view);
    if (path !== window.location.pathname || window.location.search) {
      window.history[opts.replace ? "replaceState" : "pushState"]({}, "", path);
    }
  }, []);
  const setCurrentView = navigate;
  useEffect(() => {
    const onPop = () => setViewState(pathToView(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (!currentView.startsWith("producto-") && !currentView.startsWith("legal-")) document.title = viewTitle(currentView);
  }, [currentView]);
  const [isLogin, setIsLogin] = useState(true);

  // Login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  // Verificación en dos pasos: con la contraseña correcta llega un
  // "challenge" y se pide el código de 6 dígitos de la app.
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code2fa, setCode2fa] = useState("");
  const [error2fa, setError2fa] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (currentView === "registro") setIsLogin(false);
    else if (currentView === "login") setIsLogin(true);
  }, [currentView]);


  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const success = await login(email, password, rememberMe);
    if (typeof success === "object") {
      setChallenge(success.challenge);
      setCode2fa("");
      setError2fa(null);
    } else if (success === true) {
      navigate(requiresAuth(currentView) ? currentView : "dashboard", { replace: true });
      setEmail("");
      setPassword("");
    } else {
      alert(success || "Correo/usuario o contraseña incorrectos.");
    }
    setIsLoading(false);
  };

  const handleSecondStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    setIsLoading(true);
    setError2fa(null);
    const r = await loginSecondStep(challenge, code2fa.trim(), rememberMe);
    if (r === true) {
      setChallenge(null);
      navigate(requiresAuth(currentView) ? currentView : "dashboard", { replace: true });
      setEmail("");
      setPassword("");
    } else {
      setError2fa(r);
      if (/minutos|de nuevo/i.test(r) && /Inicia sesión/i.test(r)) setChallenge(null);
    }
    setIsLoading(false);
  };

  const handleLogout = async () => {
    await logout();
    setCurrentView("catalogo");
    setEmail("");
    setPassword("");
  };

  useEffect(() => {
    if (!loading && currentUser && (currentView === "login" || currentView === "registro")) navigate("dashboard", { replace: true });
  }, [loading, currentUser, currentView, navigate]);

  // ── Cargando sesión ──────────────────────────────────────────
  if (loading) {
    return (
      <div className="size-full flex items-center justify-center bg-gradient-to-br from-[#1a2e5a]/5 via-white to-[#2d7a3a]/10">
        <div className="flex flex-col items-center gap-4">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
            className="w-10 h-10 border-4 border-[#1a2e5a] border-t-transparent rounded-full"
          />
          <p className="text-sm text-muted-foreground">Cargando...</p>
        </div>
      </div>
    );
  }

  // ── Enlace de "crear contraseña nueva" (con o sin sesión) ────
  if (resetToken !== null) {
    // Quita el token de la barra de direcciones al salir de la pantalla.
    const leave = (view: string) => {
      setResetToken(null);
      navigate(view, { replace: true });
    };
    return (
      <RestablecerPassword
        token={resetToken}
        onDone={async () => {
          // La contraseña cambió: cualquier sesión abierta ya no sirve.
          if (currentUser) await logout();
          leave("login");
        }}
        onRequestNew={() => leave("recuperar-password")}
      />
    );
  }

  // ── Documentos legales (con o sin sesión) ────────────────────
  if (currentView.startsWith("legal-")) {
    return <PaginaLegal slug={currentView.replace("legal-", "")} onNavigate={setCurrentView} />;
  }

  // ── Rutas visitante (sin login) ──────────────────────────────
  if (!currentUser) {
    if (currentView === "recuperar-password") {
      return <RecuperarPassword onNavigate={setCurrentView} />;
    }
    if (currentView === "catalogo" || currentView === "dashboard") {
      return <CatalogoPublico onNavigate={setCurrentView} />;
    }
    if (currentView.startsWith("producto-")) {
      const productId = currentView.replace("producto-", "");
      return <DetalleProducto onNavigate={setCurrentView} productId={productId} isVisitor />;
    }
    if (currentView.startsWith("vendedor-")) {
      const sellerId = currentView.replace("vendedor-", "");
      return <PerfilVendedor onNavigate={setCurrentView} sellerId={sellerId} isVisitor />;
    }
    if (currentView !== "login" && currentView !== "registro" && !requiresAuth(currentView)) {
      return <CatalogoPublico onNavigate={setCurrentView} />;
    }
  }

  // ── Rutas autenticadas ───────────────────────────────────────
  if (currentView === "recuperar-password") {
    return <RecuperarPassword onNavigate={setCurrentView} />;
  }

  if (currentView === "catalogo" || currentView === "dashboard") {
    return <Dashboard onNavigate={setCurrentView} onLogout={handleLogout} userRole={currentUser?.rol ?? "comprador"} />;
  }

  if (currentUser && currentView === "publicar-producto") {
    return <PublicarProducto onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "mis-productos") {
    return <MisProductos onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "perfil") {
    return <Perfil onNavigate={setCurrentView} userRole={currentUser.rol} />;
  }

  if (currentUser && currentView === "mensajes") {
    return <Mensajes onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView.startsWith("mensajes-producto-")) {
    const pid = currentView.replace("mensajes-producto-", "");
    return <Mensajes onNavigate={setCurrentView} productId={pid} />;
  }

  if (currentUser && currentView === "admin") {
    return <Admin onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "mis-estadisticas") {
    return <MisEstadisticas onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "billetera") {
    return <MiBilletera onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "mis-ventas") {
    return <MisVentas onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "favoritos") {
    return <Favoritos onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "mis-compras") {
    return <MisCompras onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "notificaciones") {
    return <Notificaciones onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "carrito") {
    if (currentUser.rol === "vendedor") {
      return <Dashboard onNavigate={setCurrentView} onLogout={handleLogout} userRole={currentUser.rol} />;
    }
    return <Carrito onNavigate={setCurrentView} />;
  }

  if (currentUser && currentView === "checkout") {
    if (currentUser.rol === "vendedor") {
      return <Dashboard onNavigate={setCurrentView} onLogout={handleLogout} userRole={currentUser.rol} />;
    }
    return <Checkout onNavigate={setCurrentView} />;
  }

  // Vista de detalle de producto
  if (currentUser && currentView.startsWith("producto-")) {
    const productId = currentView.replace("producto-", "");
    return <DetalleProducto onNavigate={setCurrentView} productId={productId} />;
  }

  // Vista de editar producto
  if (currentUser && currentView.startsWith("editar-producto-")) {
    const productId = parseInt(currentView.replace("editar-producto-", ""));
    return <EditarProducto onNavigate={setCurrentView} productId={productId} />;
  }

  // Vista de perfil de vendedor
  if (currentUser && currentView.startsWith("vendedor-")) {
    const sellerId = currentView.replace("vendedor-", "");
    return <PerfilVendedor onNavigate={setCurrentView} sellerId={sellerId} />;
  }

  // Vista de Login/Registro
  return (
    <div className="size-full overflow-auto bg-gradient-to-br from-[#1a2e5a]/5 via-white to-[#2d7a3a]/10">
     <div className="min-h-full flex items-center justify-center py-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className={`w-full ${isLogin ? "max-w-md" : "max-w-xl"} mx-4 transition-all`}
      >
        <div className="bg-white rounded-2xl shadow-2xl p-6 sm:px-8 border border-border">
          {/* Botón volver al catálogo */}
          <button
            type="button"
            onClick={() => setCurrentView("catalogo")}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al catálogo
          </button>

          {/* Logo y Header */}
          <motion.div
            initial={{ scale: 0.8 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
            className="text-center mb-4"
          >
            <div className="flex items-center justify-center mb-2">
              <motion.img
                src={mgyjLogo}
                alt="MGYJ MARKET"
                className="w-32 h-auto"
                whileHover={{ scale: 1.05 }}
                transition={{ type: "spring", stiffness: 300 }}
              />
            </div>
            {/* Título principal de la página (lectores de pantalla y buscadores). */}
            <h1 className="text-base font-normal text-muted-foreground">
              {isLogin ? "Ingresa a tu cuenta" : "Crea tu cuenta nueva"}
            </h1>
          </motion.div>

          {/* Toggle entre Login y Registro */}
          <div className="flex gap-2 mb-5 p-1 bg-muted rounded-lg">
            <button
              type="button"
              onClick={() => setIsLogin(true)}
              className={`flex-1 py-2 rounded-md transition-all duration-300 ${
                isLogin
                  ? "bg-white shadow-md text-[#1a2e5a] font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => setIsLogin(false)}
              className={`flex-1 py-2 rounded-md transition-all duration-300 ${
                !isLogin
                  ? "bg-white shadow-md text-[#1a2e5a] font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Registrarse
            </button>
          </div>

          <AnimatePresence mode="wait">
            {isLogin && challenge ? (
              <motion.form
                key="login-2fa"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.3 }}
                onSubmit={handleSecondStep}
                className="space-y-4"
              >
                <div className="flex items-start gap-3 bg-[#1a2e5a]/5 border border-[#1a2e5a]/15 rounded-xl p-3">
                  <ShieldCheck className="w-6 h-6 text-[#1a2e5a] flex-shrink-0" aria-hidden="true" />
                  <p className="text-sm text-foreground">
                    Tu cuenta tiene <strong>verificación en dos pasos</strong>. Escribe el código de 6 dígitos de tu app de autenticación
                    (o uno de tus códigos de respaldo).
                  </p>
                </div>
                <div>
                  <label htmlFor="login-2fa" className="block text-foreground mb-2">Código de verificación</label>
                  <input
                    id="login-2fa"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    value={code2fa}
                    onChange={(e) => setCode2fa(e.target.value)}
                    required
                    maxLength={11}
                    placeholder="123456"
                    aria-invalid={!!error2fa}
                    aria-describedby={error2fa ? "login-2fa-error" : undefined}
                    className="w-full px-4 py-3 text-center text-2xl tracking-[0.4em] bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40"
                  />
                  {error2fa && <p id="login-2fa-error" role="alert" className="mt-2 text-sm text-red-700">{error2fa}</p>}
                </div>
                <button
                  type="submit"
                  disabled={isLoading || code2fa.trim().length < 6}
                  className="w-full bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white py-3 rounded-lg shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? "Verificando…" : "Verificar y entrar"}
                </button>
                <button type="button" onClick={() => { setChallenge(null); setError2fa(null); }} className="w-full text-sm text-[#1a2e5a] hover:underline">
                  Volver
                </button>
              </motion.form>
            ) : isLogin ? (
              <motion.form
                key="login"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.3 }}
                onSubmit={handleLoginSubmit}
                className="space-y-4"
              >
                {/* Email Input */}
                <div>
                  <label htmlFor="login-email" className="block text-foreground mb-2">
                    Correo electrónico o nombre de usuario
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" aria-hidden="true" />
                    <input
                      id="login-email"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      placeholder="tu@email.com o tu usuario"
                      className="w-full pl-11 pr-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 focus:border-transparent transition-all"
                    />
                  </div>
                </div>

                {/* Password Input */}
                <div>
                  <label htmlFor="login-password" className="block text-foreground mb-2">
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      placeholder="••••••••"
                      className="w-full pl-11 pr-11 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]/40 focus:border-transparent transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                      aria-pressed={showPassword}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {/* Recordar contraseña y Olvidé contraseña */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-border accent-[#1a2e5a] focus:ring-2 focus:ring-[#1a2e5a]/40"
                    />
                    <span className="text-sm text-foreground">Recordarme</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setCurrentView("recuperar-password")}
                    className="text-sm text-[#1a2e5a] hover:text-[#2d7a3a] hover:underline transition-colors"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>

                {/* Botón de Login */}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white py-3 rounded-lg shadow-lg hover:shadow-xl transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                      className="w-6 h-6 border-3 border-white border-t-transparent rounded-full mx-auto"
                    />
                  ) : (
                    "Iniciar Sesión"
                  )}
                </motion.button>
              </motion.form>
            ) : (
              <RegistroUsuario
                key="register"
                onSuccess={(nombre) => {
                  alert(`Cuenta creada exitosamente! Bienvenido ${nombre}`);
                  setCurrentView("dashboard");
                }}
              />
            )}
          </AnimatePresence>

          {/* Decoración */}
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.8, duration: 0.5 }}
            className="mt-4 pt-3 border-t border-border"
          >
            <p className="text-xs text-center text-muted-foreground">
              © 2026 MGYJ MARKET - Todos los derechos reservados
            </p>
            <nav aria-label="Información legal" className="flex flex-wrap justify-center gap-x-3 gap-y-1 mt-1">
              {[["legal-terminos", "Términos"], ["legal-privacidad", "Privacidad"], ["legal-reembolsos", "Reembolsos"], ["legal-cookies", "Cookies"]].map(([view, label]) => (
                <button key={view} type="button" onClick={() => setCurrentView(view)}
                  className="text-xs text-[#1a2e5a] hover:underline underline-offset-2">
                  {label}
                </button>
              ))}
            </nav>
          </motion.div>
        </div>

        {/* Elementos decorativos flotantes */}
        <motion.div
          animate={{
            y: [0, -10, 0],
          }}
          transition={{
            duration: 3,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className="absolute top-10 right-10 w-20 h-20 bg-[#1a2e5a]/15 rounded-full blur-3xl opacity-50 -z-10"
        />
        <motion.div
          animate={{
            y: [0, 10, 0],
          }}
          transition={{
            duration: 4,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className="absolute bottom-10 left-10 w-32 h-32 bg-[#2d7a3a]/15 rounded-full blur-3xl opacity-50 -z-10"
        />
      </motion.div>
     </div>
    </div>
  );
}

export default function App() {
  return (
    // reducedMotion="user": si la persona activó "reducir movimiento" en su
    // sistema, las animaciones se omiten (accesibilidad, WCAG 2.3.3).
    <MotionConfig reducedMotion="user">
    <UserProvider>
      <ProductProvider>
        <CartProvider>
          <FavoritesProvider>
            <Suspense fallback={<CargandoPantalla />}>
              <AppContent />
            </Suspense>
            <ToastSystem />
            <AvisoCookies />
          </FavoritesProvider>
        </CartProvider>
      </ProductProvider>
    </UserProvider>
    </MotionConfig>
  );
}