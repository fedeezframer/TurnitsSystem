import { motion, useReducedMotion } from "framer-motion"
import { AgendaPanel_formatMonto, AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"
import "./agenda-manual.css"

export type Recibido = { modo: "automatico" | "none" | "total" | "sena" | "otro"; importe: string; medio: string }
export const recibidoVacio: Recibido = { modo: "automatico", importe: "", medio: "transferencia" }

export function importeParcial(pago: Recibido, total: number, porcentaje = 30) {
    if (pago.modo === "sena") {
        const tasa = porcentaje > 0 && porcentaje < 100 ? porcentaje : 30
        return Math.round(total * tasa)
    }
    if (pago.modo === "otro") {
        return /^\d+([,.]\d{1,2})?$/.test(pago.importe)
            ? Math.round(Number(pago.importe.replace(",", ".")) * 100)
            : 0
    }
    return null
}

export function TurnoManualPago({ pago, onChange, disabled, total, porcentaje }: {
    pago: Recibido; onChange: (pago: Recibido) => void; disabled: boolean
    total: number; porcentaje?: number
}) {
    const reducirMovimiento = useReducedMotion()
    const parcial = importeParcial(pago, total, porcentaje)
    const totalFormateado = AgendaPanel_formatMonto(total)
    const maximo = (Math.round(total * 100) - 1) / 100
    return <fieldset className="agenda-manual-payment" disabled={disabled || !(total > 0)}>
        <label style={AgendaPanel_labelStyle}>
            Estado de pago
            <select value={pago.modo} style={AgendaPanel_inputStyle} onChange={event =>
                onChange({ ...pago, modo: event.target.value as Recibido["modo"] })}>
                <option value="automatico">Pago completo al finalizar (automático)</option>
                <option value="total">Pago completo recibido</option>
                <option value="none">Sin pago (fiado)</option>
                <option value="sena">Seña</option>
                <option value="otro">Otro importe</option>
            </select>
        </label>
        {pago.modo === "automatico" && <small>Transferencia por defecto al finalizar el turno.</small>}
        {pago.modo === "total" && <small>Total recibido {totalFormateado}</small>}
        {pago.modo === "sena" && <small>Seña recibida {AgendaPanel_formatMonto((parcial ?? 0) / 100)}</small>}
            {pago.modo === "otro" && <motion.div className="agenda-manual-custom" key="importe"
                initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                transition={{ duration: reducirMovimiento ? 0 : .2 }}>
                <label style={AgendaPanel_labelStyle}>
                    Importe recibido
                    <span className="agenda-manual-currency">
                        <span aria-hidden="true">$</span>
                        <input className="svc-input" type="number" inputMode="decimal" required min="0.01" max={maximo}
                            step="0.01" placeholder="0,00" value={pago.importe}
                            style={{ ...AgendaPanel_inputStyle, paddingLeft: 36 }}
                            onChange={event => onChange({ ...pago, importe: event.target.value })} />
                    </span>
                </label>
            </motion.div>}
        {pago.modo !== "none" && pago.modo !== "automatico" && <label style={AgendaPanel_labelStyle}>
            Medio de pago
            <select value={pago.medio} style={AgendaPanel_inputStyle} onChange={event => onChange({ ...pago, medio: event.target.value })}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
            </select>
        </label>}
    </fieldset>
}
