const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
require("dotenv").config();

const { apiLimiter } = require("./middlewares/rateLimit.middleware");

const { errorMiddleware, notFoundMiddleware } = require("./middlewares/error.middleware");

const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const categoryRoutes = require("./routes/category.routes");
const catalogRoutes = require("./routes/catalog.routes");
const paymentRoutes = require("./routes/payment.routes");
const walletRoutes = require("./routes/wallet.routes");
const productRoutes = require("./routes/product.routes");
const cartRoutes = require("./routes/cart.routes");
const conversationRoutes = require("./routes/conversation.routes");
const notificationRoutes = require("./routes/notification.routes");
const statsRoutes = require("./routes/stats.routes");
const adminRoutes = require("./routes/admin.routes");
const favoriteRoutes = require("./routes/favorite.routes");
const salesRoutes = require("./routes/sales.routes");
const realtimeRoutes = require("./routes/realtime.routes");
const verificationRoutes = require("./routes/verification.routes");

const app = express();
const isProd = process.env.NODE_ENV === "production";

// Detrás de un proxy (ngrok, Nginx, el balanceador del hosting) la IP
// real del visitante llega en X-Forwarded-For. Por defecto solo se le
// cree a un proxy que corre en esta misma máquina (ngrok); en un hosting
// con proxy propio pon TRUST_PROXY=1 (o lo que indique el proveedor).
const trustProxy = process.env.TRUST_PROXY;
app.set("trust proxy", trustProxy === undefined || trustProxy === "" ? "loopback" : /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

// Cabeceras de seguridad (nosniff, no-frame, HSTS…). La política CSP
// (config/security.js) solo en producción: Vite en desarrollo usa
// scripts en línea. Las imágenes de /uploads se pueden usar desde el
// frontend aunque corra en otro puerto.
app.use(helmet({
  contentSecurityPolicy: isProd ? { useDefaults: false, directives: require("./config/security").cspDirectives() } : false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false, // el checkout de Wompi abre ventanas (3DS, PSE)
  crossOriginResourcePolicy: { policy: "cross-origin" },
}));

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim());

// La URL de ngrok cambia cada vez que lo reinicias (versión gratis), así
// que EN DESARROLLO, además de lo que esté en CORS_ORIGIN, se acepta
// cualquier subdominio *.ngrok-free.app / *.ngrok-free.dev / *.ngrok.io.
// En producción (NODE_ENV=production) solo vale lo que diga CORS_ORIGIN.
const NGROK_ORIGIN = /^https:\/\/[a-z0-9-]+\.(ngrok-free\.app|ngrok-free\.dev|ngrok\.io)$/i;

// La propia app (frontend servido por este mismo servidor) siempre se
// acepta: el navegador manda "Origin" incluso en peticiones al mismo
// origen (p. ej. los <script type="module"> de Vite), y rechazarlas
// dejaba la página en blanco al entrar por http://localhost:4000.
app.use(cors((req, callback) => {
  const origin = req.get("Origin");
  const sameOrigin = !!origin && origin === `${req.protocol}://${req.get("host")}`;
  if (!origin || sameOrigin || allowedOrigins.includes(origin) || (!isProd && NGROK_ORIGIN.test(origin))) {
    return callback(null, { origin: true, credentials: true });
  }
  const err = new Error(`Origen no permitido por CORS: ${origin}`);
  err.status = 403;
  callback(err);
}));

// Cuerpo de las peticiones: 100 KB para casi todo. Solo las rutas que
// reciben imágenes como data URL (base64) admiten hasta 15 MB.
const smallJson = express.json({ limit: "100kb" });
const bigJson = express.json({ limit: "15mb" });
const IMAGE_ROUTES = [
  /^\/api\/products(\/\d+)?\/?$/,              // publicar / editar producto
  /^\/api\/auth\/(register|me)\/?$/,           // foto de perfil
  /^\/api\/conversations\/\d+\/messages\/?$/,  // foto en el chat
  /^\/api\/verification\/?$/,                 // documentos del vendedor
  /^\/api\/ai\/product-listing\/?$/,           // fotos para la IA
];
app.use((req, res, next) => {
  const big = req.method !== "GET" && IMAGE_ROUTES.some((re) => re.test(req.path));
  (big ? bigJson : smallJson)(req, res, next);
});

// El canal de tiempo real es una conexión larga: no cuenta para el límite.
app.use("/api", (req, res, next) => (req.path === "/realtime/stream" ? next() : apiLimiter(req, res, next)));

// Imágenes de productos guardadas como archivos (ver utils/imageStore.js).
app.use(
  "/uploads",
  express.static(require("./utils/imageStore").UPLOAD_ROOT, {
    maxAge: "7d",
    fallthrough: false,
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  })
);

app.get("/api/health", (req, res) => res.json({ ok: true, service: "mgyj-market-backend" }));

// Buscadores: qué pueden indexar y lista de páginas públicas.
const seo = require("./utils/seo");
app.get("/robots.txt", (req, res) => res.type("text/plain").send(seo.robots(req)));
app.get("/sitemap.xml", async (req, res, next) => {
  try { res.type("application/xml").send(await seo.sitemap(req)); } catch (err) { next(err); }
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/catalogs", catalogRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/products", require("./routes/question.routes")); // preguntas públicas (antes que /:id)
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/realtime", realtimeRoutes);
app.use("/api/verification", verificationRoutes);
app.use("/api/ai", require("./routes/ai.routes"));

// El 404 de "ruta no encontrada" solo aplica a /api/*: cualquier otra
// ruta (las páginas de la app web) las maneja Vite — ver server.js,
// que sirve el frontend en este mismo proceso y puerto.
app.use("/api", notFoundMiddleware);
// Errores 500 a Sentry (si está configurado) antes de responder.
const { Sentry, enabled: sentryEnabled } = require("./instrument");
if (sentryEnabled) Sentry.setupExpressErrorHandler(app);
app.use(errorMiddleware);

module.exports = app;
