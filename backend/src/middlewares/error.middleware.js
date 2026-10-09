// Middleware de errores centralizado, al final de la cadena de Express.
// Los controladores no necesitan preocuparse por el formato de la
// respuesta de error: solo hacen next(err) o dejan que el try/catch
// del wrapper asyncHandler lo capture.
function errorMiddleware(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  // En desarrollo se muestra el mensaje real (incluye errores de MySQL
  // como "Unknown column ..."), así se ve directo en la UI. En
  // producción (NODE_ENV=production) los errores 500 salen genéricos
  // para no revelar detalles internos; los errores de validación
  // (400/404/409) siempre muestran su mensaje. SHOW_REAL_ERRORS=false
  // en el .env los oculta también en desarrollo.
  const SHOW_REAL_ERRORS = process.env.NODE_ENV !== "production" && process.env.SHOW_REAL_ERRORS !== "false";
  const message = SHOW_REAL_ERRORS || err.expose || status < 500
    ? (err.sqlMessage ? `${err.message} — ${err.sqlMessage}` : err.message)
    : "Error interno del servidor";
  const body = { error: message || "Error interno del servidor" };
  // Código para la interfaz (p. ej. VERIFICATION_REQUIRED). Solo en errores
  // nuestros (expose), nunca los internos de MySQL o Node.
  if (err.expose && status < 500 && typeof err.code === "string") body.code = err.code;
  res.status(status).json(body);
}

function notFoundMiddleware(req, res) {
  res.status(404).json({ error: "Ruta no encontrada" });
}

// Envuelve un controlador async para no repetir try/catch en cada uno.
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { errorMiddleware, notFoundMiddleware, asyncHandler };
