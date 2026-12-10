import { useRef, useState } from "react"
import { AgendaPanel_formatMonto } from "./common"

export function CobroTurno({ api, slug, token, id, precio, cobrado, computado, editable, onCobro }: {
    api: string; slug: string; token: string; id: string; precio: number; cobrado: number; computado?: number;
    editable: boolean; onCobro: (total: number) => void
}) {
    const pendiente = Math.max(0, Math.round(precio * 100) - cobrado)
    const [modo, setModo] = useState<"pago" | "sena" | null>(null)
    const ajustandoSeña = modo === "sena" && cobrado > 0
    const [importe, setImporte] = useState("")
    const [medio, setMedio] = useState("efectivo")
    const [mensaje, setMensaje] = useState("")
    const [error, setError] = useState("")
    const [guardando, setGuardando] = useState(false)
    const enCurso = useRef(false)
    const solicitud = useRef<{ clave: string; id: string }>()

    async function registrar(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (enCurso.current) return
        const valor = importe.trim()
        const [entero, decimal = ""] = valor.split(/[,.]/)
        const centavos = Number(entero) * 100 + Number(decimal.padEnd(2, "0"))
        if (!/^[0-9]{1,10}([,.][0-9]{1,2})?$/.test(valor) || centavos < 1 || (modo === "sena" ? centavos >= Math.round(precio * 100) : centavos > pendiente)) {
            setError(modo === "sena" ? "Ingresá una seña menor al total del turno." : "Ingresá un importe válido dentro del saldo pendiente.")
            return
        }
        const clave = medio + ":" + centavos
        if (solicitud.current?.clave !== clave) solicitud.current = { clave, id: crypto.randomUUID() }
        enCurso.current = true
        setGuardando(true)
        setError("")
        try {
            const esSena = ajustandoSeña
            const url = api + "/finanzas/" + encodeURIComponent(slug) + "/caja/" + encodeURIComponent(id)
            const response = await fetch(url + (esSena ? "" : "/cobros"), {
                method: esSena ? "PUT" : "POST",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify(esSena ? { tipo: "sena", centavos, desde_turnos: true } : { medio, centavos, operacion: solicitud.current.id }),
            })
            const data = await response.json().catch(() => null)
            const recibido = esSena ? data?.turno?.importe : data?.cobrado_centavos
            if (!response.ok || !Number.isSafeInteger(recibido)) {
                throw new Error(data?.error || "No pudimos registrar el cobro.")
            }
            solicitud.current = undefined
            onCobro(recibido)
            setMensaje(modo === "sena" ? "El turno quedó como solo seña." : "Cobro registrado.")
            setModo(null)
        } catch (e) {
            setError(e instanceof Error ? e.message : "No pudimos registrar el cobro.")
        } finally {
            enCurso.current = false
            setGuardando(false)
        }
    }

    return <section className="agenda-cobro" aria-label="Cobro del turno">
        <dl className="agenda-reservation-facts">
            <div><dt>Importe recibido</dt><dd>{AgendaPanel_formatMonto(cobrado / 100)}</dd></div>
            {editable && (computado ?? cobrado) > cobrado && <div><dt>Computado automáticamente</dt><dd>{AgendaPanel_formatMonto(computado! / 100)}</dd></div>}
            {editable && <div><dt>Saldo pendiente</dt><dd>{AgendaPanel_formatMonto(Math.max(0, Math.round(precio * 100) - (computado ?? cobrado)) / 100)}</dd></div>}
        </dl>
        {editable && (modo ? <form onSubmit={registrar} className="agenda-cobro-form">
            <label>{modo === "sena" ? "Importe total de la seña" : "Importe de este pago"}<input value={importe} onChange={event => setImporte(event.target.value)} inputMode="decimal" required disabled={guardando} /></label>
            {modo === "pago" && <div className="agenda-payment-actions">
                <button type="button" disabled={guardando} onClick={() => setImporte((pendiente / 100).toFixed(2).replace(".", ","))}>Usar saldo pendiente</button>
            </div>}
            {!ajustandoSeña && <label>Medio de pago<select value={medio} onChange={event => setMedio(event.target.value)} disabled={guardando}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="otros">Otro medio</option>
            </select></label>}
            <div className="agenda-payment-actions">
                <button type="submit" className="agenda-payment-confirm" disabled={guardando}>{modo === "sena" ? "Guardar solo seña" : "Guardar cobro"}</button>
                <button type="button" disabled={guardando} onClick={() => { setModo(null); setError("") }}>Volver</button>
            </div>
        </form> : <div className="agenda-payment-actions">
            {pendiente > 0 && <button type="button" onClick={() => { setImporte(""); setMensaje(""); setModo("pago") }}>{cobrado > 0 ? "Registrar otro pago" : "Registrar pago o seña"}</button>}
            {precio > 0 && <button type="button" onClick={() => {
                setImporte(cobrado > 0 && pendiente > 0 ? (cobrado / 100).toFixed(2).replace(".", ",") : "")
                setMensaje("")
                setModo("sena")
            }}>Dejar solo la seña</button>}
        </div>)}
        {error && <p role="alert">{error}</p>}
        {mensaje && <p role="status">{mensaje}</p>}
    </section>
}
