import { useEffect, useState } from "react"
import { Link, Navigate, useLocation } from "react-router"
import { appConfig } from "../config"
import { PaymentSpinner } from "../components/PaymentSpinner"
import { MenuCuentaPlanesModal } from "../migrated/panel/cuenta"
import "./PlanBilling.css"
import { isBusinessSession, storedSessionToken } from "../shared/consultation-session.js"
import { verifyStoredSession } from "../shared/session-startup"

type Account = {
  plan: "gratis" | "basico" | "premium"
  estado: string
  fecha_vencimiento: string | null
  vencida: boolean
  compra?: { id: string } | null
}
const loginUrl = "/login?tipo=negocio&volver=%2Frenovar"

function readBusinessSlug() {
  try { return localStorage.getItem("user_slug") || "" } catch { return "" }
}

export default function PlanBilling() {
  const token = storedSessionToken()
  const slug = isBusinessSession() ? readBusinessSlug() : ""
  const panel = `/panel/${encodeURIComponent(slug)}`
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  const forced = params.get("motivo") === "vencido"
  const status = params.get("status")
  const returned = status?.startsWith("renovacion_")
  const [account, setAccount] = useState<Account | null>(null)
  const [failure, setFailure] = useState<"auth" | "forbidden" | "load" | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [recovered, setRecovered] = useState(false)
  useEffect(() => {
    if (!slug || !token) return
    const controller = new AbortController()
    setAccount(null)
    setFailure(null)
    async function load() {
      try {
        const response = await fetch(`${appConfig.apiUrl}/suscripcion/${encodeURIComponent(slug)}${returned ? "?retorno=1" : ""}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        if (response.status === 401) return setFailure("auth")
        if (response.status === 403) return setFailure("forbidden")
        const data = await response.json()
        if (!response.ok || !data.success || !["gratis", "basico", "premium"].includes(data.plan)) throw new Error()
        if (!controller.signal.aborted) setAccount(data)
      } catch {
        if (!controller.signal.aborted) setFailure("load")
      }
    }
    void load()
    return () => controller.abort()
  }, [slug, token, attempt, returned])

  useEffect(() => {
    if (!account?.vencida) return
    let active = true
    let checking = false
    const check = async () => {
      if (!active || checking || document.hidden) return
      checking = true
      try {
        const response = await verifyStoredSession(appConfig.apiUrl, token)
        if (active && response.ok && response.data?.active && response.data.suscripcion?.vencida === false) setRecovered(true)
      } catch {
        // Leave the recovery page available if verification is temporarily down.
      } finally { checking = false }
    }
    const timer = window.setInterval(check, 8000)
    window.addEventListener("focus", check)
    document.addEventListener("visibilitychange", check)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener("focus", check)
      document.removeEventListener("visibilitychange", check)
    }
  }, [account?.vencida, token])

  if (!slug || !token || failure === "auth") return <Navigate to={loginUrl} replace />
  if (recovered || (forced && account?.vencida === false)) {
    const paymentReturn = status === "renovacion_ok" ? "?status=renovacion_ok" : ""
    return <Navigate to={panel + paymentReturn} replace />
  }

  return <main className="turnits-billing-page">
    <section className="turnits-billing-shell" aria-labelledby="plan-billing-title">
      <header className="turnits-billing-header">
        <img src={appConfig.logoUrl} alt="Turnits" />
        {account && <nav aria-label="Cuenta" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Link className="turnits-billing-secondary" to="/app/cuenta">Mi cuenta</Link>
          {!account.vencida && <Link className="turnits-billing-secondary" to={panel}>Volver al panel</Link>}
        </nav>}
      </header>
      <h1 id="plan-billing-title">{account?.vencida ? "Tu plan venció" : "Mi plan"}</h1>
      {account?.vencida && <p>Renová o pasá a Gratis para volver a usar el panel y habilitar tu agenda.</p>}
      {failure === "forbidden" ? <p role="alert">La gestión del plan está disponible para el titular del negocio.</p>
        : failure === "load" ? <><p role="alert">No pudimos cargar tu plan.</p><button type="button" className="app-button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></>
          : !account ? <div className="turnits-billing-loading"><PaymentSpinner label="Cargando tu plan…" /></div>
            : <MenuCuentaPlanesModal
                api={appConfig.apiUrl}
                checkoutLogo={appConfig.logoUrl}
                inlineCatalog={{ slug, token, account }}
              />}
    </section>
  </main>
}
