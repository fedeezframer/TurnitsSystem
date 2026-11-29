import { useEffect, useRef, useState } from "react"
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
type AutomaticRenewal = {
  plan: "basico" | "premium"
  importe: number
  estado: "creating" | "pending" | "authorized" | "paused"
  siguiente_cobro: string | null
  ultimo_estado_pago: "approved" | "rejected" | null
  enlace: string | null
}
type AutomaticBilling = {
  disponible: boolean
  suscripcion: AutomaticRenewal | null
}

const planNames = { gratis: "Gratis", basico: "Básico", premium: "Premium" }
const loginUrl = "/login?tipo=negocio&volver=%2Frenovar"
const dateFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" })
const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })
const automaticStatuses = { creating: "Verificando creación", pending: "Esperando autorización", authorized: "Autorizada", paused: "Pausada" }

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
  const [automatic, setAutomatic] = useState<AutomaticBilling | null>(null)
  const [automaticError, setAutomaticError] = useState("")
  const [busy, setBusy] = useState(false)
  const [manageAttempt, setManageAttempt] = useState(0)
  const renewalTitle = useRef<HTMLHeadingElement>(null)
  const automaticUrl = `${appConfig.apiUrl}/suscripcion/${encodeURIComponent(slug)}/automatica`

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
        if (!response.ok || !data.success || !Object.hasOwn(planNames, data.plan)) throw new Error()
        if (!controller.signal.aborted) setAccount(data)
      } catch {
        if (!controller.signal.aborted) setFailure("load")
      }
    }
    void load()
    return () => controller.abort()
  }, [slug, token, attempt])

  useEffect(() => {
    if (!account || !token || busy) return
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch(automaticUrl, {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal,
        })
        if (response.status === 404) {
          if (!controller.signal.aborted) setAutomaticError("")
          if (!controller.signal.aborted) setAutomatic({ disponible: false, suscripcion: null })
          return
        }
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!data.success) throw new Error()
        if (!controller.signal.aborted) {
          setAutomaticError("")
          setAutomatic(data)
        }
      } catch {
        if (!controller.signal.aborted) setAutomaticError("No pudimos consultar la renovación automática. Volvé a intentar.")
      }
    }
    void refresh()
    window.addEventListener("focus", refresh)
    return () => { controller.abort(); window.removeEventListener("focus", refresh) }
  }, [account, automaticUrl, token, busy, manageAttempt])

  useEffect(() => {
    if (!manageAttempt) return
    renewalTitle.current?.focus({ preventScroll: true })
    renewalTitle.current?.scrollIntoView({ block: "center" })
  }, [manageAttempt])

  async function cancelRenewal() {
    if (busy) return
    setBusy(true)
    setAutomaticError("")
    try {
      const response = await fetch(automaticUrl + "/cancelar", {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: "{}",
      })
      const data = await response.json()
      if (response.status === 401) return setFailure("auth")
      if (!response.ok || !data.success) throw new Error(data.error || "No se pudo actualizar la renovación automática.")
      setAutomatic(current => current && ({ ...current, suscripcion: data.suscripcion }))
    } catch (error) {
      setAutomaticError(error instanceof Error ? error.message : "No se pudo actualizar la renovación automática.")
    } finally { setBusy(false) }
  }

  if (!slug || !token || failure === "auth") return <Navigate to={loginUrl} replace />

  const expirationDate = account?.fecha_vencimiento || ""
  const expiration = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(expirationDate)
    ? `${expirationDate}T23:59:59.999-03:00` : expirationDate)
  const hasExpiration = Number.isFinite(expiration)
  const expired = hasExpiration && expiration <= Date.now()
  const paid = account && account.plan !== "gratis"
  const status = expired ? "Vencido" : account?.estado === "trial" ? "En prueba" : account?.estado === "activo" ? "Activo" : "Inactivo"
  const renewal = automatic?.suscripcion
  const nextCharge = Date.parse(renewal?.siguiente_cobro || "")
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
            : <>
                <section className="turnits-billing-card turnits-billing-current" aria-labelledby="billing-current">
                  <div className="turnits-billing-card-heading">
                    <h2 id="billing-current">Plan {planNames[account.plan]}</h2>
                    <span className="turnits-billing-status" data-status={status}>{status}</span>
                  </div>
                  {paid && <dl>
                    <dt>Vencimiento</dt><dd>{hasExpiration ? dateFormat.format(expiration) : "Sin fecha programada"}</dd>
                  </dl>}
                </section>
                <MenuCuentaPlanesModal
                  api={appConfig.apiUrl}
                  checkoutLogo={appConfig.logoUrl}
                  inlineCatalog={{ slug, token, account, automatic, manageRenewal: () => setManageAttempt(value => value + 1) }}
                />
                {(renewal || automaticError || manageAttempt > 0) && <section className="turnits-billing-card turnits-billing-renewal" aria-labelledby="automatic-renewal-title">
                  <h2 id="automatic-renewal-title" ref={renewalTitle} tabIndex={-1}>Renovación automática</h2>
                  {renewal ? <>
                    <p><strong>{automaticStatuses[renewal.estado]}</strong> · Plan {planNames[renewal.plan]}</p>
                    <dl>
                      <dt>Importe mensual</dt><dd>{money.format(renewal.importe)}</dd>
                      {Number.isFinite(nextCharge) && renewal.estado !== "paused" && <><dt>Próximo cobro</dt><dd>{dateFormat.format(nextCharge)}</dd></>}
                    </dl>
                    {renewal.ultimo_estado_pago === "rejected" && <p role="alert">El último cobro no se aprobó. Revisá el medio de pago asociado en Mercado Pago.</p>}
                    {renewal.estado === "creating"
                      ? <p>Estamos esperando la confirmación de Mercado Pago. Volvé a consultar en unos minutos.</p>
                      : <>
                        <p>Si querés cambiar de plan o período, cancelá primero la renovación automática.</p>
                        <div className="turnits-billing-actions">
                          {renewal.estado === "pending" && renewal.enlace && <a className="app-button" href={renewal.enlace}>Continuar en Mercado Pago</a>}
                          <button type="button" className="turnits-billing-secondary" disabled={busy} onClick={() => void cancelRenewal()}>
                            {busy ? <PaymentSpinner label="Cancelando renovación…" size={18} /> : "Cancelar renovación automática"}
                          </button>
                        </div>
                      </>}
                  </> : automatic ? <p>Podés elegir un plan en las tarjetas de arriba.</p>
                    : !automaticError && <div className="turnits-billing-loading"><PaymentSpinner label="Consultando la renovación…" size={18} /></div>}
                  {automaticError && <p role="alert">{automaticError}</p>}
                </section>}
              </>}
    </section>
  </main>
}
