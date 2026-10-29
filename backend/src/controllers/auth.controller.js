const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { asyncHandler } = require("../middlewares/error.middleware");
const { validateRegister, validateLogin } = require("../validators/user.validator");
const userModel = require("../models/user.model");
const authModel = require("../models/auth.model");
const { signToken } = require("../utils/jwt");
const imageStore = require("../utils/imageStore");
const mailer = require("../utils/mailer");
const loginGuard = require("../services/loginGuard.service");
const twoFactor = require("../services/twoFactor.service");
const { verifyToken } = require("../utils/jwt");
const legal = require("../config/legal");
const { resolveCity } = require("../utils/colombia");

const passwordPolicy = require("../utils/passwordPolicy");
const pool = require("../config/database");
const registerCode = require("../services/registerCode.service");
const RECOVERY_MINUTES = 60;

// Hash bcrypt de relleno: si la cuenta no existe se compara igual contra
// él, así la respuesta tarda lo mismo y no revela qué cuentas existen.
const DUMMY_HASH = bcrypt.hashSync("mgyj-cuenta-inexistente", 10);

// El JWT lleva la versión de sesión del usuario (ver auth.middleware).
const tokenFor = (row) => signToken({ uid: row.id, tv: Number(row.token_version || 0) });

// Datos de la persona que la política usa para que la contraseña no
// los contenga (y para exigir más a los administradores).
function policyUser(row) {
  return {
    email: row?.email, username: row?.username, firstName: row?.first_name, lastName: row?.last_name,
    documentNumber: row?.document_number, isAdmin: row?.role_code === "ADMIN",
  };
}

// Política de contraseñas (utils/passwordPolicy.js) + no repetir las
// últimas 3. Devuelve el problema o null.
async function newPasswordProblem(newPassword, confirmPassword, row) {
  if (typeof newPassword !== "string" || !newPassword) return "Escribe la nueva contraseña.";
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    return "La nueva contraseña y su confirmación no coinciden.";
  }
  const problem = await passwordPolicy.validate(newPassword, policyUser(row));
  if (problem) return problem;
  for (const hash of await authModel.recentPasswordHashes(row.id)) {
    if (await bcrypt.compare(newPassword, hash)) {
      return `No puedes repetir ninguna de tus últimas ${passwordPolicy.HISTORY_SIZE} contraseñas.`;
    }
  }
  return null;
}

const sha256 = (text) => crypto.createHash("sha256").update(String(text)).digest("hex");

// La foto de perfil llega como data URL (base64) y se guarda como
// archivo en uploads/avatars; en MySQL solo queda la ruta. `current` es
// lo que el usuario ya tenía (se conserva si llega igual).
function resolveAvatar(value, current = null) {
  if (value === null || value === "") return null;
  if (value === current) return current;
  if (typeof value === "string" && value.startsWith("data:image")) return imageStore.storeSingle(value, "avatars");
  throw new imageStore.ImageError("Formato de imagen de perfil no válido.");
}

function splitName(fullName) {
  const parts = String(fullName).trim().split(/\s+/);
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") || "" };
}

const register = asyncHandler(async (req, res) => {
  const fields = validateRegister(req.body);
  if (!fields.password && (await passwordPolicy.isBreached(String(req.body.password)))) {
    fields.password = "Esta contraseña apareció en filtraciones de datos de otros sitios. Elige otra.";
  }
  if (Object.keys(fields).length) {
    return res.status(400).json({ error: Object.values(fields).join(" "), fields });
  }

  const {
    nombre, firstName: fn, lastName: ln, email, telefono, phoneNumber, rol, password, profileImage,
    isCompany, companyName, companyRut, username, documentTypeId, documentNumber, sexId, genderId, genderOther,
  } = req.body;

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanUsername = String(username || cleanEmail).trim();
  const cleanDocument = documentNumber ? String(documentNumber).trim() : null;

  // Duplicados: se responde por campo para que el formulario marque el input correcto.
  const dup = {};
  if (await userModel.findByEmail(cleanEmail)) dup.email = "Ya existe una cuenta con ese correo.";
  if (await authModel.usernameExists(cleanUsername)) dup.username = "Ese nombre de usuario ya está en uso.";
  if (cleanDocument && (await userModel.documentExists(cleanDocument))) {
    dup.documentNumber = "Ya existe una cuenta con ese número de documento.";
  }
  if (Object.keys(dup).length) {
    return res.status(409).json({ error: Object.values(dup).join(" "), fields: dup });
  }

  const names = fn || ln
    ? { firstName: String(fn || "").trim(), lastName: String(ln || "").trim() }
    : splitName(nombre);

  // Confirmar el correo: con los datos ya validados, la primera vez se
  // envía un código; la cuenta se crea cuando llega con el código correcto.
  if (registerCode.required()) {
    try {
      if (!req.body.emailCode) {
        await registerCode.send(cleanEmail, names.firstName);
        return res.status(428).json({
          error: `Te enviamos un código de 6 dígitos a ${cleanEmail}. Escríbelo para crear tu cuenta.`,
          code: "EMAIL_CODE_REQUIRED",
          minutes: registerCode.MINUTOS_VIGENCIA,
        });
      }
      await registerCode.verify(cleanEmail, req.body.emailCode);
    } catch (err) {
      if (err instanceof registerCode.CodeError) {
        // Si el correo no salió (problema del servidor), no se abre la casilla
        // del código: se muestra el error general del formulario.
        const fields = err.code === "EMAIL_CODE_SEND_FAILED" ? undefined : { emailCode: err.message };
        return res.status(err.status).json({ error: err.message, code: err.code, fields });
      }
      throw err;
    }
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const company = rol === "vendedor" && !!isCompany;
  const place = resolveCity(req.body.departmentCode, req.body.cityCode);
  const avatarUrl = profileImage ? resolveAvatar(profileImage) : null;

  let userId;
  try {
    userId = await userModel.createUserTx({
      firstName: names.firstName,
      lastName: names.lastName,
      email: cleanEmail,
      phone: telefono ?? phoneNumber,
      passwordHash,
      appRole: rol,
      avatarUrl,
      isCompany: company,
      companyName: company ? String(companyName).trim() : null,
      companyRut: company ? String(companyRut).trim() : null,
      username: cleanUsername,
      documentTypeId: documentTypeId || null,
      documentNumber: cleanDocument,
      sexId: sexId || null,
      genderId: genderId || null,
      genderOther: genderOther ? String(genderOther).trim().slice(0, 50) : null,
      department: place.department,
      city: place.city,
      cityCode: place.cityCode,
      address: String(req.body.address).trim().slice(0, 200),
      consents: [
        { type: "TERMS", version: legal.TERMS_VERSION, ip: req.ip },
        { type: "PRIVACY", version: legal.PRIVACY_VERSION, ip: req.ip },
      ],
    });
  } catch (err) {
    imageStore.deleteStored(avatarUrl); // no dejar archivos huérfanos
    // Dos registros simultáneos con el mismo correo/usuario/documento.
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "Ya existe una cuenta con esos datos (correo, usuario o documento)." });
    }
    throw err;
  }

  // Primer administrador de un despliegue nuevo: quien se registre con el
  // correo de INITIAL_ADMIN_EMAIL, solo mientras no exista ningún admin.
  const initialAdmin = String(process.env.INITIAL_ADMIN_EMAIL || "").trim().toLowerCase();
  if (initialAdmin && initialAdmin === cleanEmail) {
    const [[{ n }]] = await pool.query(
      `SELECT COUNT(*) AS n FROM users_roles ur JOIN roles r ON r.role_id = ur.role_id WHERE r.role_code = 'ADMIN'`
    );
    if (Number(n) === 0) {
      await userModel.setRole(userId, "admin");
      console.log(`👑 ${cleanEmail} es el primer administrador (INITIAL_ADMIN_EMAIL).`);
    }
  }

  const row = await userModel.findById(userId);
  res.status(201).json({ token: tokenFor(row), user: userModel.rowToUser(row) });
});

const login = asyncHandler(async (req, res) => {
  const errors = validateLogin(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const password = String(req.body.password);
  const identifier = String(req.body.email).trim();
  const access = await authModel.getAccessByUsername(identifier);
  const attempt = { identifier, ip: req.ip, access };

  // IP bloqueada, IP + cuenta bloqueadas, o cuenta en modo protegido
  // desde un dispositivo nuevo (ver services/loginGuard.service.js).
  try {
    await loginGuard.assertCanAttempt(attempt);
  } catch (err) {
    if (err instanceof loginGuard.LoginBlockedError) {
      res.set("Retry-After", String(err.retryAfterSeconds));
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    throw err;
  }

  const ok = await bcrypt.compare(password, access ? access.acce_password_hash : DUMMY_HASH);
  if (!access || !ok) {
    await loginGuard.recordFailure(attempt);
    return res.status(401).json({ error: "Usuario/correo o contraseña incorrectos." });
  }

  const row = await userModel.findById(access.acce_user_id);
  if (!row.is_active) return res.status(403).json({ error: "Tu cuenta está bloqueada." });

  // Verificación en dos pasos: la contraseña es correcta, pero la sesión
  // solo se entrega con el código de la app (ver loginSecondStep).
  if (await twoFactor.isEnabled(row.id)) {
    const challenge = signToken({ uid: row.id, tv: Number(row.token_version || 0), purpose: "2fa", idf: identifier, weak: weakPassword(password, row) }, "5m");
    return res.json({ twoFactorRequired: true, challenge });
  }

  await loginGuard.recordSuccess(attempt);
  res.json({ token: tokenFor(row), user: userModel.rowToUser(row), passwordWeak: weakPassword(password, row) });
});

// La contraseña con la que entró ya no cumple la política (cuentas
// creadas antes): no se bloquea, se le recomienda cambiarla.
const weakPassword = (password, row) => passwordPolicy.check(password, policyUser(row)).length > 0;

// Segundo paso del inicio de sesión: código de 6 dígitos o de respaldo.
const loginSecondStep = asyncHandler(async (req, res) => {
  let payload;
  try {
    payload = verifyToken(String(req.body?.challenge || ""));
  } catch {
    return res.status(401).json({ error: "Pasaron más de 5 minutos. Inicia sesión de nuevo.", code: "CHALLENGE_EXPIRED" });
  }
  if (payload.purpose !== "2fa") return res.status(401).json({ error: "Solicitud inválida." });
  const row = await userModel.findById(payload.uid);
  if (!row || Number(row.token_version || 0) !== Number(payload.tv || 0)) {
    return res.status(401).json({ error: "Inicia sesión de nuevo.", code: "CHALLENGE_EXPIRED" });
  }
  if (!row.is_active) return res.status(403).json({ error: "Tu cuenta está bloqueada." });

  const access = await authModel.getAccessByUserId(row.id);
  const attempt = { identifier: payload.idf || row.email, ip: req.ip, access };
  try {
    await loginGuard.assertCanAttempt(attempt);
  } catch (err) {
    if (err instanceof loginGuard.LoginBlockedError) {
      res.set("Retry-After", String(err.retryAfterSeconds));
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    throw err;
  }
  if (!(await twoFactor.checkCode(row.id, req.body?.code))) {
    await loginGuard.recordFailure(attempt);
    return res.status(401).json({ error: "El código no es correcto o ya se usó." });
  }
  await loginGuard.recordSuccess(attempt);
  res.json({ token: tokenFor(row), user: userModel.rowToUser(row), passwordWeak: !!payload.weak });
});

const me = asyncHandler(async (req, res) => {
  res.json({ user: userModel.rowToUser(req.userRow) });
});

const updateMe = asyncHandler(async (req, res) => {
  const patch = {};
  if (req.body.nombre !== undefined) {
    const { firstName, lastName } = splitName(req.body.nombre);
    patch.firstName = firstName;
    patch.lastName = lastName;
  }
  if (req.body.telefono !== undefined) {
    const phone = String(req.body.telefono || "").trim();
    const digits = phone.replace(/\D/g, "");
    if (!/^[0-9+\-\s()]{7,20}$/.test(phone) || digits.length < 7 || digits.length > 15) {
      return res.status(400).json({ error: "Usa un teléfono válido (por ejemplo 300 123 4567).", fields: { telefono: "Teléfono inválido." } });
    }
    patch.phone = phone;
  }
  // Ubicación: solo municipios de la lista oficial (DANE).
  if (req.body.cityCode !== undefined) {
    const place = resolveCity(req.body.departmentCode, req.body.cityCode);
    if (!place) return res.status(400).json({ error: "Selecciona un departamento y una ciudad válidos.", fields: { cityCode: "Inválido." } });
    Object.assign(patch, { department: place.department, city: place.city, cityCode: place.cityCode });
  }
  if (req.body.address !== undefined) {
    const address = String(req.body.address || "").trim();
    if (address.length < 5 || address.length > 200) {
      return res.status(400).json({ error: "Escribe una dirección válida (entre 5 y 200 caracteres).", fields: { address: "Inválida." } });
    }
    patch.address = address;
  }
  const previousAvatar = req.userRow.avatar_url || null;
  if (req.body.profileImage !== undefined) patch.avatarUrl = resolveAvatar(req.body.profileImage, previousAvatar);
  if (req.body.companyName !== undefined) patch.companyName = req.body.companyName;
  if (req.body.companyRut !== undefined) patch.companyRut = req.body.companyRut;
  if (req.body.sexId !== undefined) patch.sexId = req.body.sexId || null;
  if (req.body.genderId !== undefined) patch.genderId = req.body.genderId || null;
  if (req.body.genderOther !== undefined) patch.genderOther = String(req.body.genderOther || "").trim().slice(0, 50) || null;

  // El número de documento (cédula) solo se puede fijar una vez, por
  // seguridad: si el usuario ya tiene uno guardado, se ignora
  // silenciosamente cualquier intento de cambiarlo desde el perfil.
  const hasDocument = !!(req.userRow.document_number && String(req.userRow.document_number).trim());
  if (!hasDocument && req.body.documentNumber !== undefined && String(req.body.documentNumber).trim()) {
    const cleanDoc = String(req.body.documentNumber).trim();
    if (!/^[A-Za-z0-9]{3,30}$/.test(cleanDoc)) {
      return res.status(400).json({ error: "El número de documento debe tener entre 3 y 30 letras o números.", fields: { documentNumber: "Usa entre 3 y 30 letras o números." } });
    }
    if (await userModel.documentExists(cleanDoc)) {
      return res.status(409).json({ error: "Ya existe una cuenta con ese número de documento.", fields: { documentNumber: "Ya existe una cuenta con ese número de documento." } });
    }
    patch.documentNumber = cleanDoc;
    const typeId = req.body.documentTypeId || req.userRow.document_type_id || null;
    if (typeId) patch.documentTypeId = typeId;
  }

  try {
    await userModel.updateProfile(req.userId, patch);
  } catch (err) {
    if (patch.avatarUrl !== previousAvatar) imageStore.deleteStored(patch.avatarUrl);
    throw err;
  }
  if (patch.avatarUrl !== undefined && patch.avatarUrl !== previousAvatar) imageStore.deleteStored(previousAvatar);
  const row = await userModel.findById(req.userId);
  res.json({ user: userModel.rowToUser(row) });
});

// POST /verify-password { currentPassword } — primer paso del cambio de
// contraseña en el perfil: confirma que quien está frente a la pantalla
// conoce la contraseña actual antes de mostrar los campos nuevos. (El
// cambio vuelve a comprobarla; esto no reemplaza esa validación.)
const verifyPassword = asyncHandler(async (req, res) => {
  const { currentPassword } = req.body || {};
  if (typeof currentPassword !== "string" || !currentPassword) {
    return res.status(400).json({ error: "Escribe tu contraseña actual.", fields: { currentPassword: "Obligatoria." } });
  }
  const access = await authModel.getAccessByUserId(req.userId);
  const ok = !!access && (await bcrypt.compare(currentPassword, access.acce_password_hash));
  if (!ok) {
    return res.status(403).json({ error: "La contraseña actual no es correcta.", fields: { currentPassword: "No es correcta." } });
  }
  res.json({ ok: true });
});

// POST /change-password { currentPassword, newPassword, confirmPassword }
// Desde el perfil (con sesión). Todo se valida aquí, no solo en el navegador.
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  if (typeof currentPassword !== "string" || !currentPassword) {
    return res.status(400).json({ error: "Escribe tu contraseña actual.", fields: { currentPassword: "Obligatoria." } });
  }
  // La contraseña actual se comprueba PRIMERO. (403 y no 401, para que
  // el navegador no lo confunda con una sesión vencida.)
  const access = await authModel.getAccessByUserId(req.userId);
  const ok = !!access && (await bcrypt.compare(currentPassword, access.acce_password_hash));
  if (!ok) {
    return res.status(403).json({ error: "La contraseña actual no es correcta.", fields: { currentPassword: "No es correcta." } });
  }
  if (typeof newPassword === "string" && newPassword && (await bcrypt.compare(newPassword, access.acce_password_hash))) {
    return res.status(400).json({ error: "La nueva contraseña debe ser diferente de la actual.", fields: { newPassword: "Debe ser diferente." } });
  }
  const problem = await newPasswordProblem(newPassword, confirmPassword === undefined ? "" : confirmPassword, req.userRow);
  if (problem) return res.status(400).json({ error: problem, fields: { newPassword: problem } });
  const hash = await bcrypt.hash(newPassword, 10);
  // Incrementa la versión de sesión: se cierran TODAS las sesiones,
  // incluida esta; el usuario debe iniciar sesión otra vez.
  await authModel.updatePasswordHash(req.userId, hash);
  res.json({ ok: true, sessionsClosed: true });
});

const deleteAccount = asyncHandler(async (req, res) => {
  await userModel.setActive(req.userId, false);
  res.json({ ok: true });
});

// Dirección pública del FRONTEND para armar el enlace del correo.
// FRONTEND_URL (o APP_URL, el nombre anterior). En desarrollo, si no
// está definida, se usa la dirección por la que llegó la petición
// (backend y frontend comparten puerto). En producción es obligatoria:
// no se confía en el header Host.
function frontendBaseUrl(req) {
  const fromEnv = String(process.env.FRONTEND_URL || process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  return process.env.NODE_ENV === "production" ? "" : `${req.protocol}://${req.get("host")}`;
}

// POST /forgot-password { email } — responde igual exista o no la cuenta.
// POST /register/resend-code { email, firstName } — vuelve a enviar el
// código del registro (con espera mínima entre envíos).
const resendRegisterCode = asyncHandler(async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Escribe un correo válido." });
  if (!registerCode.required()) return res.json({ ok: true, required: false });
  if (await userModel.findByEmail(email)) return res.status(409).json({ error: "Ya existe una cuenta con ese correo." });
  try {
    await registerCode.send(email, String(req.body?.firstName || "").trim().slice(0, 60));
  } catch (err) {
    if (err instanceof registerCode.CodeError) return res.status(err.status).json({ error: err.message, code: err.code });
    throw err;
  }
  res.json({ ok: true, minutes: registerCode.MINUTOS_VIGENCIA });
});

const forgotPassword = asyncHandler(async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const row = email ? await userModel.findByEmail(email) : null;
  if (row && row.is_active) {
    const token = crypto.randomBytes(32).toString("hex");
    await authModel.createPasswordRecovery(row.id, sha256(token), RECOVERY_MINUTES);
    const base = frontendBaseUrl(req);
    const link = `${base}/reset-password?token=${token}`;
    try {
      if (mailer.isConfigured() && base) {
        await require("../services/emails.service").passwordReset({ to: row.email, name: row.first_name, link, minutes: RECOVERY_MINUTES });
      } else if (process.env.NODE_ENV !== "production") {
        // Desarrollo sin SMTP: el enlace sale por la consola del servidor.
        console.log(`[recuperar-password] (SMTP sin configurar) enlace para ${row.email}: ${link}`);
      } else {
        console.error("[recuperar-password] No se envió el correo: configura SMTP_HOST y FRONTEND_URL en backend/.env.");
      }
    } catch (err) {
      console.error("[recuperar-password] Falló el envío del correo:", err.message);
    }
  }
  res.json({ ok: true });
});

const RECOVERY_ERRORS = {
  INVALID: { status: 400, error: "El enlace de recuperación no es válido." },
  USED: { status: 410, error: "Este enlace de recuperación ya fue utilizado o fue reemplazado por uno más reciente. Solicita uno nuevo." },
  EXPIRED: { status: 410, error: "Este enlace de recuperación ha expirado. Solicita uno nuevo." },
};

function recoveryFailure(res, state) {
  const e = RECOVERY_ERRORS[state] || RECOVERY_ERRORS.INVALID;
  return res.status(e.status).json({ error: e.error, code: `TOKEN_${state}` });
}

const isTokenFormat = (token) => typeof token === "string" && /^[a-f0-9]{64}$/.test(token);

// POST /reset-password/validate { token } — la pantalla lo consulta al
// abrirse, para avisar de una vez si el enlace venció o ya se usó.
const validateResetToken = asyncHandler(async (req, res) => {
  const { token } = req.body || {};
  if (!isTokenFormat(token)) return recoveryFailure(res, "INVALID");
  const state = await authModel.inspectRecoveryToken(sha256(token));
  if (state !== "VALID") return recoveryFailure(res, state);
  res.json({ valid: true });
});

// POST /reset-password { token, newPassword, confirmPassword }
const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword, confirmPassword } = req.body || {};
  if (!isTokenFormat(token)) return recoveryFailure(res, "INVALID");
  const ownerId = await authModel.recoveryUserId(sha256(token));
  if (!ownerId) return recoveryFailure(res, await authModel.inspectRecoveryToken(sha256(token)));
  const problem = await newPasswordProblem(newPassword, confirmPassword === undefined ? "" : confirmPassword, await userModel.findById(ownerId));
  if (problem) return res.status(400).json({ error: problem, fields: { newPassword: problem } });
  const hash = await bcrypt.hash(newPassword, 10);
  // Canjea el token (un solo uso), cambia la contraseña, levanta el modo
  // protegido de la cuenta y cierra todas las sesiones abiertas.
  const state = await authModel.resetPasswordWithToken(sha256(token), hash);
  if (state !== "OK") return recoveryFailure(res, state);
  res.json({ ok: true, sessionsClosed: true });
});

module.exports = {
  loginSecondStep, verifyPassword, register, resendRegisterCode, login, me, updateMe, changePassword, deleteAccount, forgotPassword, validateResetToken, resetPassword };
