import { lazy, Suspense, useCallback, useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { BackButton, BackLink } from "../components/BackButton"
import { appConfig } from "../config"
import { MenuCuentaEliminarModal } from "../migrated/panel/cuenta"
import { TurnitsPlanIcon } from "../migrated/panel/shared"
import { precargarCreditos } from "../migrated/panel/creditos-saldo"
import { selectStoredSession, verifyStoredSession, type SessionVerification, type StoredSession } from "../shared/session-startup"
import { applyAccountAppearance, fetchAccountPreferences, saveAccountPreference, type AccountPreferences } from "../shared/account-preferences"

const CreditosCuenta = lazy(() => import("../migrated/panel/creditos-cuenta"))
function preloadCreditPacks() {
  void import("./PublicPlans").catch(() => {})
}

type Identity = NonNullable<SessionVerification["data"]>
type Settings = { nombre_persona: string; apellido: string; telefono: string; business_name: string; mp_status?: string; acepta_transferencia?: boolean; acepta_efectivo?: boolean }
type Renewal = { plan?: string; estado: string; siguiente_cobro: string | null; ultimo_estado_pago: string | null }
type Account = { premio_basico?: { dias: number } | null; plan: "gratis" | "basico" | "premium"; estado: string; fecha_vencimiento: string | null; vencida: boolean; compra?: { id: string } | null; cancelacion_programada?: { plan: string; fecha_fin: string } | null; cambio_programado?: { plan: string; periodo: string; fecha_inicio: string } | null }
type CatalogPlan = { id: string; precio_mensual: number; miembros_adicionales: number | null; clientes_visibles: number | null; temas: boolean; promociones: boolean; pagos_directos: boolean; sin_cobro: boolean; sucursales: boolean; comision_tasa: number }
type PlanUsage = { miembros: number; clientes: number; tema_personalizado: boolean; medios: { mercadopago: boolean; transferencia: boolean; efectivo: boolean } }
type Section = "datos" | "facturacion" | "plan" | "notificaciones" | "apariencia" | "seguridad" | "conexiones"
const sections: { id: Section; label: string; icon: string; subtitle: string }[] = [
  { id: "plan", label: "Mi plan", icon: "i-crown", subtitle: "Estado y pagos de tu plan de Turnits" },
  { id: "datos", label: "Mis datos", icon: "i-id-card", subtitle: "Datos del titular y del negocio" },
  { id: "facturacion", label: "Cobros de reservas", icon: "i-coins", subtitle: "Ingresos y medios con los que cobrás reservas" },
  { id: "notificaciones", label: "Notificaciones", icon: "i-megaphone", subtitle: "Configurá las notificaciones que recibís" },
  { id: "apariencia", label: "Apariencia", icon: "i-sun", subtitle: "Personalizá cómo ves Turnits" },
  { id: "seguridad", label: "Seguridad", icon: "i-shield", subtitle: "Contraseña y privacidad" },
  { id: "conexiones", label: "Conexiones", icon: "i-plug", subtitle: "Se muestran las plataformas externas a Turnits" },
]
function AccountIcon({ name, size = 21 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><use href={`/assets/account/icons.svg#${name}`} /></svg>
}
function AccountMark({ name, children }: { name: "i-check" | "i-x" | "i-arrow-up-right"; children: ReactNode }) {
  return <span className="account-icon-label"><AccountIcon name={name} size={17} /><span>{children}</span></span>
}
const planNames: Record<string, string> = { gratis: "Gratis", basico: "Básico", premium: "Premium" }
function PlanMark({ plan, size = 32 }: { plan: string; size?: number }) {
  return <span className={`account-plan-mark account-plan-${plan}`} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
    {(plan === "basico" || plan === "premium") && <TurnitsPlanIcon plan={plan} size={size} />}
    <span>Plan {planNames[plan] || plan}</span>
  </span>
}
const planFeatures: Record<string, string[]> = {
  gratis: ["Agenda y recordatorios", "Servicios y productos ilimitados", "Sólo el titular", "Hasta 10 clientes visibles", "Estadísticas básicas y finanzas", "Mercado Pago para cobros"],
  basico: ["Todo lo de Gratis", "Titular + 2 miembros de equipo", "Hasta 50 clientes visibles", "Temas y estadísticas completas", "Combos y promociones", "Acceso y rendimiento del equipo", "Transferencia, efectivo y reservas sin cobro previo", "Sin comisión de Turnits"],
  premium: ["Todo lo de Básico", "Profesionales y clientes ilimitados", "Sucursales y encargados por sede", "Soporte prioritario", "Sin comisión de Turnits"],
}
const dateFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Cordoba" })
const page: CSSProperties = { minHeight: "100dvh", display: "grid", gridTemplateColumns: "270px minmax(0, 1fr)", background: "var(--account-surface)", color: "var(--account-text)", fontFamily: "Arial, Helvetica, sans-serif" }
const sidebar: CSSProperties = { borderRight: "1px solid var(--account-border)", padding: "22px 42px", minWidth: 0 }
const content: CSSProperties = { minWidth: 0, padding: "clamp(28px, 3.7vw, 76px) clamp(24px, 6.4vw, 124px)", maxWidth: 1650, width: "100%", boxSizing: "border-box" }
const muted: CSSProperties = { color: "var(--account-muted)", fontSize: 14, margin: 0 }
const action: CSSProperties = { border: 0, background: "transparent", color: "var(--account-primary)", font: "inherit", cursor: "pointer", padding: "8px 0", textDecoration: "none" }
const button: CSSProperties = { border: 0, borderRadius: 11, background: "var(--account-primary)", color: "var(--account-surface)", font: "inherit", fontWeight: 700, padding: "9px 14px", cursor: "pointer" }
const input: CSSProperties = { border: "1px solid var(--account-border-strong)", borderRadius: 8, padding: "10px 12px", font: "inherit", fontSize: 16, minWidth: 0, width: "100%", boxSizing: "border-box" }

function Row({ title, description, children, last }: { title: string; description?: string; children: ReactNode; last?: boolean }) {
  return <div data-account-row style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, minHeight: 96, padding: "16px 20px", margin: "0 -20px", borderBottom: last ? 0 : "1px solid var(--account-border)", boxSizing: "border-box", flexWrap: "wrap" }}>
    <div><strong style={{ fontSize: 18 }}>{title}</strong>{description && <p style={{ ...muted, fontSize: 16 }}>{description}</p>}</div>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 18, flexWrap: "wrap", overflowWrap: "anywhere" }}>{children}</div>
  </div>
}
function AccountSkeleton({ rows = 4 }: { rows?: number }) {
  return <div aria-busy="true" aria-label="Cargando datos de cuenta" style={{ display: "grid" }}>{Array.from({ length: rows }, (_, index) => <div key={index} style={{ minHeight: 94, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24, borderBottom: "1px solid var(--account-border)" }}><span className="account-skeleton-block" style={{ width: "min(48%, 250px)", height: 18 }} /><span className="account-skeleton-block" style={{ width: "min(32%, 180px)", height: 18 }} /></div>)}</div>
}

function AccountEditor({ title, subtitle, onClose, children }: { title: string; subtitle: string; onClose: () => void; children: ReactNode }) {
  const reduced = useReducedMotion()
  return createPortal(<motion.div className="turnits-account-editor" role="dialog" aria-modal="true" aria-label={title}
    initial={reduced ? false : { opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={reduced ? { opacity: 0 } : { opacity: 0, x: 28 }}
    transition={{ duration: reduced ? 0 : .24, ease: "easeInOut" }} onKeyDown={event => { if (event.key === "Escape") onClose() }}>
    <BackButton className="turnits-account-editor-back" onClick={onClose} aria-label="Cancelar y volver" />
    <div className="turnits-account-editor-body"><h2>{title}</h2><p>{subtitle}</p>{children}</div>
  </motion.div>, document.body)
}

function AccountOptions({ session, section }: { session: StoredSession; section: "notificaciones" | "apariencia" }) {
  const [preferences, setPreferences] = useState<AccountPreferences | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError("")
    fetchAccountPreferences(appConfig.apiUrl, session, controller.signal)
      .then(data => { if (!controller.signal.aborted) setPreferences(data) })
      .catch(() => { if (!controller.signal.aborted) setError("No pudimos cargar tus preferencias.") })
    return () => controller.abort()
  }, [session, attempt])
  async function update(group: keyof AccountPreferences, key: string, value: boolean | string) {
    if (busy || !preferences) return
    const previous = preferences
    const optimistic = { ...preferences, [group]: { ...preferences[group], [key]: value } } as AccountPreferences
    setPreferences(optimistic)
    if (group === "appearance") applyAccountAppearance(optimistic.appearance, "account")
    setBusy(key)
    setError("")
    try {
      const data = await saveAccountPreference(appConfig.apiUrl, session, group, key, value)
      setPreferences(data)
      applyAccountAppearance(data.appearance, "account")
    } catch (issue) { setPreferences(previous); if (group === "appearance") applyAccountAppearance(previous.appearance, "account"); setError(issue instanceof Error ? issue.message : "No pudimos guardar la preferencia.") }
    finally { setBusy("") }
  }
  const toggle = (label: string, group: keyof AccountPreferences, key: string, checked: boolean, disabled = false) =>
    <button type="button" className="turnits-account-switch" role="switch" aria-label={label} aria-checked={checked} disabled={disabled || Boolean(busy)} data-muted={disabled || undefined}
      onClick={() => update(group, key, key === "theme" ? checked ? "light" : "dark" : !checked)}
      >
      <span className="turnits-account-switch-thumb" />
    </button>
  if (!preferences) return error ? <p role="alert">{error} <button type="button" style={action} onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p> : <AccountSkeleton />
  const n = preferences.notifications, a = preferences.appearance
  return <>
    {section === "notificaciones" ? <>
      <Row title="Recibir notificaciones" description="Actúa sobre todos los avisos push">{toggle("Recibir notificaciones", "notifications", "enabled", n.enabled)}</Row>
      <Row title="Notificaciones de reservas" description="Confirmaciones, pendientes y cambios">{toggle("Notificaciones de reservas", "notifications", "bookings", n.bookings, !n.enabled)}</Row>
      <Row title="Notificaciones de recomendaciones" description="Consejos para mejorar tu negocio">{toggle("Notificaciones de recomendaciones", "notifications", "recommendations", n.recommendations, !n.enabled)}</Row>
      <Row title="Notificaciones de sistema" description="Alertas sobre cobros y funcionamiento" last>{toggle("Notificaciones de sistema", "notifications", "system", n.system, !n.enabled)}</Row>
      <p style={{ ...muted, marginTop: 18 }}>Estas opciones controlan los avisos push del titular. Los movimientos y avisos importantes siguen registrados en el panel.</p>
    </> : <>
      <Row title="Aumento de letras" description="Aumenta el tamaño de lectura">{toggle("Aumento de letras", "appearance", "large_text", a.large_text)}</Row>
      <Row title="Fuente" description="Cambiá la fuente de las letras"><select aria-label="Fuente" value={a.font} disabled={Boolean(busy)} onChange={event => update("appearance", "font", event.target.value)} style={{ ...input, width: "auto", padding: "4px 10px", fontSize: 13 }}><option value="system">Sistema</option><option value="sans">Sans serif</option><option value="serif">Serif</option></select></Row>
      <Row title="Contraste alto" description="Diferencia más los colores entre letras y fondo" last>{toggle("Contraste alto", "appearance", "high_contrast", a.high_contrast)}</Row>
    </>}
    {error && <p role="alert" style={{ color: "var(--account-danger)" }}>{error}</p>}
  </>
}

function iosAccountOrigin(params: URLSearchParams) {
  const origin = params.get("origen")
  return origin === "ios" || origin === "ios-universal" ? origin : null
}

function DataSection({ session, identity, settings, reload, onDelete }: { session: StoredSession; identity: Identity; settings: Settings | null; reload: () => void; onDelete: () => void }) {
  const [editing, setEditing] = useState<"name" | "business" | "email" | "phone" | null>(null)
  const [draft, setDraft] = useState({ nombre_persona: "", apellido: "", business_name: "", email: "", telefono: "" })
  const [busy, setBusy] = useState(false)
  const [fieldError, setFieldError] = useState("")
  function begin(field: "name" | "business" | "email" | "phone") {
    if (!settings && field !== "email") return
    setDraft({ nombre_persona: settings?.nombre_persona || "", apellido: settings?.apellido || "", business_name: settings?.business_name || "", email: identity.email || "", telefono: settings?.telefono || "" })
    setFieldError("")
    setEditing(field)
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editing || busy) return
    const value = editing === "name" ? draft.nombre_persona.trim() : editing === "business" ? draft.business_name.trim() : editing === "phone" ? draft.telefono.trim() : draft.email.trim()
    if (editing === "name" && (value.length < 2 || value.length > 80)) { setFieldError("Ingresá un nombre de 2 a 80 caracteres."); return }
    if (editing === "business" && (value.length < 2 || value.length > 60)) { setFieldError("Ingresá un nombre de negocio de 2 a 60 caracteres."); return }
    if (editing === "phone" && !/^\+?[\d\s()-]{6,24}$/.test(value)) { setFieldError("Ingresá un número de teléfono válido."); return }
    setFieldError("")
    if (editing === "email") {
      setBusy(true)
      try {
        const response = await fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/cambiar-email`, { method: "POST", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ email: draft.email.trim() }), signal: AbortSignal.timeout(30000) })
        const body = await response.json()
        if (!response.ok || !body.success) throw new Error(body.error || "No pudimos enviar el enlace.")
        setEditing(null)
      } catch (error) { setFieldError(error instanceof Error ? error.message : "No pudimos enviar el enlace.") }
      finally { setBusy(false) }
      return
    }
    const changes = editing === "name" ? { nombre_persona: draft.nombre_persona.trim(), apellido: draft.apellido.trim() }
      : editing === "business" ? { business_name: draft.business_name.trim() } : { telefono: draft.telefono.trim() }
    setBusy(true)
    try {
      const response = await fetch(`${appConfig.apiUrl}/settings/${encodeURIComponent(session.slug)}`, { method: "PUT", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" }, body: JSON.stringify(changes), signal: AbortSignal.timeout(10000) })
      const body = await response.json()
      if (!response.ok || !body.success) throw new Error(body.error || "No pudimos guardar los cambios.")
      setEditing(null)
      reload()
    } catch (error) { setFieldError(error instanceof Error ? error.message : "No pudimos guardar los cambios.") }
    finally { setBusy(false) }
  }
  const pencil = (field: "name" | "business" | "email" | "phone", label: string) => <button type="button" style={{ ...action, color: "var(--account-text)" }} aria-label={`Editar ${label}`} disabled={!settings && field !== "email"} onClick={() => begin(field)}><AccountIcon name="i-pencil" size={19} /></button>
  const editable = (field: "name" | "business" | "email" | "phone", label: string, current: string) => <><span>{current}</span>{pencil(field, label)}</>
  return <>
    <Row title="Nombre personal" description="Nombre del titular de la cuenta">{editable("name", "nombre personal", [settings?.nombre_persona, settings?.apellido].filter(Boolean).join(" ") || identity.nombre_persona || "Sin completar")}</Row>
    <Row title="Nombre del negocio" description="Cómo se muestra tu negocio a tus clientes">{editable("business", "nombre del negocio", settings?.business_name || identity.business_name || "Sin completar")}</Row>
    <Row title="Correo electrónico" description="Dirección vinculada a la cuenta">{editable("email", "correo electrónico", identity.email || "Sin correo")}</Row>
    <Row title="Número de teléfono" description="Número de contacto">{editable("phone", "teléfono", settings?.telefono || "Sin completar")}</Row>
    <Row title="Plan" description="Tu tipo de plan"><Link style={action} to="/planes">{identity.plan ? <PlanMark plan={identity.plan} size={18} /> : "Ver plan"}</Link></Row>
    <Row title="Borrar todos los datos" description="Tus datos serán eliminados" last><button type="button" style={{ ...action, color: "var(--account-danger)" }} onClick={onDelete}>Eliminar cuenta</button></Row>
    <AnimatePresence>{editing && <AccountEditor key={editing} title={{ name: "Nombre personal", business: "Nombre del negocio", email: "Correo electrónico", phone: "Número de teléfono" }[editing]}
      subtitle={{ name: "Nombre personal de la cuenta", business: "Nombre que ven tus clientes", email: "Dirección vinculada a la cuenta", phone: "Este número sirve de contacto" }[editing]}
      onClose={() => { if (!busy) { setEditing(null); setFieldError("") } }}>
      <form className="turnits-account-editor-form" onSubmit={save}>
        {(editing === "name" ? [["nombre_persona", "Nombre"], ["apellido", "Apellido"]] : editing === "business" ? [["business_name", "Nombre del negocio"]] : editing === "email" ? [["email", "Nuevo correo"]] : [["telefono", "Teléfono"]]).map(([key, title]) => <label key={key}><span className="sr-only">{title}</span><input autoFocus={key === (editing === "name" ? "nombre_persona" : editing === "business" ? "business_name" : editing === "email" ? "email" : "telefono")} type={key === "email" ? "email" : key === "telefono" ? "tel" : "text"} value={draft[key as keyof typeof draft]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} placeholder={title} required={key !== "apellido"} maxLength={key === "telefono" ? 24 : key === "email" ? 254 : 80} /></label>)}
        {editing === "email" && <p>El correo actual seguirá activo hasta que confirmes el nuevo.</p>}
        {fieldError && <p role="alert" className="turnits-account-editor-error">{fieldError}</p>}
        <div className="turnits-account-editor-actions"><button type="submit" style={button} disabled={busy} aria-busy={busy}>{editing === "email" ? "Enviar enlace" : "Guardar"}</button></div>
      </form>
    </AccountEditor>}</AnimatePresence>
    {new URLSearchParams(window.location.search).get("email") === "error" && <p role="alert">El enlace venció o no se pudo confirmar. Solicitá uno nuevo.</p>}
  </>
}

function PlanSection({ session, identity }: { session: StoredSession; identity: Identity }) {
  const [account, setAccount] = useState<Account | null>(null)
  const [planDetails, setPlanDetails] = useState<CatalogPlan | null>(null)
  const [usage, setUsage] = useState<PlanUsage | null>(null)
  const [usageError, setUsageError] = useState(false)
  const [renewal, setRenewal] = useState<Renewal | null>(null)
  const [renewalAvailable, setRenewalAvailable] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState("")
  const reducedMotion = useReducedMotion()
  const returned = new URLSearchParams(window.location.search).get("status")?.startsWith("renovacion_")
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    const headers = { Authorization: `Bearer ${session.token}` }
    const base = `${appConfig.apiUrl}/suscripcion/${encodeURIComponent(session.slug)}`
    Promise.all([
      fetch(base + (returned ? "?retorno=1" : ""), { headers, cache: "no-store", signal: controller.signal }).then(async response => { const body = await response.json(); if (!response.ok || !body.success) throw new Error(); return body }),
      fetch(base + "/automatica", { headers, cache: "no-store", signal: controller.signal }).then(async response => response.status === 404 ? null : response.json()).catch(() => null),
    ]).then(([plan, automatic]) => { if (!controller.signal.aborted) { setAccount(plan); setRenewalAvailable(Boolean(automatic?.success)); setRenewal(automatic?.success ? automatic.suscripcion : null) } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    fetch(`${appConfig.apiUrl}/planes`, { cache: "no-store", signal: controller.signal })
      .then(response => response.json()).then(body => { if (!controller.signal.aborted) setPlanDetails(body.planes?.find((item: CatalogPlan) => item.id === identity.plan) || null) }).catch(() => {})
    fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/uso-plan`, { headers, cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok || !body.success) throw new Error(); return body.uso as PlanUsage })
      .then(value => { if (!controller.signal.aborted) setUsage(value) }).catch(() => { if (!controller.signal.aborted) setUsageError(true) })
    return () => controller.abort()
  }, [session.slug, session.token, identity.plan, attempt, returned])
  if (failed) return <><p role="alert">No pudimos cargar tu plan.</p><button style={action} onClick={() => setAttempt(attempt + 1)}>Reintentar</button></>
  if (!account) return <AccountSkeleton rows={6} />
  const next = renewal?.siguiente_cobro ? Date.parse(renewal.siguiente_cobro) : NaN
  const expiration = account.fecha_vencimiento ? Date.parse(account.fecha_vencimiento.slice(0, 10) + "T12:00:00-03:00")
    : typeof identity.suscripcion?.vencimiento_en === "number" ? identity.suscripcion.vencimiento_en : NaN
  const daysLeft = Number.isFinite(expiration) ? Math.ceil((expiration - Date.now()) / 86400000) : null
  const rejected = renewal?.ultimo_estado_pago === "rejected"
  const automatic = renewal?.estado === "authorized" || renewal?.estado === "paused"
  const trial = account.estado === "trial"
  const needsAction = account.vencida || rejected
  const statusMessage = account.vencida
    ? "Tu plan venció. Renová o pasá a Gratis para volver a usar la agenda."
    : rejected ? "El último débito de tu plan fue rechazado. Revisá cómo pagás Turnits y regularizá el plan."
    : account.cancelacion_programada ? "La baja está programada. Tu plan sigue activo hasta la fecha indicada."
    : trial ? "Tu prueba está activa. Elegí un plan antes de que termine si querés conservar estas funciones."
    : account.plan === "gratis" ? "Tu plan Gratis está activo. No tenés pagos pendientes de Turnits."
    : "Tu plan está activo. No tenés que hacer nada por ahora."
  async function scheduleCancellation() {
    if (cancelling) return
    setCancelling(true); setCancelError("")
    try {
      const response = await fetch(`${appConfig.apiUrl}/suscripcion/${encodeURIComponent(session.slug)}/cancelar-al-vencimiento`, { method: "POST", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(30000) })
      const result = await response.json()
      if (!response.ok || !result.success || !result.cancelacion_programada) throw new Error(result.error || "No pudimos programar la baja.")
      setAccount(current => current && { ...current, cancelacion_programada: result.cancelacion_programada })
      setRenewal(null)
      setConfirmCancel(false)
    } catch (error) { setCancelError(error instanceof Error ? error.message : "No pudimos programar la baja.") }
    finally { setCancelling(false) }
  }
  return <>
    {needsAction && <div className="account-plan-status needs-action" role="alert">
      <strong>Tenés una acción pendiente</strong>
      <p>{statusMessage}</p>
      <Link to="/planes" className="account-plan-primary">{account.vencida ? (account.premio_basico ? "Renovar o canjear Básico" : "Renovar o pasar a Gratis") : rejected ? "Regularizar mi plan" : "Gestionar mi plan"}</Link>
    </div>}
    <p style={{ fontSize: 16, fontWeight: 700, marginTop: 32 }}>Plan {account.vencida ? "vencido" : "actual"}</p>
    <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", borderBottom: "1px solid var(--account-border)", padding: "8px 0 14px" }}>
      <strong style={{ fontSize: "clamp(25px, 3vw, 38px)" }}><PlanMark plan={account.plan} size={34} /></strong>
      {Number.isFinite(expiration) && <strong style={{ fontSize: 22 }}>{account.vencida ? "Venció" : trial ? "La prueba termina" : "El plan vence"} el {dateFormat.format(expiration)}{!account.vencida && daysLeft !== null && daysLeft <= 7 && <small style={{ display: "block", fontSize: 14, color: "var(--account-warning)" }}>{daysLeft <= 0 ? "Vence hoy" : `Faltan ${daysLeft} ${daysLeft === 1 ? "día" : "días"}`}</small>}</strong>}
    </div>
    <div className="account-plan-actions" style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 16 }}>
      {!needsAction && <Link to="/planes" className="account-plan-primary">{account.plan === "gratis" ? "Conocer los planes" : "Gestionar mi plan"}</Link>}
      {account.plan !== "gratis" && !account.vencida && !account.cancelacion_programada && account.fecha_vencimiento && Number.isFinite(expiration) && <button type="button" style={{ ...button, color: "var(--account-muted)", background: "var(--account-surface)", border: "1px solid var(--account-border-strong)" }} onClick={() => { setCancelError(""); setConfirmCancel(true) }}>Cancelar suscripción</button>}
    </div>
    {account.premio_basico && <p role="status">Tenés {account.premio_basico.dias} días gratis de Básico por referidos. Si renovás, conservás el regalo. Si programás la baja, se activa al terminar tu plan. Si vence sin pago, podés canjearlo en <Link to="/planes">Planes</Link>.</p>}
    {account.cancelacion_programada && <div style={{ color: "var(--account-primary)", marginTop: 16 }}>{renewal?.plan && renewal.estado === "authorized" ? `Tu plan actual sigue vigente hasta el ${dateFormat.format(Date.parse(account.cancelacion_programada.fecha_fin + "T12:00:00-03:00"))}. El primer cobro del Plan ${planNames[renewal.plan] || renewal.plan} está previsto para después; si se aprueba, reemplazará la baja programada.` : account.premio_basico ? "Baja programada. Después se activa tu Básico gratis." : `Baja programada. Tu plan pasa a Gratis después del ${dateFormat.format(Date.parse(account.cancelacion_programada.fecha_fin + "T12:00:00-03:00"))}. Podés elegir otro plan para cuando termine esta vigencia.`}</div>}
    {account.cambio_programado && <p role="status" style={{ color: "var(--account-primary)", marginTop: 16 }}>Ya pagaste el Plan {planNames[account.cambio_programado.plan] || account.cambio_programado.plan}. Comienza el {dateFormat.format(Date.parse(account.cambio_programado.fecha_inicio + "T12:00:00-03:00"))}; hasta entonces seguís con tu plan actual.</p>}
    {renewal?.estado !== "pending" && <div style={{ padding: "20px 0", lineHeight: 1.6 }}>
      <strong>{automatic ? `Pago del plan de Turnits: mensual ${renewal?.estado === "paused" ? "pausado" : "activo"}` : account.plan === "gratis" || trial ? "Pago del plan de Turnits: sin cobros programados" : renewalAvailable ? "Pago del plan de Turnits: sin suscripción activa" : "Modalidad de pago: no disponible por ahora"}</strong>
      {Number.isFinite(next) && renewal?.estado === "authorized" && <p style={muted}>Próximo débito: {dateFormat.format(next)}. Es distinto de la fecha de vencimiento del plan.</p>}
      {rejected && <p role="alert" style={{ color: "var(--account-danger)" }}>El último débito fue rechazado. Revisá el medio con el que pagás Turnits y regularizá el plan desde «Gestionar mi plan».</p>}
    </div>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 42, margin: "28px 0" }}>
      <div>{planDetails && <strong style={{ fontSize: 23 }}>{planDetails.precio_mensual ? `$${planDetails.precio_mensual.toLocaleString("es-AR")} /mes` : "Gratis"}</strong>}
        <ul style={{ listStyle: "none", padding: 0, margin: "14px 0", display: "grid", gap: 12 }}>{(planFeatures[account.plan] || []).map(feature => <li key={feature} style={{ color: "var(--account-muted)", fontSize: 14 }}><AccountMark name="i-check">{feature}</AccountMark></li>)}</ul>
      </div>
      <div><strong style={{ fontSize: 21 }}>Funcionalidades de tu plan que usás hoy</strong>
        {usage ? <div style={{ display: "grid", gap: 10, marginTop: 14, color: "var(--account-muted)", fontSize: 14 }}>
          {usage.miembros > 0 && <AccountMark name="i-check">Equipo: {usage.miembros} {usage.miembros === 1 ? "miembro activo" : "miembros activos"} además del titular</AccountMark>}
          {usage.clientes > 0 && <div><AccountMark name="i-check">Clientes visibles: {planDetails?.clientes_visibles != null ? Math.min(usage.clientes, planDetails.clientes_visibles) : usage.clientes}{planDetails?.clientes_visibles != null ? ` de ${planDetails.clientes_visibles} permitidos` : ""}</AccountMark>{planDetails?.clientes_visibles != null && <><progress className="account-plan-usage" data-near-limit={usage.clientes >= planDetails.clientes_visibles * .8} aria-label="Uso del límite de clientes visibles" value={Math.min(usage.clientes, planDetails.clientes_visibles)} max={planDetails.clientes_visibles} />{usage.clientes >= planDetails.clientes_visibles * .8 && <span style={{ display: "block", color: "var(--account-warning)" }}>{usage.clientes >= planDetails.clientes_visibles ? "Alcanzaste el límite de clientes visibles." : "Te estás acercando al límite de clientes visibles."}</span>}</>}</div>}
          {usage.tema_personalizado && <AccountMark name="i-check">Tema personalizado activo</AccountMark>}
          {usage.medios.mercadopago && <AccountMark name="i-check">Cobros con Mercado Pago activos</AccountMark>}
          {usage.medios.transferencia && <AccountMark name="i-check">Transferencias activas</AccountMark>}
          {usage.medios.efectivo && <AccountMark name="i-check">Cobros en efectivo activos</AccountMark>}
          {!usage.miembros && !usage.clientes && !usage.tema_personalizado && !Object.values(usage.medios).some(Boolean) && <span>Todavía no hay funciones configuradas en uso.</span>}
        </div> : <p style={muted}>{usageError ? "No pudimos consultar el uso actual. Reintentá al volver a abrir Tu plan." : "Consultando el uso actual…"}</p>}
      </div>
    </div>
    {!account.cancelacion_programada && <p style={{ ...muted, marginTop: 24 }}>Tu plan y sus funciones siguen activos hasta la fecha indicada.</p>}
    {identity.suscripcion?.vencida && <div style={{ color: "var(--account-danger)" }}>La agenda está pausada hasta que regularices tu plan o pases a Gratis.</div>}
    {!account.vencida && <Suspense fallback={null}><CreditosCuenta baseUrl={appConfig.apiUrl} slug={session.slug} token={session.token} /></Suspense>}
    {createPortal(<AnimatePresence>{confirmCancel && <motion.div className="turnits-account-cancel-overlay" initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : .2 }}><div className="turnits-account-cancel-dialog" onKeyDown={event => { if (event.key === "Escape" && !cancelling) setConfirmCancel(false) }} role="alertdialog" aria-modal="true" aria-labelledby="cancel-plan-title" aria-describedby="cancel-plan-description"><h2 id="cancel-plan-title">Cancelar suscripción</h2><p id="cancel-plan-description">Tu Plan {planNames[account.plan]} seguirá activo hasta el {Number.isFinite(expiration) ? dateFormat.format(expiration) : "fin del período contratado"}. Al finalizar ese período, pasarás automáticamente a {account.premio_basico ? "Básico gratis por " + account.premio_basico.dias + " días y después a Gratis" : "Gratis"} y no se harán más cobros. Las funciones exclusivas de tu plan dejarán de estar disponibles.</p>{cancelError && <p role="alert" style={{ color: "var(--account-danger)" }}>{cancelError}</p>}<div className="turnits-account-cancel-actions"><button type="button" autoFocus style={button} onClick={scheduleCancellation} disabled={cancelling}>Confirmar cancelación</button><button type="button" style={action} onClick={() => setConfirmCancel(false)} disabled={cancelling}>Volver</button></div></div></motion.div>}</AnimatePresence>, document.body)}
  </>
}

function BillingSection({ session }: { session: StoredSession }) {
  const [income, setIncome] = useState<{ mercadopago: number; transferencia: number; efectivo: number } | null>(null)
  const [summary, setSummary] = useState<{ comisionesTurnits: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const month = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date())
  useEffect(() => {
    const controller = new AbortController()
    const options = { headers: { Authorization: `Bearer ${session.token}` }, cache: "no-store" as const, signal: controller.signal }
    fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/facturacion?mes=${month}`, options)
      .then(async response => { const body = await response.json(); if (!response.ok || !body.success || body.periodo !== month) throw new Error(); return body.servicios })
      .then(data => { if (!controller.signal.aborted) setIncome(data) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    fetch(`${appConfig.apiUrl}/finanzas/${encodeURIComponent(session.slug)}?mes=${month}`, options)
      .then(async response => { const body = await response.json(); if (!response.ok || !body.success || body.periodo !== month) throw new Error(); return body.summary })
      .then(data => { if (!controller.signal.aborted) setSummary(data) }).catch(() => {})
    return () => controller.abort()
  }, [session.slug, session.token, month])
  const money = (value: number) => "$" + Number(value || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })
  return <>
    <p style={{ fontWeight: 700 }}>Ingresos · {month}</p>
    {income ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 52, marginTop: 20 }}>
      {([["mercadopago", "Mercado Pago", "/assets/account/thesvg-color_mercado-pago.svg"], ["transferencia", "Transferencia", "/assets/framer/6HnJWRZrxyBon701og66LjgxfQ.svg"], ["efectivo", "Efectivo", "/assets/framer/achqfrkbUx8FK9Bi6iacF2pOKI.svg"]] as const).map(([key, label, icon]) =>
        <div key={key} style={{ minWidth: 0 }}><div style={{ display: "flex", alignItems: "center", gap: 8 }}><img src={icon} width={29} height={25} alt="" /><strong style={{ fontSize: 20 }}>{label}</strong></div><p style={{ fontSize: 24, fontWeight: 700, margin: "18px 0 8px" }}>{money(income[key])}</p><p style={{ ...muted, fontWeight: 600 }}>en servicios</p></div>)}
    </div> : failed ? <p role="alert">No pudimos consultar las finanzas de este mes.</p> : <AccountSkeleton rows={3} />}
    {summary && <Row title="Comisión de la plataforma" description="Total registrado este mes"><strong>{money(summary.comisionesTurnits)}</strong></Row>}
    <p style={{ ...muted, marginTop: 28 }}>Estos importes corresponden a servicios registrados. El historial de facturas y el desglose de productos o membresías todavía no están disponibles.</p>
  </>
}

function ConnectionsSection({ session }: { session: StoredSession }) {
  const [data, setData] = useState<{ mercadopago: boolean; google: boolean; whatsapp: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/conexiones`, { headers: { Authorization: `Bearer ${session.token}` }, cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok || !body.success) throw new Error(); return body })
      .then(body => { if (!controller.signal.aborted) setData(body) }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [session, attempt])
  if (failed) return <p role="alert">No pudimos consultar las conexiones. <button type="button" style={action} onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>
  if (!data) return <AccountSkeleton rows={3} />
  const items = [
    ["Mercado Pago", "/assets/account/thesvg-color_mercado-pago.svg", data.mercadopago],
    ["WhatsApp", "/assets/account/akar-icons_whatsapp-fill.svg", data.whatsapp],
    ["Google", "/assets/account/akar-icons_google-fill.svg", data.google],
  ] as const
  return <><div className="turnits-account-connections" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", border: "1px solid var(--account-border-strong)", marginTop: 35 }}>
    {items.map(([name, icon, connected]) => <div key={name} style={{ minHeight: 150, padding: 22, textAlign: "center" }}><div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 6 }}><img src={icon} width={34} height={29} alt="" /><strong style={{ fontSize: 24 }}>{name}</strong></div><p style={{ color: connected ? "var(--account-primary)" : "var(--account-muted)", fontSize: 25, margin: "25px 0 0" }}><AccountMark name={connected ? "i-check" : "i-x"}>{connected ? "Vinculado" : "Sin vincular"}</AccountMark></p></div>)}
  </div></>
}

export default function BusinessAccount() {
  const reducedSectionMotion = useReducedMotion()
  const [session] = useState(selectStoredSession)
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [settingsFailure, setSettingsFailure] = useState(false)
  const [failure, setFailure] = useState<"auth" | "load" | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [settingsAttempt, setSettingsAttempt] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const [mobileView, setMobileView] = useState<"menu" | "section">(() => new URLSearchParams(window.location.search).has("seccion") ? "section" : "menu")
  const [leavingMenu, setLeavingMenu] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetMessage, setResetMessage] = useState("")
  const [passwordStep, setPasswordStep] = useState<"code" | "new" | null>(null)
  const [passwordCode, setPasswordCode] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordError, setPasswordError] = useState("")
  const [params, setParams] = useSearchParams()
  const iosOrigin = iosAccountOrigin(params)
  const navigate = useNavigate()
  const section = sections.find(item => item.id === params.get("seccion"))?.id || "datos"
  const owner = Boolean(session?.slug && (!session.role || session.role === "owner"))
  const closeDelete = useCallback(() => setDeleting(false), [])

  useEffect(() => {
    if (!owner || !session) return
    let active = true
    verifyStoredSession(appConfig.apiUrl, session.token).then(result => {
      if (!active) return
      if (result.status === 401 || result.status === 403 || (result.ok && (!result.data?.active || result.data.slug !== session.slug || (result.data.rol && result.data.rol !== "owner")))) setFailure("auth")
      else if (result.ok && result.data) { setIdentity(result.data); setFailure(null) }
      else setFailure("load")
    }).catch(() => { if (active) setFailure("load") })
    return () => { active = false }
  }, [owner, session, attempt])
  useEffect(() => {
    if (!identity || !session) return
    const controller = new AbortController()
    setSettingsFailure(false)
    fetch(`${appConfig.apiUrl}/settings/${encodeURIComponent(session.slug)}`, { headers: { Authorization: `Bearer ${session.token}` }, cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok || !body.success || !body.settings) throw new Error(); return body.settings })
      .then(value => { if (!controller.signal.aborted) setSettings(value) })
      .catch(() => { if (!controller.signal.aborted) setSettingsFailure(true) })
    return () => controller.abort()
  }, [identity, session, settingsAttempt])
  async function resetPassword() {
    if (!identity?.email || resetting || !session) return
    setResetting(true)
    setPasswordError("")
    setResetMessage("")
    try {
      const response = await fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/password-code`, { method: "POST", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(30000) })
      const body = await response.json()
      if (!response.ok || !body.success) throw new Error(body.error || "No pudimos enviar el código.")
      setPasswordCode("")
      setPasswordStep("code")
    } catch (error) { const message = error instanceof Error ? error.message : "No pudimos enviar el código."; if (passwordStep) setPasswordError(message); else setResetMessage(message) }
    finally { setResetting(false) }
  }
  async function submitPassword(event: FormEvent) {
    event.preventDefault()
    if (!session || !passwordStep || resetting) return
    if (passwordStep === "code" && !/^\d{6}$/.test(passwordCode)) { setPasswordError("Ingresá los seis dígitos."); return }
    if (passwordStep === "new" && newPassword !== confirmPassword) { setPasswordError("Las contraseñas no coinciden."); return }
    setResetting(true); setPasswordError("")
    try {
      const response = await fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/password-code/${passwordStep === "code" ? "verify" : "complete"}`, { method: "POST", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" }, body: JSON.stringify(passwordStep === "code" ? { code: passwordCode } : { code: passwordCode, new_password: newPassword }), signal: AbortSignal.timeout(30000) })
      const body = await response.json()
      if (!response.ok || !body.success) throw new Error(body.error || "No pudimos completar el cambio.")
      if (passwordStep === "code") setPasswordStep("new")
      else { setPasswordStep(null); setPasswordCode(""); setNewPassword(""); setConfirmPassword("") }
    } catch (error) { setPasswordError(error instanceof Error ? error.message : "No pudimos completar el cambio.") }
    finally { setResetting(false) }
  }
  useEffect(() => {
    if (identity && !appConfig.nativeBusinessApp) preloadCreditPacks()
  }, [identity])
  const openPlans = section === "plan" && params.get("planes") === "1"
  const accountReturn = openPlans ? "/planes" : iosOrigin ? `/app/cuenta?origen=${iosOrigin}` : params.has("seccion") ? `/app/cuenta?seccion=${section}` : "/app/cuenta"
  if (!session || failure === "auth") return <Navigate to={`/login?tipo=negocio&volver=${encodeURIComponent(accountReturn)}`} replace />
  if (!owner) return <Navigate to="/app" replace />
  if (openPlans) return <Navigate to="/planes" replace />
  const active = sections.find(item => item.id === section)!
  const showPurchaseLinks = !appConfig.nativeBusinessApp
  const chooseSection = (next: Section) => { setParams(iosOrigin ? { origen: iosOrigin, seccion: next } : { seccion: next }); setMobileView("section") }
  const panel = `/panel/${encodeURIComponent(session.slug)}`
  const showMobileSection = window.matchMedia("(max-width:720px)").matches && mobileView === "section"
  const back = () => {
    if (showMobileSection) { setMobileView("menu"); setParams(iosOrigin ? { origen: iosOrigin } : {}); return }
    if (iosOrigin === "ios") {
      window.location.assign("com.turnits.business://cuenta/volver")
      return
    }
    if (window.matchMedia("(max-width:720px)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLeavingMenu(true)
      window.setTimeout(() => navigate(panel), 260)
      return
    }
    navigate(panel)
  }
  const purchaseLinks = showPurchaseLinks && <nav className="turnits-account-purchase-links" aria-label="Compras de Turnits">
      <Link to="/planes#creditos" className="turnits-account-purchase-link is-credits"
        onPointerEnter={preloadCreditPacks} onFocus={preloadCreditPacks}
        onClick={() => precargarCreditos(appConfig.apiUrl, session.slug, session.token)}>
        Comprar Créditos<img src="/assets/account/purchase-ticket.svg" width="16" height="16" alt="" />
      </Link>
      <Link to="/planes#planes" className="turnits-account-purchase-link is-upgrade"
        onPointerEnter={preloadCreditPacks} onFocus={preloadCreditPacks}>
        Mejorar Plan<img src="/assets/account/purchase-upgrade.svg" width="16" height="16" alt="" />
      </Link>
    </nav>
  return <main style={page} className={`turnits-account-page mobile-${mobileView}${leavingMenu ? " mobile-leaving" : ""}${showPurchaseLinks ? " has-purchase-links" : ""}`}>
    {iosOrigin === "ios-universal" && !showMobileSection
      ? <BackLink className="turnits-account-global-back" href="https://app.turnits.com/volver" label="Volver a Turnits Negocios" />
      : <BackButton className="turnits-account-global-back" onClick={back} aria-label={showMobileSection ? "Volver al menú de Cuenta" : iosOrigin ? "Volver a Turnits Negocios" : "Volver al panel"} />}
    <aside className="turnits-account-sidebar" style={sidebar}>
      <img className="turnits-account-logo-light" src="/assets/turnits-logo-completo.png" alt="Turnits" style={{ width: 185, height: 52, marginLeft: 14, objectFit: "contain", objectPosition: "left" }} />
      <img className="turnits-account-logo-dark" src="/assets/turnits-logo-completo.png" alt="" aria-hidden="true" style={{ width: 185, height: 52, marginLeft: 14, objectFit: "contain", objectPosition: "left" }} />
      {purchaseLinks && <div className="turnits-account-menu-purchases">{purchaseLinks}</div>}
      <nav id="turnits-account-sections" className="turnits-account-nav" aria-label="Configuración de cuenta" style={{ display: "grid", gap: 4, paddingTop: 30 }}>
        {sections.map(item => { const selected = section === item.id && (mobileView === "section" || window.matchMedia("(min-width:721px)").matches); return <button key={item.id} type="button" onClick={() => chooseSection(item.id)} aria-current={selected ? "page" : undefined} style={{ display: "flex", gap: 9, alignItems: "center", padding: "9px 4px", border: 0, background: "transparent", color: selected ? "var(--account-primary)" : "inherit", font: "inherit", fontSize: 18, fontWeight: selected ? 600 : 400, textAlign: "left", cursor: "pointer" }}><AccountIcon name={item.icon} />{item.label}</button> })}
      </nav>
    </aside>
    <div className="turnits-account-content" style={content}>
      <AnimatePresence mode="wait">{<motion.div key={`${section}-${mobileView}`} initial={reducedSectionMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={reducedSectionMotion ? undefined : { opacity: 0, y: -12 }} transition={{ duration: reducedSectionMotion ? 0 : .18, ease: "easeInOut" }} className="turnits-account-section-body">
      <header className="turnits-account-section-heading">
        <div>
          <h1 style={{ fontSize: "clamp(34px, 3vw, 48px)", lineHeight: 1.1, margin: "0 0 4px", fontWeight: 700 }}>{active.label}</h1>
          <p style={{ ...muted, fontSize: 16 }}>{active.subtitle}</p>
        </div>
        {purchaseLinks}
      </header>
      {settingsFailure && section === "datos" && <p role="alert" style={{ color: "var(--account-danger)", marginTop: 24 }}>No pudimos cargar tus datos. <button type="button" style={action} onClick={() => setSettingsAttempt(value => value + 1)}>Reintentar</button></p>}
      {failure === "load" ? <div style={{ marginTop: 70 }}><p role="alert">No pudimos cargar tu cuenta.</p><button style={button} onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div> : !identity ? <div style={{ marginTop: 70 }}><AccountSkeleton rows={section === "datos" ? 6 : 4} /></div> : <div style={{ marginTop: section === "plan" ? 0 : section === "conexiones" ? 40 : 60 }}>
        {section === "datos" && <DataSection session={session} identity={identity} settings={settings} reload={() => setSettingsAttempt(value => value + 1)} onDelete={() => setDeleting(true)} />}
        {section === "plan" && <PlanSection session={session} identity={identity} />}
        {section === "facturacion" && <BillingSection session={session} />}
        {section === "notificaciones" && <AccountOptions session={session} section="notificaciones" />}
        {section === "apariencia" && <AccountOptions session={session} section="apariencia" />}
        {section === "seguridad" && <><Row title="Contraseña" description="Te enviaremos un correo para cambiarla"><span aria-label="Contraseña oculta">••••••••••••</span><button type="button" style={{ ...action, color: "var(--account-text)" }} aria-label="Cambiar contraseña" onClick={resetPassword} disabled={resetting}><AccountIcon name="i-pencil" size={19} /></button></Row><Row title="Política de privacidad" description="Cómo cuidamos y usamos tus datos" last><Link to="/privacidad" target="_blank" rel="noopener noreferrer" aria-label="Política de privacidad, se abre en una pestaña nueva" style={action}><AccountMark name="i-arrow-up-right">Ir al documento</AccountMark></Link></Row><Row title="Términos y condiciones" description="Condiciones de uso de Turnits" last><Link to="/terminos" target="_blank" rel="noopener noreferrer" aria-label="Términos y condiciones, se abre en una pestaña nueva" style={action}><AccountMark name="i-arrow-up-right">Ir al documento</AccountMark></Link></Row>{resetMessage && <p role="alert">{resetMessage}</p>}<AnimatePresence>{passwordStep && <AccountEditor key="password" title={passwordStep === "code" ? "Cambiar contraseña" : "Nueva contraseña"} subtitle={passwordStep === "code" ? "Se envió un correo al correo asociado" : "Elegí una contraseña segura para tu cuenta"} onClose={() => { if (!resetting) { setPasswordStep(null); setPasswordError("") } }}><form className="turnits-account-editor-form" onSubmit={submitPassword}>{passwordStep === "code" ? <><label className="turnits-account-code"><span className="sr-only">Código de seis dígitos</span><input autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={passwordCode} onChange={event => setPasswordCode(event.target.value.replace(/\D/g, "").slice(0, 6))} /><span className="turnits-account-code-boxes" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index}>{passwordCode[index] || ""}</span>)}</span></label><button type="button" style={action} onClick={resetPassword} disabled={resetting}>Reenviar código</button></> : <><label><span>Contraseña nueva</span><input autoFocus type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} required /></label><label><span>Confirmar contraseña</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required /></label></>}{passwordError && <p role="alert" className="turnits-account-editor-error">{passwordError}</p>}<div className="turnits-account-editor-actions"><button type="submit" style={button} disabled={resetting}>{passwordStep === "code" ? "Continuar" : "Guardar contraseña"}</button></div></form></AccountEditor>}</AnimatePresence></>}
        {section === "conexiones" && <ConnectionsSection session={session} />}
        {createPortal(<AnimatePresence>{deleting && <MenuCuentaEliminarModal api={appConfig.apiUrl} email={identity.email || ""} plan={identity.plan || ""} logoutUrl="/login" onClose={closeDelete} session={session} />}</AnimatePresence>, document.body)}
      </div>}
      </motion.div>}</AnimatePresence>
    </div>
  </main>
}
