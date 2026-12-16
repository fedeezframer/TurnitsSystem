import { useState } from "react"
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

const chapters = ["El panorama", "Qué atacar", "Qué sostener"] as const
const decimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 })

function format(key: Topic, value: number) {
    return key === "ingresos" ? currency.format(value) : number.format(value)
}

function daysIn(period: Period) {
    return (Date.parse(period.hasta) - Date.parse(period.desde)) / 86_400_000 + 1
}

export default function BusinessReview({ stats, onExit, onNavigate }: {
    stats: Metrics
    onExit: () => void
    onNavigate: (section: "agenda" | "clientes" | "finanzas") => void
}) {
    const [range, setRange] = useState<"semana" | "mes">("mes")
    const [chapter, setChapter] = useState(0)
    const [selection, setSelection] = useState<Topic | null>(null)
    const comparison = stats.comparativas?.[range]
    const hasActivity = !!comparison && topics.some(key => comparison.actual[key] > 0 || comparison.anterior[key] > 0)
    const gains = comparison && hasActivity ? topics.filter(key => comparison.actual[key] > comparison.anterior[key]) : []
    const losses = comparison && hasActivity ? topics.filter(key => comparison.actual[key] < comparison.anterior[key]) : []
    const attention = losses.includes("clientes_nuevos") ? "clientes_nuevos" : losses[0]
    const improvement = gains[0]
    const chapterTopics = chapter === 1 ? losses : chapter === 2 ? gains : topics
    const defaultTopic = chapter === 2 ? improvement : attention
    const topic = selection && chapterTopics.includes(selection) ? selection : defaultTopic ?? chapterTopics[0]
    const current = topic ? comparison?.actual[topic] ?? 0 : 0
    const previous = topic ? comparison?.anterior[topic] ?? 0 : 0
    const max = Math.max(current, previous, 1)
    const section = { turnos: "agenda", clientes_nuevos: "clientes", ingresos: "finanzas" } as const
    const days = comparison ? daysIn(comparison.actual) : 0
    const rate = current > 0 && days > 0
        ? topic === "ingresos" ? currency.format(current / days * 7) : decimal.format(current / days * 7)
        : null

    function openChapter(index: number) {
        setChapter(index)
        setSelection(null)
    }

    const panorama = !hasActivity ? "Todavía no hay actividad suficiente para leer una tendencia"
        : gains.includes("turnos") && losses.includes("clientes_nuevos") ? "Más turnos, menos clientes nuevos"
        : gains.length && losses.length ? "Tu negocio avanzó en algunos indicadores"
        : gains.length ? "Estás ganando ritmo"
        : losses.length ? "La actividad perdió ritmo"
        : "Tu actividad se mantuvo estable"

    return (
        <section className="business-review" aria-labelledby="business-review-title">
            <header className="business-review__header">
                <div>
                    <h1 id="business-review-title">Cómo va tu negocio</h1>
                    {comparison && <p>{periodLabel(comparison.actual)} frente a {periodLabel(comparison.anterior)}</p>}
                </div>
                <button className="business-review__exit" type="button" onClick={onExit}>Volver al inicio clásico</button>
            </header>
            <div className="business-review__controls">
                <nav className="business-review__chapters" aria-label="Capítulos del asistente">
                    {chapters.map((label, index) => <button key={label} type="button"
                        aria-current={chapter === index ? "step" : undefined} onClick={() => openChapter(index)}>
                        <span aria-hidden="true">0{index + 1}</span>{label}
                    </button>)}
                </nav>
                <div className="business-review__range" role="group" aria-label="Período de análisis">
                    <button type="button" aria-pressed={range === "semana"} onClick={() => { setRange("semana"); openChapter(0) }}>Semana</button>
                    <button type="button" aria-pressed={range === "mes"} onClick={() => { setRange("mes"); openChapter(0) }}>Mes</button>
                </div>
            </div>
            <article key={range + chapter} className={`business-review__story business-review__story--${chapter}`}
                aria-labelledby="business-review-chapter">
                <div className="business-review__narrative">
                    <p className="business-review__chapter-label">Capítulo {chapter + 1} de {chapters.length}</p>
                    <h2 id="business-review-chapter">{chapter === 0 ? panorama
                        : chapter === 1 ? attention ? `Empezá por ${labels[attention].toLowerCase()}` : "No aparecen caídas en este tramo"
                        : improvement ? "Este es el ritmo que podés sostener" : "Buscá una base para medir tu ritmo"}</h2>
                    <p>{chapter === 0
                        ? hasActivity ? "Mirá qué cambió. Los siguientes capítulos separan lo que pide atención de lo que está funcionando."
                            : "El asistente va a comparar turnos, clientes nuevos y cobros cuando haya actividad registrada."
                        : chapter === 1
                            ? losses.length ? "Elegí un indicador para ver cuánto cayó, qué revisar y dónde hacerlo."
                                : "Los indicadores disponibles no bajaron en los períodos comparados."
                            : gains.length ? "Usá el promedio semanal observado como referencia para el próximo tramo."
                                : "Todavía no hay un indicador en alza que sirva como referencia en este período."}</p>
                    {chapter < 2 && <button type="button" className="business-review__next" onClick={() => openChapter(chapter + 1)}>
                        {chapters[chapter + 1]} <span aria-hidden="true">→</span>
                    </button>}
                </div>
                {comparison && hasActivity && chapterTopics.length > 0 && topic && <div className="business-review__evidence">
                    <div className="business-review__topics" role="group" aria-label="Indicadores de este capítulo">
                        {chapterTopics.map(key => <button key={key} type="button" aria-pressed={key === topic}
                            onClick={() => setSelection(key)}>{labels[key]}</button>)}
                    </div>
                    <div key={topic} className="business-review__comparison" aria-live="polite">
                        <p className="business-review__comparison-label">{chapter === 2 && rate ? `${labels[topic]} por semana` : labels[topic]}</p>
                        <strong className="business-review__big-number">{chapter === 2 && rate ? rate : format(topic, current)}</strong>
                        {chapter === 2 && rate && <p>Promedio equivalente a 7 días, calculado sobre {days} días del tramo actual.</p>}
                        <div className="business-review__bars">
                            {[comparison.actual, comparison.anterior].map((period, index) => <div className="business-review__bar-row" key={index}>
                                <span>{periodLabel(period)}</span><strong>{format(topic, period[topic])}</strong>
                                <div className="business-review__track" aria-hidden="true"><div style={{ width: `${100 * Math.max(period[topic], 0) / max}%` }} /></div>
                            </div>)}
                        </div>
                        {chapter > 0 && <>
                            <p className="business-review__action"><strong>{chapter === 1 ? "Primer paso" : "Cómo sostenerlo"}</strong>
                                {guidance[topic][chapter === 1 ? "down" : "up"]}
                            </p>
                            <button type="button" className="business-review__link" onClick={() => onNavigate(section[topic])}>{guidance[topic].action}</button>
                        </>}
                    </div>
                </div>}
            </article>
        </section>
    )
}
