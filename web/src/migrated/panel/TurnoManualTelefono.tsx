import { useId } from "react"
import { PHONE_COUNTRIES, parsePhoneInput, phoneCountry, phoneHint, validNationalPhone } from "../../shared/phone-policy.js"
import { AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"
import "./turno-manual-telefono.css"

type ManualPhone = { code: string; digits: string }
export const emptyManualPhone: ManualPhone = { code: "AR", digits: "" }

export function manualPhoneNumber(value: ManualPhone) {
    const country = phoneCountry(value.code)
    if (!country || !validNationalPhone(value.digits, country.code)) return ""
    // Register and booking store the country code and national number as digits.
    return country.dial.slice(1) + value.digits
}

export function ManualPhoneField({ value, onChange }: {
    value: ManualPhone
    onChange: (value: ManualPhone) => void
}) {
    const id = useId()
    const country = phoneCountry(value.code) ?? PHONE_COUNTRIES[0]
    const invalid = Boolean(value.digits && !manualPhoneNumber(value))

    function changePhone(raw: string) {
        const prefixed = /^\s*(?:\+|00)/.test(raw)
        const international = raw.trim().replace(/^(?:\+|00)/, "").replace(/\D/g, "")
        if (prefixed && international && !PHONE_COUNTRIES.some(option => international.startsWith(option.dial.slice(1)))) {
            onChange({ code: "", digits: international })
            return
        }
        const { code, digits } = parsePhoneInput(raw, country.code)
        onChange({ code, digits })
    }

    return (
        <div style={AgendaPanel_labelStyle}>
            <label htmlFor={id}>Teléfono (opcional)</label>
            <div className="manual-phone" style={AgendaPanel_inputStyle}>
                <div className="manual-phone-country">
                    <span aria-hidden="true">
                        <img src={"/assets/flags/" + country.code.toLowerCase() + ".svg"} alt="" width={24} height={18} />
                        {country.dial}
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor"><path d="m2 4 4 4 4-4" /></svg>
                    </span>
                    <select aria-label="País del teléfono" autoComplete="tel-country-code"
                        value={country.code} onChange={event => onChange({ ...value, code: event.target.value })}>
                        {PHONE_COUNTRIES.map(option => (
                            <option key={option.code} value={option.code}>{option.name} ({option.dial})</option>
                        ))}
                    </select>
                </div>
                <input id={id} type="tel" inputMode="tel" autoComplete="tel-national"
                    value={value.digits} placeholder="Código de área y número"
                    onChange={event => changePhone(event.target.value)}
                    onPaste={event => {
                        event.preventDefault()
                        changePhone(event.clipboardData.getData("text"))
                    }}
                    aria-describedby={id + "-help"} aria-invalid={invalid || undefined} />
            </div>
            <small id={id + "-help"} className="manual-phone-hint">{value.code ? (country.code === "AR" ? "Código de área y número, sin 0 ni 15." : phoneHint(country.code)) : "El prefijo pegado no está disponible. Elegí un país e ingresá el número local."}</small>
        </div>
    )
}
