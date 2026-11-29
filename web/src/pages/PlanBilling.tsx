import { useEffect, useState } from "react"
import { Link, Navigate } from "react-router"
import { appConfig } from "../config"
import { PaymentSpinner } from "../components/PaymentSpinner"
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
  precios?: Record<AutomaticRenewal["plan"], number>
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
  const automaticUrl = `${appConfig.apiUrl}/suscripcion/${encodeURIComponent(slug)}/automatica`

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

  useEffect(() => {
    if (!account || !token || busy) return
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch(automaticUrl, {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal,
        })
        if (response.status === 404) {
          if (!controller.signal.aborted) setAutomatic({ disponible: false, suscripcion: null })
          return
        }
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!data.success) throw new Error()
        if (!controller.signal.aborted) setAutomatic(data)
      } catch {
        if (!controller.signal.aborted) setAutomaticError("No pudimos consultar la renovación automática. Volvé a intentar.")
      }
    }
    void refresh()
    window.addEventListener("focus", refresh)
    return () => { controller.abort(); window.removeEventListener("focus", refresh) }
  }, [account, automaticUrl, token, busy])

  async function changeRenewal(action: "authorize" | "cancel") {
    if (busy) return
    const cancel = action === "cancel"
    if (!cancel && !directRenewal) return
    setBusy(true)
    setAutomaticError("")
    try {
      const response = await fetch(automaticUrl + (cancel ? "/cancelar" : ""), {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(cancel ? {} : { plan: account?.plan, autorizacion: true }),
      })
      const data = await response.json()
      if (response.status === 401) return setFailure("auth")
      if (!response.ok || !data.success) throw new Error(data.error || "No se pudo actualizar la renovación automática.")
      setAutomatic(current => current && ({ ...current, suscripcion: data.suscripcion }))
      if (!cancel && data.suscripcion?.enlace) window.location.assign(data.suscripcion.enlace)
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
  const monthlyPrice = account && account.plan !== "gratis" ? automatic?.precios?.[account.plan] : undefined
  const directRenewal = paid && automatic?.disponible && !renewal && !account.compra
    && typeof monthlyPrice === "number" && Number.isFinite(monthlyPrice) && monthlyPrice > 0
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
            : <div className="turnits-billing-grid">
                <section className="turnits-billing-card turnits-billing-current" aria-labelledby="billing-current">
                  <div className="turnits-billing-card-heading">
                    <h2 id="billing-current">Plan {planNames[account.plan]}</h2>
                    <span className="turnits-billing-status" data-status={status}>{status}</span>
                  </div>
                  {paid && <dl>
                    <dt>Vencimiento</dt><dd>{hasExpiration ? dateFormat.format(expiration) : "Sin fecha programada"}</dd>
                  </dl>}
                  {account.compra && <Link className="turnits-billing-secondary" to={`${panel}?planes=opciones`}>Ver pago en curso</Link>}
                </section>
                <section className="turnits-billing-card" aria-labelledby="automatic-renewal-title">
                  <h2 id="automatic-renewal-title">Renovación</h2>
                  {renewal ? <>
                    <p><strong>{automaticStatuses[renewal.estado]}</strong> · Plan {planNames[renewal.plan]}</p>
                    <dl>
                      <dt>Importe mensual</dt><dd>{money.format(renewal.importe)}</dd>
                      {Number.isFinite(nextCharge) && renewal.estado !== "paused" && <><dt>Próximo cobro</dt><dd>{dateFormat.format(nextCharge)}</dd></>}
                    </dl>
                    {renewal.ultimo_estado_pago === "rejected" && <p role="alert">El último cobro no se aprobó. Revisá el medio de pago asociado en Mercado Pago.</p>}
                    {renewal.estado === "creating"
                      ? <p>Estamos esperando la confirmación de Mercado Pago. Volvé a consultar en unos minutos.</p>
                      : <div className="turnits-billing-actions">
                          {renewal.enlace && <a className="app-button" href={renewal.enlace}>Continuar en Mercado Pago</a>}
                          <button type="button" className="turnits-billing-secondary" disabled={busy} onClick={() => void changeRenewal("cancel")}>
                            {busy ? <PaymentSpinner label="Cancelando renovación…" size={18} /> : "Cancelar renovación automática"}
                          </button>
                        </div>}
                  </> : directRenewal ? <>
                    <p><strong>{money.format(monthlyPrice)} por mes</strong></p>
                    <p>{hasExpiration && !expired ? "El primer débito se programa después de tu vencimiento." : "El cobro se inicia al autorizar la suscripción."}</p>
                    <div className="turnits-billing-actions">
                      <button type="button" className="app-button" disabled={busy} onClick={() => void changeRenewal("authorize")}>
                        {busy ? <PaymentSpinner label="Abriendo Mercado Pago…" size={18} /> : "Renovar automáticamente"}
                      </button>
                      <Link className="turnits-billing-secondary" to={`${panel}?planes=opciones`}>Ver planes</Link>
                    </div>
                  </> : account.compra ? <p>Retomá el pago pendiente antes de iniciar una renovación.</p>
                    : !paid || automatic || automaticError
                      ? <Link className="turnits-billing-secondary" to={`${panel}?planes=opciones`}>Ver planes</Link>
                      : <div className="turnits-billing-loading"><PaymentSpinner label="Cargando opciones de renovación…" size={18} /></div>}
                  {automaticError && <p role="alert">{automaticError}</p>}
                </section>
              </div>}
    </section>
  </main>
}
