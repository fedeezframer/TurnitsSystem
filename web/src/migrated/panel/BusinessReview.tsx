import { useCallback, useEffect, useRef, useState } from "react"
import "./business-review.css"

type Topic = "turnos" | "clientes_nuevos" | "ingresos"
type Period = Record<Topic, number> & { desde: string; hasta: string }
export type AssistantSummary = { actual: Period; anterior: Period | null; tipo: "avance" | "mes" }

const topics: Topic[] = ["turnos", "clientes_nuevos", "ingresos"]
const titles = { turnos: "Turnos", clientes_nuevos: "Clientes nuevos", ingresos: "Valor de los turnos" }
const nextSteps = {
    turnos: "Revisá qué días perdieron reservas y qué horarios podés volver a ofrecer.",
    clientes_nuevos: "Revisá dónde estás compartiendo tu agenda. Probá un canal durante el próximo tramo y compará cuántos clientes llegan por primera vez.",
    ingresos: "Revisá si cambió el precio o la cantidad de los turnos registrados.",
}
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 })
const date = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" })
const format = (key: Topic, value: number) => key === "ingresos" ? currency.format(value) : decimal.format(value)
const daysIn = (period: Period) => (Date.parse(period.hasta) - Date.parse(period.desde)) / 86_400_000 + 1
const weekly = (period: Period, topic: Topic) => period[topic] * 7 / daysIn(period)
const periodLabel = (period: Period) =>
    [period.desde, period.hasta].map(value => date.format(new Date(value + "T12:00:00Z"))).join(" – ")

export default function BusinessReview({ summary }: { summary: AssistantSummary }) {
    const { actual, anterior, tipo } = summary
    const [active, setActive] = useState(0)
    const [interacting, setInteracting] = useState(false)
    const slider = useRef<HTMLDivElement>(null)
    const idleTimer = useRef<number | undefined>(undefined)
    const differences = topics.map(key => ({
        key,
        previous: anterior ? weekly(anterior, key) : null,
        current: weekly(actual, key),
    }))
    const declines = differences.filter(metric => metric.previous !== null && metric.current < metric.previous)

    const open = useCallback((index: number) => {
        const track = slider.current
        if (!track) return
        track.scrollTo({
            left: index * track.clientWidth,
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        })
    }, [])

    useEffect(() => {
        const onVisibilityChange = () => setInteracting(document.hidden)
        document.addEventListener("visibilitychange", onVisibilityChange)
        return () => {
            document.removeEventListener("visibilitychange", onVisibilityChange)
            window.clearTimeout(idleTimer.current)
        }
    }, [])

    function finishInteraction() {
        window.clearTimeout(idleTimer.current)
        idleTimer.current = window.setTimeout(() => setInteracting(false), 250)
    }

    return (
        <section className="business-review" aria-labelledby="business-review-title">
            <header className="business-review__header">
                <div>
                    <h2 id="business-review-title">Tu negocio en perspectiva</h2>
                    <p>{tipo === "avance" ? "Avance del mes · Datos parciales" : "Mes cerrado"} · {periodLabel(actual)}</p>
                </div>
                <nav className="business-review__steps" aria-label="Vistas del resumen">
                    {["Resumen", "A mejorar", "Ritmo"].map((label, index) => <button type="button" key={label}
                        aria-current={index === active ? "true" : undefined} onClick={() => open(index)}>{label}</button>)}
                </nav>
            </header>
            <div className="business-review__slider" ref={slider} onScroll={event => {
                const track = event.currentTarget
                if (track.clientWidth) setActive(Math.max(0, Math.min(2, Math.round(track.scrollLeft / track.clientWidth))))
            }} onPointerDown={() => {
                window.clearTimeout(idleTimer.current)
                setInteracting(true)
            }} onPointerUp={finishInteraction} onPointerCancel={finishInteraction}
                tabIndex={0} aria-label="Resumen deslizable del negocio">
                <article className="business-review__slide business-review__slide--summary" aria-label="Resumen">
                    <div>
                        <h3>{tipo === "avance" ? "Así viene el mes" : "Así cerró el mes"}</h3>
                        <p>{anterior ? `Para comparar el ritmo, usamos ${periodLabel(anterior)} como referencia.`
                            : "Este tramo queda como referencia para tus próximos meses."}</p>
                    </div>
                    <dl>{topics.map(key => <div key={key}><dt>{titles[key]}</dt><dd>{format(key, actual[key])}</dd></div>)}</dl>
                </article>
                <article className="business-review__slide business-review__slide--attention" aria-label="A mejorar">
                    <div>
                        <h3>{declines.length ? "Dónde poner el foco" : "Qué mirar de cerca"}</h3>
                        <p>{declines.length ? "Estos indicadores perdieron ritmo por semana."
                            : anterior ? "Los indicadores mantuvieron o mejoraron su ritmo."
                            : "El próximo mes cerrado va a permitirte detectar caídas con una referencia."}</p>
                    </div>
                    {declines.length > 0 && <ul>{declines.map(({ key, current, previous }) => <li key={key}>
                        <strong>{titles[key]} · {format(key, current)} por semana frente a {format(key, previous ?? 0)}</strong>
                        <p>{nextSteps[key]}</p>
                    </li>)}</ul>}
                </article>
                <article className="business-review__slide business-review__slide--pace" aria-label="Ritmo">
                    <div>
                        <h3>Tu ritmo semanal</h3>
                        <p>Promedios observados en este tramo. Usalos como referencia para ver qué ritmo sostener o recuperar.</p>
                    </div>
                    <dl>{differences.map(({ key, current }) => <div key={key}>
                        <dt>{titles[key]} por semana</dt><dd>{format(key, current)}</dd>
                    </div>)}</dl>
                </article>
            </div>
            <div className="business-review__progress" aria-hidden="true">
                {!interacting && <span key={active} onAnimationEnd={() => {
                    if (!document.hidden) open((active + 1) % 3)
                }} />}
            </div>
        </section>
    )
}
