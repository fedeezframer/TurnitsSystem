import { useEffect, useState } from "react"
import { Link, Navigate } from "react-router"
import { appConfig } from "../config"
import { PaymentSpinner } from "../components/PaymentSpinner"
import { MenuCuentaPlanesModal } from "../migrated/panel/cuenta"
import "./PlanBilling.css"
import { isBusinessSession, storedSessionToken } from "../shared/consultation-session.js"

type Account = {
  plan: "gratis" | "basico" | "premium"
  estado: string
  fecha_vencimiento: string | null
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
        const returned = new URLSearchParams(window.location.search).get("status")?.startsWith("renovacion_")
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
  }, [slug, token, attempt])

  if (!slug || !token || failure === "auth") return <Navigate to={loginUrl} replace />

  return <main className="turnits-billing-page">
    <section className="turnits-billing-shell" aria-labelledby="plan-billing-title">
      <header className="turnits-billing-header">
        <img src={appConfig.logoUrl} alt="Turnits" />
        <Link className="turnits-billing-secondary" to={panel}>Volver al panel</Link>
      </header>
      <h1 id="plan-billing-title">Mi plan</h1>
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
