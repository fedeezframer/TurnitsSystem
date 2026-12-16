import { useState } from "react"
import "./business-review.css"

type Period = { desde: string; hasta: string; turnos: number; clientes_nuevos: number; ingresos: number }
type Comparison = { actual: Period; anterior: Period }
type Metrics = {
    comparativas?: { semana?: Comparison; mes?: Comparison }
    serviciosMasPedidos?: { nombre: string; cantidad: number; porcentaje: number }[]
}
type Topic = "turnos" | "clientes_nuevos" | "ingresos"
const labels: Record<Topic, string> = { turnos: "Turnos", clientes_nuevos: "Clientes nuevos", ingresos: "Cobros" }
const topics: Topic[] = ["turnos", "clientes_nuevos", "ingresos"]
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })
const number = new Intl.NumberFormat("es-AR")
const date = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" })

function periodLabel(period: Period) {
    return [period.desde, period.hasta].map(value => date.format(new Date(value + "T12:00:00Z"))).join(" – ")
}

export default function BusinessReview({ stats, onExit, onNavigate }: {
    stats: Metrics
    onExit: () => void
    onNavigate: (section: "agenda" | "clientes" | "finanzas") => void
}) {
    const [range, setRange] = useState<"semana" | "mes">("mes")
    const [topic, setTopic] = useState<Topic>("turnos")
    const comparison = stats.comparativas?.[range]
    const hasActivity = comparison && topics.some(key => comparison.actual[key] > 0 || comparison.anterior[key] > 0)
    const positive = hasActivity ? topics.filter(key => comparison.actual[key] > comparison.anterior[key]) : []
    const negative = hasActivity ? topics.filter(key => comparison.actual[key] < comparison.anterior[key]) : []
    const services = stats.serviciosMasPedidos ?? []
    const format = (value: number) => topic === "ingresos" ? currency.format(value) : number.format(value)
    const current = comparison?.actual[topic] ?? 0
    const previous = comparison?.anterior[topic] ?? 0
    const maximum = Math.max(current, previous, 1)
    const section = { turnos: "agenda", clientes_nuevos: "clientes", ingresos: "finanzas" } as const

    return (
        <section className="business-review" aria-labelledby="business-review-title">
            <header className="business-review__header">
                <div>
                    <h1 id="business-review-title">Cómo va tu negocio</h1>
                    <p>{comparison
                        ? `${periodLabel(comparison.actual)} frente a ${periodLabel(comparison.anterior)}`
                        : "Comparación de períodos equivalentes"}</p>
                </div>
                <button className="business-review__exit" type="button" onClick={onExit}>Volver al inicio clásico</button>
            </header>
            <div className="business-review__analysis">
                <div className="business-review__brief" aria-live="polite">
                    <div className="business-review__range" role="group" aria-label="Período de análisis">
                        <button type="button" aria-pressed={range === "semana"} onClick={() => setRange("semana")}>Semana</button>
                        <button type="button" aria-pressed={range === "mes"} onClick={() => setRange("mes")}>Mes</button>
                    </div>
                    <h2>{!hasActivity ? "Todavía falta actividad para evaluar tendencias"
                        : positive.length && negative.length ? "Hay avances y señales para revisar"
                        : positive.length ? "Tu negocio muestra avances"
                        : negative.length ? "Hay indicadores por debajo del período anterior"
                        : "Tus indicadores se mantuvieron estables"}</h2>
                    {!hasActivity && <p>{comparison
                        ? "En estos dos tramos todavía no hay turnos, clientes nuevos ni cobros registrados."
                        : "El panel todavía no recibió la comparación de estos períodos."}</p>}
                    {positive.length > 0 && <p><strong>Puntos fuertes.</strong> Subieron {positive.map(key => labels[key].toLowerCase()).join(", ")}.</p>}
                    {negative.length > 0 && <p><strong>A revisar.</strong> Bajaron {negative.map(key => labels[key].toLowerCase()).join(", ")}.</p>}
                    {hasActivity && !negative.length && <p>No hay caídas en los tres indicadores de estos tramos.</p>}
                </div>
                <div className="business-review__detail">
                    <div className="business-review__topics" role="group" aria-label="Profundizar por indicador">
                        {topics.map(key => <button key={key} type="button" aria-pressed={topic === key} onClick={() => setTopic(key)}>{labels[key]}</button>)}
                    </div>
                    <div key={range + topic} className="business-review__comparison" aria-live="polite">
                        {comparison && <>
                            <div className="business-review__bar-row">
                                <span>{periodLabel(comparison.actual)}</span><strong>{format(current)}</strong>
                                <div className="business-review__track" aria-hidden="true"><div style={{ width: `${100 * current / maximum}%` }} /></div>
                            </div>
                            <div className="business-review__bar-row business-review__bar-row--previous">
                                <span>{periodLabel(comparison.anterior)}</span><strong>{format(previous)}</strong>
                                <div className="business-review__track" aria-hidden="true"><div style={{ width: `${100 * previous / maximum}%` }} /></div>
                            </div>
                            <p>{current === previous ? "Sin diferencia entre los tramos."
                                : `${format(Math.abs(current - previous))} ${current > previous ? "más" : "menos"} en el tramo actual.`}</p>
                        </>}
                        <button className="business-review__link" type="button" onClick={() => onNavigate(section[topic])}>
                            Revisar {topic === "turnos" ? "la agenda" : topic === "clientes_nuevos" ? "clientes" : "finanzas"}
                        </button>
                    </div>
                </div>
            </div>
            {services.length > 0 && <section className="business-review__services" aria-labelledby="business-review-services">
                <h2 id="business-review-services">Qué servicios concentraron los turnos del mes</h2>
                <ol>
                    {services.map(service => <li key={service.nombre}>
                        <span>{service.nombre}</span>
                        <progress max={100} value={service.porcentaje} aria-label={service.nombre} />
                        <span>{service.cantidad} · {service.porcentaje}%</span>
                    </li>)}
                </ol>
            </section>}
        </section>
    )
}
