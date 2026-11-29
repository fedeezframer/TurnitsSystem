import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence } from "framer-motion"
import { Link, Navigate, useNavigate } from "react-router"
import { BackButton } from "../components/BackButton"
import { PaymentSpinner } from "../components/PaymentSpinner"
import { appConfig } from "../config"
import { MenuCuentaEliminarModal } from "../migrated/panel/cuenta"
import { MenuFooter_cerrarSesion } from "../migrated/panel/common"
import { selectStoredSession, verifyStoredSession, type SessionVerification, type StoredSession } from "../shared/session-startup"

type Identity = NonNullable<SessionVerification["data"]>
type Contact = { nombre_persona: string; apellido: string; telefono: string }
type Feedback = { message: string; error?: boolean } | null

const login = "/login?tipo=negocio&volver=%2Fapp%2Fcuenta"
const planNames: Record<string, string> = { gratis: "Gratis", basico: "Básico", premium: "Premium" }
const expirationFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" })
const fields = [
  { key: "nombre_persona", label: "Nombre", autoComplete: "given-name", type: "text" },
  { key: "apellido", label: "Apellido", autoComplete: "family-name", type: "text" },
  { key: "telefono", label: "Teléfono", autoComplete: "tel", type: "tel" },
] as const

const layout: CSSProperties = { minHeight: "100dvh", padding: "clamp(16px, 4vw, 48px)", background: "#f7faf6", color: "#17241a" }
const shell: CSSProperties = { maxWidth: 960, margin: "0 auto" }
const row: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }
const actions: CSSProperties = { display: "flex", alignItems: "center", gap: "10px 16px", flexWrap: "wrap" }
const grid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 16, alignItems: "start" }
const card: CSSProperties = { padding: "clamp(18px, 3vw, 26px)", background: "#fff", border: "1px solid #dfe9dd", borderRadius: 18, minWidth: 0 }
const heading: CSSProperties = { fontSize: 20, margin: 0, lineHeight: 1.25 }
const muted: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.5, color: "#506154", overflowWrap: "anywhere" }
const fieldGrid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 155px), 1fr))", gap: 14 }
const input: CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box", padding: "10px 12px", minHeight: 42, font: "inherit", fontSize: 16, borderRadius: 10, background: "#fff", color: "inherit", border: "1px solid #cbd9cb" }
const secondary: CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, padding: "8px 14px",
  boxSizing: "border-box", border: 0, borderRadius: 10, background: "#eff5ed", color: "#24592e",
  font: "inherit", fontWeight: 600, fontSize: 14, textDecoration: "none", cursor: "pointer",
}
const danger: CSSProperties = { ...secondary, background: "#fff1f1", color: "#9a2424" }

function FeedbackMessage({ feedback }: { feedback: Feedback }) {
  return feedback && <p role={feedback.error ? "alert" : "status"} style={{ ...muted, marginTop: 12, color: feedback.error ? "#9a2424" : "#24592e" }}>{feedback.message}</p>
}

function ContactDetails({ session, identity, editable }: { session: StoredSession; identity: Identity; editable: boolean }) {
  const [data, setData] = useState<Contact | null>(null)
  const [draft, setDraft] = useState<Contact | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const url = `${appConfig.apiUrl}/settings/${encodeURIComponent(session.slug)}`
  const token = session.token

  useEffect(() => {
    if (!editable) return
    const controller = new AbortController()
    setFailed(false)
    fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json()
        if (!response.ok || !body.success || !body.settings) throw new Error()
        if (controller.signal.aborted) return
        const { nombre_persona, apellido, telefono } = body.settings
        setData({ nombre_persona: nombre_persona || "", apellido: apellido || "", telefono: telefono || "" })
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [editable, url, token, attempt])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!data || !draft || saving) return
    const changes: Partial<Contact> = {}
    for (const { key } of fields) {
      if (draft[key].trim() !== data[key].trim()) changes[key] = draft[key].trim()
    }
    if (!Object.keys(changes).length) {
      setDraft(null)
      return
    }
    setSaving(true)
    setFeedback(null)
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(changes),
        signal: AbortSignal.timeout(10000),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || !body.success) throw new Error(body.error || "No pudimos guardar tus datos.")
      setData({ ...data, ...changes })
      setDraft(null)
      setFeedback({ message: "Tus datos se guardaron." })
    } catch (error) {
      setFeedback({ message: error instanceof Error && error.name === "Error" ? error.message : "No pudimos guardar tus datos. Volvé a intentar.", error: true })
    } finally {
      setSaving(false)
    }
  }

  return <section style={card} aria-labelledby="account-contact">
    <div style={row}>
      <h2 id="account-contact" style={heading}>Datos del titular</h2>
      {data && !draft && <button type="button" style={secondary} onClick={() => { setFeedback(null); setDraft(data) }}>Editar datos</button>}
    </div>
    <p style={{ ...muted, margin: "12px 0" }}>Correo de acceso <strong style={{ display: "block", color: "#17241a" }}>{identity.email || "Sin correo"}</strong></p>
    {draft ? <form onSubmit={save}>
      <div style={fieldGrid}>
        {fields.map(({ key, label, autoComplete, type }) => <label key={key} style={{ ...muted, display: "grid", gap: 5 }}>
          {label}
          <input style={input} value={draft[key]} type={type} autoComplete={autoComplete} maxLength={key === "telefono" ? 24 : 80}
            required={key === "nombre_persona"} minLength={key === "nombre_persona" ? 2 : undefined} disabled={saving}
            onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
        </label>)}
      </div>
      <div style={{ ...actions, marginTop: 14 }}>
        <button type="submit" className="app-button" disabled={saving}>{saving ? <PaymentSpinner label="Guardando datos…" size={18} /> : "Guardar cambios"}</button>
        <button type="button" style={secondary} disabled={saving} onClick={() => { setDraft(null); setFeedback(null) }}>Cancelar</button>
      </div>
    </form> : data ? <dl style={{ ...fieldGrid, margin: 0 }}>
      {fields.map(({ key, label }) => <div key={key}>
        <dt style={muted}>{label}</dt>
        <dd style={{ margin: "2px 0 0", overflowWrap: "anywhere" }}>{data[key] || "Sin completar"}</dd>
      </div>)}
    </dl> : identity.nombre_persona && <p style={muted}>Nombre <strong style={{ display: "block", color: "#17241a" }}>{identity.nombre_persona}</strong></p>}
    {editable && !data && (failed
      ? <div style={{ marginTop: 12 }}><FeedbackMessage feedback={{ message: "No pudimos cargar los datos de contacto.", error: true }} /><button type="button" style={{ ...secondary, marginTop: 8 }} onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div>
      : <PaymentSpinner label="Cargando datos de contacto…" size={18} />)}
    <FeedbackMessage feedback={feedback} />
  </section>
}

function AccountSecurity({ email }: { email?: string }) {
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)

  async function sendReset() {
    if (!email || sending) return
    setSending(true)
    setFeedback(null)
    try {
      const response = await fetch(`${appConfig.apiUrl}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, tipo_cuenta: "negocio" }),
        signal: AbortSignal.timeout(10000),
      })
      const body = await response.json()
      if (!response.ok || !body.success) throw new Error()
      setFeedback({ message: "Revisá tu correo para cambiar la contraseña." })
    } catch {
      setFeedback({ message: "No pudimos solicitar el enlace. Volvé a intentar.", error: true })
    } finally {
      setSending(false)
    }
  }

  return <section style={card} aria-labelledby="account-security">
    <h2 id="account-security" style={heading}>Seguridad</h2>
    <p style={{ ...muted, margin: "8px 0 14px" }}>Solicitá un enlace por correo para cambiar tu contraseña.</p>
    <button type="button" style={secondary} onClick={sendReset} disabled={!email || sending || Boolean(feedback && !feedback.error)}>
      {sending ? <PaymentSpinner label="Solicitando enlace…" size={18} /> : "Enviar enlace"}
    </button>
    <FeedbackMessage feedback={feedback} />
  </section>
}

export default function BusinessAccount() {
  const [session] = useState(selectStoredSession)
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [failure, setFailure] = useState<"auth" | "load" | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const closeDelete = useCallback(() => setDeleting(false), [])
  const navigate = useNavigate()
  const owner = Boolean(session?.slug && (!session.role || session.role === "owner"))

  useEffect(() => {
    if (!owner || !session) return
    let active = true
    setFailure(null)
    verifyStoredSession(appConfig.apiUrl, session.token).then(result => {
      if (!active) return
      if (result.status === 401 || result.status === 403 || (result.ok && (!result.data?.active || result.data.slug !== session.slug || (result.data.rol && result.data.rol !== "owner")))) {
        setFailure("auth")
      } else if (result.ok && result.data) {
        setIdentity(result.data)
      } else {
        setFailure("load")
      }
    }).catch(() => { if (active) setFailure("load") })
    return () => { active = false }
  }, [owner, session, attempt])

  if (!session || failure === "auth") return <Navigate to={login} replace />
  if (!owner) return <Navigate to="/app" replace />

  const panel = `/panel/${encodeURIComponent(session.slug)}`
  const plan = identity?.plan
  const expired = identity?.suscripcion?.vencida === true
  const expiration = identity?.suscripcion?.vencimiento_en
  const ends = typeof expiration === "number" && Number.isFinite(expiration) ? expirationFormat.format(expiration - 1) : ""
  const status = identity?.suscripcion?.estado
  const planStatus = expired ? "Vencido" : status === "trial" ? "En prueba" : status === "suspendido" ? "Pausado" : plan ? "Activo" : ""

  return <main style={layout}>
    <div style={shell}>
      <header style={row}>
        <img src={appConfig.logoUrl} alt="Turnits" width={108} height={30} style={{ objectFit: "contain", objectPosition: "left" }} />
        {identity && !expired && <BackButton onClick={() => navigate(panel)} aria-label="Volver al panel" />}
      </header>
      <div style={{ margin: "24px 0 20px" }}>
        <h1 style={{ fontSize: "clamp(30px, 6vw, 40px)", margin: 0, letterSpacing: "-0.035em" }}>Mi cuenta</h1>
        {identity?.business_name && <p style={{ ...muted, marginTop: 6 }}>{identity.business_name}</p>}
      </div>
      {failure === "load" ? <section style={card}><FeedbackMessage feedback={{ message: "No pudimos cargar tu cuenta.", error: true }} /><button className="app-button" style={{ marginTop: 12 }} type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></section>
        : !identity ? <PaymentSpinner label="Cargando tu cuenta…" />
        : <>
          <section style={{ ...card, ...row, marginBottom: 16, background: expired ? "#fff9ed" : "#edf5e9" }} aria-labelledby="account-plan">
            <div>
              <p style={{ ...muted, marginBottom: 4 }}>Tu plan</p>
              <h2 id="account-plan" style={heading}>{plan && planNames[plan] ? `Plan ${planNames[plan]}` : "Plan de Turnits"}</h2>
              <p style={{ ...muted, marginTop: 6 }}>{[planStatus, ends && `${expired ? "Venció el" : "Vence el"} ${ends}`].filter(Boolean).join(" · ")}</p>
            </div>
            <Link to="/renovar" className="app-button">{expired ? "Renovar o pasar a Gratis" : "Gestionar mi plan"}</Link>
          </section>
          <div style={grid}>
            <ContactDetails session={session} identity={identity} editable={!expired} />
            <AccountSecurity email={identity.email} />
            {!expired && <section style={card} aria-labelledby="account-business">
              <h2 id="account-business" style={heading}>Mi negocio</h2>
              <div style={{ ...actions, marginTop: 14 }}>
                <Link style={secondary} to={`${panel}?seccion=perfil&vista=negocio`}>Perfil del negocio</Link>
                <Link style={secondary} to={`${panel}?seccion=pagos&vista=metodos`}>Medios de cobro</Link>
              </div>
            </section>}
            <section style={card} aria-labelledby="account-help">
              <h2 id="account-help" style={heading}>Ayuda y privacidad</h2>
              <div style={{ ...actions, marginTop: 14 }}>
                <a style={secondary} href={appConfig.panel.soporteUrl} target="_blank" rel="noopener noreferrer">Contactar a soporte</a>
                <Link to="/terminos">Términos</Link>
                <Link to="/privacidad">Privacidad</Link>
              </div>
            </section>
          </div>
          <footer style={{ ...row, marginTop: 24, paddingTop: 16, borderTop: "1px solid #dfe9dd" }}>
            <button type="button" style={secondary} onClick={() => MenuFooter_cerrarSesion("/login")}>Cerrar sesión</button>
            {!expired && <button type="button" style={danger} onClick={() => setDeleting(true)}>Eliminar cuenta</button>}
          </footer>
          {createPortal(<AnimatePresence>{deleting && <MenuCuentaEliminarModal api={appConfig.apiUrl} email={identity.email || ""} plan={plan || ""} logoutUrl="/login" onClose={closeDelete} session={session} />}</AnimatePresence>, document.body)}
        </>}
    </div>
  </main>
}
