import { SoftRouteLoading } from "../../components/BrandPreloader"
import { bookingTheme } from "../../shared/appearance.js"
import { readableAccent } from "../../shared/readable-accent"
import * as React from "react"


// ─────────────────────────────────────────────────────────────
// ReprogramarTurno — página standalone (llega vía link del mail).
//
// FIX: alineado al contrato real del backend:
//   - GET  /reprogramar/info/:turno_id?slug=...&token=...
//   - POST /reprogramar/solicitar { turno_id, slug, token, fecha_nueva, hora_nueva }
// (antes pegaba a /turno/:id y /turnos/reprogramar-solicitud, que
// no existen, y mandaba campos con otros nombres).
//
// El backend exige "slug" en ambos llamados, así que ahora el slug
// SIEMPRE se toma del query param de la URL (?u= o ?slug=), no del
// objeto turno (que no lo trae). Asegurate de que el link del mail
// incluya ese parámetro (armarReprogramarUrl ya lo hace).
// ─────────────────────────────────────────────────────────────

const DIAS = [
    "domingo",
    "lunes",
    "martes",
    "miercoles",
    "jueves",
    "viernes",
    "sabado",
]
const padZ = (n: number) => String(n).padStart(2, "0")
const toISO = (y: number, m: number, d: number) =>
    `${y}-${padZ(m + 1)}-${padZ(d)}`

const getHoyBA = () => {
    const d = new Date(
        new Date().toLocaleString("en-US", {
            timeZone: "America/Argentina/Buenos_Aires",
        })
    )
    d.setHours(0, 0, 0, 0)
    return d
}

function getUrlParams() {
    if (typeof window === "undefined") return { id: "", token: "", slug: "", accion: null }
    const p = new URLSearchParams(window.location.search)
    return {
        id: p.get("turno_id") || p.get("id") || "",
        token: p.get("token") || p.get("gestion_token") || "",
        slug: p.get("slug") || p.get("u") || "",
        accion: p.get("accion"),
    }
}

type Estado =
    | "cargando"
    | "error"
    | "cancelado"
    | "pendiente_ya"
    | "no_disponible"
    | "form"
    | "enviado"

export default function ReprogramarTurno({ baseUrl }: { baseUrl: string }) {

    // El backend arma el link como:
    // REPROGRAMAR_URL?turno_id=...&token=...&slug=...
    const { id, token, slug, accion } = React.useMemo(getUrlParams, [])
    const hoyBA = React.useMemo(() => getHoyBA(), [])

    const [estado, setEstado] = React.useState<Estado>("cargando")
    const [puedeCancelar, setPuedeCancelar] = React.useState(false)
    const [minutosCancelacion, setMinutosCancelacion] = React.useState(1440)
    const [modo, setModo] = React.useState(accion === "cancelar" || accion === "reprogramar" ? accion : "gestionar")
    const [canceladoAhora, setCanceladoAhora] = React.useState(false)
    const [turno, setTurno] = React.useState<any>(null)
    const [errorMsg, setErrorMsg] = React.useState("")

    // Datos del negocio (para calendario)
    const [horarios, setHorarios] = React.useState<any>({})
    const [excepciones, setExcepciones] = React.useState<
        Record<string, string>
    >({})
    const [negocio, setNegocio] = React.useState<{ business_name?: string; tema?: Parameters<typeof bookingTheme>[0] } | null>(null)

    // Calendario
    const [monthOffset, setMonthOffset] = React.useState(0)
    const [diasLlenos, setDiasLlenos] = React.useState<string[]>([])
    const [diasCargando, setDiasCargando] = React.useState<string[]>([])
    const [nuevaFecha, setNuevaFecha] = React.useState("")

    // Horarios del día elegido
    const [slots, setSlots] = React.useState<any[]>([])
    const [slotsLoading, setSlotsLoading] = React.useState(false)
    const [nuevaHora, setNuevaHora] = React.useState("")

    const [submitting, setSubmitting] = React.useState(false)
    const [submitError, setSubmitError] = React.useState("")

    const accent = readableAccent(bookingTheme(negocio?.tema).acento)
    const filtrosSlots = new URLSearchParams()
    if (turno?.equipo_id) filtrosSlots.set("equipo_id", turno.equipo_id)
    if (turno?.servicio_id) filtrosSlots.set("servicio_id", turno.servicio_id)
    if (turno?.sucursal_id) filtrosSlots.set("sucursal_id", turno.sucursal_id)
    const filtroDisponibilidad = filtrosSlots.toString()

    // ── 1) Cargar turno + negocio ──────────────────────────────
    React.useEffect(() => {
        if (!id || !token || !slug) {
            setErrorMsg("Este link de reprogramación no es válido.")
            setEstado("error")
            return
        }

        const cargar = async () => {
            try {
                const res = await fetch(
                    `${baseUrl}/reprogramar/info/${id}?slug=${encodeURIComponent(
                        slug
                    )}&token=${encodeURIComponent(token)}`
                )
                const data = await res.json()
                if (!data.success || !data.turno) {
                    setErrorMsg(
                        data.error ||
                            "No encontramos este turno, o el link venció."
                    )
                    setEstado("error")
                    return
                }

                setTurno(data.turno)
                setPuedeCancelar(data.puede_cancelar === true)
                setMinutosCancelacion(Number(data.anticipacion_cancelacion_minutos) || 1440)

                if (data.turno.estado === "cancelado") {
                    setEstado("cancelado")
                    return
                }
                if (data.solicitud_pendiente) {
                    setEstado("pendiente_ya")
                    return
                }
                if (!data.puede_reprogramar) {
                    setErrorMsg(
                        "Este turno ya no se puede reprogramar (pasó la fecha o cambió de estado)."
                    )
                    setEstado("no_disponible")
                    return
                }

                const equipo = data.turno.equipo_id ? "?equipo_id=" + encodeURIComponent(data.turno.equipo_id) : ""
                const resNeg = await fetch(`${baseUrl}/negocio/${slug}${equipo}`)
                const dataNeg = await resNeg.json()
                if (dataNeg.success && dataNeg.negocio) {
                    setHorarios(dataNeg.negocio.horarios || {})
                    setNegocio(dataNeg.negocio)
                    const excMap: Record<string, string> = {}
                    ;(dataNeg.negocio.excepciones || []).forEach((e: any) => {
                        if (typeof e === "string") excMap[e] = "block"
                        else if (e?.fecha) excMap[e.fecha] = e.type || "block"
                    })
                    setExcepciones(excMap)
                }

                setEstado("form")
            } catch (e) {
                setErrorMsg("Error al conectar con el servidor.")
                setEstado("error")
            }
        }

        cargar()
    }, [baseUrl, id, token, slug])

    // ── 2) Precalcular días llenos del mes visible ─────────────
    React.useEffect(() => {
        if (estado !== "form" || modo !== "reprogramar" || nuevaFecha) return
        if (!slug || Object.keys(horarios).length === 0) return
        const controller = new AbortController()

        const displayDate = new Date(
            hoyBA.getFullYear(),
            hoyBA.getMonth() + monthOffset,
            1
        )
        const year = displayDate.getFullYear()
        const month = displayDate.getMonth()
        const daysInMonth = new Date(year, month + 1, 0).getDate()

        const candidatos: string[] = []
        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj = new Date(year, month, d)
            dateObj.setHours(0, 0, 0, 0)
            if (dateObj < hoyBA) continue
            const iso = toISO(year, month, d)
            const excType = excepciones[iso]
            if (excType === "block") continue
            const diaNombre = DIAS[dateObj.getDay()]
            if (excType !== "custom" && !horarios[diaNombre]?.activo) continue
            candidatos.push(iso)
        }

        setDiasCargando(candidatos)
        setDiasLlenos([])

        const chunks: string[][] = []
        for (let i = 0; i < candidatos.length; i += 10)
            chunks.push(candidatos.slice(i, i + 10))
        const llenos: string[] = []

        const procesarChunk = async (chunk: string[]) => {
            await Promise.all(
                chunk.map(async (fecha) => {
                    try {
                        const res = await fetch(
                            `${baseUrl}/slots-disponibles/${slug}?fecha=${fecha}&${filtroDisponibilidad}`,
                            { signal: controller.signal }
                        )
                        const data = await res.json()
                        if (data.success) {
                            const hayDisponibles = (data.slots || []).some(
                                (s: any) => !s.lleno && s.disponibles > 0
                            )
                            if (!hayDisponibles) llenos.push(fecha)
                        }
                    } catch {}
                })
            )
        }

        const run = async () => {
            for (const chunk of chunks) {
                if (controller.signal.aborted) return
                await procesarChunk(chunk)
            }
            if (controller.signal.aborted) return
            setDiasLlenos([...llenos])
            setDiasCargando([])
        }
        void run()
        return () => controller.abort()
    }, [baseUrl, estado, excepciones, horarios, hoyBA, modo, monthOffset, nuevaFecha, slug, filtroDisponibilidad])

    // ── 3) Fetch horarios del día elegido ──────────────────────
    React.useEffect(() => {
        if (!nuevaFecha || estado !== "form" || modo !== "reprogramar") {
            setSlots([])
            return
        }
        const controller = new AbortController()
        const fetchSlots = async () => {
            setSlotsLoading(true)
            setNuevaHora("")
            try {
                const url = `${baseUrl}/slots-disponibles/${slug}?fecha=${nuevaFecha}&${filtroDisponibilidad}`
                const res = await fetch(url, { signal: controller.signal })
                const data = await res.json()
                if (!controller.signal.aborted) setSlots(data.success ? data.slots || [] : [])
            } catch {
                if (!controller.signal.aborted) setSlots([])
            } finally {
                if (!controller.signal.aborted) setSlotsLoading(false)
            }
        }
        void fetchSlots()
        return () => controller.abort()
    }, [baseUrl, estado, modo, nuevaFecha, slug, filtroDisponibilidad])

    const slotsDisponibles = React.useMemo(
        () => slots.filter((s) => !s.lleno && s.disponibles > 0),
        [slots]
    )

    const handleSubmit = async () => {
        if (!nuevaFecha || !nuevaHora || submitting) return
        setSubmitting(true)
        setSubmitError("")
        try {
            const res = await fetch(`${baseUrl}/reprogramar/solicitar`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    turno_id: id,
                    slug,
                    token,
                    fecha_nueva: nuevaFecha,
                    hora_nueva: nuevaHora,
                }),
            })
            const data = await res.json()
            if (data.success) {
                setEstado("enviado")
            } else {
                setSubmitError(data.error || "No se pudo enviar la solicitud.")
            }
        } catch (e) {
            setSubmitError("Error al conectar con el servidor.")
        } finally {
            setSubmitting(false)
        }
    }

    const abrirCancelacion = () => {
        setSubmitError("")
        setModo("cancelar")
    }

    const cancelarTurno = async () => {
        setSubmitting(true)
        setSubmitError("")
        try {
            const res = await fetch(`${baseUrl}/reprogramar/cancelar`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ turno_id: id, slug, token }),
            })
            const data = await res.json()
            if (!res.ok || !data.success) {
                setSubmitError(data.error || "No pudimos cancelar el turno.")
                return
            }
            setCanceladoAhora(true)
            setEstado("cancelado")
        } catch {
            setSubmitError("Error al conectar con el servidor.")
        } finally {
            setSubmitting(false)
        }
    }

    const unidad = minutosCancelacion % 1440 === 0 ? "day" : minutosCancelacion % 60 === 0 ? "hour" : "minute"
    const plazo = new Intl.NumberFormat("es-AR", { style: "unit", unit: unidad, unitDisplay: "long" })
        .format(minutosCancelacion / (unidad === "day" ? 1440 : unidad === "hour" ? 60 : 1))
    function contenido() {
        if (estado === "error") return <Status title="No pudimos abrir tu turno" text={errorMsg} />
        if (estado === "cancelado") return <Status title="Turno cancelado" text={canceladoAhora
            ? "Si pagaste una seña, consultá las condiciones de devolución del negocio."
            : "Este turno ya estaba cancelado."} />
        if (estado === "enviado") return <Status title="Solicitud enviada" text={turno?.estado === "pendiente" ? "El negocio te confirmará el cambio y tu reserva sigue pendiente de confirmación." : "El negocio te confirmará el cambio. Hasta entonces, tu turno actual sigue vigente."}>
            <p className="rs-choice">{formatDate(nuevaFecha)} · {nuevaHora} h</p>
        </Status>

        if (modo === "cancelar" && turno) return <>
            <Status title="Cancelar turno" text={puedeCancelar
                ? "Si pagaste una seña, la devolución depende de las condiciones del negocio."
                : `El plazo para cancelar es de ${plazo} antes del turno. Contactá al negocio para pedir una cancelación.`} />
            {submitError && <p role="alert" className="rs-error">{submitError}</p>}
            <div className="rs-actions">
                <button type="button" className="rs-button rs-outline" disabled={submitting}
                    onClick={() => { setSubmitError(""); setModo("gestionar") }}>Mantener mi turno</button>
                {puedeCancelar && <button type="button" className="rs-button rs-danger" disabled={submitting} onClick={cancelarTurno}>
                    {submitting ? "Cancelando…" : "Confirmar cancelación"}
                </button>}
            </div>
        </>

        if (estado === "pendiente_ya") return <>
            <Status title="Reprogramación pendiente" text={turno?.estado === "pendiente" ? "El negocio todavía tiene que confirmar el cambio y tu reserva." : "El negocio todavía tiene que confirmar el cambio. Tu turno actual sigue vigente."} />
            {puedeCancelar && <button type="button" className="rs-button rs-outline" onClick={abrirCancelacion}>Cancelar turno</button>}
        </>
        if (estado === "no_disponible") return <Status title="El turno ya no se puede reprogramar" text={errorMsg} />
        if (modo === "gestionar") return <>
            <Status title="Gestioná tu turno" text="Podés pedir un cambio de horario o revisar si todavía estás a tiempo de cancelarlo." />
            <div className="rs-actions">
                <button type="button" className="rs-button rs-outline" onClick={abrirCancelacion}>Cancelar turno</button>
                <button type="button" className="rs-button rs-primary" onClick={() => setModo("reprogramar")}>Reprogramar turno</button>
            </div>
        </>

        if (nuevaFecha) return <>
            <p className="rs-step">Paso 2 de 2</p>
            <h1>Elegí un horario</h1>
            <div className="rs-date-selection">
                <p className="rs-description">{formatDate(nuevaFecha)}</p>
                <button type="button" className="rs-change-date" disabled={submitting} onClick={() => {
                    setNuevaFecha("")
                    setNuevaHora("")
                    setSubmitError("")
                }}>Cambiar fecha</button>
            </div>
            <section className="rs-times" aria-label="Horarios disponibles">
                {slotsLoading ? <p role="status">Buscando horarios…</p>
                    : slotsDisponibles.length === 0 ? <p role="status">No hay horarios libres ese día. Probá otra fecha.</p>
                    : <div className="rs-slots">
                        {slotsDisponibles.map(slot => <button type="button" key={slot.hora} className="rs-slot" disabled={submitting}
                            aria-pressed={nuevaHora === slot.hora} onClick={() => { setSubmitError(""); setNuevaHora(slot.hora) }}>
                            {slot.hora}
                        </button>)}
                    </div>}
            </section>
            {submitError && <p role="alert" className="rs-error">{submitError}</p>}
            <button type="button" className="rs-button rs-primary rs-submit" onClick={handleSubmit}
                disabled={!nuevaHora || slotsLoading || submitting}>
                {submitting ? "Enviando…" : "Solicitar reprogramación"}
            </button>
        </>

        const displayDate = new Date(hoyBA.getFullYear(), hoyBA.getMonth() + monthOffset, 1)
        const year = displayDate.getFullYear()
        const month = displayDate.getMonth()
        const daysInMonth = new Date(year, month + 1, 0).getDate()
        const firstWeekday = (displayDate.getDay() + 6) % 7
        const monthLabel = displayDate.toLocaleString("es-AR", { month: "long", year: "numeric" })

        return <>
            <p className="rs-step">Paso 1 de 2</p>
            <h1>Elegí una fecha</h1>
            <p className="rs-description">Seleccioná el día al que querés mover tu turno.</p>
            <section className="rs-calendar" aria-label="Elegí una fecha">
                <div className="rs-month">
                    <button type="button" className="rs-nav" aria-label="Mes anterior" disabled={monthOffset <= 0 || submitting}
                        onClick={() => setMonthOffset(monthOffset - 1)}>‹</button>
                    <h2 aria-live="polite">{monthLabel}</h2>
                    <button type="button" className="rs-nav" aria-label="Mes siguiente" disabled={submitting}
                        onClick={() => setMonthOffset(monthOffset + 1)}>›</button>
                </div>
                <div className="rs-grid" aria-hidden="true">
                    {["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].map(day => <span key={day}>{day}</span>)}
                </div>
                <div className="rs-grid rs-days" key={monthLabel}>
                    {Array.from({ length: firstWeekday }, (_, index) => <span key={index} />)}
                    {Array.from({ length: daysInMonth }, (_, index) => {
                        const date = new Date(year, month, index + 1)
                        const iso = toISO(year, month, index + 1)
                        const excepcion = excepciones[iso]
                        const habilitado = excepcion === "custom" || horarios[DIAS[date.getDay()]]?.activo
                        const checking = diasCargando.includes(iso)
                        return <button type="button" className="rs-day" key={iso}
                            aria-label={formatDate(iso)} aria-pressed={iso === nuevaFecha} aria-busy={checking}
                            disabled={submitting || date < hoyBA || excepcion === "block" || !habilitado || diasLlenos.includes(iso)}
                            onClick={() => {
                                if (iso === nuevaFecha) return
                                setNuevaHora("")
                                setSubmitError("")
                                setSlotsLoading(true)
                                setNuevaFecha(iso)
                            }}>{index + 1}</button>
                    })}
                </div>
            </section>
        </>
    }

    if (estado === "cargando") return <SoftRouteLoading />

    return (
        <div className="rs-layout" data-with-turno={Boolean(turno)} style={{ "--rs-accent": accent } as React.CSSProperties}>
            {turno && <aside className="rs-current">
                <div className="rs-current-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3.5" y="5.5" width="17" height="15" rx="3" />
                        <path d="M8 3.5v4m8-4v4M3.5 10.5h17m-11 5 1.5 1.5 3.5-3.5" />
                    </svg>
                </div>
                <p className="rs-current-label">{estado === "cancelado" ? "Turno cancelado" : turno.estado === "pendiente" ? "Turno pendiente de confirmación" : turno.estado === "confirmado" ? "Turno actual" : "Detalle del turno"}</p>
                <h2>{turno.servicio || "Tu reserva"}</h2>
                {negocio?.business_name && <p>{negocio.business_name}</p>}
                <p className="rs-current-date">{formatDate(turno.fecha)} · {turno.hora} h</p>
            </aside>}
            <div className="rs-card" key={`${estado}-${modo}-${Boolean(nuevaFecha)}`}>
                {contenido()}
            </div>
        </div>
    )
}

const formatter = new Intl.DateTimeFormat("es-AR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
})

function formatDate(value: string) {
    const date = new Date(`${value}T12:00:00Z`)
    return Number.isNaN(date.getTime()) ? value : formatter.format(date)
}

function Status({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
    return <>
        <h1>{title}</h1>
        <p className="rs-description">{text}</p>
        {children}
    </>
}
