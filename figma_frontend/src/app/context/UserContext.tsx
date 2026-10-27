import { createContext, useContext, useState, ReactNode, useEffect } from "react";
import { api, getToken, setToken, ApiError, AUTH_CHANGE_EVENT } from "../../lib/api";

export interface User {
  id: string;
  nombre: string;
  firstName?: string;
  lastName?: string;
  email: string;
  telefono: string;
  department?: string;
  departmentCode?: string;
  city?: string;
  cityCode?: string;
  address?: string;
  username?: string;
  rol: "comprador" | "vendedor" | "admin";
  profileImage: string | null;
  isCompany?: boolean;
  companyName?: string;
  companyRut?: string;
  documentTypeId?: string;
  documentType?: string;
  documentNumber?: string;
  sexId?: string;
  sex?: string;
  genderId?: string;
  gender?: string;
  genderOther?: string;
}

export interface RegisterResult {
  ok: boolean;
  error?: string;
  fields?: Record<string, string>;
  /** p. ej. EMAIL_CODE_REQUIRED: se envió un código al correo. */
  code?: string;
}

export interface RegisterInput {
  firstName: string;
  lastName: string;
  documentTypeId: string;
  documentNumber: string;
  email: string;
  telefono: string;
  departmentCode: string;
  cityCode: string;
  address: string;
  confirmPassword: string;
  sexId: string;
  genderId?: string;
  genderOther?: string;
  username: string;
  rol: "comprador" | "vendedor";
  password: string;
  profileImage?: string | null;
  isCompany?: boolean;
  companyName?: string;
  companyRut?: string;
  acceptTerms: boolean; // consentimiento explícito (casilla del registro)
  emailCode?: string; // código que llegó al correo
}

interface UserContextType {
  currentUser: User | null;
  loading: boolean;
  // true si entró; si no, el mensaje del servidor (clave incorrecta, bloqueo temporal…).
  /** true = sesión iniciada; string = error; { challenge } = falta el código de dos pasos. */
  login: (email: string, password: string, remember?: boolean) => Promise<true | string | { challenge: string }>;
  loginSecondStep: (challenge: string, code: string, remember?: boolean) => Promise<true | string>;
  register: (user: RegisterInput) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  updateProfile: (updates: Partial<User>) => Promise<void>;
  deleteAccount: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<boolean>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

// La contraseña con la que se entró no cumple la política actual: el
// inicio muestra un aviso para cambiarla (dura lo que dure la pestaña).
export const CLAVE_DEBIL_KEY = "mgyj_clave_debil";
function marcarClaveDebil(debil?: boolean) {
  try {
    if (debil) sessionStorage.setItem(CLAVE_DEBIL_KEY, "1");
    else sessionStorage.removeItem(CLAVE_DEBIL_KEY);
  } catch { /* almacenamiento no disponible */ }
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Si el servidor cerró la sesión (p. ej. la contraseña se cambió desde
  // otro dispositivo), se sale también en esta pestaña.
  useEffect(() => {
    const onAuthChange = (e: Event) => {
      const detail = (e as CustomEvent<{ token: string | null; reason?: string }>).detail;
      if (detail?.token) return;
      setCurrentUser(null);
      if (detail?.reason) alert(detail.reason);
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
  }, []);

  useEffect(() => {
    const init = async () => {
      const token = getToken();
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const { user } = await api.get<{ user: User }>("/auth/me");
        setCurrentUser(user);
      } catch (err) {
        // Solo se cierra la sesión si el servidor la rechazó (token
        // vencido o cuenta bloqueada). Un fallo de red o un error 500
        // momentáneo no debe sacar al usuario.
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setToken(null);
        }
        setCurrentUser(null);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  const login = async (email: string, password: string, remember = false): Promise<true | string | { challenge: string }> => {
    try {
      const resp = await api.post<{ token: string; user: User; twoFactorRequired?: boolean; challenge?: string; passwordWeak?: boolean }>("/auth/login", { email, password });
      if (resp.twoFactorRequired && resp.challenge) return { challenge: resp.challenge };
      marcarClaveDebil(resp.passwordWeak);
      const { token, user } = resp;
      setToken(token, undefined, remember);
      setCurrentUser(user);
      return true;
    } catch (err) {
      console.error("login error:", err instanceof ApiError ? err.message : err);
      return err instanceof ApiError ? err.message : "No hay conexión con el servidor.";
    }
  };

  const loginSecondStep = async (challenge: string, code: string, remember = false): Promise<true | string> => {
    try {
      const { token, user, passwordWeak } = await api.post<{ token: string; user: User; passwordWeak?: boolean }>("/auth/login/2fa", { challenge, code });
      marcarClaveDebil(passwordWeak);
      setToken(token, undefined, remember);
      setCurrentUser(user);
      return true;
    } catch (err) {
      return err instanceof ApiError ? err.message : "No hay conexión con el servidor.";
    }
  };

  const register = async (user: RegisterInput): Promise<RegisterResult> => {
    try {
      const { token, user: created } = await api.post<{ token: string; user: User }>("/auth/register", {
        firstName: user.firstName,
        lastName: user.lastName,
        documentTypeId: user.documentTypeId,
        documentNumber: user.documentNumber,
        email: user.email,
        telefono: user.telefono,
        departmentCode: user.departmentCode,
        cityCode: user.cityCode,
        address: user.address,
        confirmPassword: user.confirmPassword,
        sexId: user.sexId,
        genderId: user.genderId || null,
        genderOther: user.genderOther || null,
        username: user.username,
        rol: user.rol,
        password: user.password,
        profileImage: user.profileImage ?? null,
        isCompany: user.isCompany ?? false,
        companyName: user.companyName || null,
        companyRut: user.companyRut || null,
        acceptTerms: user.acceptTerms === true,
        emailCode: user.emailCode || undefined,
      });
      setToken(token);
      setCurrentUser(created);
      return { ok: true };
    } catch (err) {
      console.error("register error:", err instanceof ApiError ? err.message : err);
      if (err instanceof ApiError) return { ok: false, error: err.message, fields: err.fields, code: err.code };
      return { ok: false, error: "No hay conexión con el servidor." };
    }
  };

  const logout = async () => {
    setToken(null);
    setCurrentUser(null);
  };

  const updateProfile = async (updates: Partial<User>) => {
    if (!currentUser) return;
    const patch: Record<string, unknown> = {};
    if (updates.nombre !== undefined) patch.nombre = updates.nombre;
    if (updates.telefono !== undefined) patch.telefono = updates.telefono;
    if (updates.cityCode !== undefined) {
      patch.departmentCode = updates.departmentCode;
      patch.cityCode = updates.cityCode;
    }
    if (updates.address !== undefined) patch.address = updates.address;
    if (updates.profileImage !== undefined) patch.profileImage = updates.profileImage;
    if (updates.companyName !== undefined) patch.companyName = updates.companyName;
    if (updates.companyRut !== undefined) patch.companyRut = updates.companyRut;
    if (updates.sexId !== undefined) patch.sexId = updates.sexId;
    if (updates.genderId !== undefined) patch.genderId = updates.genderId;
    if (updates.genderOther !== undefined) patch.genderOther = updates.genderOther;
    // El backend ignora esto si ya había un número de documento guardado.
    if (updates.documentNumber !== undefined) patch.documentNumber = updates.documentNumber;
    if (updates.documentTypeId !== undefined) patch.documentTypeId = updates.documentTypeId;
    const { user } = await api.patch<{ user: User }>("/auth/me", patch);
    setCurrentUser(user);
  };

  const deleteAccount = async () => {
    if (!currentUser) return;
    await api.post("/auth/delete-account");
    await logout();
  };

  const sendPasswordReset = async (email: string): Promise<boolean> => {
    try {
      await api.post("/auth/forgot-password", { email });
      return true;
    } catch {
      return false;
    }
  };

  return (
    <UserContext.Provider value={{
      currentUser, loading,
      login, loginSecondStep, register, logout,
      updateProfile, deleteAccount, sendPasswordReset,
    }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (!context) throw new Error("useUser must be used within a UserProvider");
  return context;
}
