require("dotenv").config();
// Monitoreo de errores (si SENTRY_DSN está configurado): antes que todo lo demás.
require("./instrument");
const http = require("http");
const path = require("path");
const app = require("./app");
const pool = require("./config/database");

const PORT = process.env.PORT || 4000;
const isProd = process.env.NODE_ENV === "production";

// Por defecto, en desarrollo este mismo proceso sirve TAMBIÉN el
// frontend (Vite, con recarga en caliente) en el mismo puerto que la
// API — así solo necesitas UN túnel de ngrok, y ya no hay que pensar
// en CORS porque todo sale del mismo origen. Si alguna vez quieres
// volver a correrlos por separado (como antes: `npm run dev` en
// figma_frontend por su lado), pon SERVE_FRONTEND=false en este .env.
const serveFrontend = (process.env.SERVE_FRONTEND ?? "true") !== "false";

async function start() {
  try {
    // Verifica la conexión a MySQL antes de aceptar tráfico.
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();
    console.log(`✅ Conectado a MySQL (${process.env.DB_NAME || "mgyj_market"})`);
  } catch (err) {
    console.error("❌ No se pudo conectar a MySQL:", err.message);
    console.error("   Revisa tu archivo .env y que el servidor MySQL esté encendido.");
    process.exit(1);
  }

  // La migración 10 (sesiones / intentos de login) es necesaria para
  // iniciar sesión: si falta, se avisa claro en vez de fallar cada login.
  try {
    await pool.query("SELECT acce_token_version FROM accesses LIMIT 0");
    await pool.query("SELECT lgat_id FROM login_attempts LIMIT 0");
  } catch (err) {
    console.error("❌ Falta aplicar la migración database/10_sesiones_login_contraentrega.sql:", err.sqlMessage || err.message);
    console.error("   Ejecuta:  cd backend && npm run db:migrate");
    process.exit(1);
  }

  // En producción: avisa de lo que sigue en modo prueba o es inseguro.
  require("./config/productionCheck").run();

  const server = http.createServer(app);

  if (!isProd && serveFrontend) {
    try {
      // "vite" es un paquete ESM-only, así que se carga con import()
      // dinámico aunque este archivo sea CommonJS — es la forma
      // soportada de usarlo desde código require/module.exports.
      const { createServer: createViteServer } = await import("vite");
      const frontendRoot = path.resolve(__dirname, "../../figma_frontend");

      const vite = await createViteServer({
        configFile: path.join(frontendRoot, "vite.config.ts"),
        root: frontendRoot,
        // appType "spa" (el valor por defecto) hace que Vite sirva
        // index.html automáticamente para cualquier ruta que no sea
        // un archivo real — así funciona cualquier app de una sola
        // página. Con "custom" (lo que tenía antes) Vite NO sirve
        // index.html solo; había que hacerlo a mano, y por eso "/"
        // devolvía 404 ("Cannot GET /").
        appType: "spa",
        // middlewareMode: Vite no abre su propio puerto; se monta como
        // un middleware más de Express. El HMR (recarga en caliente)
        // usa el mismo servidor HTTP que ya estamos creando, para que
        // también funcione por el mismo puerto (y por ngrok).
        server: { middlewareMode: true, hmr: { server } },
      });

      // /producto/:id: el mismo index.html pero con título, descripción
      // y foto del producto, para la vista previa al compartir el enlace.
      const seo = require("./utils/seo");
      const fs = require("fs");
      app.get("/producto/:id(\\d+)", async (req, res, next) => {
        try {
          const meta = await seo.productMeta(req, req.params.id);
          let html = fs.readFileSync(path.join(frontendRoot, "index.html"), "utf8");
          html = await vite.transformIndexHtml(req.originalUrl, html);
          res.status(meta ? 200 : 404).type("html").send(seo.injectMeta(html, meta || {}));
        } catch (err) {
          next(err);
        }
      });

      // Debe ir DESPUÉS de las rutas /api/*: todo lo que no sea API lo
      // resuelve Vite (sirve index.html, los módulos de React, etc).
      app.use(vite.middlewares);
      console.log("🎨 Frontend (Vite) servido desde este mismo puerto, con recarga en caliente");
    } catch (err) {
      console.error("⚠️  No se pudo iniciar el frontend (Vite) en este proceso:", err.message);
      console.error("    La API sigue funcionando igual; corre el frontend por separado si lo necesitas.");
    }
  }

  if (isProd && serveFrontend) {
    // Producción: se sirve el frontend YA COMPILADO (figma_frontend/dist,
    // generado con `npm run build`). Cualquier ruta que no sea /api ni
    // /uploads devuelve index.html (es una app de una sola página).
    const fs = require("fs");
    const express = require("express");
    const distDir = path.resolve(process.env.FRONTEND_DIST || path.join(__dirname, "../../figma_frontend/dist"));
    const indexHtml = path.join(distDir, "index.html");
    if (fs.existsSync(indexHtml)) {
      app.use(express.static(distDir, { index: false, maxAge: "1h" }));
      const seo = require("./utils/seo");
      // index.html se relee si cambió (p. ej. tras un nuevo npm run build
      // sin reiniciar): si no, apuntaría a archivos /assets que ya no existen.
      let cached = { mtime: 0, html: "" };
      const baseHtmlNow = () => {
        const mtime = fs.statSync(indexHtml).mtimeMs;
        if (mtime !== cached.mtime) cached = { mtime, html: fs.readFileSync(indexHtml, "utf8") };
        return cached.html;
      };
      app.use(async (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        // Un archivo de /assets que no existe es un 404 real, no la página.
        if (req.path.startsWith("/assets/")) return res.status(404).type("text/plain").send("No encontrado");
        const baseHtml = baseHtmlNow();
        res.setHeader("Cache-Control", "no-cache");
        const m = /^\/producto\/(\d+)\/?$/.exec(req.path);
        if (!m) return res.type("html").send(seo.injectMeta(baseHtml, {}));
        try {
          const meta = await seo.productMeta(req, m[1]);
          res.status(meta ? 200 : 404).type("html").send(seo.injectMeta(baseHtml, meta || {}));
        } catch (err) {
          next(err);
        }
      });
      console.log(`🎨 Frontend compilado servido desde ${distDir}`);
    } else {
      console.error(`⚠️  No existe ${indexHtml}. Compila el frontend: cd figma_frontend && npm run build`);
    }
  }

  // Consulta a Wompi los retiros en curso por si se perdió un webhook.
  require("./services/reconcile.service").start();

  server.listen(PORT, () => {
    console.log(`🚀 MGYJ Market escuchando en http://localhost:${PORT}`);
    if (!isProd && serveFrontend) {
      console.log(`   Abre esa misma dirección en el navegador — ahí está la app completa (frontend + API).`);
    }
  });
}

start();
