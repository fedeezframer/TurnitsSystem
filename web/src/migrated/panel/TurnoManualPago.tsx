import { AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"

export function TurnoManualPago({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
    return <label style={AgendaPanel_labelStyle}>
        Medio de pago
        <select value={disabled ? "none" : value} style={AgendaPanel_inputStyle} disabled={disabled}
            onChange={event => onChange(event.target.value)}>
            <option value="none">Sin cobro registrado</option>
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
        </select>
    </label>
}
