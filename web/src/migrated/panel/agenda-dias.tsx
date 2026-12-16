import { InlineLoading } from "../../components/LoadingRunner"
import PanelEmptyState from "../../components/PanelEmptyState"
import * as React from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ServiciosManager_RowMenu } from "./servicios"
import { BackButton } from "../../components/BackButton"
import { ComprobantePanel } from "./ComprobantePanel"
import { useNativeDialogExit } from "../../components/useNativeDialogExit"
import { AgendaPanel_esPendienteAprobacion, AgendaPanel_formatMonto, AgendaPanel_getSlug, AgendaPanel_metodoPagoLabel } from "./common"
import { MembershipPaymentReview, type MembershipPayment, type useAgendaMembershipPayments } from "./membership-payment-review"
import "./agenda-dias.css"

export type VistaAgenda = "calendario" | "turnos"
export type Turno = {
    id: string; created_at?: string; fecha_pago?: string | null; nombre: string; apellido?: string; hora: string; estado?: string; ausente?: boolean
    servicio?: string; equipo_nombre?: string; sucursal_id?: string
    duracion_reservada?: number; gestion_url?: string | null
    tiene_comprobante?: boolean; metodo_pago?: string; pago_estado?: string; tipo_cobro?: string; porcentaje_sena?: number; notas?: string; precio_cobrado: number; monto_pagado: number; cobrado_centavos?: number; computado_centavos?: number
    reprogramacion_pendiente?: { id: string } | null
}
type Dia = { fecha: string; turnos: Turno[] }
type ReservasProps = { dias: Dia[]; onTurnoClick: (turno: Turno, fecha: string) => void }
type Comprobante = { url: string; loading: boolean; error: string }

const dateFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "full", timeZone: "UTC" })
const monthFormat = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" })
const agendaTimeZone = "America/Argentina/Buenos_Aires"
const listDate = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone: agendaTimeZone })
const activityTime = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: agendaTimeZone })
const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const toDate = (day: string) => new Date(day + "T12:00:00Z")
const toIso = (date: Date) => date.toISOString().slice(0, 10)
function inicioTurno(fecha: string, hora: string) {
    return Date.parse(fecha + "T" + hora.slice(0, 5) + ":00-03:00")
}
export function finAgendaTurno(turno: Turno, fecha: string) {
    return inicioTurno(fecha, turno.hora) + (Number(turno.duracion_reservada) || 30) * 60000
}
export function useAgendaClock() {
    const [ahora, setAhora] = React.useState(Date.now)
    React.useEffect(() => {
        const actualizar = () => setAhora(Date.now())
        const interval = window.setInterval(actualizar, 15000)
        document.addEventListener("visibilitychange", actualizar)
        return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", actualizar) }
    }, [])
    return ahora
}
function shiftDay(iso: string, count: number) {
    const date = toDate(iso)
    date.setUTCDate(date.getUTCDate() + count)
    return toIso(date)
}
function shiftMonth(iso: string, count: number) {
    const date = toDate(iso.slice(0, 7) + "-01")
    date.setUTCMonth(date.getUTCMonth() + count)
    return toIso(date)
}
function nameOf(turno: Turno) {
    return [turno.nombre, turno.apellido].filter(Boolean).join(" ")
}
function statusOf(turno: Turno) {
    if (turno.estado === "cancelado") return "Cancelado"
    if (turno.ausente || turno.estado === "no_asistio") return "No asistió"
    if (turno.reprogramacion_pendiente) return "Reprogramación solicitada"
    if (AgendaPanel_esPendienteAprobacion(turno)) return "Por aprobar"
    return { confirmado: "Confirmado", completado: "Completado", pendiente: "Pendiente", no_asistio: "No asistió" }[turno.estado || ""] || ""
}
function AgendaRow({ date, time, name, description, status, pending, amount, onClick, acciones, enCurso, siguiente }: {
    date?: string; time?: string; name: string; description: string; status: string
    pending: boolean; amount?: string; onClick: () => void; acciones?: React.ReactNode; enCurso?: boolean; siguiente?: boolean
}) {
    return <li className={acciones ? "agenda-appointment-with-actions" : undefined}>
        <button type="button" className="agenda-appointment" data-in-progress={enCurso || undefined} data-next={siguiente || undefined} onClick={onClick}>
            <span className="agenda-appointment-time">
                {time && <time>{time}</time>}
                {date && <span>{date}</span>}
            </span>
            <span className="agenda-appointment-body">
                <strong>{name}</strong>
                <span>{description}</span>
            </span>
            {(status || amount) && <span className="agenda-appointment-summary">
                {status && <small className="agenda-status" data-action={pending}>{status}</small>}
                {amount && <span>{amount}</span>}
            </span>}
        </button>
        {acciones}
    </li>
}

function abonado(turno: Turno) {
    return turno.cobrado_centavos === undefined ? Number(turno.monto_pagado) || 0 : turno.cobrado_centavos / 100
}

function saldoPendiente(turno: Turno) {
    if (turno.ausente || turno.estado === "no_asistio" || turno.estado === "cancelado") return null
    const computado = turno.computado_centavos === undefined ? abonado(turno) : turno.computado_centavos / 100
    return Math.max(0, turno.precio_cobrado - computado)
}

function turnoEnCurso(turno: Turno, fecha: string, ahora: number) {
    return turno.estado === "confirmado" && !turno.ausente &&
        ahora >= inicioTurno(fecha, turno.hora) && ahora < finAgendaTurno(turno, fecha)
}

function compararPorCercania(a: number, b: number, ahora: number, aEnCurso: boolean, bEnCurso: boolean) {
    const prioridad = (inicio: number, enCurso: boolean) => enCurso ? 0 : inicio > ahora ? 1 : 2
    const diferencia = prioridad(a, aEnCurso) - prioridad(b, bEnCurso)
    return diferencia || (a > ahora ? a - b : b - a)
}

function esProximoConfirmado(turno: Turno, inicio: number, ahora: number) {
    return inicio > ahora && turno.estado === "confirmado" && !turno.ausente
}

function ReservaRow({ turno, fecha, showDate, onClick, acciones, ahora, siguiente }: { turno: Turno; fecha: string; showDate?: boolean; onClick: () => void; acciones?: React.ReactNode; ahora: number; siguiente?: boolean }) {
    const pending = Boolean(turno.reprogramacion_pendiente || AgendaPanel_esPendienteAprobacion(turno))
    const pagado = abonado(turno)
    const saldo = saldoPendiente(turno)
    const deposit = turno.tipo_cobro === "sena"
    const expected = deposit ? Math.round(turno.precio_cobrado * (turno.porcentaje_sena || 30) / 100) : turno.precio_cobrado
    const amount = saldo === 0 && turno.precio_cobrado > 0 ? "Pago completo"
        : saldo !== null && AgendaPanel_esPendienteAprobacion(turno) && pagado === 0
            ? (deposit ? "Seña por cobrar " : "Por cobrar ") + AgendaPanel_formatMonto(expected)
            : saldo !== null && saldo > 0 ? "Saldo " + AgendaPanel_formatMonto(saldo)
                : pagado > 0 ? "Abonado " + AgendaPanel_formatMonto(pagado) : undefined
    const enCurso = turnoEnCurso(turno, fecha, ahora)
    const status = enCurso ? "En curso" : siguiente ? "Siguiente turno" : statusOf(turno)
    return <AgendaRow date={showDate ? listDate.format(toDate(fecha)) : undefined} time={turno.hora}
        name={nameOf(turno)} description={[turno.servicio, turno.equipo_nombre].filter(Boolean).join(" · ") || "Reserva"}
        status={showDate && status === "Confirmado" ? "Turno confirmado" : status} pending={pending} amount={amount} onClick={onClick} acciones={acciones} enCurso={enCurso} siguiente={siguiente} />
}

export function AgendaPanel_Layout({ dias, today, onTurnoClick }: ReservasProps & { today: string }) {
    const ahora = useAgendaClock()
    // La agenda existente entrega los 30 días siguientes, incluidos los turnos de hoy.
    const lastDay = shiftDay(today, 30)
    const [selectedDay, selectDay] = React.useState("")
    const [browsedMonth, setBrowsedMonth] = React.useState("")
    const dateTrigger = React.useRef<HTMLButtonElement>(null)
    const firstMonth = shiftMonth(today, 0)
    const selected = selectedDay >= today && selectedDay <= lastDay ? selectedDay : ""
    const month = browsedMonth >= firstMonth && browsedMonth <= shiftMonth(lastDay, 0) ? browsedMonth : firstMonth
    function browseMonth(next: string) {
        setBrowsedMonth(next)
        selectDay("")
    }
    const prevMonth = shiftMonth(month, -1)
    const nextMonth = shiftMonth(month, 1)
    const offset = (toDate(month).getUTCDay() + 6) % 7
    const size = toDate(shiftDay(nextMonth, -1)).getUTCDate()
    const days = new Map(dias.map(day => [day.fecha, day.turnos]))
    const appointments = [...(days.get(selected) || [])].sort((a, b) =>
        compararPorCercania(inicioTurno(selected, a.hora), inicioTurno(selected, b.hora), ahora,
            turnoEnCurso(a, selected, ahora), turnoEnCurso(b, selected, ahora)))
    const siguiente = appointments.find(turno => esProximoConfirmado(turno, inicioTurno(selected, turno.hora), ahora))
    return <div className="agenda-calendar-layout" data-day-open={Boolean(selected)}>
        <section className="agenda-calendar" aria-label="Calendario de reservas">
            <header className="agenda-calendar-head">
                <h2 aria-live="polite">{monthFormat.format(toDate(month))}</h2>
                <div className="agenda-calendar-controls">
                    <button type="button" className="agenda-today" onClick={event => { dateTrigger.current = event.currentTarget; setBrowsedMonth(firstMonth); selectDay(today) }}>Hoy</button>
                    <button type="button" aria-label="Mes anterior" disabled={prevMonth < firstMonth}
                        onClick={() => browseMonth(prevMonth)}>
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m10 3-5 5 5 5" /></svg>
                    </button>
                    <button type="button" aria-label="Mes siguiente" disabled={nextMonth > lastDay} onClick={() => browseMonth(nextMonth)}>
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m6 3 5 5-5 5" /></svg>
                    </button>
                </div>
            </header>
            <div className="agenda-calendar-grid">
                {weekdays.map(day => <span className="agenda-weekday" key={day} aria-hidden="true">{day}</span>)}
                {Array.from({ length: offset }, (_, index) => <span aria-hidden="true" key={`pad-${index}`} />)}
                {Array.from({ length: size }, (_, index) => {
                    const day = shiftDay(month, index)
                    const count = days.get(day)?.length || 0
                    const available = day >= today && day <= lastDay
                    return <button type="button" key={day} disabled={!available} aria-pressed={selected === day}
                        aria-current={day === today ? "date" : undefined}
                        aria-label={`${dateFormat.format(toDate(day))}${available ? `, ${count} ${count === 1 ? "reserva" : "reservas"}` : ""}`}
                        className="agenda-calendar-day" onClick={event => { dateTrigger.current = event.currentTarget; selectDay(day) }}>
                        <span>{index + 1}</span>
                        {count > 0 && <small aria-hidden="true">{count}<span> {count === 1 ? "reserva" : "reservas"}</span></small>}
                    </button>
                })}
            </div>
        </section>
        {selected && <section className="agenda-day-reservations" aria-labelledby="agenda-selected-day">
            <header>
                <div>
                    <h2 id="agenda-selected-day">{dateFormat.format(toDate(selected))}</h2>
                    <p aria-live="polite">{appointments.length} {appointments.length === 1 ? "reserva" : "reservas"}</p>
                </div>
                <BackButton aria-label="Cerrar reservas del día" onClick={() => { selectDay(""); dateTrigger.current?.focus({ preventScroll: true }) }} />
            </header>
            {appointments.length > 0 && <ul className="agenda-appointment-list">
                {appointments.map(turno => <ReservaRow key={turno.id} turno={turno} fecha={selected} ahora={ahora} siguiente={turno === siguiente} onClick={() => onTurnoClick(turno, selected)} />)}
            </ul>}
            {!appointments.length && <PanelEmptyState>No hay reservas para este día.</PanelEmptyState>}
        </section>}
    </div>
}

type Activity = { timestamp: number; pending: boolean } & (
    { kind: "reserva"; turno: Turno; fecha: string } |
    { kind: "suscripcion"; payment: MembershipPayment }
)

const horas24 = 24 * 60 * 60 * 1000

export function accionesTurno(turno: Turno, fecha: string, asistenciaHabilitada: boolean, ahora = Date.now()) {
    const edad = ahora - Date.parse(fecha + "T" + turno.hora.slice(0, 5) + ":00-03:00")
    if (!Number.isFinite(edad)) return { asistencia: false, cancelar: false, motivo: "No pudimos verificar el horario." }
    if (edad >= horas24) return { asistencia: false, cancelar: false, motivo: "Pasaron más de 24 horas desde el inicio del turno." }
    const cancelar = turno.estado !== "cancelado"
    const asistencia = asistenciaHabilitada && edad >= 0 && ["confirmado", "completado"].includes(turno.estado || "")
    return { asistencia, cancelar, motivo: edad < 0 ? "La asistencia se registra desde el inicio del turno." : "" }
}

function AccionesReserva({ turno, fecha, asistenciaHabilitada, ocupado, onAccion }: {
    turno: Turno; fecha: string; asistenciaHabilitada: boolean; ocupado: boolean; onAccion: (accion: "asistencia" | "completar" | "cancelar") => void
}) {
    const [abierto, setAbierto] = React.useState(false)
    const permiso = accionesTurno(turno, fecha, asistenciaHabilitada)
    const anchor = React.useRef<HTMLButtonElement>(null)
    const primeraAccion = React.useRef<HTMLButtonElement>(null)

    React.useEffect(() => {
        if (!abierto) return
        const frame = requestAnimationFrame(() => primeraAccion.current?.focus({ preventScroll: true }))
        function alPulsar(event: PointerEvent) {
            if (event.target instanceof Element && !anchor.current?.contains(event.target) && !event.target.closest(".svc-row-menu")) {
                setAbierto(false)
            }
        }
        function alPresionar(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setAbierto(false)
                anchor.current?.focus()
            }
        }
        document.addEventListener("pointerdown", alPulsar)
        document.addEventListener("keydown", alPresionar)
        return () => {
            cancelAnimationFrame(frame)
            document.removeEventListener("pointerdown", alPulsar)
            document.removeEventListener("keydown", alPresionar)
        }
    }, [abierto])

    function elegir(accion: "asistencia" | "completar" | "cancelar") {
        setAbierto(false)
        anchor.current?.focus()
        onAccion(accion)
    }

    return <div className="svc-row-menu-anchor">
        <button ref={anchor} type="button" className="svc-more-button" aria-label={"Más opciones para " + nameOf(turno)}
            aria-expanded={abierto} aria-disabled={ocupado} onClick={() => { if (!ocupado) setAbierto(value => !value) }}>•••</button>
        <AnimatePresence>{abierto && <ServiciosManager_RowMenu anchor={anchor}>
            <button ref={permiso.asistencia ? primeraAccion : undefined} type="button" disabled={!permiso.asistencia} onClick={() => elegir("asistencia")}>
                {turno.ausente ? "Quitar ausencia" : "Ausente"}
            </button>
            <button ref={permiso.asistencia ? undefined : primeraAccion} type="button" className="is-danger" disabled={!permiso.cancelar} onClick={() => elegir("cancelar")}>Cancelar turno</button>
            <button type="button" disabled={!permiso.asistencia} onClick={() => elegir("completar")}>Completo</button>
            {permiso.motivo && <span className="agenda-action-note">{permiso.motivo}</span>}
        </ServiciosManager_RowMenu>}</AnimatePresence>
    </div>
}

export function AgendaFechaFiltro({ fecha, onFecha }: { fecha: string; onFecha: (fecha: string) => void }) {
    const control = React.useRef<HTMLDetailsElement>(null)
    const boton = React.useRef<HTMLElement>(null)
    function cerrar() {
        if (control.current) control.current.open = false
        boton.current?.focus()
    }

    return <details ref={control} className="svc-sort-control agenda-date-filter" onKeyDown={event => {
        if (event.key === "Escape" && control.current?.open) { event.stopPropagation(); cerrar() }
    }}>
        <summary ref={boton} className="svc-sort-button">
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16l-6 7v5l-4 2v-7L4 5Z"/></svg>
            {fecha ? listDate.format(toDate(fecha)) : "Por fecha"}
            <svg aria-hidden="true" className="svc-sort-chevron" width="11" height="11" viewBox="0 0 12 12" fill="currentColor"><path d="m2 4 4 4 4-4"/></svg>
        </summary>
        <div className="svc-sort-menu agenda-date-options">
            <label>Buscar turnos por fecha
                <input className="panel-date-time-input" type="date" value={fecha} onChange={event => { onFecha(event.target.value); cerrar() }} />
            </label>
            {fecha && <button type="button" onClick={() => { onFecha(""); cerrar() }}>Quitar filtro</button>}
        </div>
    </details>
}

const filtrosTurnos = [
    { id: "todos", label: "Todos" },
    { id: "confirmados", label: "Confirmados" },
    { id: "ausentes", label: "Ausentes" },
    { id: "cancelados", label: "Cancelados" },
] as const

function estadoFiltro(turno: Turno) {
    if (turno.estado === "cancelado") return "cancelados"
    if (turno.ausente || turno.estado === "no_asistio") return "ausentes"
    return turno.estado === "confirmado" || turno.estado === "completado" ? "confirmados" : undefined
}

export function AgendaTurnos({ historial, onHistorial, dias, onTurnoClick, onCreateTurno, membership, includeMembership, fechaConsulta, onFechaConsulta, accion, asistenciaHabilitada, onAccion }: ReservasProps & {
    historial: boolean
    onHistorial: (abierto: boolean) => void
    onCreateTurno?: () => void
    includeMembership: boolean
    fechaConsulta: string
    onFechaConsulta: (fecha: string) => void
    accion: { id?: string; mensaje?: string; error?: boolean }
    asistenciaHabilitada: boolean
    onAccion?: (turno: Turno, fecha: string, accion: "asistencia" | "completar" | "cancelar") => void
    membership: ReturnType<typeof useAgendaMembershipPayments>
}) {
    const [filtro, setFiltro] = React.useState<(typeof filtrosTurnos)[number]["id"]>("todos")
    const [selectedPayment, selectPayment] = React.useState<MembershipPayment | null>(null)
    const ahora = useAgendaClock()
    const entries: Activity[] = [
        ...dias.flatMap(day => day.turnos.map(turno => ({
            kind: "reserva" as const, turno, fecha: day.fecha,
            timestamp: inicioTurno(day.fecha, turno.hora) || 0,
            pending: Boolean(AgendaPanel_esPendienteAprobacion(turno) || turno.reprogramacion_pendiente),
        }))),
        ...(includeMembership ? membership.payments : []).map(payment => ({
            kind: "suscripcion" as const, payment,
            timestamp: Date.parse(payment.pagado_at || payment.created_at) || 0,
            pending: payment.estado !== "cobrado",
        })),
    ]
    const entradasDeLaVista = entries.filter(entrada => {
        if (fechaConsulta || entrada.kind !== "reserva") return true
        const terminoHaceUnDia = ahora - finAgendaTurno(entrada.turno, entrada.fecha) >= horas24
        return historial === terminoHaceUnDia
    })
    const enCurso = (entrada: Activity) => entrada.kind === "reserva" && turnoEnCurso(entrada.turno, entrada.fecha, ahora)
    entradasDeLaVista.sort((a, b) => historial ? b.timestamp - a.timestamp
        : compararPorCercania(a.timestamp, b.timestamp, ahora, enCurso(a), enCurso(b)))
    const visible = filtro === "todos" ? entradasDeLaVista : entradasDeLaVista.filter(entry =>
        entry.kind === "reserva" && estadoFiltro(entry.turno) === filtro)
    const siguiente = historial ? undefined : visible.find(entrada =>
        entrada.kind === "reserva" && esProximoConfirmado(entrada.turno, entrada.timestamp, ahora))
    const loading = filtro === "todos" && includeMembership && membership.loading
    const error = filtro === "todos" && includeMembership ? membership.error : ""
    function renderEntrada(entry: Activity, mostrarFecha: boolean) {
        if (entry.kind === "reserva") {
            const { turno, fecha } = entry
            return <ReservaRow key={"reserva-" + turno.id} turno={turno} fecha={fecha} showDate={mostrarFecha} ahora={ahora} siguiente={entry === siguiente}
                onClick={() => onTurnoClick(turno, fecha)} acciones={onAccion && turno.estado !== "cancelado" && <AccionesReserva turno={turno} fecha={fecha} asistenciaHabilitada={asistenciaHabilitada} ocupado={Boolean(accion.id)} onAccion={tipo => onAccion(turno, fecha, tipo)} />} />
        }
        const { payment, timestamp, pending } = entry
        return <AgendaRow key={"suscripcion-" + payment.id}
            date={mostrarFecha && timestamp ? listDate.format(timestamp) : undefined} time={timestamp ? activityTime.format(timestamp) : undefined}
            name={payment.cliente || payment.email || "Cliente"} description={"Suscripción · " + payment.nombre}
            status={pending ? "Por confirmar" : "Cobrado"} pending={pending} amount={AgendaPanel_formatMonto(payment.importe)}
            onClick={() => selectPayment(payment)} />
    }

    const reducirMovimiento = useReducedMotion()
    const enfocarHistorial = React.useCallback((titulo: HTMLHeadingElement | null) => titulo?.focus(), [])

    return <AnimatePresence mode="wait" initial={false}>
        <motion.section key={historial ? "historial" : "recientes"} className="agenda-turn-list" aria-label="Listado de turnos"
            initial={{ opacity: 0, x: reducirMovimiento ? 0 : historial ? 16 : -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: reducirMovimiento ? 0 : historial ? 16 : -16 }}
            transition={{ duration: reducirMovimiento ? 0 : 0.16 }}>
            {historial && <header className="agenda-historial-header">
                <h2 tabIndex={-1} ref={enfocarHistorial}>Historial de turnos</h2>
            </header>}
            <div className="svc-toolbar agenda-turn-toolbar">
                <div className="svc-toolbar-filters" role="group" aria-label="Filtrar turnos por estado">
                    {filtrosTurnos.map(({ id, label }) =>
                        <button key={id} type="button" className={"svc-filter-button" + (filtro === id ? " is-active" : "")}
                            aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{label}</button>)}
                </div>
                <AgendaFechaFiltro fecha={fechaConsulta} onFecha={onFechaConsulta} />
                {historial ? <BackButton className="agenda-turn-back" onClick={() => { onFechaConsulta(""); onHistorial(false) }}
                    aria-label="Volver a los turnos recientes" />
                    : onCreateTurno && <button className="svc-create-button" type="button" onClick={onCreateTurno}>
                        Crear turno <span aria-hidden="true">+</span>
                    </button>}
            </div>
            {accion.mensaje && <p className="agenda-empty-note" role={accion.error ? "alert" : "status"}>{accion.mensaje}</p>}
            {loading && visible.length === 0 && <InlineLoading label="Cargando cobros…" />}
            {error && <p className="agenda-empty-note" role="alert">{error} <button className="svc-edit-button" type="button" onClick={membership.retry}>Reintentar</button></p>}
            {visible.length === 0 && !loading && !error &&
                <PanelEmptyState fullPage>{filtro === "todos" ? "No hay reservas ni cobros para mostrar." : "No hay turnos para el filtro seleccionado."}</PanelEmptyState>}
            {historial ? <HistorialTurnos entradas={visible} renderEntrada={renderEntrada} /> : <>
                {visible.length > 0 && <ul className="agenda-appointment-list">
                    {visible.slice(0, 10).map(entry => renderEntrada(entry, true))}
                </ul>}
                <button type="button" className="svc-edit-button agenda-ver-historial" onClick={() => onHistorial(true)}>Ver historial de turnos</button>
            </>}
            {selectedPayment && <MembershipPaymentReview payment={selectedPayment} request={membership.request}
                review={membership.review} onClose={() => selectPayment(null)} />}
        </motion.section>
    </AnimatePresence>
}


const fechaActividad = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: agendaTimeZone })

function HistorialTurnos({ entradas, renderEntrada }: {
    entradas: Activity[]
    renderEntrada: (entry: Activity, mostrarFecha: boolean) => React.ReactNode
}) {
    const grupos = new Map<string, Activity[]>()
    for (const entrada of entradas) {
        const fecha = entrada.kind === "reserva" ? entrada.fecha : fechaActividad.format(entrada.timestamp)
        const grupo = grupos.get(fecha) ?? []
        grupo.push(entrada)
        grupos.set(fecha, grupo)
    }
    const hora = (entrada: Activity) => entrada.kind === "reserva" ? entrada.turno.hora : activityTime.format(entrada.timestamp)
    return <div className="agenda-historial-dias">
        {[...grupos].sort(([a], [b]) => b.localeCompare(a)).map(([fecha, grupo]) => <section key={fecha} aria-label={dateFormat.format(toDate(fecha))}>
            <h3>{dateFormat.format(toDate(fecha))}</h3>
            <ul className="agenda-appointment-list">
                {grupo.sort((a, b) => hora(b).localeCompare(hora(a))).map(entrada => renderEntrada(entrada, false))}
            </ul>
        </section>)}
    </div>
}

export function CopiarLinkReprogramacion({ url }: { url: string }) {
    const [copiado, setCopiado] = React.useState(false)
    const [enlaceManual, setEnlaceManual] = React.useState("")

    async function copiar() {
        const enlace = new URL(url, window.location.origin).href
        try {
            await navigator.clipboard.writeText(enlace)
            setCopiado(true)
            setEnlaceManual("")
        } catch {
            setCopiado(false)
            setEnlaceManual(enlace)
        }
    }

    return <div className="agenda-copy-link">
        <button className="agenda-secondary-button agenda-quick-link" type="button" onClick={() => void copiar()}>
            Copiar link de reprogramación
        </button>
        <span role="status">{copiado ? "Link copiado." : ""}</span>
        {enlaceManual && <label>Seleccioná y copiá el link
            <input readOnly value={enlaceManual} onFocus={event => event.currentTarget.select()} />
        </label>}
    </div>
}

export function AgendaReservaDetalle({ turno, fecha, comprobante, estadoYCobro, whatsapp, onClose }: { turno: Turno; fecha: string; comprobante: Comprobante; estadoYCobro?: React.ReactNode; whatsapp?: React.ReactNode; onClose: () => void }) {
    const dialog = React.useRef<HTMLDialogElement>(null)
    const title = React.useId()
    const finishClose = useNativeDialogExit(onClose)
    React.useEffect(() => {
        if (!dialog.current?.open) dialog.current?.showModal()
    }, [])
    return <dialog className="agenda-reservation-dialog" ref={dialog} aria-labelledby={title} onClose={finishClose}
        onClick={event => {
            if (event.target !== event.currentTarget) return
            const bounds = event.currentTarget.getBoundingClientRect()
            if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close()
        }}>
        <header>
            <div><h2 id={title}>{nameOf(turno)}</h2><p>{dateFormat.format(toDate(fecha))} · {turno.hora}</p></div>
            <BackButton onClick={() => dialog.current?.close()} aria-label="Volver" autoFocus />
        </header>
        <dl className="agenda-reservation-facts">
            {turno.equipo_nombre && <div><dt>Profesional</dt><dd>{turno.equipo_nombre}</dd></div>}
            {turno.notas && <div><dt>Notas</dt><dd>{turno.notas}</dd></div>}
            <div><dt>Servicio</dt><dd>{turno.servicio || "Reserva"}</dd></div>
            {statusOf(turno) && <div><dt>Estado del turno</dt><dd>{statusOf(turno)}</dd></div>}
            {turno.metodo_pago && turno.metodo_pago !== "none" && <div><dt>Medio de pago</dt><dd>{AgendaPanel_metodoPagoLabel(turno.metodo_pago)}</dd></div>}
        </dl>
        {estadoYCobro}
        {turno.gestion_url && <CopiarLinkReprogramacion key={turno.id} url={turno.gestion_url} />}
        <ComprobantePanel etiqueta="Comprobante" turno={{ ...turno, fecha, slug: AgendaPanel_getSlug(), servicio_nombre: turno.servicio }} />
        {turno.metodo_pago === "transferencia" && turno.tiene_comprobante !== false && <div className="agenda-proof">
            <strong>Comprobante de transferencia</strong>
            {comprobante.loading && <InlineLoading label="Cargando comprobante…" />}
            {comprobante.error && <span role="status">{comprobante.error}</span>}
            {comprobante.url && <a href={comprobante.url} target="_blank" rel="noopener noreferrer">Abrir comprobante</a>}
        </div>}
        {whatsapp}
    </dialog>
}
