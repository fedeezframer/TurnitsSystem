import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useEffect, useRef, useState } from "react"
import { medioLocalPreferido, pagoPresentacion } from "./finance-display"
import { AgendaPanel_formatMonto, AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"

export type EstadoCobro = "total" | "sena" | "otro" | "sin_cobro"
const etiquetas = { total: "Pago completo", sena: "Seña", otro: "Otro importe", sin_cobro: "Sin pago" }

export function CobroTurno({ api, slug, token, id, precio, cobrado, computado, porcentaje = 30, estado, editable, anulada, finalizado, estimado, verificado = 0, medioInicial, onCobro }: {
    api: string; slug: string; token: string; id: string; precio: number; cobrado: number; computado?: number; porcentaje?: number;
    estado?: EstadoCobro | null; editable: boolean; anulada?: boolean; finalizado?: boolean; estimado?: boolean; verificado?: number; medioInicial?: string | null; onCobro: (cobrado: number, computado: number, estado: EstadoCobro, medio?: string | null) => void
}) {
    const total = Math.round(precio * 100)
    const presentacion = pagoPresentacion({ total, recibido: cobrado, computado, estado, estimado, finalizado, anulado: anulada, porcentaje })
    const { porDefecto, importe: calculado, sena } = presentacion
    const valorGuardado = presentacion.tipo as EstadoCobro
    const [modo, setModo] = useState<EstadoCobro>(valorGuardado)
    const [importe, setImporte] = useState(valorGuardado === "otro" ? String(calculado / 100) : "")
    const [error, setError] = useState("")
    const [guardando, setGuardando] = useState(false)
    const [medio, setMedio] = useState(() => medioLocalPreferido({ medio_cobro: medioInicial }))
    useEffect(() => setMedio(medioLocalPreferido({ medio_cobro: medioInicial })), [medioInicial])
    const enCurso = useRef(false)
    const reducirMovimiento = useReducedMotion()
    const duracion = reducirMovimiento ? 0 : 0.2
    useEffect(() => {
        setModo(valorGuardado)
        if (valorGuardado === "otro") setImporte(String(calculado / 100))
    }, [valorGuardado, calculado])

    async function guardar(tipo: EstadoCobro, centavos: number) {
        if (enCurso.current || !editable || (!porDefecto && tipo === valorGuardado && centavos === calculado)) return
        if (tipo !== "sin_cobro" && (centavos < 1 || (tipo !== "total" && centavos >= total))) {
            setError("Ingresá un importe mayor a cero y menor que el precio del turno.")
            return
        }
        if (centavos < verificado) { setError("No podés registrar menos de lo que confirmó Mercado Pago."); return }
        enCurso.current = true
        setGuardando(true)
        setError("")
        try {
            const url = api + "/finanzas/" + encodeURIComponent(slug) + "/caja/" + encodeURIComponent(id)
            const response = await fetch(url, {
                method: "PUT",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ editar_estado: true, tipo, centavos, medio }),
            })
            const data = await response.json().catch(() => null)
            if (!response.ok || !Number.isSafeInteger(data?.turno?.importe) || !Number.isSafeInteger(data?.turno?.computado_centavos)) {
                throw new Error(data?.error || "No pudimos guardar el estado del pago.")
            }
            onCobro(data.turno.importe, data.turno.computado_centavos, data.turno.estado_cobro ?? tipo, data.turno.medio_cobro)
            window.dispatchEvent(new Event("turno_actualizado"))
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
            setImporte(calculado > 0 && calculado < total ? String(calculado / 100) : "")
            return
        }
        void guardar(tipo, importeDelEstado(tipo))
    }

    const importeDelEstado = (tipo: EstadoCobro) => tipo === "total" ? total : tipo === "sena" ? sena : 0
    const selectorMedio = <label style={AgendaPanel_labelStyle}>Medio del cobro o ajuste
        <select style={AgendaPanel_inputStyle} value={medio} onChange={event => setMedio(event.target.value)} disabled={guardando}>
            <option value="otros">Sin especificar</option>
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
        </select>
    </label>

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
            <div><dt>Importe del turno</dt><dd>{AgendaPanel_formatMonto(precio)}</dd></div>
            <div><dt>Importe recibido</dt><dd>{AgendaPanel_formatMonto(cobrado / 100)}</dd></div>
            {(!editable || total <= 0) && <div><dt>Estado del pago</dt><dd>{presentacion.etiqueta}</dd></div>}
            {!anulada && <div><dt>Saldo pendiente</dt><dd>{AgendaPanel_formatMonto(Math.max(0, total - calculado) / 100)}</dd></div>}

        </dl>
        {porDefecto && <small>Pago completo por defecto. El importe estimado todavía no figura contabilizado en Caja.</small>}
        {editable && total > 0 && <form className="agenda-cobro-form" aria-busy={guardando}
            onSubmit={event => {
                event.preventDefault()
                if (modo === "otro") guardarImporte()
            }}>
            <div className="agenda-payment-status">{selectorMedio}</div>
            <label className="agenda-payment-status" style={AgendaPanel_labelStyle}>Estado del pago
                <select value={modo} disabled={guardando} style={AgendaPanel_inputStyle}
                    onChange={event => elegir(event.target.value as EstadoCobro)}>
                    {Object.entries(etiquetas).map(([tipo, label]) => <option key={tipo} value={tipo} disabled={(tipo === "sin_cobro" && verificado > 0) || (tipo === "sena" && (sena < verificado || sena >= total || sena <= 0)) || (tipo === "otro" && verificado >= total)}>
                        {tipo === "total" && porDefecto ? presentacion.etiqueta : tipo === "sin_cobro" && finalizado && !anulada ? "Sin pago (fiado)" : label}
                    </option>)}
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
                                onBlur={event => {
                                    if (!(event.relatedTarget instanceof HTMLSelectElement)) guardarImporte()
                                }}
                                />
                        </span>
                    </label>
                    <small>El importe se guarda al salir del campo.</small>
                </motion.div>}
                {modo === "sena" && <motion.small key="sena" className="agenda-cobro-sena"
                    initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: duracion }}>
                    Seña {AgendaPanel_formatMonto((valorGuardado === "sena" ? calculado : sena) / 100)}
                </motion.small>}
            </AnimatePresence>
        </form>}
        {error && <p role="alert">{error}</p>}
    </motion.section>
}
