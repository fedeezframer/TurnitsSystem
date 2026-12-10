import { useRef, useState } from "react"
import { AgendaPanel_formatMonto } from "./common"

type Modo = "total" | "sena" | "otro"

export function CobroTurno({ api, slug, token, id, precio, cobrado, computado, porcentaje = 30, editable, onCobro }: {
    api: string; slug: string; token: string; id: string; precio: number; cobrado: number; computado?: number; porcentaje?: number;
    editable: boolean; onCobro: (total: number) => void
}) {
    const total = Math.round(precio * 100)
    const calculado = computado ?? cobrado
    const pendiente = Math.max(0, total - cobrado)
    const [modo, setModo] = useState<Modo>("total")
    const [importe, setImporte] = useState("")
    const [medio, setMedio] = useState("efectivo")
    const [mensaje, setMensaje] = useState("")
    const [error, setError] = useState("")
    const [guardando, setGuardando] = useState(false)
    const enCurso = useRef(false)
    const solicitud = useRef<{ clave: string; id: string }>()
    const tasa = porcentaje > 0 && porcentaje < 100 ? porcentaje : 30
    const senaPendiente = Math.max(0, Math.round(precio * tasa) - cobrado)
    const valor = importe.trim()
    const [entero, decimal = ""] = valor.split(/[,.]/)
    const otro = /^\d{1,10}([,.]\d{1,2})?$/.test(valor) ? Number(entero) * 100 + Number(decimal.padEnd(2, "0")) : 0
    const centavos = modo === "total" ? pendiente : modo === "sena" ? senaPendiente : otro

    async function registrar(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (enCurso.current || !editable) return
        if (centavos < 1 || centavos > pendiente) {
            setError(modo === "sena" ? "La seña ya está cubierta." : "Ingresá un importe válido dentro del saldo pendiente.")
            return
        }
        const clave = medio + ":" + centavos
        if (solicitud.current?.clave !== clave) solicitud.current = { clave, id: crypto.randomUUID() }
        enCurso.current = true
        setGuardando(true)
        setError("")
        setMensaje("")
        try {
            const url = api + "/finanzas/" + encodeURIComponent(slug) + "/caja/" + encodeURIComponent(id) + "/cobros"
            const response = await fetch(url, {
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
            setImporte("")
            setMensaje("Cobro registrado.")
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
            {total > 0 && calculado >= total && <div><dt>Estado del pago</dt><dd>Pago completo</dd></div>}
            {calculado > cobrado && <div><dt>Computado automáticamente</dt><dd>{AgendaPanel_formatMonto(calculado / 100)}</dd></div>}
            {editable && <div><dt>Saldo pendiente</dt><dd>{AgendaPanel_formatMonto(Math.max(0, total - calculado) / 100)}</dd></div>}
        </dl>
        {editable && pendiente > 0 && <form onSubmit={registrar} className="agenda-cobro-form">
            <label>Tipo de pago<select value={modo} disabled={guardando} onChange={event => {
                setModo(event.target.value as Modo)
                setError("")
                setMensaje("")
            }}>
                <option value="total">Pago completo</option>
                <option value="sena">Seña</option>
                <option value="otro">Otro importe</option>
            </select></label>
            <label>Medio de pago<select value={medio} onChange={event => setMedio(event.target.value)} disabled={guardando}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="otros">Otro medio</option>
            </select></label>
            {modo === "otro" && <label>Importe de este pago<input value={importe} onChange={event => setImporte(event.target.value)} inputMode="decimal" required disabled={guardando} /></label>}
            {modo !== "otro" && <p>{centavos > 0 ? AgendaPanel_formatMonto(centavos / 100) : "La seña ya está cubierta."}</p>}
            <div className="agenda-payment-actions">
                <button type="submit" className="agenda-payment-confirm" disabled={guardando || centavos < 1}>Guardar cobro</button>
            </div>
        </form>}
        {error && <p role="alert">{error}</p>}
        {mensaje && <p role="status">{mensaje}</p>}
    </section>
}
