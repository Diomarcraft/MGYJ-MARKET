// Reduce y comprime una foto en el navegador antes de subirla: una foto
// de celular (4000 px, 4–8 MB) queda en ~1600 px y unos cientos de KB.
// Se envía igual que antes (data URL base64); el servidor la valida.
// GIF se deja tal cual (puede ser animado).

const leer = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

const cargar = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo leer la imagen."));
    img.src = src;
  });

let webp: boolean | null = null;
function soportaWebp() {
  if (webp === null) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    webp = c.toDataURL("image/webp").startsWith("data:image/webp");
  }
  return webp;
}

export async function optimizarImagen(file: File, { maxLado = 1600, calidad = 0.82 } = {}): Promise<string> {
  const original = await leer(file);
  if (!file.type.startsWith("image/") || file.type === "image/gif") return original;
  try {
    const img = await cargar(original);
    const escala = Math.min(1, maxLado / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * escala));
    const h = Math.max(1, Math.round(img.naturalHeight * escala));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return original;
    const formato = soportaWebp() ? "image/webp" : "image/jpeg";
    if (formato === "image/jpeg") {
      // JPEG no tiene transparencia: fondo blanco en vez de negro.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    const comprimida = canvas.toDataURL(formato, calidad);
    // Si no ganamos nada (imagen pequeña ya optimizada), se deja la original.
    return escala === 1 && comprimida.length >= original.length ? original : comprimida;
  } catch {
    return original;
  }
}
