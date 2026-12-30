import * as React from "react"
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
    profesional: string | null
    sucursal_id: string | null
    liberado_at: string
    vence_at: string
    oferta_id: string | null
    oferta_cierre_at: string | null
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

export function useHorarioLiberado(api: string, habilitado: boolean) {
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()
    const [horario, setHorario] = React.useState<HorarioDisponible | null>(null)
    const [ahora, setAhora] = React.useState(Date.now)
    const ajuste = React.useRef(0)

    React.useEffect(() => {
        setHorario(null)
        ajuste.current = 0
        if (!habilitado || !slug || !token) return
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
    }, [api, slug, token, habilitado])

    const horarioId = horario?.id
    React.useEffect(() => {
        if (!horarioId) return
        const tick = window.setInterval(() => setAhora(Date.now() + ajuste.current), 1000)
        return () => window.clearInterval(tick)
    }, [horarioId])

    const visible = habilitado && horario && Date.parse(horario.vence_at) > ahora
    return { horario: visible ? horario : null, ahora }
}

export function HorarioLiberado({ horario, ahora, onDescuento }: {
    horario: HorarioDisponible; ahora: number; onDescuento?: (ofertaId: string) => void
}) {
    const slug = MenuFooter_getSlug()
    const [mensaje, setMensaje] = React.useState("")
    const [textoParaCopiar, setTextoParaCopiar] = React.useState("")
    React.useEffect(() => { setMensaje(""); setTextoParaCopiar("") }, [horario.id])
    const vence = Date.parse(horario.vence_at)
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

    const dia = horario?.fecha === fechaLocal.format(ahora) ? "hoy" : horario ?
        "el " + fechaVisible.format(new Date(horario.fecha + "T12:00:00-03:00")) : ""
    const texto = horario ? "Se liberó un horario para " + horario.servicio + " " + dia + " a las " + horario.hora +
        (horario.profesional ? " con " + horario.profesional : "") + ". Reservá acá:" : ""
    const mensajeCompleto = link ? texto + "\n" + link.href : ""
    const whatsapp = "https://wa.me/?text=" + encodeURIComponent(mensajeCompleto)
    const minutosOferta = (Date.parse(horario?.oferta_cierre_at || "") - ahora) / 60000
    const ofertaCompartible = link && horario?.oferta_id && minutosOferta > 0 && minutosOferta <= 30
    const linkDescuento = ofertaCompartible ? new URL(link.href) : null
    if (linkDescuento && horario?.oferta_id) {
        linkDescuento.searchParams.set("browse_offer_id", horario.oferta_id)
        linkDescuento.searchParams.set("oferta_compartida", "1")
    }
    const textoOferta = texto.replace("Se liberó un horario para ", "Quedó un horario con descuento para ")

    async function compartir(destino: URL | null, contenido: string) {
        if (!destino || !visible) return
        const mensaje = contenido + "\n" + destino.href
        if (!navigator.share) {
            window.open("https://wa.me/?text=" + encodeURIComponent(mensaje), "_blank", "noopener,noreferrer")
            return
        }
        try {
            await navigator.share({ text: contenido, url: destino.href })
        } catch (error) {
            if (!(error instanceof Error && error.name === "AbortError")) await copiarMensaje(mensaje)
        }
    }

    async function copiarMensaje(textoCompleto = mensajeCompleto) {
        if (!visible || !textoCompleto) return
        try {
            await navigator.clipboard.writeText(textoCompleto)
            setMensaje("Mensaje copiado.")
        } catch {
            setTextoParaCopiar(textoCompleto)
        }
    }
    if (!visible) return null
    return <section className="horario-liberado" aria-labelledby="horario-liberado-titulo">
                <div className="horario-liberado-info">
                    <div className="horario-liberado-heading"><h3 id="horario-liberado-titulo">Se liberó un horario</h3><span>Oportunidad</span></div>
                    <div className="horario-liberado-horario">
                        <strong className="horario-liberado-hora">{horario.hora}</strong>
                        <div><p className="horario-liberado-fecha">{horario.fecha === fechaLocal.format(ahora) ? "Hoy" : fechaVisible.format(new Date(horario.fecha + "T12:00:00-03:00"))}</p>
                        <p className="horario-liberado-detalle">{[horario.servicio, horario.duracion + " min", horario.profesional && "Con " + horario.profesional].filter(Boolean).join(" · ")}</p></div>
                    </div>
                    <p className="horario-liberado-cuenta">{singular ? "Queda" : "Quedan"} <strong>{tiempo}</strong> para reservar</p>
                    <div className="horario-liberado-barra" aria-hidden="true"><span style={{ width: porcentaje + "%" }} /></div>
                </div>
                <div className="horario-liberado-acciones">
                    <button className="horario-liberado-compartir" type="button" onClick={() => void compartir(link, texto)}>Compartir horario</button>
                    <div className="horario-liberado-compartir-opciones">
                        <a href={whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                        <button type="button" onClick={() => void copiarMensaje()}>Copiar mensaje</button>
                    </div>
                    {linkDescuento && <button className="horario-liberado-descuento" type="button" onClick={() => void compartir(linkDescuento, textoOferta)}>Compartir con descuento</button>}
                    {horario.oferta_id && onDescuento && <button className="horario-liberado-descuento" type="button" onClick={() => { if (horario.oferta_id) onDescuento(horario.oferta_id) }}>Descuentos de último momento</button>}
                    {mensaje && <p className="horario-liberado-mensaje" role="status">{mensaje}</p>}
                    {textoParaCopiar && <textarea className="horario-liberado-link" aria-label="Mensaje listo para compartir" readOnly rows={3}
                        value={textoParaCopiar} onFocus={event => event.currentTarget.select()} />}
                </div>
            </section>
}
