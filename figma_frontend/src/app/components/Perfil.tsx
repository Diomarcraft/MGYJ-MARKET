import { motion } from "motion/react";
import { ArrowLeft, Mail, Phone, User, Lock, Trash2, Save, Camera, Building2, IdCard, ShieldCheck, Eye, EyeOff, CheckCircle } from "lucide-react";
import { useState, useEffect } from "react";
import { useUser } from "../context/UserContext";
import { api, ApiError } from "../../lib/api";
import { useColombia } from "../data/colombia";
import { optimizarImagen } from "../../lib/imagenes";
import { DosPasos } from "./DosPasos";
import { AvisosWhatsapp } from "./AvisosWhatsapp";
import { CategoriasVendedor } from "./CategoriasVendedor";
import { BarraPagina } from "./BarraPagina";
import { RequisitosContrasena, cumpleRequisitos } from "./RequisitosContrasena";

interface PerfilProps {
  onNavigate: (view: string) => void;
  userRole: "comprador" | "vendedor" | "admin";
}

interface CatalogItem { id: string; code: string; name: string }
interface Catalogs { documentTypes: CatalogItem[]; sexes: CatalogItem[]; genders: CatalogItem[] }

const fieldCls = "w-full px-4 py-3 bg-input-background rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-[#1a2e5a]";
const lockedCls = "w-full px-4 py-3 bg-muted text-muted-foreground rounded-lg border border-border cursor-not-allowed";

export function Perfil({ onNavigate, userRole }: PerfilProps) {
  const { currentUser, updateProfile, deleteAccount, logout } = useUser();

  const [nombre, setNombre] = useState(currentUser?.nombre || "");
  const [telefono, setTelefono] = useState(currentUser?.telefono || "");
  const { departamentos, municipiosDe } = useColombia();
  const [departmentCode, setDepartmentCode] = useState(currentUser?.departmentCode || "");
  const [cityCode, setCityCode] = useState(currentUser?.cityCode || "");
  const [address, setAddress] = useState(currentUser?.address || "");
  const [companyName, setCompanyName] = useState(currentUser?.companyName || "");
  const [companyRut, setCompanyRut] = useState(currentUser?.companyRut || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  // Paso 1: verificar la contraseña actual. Solo después aparecen los
  // campos de la nueva. La verificación vence a los 5 minutos.
  const [passwordVerified, setPasswordVerified] = useState(false);
  const [verifying, setVerifying] = useState(false);
  // Evita que el navegador rellene sola la contraseña actual: el campo es
  // de solo lectura hasta que el usuario lo enfoca.
  const [currentUnlocked, setCurrentUnlocked] = useState(false);
  useEffect(() => {
    if (!passwordVerified) return;
    const t = setTimeout(() => {
      setPasswordVerified(false);
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      setPasswordError("Pasaron 5 minutos: vuelve a escribir tu contraseña actual.");
    }, 5 * 60 * 1000);
    return () => clearTimeout(t);
  }, [passwordVerified]);

  const handleVerifyPassword = async () => {
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError("Escribe tu contraseña actual.");
      return;
    }
    setVerifying(true);
    try {
      await api.post("/auth/verify-password", { currentPassword });
      setPasswordVerified(true);
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "No hay conexión con el servidor.");
      if (err instanceof ApiError && err.status === 403) setPasswordVerified(false);
    } finally {
      setVerifying(false);
    }
  };

  const resetPasswordFlow = () => {
    setPasswordVerified(false);
    setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
    setPasswordError(null);
  };
  const [isLoading, setIsLoading] = useState(false);
  const [profileImage, setProfileImage] = useState<string | null>(currentUser?.profileImage || null);

  // Documento, sexo y género — se muestran los que ya se llenaron en
  // el registro. La cédula/documento solo se puede escribir UNA vez
  // (por seguridad); si ya existe, se muestra bloqueada.
  const hasDocument = !!currentUser?.documentNumber;
  const [catalogs, setCatalogs] = useState<Catalogs | null>(null);
  const [documentTypeId, setDocumentTypeId] = useState(currentUser?.documentTypeId || "");
  const [documentNumber, setDocumentNumber] = useState(currentUser?.documentNumber || "");
  const [sexId, setSexId] = useState(currentUser?.sexId || "");
  const [genderId, setGenderId] = useState(currentUser?.genderId || "");
  const [genderOther, setGenderOther] = useState(currentUser?.genderOther || "");
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    api.get<Catalogs>("/catalogs").then(setCatalogs).catch(() => setCatalogs(null));
  }, []);

  // Sincronizar cuando currentUser cambia (por ejemplo, tras cargar la sesión)
  useEffect(() => {
    if (!currentUser) return;
    setProfileImage(currentUser.profileImage);
    setNombre(currentUser.nombre || "");
    setTelefono(currentUser.telefono || "");
    setDepartmentCode(currentUser.departmentCode || "");
    setCityCode(currentUser.cityCode || "");
    setAddress(currentUser.address || "");
    setCompanyName(currentUser.companyName || "");
    setCompanyRut(currentUser.companyRut || "");
    setDocumentTypeId(currentUser.documentTypeId || "");
    setDocumentNumber(currentUser.documentNumber || "");
    setSexId(currentUser.sexId || "");
    setGenderId(currentUser.genderId || "");
    setGenderOther(currentUser.genderOther || "");
  }, [currentUser?.id, currentUser?.profileImage, currentUser?.documentNumber]);

  const isOtherGender = catalogs?.genders.find((g) => g.id === genderId)?.code === "OTHER";

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      optimizarImagen(file, { maxLado: 512 }).then(async (imageData) => {
        setProfileImage(imageData);
        await updateProfile({ profileImage: imageData });
      });
    }
  };

  const handleSaveProfile = async () => {
    setProfileError(null);
    if (isOtherGender && !genderOther.trim()) {
      setProfileError("Escribe cómo te identificas en el campo de género.");
      return;
    }
    if (departmentCode && !cityCode) {
      setProfileError("Selecciona tu ciudad o municipio.");
      return;
    }
    setIsLoading(true);
    const updates: Parameters<typeof updateProfile>[0] = {
      nombre, telefono, sexId, genderId,
      ...(cityCode ? { departmentCode, cityCode } : {}),
      ...(address.trim() ? { address: address.trim() } : {}),
      genderOther: isOtherGender ? genderOther.trim() : "",
    };
    if (currentUser?.isCompany) {
      updates.companyName = companyName;
      updates.companyRut = companyRut;
    }
    if (!hasDocument && documentNumber.trim()) {
      updates.documentNumber = documentNumber.trim();
      updates.documentTypeId = documentTypeId;
    }
    try {
      await updateProfile(updates);
      alert("Perfil actualizado exitosamente");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Error desconocido";
      setProfileError(message);
    } finally {
      setIsLoading(false);
    }
  };

  // Mismas reglas que "Crear contraseña nueva" (recuperación). El
  // servidor vuelve a validar todo; esto solo avisa antes de enviar.
  const personaPolitica = {
    email: currentUser?.email, username: currentUser?.username, firstName: currentUser?.firstName,
    lastName: currentUser?.lastName, documentNumber: currentUser?.documentNumber, isAdmin: userRole === "admin",
  };

  const handleChangePassword = async () => {
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError("Escribe tu contraseña actual.");
      return;
    }
    if (!newPassword || !confirmPassword) {
      setPasswordError("Escribe la nueva contraseña y su confirmación.");
      return;
    }
    if (!cumpleRequisitos(newPassword, personaPolitica)) {
      setPasswordError("La nueva contraseña no cumple los requisitos.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Las contraseñas nuevas no coinciden.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("La nueva contraseña debe ser diferente de la actual.");
      return;
    }
    setIsLoading(true);
    try {
      // El servidor vuelve a validar todo (contraseña actual primero).
      await api.post("/auth/change-password", { currentPassword, newPassword, confirmPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      // Cambiar la contraseña cierra todas las sesiones, incluida esta.
      alert("Contraseña actualizada. Por seguridad se cerraron todas tus sesiones: inicia sesión con tu nueva contraseña.");
      await logout();
      onNavigate("login");
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "No hay conexión con el servidor.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteAccountClick = async () => {
    const confirmation = confirm(
      "ADVERTENCIA: Estas seguro de que deseas eliminar tu cuenta?\n\n" +
      "Esta accion es PERMANENTE y NO SE PUEDE DESHACER.\n\n" +
      "Si eliminas tu cuenta:\n" +
      "- Perderas todos tus datos\n" +
      "- No podras recuperar tu cuenta\n" +
      "- Deberas crear una nueva cuenta para volver a usar MGYJ MARKET\n\n" +
      "Deseas continuar?"
    );
    if (confirmation) {
      await deleteAccount();
      alert("Tu cuenta ha sido eliminada.");
      onNavigate("login");
    }
  };

  return (
    <div className="size-full bg-[#f6f7fb] overflow-auto">
      <BarraPagina onNavigate={onNavigate} />
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <button aria-label="Volver"
            onClick={() => onNavigate("dashboard")}
            className="p-2 hover:bg-muted rounded-lg transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-foreground">Mi Perfil</h1>
        </div>

        {/* Avatar y rol */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-2xl shadow-lg p-8 border border-border mb-6"
        >
          <div className="flex items-center gap-6">
            <div className="relative">
              <div className="w-24 h-24 bg-gradient-to-br from-[#1a2e5a] to-[#2d7a3a] rounded-full flex items-center justify-center text-white overflow-hidden">
                {profileImage ? (
                  <img src={profileImage} alt="Perfil" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-12 h-12" />
                )}
              </div>
              <label className="absolute bottom-0 right-0 p-2 bg-[#1a2e5a] rounded-full cursor-pointer hover:bg-[#243d75] transition-colors">
                <Camera className="w-4 h-4 text-white" />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
            </div>
            <div>
              <h2 className="text-foreground mb-1">{nombre}</h2>
              {currentUser?.username && (
                <p className="text-sm text-muted-foreground mb-1">@{currentUser.username}</p>
              )}
              <span className={`inline-block px-3 py-1 rounded-full text-sm ${
                userRole === "admin" ? "bg-purple-100 text-purple-700" :
                userRole === "vendedor" ? "bg-blue-100 text-blue-700" :
                "bg-green-100 text-green-700"
              }`}>
                {userRole === "admin" ? "Administrador" : userRole === "vendedor" ? "Vendedor" : "Comprador"}
              </span>
            </div>
          </div>
        </motion.div>

        {/* Información personal */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-white rounded-2xl shadow-lg p-8 border border-border mb-6"
        >
          <h3 className="text-foreground mb-6">Información Personal</h3>

          <div className="space-y-4">
            <div>
              <label htmlFor="perfil-campo-1" className="block text-foreground mb-2">
                <User className="inline w-4 h-4 mr-2" />
                Nombre completo
              </label>
              <input id="perfil-campo-1"
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={fieldCls}
              />
            </div>

            <div>
              <label htmlFor="perfil-campo-2" className="block text-foreground mb-2">
                <Mail className="inline w-4 h-4 mr-2" />
                Correo electrónico
              </label>
              <input id="perfil-campo-2" type="email" value={currentUser?.email || ""} readOnly className={lockedCls} />
              <p className="text-xs text-muted-foreground mt-1">El correo no se puede cambiar desde aquí.</p>
            </div>

            <div>
              <label htmlFor="perfil-campo-3" className="block text-foreground mb-2">
                <Phone className="inline w-4 h-4 mr-2" />
                Teléfono
              </label>
              <input id="perfil-campo-3"
                type="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className={fieldCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="perfil-departamento" className="block text-foreground mb-2">Departamento</label>
                <select
                  id="perfil-departamento"
                  value={departmentCode}
                  onChange={(e) => { setDepartmentCode(e.target.value); setCityCode(""); }}
                  className={fieldCls}
                >
                  <option value="">Selecciona…</option>
                  {departamentos.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="perfil-ciudad" className="block text-foreground mb-2">Ciudad o municipio</label>
                <select
                  id="perfil-ciudad"
                  value={cityCode}
                  onChange={(e) => setCityCode(e.target.value)}
                  disabled={!departmentCode}
                  className={fieldCls}
                >
                  <option value="">{departmentCode ? "Selecciona…" : "Primero el departamento"}</option>
                  {municipiosDe(departmentCode).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="perfil-direccion" className="block text-foreground mb-2">Dirección</label>
              <input
                id="perfil-direccion"
                type="text"
                value={address}
                maxLength={200}
                autoComplete="street-address"
                placeholder="Calle 10 # 20-30, apto 401, barrio…"
                onChange={(e) => setAddress(e.target.value)}
                className={fieldCls}
              />
              <p className="text-xs text-muted-foreground mt-1">Se usa como dirección de entrega por defecto al comprar.</p>
            </div>

            {/* Documento — igual que en el registro, bloqueado una vez guardado */}
            <div className="pt-2 border-t border-border">
              <p className="text-sm font-semibold text-muted-foreground mb-3 flex items-center gap-2">
                <IdCard className="w-4 h-4" /> Documento de identidad
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="perfil-campo-4" className="block text-foreground mb-2">Tipo de documento</label>
                {hasDocument ? (
                  <input id="perfil-campo-4" value={currentUser?.documentType || "—"} readOnly className={lockedCls} />
                ) : (
                  <select id="perfil-campo-4"
                    value={documentTypeId}
                    onChange={(e) => setDocumentTypeId(e.target.value)}
                    className={fieldCls}
                  >
                    <option value="">Selecciona…</option>
                    {catalogs?.documentTypes.map((d) => (
                      <option key={d.id} value={d.id}>{d.code} · {d.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label htmlFor="perfil-campo-5" className="block text-foreground mb-2">Número de documento</label>
                <input id="perfil-campo-5"
                  value={documentNumber}
                  readOnly={hasDocument}
                  onChange={(e) => setDocumentNumber(e.target.value.replace(/[^A-Za-z0-9]/g, ""))}
                  placeholder={hasDocument ? undefined : "Aún no registrado"}
                  className={hasDocument ? lockedCls : fieldCls}
                />
              </div>
            </div>
            {hasDocument ? (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5 -mt-2">
                <ShieldCheck className="w-3.5 h-3.5" /> Tu documento ya quedó guardado y no se puede modificar, por seguridad.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground -mt-2">
                Aún no tienes un documento guardado. Complétalo y guarda — después no podrás cambiarlo.
              </p>
            )}

            {/* Sexo y género — siempre editables */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="perfil-campo-6" className="block text-foreground mb-2">Sexo</label>
                <select id="perfil-campo-6" value={sexId} onChange={(e) => setSexId(e.target.value)} className={fieldCls}>
                  <option value="">Sin especificar</option>
                  {catalogs?.sexes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="perfil-campo-7" className="block text-foreground mb-2">Género</label>
                <select id="perfil-campo-7"
                  value={genderId}
                  onChange={(e) => { setGenderId(e.target.value); setGenderOther(""); }}
                  className={fieldCls}
                >
                  <option value="">Sin especificar</option>
                  {catalogs?.genders.map((g) => (
                    <option key={g.id} value={g.id}>{g.code === "OTHER" ? "Otro" : g.name}</option>
                  ))}
                </select>
              </div>
            </div>
            {isOtherGender && (
              <div>
                <label htmlFor="perfil-campo-8" className="block text-foreground mb-2">Especifica tu género</label>
                <input id="perfil-campo-8"
                  value={genderOther}
                  maxLength={50}
                  onChange={(e) => setGenderOther(e.target.value)}
                  placeholder="Escribe cómo te identificas"
                  className={fieldCls}
                />
              </div>
            )}

            {currentUser?.isCompany && (
              <>
                <div className="pt-2 border-t border-border">
                  <p className="text-sm font-semibold text-muted-foreground mb-3 flex items-center gap-2">
                    <Building2 className="w-4 h-4" /> Información de Empresa
                  </p>
                </div>
                <div>
                  <label htmlFor="perfil-campo-9" className="block text-foreground mb-2">Nombre de la empresa</label>
                  <input id="perfil-campo-9"
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label htmlFor="perfil-campo-10" className="block text-foreground mb-2">RUT de la empresa</label>
                  <input id="perfil-campo-10"
                    type="text"
                    value={companyRut}
                    onChange={(e) => setCompanyRut(e.target.value)}
                    className={fieldCls}
                  />
                </div>
              </>
            )}
          </div>

          {profileError && (
            <p role="alert" className="mt-4 text-sm text-destructive">{profileError}</p>
          )}

          <motion.button
            onClick={handleSaveProfile}
            disabled={isLoading}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="mt-6 flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] text-white rounded-lg hover:opacity-95 transition-opacity disabled:opacity-50"
          >
            <Save className="w-5 h-5" />
            Guardar Cambios
          </motion.button>
        </motion.div>

        {/* Cambiar contraseña */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white rounded-2xl shadow-lg p-8 border border-border mb-6"
        >
          <h3 className="text-foreground mb-6">
            <Lock className="inline w-5 h-5 mr-2" />
            Cambiar Contraseña
          </h3>

          {!passwordVerified ? (
            <>
              <p className="text-sm text-muted-foreground mb-4">
                Por seguridad, primero confirma tu contraseña actual. Después podrás escribir la nueva.
              </p>
              <div>
                <label htmlFor="perfil-pwd-actual" className="block text-foreground mb-2">Contraseña actual</label>
                <div className="relative">
                  <input
                    id="perfil-pwd-actual"
                    type={showPasswords ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => { setCurrentPassword(e.target.value); setPasswordError(null); }}
                    onFocus={() => setCurrentUnlocked(true)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleVerifyPassword(); } }}
                    readOnly={!currentUnlocked}
                    placeholder="Escribe tu contraseña actual"
                    autoComplete="off"
                    name="verificar-contrasena-actual"
                    className={`${fieldCls} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    title={showPasswords ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                    aria-label={showPasswords ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                  >
                    {showPasswords ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <p className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg p-3" role="status">
                <CheckCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                Contraseña actual verificada. Ahora escribe la nueva.
                <button type="button" onClick={resetPasswordFlow} className="ml-auto text-xs text-[#1a2e5a] underline underline-offset-2">
                  Cancelar
                </button>
              </p>

              <div>
                <label htmlFor="perfil-pwd-nueva" className="block text-foreground mb-2">Nueva contraseña</label>
                <div className="relative">
                  <input
                    id="perfil-pwd-nueva"
                    type={showPasswords ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => { setNewPassword(e.target.value); setPasswordError(null); }}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    autoFocus
                    className={`${fieldCls} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    title={showPasswords ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                    aria-label={showPasswords ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                  >
                    {showPasswords ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                <RequisitosContrasena password={newPassword} persona={personaPolitica} />
              </div>

              <div>
                <label htmlFor="perfil-pwd-confirmar" className="block text-foreground mb-2">Confirmar nueva contraseña</label>
                <div className="relative">
                  <input
                    id="perfil-pwd-confirmar"
                    type={showPasswords ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => { setConfirmPassword(e.target.value); setPasswordError(null); }}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    className={`${fieldCls} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    title={showPasswords ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                    aria-label={showPasswords ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                  >
                    {showPasswords ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {passwordError && (
            <p role="alert" className="mt-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">{passwordError}</p>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            Por seguridad, al cambiar la contraseña se cierran todas tus sesiones y debes iniciar sesión de nuevo.
          </p>

          {!passwordVerified ? (
            <motion.button
              onClick={handleVerifyPassword}
              disabled={verifying || !currentPassword}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="mt-6 px-6 py-3 bg-[#1a2e5a] text-white rounded-lg hover:bg-[#243d75] transition-colors disabled:opacity-50"
            >
              {verifying ? "Verificando..." : "Verificar contraseña actual"}
            </motion.button>
          ) : (
          <motion.button
            onClick={handleChangePassword}
            disabled={isLoading}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="mt-6 px-6 py-3 bg-[#1a2e5a] text-white rounded-lg hover:bg-[#243d75] transition-colors disabled:opacity-50"
          >
            Cambiar contraseña
          </motion.button>
          )}
        </motion.div>

        {userRole === "vendedor" && <CategoriasVendedor />}

        <AvisosWhatsapp />

        <DosPasos destacado={userRole === "admin"} />

        {/* Zona peligrosa */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="bg-white rounded-2xl shadow-lg p-8 border border-red-200"
        >
          <h3 className="text-red-600 mb-2">Zona Peligrosa</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Una vez que elimines tu cuenta, no hay vuelta atrás. Por favor, ten cuidado.
          </p>

          <motion.button
            onClick={handleDeleteAccountClick}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="flex items-center gap-2 px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
          >
            <Trash2 className="w-5 h-5" />
            Eliminar mi cuenta
          </motion.button>
        </motion.div>
      </div>
    </div>
  );
}
