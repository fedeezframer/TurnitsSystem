import * as React from "react"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import "./pendientes-inicio.css"

type Turno = { id: string; fecha: string; hora: string; nombre: string; apellido?: string; servicio_nombre?: string }
type Reprogramacion = {
    id: string; turno_id: string; fecha_actual: string; hora_actual: string
    fecha_propuesta: string; hora_propuesta: string; cliente?: { nombre?: string; apellido?: string }; servicio?: string
}
type Item = { id: string; cliente: string; servicio?: string; horario: string }
type Grupo = "turnos" | "reprogramaciones"

const fechaCorta = new Intl.DateTimeFormat("es-AR", {
    day: "numeric", month: "short", timeZone: "America/Argentina/Buenos_Aires",
})
const horaCorta = (hora: string) => hora.slice(0, 5)
const instante = (fecha: string, hora: string) => Date.parse(fecha + "T" + horaCorta(hora) + ":00-03:00")
const horario = (fecha: string, hora: string) => fechaCorta.format(instante(fecha, "12:00")) + " · " + horaCorta(hora)
const nombre = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ") || "Cliente"

export function PendientesInicio({ api, onTurno, onSuscripcion }: {
    api: string
    onTurno: (id: string) => void
    onSuscripcion?: () => void
}) {
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()
    const [grupos, setGrupos] = React.useState<Partial<Record<Grupo, Item[]>>>({})
    const [cargando, setCargando] = React.useState(true)
    const [abierto, setAbierto] = React.useState<Grupo | null>(null)
    const [intento, reintentar] = React.useReducer(i => i + 1, 0)

    React.useEffect(() => {
        setCargando(true)
        setGrupos({})
        if (!slug || !token) { setCargando(false); return }
        const controller = new AbortController()
        let enCurso = false
        const buscar = async (ruta: string) => {
            const response = await fetch(api.replace(/\/+$/, "") + ruta + encodeURIComponent(slug), {
                headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal,
            })
            if (!response.ok) throw Error("No pudimos consultar los pendientes.")
            return response.json()
        }
        const cargar = async () => {
            if (enCurso || document.hidden) return
            enCurso = true
            const [turnos, cambios] = await Promise.allSettled([
                buscar("/admin/turnos-pendientes/"),
                buscar("/admin/reprogramaciones/"),
            ])
            enCurso = false
            if (controller.signal.aborted) return
            const ahora = Date.now()
            setGrupos({
                turnos: turnos.status === "fulfilled" && Array.isArray(turnos.value.turnos_pendientes)
                    ? (turnos.value.turnos_pendientes as Turno[]).filter(t => instante(t.fecha, t.hora) > ahora)
                        .map(t => ({ id: t.id, cliente: nombre(t.nombre, t.apellido), servicio: t.servicio_nombre, horario: horario(t.fecha, t.hora) }))
                    : undefined,
                reprogramaciones: cambios.status === "fulfilled" && Array.isArray(cambios.value.solicitudes)
                    ? (cambios.value.solicitudes as Reprogramacion[]).filter(c =>
                        instante(c.fecha_actual, c.hora_actual) > ahora && instante(c.fecha_propuesta, c.hora_propuesta) > ahora)
                        .map(c => ({ id: c.turno_id, cliente: nombre(c.cliente?.nombre, c.cliente?.apellido),
                            servicio: c.servicio, horario: "Propuesta: " + horario(c.fecha_propuesta, c.hora_propuesta) }))
                    : undefined,
            })
            setCargando(false)
        }
        void cargar()
        const intervalo = window.setInterval(cargar, 45_000)
        document.addEventListener("visibilitychange", cargar)
        window.addEventListener("focus", cargar)
        return () => {
            controller.abort()
            window.clearInterval(intervalo)
            document.removeEventListener("visibilitychange", cargar)
            window.removeEventListener("focus", cargar)
        }
    }, [api, slug, token, intento])

    const opciones = [
        { id: "turnos", titulo: "Aprobar turnos", vacio: "Sin turnos por aprobar" },
        { id: "reprogramaciones", titulo: "Revisar reprogramaciones", vacio: "Sin solicitudes por revisar" },
    ] as const
    const incompleto = !cargando && opciones.some(({ id }) => !grupos[id])

    return <section className="inicio-pendientes" aria-labelledby="inicio-pendientes-title">
        <h2 id="inicio-pendientes-title">Pendientes</h2>
        <div className="inicio-pendientes-grid">
            {opciones.map(({ id, titulo, vacio }) => {
                const items = grupos[id]
                const expandido = abierto === id && !!items?.length
                return <div key={id} className="inicio-pendientes-tarjeta">
                    <button className="inicio-pendientes-accion" type="button" aria-expanded={expandido}
                        aria-controls={"inicio-pendientes-" + id} disabled={!items?.length}
                        onClick={() => setAbierto(expandido ? null : id)}>
                        <span><strong>{titulo}</strong><small>{cargando ? "Consultando…" : !items ? "Sin datos" : items.length ? "Ver solicitudes" : vacio}</small></span>
                        {!!items?.length && <><span className="inicio-pendientes-total" aria-label={items.length + " pendientes"}>{items.length}</span><Chevron /></>}
                    </button>
                    <div id={"inicio-pendientes-" + id} className="inicio-pendientes-desplegable" data-abierto={expandido} aria-hidden={!expandido}>
                        <div className="inicio-pendientes-recorte">
                            <ul>
                                {items?.map(item => <li key={item.id}>
                                    <button type="button" className="inicio-pendientes-item" disabled={!expandido} onClick={() => onTurno(item.id)}>
                                        <span><strong>{item.cliente}</strong><small>{[item.servicio, item.horario].filter(Boolean).join(" · ")}</small></span>
                                        <Chevron />
                                    </button>
                                </li>)}
                            </ul>
                        </div>
                    </div>
                </div>
            })}
            {onSuscripcion && <button className="inicio-pendientes-tarjeta inicio-pendientes-accion inicio-pendientes-crear" type="button" onClick={onSuscripcion}>
                <span><strong>Crear suscripción</strong><small>Armá un plan para tus clientes</small></span><Chevron />
            </button>}
        </div>
        {incompleto && <p className="inicio-pendientes-error" role="status">Algunos pendientes no se pudieron cargar. <button type="button" onClick={reintentar}>Reintentar</button></p>}
    </section>
}

function Chevron() {
    return <span className="inicio-pendientes-flecha" aria-hidden="true" />
}
