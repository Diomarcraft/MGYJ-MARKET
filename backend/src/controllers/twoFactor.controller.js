const bcrypt = require("bcryptjs");
const QRCode = require("qrcode");
const { asyncHandler } = require("../middlewares/error.middleware");
const twoFactor = require("../services/twoFactor.service");
const authModel = require("../models/auth.model");
const totp = require("../utils/totp");

async function passwordOk(userId, password) {
  const access = await authModel.getAccessByUserId(userId);
  return !!access && typeof password === "string" && (await bcrypt.compare(password, access.acce_password_hash));
}

const status = asyncHandler(async (req, res) => {
  const enabled = await twoFactor.isEnabled(req.userId);
  res.json({
    enabled,
    recoveryCodesLeft: enabled ? await twoFactor.recoveryLeft(req.userId) : 0,
    required: req.userRole === "admin" && process.env.ADMIN_REQUIRE_2FA === "true",
  });
});

// Genera el secreto y el QR. Pide la contraseña: quien encuentre la
// sesión abierta no puede activar (ni cambiar) la verificación.
const setup = asyncHandler(async (req, res) => {
  if (await twoFactor.isEnabled(req.userId)) return res.status(409).json({ error: "La verificación en dos pasos ya está activa." });
  if (!(await passwordOk(req.userId, req.body?.password))) return res.status(401).json({ error: "La contraseña no es correcta." });
  const secret = await twoFactor.startSetup(req.userId);
  const url = totp.otpauthUrl(secret, req.userRow.email || req.userRow.username || `usuario-${req.userId}`);
  res.json({ secret, otpauthUrl: url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) });
});

const enable = asyncHandler(async (req, res) => {
  const result = await twoFactor.enable(req.userId, req.body?.code);
  if (result.error) return res.status(400).json({ error: result.error });
  res.json({ ok: true, recoveryCodes: result.recoveryCodes });
});

// Desactivar: contraseña + código actual (o uno de respaldo).
const disable = asyncHandler(async (req, res) => {
  if (!(await twoFactor.isEnabled(req.userId))) return res.json({ ok: true });
  if (req.userRole === "admin" && process.env.ADMIN_REQUIRE_2FA === "true") {
    return res.status(403).json({ error: "En esta plataforma los administradores deben tener la verificación en dos pasos activa." });
  }
  if (!(await passwordOk(req.userId, req.body?.password))) return res.status(401).json({ error: "La contraseña no es correcta." });
  if (!(await twoFactor.checkCode(req.userId, req.body?.code))) return res.status(400).json({ error: "El código no es correcto." });
  await twoFactor.disable(req.userId);
  res.json({ ok: true });
});

// Con ADMIN_REQUIRE_2FA=true, el panel de administración exige tenerla activa.
async function requireAdmin2fa(req, res, next) {
  try {
    if (process.env.ADMIN_REQUIRE_2FA !== "true" || (await twoFactor.isEnabled(req.userId))) return next();
    res.status(403).json({ error: "Activa la verificación en dos pasos en tu perfil para usar el panel de administración.", code: "2FA_REQUIRED" });
  } catch (err) {
    next(err);
  }
}

module.exports = { status, setup, enable, disable, requireAdmin2fa };
