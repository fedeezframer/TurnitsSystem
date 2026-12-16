import { useEffect, useId, useRef, useState, type CSSProperties } from "react"
import LoadingRunner from "../../components/LoadingRunner"
import { AgendaPanel_getSlug, AgendaPanel_getToken } from "./common"
import "./visual-analysis.css"

type Day = { fecha: string; disponible: number; ocupado: number; libreRestante: number; mayorHuecoRestante: number }
type Breakdown = { dia: number; nombre: string; cantidad: number }
type Appointment = { id: string; hora: string; estado: string; cliente: string; servicio: string | null; duracion: number }
type DailyOverview = {
    ocupacionHoy: Day
    siguientes: Appointment[]
    carrera: { hoy: number; anterior: number } | null
}
export type VisualSummary = {
    ocupacionDiaria: Day[]
    distribucionDias: Breakdown[]
    clientes: { nuevos: number; recurrentes: number; sinIdentificar: number }
}

const dayName = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })
const argentinaDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" })
const weekday = new Intl.DateTimeFormat("es-AR", { weekday: "long", timeZone: "UTC" })
const daysOfWeek = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const displayDate = (iso: string) => dayName.format(new Date(iso + "T12:00:00Z"))

function duration(total: number) {
    const hours = Math.floor(total / 60)
    const minutes = total % 60
    return [hours ? hours + " h" : "", minutes ? minutes + " min" : ""].filter(Boolean).join(" ") || "0 min"
}

function Occupancy({ day }: { day: Day }) {
    const unit = Math.max(60, Math.ceil(day.disponible / 2160) * 60)
    const count = Math.ceil(day.disponible / unit)
    const rows = Math.ceil(count / 6)
    const rowSize = rows ? Math.floor(count / rows) : 0
    const extra = rows ? count % rows : 0

    return <section className="visual-analysis__panel" aria-label="Tu ocupación">
        <h2>Tu ocupación</h2>
        <p>Hoy · {displayDate(day.fecha)}</p>
        {count > 0 ? <>
            <div className="visual-analysis__hours" aria-hidden="true">
                {Array.from({ length: rows }, (_, row) => {
                    const start = row * rowSize + Math.min(row, extra)
                    return <div className="visual-analysis__hours-row" key={row}>
                        {Array.from({ length: rowSize + Number(row < extra) }, (_, column) => {
                            const index = start + column
                            const fill = Math.min(1, Math.max(0, (day.ocupado - index * unit) / unit))
                            return <span key={index} style={{ "--occupied": fill * 100 + "%", "--appear": Math.min(index, 18) * 23 + "ms" } as CSSProperties} />
                        })}
                    </div>
                })}
            </div>
            <strong className="visual-analysis__reading">{duration(day.ocupado)} de {duration(day.disponible)}</strong>
            <p>{duration(day.libreRestante)} sin reservar de acá al cierre · {duration(unit)} por cuadrado</p>
        </> : <p className="visual-analysis__empty">Hoy no hay horas de atención configuradas.</p>}
    </section>
}

function Customers({ clients }: { clients: VisualSummary["clientes"] }) {
    const total = clients.nuevos + clients.recurrentes
    const count = Math.min(total, 34)
    const sampleNew = total > count && clients.nuevos && clients.recurrentes
        ? Math.max(1, Math.min(count - 1, Math.round(count * clients.nuevos / total)))
        : total ? Math.round(count * clients.nuevos / total) : 0
    const size = count === 1 ? 68 : Math.min(32, 81 / Math.sqrt(Math.max(count, 1)))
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
                    "--appear": Math.min(index, 18) * 25 + "ms",
                } as CSSProperties} />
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
                <div className="visual-analysis__column" style={{ "--height": count / max * 100 + "%", "--strength": count / max, "--appear": index * 48 + "ms" } as CSSProperties}>
                    <span>{count}</span><i aria-hidden="true" />
                </div>
                <span>{daysOfWeek[index]}</span>
            </li>)}
        </ol>
    </section>
}

export function VisualPanels({ summary }: { summary: VisualSummary }) {
    return <div className="visual-analysis">
        <Customers clients={summary.clientes} />
        <Weekdays distribution={summary.distribucionDias} />
    </div>
}

function DailyRace({ date, today, previous }: { date: string; today: number; previous: number }) {
    const day = weekday.format(new Date(date + "T12:00:00Z"))
    const goal = previous + 1
    const remaining = Math.max(0, goal - today)
    return <section className="daily-race" aria-label="Carrera de reservas">
        <div className="daily-race__intro">
            <h2>{remaining > 0
                ? `Estás a ${remaining} ${remaining === 1 ? "turno" : "turnos"} de superar el ${day} pasado`
                : `Superaste al ${day} pasado`}</h2>
            <p>{today} para hoy · {previous} el {day} pasado</p>
        </div>
        <div className="daily-race__course" aria-hidden="true">
            <div className="daily-race__track">
                <div className="daily-race__road">
                    <span className="daily-race__start" />
                    <span className="daily-race__finish" />
                </div>
                <div className="daily-race__lane">
                    <span className="daily-race__car" style={{ "--position": `${Math.min(100, today / goal * 100)}%` } as CSSProperties}>
                        <i className="daily-race__car-roof" />
                        <i className="daily-race__car-body" />
                        <i className="daily-race__car-front" />
                        <i className="daily-race__wheel daily-race__wheel--back" />
                        <i className="daily-race__wheel daily-race__wheel--front" />
                    </span>
                </div>
            </div>
            <div className="daily-race__labels"><span>Largada</span><span>Meta · {goal} {goal === 1 ? "turno" : "turnos"}</span></div>
        </div>
    </section>
}

function AppointmentRoute({ appointments, onAgenda, onAppointment }: {
    appointments: Appointment[]
    onAgenda: () => void
    onAppointment: (id: string) => void
}) {
    const [selected, setSelected] = useState<Appointment | null>(null)
    const dialog = useRef<HTMLDialogElement>(null)
    const title = useId()
    useEffect(() => {
        if (selected && !dialog.current?.open) dialog.current?.showModal()
    }, [selected])
    const stops = appointments.length ? [null, ...appointments] : [null, null]

    return <section className="daily-appointments" aria-label="Próximos turnos">
        <header><h2>Próximos turnos</h2><button type="button" onClick={onAgenda}>Ver agenda</button></header>
        <div className="daily-appointments__map">
            <ol style={{ "--stops": stops.length } as CSSProperties}>
                {stops.map((appointment, index) => {
                    const y = index % 2 === 0 ? 30 : 56
                    const nextY = y === 30 ? 56 : 30
                    return <li key={appointment?.id ?? (index === 0 ? "inicio" : "fin")} style={{ "--stop-y": y + "px" } as CSSProperties}>
                        {index < stops.length - 1 && <svg className="daily-appointments__path" aria-hidden="true"
                            viewBox="0 0 100 86" preserveAspectRatio="none">
                            <path d={`M 0 ${y} C 44 ${y}, 56 ${nextY}, 100 ${nextY}`} vectorEffect="non-scaling-stroke" />
                        </svg>}
                        {index === 0 ? <span className="daily-appointments__start" aria-label="Inicio del recorrido"><i aria-hidden="true" /></span>
                            : appointment ? <button className="daily-appointments__stop" type="button" onClick={() => setSelected(appointment)}
                                aria-label={`Ver turno de las ${appointment.hora}: ${appointment.servicio || "Turno"}`}>
                                <span className="daily-appointments__node" aria-hidden="true" />
                                <time dateTime={appointment.hora}>{appointment.hora}</time>
                            </button> : <span className="daily-appointments__end" aria-label="Fin del recorrido">×</span>}
                    </li>
                })}
            </ol>
        </div>
        {appointments.length === 0 && <p>No quedan turnos programados para hoy.</p>}
        <dialog ref={dialog} className="daily-appointments__dialog" aria-labelledby={title} onClose={() => setSelected(null)}>
            {selected && <>
                <header>
                    <h2 id={title}>{selected.servicio || "Detalle del turno"}</h2>
                    <button type="button" onClick={() => dialog.current?.close()}>Cerrar</button>
                </header>
                <dl>
                    <dt>Horario</dt><dd>{selected.hora}</dd>
                    <dt>Cliente</dt><dd>{selected.cliente || "Sin nombre"}</dd>
                    <dt>Duración</dt><dd>{duration(selected.duracion)}</dd>
                    <dt>Estado</dt><dd>{selected.estado === "pendiente" ? "Pendiente" : "Confirmado"}</dd>
                </dl>
                <button className="daily-appointments__open" type="button" onClick={() => {
                    dialog.current?.close()
                    onAppointment(selected.id)
                }}>Abrir en Agenda</button>
            </>}
        </dialog>
    </section>
}

export default function HomeVisualAnalysis({ baseUrl, onAgenda, onAppointment, minimumGap = 30 }: {
    baseUrl: string
    onAgenda: () => void
    onAppointment: (id: string) => void
    minimumGap?: number
}) {
    const [daily, setDaily] = useState<DailyOverview>()
    const [today, setToday] = useState(() => argentinaDay.format(new Date()))
    const [error, setError] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const [copyStatus, setCopyStatus] = useState("")
    useEffect(() => {
        const updateDate = () => setToday(argentinaDay.format(new Date()))
        const timer = window.setInterval(updateDate, 30_000)
        document.addEventListener("visibilitychange", updateDate)
        return () => {
            window.clearInterval(timer)
            document.removeEventListener("visibilitychange", updateDate)
        }
    }, [])
    useEffect(() => {
        const controller = new AbortController()
        const slug = AgendaPanel_getSlug()
        const token = AgendaPanel_getToken()
        if (!slug || !token) return
        setError(false)
        fetch(`${baseUrl.replace(/\/+$/, "")}/admin/analisis/${encodeURIComponent(slug)}/resumen?periodo=hoy`, {
            headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal,
        }).then(async response => {
            if (!response.ok) throw new Error()
            const data = await response.json()
            if (!controller.signal.aborted) setDaily(data)
        }).catch(() => { if (!controller.signal.aborted) setError(true) })
        const refresh = () => setAttempt(value => value + 1)
        const refreshWhenVisible = () => { if (!document.hidden) refresh() }
        window.addEventListener("turno_actualizado", refresh)
        window.addEventListener("turno_cancelado", refresh)
        document.addEventListener("visibilitychange", refreshWhenVisible)
        const timer = window.setInterval(refreshWhenVisible, 60_000)
        return () => {
            controller.abort()
            window.removeEventListener("turno_actualizado", refresh)
            window.removeEventListener("turno_cancelado", refresh)
            document.removeEventListener("visibilitychange", refreshWhenVisible)
            window.clearInterval(timer)
        }
    }, [attempt, baseUrl, today])
    const current = daily?.ocupacionHoy?.fecha === today ? daily : undefined
    const currentDay = current?.ocupacionHoy
    async function copyBookingLink() {
        const slug = AgendaPanel_getSlug()
        if (!slug) return
        try {
            await navigator.clipboard.writeText(new URL("/agenda/" + encodeURIComponent(slug), window.location.origin).href)
            setCopyStatus("Enlace copiado")
        } catch {
            setCopyStatus("No pudimos copiar el enlace.")
        }
    }
    return <>
        {!error && currentDay && currentDay.mayorHuecoRestante >= minimumGap && (
            <section className="visual-analysis__daily-tip" aria-label="Consejo para conseguir reservas hoy">
                <div><h2>Podés sumar una reserva hoy</h2>
                    <p>Queda un bloque de {duration(currentDay.mayorHuecoRestante)} sin reservar. Compartí tu agenda en una historia o por WhatsApp.</p>
                </div>
                <button type="button" onClick={copyBookingLink}>Copiar enlace de reservas</button>
                {copyStatus && <span role="status">{copyStatus}</span>}
            </section>
        )}
        {!error && current?.carrera && (current.carrera.hoy > 0 || current.carrera.anterior > 0) && (
            <DailyRace date={today} today={current.carrera.hoy} previous={current.carrera.anterior} />
        )}
        {!error && current && <AppointmentRoute appointments={current.siguientes} onAgenda={onAgenda} onAppointment={onAppointment} />}
        {error ? <p role="alert">No pudimos cargar la ocupación. <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>
            : currentDay ? <div className="visual-analysis visual-analysis--today"><Occupancy day={currentDay} /></div>
            : <LoadingRunner label="Cargando la ocupación de hoy…" />}
    </>
}
