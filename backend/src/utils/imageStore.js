const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// ============================================================
// Imágenes de productos como ARCHIVOS (backend/uploads/products/)
// en vez de texto base64 dentro de MySQL.
//
// El navegador sigue enviando la imagen como data URL (base64), igual
// que antes; aquí se valida, se guarda en disco con un nombre aleatorio
// y en la base solo queda la ruta corta: /uploads/products/<id>.jpg
// app.js sirve esa carpeta en /uploads.
// ============================================================

const UPLOAD_ROOT = path.resolve(process.env.UPLOADS_DIR || path.join(__dirname, "../../uploads"));
const PRODUCTS_DIR = path.join(UPLOAD_ROOT, "products");
const PUBLIC_PREFIX = "/uploads/products/";
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB por imagen
const MAX_IMAGES = 5;

const STORED_RE = /^\/uploads\/products\/[a-f0-9]{32}\.(jpg|png|webp|gif)$/;
// Además de productos: fotos de perfil y fotos enviadas por el chat.
const STORED_ANY_RE = /^\/uploads\/(products|avatars|chat)\/[a-f0-9]{32}\.(jpg|png|webp|gif)$/;

// Se verifica el contenido real (no solo lo que dice el data URL).
function detectType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 12 && buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "webp";
  if (buf.length > 6 && ["GIF87a", "GIF89a"].includes(buf.slice(0, 6).toString("ascii"))) return "gif";
  return null;
}

// ------------------------------------------------------------
// Optimización (con sharp, si está instalado): se reduce a un tamaño
// razonable, se recomprime y se le quitan los metadatos EXIF (que
// pueden traer la ubicación GPS de quien tomó la foto). Corre en segundo
// plano después de guardar: la petición no espera. El nombre y el
// formato del archivo no cambian, así que la ruta en MySQL sigue igual.
// ------------------------------------------------------------
let sharp = null;
try { sharp = require("sharp"); } catch { sharp = null; }
const MAX_SIDE = { products: 1600, chat: 1600, avatars: 512 };

async function optimizeFile(file, maxSide = 1600) {
  if (!sharp) return false;
  const ext = path.extname(file).slice(1).toLowerCase();
  if (!["jpg", "png", "webp"].includes(ext)) return false; // GIF: puede ser animado
  const input = await fs.promises.readFile(file);
  const img = sharp(input, { failOn: "none" });
  const meta = await img.metadata();
  const resized = Math.max(meta.width || 0, meta.height || 0) > maxSide;
  let pipe = img.rotate().resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true });
  if (ext === "jpg") pipe = pipe.jpeg({ quality: 82, mozjpeg: true });
  else if (ext === "png") pipe = pipe.png({ compressionLevel: 9, palette: !meta.hasAlpha });
  else pipe = pipe.webp({ quality: 80 });
  const out = await pipe.toBuffer();
  // Sin cambio de tamaño ni metadatos, solo vale la pena si ahorra un 10%:
  // así una foto ya optimizada no se recomprime (y pierde calidad) cada vez.
  if (!resized && !meta.exif && out.length > input.length * 0.9) return false;
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(tmp, out);
  await fs.promises.rename(tmp, file);
  return true;
}

function optimizeLater(file, kind) {
  optimizeFile(file, MAX_SIDE[kind] || 1600).catch((err) => {
    console.warn("No se pudo optimizar la imagen", path.basename(file), "-", err.message);
  });
}

class ImageError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
    this.expose = true;
  }
}

function isStoredPath(value) {
  return typeof value === "string" && STORED_RE.test(value);
}

function writeDataUrl(dataUrl, kind = "products") {
  const match = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new ImageError("Formato de imagen no válido.");
  const buf = Buffer.from(match[1].replace(/\s/g, ""), "base64");
  if (buf.length === 0) throw new ImageError("La imagen está vacía.");
  if (buf.length > MAX_BYTES) throw new ImageError("Cada imagen puede pesar máximo 5 MB.");
  const ext = detectType(buf);
  if (!ext) throw new ImageError("Solo se permiten imágenes JPG, PNG, WEBP o GIF.");

  const dir = path.join(UPLOAD_ROOT, kind);
  fs.mkdirSync(dir, { recursive: true });
  const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(dir, name), buf, { flag: "wx" });
  optimizeLater(path.join(dir, name), kind);
  return `/uploads/${kind}/${name}`;
}

// Una sola imagen (foto de perfil o foto del chat). `kind` = "avatars" | "chat".
function storeSingle(dataUrl, kind) {
  if (!["avatars", "chat"].includes(kind)) throw new Error(`Carpeta de imágenes inválida: ${kind}`);
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image")) throw new ImageError("Formato de imagen no válido.");
  return writeDataUrl(dataUrl, kind);
}

function isStoredAny(value, kind = null) {
  return typeof value === "string" && STORED_ANY_RE.test(value) && (!kind || value.startsWith(`/uploads/${kind}/`));
}

// Borra un archivo guardado (cualquier carpeta). Ignora lo que no sea una ruta nuestra.
function deleteStored(value) {
  if (!isStoredAny(value)) return;
  fs.promises.unlink(path.join(UPLOAD_ROOT, value.slice("/uploads/".length))).catch(() => {});
}

/**
 * Convierte la lista que manda el formulario en rutas guardadas.
 * - "data:image/...;base64,..." → se guarda como archivo nuevo
 * - "/uploads/products/x.jpg"  → se conserva (imagen que ya existía)
 * - cualquier otra cosa (p. ej. la imagen genérica de relleno) se ignora
 */
function storeImages(list) {
  const input = (Array.isArray(list) ? list : typeof list === "string" ? [list] : [])
    .filter((item) => typeof item === "string" && (isStoredPath(item) || item.startsWith("data:image")));
  // Se valida la cantidad ANTES de escribir nada en disco.
  if (input.length > MAX_IMAGES) throw new ImageError(`Máximo ${MAX_IMAGES} imágenes por producto.`);
  const result = [];
  const written = [];
  for (const item of input) {
    if (isStoredPath(item)) {
      if (fs.existsSync(path.join(PRODUCTS_DIR, path.basename(item)))) result.push(item);
    } else {
      try {
        const stored = writeDataUrl(item);
        written.push(stored);
        result.push(stored);
      } catch (err) {
        deleteUnused(written, []); // si una falla, no deja archivos a medias
        throw err;
      }
    }
  }
  return result;
}

// Borra del disco las imágenes que ya no usa el producto.
function deleteUnused(before, after) {
  const keep = new Set(after || []);
  for (const item of before || []) {
    if (isStoredPath(item) && !keep.has(item)) {
      fs.promises.unlink(path.join(PRODUCTS_DIR, path.basename(item))).catch(() => {});
    }
  }
}

module.exports = {
  UPLOAD_ROOT, PRODUCTS_DIR, MAX_IMAGES, ImageError, isStoredPath, storeImages, deleteUnused, writeDataUrl,
  storeSingle, isStoredAny, deleteStored, optimizeFile, MAX_SIDE,
};
