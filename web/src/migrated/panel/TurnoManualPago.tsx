import { useState } from "react"
import { AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"
import "./agenda-manual.css"

export function TurnoManualPago({ value, onChange, disabled, total, onSenaChange }: {
    value: string; onChange: (value: string) => void; disabled: boolean
    total?: number; onSenaChange?: (centavos: number | null) => void
}) {
    const [modo, setModo] = useState("none")
    const [sena, setSena] = useState("")
    const admiteSena = !!onSenaChange && Number(total) > 0
    const pago = disabled || value === "none" ? "none" : modo === "sena" && admiteSena ? "sena" : "total"
    return <fieldset className="agenda-manual-payment" disabled={disabled}>
        <legend>Cobro del turno</legend>
        <label style={AgendaPanel_labelStyle}>
            Importe recibido
            <select value={pago} style={AgendaPanel_inputStyle} onChange={event => {
                const siguiente = event.target.value
                setModo(siguiente)
                setSena("")
                onSenaChange?.(siguiente === "sena" ? 0 : null)
                onChange(siguiente === "none" ? "none" : value === "none" ? "efectivo" : value)
            }}>
                <option value="none">Nada todavía</option>
                <option value="total">Pago completo</option>
                {admiteSena && <option value="sena">Seña</option>}
            </select>
        </label>
        {pago === "sena" && <label style={AgendaPanel_labelStyle}>
            Importe de la seña
            <input required type="number" min="0.01" max={(Math.round(Number(total) * 100) - 1) / 100}
                step="0.01" inputMode="decimal" value={sena} style={AgendaPanel_inputStyle}
                onChange={event => {
                    setSena(event.target.value)
                    onSenaChange?.(Math.round(Number(event.target.value) * 100))
                }} />
        </label>}
        {pago !== "none" && <label style={AgendaPanel_labelStyle}>
            Medio de pago
            <select value={value} style={AgendaPanel_inputStyle} onChange={event => onChange(event.target.value)}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
            </select>
        </label>}
    </fieldset>
}
