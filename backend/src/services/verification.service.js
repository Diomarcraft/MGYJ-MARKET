const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const pool = require("../config/database");
const { isAdminUser } = require("../utils/roles");

// ============================================================
// Verificación de identidad de vendedores. Antes de su PRIMER retiro,
// el vendedor envía foto de su documento (y del RUT si es empresa); un
// administrador la revisa y la aprueba o rechaza. Es la defensa básica
// contra cuentas falsas que venden, cobran y desaparecen.
//
// Las imágenes se guardan CIFRADAS (AES-256-GCM con
// PAYOUT_ENCRYPTION_KEY) en PRIVATE_UPLOADS_DIR, una carpeta que el
// servidor NO publica: solo un admin las ve, a través de la API.
//
// SELLER_VERIFICATION_REQUIRED=false desactiva la exigencia (no se recomienda).
// ============================================================

const PRIVATE_ROOT = path.resolve(process.env.PRIVATE_UPLOADS_DIR || path.join(__dirname, "../../private_uploads"));
const DIR = path.join(PRIVATE_ROOT, "verifications");
const MAX_BYTES = 6 * 1024 * 1024;
const DOC_TYPES = ["CC", "CE", "PPT", "PAS", "NIT"];

class VerificationError extends Error {
  constructor(message, status = 400, code) {
    super(message);
    this.status = status;
    this.expose = true;
    if (code) this.code = code;
  }
}

const required = () => process.env.SELLER_VERIFICATION_REQUIRED !== "false";

function key() {
  const hex = process.env.PAYOUT_ENCRYPTION_KEY || "";
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new VerificationError("Falta PAYOUT_ENCRYPTION_KEY en el servidor.", 503);
  return Buffer.from(hex, "hex");
}

function detectType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf.slice(0, 4).toString("hex") === "89504e47") return "image/png";
  if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.slice(0, 4).toString("ascii") === "%PDF") return "application/pdf";
  return null;
}

// data URL → archivo cifrado. Devuelve el nombre del archivo.
function storeEncrypted(dataUrl, label) {
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || ""));
  if (!m) throw new VerificationError(`Adjunta la ${label} (foto JPG/PNG o PDF).`);
  const buf = Buffer.from(m[2].replace(/\s/g, ""), "base64");
  if (!buf.length || buf.length > MAX_BYTES) throw new VerificationError(`La ${label} debe pesar máximo 6 MB.`);
  const type = detectType(buf);
  if (!type) throw new VerificationError(`La ${label} debe ser una imagen JPG, PNG, WEBP o un PDF.`);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const header = Buffer.from(type.padEnd(32, " "));
  const data = Buffer.concat([cipher.update(Buffer.concat([header, buf])), cipher.final()]);
  fs.mkdirSync(DIR, { recursive: true });
  const name = `${crypto.randomBytes(16).toString("hex")}.bin`;
  fs.writeFileSync(path.join(DIR, name), Buffer.concat([iv, cipher.getAuthTag(), data]), { flag: "wx", mode: 0o600 });
  return name;
}

function readDecrypted(name) {
  if (!/^[a-f0-9]{32}\.bin$/.test(String(name || ""))) return null;
  const file = path.join(DIR, name);
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  const plain = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
  return { type: plain.subarray(0, 32).toString().trim(), data: plain.subarray(32) };
}

function remove(names) {
  for (const n of names) if (n && /^[a-f0-9]{32}\.bin$/.test(n)) fs.promises.unlink(path.join(DIR, n)).catch(() => {});
}

const rowToVerification = (r) => r && ({
  id: Number(r.sver_id),
  userId: String(r.sver_user_id),
  status: r.sver_status,
  fullName: r.sver_full_name,
  docType: r.sver_doc_type,
  docNumber: r.sver_doc_number,
  hasBack: !!r.sver_back_file,
  hasRut: !!r.sver_rut_file,
  reviewNote: r.sver_review_note,
  reviewedAt: r.sver_reviewed_at,
  createdAt: r.sver_created_at,
});

async function latest(userId) {
  const [[row]] = await pool.query(
    `SELECT * FROM seller_verifications WHERE sver_user_id = ? ORDER BY sver_id DESC LIMIT 1`,
    [userId]
  );
  return row || null;
}

// Estado que ve el vendedor. Los admins no necesitan verificarse.
async function status(userId) {
  if (await isAdminUser(pool, userId)) return { required: false, status: "NOT_NEEDED", verification: null };
  const row = await latest(userId);
  return { required: required(), status: row ? row.sver_status : "NONE", verification: rowToVerification(row) };
}

// Lanza 403 si el vendedor aún no puede retirar.
async function assertCanWithdraw(userId) {
  if (!required()) return;
  const st = await status(userId);
  if (st.status === "NOT_NEEDED" || st.status === "APPROVED") return;
  const msg = st.status === "PENDING"
    ? "Estamos revisando tus documentos. Podrás retirar apenas aprobemos tu verificación (normalmente en 1 día hábil)."
    : st.status === "REJECTED"
      ? "Tu verificación fue rechazada. Revisa el motivo en tu billetera y vuelve a enviar los documentos."
      : "Antes de tu primer retiro debes verificar tu identidad. Envía la foto de tu documento desde tu billetera.";
  throw new VerificationError(msg, 403, "VERIFICATION_REQUIRED");
}

async function submit(userId, body = {}) {
  const current = await latest(userId);
  if (current?.sver_status === "PENDING") throw new VerificationError("Ya enviaste tus documentos: están en revisión.", 409);
  if (current?.sver_status === "APPROVED") throw new VerificationError("Tu identidad ya está verificada.", 409);

  const fullName = String(body.fullName || "").trim().replace(/\s+/g, " ");
  const docType = String(body.docType || "").toUpperCase();
  const docNumber = String(body.docNumber || "").replace(/[\s.]/g, "");
  if (fullName.length < 5 || fullName.split(" ").length < 2 || fullName.length > 150) {
    throw new VerificationError("Escribe tu nombre completo como aparece en el documento.");
  }
  if (!DOC_TYPES.includes(docType)) throw new VerificationError("Elige el tipo de documento.");
  if (!/^[0-9A-Za-z-]{5,20}$/.test(docNumber)) throw new VerificationError("Revisa el número del documento.");

  const written = [];
  try {
    const front = storeEncrypted(body.front, "foto del frente del documento"); written.push(front);
    const back = body.back ? storeEncrypted(body.back, "foto del respaldo del documento") : null; if (back) written.push(back);
    const rut = body.rut ? storeEncrypted(body.rut, "copia del RUT") : null; if (rut) written.push(rut);
    if (docType === "NIT" && !rut) throw new VerificationError("Para empresas (NIT) adjunta también el RUT.");
    const [r] = await pool.query(
      `INSERT INTO seller_verifications
        (sver_user_id, sver_full_name, sver_doc_type, sver_doc_number, sver_front_file, sver_back_file, sver_rut_file)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, fullName, docType, docNumber, front, back, rut]
    );
    return rowToVerification(await findById(r.insertId));
  } catch (err) {
    remove(written);
    throw err;
  }
}

async function findById(id) {
  const [[row]] = await pool.query(`SELECT * FROM seller_verifications WHERE sver_id = ?`, [id]);
  return row || null;
}

async function listForAdmin(statusFilter = "PENDING") {
  const params = [];
  let where = "";
  if (["PENDING", "APPROVED", "REJECTED"].includes(statusFilter)) { where = "WHERE v.sver_status = ?"; params.push(statusFilter); }
  const [rows] = await pool.query(
    `SELECT v.*, u.user_email AS email, CONCAT(u.user_first_name, ' ', u.user_last_name) AS account_name,
            u.user_document_number AS account_doc
     FROM seller_verifications v JOIN users u ON u.user_id = v.sver_user_id
     ${where} ORDER BY v.sver_id DESC LIMIT 200`,
    params
  );
  return rows.map((r) => ({ ...rowToVerification(r), email: r.email, accountName: r.account_name, accountDoc: r.account_doc }));
}

async function review(id, adminId, { action, note }) {
  if (!["approve", "reject"].includes(action)) throw new VerificationError("Acción inválida.");
  const cleanNote = String(note || "").trim().slice(0, 500);
  if (action === "reject" && cleanNote.length < 5) throw new VerificationError("Explica al vendedor por qué se rechaza (mínimo 5 caracteres).");
  const [r] = await pool.query(
    `UPDATE seller_verifications SET sver_status = ?, sver_review_note = ?, sver_reviewed_by = ?, sver_reviewed_at = NOW(6)
     WHERE sver_id = ? AND sver_status = 'PENDING'`,
    [action === "approve" ? "APPROVED" : "REJECTED", cleanNote || null, adminId, id]
  );
  if (r.affectedRows !== 1) throw new VerificationError("Esa verificación ya fue revisada o no existe.", 409);
  const row = await findById(id);
  // Documentos rechazados: no se guardan más de lo necesario.
  if (action === "reject") remove([row.sver_front_file, row.sver_back_file, row.sver_rut_file]);
  return rowToVerification(row);
}

async function file(id, kind) {
  const row = await findById(id);
  if (!row) return null;
  const name = { front: row.sver_front_file, back: row.sver_back_file, rut: row.sver_rut_file }[kind];
  return name ? readDecrypted(name) : null;
}

module.exports = { status, assertCanWithdraw, submit, listForAdmin, review, file, VerificationError, PRIVATE_ROOT, DOC_TYPES };
