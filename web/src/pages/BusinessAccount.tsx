import { useCallback, useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence } from "framer-motion"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { BackButton } from "../components/BackButton"
import { PaymentSpinner } from "../components/PaymentSpinner"
import { appConfig } from "../config"
import { MenuCuentaEliminarModal, MenuCuentaPlanesModal } from "../migrated/panel/cuenta"
import { MenuFooter_cerrarSesion } from "../migrated/panel/common"
import { selectStoredSession, verifyStoredSession, type SessionVerification, type StoredSession } from "../shared/session-startup"
import { applyAccountAppearance, fetchAccountPreferences, saveAccountPreference, type AccountPreferences } from "../shared/account-preferences"

type Identity = NonNullable<SessionVerification["data"]>
type Settings = { nombre_persona: string; apellido: string; telefono: string; business_name: string; mp_status?: string; acepta_transferencia?: boolean; acepta_efectivo?: boolean }
type Renewal = { estado: string; siguiente_cobro: string | null; ultimo_estado_pago: string | null }
type Account = { plan: "gratis" | "basico" | "premium"; estado: string; fecha_vencimiento: string | null; vencida: boolean; compra?: { id: string } | null }
type CatalogPlan = { id: string; precio_mensual: number; miembros_adicionales: number | null; clientes_visibles: number | null; temas: boolean; promociones: boolean; pagos_directos: boolean; sin_cobro: boolean; sucursales: boolean; comision_tasa: number }
type Section = "datos" | "facturacion" | "plan" | "notificaciones" | "apariencia" | "seguridad" | "conexiones"
const sections: { id: Section; label: string; icon: string; subtitle: string }[] = [
  { id: "datos", label: "Tus datos", icon: "/assets/account/flowbite_profile-card-outline.svg", subtitle: "La información guardada" },
  { id: "facturacion", label: "Facturación", icon: "/assets/account/grommet-icons_money.svg", subtitle: "Mirá tus datos de facturación" },
  { id: "plan", label: "Tu plan", icon: "/assets/account/uix-sharp_succession-plan.svg", subtitle: "Gestioná tus suscripciones" },
  { id: "notificaciones", label: "Notificaciones", icon: "/assets/account/ant-design_notification-outlined.svg", subtitle: "Configurá las notificaciones que recibís" },
  { id: "apariencia", label: "Apariencia", icon: "/assets/panel-nav/bi_paint-bucket.svg", subtitle: "Personalizá cómo ves Turnits" },
  { id: "seguridad", label: "Seguridad", icon: "/assets/panel-nav/andrsrxn_user-background-sparkle.svg", subtitle: "Administrá tu privacidad" },
  { id: "conexiones", label: "Conexiones", icon: "/assets/panel-nav/fluent_payment-wireless-28-regular.svg", subtitle: "Se muestran las plataformas externas a Turnits" },
]
const planNames: Record<string, string> = { gratis: "Gratis", basico: "Básico", premium: "Premium" }
const planFeatures: Record<string, string[]> = {
  gratis: ["Agenda y recordatorios", "Servicios y productos ilimitados", "Sólo el titular", "Hasta 10 clientes visibles", "Estadísticas básicas y finanzas", "Mercado Pago para cobros"],
  basico: ["Todo lo de Gratis", "Titular + 2 miembros de equipo", "Hasta 50 clientes visibles", "Temas y estadísticas completas", "Combos y promociones", "Acceso y rendimiento del equipo", "Transferencia, efectivo y reservas sin cobro previo", "Sin comisión de Turnits"],
  premium: ["Todo lo de Básico", "Profesionales y clientes ilimitados", "Sucursales y encargados por sede", "Soporte prioritario", "Sin comisión de Turnits"],
}
const dateFormat = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" })
const page: CSSProperties = { minHeight: "100dvh", display: "grid", gridTemplateColumns: "270px minmax(0, 1fr)", background: "#fff", color: "#080808", fontFamily: "Arial, Helvetica, sans-serif" }
const sidebar: CSSProperties = { borderRight: "1px solid #bdbdbd", padding: "22px 42px", minWidth: 0 }
const content: CSSProperties = { minWidth: 0, padding: "clamp(28px, 3.7vw, 76px) clamp(24px, 6.4vw, 124px)", maxWidth: 1650, width: "100%", boxSizing: "border-box" }
const muted: CSSProperties = { color: "#606060", fontSize: 14, margin: 0 }
const action: CSSProperties = { border: 0, background: "transparent", color: "#176c20", font: "inherit", cursor: "pointer", padding: "8px 0", textDecoration: "none" }
const button: CSSProperties = { border: 0, borderRadius: 11, background: "#176c20", color: "#fff", font: "inherit", fontWeight: 700, padding: "9px 14px", cursor: "pointer" }
const input: CSSProperties = { border: "1px solid #aaa", borderRadius: 8, padding: "10px 12px", font: "inherit", fontSize: 16, minWidth: 0, width: "100%", boxSizing: "border-box" }

function Row({ title, description, children, last }: { title: string; description?: string; children: ReactNode; last?: boolean }) {
  return <div data-account-row style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, minHeight: 94, padding: "16px 0", borderBottom: last ? 0 : "1px solid #d4d4d4", boxSizing: "border-box", flexWrap: "wrap" }}>
    <div><strong style={{ fontSize: 16 }}>{title}</strong>{description && <p style={muted}>{description}</p>}</div>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 18, flexWrap: "wrap", overflowWrap: "anywhere" }}>{children}</div>
  </div>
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
    if (busy) return
    setBusy(key)
    setError("")
    try {
      const data = await saveAccountPreference(appConfig.apiUrl, session, group, key, value)
      setPreferences(data)
      applyAccountAppearance(data.appearance, "account")
    } catch (issue) { setError(issue instanceof Error ? issue.message : "No pudimos guardar la preferencia.") }
    finally { setBusy("") }
  }
  const toggle = (label: string, group: keyof AccountPreferences, key: string, checked: boolean, disabled = false) =>
    <button type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled || Boolean(busy)}
      onClick={() => update(group, key, key === "theme" ? checked ? "light" : "dark" : !checked)}
      style={{ width: 72, height: 25, padding: 3, borderRadius: 30, border: `1.5px solid ${checked ? "#176c20" : "#666"}`, background: "transparent", cursor: disabled ? "default" : "pointer", opacity: disabled ? .5 : 1 }}>
      <span style={{ display: "block", width: 17, height: 17, borderRadius: "50%", background: checked ? "#176c20" : "#666", marginLeft: checked ? "auto" : 0 }} />
    </button>
  if (!preferences) return error ? <p role="alert">{error} <button type="button" style={action} onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p> : <PaymentSpinner label="Cargando preferencias…" />
  const n = preferences.notifications, a = preferences.appearance
  return <>
    {section === "notificaciones" ? <>
      <Row title="Recibir notificaciones" description="Actúa sobre todos los avisos push">{toggle("Recibir notificaciones", "notifications", "enabled", n.enabled)}</Row>
      <Row title="Notificaciones de reservas" description="Confirmaciones, pendientes y cambios">{toggle("Notificaciones de reservas", "notifications", "bookings", n.bookings, !n.enabled)}</Row>
      <Row title="Notificaciones de recomendaciones" description="Consejos para mejorar tu negocio">{toggle("Notificaciones de recomendaciones", "notifications", "recommendations", n.recommendations, !n.enabled)}</Row>
      <Row title="Notificaciones de sistema" description="Alertas sobre cobros y funcionamiento" last>{toggle("Notificaciones de sistema", "notifications", "system", n.system, !n.enabled)}</Row>
      <p style={{ ...muted, marginTop: 18 }}>Estas opciones controlan los avisos push del titular. Los movimientos y avisos importantes siguen registrados en el panel.</p>
    </> : <>
      <Row title="Cambiar tema del panel" description="Elegí entre modo claro y oscuro">{toggle("Modo oscuro", "appearance", "theme", a.theme === "dark")}</Row>
      <Row title="Aumento de letras" description="Aumenta el tamaño de lectura">{toggle("Aumento de letras", "appearance", "large_text", a.large_text)}</Row>
      <Row title="Fuente" description="Cambiá la fuente de las letras"><select aria-label="Fuente" value={a.font} disabled={Boolean(busy)} onChange={event => update("appearance", "font", event.target.value)} style={{ ...input, width: "auto", padding: "4px 10px", fontSize: 13 }}><option value="system">Sistema</option><option value="sans">Sans serif</option><option value="serif">Serif</option></select></Row>
      <Row title="Contraste alto" description="Diferencia más los colores entre letras y fondo" last>{toggle("Contraste alto", "appearance", "high_contrast", a.high_contrast)}</Row>
    </>}
    {error && <p role="alert" style={{ color: "#a52323" }}>{error}</p>}
  </>
}

function DataSection({ session, identity, settings, reload, onDelete }: { session: StoredSession; identity: Identity; settings: Settings | null; reload: () => void; onDelete: () => void }) {
  const [editing, setEditing] = useState<"name" | "business" | "email" | "phone" | null>(null)
  const [draft, setDraft] = useState({ nombre_persona: "", apellido: "", business_name: "", email: "", telefono: "" })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const expired = identity.suscripcion?.vencida === true
  function begin(field: "name" | "business" | "email" | "phone") {
    if (!settings) return
    setDraft({ nombre_persona: settings.nombre_persona || "", apellido: settings.apellido || "", business_name: settings.business_name || "", email: identity.email || "", telefono: settings.telefono || "" })
    setMessage("")
    setEditing(field)
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editing || busy) return
    if (editing === "email") {
      setBusy(true)
      try {
        const response = await fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/cambiar-email`, { method: "POST", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ email: draft.email.trim() }), signal: AbortSignal.timeout(15000) })
        const body = await response.json()
        if (!response.ok || !body.success) throw new Error(body.error || "No pudimos enviar el enlace.")
        setEditing(null)
        setMessage("Revisá el nuevo correo y confirmá el cambio desde el enlace. Vence en una hora.")
      } catch (error) { setMessage(error instanceof Error ? error.message : "No pudimos enviar el enlace.") }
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
      setMessage("Datos guardados.")
      reload()
    } catch (error) { setMessage(error instanceof Error ? error.message : "No pudimos guardar los cambios.") }
    finally { setBusy(false) }
  }
  const pencil = (field: "name" | "business" | "email" | "phone", label: string) => (!expired || field === "email") && <button type="button" style={{ ...action, color: "#080808" }} aria-label={`Editar ${label}`} onClick={() => begin(field)}><img src="/assets/account/ant-design_edit-filled.svg" width={19} height={19} alt="" /></button>
  return <>
    <Row title="Nombre personal" description="Nombre del titular de la cuenta"><span>{[settings?.nombre_persona, settings?.apellido].filter(Boolean).join(" ") || identity.nombre_persona || "Sin completar"}</span>{pencil("name", "nombre personal")}</Row>
    <Row title="Nombre del negocio" description="Nombre visible de tu negocio"><span>{settings?.business_name || identity.business_name || "Sin completar"}</span>{pencil("business", "nombre del negocio")}</Row>
    <Row title="Correo electrónico" description="Dirección vinculada a la cuenta"><span>{identity.email || "Sin correo"}</span>{pencil("email", "correo electrónico")}</Row>
    <Row title="Número de teléfono" description="Número de contacto"><span>{settings?.telefono || "Sin completar"}</span>{pencil("phone", "teléfono")}</Row>
    <Row title="Plan" description="Tu tipo de plan"><Link style={action} to="/app/cuenta?seccion=plan">{planNames[identity.plan || ""] || "Ver plan"}</Link></Row>
    <Row title="Borrar todos los datos" description="Tus datos serán eliminados" last><button type="button" style={{ ...action, color: "#e12626" }} onClick={onDelete}>Eliminar cuenta</button></Row>
    {editing && <form onSubmit={save} style={{ display: "grid", gap: 12, maxWidth: 480, padding: 20, border: "1px solid #d4d4d4", borderRadius: 12 }}>
      <strong>Editar {editing === "name" ? "nombre personal" : editing === "business" ? "nombre del negocio" : editing === "email" ? "correo electrónico" : "teléfono"}</strong>
      {editing === "email" && <p style={muted}>Te enviaremos un enlace al nuevo correo para verificarlo. Hasta confirmarlo, seguirás ingresando con el actual.</p>}
      {(editing === "name" ? [["nombre_persona", "Nombre"], ["apellido", "Apellido"]] : editing === "business" ? [["business_name", "Nombre del negocio"]] : editing === "email" ? [["email", "Nuevo correo"]] : [["telefono", "Teléfono"]]).map(([key, label]) => <label key={key} style={{ display: "grid", gap: 5 }}>{label}<input style={input} type={key === "email" ? "email" : "text"} value={draft[key as keyof typeof draft]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} required={key !== "apellido"} maxLength={key === "telefono" ? 24 : key === "email" ? 254 : 80} /></label>)}
      <div style={{ display: "flex", gap: 16 }}><button type="submit" style={button} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button><button type="button" style={action} onClick={() => setEditing(null)}>Cancelar</button></div>
    </form>}
    {message && <p role="status">{message}</p>}
    {new URLSearchParams(window.location.search).get("email") === "ok" && <p role="status">Correo verificado. Ya podés ingresar con la nueva dirección.</p>}
    {new URLSearchParams(window.location.search).get("email") === "error" && <p role="alert">El enlace venció o no se pudo confirmar. Solicitá uno nuevo.</p>}
  </>
}

function PlanSection({ session, identity }: { session: StoredSession; identity: Identity }) {
  const [account, setAccount] = useState<Account | null>(null)
  const [planDetails, setPlanDetails] = useState<CatalogPlan | null>(null)
  const [renewal, setRenewal] = useState<Renewal | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [catalog, setCatalog] = useState(false)
  const [manage, setManage] = useState(false)
  const returned = new URLSearchParams(window.location.search).get("status")?.startsWith("renovacion_")
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    const headers = { Authorization: `Bearer ${session.token}` }
    const base = `${appConfig.apiUrl}/suscripcion/${encodeURIComponent(session.slug)}`
    Promise.all([
      fetch(base + (returned ? "?retorno=1" : ""), { headers, cache: "no-store", signal: controller.signal }).then(async response => { const body = await response.json(); if (!response.ok || !body.success) throw new Error(); return body }),
      fetch(base + "/automatica", { headers, cache: "no-store", signal: controller.signal }).then(async response => response.status === 404 ? null : response.json()).catch(() => null),
    ]).then(([plan, automatic]) => { if (!controller.signal.aborted) { setAccount(plan); setRenewal(automatic?.success ? automatic.suscripcion : null) } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    fetch(`${appConfig.apiUrl}/planes`, { cache: "no-store", signal: controller.signal })
      .then(response => response.json()).then(body => { if (!controller.signal.aborted) setPlanDetails(body.planes?.find((item: CatalogPlan) => item.id === identity.plan) || null) }).catch(() => {})
    return () => controller.abort()
  }, [session.slug, session.token, identity.plan, attempt, returned])
  if (failed) return <><p role="alert">No pudimos cargar tu plan.</p><button style={action} onClick={() => setAttempt(attempt + 1)}>Reintentar</button></>
  if (!account) return <PaymentSpinner label="Cargando tu plan…" />
  const next = renewal?.siguiente_cobro ? Date.parse(renewal.siguiente_cobro) : NaN
  const expiration = typeof identity.suscripcion?.vencimiento_en === "number" ? identity.suscripcion.vencimiento_en - 1
    : account.fecha_vencimiento ? Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(account.fecha_vencimiento) ? account.fecha_vencimiento + "T12:00:00-03:00" : account.fecha_vencimiento) : NaN
  return <>
    <p style={{ fontSize: 16, fontWeight: 700, marginTop: 72 }}>Plan {account.vencida ? "vencido" : "actual"}</p>
    <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", borderBottom: "1px solid #ccc", padding: "8px 0 14px" }}>
      <strong style={{ color: "#176c20", fontSize: "clamp(25px, 3vw, 38px)" }}>♧ Plan {planNames[account.plan]}</strong>
      {Number.isFinite(expiration) && <strong style={{ fontSize: 22 }}>{account.vencida ? "Venció" : "Vence"} el {dateFormat.format(expiration)}</strong>}
      <div style={{ display: "flex", gap: 12, marginLeft: "auto", flexWrap: "wrap" }}>
        <button type="button" style={button} onClick={() => { setManage(false); setCatalog(value => !value) }}>{catalog ? "Cerrar planes" : account.vencida ? "Renovar o pasar a Gratis" : "Renovar"}</button>
        {renewal && ["authorized", "paused"].includes(renewal.estado) && <button type="button" style={{ ...button, color: "#555", background: "#fff", border: "1px solid #888" }} onClick={() => { setManage(true); setCatalog(true) }}>Cancelar suscripción</button>}
      </div>
    </div>
    {renewal && ["authorized", "paused"].includes(renewal.estado) && <div style={{ padding: "20px 0", lineHeight: 1.6 }}>
      <strong>Débito automático: {renewal.estado === "paused" ? "Pausado" : "Activo"}</strong>
      {Number.isFinite(next) && renewal.estado === "authorized" && <p style={muted}>Próximo cobro: {dateFormat.format(next)}</p>}
      {renewal.ultimo_estado_pago === "rejected" && <p role="alert" style={{ color: "#a52323" }}>Mercado Pago rechazó el último cobro. Revisá el medio de pago en Mercado Pago y gestioná tu suscripción acá.</p>}
    </div>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 42, margin: "28px 0" }}>
      <div>{planDetails && <strong style={{ fontSize: 23 }}>{planDetails.precio_mensual ? `$${planDetails.precio_mensual.toLocaleString("es-AR")} /mes` : "Gratis"}</strong>}
        <ul style={{ listStyle: "none", padding: 0, margin: "14px 0", display: "grid", gap: 12 }}>{(planFeatures[account.plan] || []).map(feature => <li key={feature} style={{ color: "#555", fontSize: 14 }}>✓ {feature}</li>)}</ul>
      </div>
      <div><strong style={{ fontSize: 21 }}>Funcionalidades que son parte de tu plan</strong>
        {planDetails && <div style={{ display: "grid", gap: 10, marginTop: 14, color: "#555", fontSize: 14 }}>
          <span>Miembros del equipo: {planDetails.miembros_adicionales === null ? "sin límite" : `titular + ${planDetails.miembros_adicionales}`}</span>
          <span>Clientes visibles: {planDetails.clientes_visibles ?? "sin límite"}</span>
          <span>Tema personalizado: {planDetails.temas ? "incluido" : "no incluido"}</span>
          <span>Medios de cobro: Mercado Pago{planDetails.pagos_directos ? ", transferencia y efectivo" : ""}</span>
        </div>}
      </div>
    </div>
    {catalog && <div style={{ marginTop: 24 }}><MenuCuentaPlanesModal key={manage ? "manage" : "plans"} api={appConfig.apiUrl} checkoutLogo={appConfig.logoUrl} initialManage={manage} onAutomaticChange={() => setAttempt(value => value + 1)} inlineCatalog={{ slug: session.slug, token: session.token, account }} /></div>}
    {!catalog && <p style={{ ...muted, marginTop: 24 }}>Desde acá podés cambiar de plan, renovar o gestionar una suscripción activa o pausada. El plan anual se paga una sola vez.</p>}
    {identity.suscripcion?.vencida && <p role="status" style={{ color: "#a52323" }}>La agenda está pausada hasta que regularices tu plan o pases a Gratis.</p>}
  </>
}

function BillingSection({ session, settings, panel }: { session: StoredSession; settings: Settings | null; panel: string }) {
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
      {([["mercadopago", "Mercado Pago", "/assets/account/thesvg-color_mercado-pago.svg"], ["transferencia", "Transferencia", "/assets/panel-nav/fluent_payment-wireless-28-regular.svg"], ["efectivo", "Efectivo", "/assets/framer/achqfrkbUx8FK9Bi6iacF2pOKI.svg"]] as const).map(([key, label, icon]) =>
        <div key={key} style={{ minWidth: 0 }}><div style={{ display: "flex", alignItems: "center", gap: 8 }}><img src={icon} width={29} height={25} alt="" /><strong style={{ fontSize: 20 }}>{label}</strong></div><p style={{ fontSize: 24, fontWeight: 700, margin: "18px 0 8px" }}>{money(income[key])}</p><p style={{ ...muted, fontWeight: 600 }}>en servicios</p></div>)}
    </div> : failed ? <p role="status">No pudimos consultar las finanzas de este mes.</p> : <PaymentSpinner label="Cargando facturación…" />}
    {summary && <Row title="Comisión de la plataforma" description="Total registrado este mes"><strong>{money(summary.comisionesTurnits)}</strong></Row>}
    <p style={{ ...muted, marginTop: 28 }}>Estos importes corresponden a servicios registrados. El historial de facturas y el desglose de productos o membresías todavía no están disponibles.</p>
    {settings && <p style={{ ...muted, marginTop: 14 }}>Medios configurados: Mercado Pago {settings.mp_status === "Conectado" ? "vinculado" : "sin vincular"}; transferencia {settings.acepta_transferencia ? "activa" : "inactiva"}; efectivo {settings.acepta_efectivo ? "activo" : "inactivo"}.</p>}
    <Link style={action} to={`${panel}?seccion=pagos&vista=metodos`}>Configurar medios de cobro ↗</Link>
  </>
}

function ConnectionsSection({ session, panel }: { session: StoredSession; panel: string }) {
  const [data, setData] = useState<{ mercadopago: boolean; google: boolean; whatsapp: "turnits" | "unavailable" } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${appConfig.apiUrl}/cuenta/${encodeURIComponent(session.slug)}/conexiones`, { headers: { Authorization: `Bearer ${session.token}` }, cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok || !body.success) throw new Error(); return body })
      .then(body => { if (!controller.signal.aborted) setData(body) }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [session])
  if (failed) return <p role="alert">No pudimos consultar las conexiones. Volvé a intentar más tarde.</p>
  if (!data) return <PaymentSpinner label="Cargando conexiones…" />
  const items = [
    ["Mercado Pago", "/assets/account/thesvg-color_mercado-pago.svg", data.mercadopago ? "✓ Vinculado" : "× Sin vincular", data.mercadopago],
    ["WhatsApp", "/assets/account/akar-icons_whatsapp-fill.svg", data.whatsapp === "turnits" ? "✓ Disponible por Turnits" : "× No disponible", data.whatsapp === "turnits"],
    ["Google", "/assets/account/akar-icons_google-fill.svg", data.google ? "✓ Vinculado" : "× Sin vincular", data.google],
  ] as const
  return <><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", border: "1px solid #444", marginTop: 35 }}>
    {items.map(([name, icon, label, connected], index) => <div key={name} style={{ minHeight: 145, padding: 22, textAlign: "center", borderRight: index < 2 ? "1px solid #999" : 0 }}><div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 6 }}><img src={icon} width={30} height={26} alt="" /><strong style={{ fontSize: 21 }}>{name}</strong></div><p style={{ color: connected ? "#176c20" : "#666", fontSize: 20, margin: "25px 0 0" }}>{label}</p></div>)}
  </div><p style={{ ...muted, marginTop: 18 }}>Google indica el acceso del titular. WhatsApp es un servicio de Turnits y no necesita vincular una cuenta personal.</p><Link style={action} to={`${panel}?seccion=pagos&vista=metodos`}>Gestionar Mercado Pago ↗</Link></>
}

export default function BusinessAccount() {
  const [session] = useState(selectStoredSession)
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [failure, setFailure] = useState<"auth" | "load" | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [settingsAttempt, setSettingsAttempt] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetMessage, setResetMessage] = useState("")
  const [params, setParams] = useSearchParams()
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
    fetch(`${appConfig.apiUrl}/settings/${encodeURIComponent(session.slug)}`, { headers: { Authorization: `Bearer ${session.token}` }, cache: "no-store", signal: controller.signal })
      .then(response => response.json()).then(body => { if (!controller.signal.aborted && body.success) setSettings(body.settings) }).catch(() => {})
    return () => controller.abort()
  }, [identity, session, settingsAttempt])
  async function resetPassword() {
    if (!identity?.email || resetting) return
    setResetting(true)
    try {
      const response = await fetch(`${appConfig.apiUrl}/auth/forgot-password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: identity.email, tipo_cuenta: "negocio" }), signal: AbortSignal.timeout(10000) })
      const body = await response.json()
      if (!response.ok || !body.success) throw new Error()
      setResetMessage("Revisá tu correo para cambiar la contraseña.")
    } catch { setResetMessage("No pudimos solicitar el enlace. Volvé a intentar.") }
    finally { setResetting(false) }
  }
  if (!session || failure === "auth") return <Navigate to={`/login?tipo=negocio&volver=${encodeURIComponent(section === "plan" ? "/app/cuenta?seccion=plan" : "/app/cuenta")}`} replace />
  if (!owner) return <Navigate to="/app" replace />
  const active = sections.find(item => item.id === section)!
  const panel = `/panel/${encodeURIComponent(session.slug)}`
  return <main style={page} className="turnits-account-page">
    <style>{`@media(max-width:720px){.turnits-account-page{display:block!important}.turnits-account-sidebar{border-right:0!important;border-bottom:1px solid #ddd;padding:18px 20px!important}.turnits-account-nav{display:flex!important;overflow-x:auto;gap:8px;padding:12px 0 2px!important}.turnits-account-nav button{white-space:nowrap;padding:9px 11px!important;border:1px solid #ddd!important;border-radius:9px}.turnits-account-content{padding:30px 20px!important}.turnits-account-page .tn-planes-grid{grid-template-columns:1fr}}`}</style>
    <aside className="turnits-account-sidebar" style={sidebar}>
      <img src="/assets/turnits-logo.svg" alt="Turnits" style={{ width: 176, maxWidth: "100%", height: 40, objectFit: "contain", objectPosition: "left" }} />
      <nav className="turnits-account-nav" aria-label="Configuración de cuenta" style={{ display: "grid", gap: 4, paddingTop: 30 }}>
        {sections.map(item => <button key={item.id} type="button" onClick={() => setParams({ seccion: item.id })} aria-current={section === item.id ? "page" : undefined} style={{ display: "flex", gap: 9, alignItems: "center", padding: "9px 4px", border: 0, background: "transparent", color: section === item.id ? "#176c20" : "inherit", font: "inherit", fontSize: 16, fontWeight: section === item.id ? 600 : 400, textAlign: "left", cursor: "pointer" }}><img src={item.icon} width={21} height={21} alt="" style={{ filter: section === item.id ? "invert(30%) sepia(85%) saturate(690%) hue-rotate(80deg)" : undefined }} />{item.label}</button>)}
      </nav>
    </aside>
    <div className="turnits-account-content" style={content}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>{identity?.suscripcion?.vencida !== true && <BackButton onClick={() => navigate(panel)} aria-label="Volver al panel" />}</div>
      <h1 style={{ fontSize: "clamp(34px, 3vw, 48px)", lineHeight: 1.1, margin: "12px 0 4px", fontWeight: 700 }}>{active.label}</h1>
      <p style={{ ...muted, fontSize: 16 }}>{active.subtitle}</p>
      {failure === "load" ? <div style={{ marginTop: 70 }}><p role="alert">No pudimos cargar tu cuenta.</p><button style={button} onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div> : !identity ? <div style={{ marginTop: 70 }}><PaymentSpinner label="Cargando tu cuenta…" /></div> : <div style={{ marginTop: section === "plan" ? 0 : 60 }}>
        {section === "datos" && <DataSection session={session} identity={identity} settings={settings} reload={() => setSettingsAttempt(value => value + 1)} onDelete={() => setDeleting(true)} />}
        {section === "plan" && <PlanSection session={session} identity={identity} />}
        {section === "facturacion" && <BillingSection session={session} settings={settings} panel={panel} />}
        {section === "notificaciones" && <AccountOptions session={session} section="notificaciones" />}
        {section === "apariencia" && <AccountOptions session={session} section="apariencia" />}
        {section === "seguridad" && <><Row title="Contraseña" description="Te enviaremos un correo para cambiarla"><span>••••••••••••</span><button type="button" style={action} onClick={resetPassword} disabled={resetting}>{resetting ? "Enviando…" : "✎ Cambiar"}</button></Row><Row title="Política de privacidad"><Link to="/privacidad" style={action}>Ir al documento ↗</Link></Row><Row title="Términos y condiciones" last><Link to="/terminos" style={action}>Ir al documento ↗</Link></Row>{resetMessage && <p role="status">{resetMessage}</p>}</>}
        {section === "conexiones" && <ConnectionsSection session={session} panel={panel} />}
        <footer style={{ marginTop: 60, display: "flex", gap: 24, flexWrap: "wrap" }}><button style={action} type="button" onClick={() => MenuFooter_cerrarSesion("/login")}>Cerrar sesión</button><a href={appConfig.panel.soporteUrl} style={action} target="_blank" rel="noopener noreferrer">Contactar a soporte ↗</a></footer>
        {createPortal(<AnimatePresence>{deleting && <MenuCuentaEliminarModal api={appConfig.apiUrl} email={identity.email || ""} plan={identity.plan || ""} logoutUrl="/login" onClose={closeDelete} session={session} />}</AnimatePresence>, document.body)}
      </div>}
    </div>
  </main>
}
