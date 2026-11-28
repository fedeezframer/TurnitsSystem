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
  precios?: { basico: number; premium: number }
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
  const [chosenPlan, setChosenPlan] = useState<"basico" | "premium">("basico")
  const [accepted, setAccepted] = useState(false)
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
        if (response.status === 404) return
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted && data.success) setAutomatic(data)
      } catch {
        if (!controller.signal.aborted) setAutomaticError("No pudimos consultar la renovación automática. Volvé a intentar.")
      }
    }
    void refresh()
    window.addEventListener("focus", refresh)
    return () => { controller.abort(); window.removeEventListener("focus", refresh) }
  }, [account, automaticUrl, token, busy])

  async function changeRenewal(cancel: boolean, plan: "basico" | "premium") {
    if (busy) return
    setBusy(true)
    setAutomaticError("")
    try {
      const response = await fetch(automaticUrl + (cancel ? "/cancelar" : ""), {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(cancel ? {} : { plan, autorizacion: accepted }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.error || "No se pudo actualizar la renovación automática.")
      setAutomatic(current => current && ({ ...current, suscripcion: data.suscripcion }))
      setAccepted(false)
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
  const selectedPlan = account?.plan === "premium" ? "premium" : account?.plan === "basico" ? "basico" : chosenPlan
  const nextCharge = Date.parse(renewal?.siguiente_cobro || "")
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
                {(automatic?.disponible || renewal) && <section aria-labelledby="automatic-renewal-title" style={{ margin: "24px 0", paddingTop: 20, borderTop: "1px solid #e5eaf0" }}>
                  <h2 id="automatic-renewal-title" style={{ fontSize: 19, margin: "0 0 12px" }}>Renovación automática</h2>
                  {renewal ? <>
                    <p><strong>{automaticStatuses[renewal.estado]}</strong> · Plan {planNames[renewal.plan]} · {money.format(renewal.importe)} por mes</p>
                    {Number.isFinite(nextCharge) && renewal.estado !== "paused" && <p>Próximo cobro: {dateFormat.format(nextCharge)}.</p>}
                    {renewal.ultimo_estado_pago === "rejected" && <p role="alert">El último cobro no se aprobó. Revisá el medio de pago asociado en Mercado Pago.</p>}
                    {renewal.enlace && <a className="app-button" href={renewal.enlace}>Continuar en Mercado Pago</a>}
                    {renewal.estado === "creating"
                      ? <p>Estamos esperando la confirmación de Mercado Pago. Volvé a consultar en unos minutos.</p>
                      : <div style={{ marginTop: 12 }}><button type="button" disabled={busy} onClick={() => void changeRenewal(true, renewal.plan)}>Cancelar renovación automática</button></div>}
                  </> : automatic?.precios && <>
                    {!paid && <label style={{ display: "grid", gap: 8, marginBottom: 12 }}>Plan
                      <select value={chosenPlan} onChange={event => { setChosenPlan(event.target.value === "premium" ? "premium" : "basico"); setAccepted(false) }}>
                        <option value="basico">Básico</option><option value="premium">Premium</option>
                      </select>
                    </label>}
                    <p><strong>{money.format(automatic.precios[selectedPlan])} por mes</strong> con Mercado Pago.</p>
                    <p>{hasExpiration && !expired ? `El primer cobro se programa después del vencimiento del ${dateFormat.format(expiration)}.` : "El primer cobro se inicia al autorizar la suscripción."} Podés cancelar la renovación desde acá.</p>
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 14 }}>
                      <input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} />
                      Quiero autorizar el cobro mensual del plan {planNames[selectedPlan]}.
                    </label>
                    <button type="button" className="app-button" disabled={!accepted || busy} onClick={() => void changeRenewal(false, selectedPlan)}>Activar renovación automática</button>
                  </>}
                </section>}
                {automaticError && <p role="alert">{automaticError}</p>}
                {paid && !renewal && !automatic?.disponible && <p>Renovación manual con Mercado Pago.</p>}
                <div style={actions}>
                  {!renewal && (paid
                    ? <Link className="app-button" to={`${panel}?planes=actual`}>Renovar plan</Link>
                    : <Link className="app-button" to={`${panel}?planes=opciones`}>Ver planes</Link>)}
                  <Link to={panel}>Ir al panel</Link>
                </div>
              </>}
      {failure && <div style={actions}><Link to={panel}>Ir al panel</Link></div>}
    </section>
  </main>
}
