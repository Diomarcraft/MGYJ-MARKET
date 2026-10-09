// Monitoreo de errores del navegador con Sentry. Solo si al compilar se
// definió VITE_SENTRY_DSN (figma_frontend/.env.production); si no, no se
// descarga nada. No se envían textos de formularios ni datos personales.
export function iniciarMonitoreo() {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn) return;
  import("@sentry/react").then((Sentry) => {
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      beforeSend(event) {
        if (event.request) {
          delete event.request.cookies;
          delete event.request.headers;
          // Las URL de recuperación llevan un token: no se envía.
          if (event.request.url) event.request.url = event.request.url.replace(/token=[^&]+/, "token=[oculto]");
        }
        return event;
      },
      beforeBreadcrumb(b) {
        // Sin texto de lo que la persona escribe o toca.
        if (b.category === "ui.input" || b.category === "ui.click") return null;
        return b;
      },
    });
  }).catch(() => { /* sin monitoreo, la app sigue igual */ });
}
