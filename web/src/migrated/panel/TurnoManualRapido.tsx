import { useEffect, useId, useState } from "react"
import { parsePhoneInput } from "../../shared/phone-policy.js"
import { AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"
import { emptyManualPhone, manualPhoneNumber } from "./TurnoManualTelefono"
import { clientesVisibles, coincideCliente, nombreCliente, type ClienteAgenda } from "./cliente-agenda"

export function datosCliente(c?: ClienteAgenda) {
    const raw = (c?.telefono || "").replace(/\D/g, "").replace(/^00/, "")
    const telefono = raw ? parsePhoneInput("+" + raw, "AR") : emptyManualPhone
    const valido = raw && manualPhoneNumber(telefono) === raw
    return {
        nombre: c ? nombreCliente(c).slice(0, 80) : "",
        telefono: valido ? { code: telefono.code, digits: telefono.digits } : emptyManualPhone,
        email: c?.email || "",
        revisarTelefono: !!raw && !valido,
        clienteElegido: !!c,
    }
}

type ClienteProps = {
    url: string
    token: string
    nombre: string
    elegido: boolean
    opcional: boolean
    onNombre: (value: string) => void
    onSeleccion: (cliente?: ClienteAgenda) => void
}

export function ClienteManual({url, token, nombre, elegido, opcional, onNombre, onSeleccion}: ClienteProps) {
    const id = useId()
    const [lista, setLista] = useState<ClienteAgenda[] | null>(null)
    const [fallo, setFallo] = useState(false)
    const [activo, setActivo] = useState(false)
    const buscar = !!url && !!token && activo && !elegido && nombre.trim().length >= 2
    useEffect(() => {
        if (!buscar || lista) return
        const controller = new AbortController()
        setFallo(false)
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache:"no-store", signal:controller.signal })
                const data = await res.json()
                if (!res.ok || !Array.isArray(data.clientes)) throw Error()
                if (!controller.signal.aborted) setLista(clientesVisibles(data.clientes, data.plan || data.config?.plan))
            } catch {
                if (!controller.signal.aborted) setFallo(true)
            }
        }, 160)
        return () => { clearTimeout(timer); controller.abort() }
    }, [buscar, url, token, lista])
    const opciones = buscar ? lista?.filter(c => coincideCliente(c, nombre)).slice(0, 4) : []
    return <div className="manual-person" onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActivo(false)
    }} onKeyDown={e => {
        if (buscar && e.key === "Escape") { e.preventDefault(); setActivo(false) }
    }}>
        <label htmlFor={id} style={AgendaPanel_labelStyle}>{opcional ? "Nombre (opcional)" : "Nombre"}</label>
        <input id={id} type="text" autoComplete="off" required={!opcional} maxLength={80}
            style={AgendaPanel_inputStyle} value={nombre} placeholder={url ? "Escribí un nombre o buscá por teléfono" : "Nombre del cliente"}
            onFocus={() => setActivo(true)}
            onChange={e => { setActivo(true); onNombre(e.target.value) }} />
        {elegido && <div className="manual-chosen"><span>Cliente seleccionado</span>
            <button type="button" onClick={() => { onSeleccion(); document.getElementById(id)?.focus() }}>Cambiar</button></div>}
        {buscar && fallo && <small>No se pudo consultar Clientes. Podés completar los datos a mano.</small>}
        {buscar && !lista && !fallo && <small role="status">Buscando clientes…</small>}
        {!!opciones?.length && <div className="manual-matches" role="group" aria-label="Clientes encontrados">
            {opciones.map(c => <button key={c.bookingId} type="button" onMouseDown={e => e.preventDefault()}
                onClick={() => { setActivo(false); onSeleccion(c) }}>
                <strong>{nombreCliente(c) || "Sin nombre"}</strong>
                <small>{c.telefono || c.email || (c.turnos === 1 ? "1 reserva" : c.turnos + " reservas")}</small>
            </button>)}
        </div>}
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
