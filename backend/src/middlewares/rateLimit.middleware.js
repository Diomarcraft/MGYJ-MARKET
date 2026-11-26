const { rateLimit } = require("express-rate-limit");

// Límites de peticiones por dirección IP. Frenan la fuerza bruta contra
// el login, el registro masivo de cuentas, el envío repetido de correos
// de recuperación y el abuso del checkout.
//
// RATE_LIMIT_DISABLED=true los apaga (útil en pruebas automáticas).

const disabled = process.env.RATE_LIMIT_DISABLED === "true";

function limiter({ windowMinutes, max, message, skipSuccessfulRequests = false, skip }) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests,
    skip: (req) => disabled || (skip ? skip(req) : false),
    message: { error: message },
  });
}

// Toda la API. Holgado: la app consulta notificaciones y mensajes cada
// pocos segundos. Los webhooks de Wompi no cuentan.
const apiLimiter = limiter({
  windowMinutes: 1,
  max: 300,
  message: "Demasiadas peticiones. Espera un momento e intenta de nuevo.",
  skip: (req) => req.path.endsWith("/webhook"),
});

// Solo cuentan los intentos FALLIDOS de inicio de sesión. Es la capa
// rápida (en memoria); las reglas finas por cuenta, IP e IP + cuenta están
// en services/loginGuard.service.js.
const loginLimiter = limiter({
  windowMinutes: 15,
  max: 20,
  skipSuccessfulRequests: true,
  message: "Demasiados intentos de inicio de sesión. Intenta de nuevo en 15 minutos.",
});

const registerLimiter = limiter({
  windowMinutes: 60,
  max: 20, // cada registro son 2 pasos (enviar código y confirmarlo)
  message: "Se crearon demasiadas cuentas desde esta conexión. Intenta más tarde.",
});

const passwordRecoveryLimiter = limiter({
  windowMinutes: 60,
  max: 5,
  message: "Demasiadas solicitudes de recuperación. Intenta de nuevo en una hora.",
});

const passwordChangeLimiter = limiter({
  windowMinutes: 15,
  max: 10,
  message: "Demasiados intentos. Intenta de nuevo en 15 minutos.",
});

// Abrir el enlace del correo (solo consulta si el token sirve).
const resetTokenCheckLimiter = limiter({
  windowMinutes: 15,
  max: 30,
  message: "Demasiadas consultas. Intenta de nuevo en unos minutos.",
});

const checkoutLimiter = limiter({
  windowMinutes: 10,
  max: 15,
  message: "Iniciaste demasiados pagos seguidos. Espera unos minutos.",
});

// Peticiones a la IA (cada una se paga). Además hay un límite diario por
// usuario en services/ai.service.js.
const aiLimiter = limiter({
  windowMinutes: 1,
  max: 6,
  message: "Estás usando la IA muy seguido. Espera un minuto.",
});

module.exports = { apiLimiter, loginLimiter, registerLimiter, passwordRecoveryLimiter, passwordChangeLimiter, resetTokenCheckLimiter, checkoutLimiter, aiLimiter };
