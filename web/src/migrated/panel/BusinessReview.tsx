import { useRef, useState } from "react"
import "./business-review.css"

type Period = { desde: string; hasta: string; turnos: number; clientes_nuevos: number; ingresos: number }
type Comparison = { actual: Period; anterior: Period }
type Metrics = {
    comparativas?: { semana?: Comparison; mes?: Comparison }
}
type Topic = "turnos" | "clientes_nuevos" | "ingresos"
const labels: Record<Topic, string> = { turnos: "Turnos", clientes_nuevos: "Clientes nuevos", ingresos: "Cobros" }
const topics: Topic[] = ["turnos", "clientes_nuevos", "ingresos"]
const guidance: Record<Topic, { up: string; down: string; action: string }> = {
    turnos: {
        up: "Identificá qué días recibieron más reservas.",
        down: "Revisá qué días perdieron actividad y qué horarios podés volver a ofrecer.",
        action: "Abrir agenda",
    },
    clientes_nuevos: {
        up: "Revisá quiénes llegaron por primera vez para planear cómo invitarlos a volver.",
        down: "Revisá la fecha de la primera visita en Clientes y dónde estás compartiendo tu agenda.",
        action: "Abrir clientes",
    },
    ingresos: {
        up: "Revisá qué cobros explican el aumento.",
        down: "Revisá si quedaron cobros pendientes antes de sacar conclusiones.",
        action: "Abrir finanzas",
    },
}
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
    const [selection, setSelection] = useState<Topic | null>(null)
    const evidence = useRef<HTMLDivElement>(null)
    const comparison = stats.comparativas?.[range]
    const hasActivity = comparison && topics.some(key => comparison.actual[key] > 0 || comparison.anterior[key] > 0)
    const positive = hasActivity ? topics.filter(key => comparison.actual[key] > comparison.anterior[key]) : []
    const negative = hasActivity ? topics.filter(key => comparison.actual[key] < comparison.anterior[key]) : []
    const priority = negative.includes("clientes_nuevos") ? "clientes_nuevos" : negative[0] ?? positive[0]
    const topic = selection ?? priority ?? "turnos"
    const format = (key: Topic, value: number) => key === "ingresos" ? currency.format(value) : number.format(value)
    const current = comparison?.actual[topic] ?? 0
    const previous = comparison?.anterior[topic] ?? 0
    const maximum = Math.max(current, previous, 1)
    const section = { turnos: "agenda", clientes_nuevos: "clientes", ingresos: "finanzas" } as const
    const highlight = comparison && priority
        ? `${labels[priority]}: ${format(priority, comparison.actual[priority])} frente a ${format(priority, comparison.anterior[priority])}.`
        : ""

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
                <div className="business-review__brief">
                    <div className="business-review__range" role="group" aria-label="Período de análisis">
                        <button type="button" aria-pressed={range === "semana"} onClick={() => { setRange("semana"); setSelection(null) }}>Semana</button>
                        <button type="button" aria-pressed={range === "mes"} onClick={() => { setRange("mes"); setSelection(null) }}>Mes</button>
                    </div>
                    <div className="business-review__message" aria-live="polite">
                        <span className="business-review__voice">Asistente de Turnits</span>
                        <h2>{!hasActivity ? "Todavía estoy reuniendo señales de tu negocio."
                            : priority === "clientes_nuevos" && negative.includes(priority) && positive.includes("turnos")
                                ? "Tenés más turnos. Ahora miraría cómo están llegando los clientes nuevos."
                                : negative.length ? `Empezaría por revisar ${labels[negative.includes("clientes_nuevos") ? "clientes_nuevos" : negative[0]].toLowerCase()}.`
                                : positive.length ? `Tus ${labels[positive[0]].toLowerCase()} van en alza.`
                                : "Tu actividad se mantuvo estable."}</h2>
                        <p>{highlight || (comparison ? "Todavía no hay actividad suficiente en estos dos tramos." : "Aún no hay una comparación disponible para este período.")}</p>
                    </div>
                    {comparison && hasActivity && <div className="business-review__signals" aria-label="Señales del negocio">
                        {[...negative, ...positive].map(key => {
                            const delta = comparison.actual[key] - comparison.anterior[key]
                            return <button key={key} type="button" aria-pressed={topic === key} onClick={() => {
                                setSelection(key)
                                if (window.matchMedia("(max-width: 780px)").matches) {
                                    evidence.current?.scrollIntoView({ block: "nearest" })
                                }
                            }}>
                                <span className={delta < 0 ? "business-review__signal--down" : "business-review__signal--up"}>
                                    {delta < 0 ? "A revisar" : "A favor"}
                                </span>
                                <strong>{labels[key]}</strong>
                                <span>{delta > 0 ? "+" : "−"}{format(key, Math.abs(delta))}</span>
                            </button>
                        })}
                    </div>}
                </div>
                <div className="business-review__detail" ref={evidence}>
                    <div className="business-review__topics" role="group" aria-label="Profundizar por indicador">
                        {topics.map(key => <button key={key} type="button" aria-pressed={topic === key} onClick={() => setSelection(key)}>{labels[key]}</button>)}
                    </div>
                    <div key={range + topic} className="business-review__comparison" aria-live="polite">
                        {comparison && <>
                            <div className="business-review__bar-row">
                                <span>{periodLabel(comparison.actual)}</span><strong>{format(topic, current)}</strong>
                                <div className="business-review__track" aria-hidden="true"><div style={{ width: `${100 * current / maximum}%` }} /></div>
                            </div>
                            <div className="business-review__bar-row business-review__bar-row--previous">
                                <span>{periodLabel(comparison.anterior)}</span><strong>{format(topic, previous)}</strong>
                                <div className="business-review__track" aria-hidden="true"><div style={{ width: `${100 * previous / maximum}%` }} /></div>
                            </div>
                            {current !== previous && <p className="business-review__next"><strong>Qué haría ahora</strong>
                                {guidance[topic][current > previous ? "up" : "down"]}
                            </p>}
                        </>}
                        <button className="business-review__link" type="button" onClick={() => onNavigate(section[topic])}>
                            {guidance[topic].action}
                        </button>
                    </div>
                </div>
            </div>
        </section>
    )
}
