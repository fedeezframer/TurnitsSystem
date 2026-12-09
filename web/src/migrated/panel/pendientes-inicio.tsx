import * as React from "react"
import { confirmAction } from "../../components/confirmDeletion"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import "./pendientes-inicio.css"

type Turno = { id: string; fecha: string; hora: string; nombre: string; apellido?: string; servicio_nombre?: string }
type Reprogramacion = {
    id: string; turno_id: string; fecha_actual: string; hora_actual: string
    fecha_propuesta: string; hora_propuesta: string; cliente?: { nombre?: string; apellido?: string }; servicio?: string
}
type Item = { id: string; turnoId: string; cliente: string; detalle: string }
type Grupo = "turnos" | "reprogramaciones"
type Accion = "aprobar" | "rechazar"

const horaCorta = (hora: string) => hora.slice(0, 5)
const instante = (fecha: string, hora: string) => Date.parse(fecha + "T" + horaCorta(hora) + ":00-03:00")
const nombre = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ") || "Cliente"
const fechaCorta = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "America/Argentina/Buenos_Aires" })
const tipos = [
    { id: "turnos", titulo: <>Tienes turnos<br />por confirmar</>, descripcion: "Estos clientes esperan" },
    { id: "reprogramaciones", titulo: <>Tienes reprogramaciones<br />por revisar</>, descripcion: "Estos clientes esperan una respuesta" },
] as const

export function PendientesInicio({ api, onTurno, onVerTodos }: {
    api: string
    onTurno: (id: string) => void
    onVerTodos: () => void
}) {
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()
    const base = api.replace(/\/+$/, "")
    const [grupos, setGrupos] = React.useState<Record<Grupo, Item[]>>({ turnos: [], reprogramaciones: [] })
    const [ocupado, setOcupado] = React.useState<string | null>(null)
    const [error, setError] = React.useState("")
    const [expandido, setExpandido] = React.useState<Grupo | null>(null)
    const bloqueo = React.useRef(false)
    const revision = React.useRef(0)

    React.useEffect(() => {
        setGrupos({ turnos: [], reprogramaciones: [] })
        if (!slug || !token) return
        const controller = new AbortController()
        let enCurso = false
        const buscar = async (ruta: string) => {
            const response = await fetch(base + ruta + encodeURIComponent(slug), {
                headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal,
            })
            if (!response.ok) throw Error("No pudimos consultar los pendientes.")
            return response.json()
        }
        const cargar = async () => {
            if (enCurso || document.hidden) return
            enCurso = true
            const version = revision.current
            const [turnos, cambios] = await Promise.allSettled([
                buscar("/admin/turnos-pendientes/"),
                buscar("/admin/reprogramaciones/"),
            ])
            enCurso = false
            if (controller.signal.aborted || version !== revision.current) return
            const ahora = Date.now()
            setGrupos(prev => ({
                turnos: turnos.status === "fulfilled" && Array.isArray(turnos.value.turnos_pendientes)
                    ? (turnos.value.turnos_pendientes as Turno[]).filter(t => instante(t.fecha, t.hora) > ahora)
                        .map(t => ({ id: t.id, turnoId: t.id, cliente: nombre(t.nombre, t.apellido),
                            detalle: (t.servicio_nombre || "Turno") + " " + horaCorta(t.hora) }))
                    : prev.turnos,
                reprogramaciones: cambios.status === "fulfilled" && Array.isArray(cambios.value.solicitudes)
                    ? (cambios.value.solicitudes as Reprogramacion[]).filter(c =>
                        instante(c.fecha_actual, c.hora_actual) > ahora && instante(c.fecha_propuesta, c.hora_propuesta) > ahora)
                        .map(c => ({ id: c.id, turnoId: c.turno_id, cliente: nombre(c.cliente?.nombre, c.cliente?.apellido),
                            detalle: [c.servicio, fechaCorta.format(instante(c.fecha_propuesta, "12:00")), horaCorta(c.hora_propuesta)].filter(Boolean).join(" · ") }))
                    : prev.reprogramaciones,
            }))
        }
        void cargar()
        const intervalo = window.setInterval(cargar, 30_000)
        document.addEventListener("visibilitychange", cargar)
        window.addEventListener("focus", cargar)
        return () => {
            controller.abort()
            window.clearInterval(intervalo)
            document.removeEventListener("visibilitychange", cargar)
            window.removeEventListener("focus", cargar)
        }
    }, [base, slug, token])

    async function resolver(grupo: Grupo, item: Item, accion: Accion) {
        if (bloqueo.current) return
        bloqueo.current = true
        setOcupado(item.id)
        setError("")
        try {
            const turno = grupo === "turnos"
            if (accion === "rechazar" && !await confirmAction(
                turno ? "Se cancelará el turno pendiente de confirmación." : "El turno conservará su horario actual.",
                "Rechazar", turno ? "¿Rechazar el turno?" : "¿Rechazar la reprogramación?", true,
            )) return
            const path = turno ? "/turnos/" : "/admin/reprogramaciones/"
            const body = turno ? { slug, estado: accion === "aprobar" ? "confirmado" : "cancelado" } : { slug, accion }
            const response = await fetch(base + path + encodeURIComponent(item.id), {
                method: "PUT", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify(body),
            })
            const data = await response.json()
            if (!response.ok || !data.success) throw Error(data.error || "No pudimos actualizar la solicitud.")
            revision.current++
            setGrupos(prev => ({ ...prev, [grupo]: prev[grupo].filter(current => current.id !== item.id) }))
            window.dispatchEvent(new CustomEvent("turno_actualizado", { detail: { id: item.turnoId } }))
        } catch (err) {
            setError(err instanceof Error ? err.message : "No pudimos actualizar la solicitud.")
        } finally {
            bloqueo.current = false
            setOcupado(null)
        }
    }

    if (!grupos.turnos.length && !grupos.reprogramaciones.length) return null

    return <div className="inicio-pendientes">
        {tipos.map(({ id, titulo, descripcion }) => grupos[id].length > 0 && <section key={id} className="inicio-pendientes-tarjeta" aria-labelledby={"inicio-pendientes-" + id}>
            <h2 id={"inicio-pendientes-" + id}>{titulo}</h2>
            <p>{descripcion}</p>
            <ul>
                {grupos[id].slice(0, expandido === id ? undefined : 2).map(item => <li key={item.id}>
                    <button type="button" className="inicio-pendientes-cliente" onClick={() => onTurno(item.turnoId)}>
                        <span className="inicio-pendientes-avatar" aria-hidden="true">{item.cliente.split(/\s+/).slice(0, 2).map(word => word[0]).join("")}</span>
                        <span><strong>{item.cliente}</strong><small>{item.detalle}</small></span>
                    </button>
                    <button type="button" className="inicio-pendientes-confirmar" aria-label={"Aprobar solicitud de " + item.cliente}
                        disabled={ocupado !== null} onClick={() => void resolver(id, item, "aprobar")}><Icon confirmar /></button>
                    <button type="button" className="inicio-pendientes-rechazar" aria-label={"Rechazar solicitud de " + item.cliente}
                        disabled={ocupado !== null} onClick={() => void resolver(id, item, "rechazar")}><Icon /></button>
                </li>)}
            </ul>
            <button type="button" className="inicio-pendientes-ver" onClick={() => {
                if (grupos[id].length > 2) setExpandido(expandido === id ? null : id)
                else onVerTodos()
            }}>{expandido === id ? "Ver menos" : "Ver todos"}</button>
        </section>)}
        {error && <p className="inicio-pendientes-error" role="alert">{error}</p>}
    </div>
}

function Icon({ confirmar }: { confirmar?: boolean }) {
    return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {confirmar ? <path d="m4 12 5 5L20 6" /> : <path d="m7 7 10 10M17 7 7 17" />}
    </svg>
}
