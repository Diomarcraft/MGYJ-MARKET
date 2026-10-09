// Monitoreo de errores con Sentry (https://sentry.io, plan gratuito).
// Solo se activa si SENTRY_DSN está en el .env. Se carga ANTES que el
// resto de la app (primera línea de server.js).
//
// Privacidad: no se envían cuerpos de las peticiones (contraseñas,
// documentos, direcciones), ni cookies, ni la cabecera Authorization,
// ni la IP. Solo el error, la ruta y el id del usuario.
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const enabled = !!process.env.SENTRY_DSN && process.env.NODE_ENV !== "test";
let Sentry = null;

if (enabled) {
  Sentry = require("@sentry/node");
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
    sendDefaultPii: false,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0),
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.query_string;
        if (event.request.headers) {
          for (const h of Object.keys(event.request.headers)) {
            if (/authorization|cookie|x-forwarded-for|x-event-checksum/i.test(h)) delete event.request.headers[h];
          }
        }
      }
      if (event.user) event.user = { id: event.user.id };
      return event;
    },
  });
}

module.exports = { Sentry, enabled };
