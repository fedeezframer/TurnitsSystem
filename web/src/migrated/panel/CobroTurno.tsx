import { useEffect, useRef, useState } from "react"
import { AgendaPanel_formatMonto } from "./common"

export type EstadoCobro = "total" | "sena" | "otro"
const etiquetas = { total: "Pago completo", sena: "Seña", otro: "Otro importe" }

export function CobroTurno({ api, slug, token, id, precio, cobrado, computado, porcentaje = 30, estado, editable, onCobro }: {
    api: string; slug: string; token: string; id: string; precio: number; cobrado: number; computado?: number; porcentaje?: number;
    estado?: EstadoCobro | null; editable: boolean; onCobro: (cobrado: number, computado: number, estado: EstadoCobro) => void
}) {
    const total = Math.round(precio * 100)
    const calculado = computado ?? cobrado
    const automatico = calculado >= total && total > 0 ? "total" : ""
    const valorGuardado = estado || automatico
    const [modo, setModo] = useState<EstadoCobro | "">(valorGuardado)
    const [importe, setImporte] = useState(estado === "otro" ? String(calculado / 100) : "")
    const [mensaje, setMensaje] = useState("")
    const [error, setError] = useState("")
    const [guardando, setGuardando] = useState(false)
    const enCurso = useRef(false)
    const tasa = porcentaje > 0 && porcentaje < 100 ? porcentaje : 30
    const valor = importe.trim()
    const [entero, decimal = ""] = valor.split(/[,.]/)
    const otro = /^\d{1,10}([,.]\d{1,2})?$/.test(valor) ? Number(entero) * 100 + Number(decimal.padEnd(2, "0")) : 0
    const centavos = modo === "total" ? total : modo === "sena" ? Math.round(precio * tasa) : otro
    useEffect(() => { setModo(valorGuardado) }, [valorGuardado])

    async function guardar(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (enCurso.current || !editable || !modo) return
        if (centavos < 1 || (modo !== "total" && centavos >= total)) {
            setError("Ingresá un importe mayor a cero y menor que el precio del turno.")
            return
        }
        enCurso.current = true
        setGuardando(true)
        setError("")
        setMensaje("")
        try {
            const url = api + "/finanzas/" + encodeURIComponent(slug) + "/caja/" + encodeURIComponent(id)
            const response = await fetch(url, {
                method: "PUT",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ editar_estado: true, tipo: modo, centavos }),
            })
            const data = await response.json().catch(() => null)
            if (!response.ok || !Number.isSafeInteger(data?.turno?.importe) || !Number.isSafeInteger(data?.turno?.computado_centavos)) {
                throw new Error(data?.error || "No pudimos guardar el estado del pago.")
            }
            onCobro(data.turno.importe, data.turno.computado_centavos, modo)
            setMensaje("Estado del pago guardado.")
        } catch (e) {
            setError(e instanceof Error ? e.message : "No pudimos guardar el estado del pago.")
        } finally {
            enCurso.current = false
            setGuardando(false)
        }
    }

    return <section className="agenda-cobro agenda-reservation-facts" aria-label="Cobro del turno">
        <dl className="agenda-cobro-resumen">
            <div><dt>Importe recibido</dt><dd>{AgendaPanel_formatMonto(cobrado / 100)}</dd></div>
            {(!editable || total <= 0) && <div><dt>Estado del pago</dt><dd>{valorGuardado ? etiquetas[valorGuardado] : "Sin estado registrado"}</dd></div>}
            <div><dt>Saldo pendiente</dt><dd>{AgendaPanel_formatMonto(Math.max(0, total - calculado) / 100)}</dd></div>
        </dl>
        {editable && total > 0 && <form onSubmit={guardar} className="agenda-cobro-form">
            <label>Estado del pago<select value={modo} disabled={guardando} onChange={event => {
                setModo(event.target.value as EstadoCobro)
                setError("")
                setMensaje("")
            }}>
                <option value="" disabled>Elegí un estado</option>
                {Object.entries(etiquetas).map(([tipo, label]) => <option key={tipo} value={tipo}>{label}</option>)}
            </select></label>
            {modo === "otro" && <label>Importe del pago<input value={importe} onChange={event => setImporte(event.target.value)} inputMode="decimal" required disabled={guardando} /></label>}
            {modo === "sena" && <p>{AgendaPanel_formatMonto(centavos / 100)}</p>}
            <div className="agenda-payment-actions">
                <button type="submit" className="agenda-payment-confirm" disabled={guardando || !modo || (modo === valorGuardado && centavos === calculado)}>Guardar estado</button>
            </div>
        </form>}
        {error && <p role="alert">{error}</p>}
        {mensaje && <p role="status">{mensaje}</p>}
    </section>
}
