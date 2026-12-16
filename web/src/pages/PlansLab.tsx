import { useEffect, useState } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import { selectStoredSession } from "../shared/session-startup"
import "./turnits-marketing.css"
import "./PlansLab.css"

type PlanId = "gratis" | "basico" | "premium"

type Plan = {
  id: PlanId
  nombre: string
  precio_mensual: number
  precio_anual?: number
  descuento_anual?: number
  dias_anual?: number
  miembros_adicionales: number | null
  clientes_visibles: number | null
  comision_minima: number
  comision_tasa: number
  pagos_directos: boolean
  sin_cobro: boolean
  temas: boolean
  promociones: boolean
  finanzas: boolean
  sucursales: boolean
  soporte: string
}

type Catalog = {
  success: boolean
  planes: Plan[]
  dias_prueba_basico: number
  dias_prueba_premium: number
  comision_trial: { minima: number; tasa: number }
}

const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })
const percent = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 2 })
const planOrder: PlanId[] = ["gratis", "basico", "premium"]
const descriptions = {
  gratis: "Para atender por tu cuenta.",
  basico: "Para organizar un equipo chico.",
  premium: "Para más profesionales y más formas de cobrar.",
}

function team(plan: Plan) {
  if (plan.miembros_adicionales === null) return "Profesionales sin límite"
  if (plan.miembros_adicionales === 0) return "Solo titular"
  return `Titular + ${plan.miembros_adicionales} miembros`
}

function commission(minimum: number, rate: number) {
  if (minimum === 0 && rate === 0) return "Sin comisión Turnits"
  return `${currency.format(minimum)} o ${percent.format(rate)}, lo que sea mayor`
}

function trial(plan: Plan, catalog: Catalog) {
  if (plan.id === "basico") return catalog.dias_prueba_basico
  if (plan.id === "premium") return catalog.dias_prueba_premium
  return 0
}

type ComparisonRow = [string, (plan: Plan) => string | boolean]

function comparisonGroups(catalog: Catalog): { title: string; rows: ComparisonRow[] }[] {
  return [
    {
      title: "Precio y cobros",
      rows: [
        ["Precio mensual", plan => currency.format(plan.precio_mensual)],
        ["Precio anual", plan => plan.precio_anual == null ? "—" : currency.format(plan.precio_anual)],
        ["Prueba gratis", plan => trial(plan, catalog) ? `${trial(plan, catalog)} días` : "—"],
        ["Mercado Pago: tarjetas aceptadas y saldo", () => true],
        ["Transferencia y efectivo", plan => plan.pagos_directos],
        ["Cobro por reserva", plan => plan.sin_cobro ? "Total, seña y sin cobro" : "Total y seña"],
        ["Comisión Turnits por cobro online", plan => commission(plan.comision_minima, plan.comision_tasa)],
      ],
    },
    {
      title: "Agenda, clientes y equipo",
      rows: [
        ["Profesionales", team],
        ["Agenda y recordatorios", () => true],
        ["Servicios y productos", () => "Ilimitados"],
        ["Clientes visibles en el listado", plan => plan.clientes_visibles === null ? "Ilimitados" : `Hasta ${plan.clientes_visibles}`],
        ["Acceso individual del equipo", plan => plan.id !== "gratis"],
        ["Rendimiento por integrante", plan => plan.id !== "gratis"],
        ["Sucursales", plan => plan.sucursales ? "Próximamente" : false],
      ],
    },
    {
      title: "Gestión y personalización",
      rows: [
        ["Estadísticas", plan => plan.id === "gratis" ? "Resumen básico" : "Completas"],
        ["Logo del negocio", () => true],
        ["Personalización de temas", plan => plan.temas],
        ["Finanzas y gastos", plan => plan.finanzas],
        ["Combos y promociones", plan => plan.promociones],
        ["Soporte", plan => plan.soporte === "prioritario" ? "Prioritario" : "Lista de espera"],
      ],
    },
  ]
}


export default function PlansLab() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [annual, setAnnual] = useState(false)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const previousTitle = document.title
    document.title = "Turnits | Planes y precios"
    return () => { document.title = previousTitle }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(`${appConfig.apiUrl}/planes`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        })
        if (!response.ok) throw new Error("Catálogo no disponible")
        const data: Catalog = await response.json()
        const plans = planOrder.map(id => data.planes.find(plan => plan.id === id))
        if (!data.success || !plans.every(plan => plan && Number.isFinite(plan.precio_mensual))) {
          throw new Error("Catálogo incompleto")
        }
        if (!controller.signal.aborted) setCatalog({ ...data, planes: plans as Plan[] })
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt])

  const session = selectStoredSession()
  const billingPeriod = annual ? "anual" : "mensual"
  const panelLink = session?.slug ? `/panel/${encodeURIComponent(session.slug)}?planes=comparar&periodo=${billingPeriod}` : `/login?volver=planes&periodo=${billingPeriod}`
  const plans = catalog?.planes ?? []
  const paidPlans = plans.filter(plan => plan.id !== "gratis")
  const hasAnnual = paidPlans.length > 0 && paidPlans.every(plan => Number.isFinite(plan.precio_anual))
  const annualDiscount = paidPlans[0]?.descuento_anual
  const commonDiscount = paidPlans.every(plan => plan.descuento_anual === annualDiscount) ? annualDiscount : undefined

  return <div className="pl turnits-marketing">
    <header className="pl-header pl-wrap">
      <Link className="pl-brand" to="/landing-lab"><img src={appConfig.logoUrl} alt="Turnits" /></Link>
      <Link to="/login">Iniciar sesión <span aria-hidden="true">↗</span></Link>
    </header>
    <main className="pl-wrap">
      <section className="pl-intro" aria-labelledby="plans-title">
        <h1 id="plans-title">Planes y <span className="brand-accent">precios.</span></h1>
        <p>Compará cuánto cuesta, cuántas personas pueden atender y cómo podés cobrar en cada plan.</p>
      </section>
      {error && <div className="pl-state" role="alert">
        <p>No pudimos cargar los planes.</p>
        <button type="button" onClick={() => { setError(false); setAttempt(value => value + 1) }}>Reintentar</button>
      </div>}
      {!catalog && !error && <p className="pl-state" role="status">Cargando planes…</p>}
      {catalog && <>
        {hasAnnual && <div className="pl-period" role="group" aria-label="Período del plan">
          <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>Mensual</button>
          <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>
            Anual {commonDiscount ? <span>−{commonDiscount}%</span> : null}
          </button>
        </div>}
        <div className="pl-cards">
          {plans.map(plan => {
            const amount = annual && plan.precio_anual != null ? plan.precio_anual : plan.precio_mensual
            const free = plan.id === "gratis"
            const trialDays = trial(plan, catalog)
            return <article className="pl-card" key={plan.id} data-plan={plan.id} aria-labelledby={`plan-${plan.id}`}>
              <h2 id={`plan-${plan.id}`}>{plan.nombre}</h2>
              <p className="pl-description">{descriptions[plan.id]}</p>
              <div className="pl-price" aria-live="polite">
                <strong>{currency.format(amount)}</strong>
                <span>{free ? "ARS" : annual ? "ARS / año" : "ARS / mes"}</span>
              </div>
              <p className="pl-billing">{free ? "Sin suscripción" : annual ? `Un pago por ${plan.dias_anual ?? 365} días` : "Por período de 30 días"}</p>
              <ul>
                <li>{team(plan)}</li>
                <li>{plan.pagos_directos ? "Mercado Pago, transferencia y efectivo" : "Cobros online con Mercado Pago"}</li>
                <li>{commission(plan.comision_minima, plan.comision_tasa)}</li>
                <li>{trialDays ? `Prueba de ${trialDays} días según elegibilidad` : "Agenda, recordatorios y catálogo"}</li>
              </ul>
              <Link className="pl-action" to={free ? "/registro" : panelLink}>
                {free ? "Crear cuenta" : "Gestionar en el panel"} <span aria-hidden="true">↗</span>
              </Link>
            </article>
          })}
        </div>
        <p className="pl-note">Mercado Pago cobra sus costos de procesamiento por separado. Durante la prueba, la comisión Turnits es de {commission(catalog.comision_trial.minima, catalog.comision_trial.tasa)}.</p>
        <section className="pl-compare" aria-labelledby="compare-title">
          <h2 id="compare-title">Qué incluye <span className="brand-accent">cada plan.</span></h2>
          <div className="pl-table-frame">
            <table aria-labelledby="compare-title" role="table">
              <thead role="rowgroup">
                <tr role="row"><th scope="col" role="columnheader">Características</th>{plans.map(plan => <th key={plan.id} scope="col" role="columnheader">{plan.nombre}</th>)}</tr>
              </thead>
              {comparisonGroups(catalog).map(group => <tbody key={group.title} role="rowgroup">
                <tr className="pl-group" role="row"><th colSpan={4} scope="rowgroup" role="rowheader">{group.title}</th></tr>
                {group.rows.map(([label, value]) => <tr key={label} role="row">
                  <th scope="row" role="rowheader">{label}</th>
                  {plans.map(plan => {
                    const cell = value(plan)
                    return <td key={plan.id} role="cell" data-plan={plan.id}>
                      <span className="pl-cell-plan" aria-hidden="true">{plan.nombre}</span>
                      {typeof cell === "boolean" ? <span className="pl-cell-status" data-included={cell}>{cell ? "Incluido" : "No incluido"}</span> : cell}
                    </td>
                  })}
                </tr>)}
              </tbody>)}
            </table>
          </div>
        </section>
      </>}
    </main>
    <footer className="pl-footer pl-wrap">
      <Link className="pl-brand" to="/landing-lab"><img src={appConfig.logoUrl} alt="Turnits" /></Link>
      <Link to="/terminos-y-condiciones">Términos</Link>
      <Link to="/politica-de-privacidad">Privacidad</Link>
      <a href="https://api.whatsapp.com/send/?phone=5493512112007">Soporte</a>
      <a href="https://www.instagram.com/fedenmartinez/?hl=en">Instagram</a>
      <a href="https://www.tiktok.com/@fedemartiinezzz">TikTok</a>
    </footer>
  </div>
}
