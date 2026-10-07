// Cliente API — reemplaza a src/lib/supabase.ts.
// Habla con el backend Node/Express (ver carpeta /backend) usando
// fetch, tal como muestra la guía. Guarda el JWT en localStorage.

const API_URL = (import.meta as any).env?.VITE_API_URL || "/api";

const TOKEN_KEY = "mgyj_token";

// "Recordarme" marcado → localStorage (la sesión sigue al cerrar el
// navegador). Sin marcar → sessionStorage (se cierra con el navegador).
function safe<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

export function getToken(): string | null {
  return safe(() => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY), null);
}

// Evento simple para que otros contextos (ej. CartContext) sepan
// cuándo cambió la sesión, ya que no existe un "onAuthStateChange"
// como el de Supabase.
export const AUTH_CHANGE_EVENT = "mgyj-auth-change";

export function setToken(token: string | null, reason?: string, remember = true) {
  safe(() => {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  }, undefined);
  window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT, { detail: { token, reason } }));
}

export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  code?: string;
  constructor(message: string, status: number, fields?: Record<string, string>, code?: string) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });

  let data: any = null;
  const text = await res.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }

  if (!res.ok) {
    const message = data?.error || `Error ${res.status}`;
    // Sesión rechazada por el servidor (vencida, o cerrada porque la
    // contraseña cambió en otro dispositivo): se cierra también aquí.
    if (res.status === 401 && token && getToken() === token) {
      setToken(null, data?.code === "SESSION_REVOKED" ? message : undefined);
    }
    throw new ApiError(message, res.status, data?.fields, data?.code);
  }
  return data as T;
}

export const api = {
  get: <T,>(path: string) => request<T>(path, { method: "GET" }),
  post: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: "DELETE", body: body !== undefined ? JSON.stringify(body) : undefined }),
};
