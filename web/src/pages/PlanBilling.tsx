import { useEffect, useState } from "react"
import { Link, Navigate } from "react-router"
import { appConfig } from "../config"
import { InlineLoading } from "../components/LoadingRunner"
import { isBusinessSession, storedSessionToken } from "../shared/consultation-session.js"

type Account = {
  plan: "gratis" | "basico" | "premium"
  estado: string
  fecha_vencimiento: string | null
}

const planNames = { gratis: "Gratis", basico: "Básico", premium: "Premium" }
const loginUrl = "/login?tipo=negocio&volver=%2Frenovar"
const dateFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" })

function readBusinessSlug() {
  try { return localStorage.getItem("user_slug") || "" } catch { return "" }
}

export default function PlanBilling() {
  const token = storedSessionToken()
  const slug = isBusinessSession() ? readBusinessSlug() : ""
  const panel = `/panel/${encodeURIComponent(slug)}`
  const [account, setAccount] = useState<Account | null>(null)
  const [failure, setFailure] = useState<"auth" | "forbidden" | "load" | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!slug || !token) return
    const controller = new AbortController()
    setAccount(null)
    setFailure(null)
    async function load() {
      try {
        const response = await fetch(`${appConfig.apiUrl}/suscripcion/${encodeURIComponent(slug)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        if (response.status === 401) return setFailure("auth")
        if (response.status === 403) return setFailure("forbidden")
        const data = await response.json()
        if (!response.ok || !data.success || !Object.hasOwn(planNames, data.plan)) throw new Error()
        if (!controller.signal.aborted) setAccount(data)
      } catch {
        if (!controller.signal.aborted) setFailure("load")
      }
    }
    void load()
    return () => controller.abort()
  }, [slug, token, attempt])

  if (!slug || !token || failure === "auth") return <Navigate to={loginUrl} replace />

  const expirationDate = account?.fecha_vencimiento || ""
  const expiration = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(expirationDate)
    ? `${expirationDate}T23:59:59.999-03:00` : expirationDate)
  const hasExpiration = Number.isFinite(expiration)
  const expired = hasExpiration && expiration <= Date.now()
  const paid = account && account.plan !== "gratis"
  const status = expired ? "Vencido" : account?.estado === "trial" ? "En prueba" : account?.estado === "activo" ? "Activo" : "Inactivo"
  const actions: React.CSSProperties = { display: "flex", alignItems: "center", gap: "12px 18px", flexWrap: "wrap", marginTop: 24 }

  return <main className="app-page">
    <section className="app-card" aria-labelledby="plan-billing-title">
      <img className="app-brand" src={appConfig.logoUrl} alt="Turnits" />
      <h1 id="plan-billing-title">Mi plan</h1>
      {failure === "forbidden" ? <p role="alert">La gestión del plan está disponible para el titular del negocio.</p>
        : failure === "load" ? <><p role="alert">No pudimos cargar tu plan.</p><button type="button" className="app-button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></>
          : !account ? <InlineLoading label="Cargando tu plan…" />
            : <>
                <dl style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "12px 16px", margin: "20px 0" }}>
                  <dt>Plan actual</dt><dd style={{ margin: 0, fontWeight: 650 }}>{planNames[account.plan]}</dd>
                  <dt>Estado</dt><dd style={{ margin: 0 }}>{status}</dd>
                  {paid && <><dt>Vencimiento</dt><dd style={{ margin: 0, textAlign: "right" }}>{hasExpiration ? dateFormat.format(expiration) : "Sin fecha programada"}</dd></>}
                </dl>
                {paid && <p>Renovación manual con Mercado Pago.</p>}
                <div style={actions}>
                  {paid
                    ? <Link className="app-button" to={`${panel}?planes=actual`}>Renovar plan</Link>
                    : <Link className="app-button" to={`${panel}?planes=opciones`}>Ver planes</Link>}
                  <Link to={panel}>Ir al panel</Link>
                </div>
              </>}
      {failure && <div style={actions}><Link to={panel}>Ir al panel</Link></div>}
    </section>
  </main>
}
