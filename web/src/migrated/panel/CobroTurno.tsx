import { useRef, useState } from "react"
import { AgendaPanel_formatMonto } from "./common"

export function CobroTurno({ api, slug, token, id, precio, cobrado, editable, onCobro }: {
    api: string; slug: string; token: string; id: string; precio: number; cobrado: number;
    editable: boolean; onCobro: (total: number) => void
}) {
    const pendiente = Math.max(0, Math.round(precio * 100) - cobrado)
    const [abierto, setAbierto] = useState(false)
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
        if (!/^[0-9]{1,10}([,.][0-9]{1,2})?$/.test(valor) || centavos < 1 || centavos > pendiente) {
            setError("Ingresá un importe válido dentro del saldo pendiente.")
            return
        }
        const clave = medio + ":" + centavos
        if (solicitud.current?.clave !== clave) solicitud.current = { clave, id: crypto.randomUUID() }
        enCurso.current = true
        setGuardando(true)
        setError("")
        try {
            const response = await fetch(api + "/finanzas/" + encodeURIComponent(slug) + "/caja/" + encodeURIComponent(id) + "/cobros", {
                method: "POST",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ medio, centavos, operacion: solicitud.current.id }),
            })
            const data = await response.json().catch(() => null)
            if (!response.ok || !Number.isSafeInteger(data?.cobrado_centavos)) {
                throw new Error(data?.error || "No pudimos registrar el cobro.")
            }
            solicitud.current = undefined
            onCobro(data.cobrado_centavos)
            setMensaje("Cobro registrado.")
            setAbierto(false)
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
            {editable && <div><dt>Saldo pendiente</dt><dd>{AgendaPanel_formatMonto(pendiente / 100)}</dd></div>}
        </dl>
        {editable && pendiente > 0 && (abierto ? <form onSubmit={registrar} className="agenda-cobro-form">
            <label>Importe de este pago<input value={importe} onChange={event => setImporte(event.target.value)} inputMode="decimal" required disabled={guardando} /></label>
            <div className="agenda-payment-actions">
                <button type="button" disabled={guardando} onClick={() => setImporte((pendiente / 100).toFixed(2).replace(".", ","))}>Usar saldo pendiente</button>
            </div>
            <label>Medio de pago<select value={medio} onChange={event => setMedio(event.target.value)} disabled={guardando}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="otros">Otro medio</option>
            </select></label>
            <div className="agenda-payment-actions">
                <button type="submit" className="agenda-payment-confirm" disabled={guardando}>Guardar cobro</button>
                <button type="button" disabled={guardando} onClick={() => { setAbierto(false); setError("") }}>Volver</button>
            </div>
        </form> : <div className="agenda-payment-actions">
            <button type="button" onClick={() => { setImporte(""); setMensaje(""); setAbierto(true) }}>{cobrado > 0 ? "Registrar otro pago" : "Registrar pago o seña"}</button>
        </div>)}
        {error && <p role="alert">{error}</p>}
        {mensaje && <p role="status">{mensaje}</p>}
    </section>
}
