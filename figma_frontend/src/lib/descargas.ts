import { getToken } from "./api";

const API_URL = (import.meta as any).env?.VITE_API_URL || "/api";

// Descarga un archivo de la API (con la sesión) y lo guarda con el nombre
// que manda el servidor. Devuelve un mensaje de error o null.
export async function descargar(ruta: string, nombrePorDefecto: string): Promise<string | null> {
  try {
    const res = await fetch(`${API_URL}${ruta}`, { headers: { Authorization: `Bearer ${getToken() ?? ""}` } });
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      return j?.error || "No se pudo descargar el archivo.";
    }
    const nombre = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || nombrePorDefecto;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return null;
  } catch {
    return "No hay conexión con el servidor.";
  }
}
