import { AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"
import "./agenda-manual.css"

export function TurnoManualPago({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
    return <fieldset className="agenda-manual-payment" disabled={disabled}>
        <legend>Cobro del turno</legend>
        <label style={AgendaPanel_labelStyle}>
            Importe recibido
            <select value={value === "none" || disabled ? "none" : "total"} style={AgendaPanel_inputStyle}
                onChange={event => onChange(event.target.value === "total" ? "efectivo" : "none")}>
                <option value="none">Nada todavía</option>
                <option value="total">El total del servicio</option>
            </select>
        </label>
        {value !== "none" && !disabled ? <label style={AgendaPanel_labelStyle}>
            Medio de pago
            <select value={value} style={AgendaPanel_inputStyle}
                onChange={event => onChange(event.target.value)}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
            </select>
        </label> : !disabled && <small>Si recibiste una seña, agendá el turno y registrá el importe desde su detalle.</small>}
    </fieldset>
}
