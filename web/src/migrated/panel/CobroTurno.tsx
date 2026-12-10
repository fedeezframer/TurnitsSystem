import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useEffect, useRef, useState } from "react"
import { AgendaPanel_formatMonto, AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"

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
    const [error, setError] = useState("")
    const [guardando, setGuardando] = useState(false)
    const enCurso = useRef(false)
    const reducirMovimiento = useReducedMotion()
    const duracion = reducirMovimiento ? 0 : 0.2
    const tasa = porcentaje > 0 && porcentaje < 100 ? porcentaje : 30
    const sena = Math.round(precio * tasa)
    useEffect(() => { setModo(valorGuardado) }, [valorGuardado])

    async function guardar(tipo: EstadoCobro, centavos: number) {
        if (enCurso.current || !editable || (tipo === valorGuardado && centavos === calculado)) return
        if (centavos < 1 || (tipo !== "total" && centavos >= total)) {
            setError("Ingresá un importe mayor a cero y menor que el precio del turno.")
            return
        }
        enCurso.current = true
        setGuardando(true)
        setError("")
        try {
            const url = api + "/finanzas/" + encodeURIComponent(slug) + "/caja/" + encodeURIComponent(id)
            const response = await fetch(url, {
                method: "PUT",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ editar_estado: true, tipo, centavos }),
            })
            const data = await response.json().catch(() => null)
            if (!response.ok || !Number.isSafeInteger(data?.turno?.importe) || !Number.isSafeInteger(data?.turno?.computado_centavos)) {
                throw new Error(data?.error || "No pudimos guardar el estado del pago.")
            }
            onCobro(data.turno.importe, data.turno.computado_centavos, tipo)
        } catch (e) {
            if (tipo !== "otro") setModo(valorGuardado)
            setError(e instanceof Error ? e.message : "No pudimos guardar el estado del pago.")
        } finally {
            enCurso.current = false
            setGuardando(false)
        }
    }

    function elegir(tipo: EstadoCobro) {
        setModo(tipo)
        setError("")
        if (tipo === "otro") {
            setImporte(estado === "otro" ? String(calculado / 100) : "")
            return
        }
        void guardar(tipo, tipo === "total" ? total : sena)
    }

    function guardarImporte() {
        if (modo !== "otro") return
        const valor = importe.trim()
        if (!valor) return
        const [entero, decimal = ""] = valor.split(/[,.]/)
        const centavos = /^\d{1,10}([,.]\d{1,2})?$/.test(valor) ? Number(entero) * 100 + Number(decimal.padEnd(2, "0")) : 0
        void guardar("otro", centavos)
    }

    return <motion.section className="agenda-cobro agenda-reservation-facts" aria-label="Cobro del turno"
        initial={reducirMovimiento ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: duracion }}>
        <dl className="agenda-cobro-resumen">
            <div><dt>Importe recibido</dt><dd>{AgendaPanel_formatMonto(cobrado / 100)}</dd></div>
            {(!editable || total <= 0) && <div><dt>Estado del pago</dt><dd>{valorGuardado ? etiquetas[valorGuardado] : "Sin estado registrado"}</dd></div>}
            <div><dt>Saldo pendiente</dt><dd>{AgendaPanel_formatMonto(Math.max(0, total - calculado) / 100)}</dd></div>
        </dl>
        {editable && total > 0 && <form className="agenda-cobro-form" aria-busy={guardando}
            onSubmit={event => { event.preventDefault(); guardarImporte() }}>
            <label style={AgendaPanel_labelStyle}>Estado del pago
                <select value={modo} disabled={guardando} style={AgendaPanel_inputStyle}
                    onChange={event => elegir(event.target.value as EstadoCobro)}>
                    <option value="" disabled>Elegí un estado</option>
                    {Object.entries(etiquetas).map(([tipo, label]) => <option key={tipo} value={tipo}>{label}</option>)}
                </select>
            </label>
            <AnimatePresence initial={false} mode="wait">
                {modo === "otro" && <motion.div key="importe" className="agenda-manual-custom"
                    initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: duracion }}>
                    <label style={AgendaPanel_labelStyle}>Importe del pago
                        <span className="agenda-manual-currency">
                            <span aria-hidden="true">$</span>
                            <input value={importe} inputMode="decimal" placeholder="0,00" disabled={guardando}
                                style={{ ...AgendaPanel_inputStyle, paddingLeft: 36 }}
                                onChange={event => { setImporte(event.target.value); setError("") }}
                                onBlur={event => { if (event.relatedTarget?.tagName !== "SELECT") guardarImporte() }} />
                        </span>
                    </label>
                </motion.div>}
                {modo === "sena" && <motion.small key="sena" className="agenda-cobro-sena"
                    initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: duracion }}>
                    Seña {AgendaPanel_formatMonto(sena / 100)}
                </motion.small>}
            </AnimatePresence>
        </form>}
        {error && <p role="alert">{error}</p>}
    </motion.section>
}
