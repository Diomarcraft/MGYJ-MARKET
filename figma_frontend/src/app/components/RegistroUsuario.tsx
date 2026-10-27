import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Building2, Check, Eye, EyeOff, MailCheck, ShoppingBag, Store } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useUser } from "../context/UserContext";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Checkbox } from "./ui/checkbox";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { useColombia } from "../data/colombia";
import { RequisitosContrasena, cumpleRequisitos } from "./RequisitosContrasena";

// Colores de MGYJ MARKET (los mismos del logo y de los botones de la app)
const NAVY = "#1a2e5a";
const GREEN = "#2d7a3a";

const focusBrand = "focus-visible:border-[#1a2e5a] focus-visible:ring-[#1a2e5a]/25";
const inputCls = `h-10 bg-input-background ${focusBrand}`;
const selectCls = `h-10 w-full bg-input-background ${focusBrand}`;

interface CatalogItem { id: string; code: string; name: string }
interface Catalogs { documentTypes: CatalogItem[]; sexes: CatalogItem[]; genders: CatalogItem[] }

type Role = "comprador" | "vendedor";

interface FormState {
  firstName: string;
  lastName: string;
  documentTypeId: string;
  documentNumber: string;
  email: string;
  phoneNumber: string;
  sexId: string;
  genderId: string;
  genderOther: string;
  departmentCode: string;
  cityCode: string;
  address: string;
  username: string;
  password: string;
  confirmPassword: string;
  rol: Role;
  isCompany: boolean;
  companyName: string;
  companyRut: string;
  acceptTerms: boolean;
}

const EMPTY: FormState = {
  firstName: "", lastName: "", documentTypeId: "", documentNumber: "",
  email: "", phoneNumber: "", sexId: "", genderId: "", genderOther: "",
  departmentCode: "", cityCode: "", address: "",
  username: "", password: "", confirmPassword: "", rol: "comprador",
  isCompany: false, companyName: "", companyRut: "", acceptTerms: false,
};

const ROLES: { value: Role; title: string; description: string; icon: typeof Store }[] = [
  { value: "comprador", title: "Comprador", description: "Compra productos, usa el carrito y escribe a los vendedores", icon: ShoppingBag },
  { value: "vendedor", title: "Vendedor", description: "Publica productos, gestiona tu inventario y mira tus estadísticas", icon: Store },
];

function validate(f: FormState): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.firstName.trim()) e.firstName = "Escribe los nombres.";
  if (!f.lastName.trim()) e.lastName = "Escribe los apellidos.";
  if (!f.documentTypeId) e.documentTypeId = "Selecciona el tipo de documento.";
  if (!/^[A-Za-z0-9]{3,30}$/.test(f.documentNumber.trim())) e.documentNumber = "Usa entre 3 y 30 letras o números.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = "Escribe un correo válido.";
  const phoneDigits = f.phoneNumber.replace(/\D/g, "");
  if (!f.phoneNumber.trim()) e.phoneNumber = "Escribe tu número de teléfono.";
  else if (!/^[0-9+\-\s()]{7,20}$/.test(f.phoneNumber.trim()) || phoneDigits.length < 7 || phoneDigits.length > 15) {
    e.phoneNumber = "Usa un teléfono válido (por ejemplo 300 123 4567).";
  }
  if (!f.departmentCode) e.departmentCode = "Selecciona tu departamento.";
  else if (!f.cityCode) e.cityCode = "Selecciona tu ciudad o municipio.";
  if (f.address.trim().length < 5) e.address = "Escribe tu dirección (por ejemplo: Calle 10 # 20-30, apto 401).";
  if (!/^[A-Za-z0-9._-]{4,50}$/.test(f.username.trim())) {
    e.username = "Usa 4 a 50 caracteres: letras, números, punto o guion.";
  }
  const persona = { email: f.email, username: f.username, firstName: f.firstName, lastName: f.lastName, documentNumber: f.documentNumber };
  if (!cumpleRequisitos(f.password, persona)) e.password = "La contraseña no cumple los requisitos de abajo.";
  else if (f.confirmPassword !== f.password) e.confirmPassword = "Las contraseñas no coinciden.";
  if (f.rol === "vendedor" && f.isCompany) {
    if (!f.companyName.trim()) e.companyName = "Escribe el nombre de la empresa.";
    const rut = f.companyRut.trim();
    if (!/^[0-9.\-]{1,14}[0-9kK]$/.test(rut) || rut.replace(/[^0-9kK]/g, "").length < 7) {
      e.companyRut = "Escribe un NIT válido, por ejemplo 900.123.456-7.";
    }
  }
  if (!f.acceptTerms) e.acceptTerms = "Debes aceptar los Términos y condiciones y autorizar el tratamiento de tus datos.";
  return e;
}

// Registro en 3 pasos (el servidor valida todo al final).
const STEPS = [
  { title: "Tus datos", fields: ["firstName", "lastName", "documentTypeId", "documentNumber", "email", "phoneNumber", "sexId", "genderOther"] },
  { title: "Ubicación", fields: ["departmentCode", "cityCode", "address"] },
  { title: "Tu cuenta", fields: ["username", "password", "confirmPassword", "rol", "companyName", "companyRut", "acceptTerms"] },
];
const stepOf = (field: string) => Math.max(0, STEPS.findIndex((st) => st.fields.includes(field)));

// Orden en que se enfoca el primer campo con error
const FIELD_ORDER = [
  "firstName", "lastName", "documentTypeId", "documentNumber", "email", "phoneNumber",
  "departmentCode", "cityCode", "address",
  "sexId", "genderOther", "username", "password", "confirmPassword", "companyName", "companyRut", "acceptTerms",
];

function Field({
  id, label, optional, required, error, hint, children,
}: { id: string; label: string; optional?: boolean; required?: boolean; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-foreground">
        {label}
        {required && (
          <span className="text-destructive" aria-hidden="true">*</span>
        )}
        {required && <span className="sr-only">(obligatorio)</span>}
        {optional && <span className="font-normal text-muted-foreground">(opcional)</span>}
      </Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 text-lg font-semibold" style={{ color: NAVY }}>{title}</legend>
      {children}
    </fieldset>
  );
}

interface Props {
  onSuccess: (nombre: string) => void;
}

export function RegistroUsuario({ onSuccess }: Props) {
  const { register } = useUser();
  const { departamentos, municipiosDe, cargando: cargandoUbicacion } = useColombia();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [catalogs, setCatalogs] = useState<Catalogs | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState(0);
  // Confirmación del correo: el servidor envía un código antes de crear la cuenta.
  const [codePending, setCodePending] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [codeInfo, setCodeInfo] = useState("");
  const [resending, setResending] = useState(false);
  const focusCode = () => formRef.current?.querySelector<HTMLInputElement>("#reg-emailCode")?.focus();
  const formRef = useRef<HTMLFormElement>(null);

  const isOtherGender = catalogs?.genders.find((g) => g.id === form.genderId)?.code === "OTHER";

  const loadCatalogs = async () => {
    setCatalogError("");
    try {
      setCatalogs(await api.get<Catalogs>("/catalogs"));
    } catch {
      setCatalogError("No se pudieron cargar los datos del formulario. Verifica que el servidor esté en ejecución.");
    }
  };

  useEffect(() => { loadCatalogs(); }, []);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === "email") { setCodePending(false); setEmailCode(""); setCodeInfo(""); }
    if (errors[key as string]) setErrors((prev) => { const { [key as string]: _, ...rest } = prev; return rest; });
  };

  const focusFirstError = (errs: Record<string, string>) => {
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (first) formRef.current?.querySelector<HTMLElement>(`#reg-${first}`)?.focus();
  };

  const allErrors = () => {
    const errs = validate(form);
    if (isOtherGender && !form.genderOther.trim()) errs.genderOther = "Escribe cómo te identificas.";
    return errs;
  };

  const goNext = () => {
    setMessage("");
    const errs = Object.fromEntries(Object.entries(allErrors()).filter(([k]) => STEPS[step].fields.includes(k)));
    if (Object.keys(errs).length) {
      setErrors(errs);
      setMessage("Revisa los campos marcados.");
      setTimeout(() => focusFirstError(errs), 0);
      return;
    }
    setErrors({});
    setStep((p) => Math.min(p + 1, STEPS.length - 1));
    formRef.current?.closest(".overflow-auto")?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setMessage("");
    if (step < STEPS.length - 1) { goNext(); return; }
    const errs = allErrors();
    if (Object.keys(errs).length) {
      setErrors(errs);
      setMessage("Revisa los campos marcados.");
      // Si el error está en un paso anterior, se vuelve a ese paso.
      const first = FIELD_ORDER.find((k) => errs[k]);
      if (first) setStep(stepOf(first));
      setTimeout(() => focusFirstError(errs), 0);
      return;
    }

    if (codePending && !/^\d{6}$/.test(emailCode.trim())) {
      setErrors({ emailCode: "Escribe los 6 dígitos que te llegaron al correo." });
      setTimeout(() => focusCode(), 0);
      return;
    }

    setSubmitting(true);
    const company = form.rol === "vendedor" && form.isCompany;
    const result = await register({
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      documentTypeId: form.documentTypeId,
      documentNumber: form.documentNumber.trim(),
      email: form.email.trim(),
      telefono: form.phoneNumber.trim(),
      departmentCode: form.departmentCode,
      cityCode: form.cityCode,
      address: form.address.trim(),
      confirmPassword: form.confirmPassword,
      sexId: form.sexId,
      genderId: form.genderId,
      genderOther: isOtherGender ? form.genderOther.trim() : "",
      username: form.username.trim(),
      password: form.password,
      rol: form.rol,
      isCompany: company,
      companyName: company ? form.companyName.trim() : "",
      companyRut: company ? form.companyRut.trim() : "",
      acceptTerms: form.acceptTerms,
      emailCode: codePending ? emailCode.trim() : undefined,
    });
    setSubmitting(false);

    // Datos válidos: el servidor envió un código al correo.
    if (result.code === "EMAIL_CODE_REQUIRED") {
      setCodePending(true);
      setEmailCode("");
      setErrors({});
      setCodeInfo(result.error || "Te enviamos un código a tu correo.");
      setTimeout(() => focusCode(), 50);
      return;
    }
    if (result.fields?.emailCode) {
      setCodePending(true);
      setErrors({ emailCode: result.fields.emailCode });
      setTimeout(() => focusCode(), 0);
      return;
    }

    if (result.ok) {
      onSuccess(company ? form.companyName.trim() : form.firstName.trim());
      return;
    }
    const serverErrors = result.fields ?? {};
    setErrors(serverErrors);
    setMessage(result.error || "No se pudo crear la cuenta. Intenta de nuevo.");
    const firstServer = FIELD_ORDER.find((k) => serverErrors[k]);
    if (firstServer) setStep(stepOf(firstServer));
    setTimeout(() => focusFirstError(serverErrors), 0);
  };

  const resendCode = async () => {
    setResending(true);
    setErrors({});
    try {
      await api.post("/auth/register/resend-code", { email: form.email.trim(), firstName: form.firstName.trim() });
      setEmailCode("");
      setCodeInfo(`Te enviamos un código nuevo a ${form.email.trim()}.`);
    } catch (e) {
      setErrors({ emailCode: e instanceof ApiError ? e.message : "No se pudo reenviar el código." });
    }
    setResending(false);
    focusCode();
  };

  const ready = !!catalogs;
  const err = (k: string) => errors[k];
  const aria = (k: string) => ({
    "aria-invalid": !!errors[k] || undefined,
    "aria-describedby": errors[k] ? `reg-${k}-error` : undefined,
  });

  return (
    <motion.form
      key="register"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.3 }}
      onSubmit={handleSubmit}
      ref={formRef}
      noValidate
      className="space-y-8"
    >
      {catalogError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <span>{catalogError}</span>
          <Button type="button" variant="outline" size="sm" onClick={loadCatalogs}>Reintentar</Button>
        </div>
      )}

      {/* Progreso */}
      <ol className="flex items-center gap-2" aria-label="Pasos del registro">
        {STEPS.map((st, i) => (
          <li key={st.title} className="flex items-center gap-2 flex-1 min-w-0" aria-current={i === step ? "step" : undefined}>
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
              i < step ? "bg-[#2d7a3a] text-white" : i === step ? "bg-[#1a2e5a] text-white" : "bg-muted text-muted-foreground"
            }`}>
              {i < step ? <Check className="w-4 h-4" aria-hidden="true" /> : i + 1}
            </span>
            <span className={`text-xs font-medium truncate ${i === step ? "text-[#1a2e5a]" : "text-muted-foreground"}`}>{st.title}</span>
            {i < STEPS.length - 1 && <span className={`h-0.5 flex-1 rounded ${i < step ? "bg-[#2d7a3a]" : "bg-muted"}`} aria-hidden="true" />}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">Paso {step + 1} de {STEPS.length}: {STEPS[step].title}</p>

      <p className="text-xs text-muted-foreground">
        Los campos marcados con <span className="text-destructive" aria-hidden="true">*</span> son obligatorios.
      </p>

      {/* ── Paso 1: datos personales ─────────────────────── */}
      {step === 0 && (
      <Section title="Datos personales">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="reg-firstName" label="Nombres" required error={err("firstName")}>
            <Input id="reg-firstName" value={form.firstName} maxLength={50} autoComplete="given-name"
              onChange={(e) => set("firstName", e.target.value)} className={inputCls} {...aria("firstName")} />
          </Field>
          <Field id="reg-lastName" label="Apellidos" required error={err("lastName")}>
            <Input id="reg-lastName" value={form.lastName} maxLength={50} autoComplete="family-name"
              onChange={(e) => set("lastName", e.target.value)} className={inputCls} {...aria("lastName")} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.2fr_1fr]">
          <Field id="reg-documentTypeId" label="Tipo de documento" required error={err("documentTypeId")}>
            <Select value={form.documentTypeId} onValueChange={(v) => set("documentTypeId", v)} disabled={!ready}>
              <SelectTrigger id="reg-documentTypeId" className={selectCls} {...aria("documentTypeId")}>
                <SelectValue placeholder={ready ? "Selecciona…" : "Cargando…"} />
              </SelectTrigger>
              <SelectContent>
                {catalogs?.documentTypes.map((d) => (
                  <SelectItem key={d.id} value={d.id}>{d.code} · {d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="reg-documentNumber" label="Número de documento" required error={err("documentNumber")}
            hint="Para verificar tu identidad en compras, ventas y reclamos.">
            <Input id="reg-documentNumber" value={form.documentNumber} maxLength={30} inputMode="numeric"
              onChange={(e) => set("documentNumber", e.target.value.replace(/[^A-Za-z0-9]/g, ""))}
              className={inputCls} {...aria("documentNumber")} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="reg-email" label="Correo electrónico" required error={err("email")}>
            <Input id="reg-email" type="email" value={form.email} maxLength={100} autoComplete="email"
              placeholder="tu@email.com" onChange={(e) => set("email", e.target.value)}
              className={inputCls} {...aria("email")} />
          </Field>
          <Field id="reg-phoneNumber" label="Teléfono" required error={err("phoneNumber")}>
            <Input id="reg-phoneNumber" type="tel" value={form.phoneNumber} maxLength={20} autoComplete="tel" placeholder="300 123 4567"
              onChange={(e) => set("phoneNumber", e.target.value)} className={inputCls} {...aria("phoneNumber")} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="reg-sexId" label="Sexo" optional error={err("sexId")}>
            <Select value={form.sexId || "none"} onValueChange={(v) => set("sexId", v === "none" ? "" : v)} disabled={!ready}>
              <SelectTrigger id="reg-sexId" className={selectCls} {...aria("sexId")}>
                <SelectValue placeholder={ready ? "Sin especificar" : "Cargando…"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin especificar</SelectItem>
                {catalogs?.sexes.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field id="reg-genderId" label="Género" optional>
            <Select
              value={form.genderId || "none"}
              onValueChange={(v) => setForm((p) => ({ ...p, genderId: v === "none" ? "" : v, genderOther: "" }))}
              disabled={!ready}
            >
              <SelectTrigger id="reg-genderId" className={selectCls}>
                <SelectValue placeholder="Sin especificar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin especificar</SelectItem>
                {catalogs?.genders.map((g) => (
                  <SelectItem key={g.id} value={g.id}>{g.code === "OTHER" ? "Otro" : g.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <AnimatePresence initial={false}>
          {isOtherGender && (
            <motion.div
              key="genderOther"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <Field id="reg-genderOther" label="Especifica tu género" error={err("genderOther")}>
                <Input id="reg-genderOther" value={form.genderOther} maxLength={50}
                  placeholder="Escribe cómo te identificas"
                  onChange={(e) => set("genderOther", e.target.value)}
                  className={inputCls} {...aria("genderOther")} />
              </Field>
            </motion.div>
          )}
        </AnimatePresence>
      </Section>
      )}

      {/* ── Paso 2: ubicación ────────────────────────────── */}
      {step === 1 && (
      <Section title="Ubicación">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="reg-departmentCode" label="Departamento" required error={err("departmentCode")}>
            <Select
              value={form.departmentCode}
              onValueChange={(v) => { setForm((p) => ({ ...p, departmentCode: v, cityCode: "" })); setErrors((p) => { const { departmentCode: _a, cityCode: _b, ...rest } = p; return rest; }); }}
              disabled={cargandoUbicacion}
            >
              <SelectTrigger id="reg-departmentCode" className={selectCls} {...aria("departmentCode")}>
                <SelectValue placeholder={cargandoUbicacion ? "Cargando…" : "Selecciona…"} />
              </SelectTrigger>
              <SelectContent>
                {departamentos.map((d) => <SelectItem key={d.code} value={d.code}>{d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field id="reg-cityCode" label="Ciudad o municipio" required error={err("cityCode")}>
            <Select value={form.cityCode} onValueChange={(v) => set("cityCode", v)} disabled={!form.departmentCode}>
              <SelectTrigger id="reg-cityCode" className={selectCls} {...aria("cityCode")}>
                <SelectValue placeholder={form.departmentCode ? "Selecciona…" : "Primero el departamento"} />
              </SelectTrigger>
              <SelectContent>
                {municipiosDe(form.departmentCode).map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <Field id="reg-address" label="Dirección" required error={err("address")} hint="Se usa como dirección de entrega por defecto.">
          <Input id="reg-address" value={form.address} maxLength={200} autoComplete="street-address"
            placeholder="Calle 10 # 20-30, apto 401, barrio…" onChange={(e) => set("address", e.target.value)}
            className={inputCls} {...aria("address")} />
        </Field>
      </Section>
      )}

      {/* ── Paso 3: acceso, rol y términos ───────────────── */}
      {/* ── Confirmar correo ─────────────────────────────── */}
      {step === 2 && codePending && (
        <section className="space-y-4 rounded-xl border border-[#2d7a3a]/30 bg-[#2d7a3a]/5 p-5" aria-labelledby="reg-code-title">
          <h3 id="reg-code-title" className="flex items-center gap-2 text-foreground">
            <MailCheck className="w-5 h-5 text-[#2d7a3a]" aria-hidden="true" /> Confirma tu correo
          </h3>
          <p className="text-sm text-muted-foreground">{codeInfo} Revisa también la carpeta de spam.</p>
          <Field id="reg-emailCode" label="Código de 6 dígitos" required error={err("emailCode")}>
            <Input id="reg-emailCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={emailCode} placeholder="000000"
              onChange={(e) => { setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6)); if (errors.emailCode) setErrors({}); }}
              className={`${inputCls} tracking-[0.5em] text-lg font-semibold`} {...aria("emailCode")} />
          </Field>
          <div className="flex flex-wrap gap-4 text-sm">
            <button type="button" onClick={resendCode} disabled={resending} className="text-[#1a2e5a] underline-offset-2 hover:underline disabled:opacity-50">
              {resending ? "Enviando…" : "Reenviar código"}
            </button>
            <button type="button" onClick={() => { setCodePending(false); setErrors({}); setMessage(""); setStep(0); setTimeout(() => formRef.current?.querySelector<HTMLElement>("#reg-email")?.focus(), 0); }}
              className="text-muted-foreground underline-offset-2 hover:underline">
              Cambiar el correo
            </button>
          </div>
        </section>
      )}

      {step === 2 && !codePending && (<>
      {/* ── Acceso al sistema ────────────────────────────── */}
      <Section title="Acceso al sistema">
        <div className="grid grid-cols-1 gap-4">
          <Field id="reg-username" label="Nombre de usuario" required error={err("username")}
            hint="También puedes iniciar sesión con este usuario.">
            <Input id="reg-username" value={form.username} maxLength={50} autoComplete="username"
              onChange={(e) => set("username", e.target.value.replace(/\s/g, ""))}
              className={inputCls} {...aria("username")} />
          </Field>
          <Field id="reg-password" label="Contraseña" required error={err("password")} >
            <div className="flex gap-2">
              <Input id="reg-password" type={showPassword ? "text" : "password"} value={form.password}
                autoComplete="new-password" onChange={(e) => set("password", e.target.value)}
                className={inputCls} {...aria("password")} />
              <Button type="button" variant="outline" className="h-10 shrink-0 gap-1.5"
                aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)}>
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showPassword ? "Ocultar" : "Mostrar"}
              </Button>
            </div>
            <RequisitosContrasena password={form.password}
              persona={{ email: form.email, username: form.username, firstName: form.firstName, lastName: form.lastName, documentNumber: form.documentNumber }} />
          </Field>
          <Field id="reg-confirmPassword" label="Confirmar contraseña" required error={err("confirmPassword")}>
            <Input id="reg-confirmPassword" type={showPassword ? "text" : "password"} value={form.confirmPassword}
              autoComplete="new-password" onChange={(e) => set("confirmPassword", e.target.value)}
              className={inputCls} {...aria("confirmPassword")} />
          </Field>
        </div>
      </Section>

      {/* ── Roles ────────────────────────────────────────── */}
      <Section title="Roles">
        <div role="radiogroup" aria-label="Cómo quieres usar MGYJ MARKET" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ROLES.map(({ value, title, description, icon: Icon }) => {
            const selected = form.rol === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    rol: value,
                    ...(value === "comprador" ? { isCompany: false, companyName: "", companyRut: "" } : {}),
                  }))
                }
                className={`relative flex h-full items-start gap-3 rounded-xl border-2 p-4 text-left transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-[#1a2e5a]/30 ${
                  selected ? "border-[#1a2e5a] bg-[#1a2e5a]/5 shadow-sm" : "border-border bg-white hover:border-[#1a2e5a]/40"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border ${
                    selected ? "border-transparent text-white" : "border-muted-foreground/50 bg-white"
                  }`}
                  style={selected ? { backgroundImage: `linear-gradient(to right, ${NAVY}, ${GREEN})` } : undefined}
                >
                  {selected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-semibold" style={{ color: NAVY }}>
                    <Icon className="h-4 w-4" style={{ color: GREEN }} />
                    {title}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">{description}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Empresa (solo vendedores) */}
        <AnimatePresence initial={false}>
          {form.rol === "vendedor" && (
            <motion.div
              key="empresa"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <div className="space-y-3 rounded-xl border border-[#1a2e5a]/20 bg-[#1a2e5a]/5 p-4">
                <label className="flex cursor-pointer items-center gap-3">
                  <Checkbox
                    checked={form.isCompany}
                    onCheckedChange={(c) => setForm((p) => ({
                      ...p, isCompany: c === true,
                      companyName: c === true ? p.companyName : "", companyRut: c === true ? p.companyRut : "",
                    }))}
                    className="data-[state=checked]:border-[#1a2e5a] data-[state=checked]:bg-[#1a2e5a]"
                  />
                  <span className="text-sm font-medium text-foreground">Soy una empresa</span>
                  <Badge className="gap-1 border-0 text-[10px] text-white"
                    style={{ backgroundImage: `linear-gradient(to right, ${NAVY}, ${GREEN})` }}>
                    <Building2 className="h-2.5 w-2.5" />
                    Empresa
                  </Badge>
                </label>
                <p className="pl-7 text-xs text-muted-foreground">
                  El nombre de tu empresa aparecerá en tu perfil y publicaciones con una insignia especial.
                </p>

                {form.isCompany && (
                  <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                    <Field id="reg-companyName" label="Nombre de la empresa" required error={err("companyName")}>
                      <Input id="reg-companyName" value={form.companyName} maxLength={150} autoComplete="organization"
                        onChange={(e) => set("companyName", e.target.value)}
                        className={`${inputCls} bg-white`} {...aria("companyName")} />
                    </Field>
                    <Field id="reg-companyRut" label="NIT de la empresa" required error={err("companyRut")}>
                      <Input id="reg-companyRut" value={form.companyRut} maxLength={16} placeholder="900.123.456-7"
                        onChange={(e) => set("companyRut", e.target.value.replace(/[^0-9kK.\-]/g, ""))}
                        className={`${inputCls} bg-white`} {...aria("companyRut")} />
                    </Field>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Section>

      {/* ── Términos + acciones ──────────────────────────── */}
      <div className="space-y-4 border-t border-border pt-5">
        <div>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
            <Checkbox
              id="reg-acceptTerms"
              checked={form.acceptTerms}
              onCheckedChange={(c) => set("acceptTerms", c === true)}
              className="mt-0.5 data-[state=checked]:border-[#1a2e5a] data-[state=checked]:bg-[#1a2e5a]"
            />
            <span>
              Acepto los{" "}
              <a href="/terminos" target="_blank" rel="noopener" className="text-[#1a2e5a] underline underline-offset-2">
                Términos y condiciones<span className="sr-only"> (se abre en una pestaña nueva)</span>
              </a>{" "}
              y autorizo el tratamiento de mis datos personales según la{" "}
              <a href="/privacidad" target="_blank" rel="noopener" className="text-[#1a2e5a] underline underline-offset-2">
                Política de privacidad<span className="sr-only"> (se abre en una pestaña nueva)</span>
              </a>
              . Soy mayor de 18 años.
            </span>
          </label>
          {err("acceptTerms") && <p role="alert" className="mt-1 pl-6 text-xs text-destructive">{err("acceptTerms")}</p>}
        </div>
      </div>
      </>)}

      <div className="space-y-4">

        <p role="status" aria-live="polite" className="text-sm text-destructive">{message}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {step > 0 ? (
            <Button type="button" variant="outline" className="h-11 rounded-lg px-5" onClick={() => { setMessage(""); setErrors({}); if (codePending) { setCodePending(false); return; } setStep((p) => p - 1); }}>
              Atrás
            </Button>
          ) : <span />}
          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className="ml-auto">
            <Button
              type="submit"
              disabled={submitting || !ready}
              className="h-11 rounded-lg border-0 bg-gradient-to-r from-[#1a2e5a] to-[#2d7a3a] px-6 text-white shadow-lg transition-all hover:opacity-95 hover:shadow-xl disabled:opacity-50"
            >
              {submitting ? (
                <motion.span
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                  className="block h-5 w-5 rounded-full border-2 border-white border-t-transparent"
                />
              ) : step < STEPS.length - 1 ? (
                "Siguiente"
              ) : codePending ? (
                "Confirmar y crear cuenta"
              ) : (
                "Crear mi cuenta"
              )}
            </Button>
          </motion.div>
        </div>
      </div>
    </motion.form>
  );
}
