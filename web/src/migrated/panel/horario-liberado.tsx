import * as React from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { appConfig } from "../../config"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import "./horario-liberado.css"

export type HorarioDisponible = {
    id: string
    fecha: string
    hora: string
    duracion: number
    servicio_id: string
    servicio: string
    equipo_id: string
    profesional: string
    sucursal_id: string | null
    liberado_at: string
    vence_at: string
    oferta_id: string | null
}

const zona = "America/Argentina/Buenos_Aires"
const fechaLocal = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" })
const fechaVisible = new Intl.DateTimeFormat("es-AR", { timeZone: zona, weekday: "long", day: "numeric", month: "long" })

function tiempoRestante(ms: number) {
    const minutos = Math.max(1, Math.ceil(ms / 60000))
    const horas = Math.floor(minutos / 60)
    const dias = Math.floor(horas / 24)
    if (dias) return dias + (dias === 1 ? " día" : " días") + (horas % 24 ? " y " + horas % 24 + " h" : "")
    if (horas) return horas + " h" + (minutos % 60 ? " " + minutos % 60 + " min" : "")
    return minutos + " min"
}

export default function HorarioLiberado({ api, onDescuento }: { api: string; onDescuento?: (ofertaId: string) => void }) {
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()
    const [horario, setHorario] = React.useState<HorarioDisponible | null>(null)
    const [ahora, setAhora] = React.useState(Date.now)
    const [mensaje, setMensaje] = React.useState("")
    const [linkVisible, setLinkVisible] = React.useState(false)
    const ajuste = React.useRef(0)
    const reducido = useReducedMotion()

    React.useEffect(() => {
        setHorario(null)
        ajuste.current = 0
        if (!slug || !token) return
        const controller = new AbortController()
        let consultando = false
        const consultar = async () => {
            if (document.hidden || consultando) return
            consultando = true
            try {
                const url = api.replace(/\/+$/, "") + "/admin/horarios-liberados/" + encodeURIComponent(slug)
                const res = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal })
                if (!res.ok) return
                const datos = await res.json()
                if (controller.signal.aborted || !datos.success) return
                ajuste.current = Number.isFinite(datos.ahora) ? datos.ahora - Date.now() : 0
                setAhora(Date.now() + ajuste.current)
                setHorario(datos.horario)
            } catch {
                // A transient read failure should not erase an otherwise active card.
            } finally {
                consultando = false
            }
        }
        void consultar()
        const refresh = window.setInterval(consultar, 20_000)
        document.addEventListener("visibilitychange", consultar)
        window.addEventListener("focus", consultar)
        window.addEventListener("turno_actualizado", consultar)
        window.addEventListener("turno_cancelado", consultar)
        return () => {
            controller.abort()
            window.clearInterval(refresh)
            document.removeEventListener("visibilitychange", consultar)
            window.removeEventListener("focus", consultar)
            window.removeEventListener("turno_actualizado", consultar)
            window.removeEventListener("turno_cancelado", consultar)
        }
    }, [api, slug, token])

    const horarioId = horario?.id
    React.useEffect(() => { setMensaje(""); setLinkVisible(false) }, [horarioId])
    React.useEffect(() => {
        if (!horarioId) return
        const tick = window.setInterval(() => setAhora(Date.now() + ajuste.current), 1000)
        return () => window.clearInterval(tick)
    }, [horarioId])

    const vence = Date.parse(horario?.vence_at || "")
    const restante = vence - ahora
    const tiempo = tiempoRestante(restante)
    const singular = tiempo === "1 min" || tiempo === "1 h" || tiempo === "1 día"
    const total = vence - Date.parse(horario?.liberado_at || "")
    const visible = horario && restante > 0
    const porcentaje = total > 0 ? Math.max(0, Math.min(100, restante * 100 / total)) : 0
    const link = horario ? new URL("/agenda/" + encodeURIComponent(slug), appConfig.siteUrl) : null
    if (link && horario) {
        for (const key of ["servicio_id", "equipo_id", "fecha", "hora"] as const) link.searchParams.set(key, horario[key])
        if (horario.sucursal_id) link.searchParams.set("sucursal_id", horario.sucursal_id)
        link.searchParams.set("horario_liberado", "1")
    }

    async function compartir() {
        if (!link || !visible) return
        try {
            if (navigator.share) {
                await navigator.share({ title: "Horario disponible en Turnits", url: link.href })
                return
            }
        } catch (error) {
            if (error instanceof Error && error.name === "AbortError") return
        }
        try {
            await navigator.clipboard.writeText(link.href)
            setMensaje("Link copiado.")
        } catch {
            setLinkVisible(true)
        }
    }

    return <AnimatePresence mode="wait">
        {visible && <motion.div key={horario.id} className="horario-liberado-contenedor"
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }} transition={{ duration: reducido ? 0 : .22 }}>
            <section className="horario-liberado" aria-labelledby="horario-liberado-titulo">
                <h2 id="horario-liberado-titulo">Se liberó un horario</h2>
                <p className="horario-liberado-cuenta">{singular ? "Queda" : "Quedan"} <strong>{tiempo}</strong> para reservar</p>
                <div className="horario-liberado-barra" aria-hidden="true"><span style={{ width: porcentaje + "%" }} /></div>
                <p className="horario-liberado-fecha">{horario.fecha === fechaLocal.format(ahora) ? "Hoy" : fechaVisible.format(new Date(horario.fecha + "T12:00:00-03:00"))}</p>
                <strong className="horario-liberado-hora">{horario.hora}</strong>
                <p className="horario-liberado-detalle">{[horario.servicio, horario.duracion + " min", horario.profesional && "Con " + horario.profesional].filter(Boolean).join(" · ")}</p>
                <button className="horario-liberado-compartir" type="button" onClick={() => void compartir()}>Compartir horario</button>
                {horario.oferta_id && onDescuento && <button className="horario-liberado-descuento" type="button" onClick={() => { if (horario.oferta_id) onDescuento(horario.oferta_id) }}>Descuentos de último momento</button>}
                {mensaje && <p className="horario-liberado-mensaje" role="status">{mensaje}</p>}
                {linkVisible && link && <input className="horario-liberado-link" aria-label="Link del horario" readOnly value={link.href} onFocus={event => event.currentTarget.select()} />}
            </section>
        </motion.div>}
    </AnimatePresence>
}
