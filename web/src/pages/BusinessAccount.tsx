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

type Identity = NonNullable<SessionVerification["data"]>
type Settings = { nombre_persona: string; apellido: string; telefono: string; business_name: string; mp_status?: string; acepta_transferencia?: boolean; acepta_efectivo?: boolean }
type Renewal = { estado: string; siguiente_cobro: string | null; ultimo_estado_pago: string | null }
type Account = { plan: "gratis" | "basico" | "premium"; estado: string; fecha_vencimiento: string | null; vencida: boolean; compra?: { id: string } | null }
type Section = "datos" | "facturacion" | "plan" | "notificaciones" | "apariencia" | "seguridad" | "conexiones"
const sections: { id: Section; label: string; icon: string; subtitle: string }[] = [
  { id: "datos", label: "Tus datos", icon: "▣", subtitle: "La información guardada" },
  { id: "facturacion", label: "Facturación", icon: "▤", subtitle: "Mirá tus datos de facturación" },
  { id: "plan", label: "Tu plan", icon: "♕", subtitle: "Gestioná tu suscripción" },
  { id: "notificaciones", label: "Notificaciones", icon: "⚑", subtitle: "Configurá las notificaciones que recibís" },
  { id: "apariencia", label: "Apariencia", icon: "☼", subtitle: "Personalizá cómo ves tu cuenta" },
  { id: "seguridad", label: "Seguridad", icon: "◈", subtitle: "Administrá tu privacidad" },
  { id: "conexiones", label: "Conexiones", icon: "♧", subtitle: "Plataformas externas vinculadas a Turnits" },
]
const planNames: Record<string, string> = { gratis: "Gratis", basico: "Básico", premium: "Premium" }
const dateFormat = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" })
const page: CSSProperties = { minHeight: "100dvh", display: "grid", gridTemplateColumns: "minmax(220px, 270px) minmax(0, 1fr)", background: "#fff", color: "#080808", fontFamily: "Arial, Helvetica, sans-serif" }
const sidebar: CSSProperties = { borderRight: "1px solid #bdbdbd", padding: "24px 32px", minWidth: 0 }
const content: CSSProperties = { minWidth: 0, padding: "clamp(30px, 4vw, 76px) clamp(24px, 6.4vw, 124px)", maxWidth: 1650, width: "100%", boxSizing: "border-box" }
const muted: CSSProperties = { color: "#606060", fontSize: 16, margin: 0 }
const action: CSSProperties = { border: 0, background: "transparent", color: "#176c20", font: "inherit", cursor: "pointer", padding: "8px 0", textDecoration: "none" }
const button: CSSProperties = { border: 0, borderRadius: 12, background: "#176c20", color: "#fff", font: "inherit", fontWeight: 700, padding: "11px 16px", cursor: "pointer" }
const input: CSSProperties = { border: "1px solid #aaa", borderRadius: 8, padding: "10px 12px", font: "inherit", fontSize: 16, minWidth: 0, width: "100%", boxSizing: "border-box" }

function Row({ title, description, children, last }: { title: string; description?: string; children: ReactNode; last?: boolean }) {
  return <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, minHeight: 96, padding: "18px 0", borderBottom: last ? 0 : "1px solid #d4d4d4", boxSizing: "border-box", flexWrap: "wrap" }}>
    <div><strong style={{ fontSize: 17 }}>{title}</strong>{description && <p style={muted}>{description}</p>}</div>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 18, flexWrap: "wrap", overflowWrap: "anywhere" }}>{children}</div>
  </div>
}

function DataSection({ session, identity, settings, reload, onDelete }: { session: StoredSession; identity: Identity; settings: Settings | null; reload: () => void; onDelete: () => void }) {
  const [editing, setEditing] = useState<"name" | "business" | "phone" | null>(null)
  const [draft, setDraft] = useState({ nombre_persona: "", apellido: "", business_name: "", telefono: "" })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const expired = identity.suscripcion?.vencida === true
  function begin(field: "name" | "business" | "phone") {
    if (!settings) return
    setDraft({ nombre_persona: settings.nombre_persona || "", apellido: settings.apellido || "", business_name: settings.business_name || "", telefono: settings.telefono || "" })
    setMessage("")
    setEditing(field)
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editing || busy) return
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
  const pencil = (field: "name" | "business" | "phone", label: string) => !expired && <button type="button" style={{ ...action, color: "#080808", fontSize: 22 }} aria-label={`Editar ${label}`} onClick={() => begin(field)}>✎</button>
  return <>
    <Row title="Nombre personal" description="Nombre del titular de la cuenta"><span>{[settings?.nombre_persona, settings?.apellido].filter(Boolean).join(" ") || identity.nombre_persona || "Sin completar"}</span>{pencil("name", "nombre personal")}</Row>
    <Row title="Nombre del negocio" description="Nombre visible de tu negocio"><span>{settings?.business_name || identity.business_name || "Sin completar"}</span>{pencil("business", "nombre del negocio")}</Row>
    <Row title="Correo electrónico" description="Dirección vinculada a la cuenta"><span>{identity.email || "Sin correo"}</span></Row>
    <Row title="Número de teléfono" description="Número de contacto"><span>{settings?.telefono || "Sin completar"}</span>{pencil("phone", "teléfono")}</Row>
    <Row title="Plan" description="Tu tipo de plan"><Link style={action} to="/app/cuenta?seccion=plan">{planNames[identity.plan || ""] || "Ver plan"}</Link></Row>
    <Row title="Borrar todos los datos" description="Tus datos serán eliminados" last><button type="button" style={{ ...action, color: "#e12626" }} onClick={onDelete}>Eliminar cuenta</button></Row>
    {editing && <form onSubmit={save} style={{ display: "grid", gap: 12, maxWidth: 480, padding: 20, border: "1px solid #d4d4d4", borderRadius: 12 }}>
      <strong>Editar {editing === "name" ? "nombre personal" : editing === "business" ? "nombre del negocio" : "teléfono"}</strong>
      {(editing === "name" ? [["nombre_persona", "Nombre"], ["apellido", "Apellido"]] : editing === "business" ? [["business_name", "Nombre del negocio"]] : [["telefono", "Teléfono"]]).map(([key, label]) => <label key={key} style={{ display: "grid", gap: 5 }}>{label}<input style={input} value={draft[key as keyof typeof draft]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} required={key !== "apellido"} maxLength={key === "telefono" ? 24 : 80} /></label>)}
      <div style={{ display: "flex", gap: 16 }}><button type="submit" style={button} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button><button type="button" style={action} onClick={() => setEditing(null)}>Cancelar</button></div>
    </form>}
    {message && <p role="status">{message}</p>}
  </>
}

function PlanSection({ session, identity }: { session: StoredSession; identity: Identity }) {
  const [account, setAccount] = useState<Account | null>(null)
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
    return () => controller.abort()
  }, [session.slug, session.token, attempt, returned])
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
    {catalog && <div style={{ marginTop: 24 }}><MenuCuentaPlanesModal key={manage ? "manage" : "plans"} api={appConfig.apiUrl} checkoutLogo={appConfig.logoUrl} initialManage={manage} onAutomaticChange={() => setAttempt(value => value + 1)} inlineCatalog={{ slug: session.slug, token: session.token, account }} /></div>}
    {!catalog && <p style={{ ...muted, marginTop: 24 }}>Desde acá podés cambiar de plan, renovar o gestionar una suscripción activa o pausada. El plan anual se paga una sola vez.</p>}
    {identity.suscripcion?.vencida && <p role="status" style={{ color: "#a52323" }}>La agenda está pausada hasta que regularices tu plan o pases a Gratis.</p>}
  </>
}

function BillingSection({ session, settings, panel }: { session: StoredSession; settings: Settings | null; panel: string }) {
  const [summary, setSummary] = useState<{ ingresosBrutos: number; comisionesMercadoPago: number; comisionesTurnits: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const month = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date())
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${appConfig.apiUrl}/finanzas/${encodeURIComponent(session.slug)}?mes=${month}`, { headers: { Authorization: `Bearer ${session.token}` }, cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok || !body.success || body.periodo !== month) throw new Error(); return body.summary })
      .then(data => { if (!controller.signal.aborted) setSummary(data) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [session.slug, session.token, month])
  const money = (value: number) => "$" + Number(value || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })
  return <>
    <p style={{ fontWeight: 700 }}>Ingresos · {month}</p>
    {summary ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 24, marginTop: 20 }}>
      {[["Total de ingresos", summary.ingresosBrutos], ["Comisión Mercado Pago", summary.comisionesMercadoPago], ["Comisión de Turnits", summary.comisionesTurnits]].map(([label, value]) => <div key={label} style={{ borderBottom: "1px solid #ddd", padding: "12px 0 22px" }}><strong style={{ fontSize: 20 }}>{label}</strong><p style={{ fontSize: 25, fontWeight: 700, margin: "15px 0 0" }}>{money(Number(value))}</p></div>)}
    </div> : failed ? <p role="status">No pudimos consultar las finanzas de este mes.</p> : <PaymentSpinner label="Cargando facturación…" />}
    <p style={{ ...muted, marginTop: 28 }}>El desglose por Mercado Pago, transferencia y efectivo, y el historial de facturas todavía no están disponibles en Cuenta.</p>
    {settings && <p style={{ ...muted, marginTop: 14 }}>Medios configurados: Mercado Pago {settings.mp_status === "Conectado" ? "vinculado" : "sin vincular"}; transferencia {settings.acepta_transferencia ? "activa" : "inactiva"}; efectivo {settings.acepta_efectivo ? "activo" : "inactivo"}.</p>}
    <Link style={action} to={`${panel}?seccion=pagos&vista=metodos`}>Configurar medios de cobro ↗</Link>
  </>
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
      <img src={appConfig.logoUrl} alt="Turnits" style={{ width: 230, maxWidth: "100%", height: 48, objectFit: "contain", objectPosition: "left" }} />
      <nav className="turnits-account-nav" aria-label="Configuración de cuenta" style={{ display: "grid", gap: 4, paddingTop: 30 }}>
        {sections.map(item => <button key={item.id} type="button" onClick={() => setParams({ seccion: item.id })} aria-current={section === item.id ? "page" : undefined} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: 0, background: "transparent", color: section === item.id ? "#176c20" : "inherit", font: "inherit", fontSize: 18, fontWeight: section === item.id ? 700 : 400, textAlign: "left", cursor: "pointer" }}><span aria-hidden="true" style={{ fontSize: 23, width: 24, textAlign: "center" }}>{item.icon}</span>{item.label}</button>)}
      </nav>
    </aside>
    <div className="turnits-account-content" style={content}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>{identity?.suscripcion?.vencida !== true && <BackButton onClick={() => navigate(panel)} aria-label="Volver al panel" />}</div>
      <h1 style={{ fontSize: "clamp(35px, 4vw, 50px)", lineHeight: 1.1, margin: "12px 0 4px" }}>{active.label}</h1>
      <p style={{ ...muted, fontSize: 18 }}>{active.subtitle}</p>
      {failure === "load" ? <div style={{ marginTop: 70 }}><p role="alert">No pudimos cargar tu cuenta.</p><button style={button} onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div> : !identity ? <div style={{ marginTop: 70 }}><PaymentSpinner label="Cargando tu cuenta…" /></div> : <div style={{ marginTop: section === "plan" ? 0 : 60 }}>
        {section === "datos" && <DataSection session={session} identity={identity} settings={settings} reload={() => setSettingsAttempt(value => value + 1)} onDelete={() => setDeleting(true)} />}
        {section === "plan" && <PlanSection session={session} identity={identity} />}
        {section === "facturacion" && <BillingSection session={session} settings={settings} panel={panel} />}
        {section === "notificaciones" && <><Row title="Notificaciones de la cuenta" description="Los avisos importantes de reservas y sistema siguen activos"><span>Activadas</span></Row><p style={{ ...muted, marginTop: 20 }}>Todavía no hay preferencias por categoría guardadas para este titular. No se pueden desactivar estos avisos desde Cuenta.</p></>}
        {section === "apariencia" && <><Row title="Tema del panel" description="Se configura desde el panel"><Link style={action} to={`${panel}?seccion=temas`}>Ir a temas ↗</Link></Row><Row title="Tamaño de letra y contraste" description="Usá las opciones de accesibilidad de tu navegador"><span>Configuración del navegador</span></Row></>}
        {section === "seguridad" && <><Row title="Contraseña" description="Te enviaremos un correo para cambiarla"><span>••••••••••••</span><button type="button" style={action} onClick={resetPassword} disabled={resetting}>{resetting ? "Enviando…" : "✎ Cambiar"}</button></Row><Row title="Política de privacidad"><Link to="/privacidad" style={action}>Ir al documento ↗</Link></Row><Row title="Términos y condiciones" last><Link to="/terminos" style={action}>Ir al documento ↗</Link></Row>{resetMessage && <p role="status">{resetMessage}</p>}</>}
        {section === "conexiones" && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", border: "1px solid #333" }}><div style={{ padding: 28, textAlign: "center", borderRight: "1px solid #aaa" }}><strong style={{ fontSize: 23 }}>Mercado Pago</strong><p style={{ color: settings?.mp_status === "Conectado" ? "#176c20" : "#606060", fontSize: 22 }}>{!settings ? "Consultando…" : settings.mp_status === "Conectado" ? "✓ Vinculado" : "× Sin vincular"}</p></div><div style={{ padding: 28, textAlign: "center", borderRight: "1px solid #aaa" }}><strong style={{ fontSize: 23 }}>WhatsApp</strong><p style={muted}>Estado no disponible</p></div><div style={{ padding: 28, textAlign: "center" }}><strong style={{ fontSize: 23 }}>Google</strong><p style={muted}>Estado no disponible</p></div></div>}
        <footer style={{ marginTop: 60, display: "flex", gap: 24, flexWrap: "wrap" }}><button style={action} type="button" onClick={() => MenuFooter_cerrarSesion("/login")}>Cerrar sesión</button><a href={appConfig.panel.soporteUrl} style={action} target="_blank" rel="noopener noreferrer">Contactar a soporte ↗</a></footer>
        {createPortal(<AnimatePresence>{deleting && <MenuCuentaEliminarModal api={appConfig.apiUrl} email={identity.email || ""} plan={identity.plan || ""} logoutUrl="/login" onClose={closeDelete} session={session} />}</AnimatePresence>, document.body)}
      </div>}
    </div>
  </main>
}
