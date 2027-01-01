import { useEffect, useState } from "react"
import { parsePhoneInput } from "../../shared/phone-policy.js"
import { AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"
import { emptyManualPhone, manualPhoneNumber } from "./TurnoManualTelefono"
import { clientesVisibles, coincideNombreCliente, nombreCliente, camposNombreCliente, telefonoClienteConPrefijo, type ClienteAgenda } from "./cliente-agenda"

export function datosCliente(c?: ClienteAgenda) {
    const raw = (c?.telefono || "").replace(/\D/g, "").replace(/^00/, "")
    const telefono = raw ? parsePhoneInput("+" + raw, "AR") : emptyManualPhone
    const valido = raw && manualPhoneNumber(telefono) === raw
    return {
        ...camposNombreCliente(c),
        telefono: valido ? { code: telefono.code, digits: telefono.digits } : emptyManualPhone,
        email: c?.email || "",
        revisarTelefono: !!raw && !valido,
        clienteElegido: !!c,
    }
}

export type CampoClienteManual = "nombre" | "telefono" | "email"
type Consulta = { campo: CampoClienteManual; valor: string }
type ClientesCargados = { url: string; token: string; lista: ClienteAgenda[]; fallo?: boolean }

export function useSugerenciasClienteManual(url: string, token: string, consulta?: Consulta) {
    const [resultado, setResultado] = useState<ClientesCargados>()
    const actual = resultado?.url === url && resultado?.token === token ? resultado : undefined
    const buscar = Boolean(url && token && consulta?.valor)
    useEffect(() => {
        if (!buscar || actual) return
        const controller = new AbortController()
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache:"no-store", signal:controller.signal })
                const data = await res.json()
                if (!res.ok || !Array.isArray(data.clientes)) throw Error()
                if (!controller.signal.aborted) setResultado({ url, token, lista: clientesVisibles(data.clientes, data.plan || data.config?.plan) })
            } catch {
                if (!controller.signal.aborted) setResultado({ url, token, lista: [], fallo: true })
            }
        }, 160)
        return () => { clearTimeout(timer); controller.abort() }
    }, [buscar, url, token, actual])
    const opciones = buscar && consulta && actual ? actual.lista.filter(cliente => {
        if (consulta.campo === "telefono") {
            return (cliente.telefono || "").replace(/\D/g, "").replace(/^00/, "") === consulta.valor
        }
        if (consulta.campo === "email") {
            return (cliente.email || "").trim().toLowerCase() === consulta.valor
        }
        return coincideNombreCliente(cliente, consulta.valor)
    }).slice(0, 4) : []
    return { opciones, fallo: buscar && !!actual?.fallo }
}

export function ClienteManual({id, nombre, apellido, elegido, opcional, buscar, onNombre, onApellido, onCambiar}: {
    id: string
    nombre: string
    apellido: string
    elegido: boolean
    opcional: boolean
    buscar: boolean
    onNombre: (value: string) => void
    onApellido: (value: string) => void
    onCambiar: () => void
}) {
    return <div className="manual-person">
        <label htmlFor={id} style={AgendaPanel_labelStyle}>{opcional ? "Nombre (opcional)" : "Nombre"}</label>
        <input id={id} type="text" autoComplete="off" required={!opcional} maxLength={80}
            style={AgendaPanel_inputStyle} value={nombre} placeholder={buscar ? "Escribí el nombre o apellido" : "Nombre del cliente"}
            onChange={e => onNombre(e.target.value)} />
        <label htmlFor={id + "-apellido"} style={AgendaPanel_labelStyle}>Apellido (opcional)</label>
        <input id={id + "-apellido"} type="text" autoComplete="off" maxLength={80}
            style={AgendaPanel_inputStyle} value={apellido} placeholder="Apellido del cliente"
            onChange={e => onApellido(e.target.value)} />
        {elegido && <div className="manual-chosen"><span role="status">Cliente seleccionado</span>
            <button type="button" onClick={onCambiar}>Cambiar</button></div>}
    </div>
}

export function SugerenciasClienteManual({ opciones, fallo, onSeleccion }: {
    opciones: ClienteAgenda[]
    fallo: boolean
    onSeleccion: (cliente: ClienteAgenda) => void
}) {
    if (fallo) return <small className="manual-link-note">No se pudo consultar Clientes. Podés completar los datos a mano.</small>
    if (!opciones.length) return null
    return <div className="manual-matches" role="group" aria-label="Sugerencias de clientes">
        {opciones.length > 1 && <p>¿Cuál es tu cliente?</p>}
        {opciones.map(cliente => {
            const nombre = nombreCliente(cliente)
            const titulo = opciones.length === 1 ? (nombre ? `¿Es ${nombre} tu cliente?` : "¿Es este tu cliente?") : nombre || "Cliente sin nombre"
            const telefono = telefonoClienteConPrefijo(cliente.telefono)
            const email = cliente.email?.trim()
            return <button key={cliente.bookingId} type="button" onClick={() => onSeleccion(cliente)}>
                <span className="manual-match-copy">
                    <strong>{titulo}</strong>
                    <small className="manual-match-contact">
                        {telefono && <span>{telefono}</span>}
                        {telefono && email && <span aria-hidden="true">·</span>}
                        {email && <span>{email}</span>}
                        {!telefono && !email && (cliente.turnos === 1 ? "1 reserva" : cliente.turnos + " reservas")}
                    </small>
                </span>
                <span className="manual-match-action" aria-hidden="true">Elegir</span>
            </button>
        })}
    </div>
}

type HorasProps = {
    url: string
    fecha: string
    hora: string
    equipo: string
    servicio: string
    minutos: number
    sugerir: boolean
    onHora: (hora: string) => void
}

export function HorasManuales({url, fecha, hora, equipo, servicio, minutos, sugerir, onHora}: HorasProps) {
    const [datos, setDatos] = useState<{ clave:string; libres:string[]; llenos:string[]; error?:boolean }>()
    const [todas, setTodas] = useState(false)
    const params = new URLSearchParams({ fecha })
    if (servicio) params.set("servicio_id", servicio)
    if (equipo) params.set("equipo_id", equipo)
    const clave = sugerir && fecha ? url + "?" + params : ""
    useEffect(() => {
        setTodas(false)
        if (!clave) { setDatos(undefined); return }
        const controller = new AbortController()
        async function consultar() {
            try {
                const response = await fetch(clave, { signal:controller.signal, cache:"no-store" })
                const data = await response.json()
                if (!response.ok || !data.success || !Array.isArray(data.slots)) throw Error()
                const libres: string[] = [], llenos: string[] = []
                for (const slot of data.slots) {
                    if (!/^\d\d:\d\d/.test(slot.hora)) continue
                    const lista = !slot.lleno && slot.disponibles > 0 ? libres : llenos
                    lista.push(slot.hora.slice(0, 5))
                }
                if (!controller.signal.aborted) setDatos({ clave, libres, llenos })
            } catch {
                if (!controller.signal.aborted) setDatos({ clave, libres:[], llenos:[], error:true })
            }
        }
        void consultar()
        const refrescar = () => { if (!document.hidden) void consultar() }
        const timer = setInterval(refrescar, 60000)
        document.addEventListener("visibilitychange", refrescar)
        return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refrescar) }
    }, [clave])
    const actual = clave && datos?.clave === clave ? datos : null
    const [h, m] = hora.split(":").map(Number)
    const fin = h * 60 + m + minutos
    const horaFin = String(Math.floor(fin / 60) % 24).padStart(2, "0") + ":" + String(fin % 60).padStart(2, "0")
    if (!clave && !(hora && minutos > 0)) return null
    return <div className="manual-times">
        {clave && (!actual ? <small>Consultando horarios…</small> : actual.libres.length ?
            <><div><strong>Horarios sugeridos</strong>{actual.libres.length > 4 && <button type="button" aria-expanded={todas}
                onClick={() => setTodas(!todas)}>{todas ? "Ver menos" : "Ver todos"}</button>}</div>
            <div className="manual-slots">{actual.libres.slice(0, todas ? undefined : 4).map(slot =>
                <button key={slot} type="button" aria-pressed={slot === hora} onClick={() => onHora(slot)}>{slot}</button>)}</div></>
            : <small>{actual.error ? "No pudimos consultar la disponibilidad." : "Sin sugerencias para esta fecha."} Podés escribir la hora.</small>)}
        {hora && Number.isInteger(minutos) && minutos > 0 && minutos <= 1440 && <small>{hora} – {horaFin}{fin >= 1440 ? " del día siguiente" : ""} · {minutos} min</small>}
        {actual?.llenos.includes(hora) && <small role="alert">Ese horario figura sin cupo. Probá con otra hora.</small>}
    </div>
}
