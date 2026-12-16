import { useEffect, useState, type CSSProperties } from "react"
import LoadingRunner from "../../components/LoadingRunner"
import { AgendaPanel_getSlug, AgendaPanel_getToken } from "./common"
import "./visual-analysis.css"

type Day = { fecha: string; disponible: number; ocupado: number }
type Breakdown = { dia: number; nombre: string; cantidad: number }
export type VisualSummary = {
    ocupacionDiaria: Day[]
    distribucionDias: Breakdown[]
    clientes: { nuevos: number; recurrentes: number; sinIdentificar: number }
}

const dayName = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })
const monthName = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" })
const daysOfWeek = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const displayDate = (iso: string) => dayName.format(new Date(iso + "T12:00:00Z"))

function duration(total: number) {
    const hours = Math.floor(total / 60)
    const minutes = total % 60
    return [hours ? hours + " h" : "", minutes ? minutes + " min" : ""].filter(Boolean).join(" ") || "0 min"
}

function Occupancy({ days }: { days: Day[] }) {
    const [selected, setSelected] = useState("")
    const availableDays = days.filter(day => day.disponible > 0 || day.ocupado > 0)
    const fallback = [...availableDays].reverse().find(day => day.ocupado > 0) ?? availableDays.at(-1)
    const day = availableDays.find(value => value.fecha === selected) ?? fallback
    const unit = day ? Math.max(60, Math.ceil(day.disponible / 2160) * 60) : 60
    const count = day ? Math.ceil(day.disponible / unit) : 0

    return <section className="visual-analysis__panel" aria-label="Tu ocupación">
        <h2>Tu ocupación</h2>
        <p>{unit === 60 ? "Cada cuadrado representa una hora de atención." : `Cada cuadrado representa ${duration(unit)} de atención.`}</p>
        {day ? <>
            <select aria-label="Día de ocupación" value={day.fecha} onChange={event => setSelected(event.target.value)}>
                {availableDays.map(value => <option key={value.fecha} value={value.fecha}>{displayDate(value.fecha)}</option>)}
            </select>
            <div className="visual-analysis__hours" aria-hidden="true">
                {Array.from({ length: count }, (_, index) => {
                    const fill = Math.min(1, Math.max(0, (day.ocupado - index * unit) / unit))
                    return <span key={index} style={{ "--occupied": fill * 100 + "%" } as CSSProperties} />
                })}
            </div>
            <strong className="visual-analysis__reading">{duration(day.ocupado)} de {duration(day.disponible)}</strong>
            <p>Tiempo reservado dentro de tu horario</p>
        </> : <p className="visual-analysis__empty">Todavía no hay horas de atención registradas en este período.</p>}
    </section>
}

function Customers({ clients }: { clients: VisualSummary["clientes"] }) {
    const total = clients.nuevos + clients.recurrentes
    const count = Math.min(total, 34)
    const sampleNew = total > count && clients.nuevos && clients.recurrentes
        ? Math.max(1, Math.min(count - 1, Math.round(count * clients.nuevos / total)))
        : total ? Math.round(count * clients.nuevos / total) : 0
    const size = Math.min(32, 81 / Math.sqrt(Math.max(count, 1)))
    return <section className="visual-analysis__panel" aria-label="Clientes">
        <h2>Clientes</h2>
        <p>Quiénes volvieron y quiénes vinieron por primera vez.</p>
        {total > 0 ? <div className="visual-analysis__bubbles" aria-hidden="true">
            {Array.from({ length: count }, (_, index) => {
                const angle = index * 2.399963
                const radius = count === 1 ? 0 : Math.sqrt(index / (count - 1)) * (50 - size / 2)
                return <span className={index >= count - sampleNew ? "is-new" : undefined} key={index} style={{
                    left: 50 + Math.cos(angle) * radius + "%",
                    top: 50 + Math.sin(angle) * radius + "%",
                    width: size + "%",
                }} />
            })}
        </div> : <p className="visual-analysis__empty">Todavía no hay clientes identificados en este período.</p>}
        <div className="visual-analysis__legend">
            <span>Clientes recurrentes: <strong>{clients.recurrentes}</strong></span>
            <span>Clientes nuevos: <strong>{clients.nuevos}</strong></span>
        </div>
        {total > count && <p>Los círculos representan la proporción de cada grupo.</p>}
        {clients.sinIdentificar > 0 && <p>{clients.sinIdentificar} turnos sin cliente identificado.</p>}
    </section>
}

function Weekdays({ distribution }: { distribution: Breakdown[] }) {
    const counts = daysOfWeek.map((_, index) => distribution.find(day => day.dia === (index + 1) % 7)?.cantidad ?? 0)
    const max = Math.max(1, ...counts)
    return <section className="visual-analysis__panel visual-analysis__panel--days" aria-label="Distribución de días">
        <h2>Distribución de días</h2>
        <p>Qué días reunieron más reservas en el período.</p>
        <ol className="visual-analysis__days">
            {counts.map((count, index) => <li key={daysOfWeek[index]}>
                <div className="visual-analysis__column" style={{ "--height": count / max * 100 + "%", "--strength": count / max } as CSSProperties}>
                    <span>{count}</span><i aria-hidden="true" />
                </div>
                <span>{daysOfWeek[index]}</span>
            </li>)}
        </ol>
    </section>
}

export function VisualPanels({ summary }: { summary: VisualSummary }) {
    return <div className="visual-analysis">
        <Occupancy days={summary.ocupacionDiaria} />
        <Customers clients={summary.clientes} />
        <Weekdays distribution={summary.distribucionDias} />
    </div>
}

export default function HomeVisualAnalysis({ baseUrl }: { baseUrl: string }) {
    const [summary, setSummary] = useState<VisualSummary & { mes: string }>()
    const [error, setError] = useState(false)
    const [attempt, setAttempt] = useState(0)
    useEffect(() => {
        const controller = new AbortController()
        const slug = AgendaPanel_getSlug()
        const token = AgendaPanel_getToken()
        if (!slug || !token) return
        setError(false)
        fetch(`${baseUrl.replace(/\/+$/, "")}/admin/analisis/${encodeURIComponent(slug)}/resumen`, {
            headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal,
        }).then(async response => {
            if (!response.ok) throw new Error()
            const data = await response.json()
            if (!controller.signal.aborted) setSummary(data)
        }).catch(() => { if (!controller.signal.aborted) setError(true) })
        const refresh = () => setAttempt(value => value + 1)
        window.addEventListener("turno_actualizado", refresh)
        window.addEventListener("turno_cancelado", refresh)
        return () => {
            controller.abort()
            window.removeEventListener("turno_actualizado", refresh)
            window.removeEventListener("turno_cancelado", refresh)
        }
    }, [attempt, baseUrl])
    if (error) return <p role="alert">No pudimos cargar la actividad. <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>
    if (!summary) return <LoadingRunner label="Cargando actividad…" />
    return <div className="visual-analysis__home">
        <p className="visual-analysis__period">{monthName.format(new Date(summary.mes + "-01T12:00:00Z"))}</p>
        <VisualPanels summary={summary} />
    </div>
}
