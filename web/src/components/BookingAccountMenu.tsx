import { InlineLoading } from "./LoadingRunner"
import React from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import BackButton from "./BackButton"
import TicketIcon from "./TicketIcon"
import editIcon from "./ant-design_edit-filled.svg"
import rescheduleArrow from "./boxicons_arrow-down-right-stroke-filled.svg"
import "./BookingAccountMenu.css"

type Profile = { nombre_persona?: string; apellido?: string; email?: string; telefono?: string }
type Field = "nombre_persona" | "apellido" | "telefono"
type Reservation = { id: string; servicio: string; negocio: string; fecha: string; hora: string; estado: string; actual: boolean; pendiente_confirmacion?: boolean; imagen?: string; reprogramar?: string }
type Subscription = { id: string; tickets: number }
type History = { reservas: Reservation[]; suscripciones: Subscription[]; hay_mas: boolean }

const labels = { nombre_persona: "Nombre", apellido: "Apellido", email: "Correo electrónico", telefono: "Teléfono" }
const fields = ["nombre_persona", "apellido", "email", "telefono"] as const
const relativeDay = new Intl.RelativeTimeFormat("es-AR", { numeric: "auto", style: "short" })

const pendingReservation = (booking: Reservation) => booking.estado === "pendiente" &&
    (booking.pendiente_confirmacion ?? booking.actual)
const currentReservation = (booking: Reservation) => booking.estado === "confirmado" && booking.actual
const sortByDate = (a: Reservation, b: Reservation) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora)

function timeLabel(booking: Reservation) {
    if (currentReservation(booking) || pendingReservation(booking)) return `${booking.fecha.split("-").reverse().join("/")} · ${booking.hora.slice(0, 5)} hs`
    if (booking.estado === "cancelado") return "Cancelada"
    const date = Date.parse(`${booking.fecha}T12:00:00-03:00`)
    if (!Number.isFinite(date)) return ""
    const days = Math.round((date - Date.now()) / 86400000)
    if (Math.abs(days) >= 30) return relativeDay.format(Math.round(days / 30), "month")
    if (Math.abs(days) >= 7) return relativeDay.format(Math.round(days / 7), "week")
    return relativeDay.format(days, "day")
}

function bookingActionUrl(link: string, action: "cancelar" | "reprogramar") {
    const url = new URL(link, window.location.origin)
    url.searchParams.set("accion", action)
    return url.href
}

export default function BookingAccountMenu({ api, slug, token, name, accent, onClose, onLogout, onProfileChange }: {
    api: string; slug?: string; token: string; name: string; accent: string;
    onClose: () => void; onLogout: () => void; onProfileChange: (profile: Profile) => void
}) {
    const reduceMotion = useReducedMotion()
    const editedField = React.useRef<Field | null>(null)
    const dialog = React.useRef<HTMLDialogElement>(null)
    const [profile, setProfile] = React.useState<Profile | null>(null)
    const [profileError, setProfileError] = React.useState("")
    const [history, setHistory] = React.useState<History | null>(null)
    const [historyError, setHistoryError] = React.useState("")
    const [page, setPage] = React.useState(0)
    const [expanded, setExpanded] = React.useState(false)
    const [loadingMore, setLoadingMore] = React.useState(false)
    const [edit, setEdit] = React.useState<Field | null>(null)
    const [value, setValue] = React.useState("")
    const [editError, setEditError] = React.useState("")
    const [saving, setSaving] = React.useState(false)
    const [retry, setRetry] = React.useState(0)
    const [closing, setClosing] = React.useState<"close" | "logout" | null>(null)
    React.useEffect(() => {
        if (!closing) return
        const timer = window.setTimeout(closing === "logout" ? onLogout : onClose, 180)
        return () => window.clearTimeout(timer)
    }, [closing, onClose, onLogout])
    const close = () => setClosing(current => current || "close")
    const inSubsection = Boolean(edit || expanded)
    const goBack = () => {
        if (saving) return
        if (inSubsection) {
            setEdit(null)
            setExpanded(false)
            return
        }
        close()
    }
    const titleId = React.useId()

    const request = React.useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
        const res = await fetch(api + path, {
            ...init, cache: "no-store",
            headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
        })
        const data = await res.json()
        if (!res.ok || !data.success) throw new Error(data.error || "No pudimos cargar tus datos.")
        return data
    }, [api, token])
    const historyPath = (index: number) => `/browse/mi-cuenta/turnos?page=${index}&slug=${encodeURIComponent(slug || "")}`

    React.useEffect(() => {
        if (dialog.current && !dialog.current.open) dialog.current.showModal()
    }, [])
    React.useEffect(() => {
        const controller = new AbortController()
        setProfileError("")
        setHistoryError("")
        request<{ perfil: Profile }>("/browse/identidad", { signal: controller.signal })
            .then(result => { if (!controller.signal.aborted) setProfile(result.perfil) })
            .catch(error => { if (!controller.signal.aborted) setProfileError(error.message) })
        request<History>(historyPath(0), { signal: controller.signal })
            .then(result => { if (!controller.signal.aborted) { setHistory(result); setPage(0) } })
            .catch(error => { if (!controller.signal.aborted) setHistoryError(error.message) })
        return () => controller.abort()
    }, [request, slug, retry])

    async function loadMore() {
        setLoadingMore(true)
        setHistoryError("")
        try {
            const next = await request<History>(historyPath(page + 1))
            setHistory(current => current && {
                ...current, hay_mas: next.hay_mas,
                reservas: [...current.reservas, ...next.reservas.filter(row => !current.reservas.some(item => item.id === row.id))],
            })
            setPage(page + 1)
        } catch (error) {
            setHistoryError(error instanceof Error ? error.message : "No pudimos cargar más reservas.")
        } finally {
            setLoadingMore(false)
        }
    }

    async function saveField(event: React.FormEvent) {
        event.preventDefault()
        if (!edit || saving) return
        setSaving(true)
        setEditError("")
        try {
            const result = await request<{ valor: string }>("/browse/mi-cuenta/datos", {
                method: "PATCH", body: JSON.stringify({ campo: edit, valor: value }),
            })
            const next = { ...profile, [edit]: result.valor }
            setProfile(next)
            onProfileChange(next)
            setEdit(null)
        } catch (error) {
            setEditError(error instanceof Error ? error.message : "No pudimos guardar el cambio.")
        } finally {
            setSaving(false)
        }
    }

    const fullName = [profile?.nombre_persona, profile?.apellido].filter(Boolean).join(" ") || name
    const currentReservations = (history?.reservas || []).filter(currentReservation).sort(sortByDate)
    const pendingReservations = (history?.reservas || []).filter(pendingReservation).sort(sortByDate)
    const previousReservations = (history?.reservas || []).filter(row => !currentReservation(row) && !pendingReservation(row))
    const reservations = expanded ? previousReservations : previousReservations.slice(0, 4)
    const displayValue = (key: typeof fields[number]) => {
        const field = profile?.[key] || ""
        return key === "telefono" && field && !field.startsWith("+") ? "+" + field : field
    }

    const reservationRow = (row: Reservation) => <li key={row.id}>
        {row.imagen ? <img alt="" src={row.imagen} loading="lazy" /> : <span className="bam-thumb" aria-hidden="true">{row.servicio.charAt(0)}</span>}
        <div className="bam-reservation-name"><strong>{row.servicio}</strong><span>en {row.negocio}</span>
            <time dateTime={row.fecha}>{timeLabel(row)}</time>
            {row.estado === "pendiente" && <span className="bam-pending-status">{pendingReservation(row) ? "Esperando confirmación" : "No confirmado"}</span>}
        </div>
        {row.reprogramar && <div className="bam-reservation-actions">
            <a className="bam-cancel" href={bookingActionUrl(row.reprogramar, "cancelar")} referrerPolicy="no-referrer">Cancelar turno</a>
            <a className="bam-reschedule" href={bookingActionUrl(row.reprogramar, "reprogramar")} referrerPolicy="no-referrer">Reprogramar <img src={rescheduleArrow} alt="" width="12" height="12" /></a>
        </div>}
    </li>

    return <dialog ref={dialog} className="booking-account-menu" data-closing={Boolean(closing)} aria-labelledby={titleId}
        style={{ "--bam-accent": accent } as React.CSSProperties}
        onCancel={event => { event.preventDefault(); goBack() }}
        onClick={event => {
            if (event.target !== event.currentTarget) return
            const panel = event.currentTarget.getBoundingClientRect()
            if (event.clientX < panel.left || event.clientX > panel.right || event.clientY < panel.top || event.clientY > panel.bottom) goBack()
        }}>
        <header className="bam-header">
            <span className="bam-avatar" aria-hidden="true">{Array.from(fullName)[0]?.toLocaleUpperCase("es") || "U"}</span>
            <div className="bam-identity"><h2 id={titleId}>{fullName}</h2>{profile?.email && <p>{profile.email}</p>}</div>
            <BackButton aria-label={inSubsection ? "Volver al menú de cuenta" : "Cerrar menú de cuenta"} onClick={goBack} disabled={saving} />
        </header>
        <AnimatePresence mode="wait">
        {edit ? <motion.div key={edit} className="bam-editor"
            initial={reduceMotion ? false : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, x: 24 }} transition={{ duration: reduceMotion ? 0 : .2 }}>
            <h3>Editar {labels[edit].toLowerCase()}</h3>
            <form className="bam-edit" onSubmit={saveField}>
                <label>{labels[edit]}<input autoFocus required maxLength={edit === "telefono" ? 24 : 80}
                    type={edit === "telefono" ? "tel" : "text"} value={value} onChange={event => setValue(event.target.value)} /></label>
                {editError && <p role="alert">{editError}</p>}
                <div><button type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button></div>
            </form>
        </motion.div> : <motion.div key="cuenta" className="bam-body"
            initial={false} animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, x: -16 }} transition={{ duration: reduceMotion ? 0 : .16 }}>
            {!!currentReservations.length && <section aria-label="Turnos actuales">
                <div className="bam-title"><h3>{currentReservations.length === 1 ? "Turno actual" : "Turnos actuales"}</h3></div>
                <ul className="bam-reservations">{currentReservations.map(reservationRow)}</ul>
            </section>}
            {!!pendingReservations.length && <section aria-label="Turnos pendientes de confirmación">
                <div className="bam-title"><h3>{pendingReservations.length === 1 ? "Turno pendiente" : "Turnos pendientes"}</h3></div>
                <p className="bam-pending-explanation">El negocio todavía tiene que confirmar {pendingReservations.length === 1 ? "esta solicitud" : "estas solicitudes"}.</p>
                <ul className="bam-reservations bam-pending-reservations">{pendingReservations.map(reservationRow)}</ul>
            </section>}
            {!!history?.suscripciones.length && <section className="bam-subscriptions" aria-label="Tu suscripción">
                {history.suscripciones.map((plan, index) => <div key={plan.id}>
                    {index === 0 && <h3>Tu suscripción</h3>}
                    <div className="bam-tickets"><span>Tickets</span><strong>{plan.tickets} <TicketIcon className="bam-ticket-icon" /></strong></div>
                </div>)}
            </section>}
            <section aria-label="Tus últimas reservas">
                <div className="bam-title"><h3>{expanded ? "Tus reservas" : "Tus últimas reservas"}</h3>
                    {!!history?.reservas.length && !expanded && (previousReservations.length > 4 || history.hay_mas) && <button type="button" className="bam-text-button" onClick={() => setExpanded(true)}>Ver todas</button>}
                </div>
                {historyError ? <p role="alert">{historyError} <button type="button" className="bam-text-button" onClick={() => setRetry(x => x + 1)}>Reintentar</button></p>
                    : !history ? <InlineLoading label="Cargando tus reservas…" /> : !reservations.length && <p>{(currentReservations.length || pendingReservations.length) ? "Todavía no tenés reservas anteriores." : "Todavía no tenés reservas en tu cuenta."}</p>}
                <ul className="bam-reservations">{reservations.map(reservationRow)}</ul>
                {expanded && history?.hay_mas && <button type="button" className="bam-text-button" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? <InlineLoading label="Cargando más reservas…" /> : "Ver más reservas"}</button>}
            </section>
            <section aria-label="Tus datos">
                <h3 className="bam-data-title">Tus datos</h3>
                {profileError ? <p role="alert">{profileError} <button type="button" className="bam-text-button" onClick={() => setRetry(x => x + 1)}>Reintentar</button></p> :
                    !profile ? <InlineLoading label="Cargando tus datos…" /> :
                    <div className="bam-fields">{fields.map(key => <div key={key}>
                        <span>{labels[key]}</span>
                        {key === "email" ? <span className="bam-field" title={displayValue(key)}>{displayValue(key)}</span> :
                            <button type="button" className="bam-field" aria-label={`Editar ${labels[key].toLowerCase()}`}
                                ref={button => { if (button && editedField.current === key) { button.focus(); editedField.current = null } }}
                                onClick={() => { editedField.current = key; setEdit(key); setValue(displayValue(key)); setEditError("") }}>
                                <span>{displayValue(key) || "Completar"}</span><img src={editIcon} width="16" height="16" alt="" />
                            </button>}
                    </div>)}</div>}
            </section>
        </motion.div>}
        </AnimatePresence>
        {!edit && <footer className="bam-footer">
            <button type="button" className="bam-logout" disabled={Boolean(closing)} onClick={() => setClosing(current => current || "logout")}>Cerrar sesión</button>
        </footer>}
    </dialog>
}
