import * as React from "react"
import { confirmAction } from "../../components/confirmDeletion"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { MenuFooter_getSlug, MenuFooter_getToken, ServiciosManager_parseDesc } from "./common"
import "./pendientes-inicio.css"

type Turno = { id: string; fecha: string; hora: string; nombre: string; apellido?: string; servicio_nombre?: string; servicio_id?: string }
type Reprogramacion = {
    id: string; turno_id: string; created_at?: string; fecha_actual: string; hora_actual: string
    fecha_propuesta: string; hora_propuesta: string; cliente?: { nombre?: string; apellido?: string }; servicio?: string; servicio_id?: string
}
type Item = { id: string; turnoId: string; cliente: string; detalle: string; servicioId?: string }
type Cambio = Item & { horaActual: string; horaPropuesta: string }
type Grupo = "turnos" | "reprogramaciones"
type Pendientes = { turnos: Item[]; reprogramaciones: Cambio[] }
type Accion = "aprobar" | "rechazar"

const horaCorta = (hora: string) => hora.slice(0, 5)
const instante = (fecha: string, hora: string) => Date.parse(fecha + "T" + horaCorta(hora) + ":00-03:00")
const nombre = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ") || "Cliente"
function horario(fecha: string, hora: string) {
    const [, mes, dia] = fecha.split("-")
    return dia + "/" + mes + " " + horaCorta(hora)
}

export function PendientesInicio({ api, onTurno, onVerTodos }: {
    api: string
    onTurno: (id: string) => void
    onVerTodos: () => void
}) {
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()
    const base = api.replace(/\/+$/, "")
    const [grupos, setGrupos] = React.useState<Pendientes>({ turnos: [], reprogramaciones: [] })
    const [ocupado, setOcupado] = React.useState<string | null>(null)
    const [error, setError] = React.useState("")
    const [expandido, setExpandido] = React.useState(false)
    const [imagenes, setImagenes] = React.useState<Record<string, string>>({})
    const hayPendientes = Boolean(grupos.turnos.length || grupos.reprogramaciones.length)
    const hayTurnos = grupos.turnos.length > 0
    const cambioActual = grupos.reprogramaciones[0]
    const reducirMovimiento = useReducedMotion()
    const bloqueo = React.useRef(false)
    const revision = React.useRef(0)

    React.useEffect(() => {
        setGrupos({ turnos: [], reprogramaciones: [] })
        setImagenes({})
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
                        .map(t => ({ id: t.id, turnoId: t.id, servicioId: t.servicio_id, cliente: nombre(t.nombre, t.apellido),
                            detalle: (t.servicio_nombre || "Turno") + " " + horaCorta(t.hora) }))
                    : prev.turnos,
                reprogramaciones: cambios.status === "fulfilled" && Array.isArray(cambios.value.solicitudes)
                    ? (cambios.value.solicitudes as Reprogramacion[]).filter(c =>
                        instante(c.fecha_actual, c.hora_actual) > ahora && instante(c.fecha_propuesta, c.hora_propuesta) > ahora)
                        .sort((a, b) => (a.created_at || "").localeCompare(b.created_at || "") || a.id.localeCompare(b.id))
                        .map(c => ({ id: c.id, turnoId: c.turno_id, servicioId: c.servicio_id, cliente: nombre(c.cliente?.nombre, c.cliente?.apellido),
                            detalle: c.servicio || "Turno", horaActual: horario(c.fecha_actual, c.hora_actual),
                            horaPropuesta: horario(c.fecha_propuesta, c.hora_propuesta) }))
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

    React.useEffect(() => {
        if (!hayTurnos || !slug || !token) return
        const controller = new AbortController()
        fetch(base + "/admin/servicios/" + encodeURIComponent(slug), {
            headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal,
        }).then(response => response.ok ? response.json() : null).then(data => {
            if (controller.signal.aborted || !Array.isArray(data?.servicios)) return
            setImagenes(Object.fromEntries(data.servicios.map((servicio: { id: string; descripcion: string }) =>
                [servicio.id, ServiciosManager_parseDesc(servicio.descripcion).imagen])))
        }).catch(() => {})
        return () => controller.abort()
    }, [base, slug, token, hayTurnos])

    async function resolver(grupo: Grupo, item: Item, accion: Accion) {
        if (bloqueo.current) return
        bloqueo.current = true
        setOcupado(item.id)
        setError("")
        try {
            const turno = grupo === "turnos"
            if (turno && accion === "rechazar" && !await confirmAction(
                "Se cancelará el turno pendiente de confirmación.", "Rechazar", "¿Rechazar el turno?", true,
            )) return false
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
            return true
        } catch (err) {
            setError(err instanceof Error ? err.message : "No pudimos actualizar la solicitud.")
            return false
        } finally {
            bloqueo.current = false
            setOcupado(null)
        }
    }

    const transicion = { duration: reducirMovimiento ? 0 : .22, ease: "easeOut" as const }

    return <AnimatePresence>
        {hayPendientes && <motion.div key="pendientes" className="inicio-pendientes"
            initial={{ opacity: 0, y: reducirMovimiento ? 0 : -7, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, y: reducirMovimiento ? 0 : -7, height: 0 }} transition={transicion}>
            <AnimatePresence>
            {hayTurnos && <motion.section key="turnos" layout={reducirMovimiento ? false : "size"}
                initial={{ opacity: 0, scale: reducirMovimiento ? 1 : .98 }} animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: reducirMovimiento ? 1 : .98 }} transition={transicion}
                className="inicio-pendientes-tarjeta" data-compacta={grupos.turnos.length === 1} aria-labelledby="inicio-pendientes-turnos">
                <h2 id="inicio-pendientes-turnos">{grupos.turnos.length === 1 ? "Tienes un turno" : "Tienes turnos"}<br />por confirmar</h2>
                <p>{grupos.turnos.length === 1 ? "Este cliente espera" : "Estos clientes esperan"}</p>
                <ul>
                    <AnimatePresence initial={false}>
                    {grupos.turnos.slice(0, expandido ? undefined : 2).map(item => <motion.li key={item.id}
                        layout={!reducirMovimiento} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transicion}>
                        <button type="button" className="inicio-pendientes-cliente" onClick={() => onTurno(item.turnoId)}>
                            <span className="inicio-pendientes-avatar" aria-hidden="true">
                                {item.cliente.split(/\s+/).slice(0, 2).map(word => word[0]).join("")}
                                {item.servicioId && imagenes[item.servicioId] && <img key={imagenes[item.servicioId]}
                                    src={imagenes[item.servicioId]} alt="" onError={event => { event.currentTarget.hidden = true }} />}
                            </span>
                            <span><strong>{item.cliente}</strong><small>{item.detalle}</small></span>
                        </button>
                        <button type="button" className="inicio-pendientes-confirmar" aria-label={"Aprobar solicitud de " + item.cliente}
                            disabled={ocupado !== null} onClick={() => void resolver("turnos", item, "aprobar")}><Icon confirmar /></button>
                        <button type="button" className="inicio-pendientes-rechazar" aria-label={"Rechazar solicitud de " + item.cliente}
                            disabled={ocupado !== null} onClick={() => void resolver("turnos", item, "rechazar")}><Icon /></button>
                    </motion.li>)}
                    </AnimatePresence>
                </ul>
                <button type="button" className="inicio-pendientes-ver" onClick={() => {
                    if (grupos.turnos.length > 2) setExpandido(value => !value)
                    else onVerTodos()
                }}>{expandido && grupos.turnos.length > 2 ? "Ver menos" : "Ver todos"}</button>
            </motion.section>}
            {cambioActual && <ColaReprogramaciones key="reprogramaciones" cambio={cambioActual} ocupado={ocupado !== null}
                reducido={Boolean(reducirMovimiento)} onResolver={accion => resolver("reprogramaciones", cambioActual, accion)}
                onVerTodos={onVerTodos} />}
            </AnimatePresence>
            {error && <p className="inicio-pendientes-error" role="alert">{error}</p>}
        </motion.div>}
    </AnimatePresence>
}

function ColaReprogramaciones({ cambio, ocupado, reducido, onResolver, onVerTodos }: {
    cambio: Cambio
    ocupado: boolean
    reducido: boolean
    onResolver: (accion: Accion) => Promise<boolean | undefined>
    onVerTodos: () => void
}) {
    const [direccion, setDireccion] = React.useState<Accion | null>(null)
    const [identidad, setIdentidad] = React.useState(cambio.id)
    const [listo, setListo] = React.useState(false)
    const gesto = direccion && identidad === cambio.id ? direccion : null
    const transicion = { duration: reducido ? 0 : .22, ease: "easeOut" as const }

    async function ejecutar(accion: Accion) {
        if (ocupado) return
        setIdentidad(cambio.id)
        setDireccion(accion)
        if (!await onResolver(accion)) {
            setDireccion(null)
            setListo(false)
        }
    }

    return <motion.section className="inicio-pendientes-tarjeta inicio-reprogramaciones" data-gesto={gesto ?? undefined}
        aria-labelledby="inicio-reprogramaciones-titulo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transicion}>
        <h2 id="inicio-reprogramaciones-titulo">Gestiona las<br />reprogramaciones</h2>
        <p id="inicio-reprogramaciones-indicacion">{!ocupado && gesto && listo ? (gesto === "aprobar" ? "Suelta para aprobar" : "Suelta para rechazar") : "Desliza abajo para aprobar y arriba para rechazar"}</p>
        <div className="inicio-reprogramaciones-contenido">
            <AnimatePresence mode="wait" custom={direccion}>
                <motion.div className="inicio-reprogramaciones-gesto" key={cambio.id} role="group" tabIndex={0} aria-busy={ocupado}
                    aria-label="Horario de la reprogramación. Flecha abajo para aprobar, flecha arriba para rechazar."
                    aria-describedby="inicio-reprogramaciones-indicacion"
                    onKeyDown={event => {
                        if (event.repeat || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return
                        event.preventDefault()
                        void ejecutar(event.key === "ArrowDown" ? "aprobar" : "rechazar")
                    }}
                    initial={{ opacity: 0, y: reducido ? 0 : 10 }} animate={{ opacity: 1, y: 0 }}
                    exit="salida" variants={{ salida: (accion: Accion | null) => ({
                        opacity: 0, y: reducido || !accion ? 0 : accion === "aprobar" ? 55 : -55,
                    }) }}
                    transition={transicion} drag={!ocupado ? "y" : false} dragMomentum={false} dragSnapToOrigin
                    dragConstraints={{ top: -54, bottom: 54 }} dragElastic={.24}
                    onDragStart={() => { setIdentidad(cambio.id); setDireccion(null); setListo(false) }}
                    onDrag={(_, { offset }) => {
                        setDireccion(offset.y > 18 ? "aprobar" : offset.y < -18 ? "rechazar" : null)
                        setListo(Math.abs(offset.y) >= 48)
                    }}
                    onDragEnd={(event, { offset }) => {
                        if (event.type !== "pointercancel" && Math.abs(offset.y) >= 48) {
                            void ejecutar(offset.y > 0 ? "aprobar" : "rechazar")
                        } else {
                            setDireccion(null)
                            setListo(false)
                        }
                    }}>
                    <strong>{cambio.cliente}</strong>
                    <span>{cambio.detalle}</span>
                    <span className="inicio-reprogramaciones-actual" aria-label={"Horario actual: " + cambio.horaActual}>{cambio.horaActual}</span>
                    <svg width="22" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v17m-7-7 7 7 7-7" /></svg>
                    <strong className="inicio-reprogramaciones-propuesta" aria-label={"Horario propuesto: " + cambio.horaPropuesta}>{cambio.horaPropuesta}</strong>
                </motion.div>
            </AnimatePresence>
        </div>
        <div className="inicio-reprogramaciones-acciones">
            <button type="button" className="inicio-pendientes-ver" onClick={onVerTodos}>Ver todos</button>
        </div>
    </motion.section>
}

function Icon({ confirmar }: { confirmar?: boolean }) {
    return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {confirmar ? <path d="m4 12 5 5L20 6" /> : <path d="m7 7 10 10M17 7 7 17" />}
    </svg>
}
