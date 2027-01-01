import { useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { BackButton } from "../../components/BackButton"
import { AgendaPanel_formatMonto, AgendaPanel_inputStyle, AgendaPanel_labelStyle } from "./common"
import type { Turno } from "./agenda-dias"
import { medioLocalPreferido } from "./finance-display"
import "../../components/confirmDeletion.css"
import "./confirmar-cobro-anulado.css"

type Tipo = "sena" | "otro" | "sin_cobro" | "total"
export type CobroAlAnular = { tipo: Tipo; centavos: number; medio: string }
export type Anulacion = "ausente" | "cancelar"

export function confirmarCobroAnulado(turno: Turno, accion: Anulacion, porcentaje = 30): Promise<CobroAlAnular | null> {
    return new Promise(resolve => {
        const host = document.createElement("div")
        document.body.appendChild(host)
        const root = createRoot(host)
        let resuelto = false
        const finish = (valor: CobroAlAnular | null) => {
            if (resuelto) return
            resuelto = true
            resolve(valor)
            window.setTimeout(() => { root.unmount(); host.remove() }, 0)
        }
        root.render(<ConfirmarCobroAnulado turno={turno} accion={accion} porcentaje={porcentaje} finish={finish} />)
    })
}

export function ConfirmarCobroAnulado({ turno, accion, porcentaje, finish }: {
    turno: Turno; accion: Anulacion; porcentaje: number; finish: (valor: CobroAlAnular | null) => void
}) {
    const dialog = useRef<HTMLDialogElement>(null)
    const [tipo, setTipo] = useState<Tipo | "">("")
    const [importe, setImporte] = useState("")
    const [medio, setMedio] = useState(() => medioLocalPreferido(turno))
    const [error, setError] = useState("")
    const total = Math.round((Number(turno.precio_cobrado) || 0) * 100)
    const recibido = turno.cobrado_centavos ?? Math.round((Number(turno.monto_pagado) || 0) * 100)
    const verificado = turno.metodo_pago === "mercadopago" && turno.pago_estado === "aprobado"
        ? Math.round((Number(turno.monto_pagado) || 0) * 100) : 0
    const tasa = Number(turno.porcentaje_sena) || porcentaje
    const senaRegistrada = turno.tipo_cobro === "sena" && turno.pago_estado === "aprobado" ? Math.round((Number(turno.monto_pagado) || 0) * 100) : 0
    const sena = senaRegistrada > 0 && senaRegistrada < total ? senaRegistrada : Math.round(total * (tasa > 0 && tasa < 100 ? tasa : 30) / 100)
    useEffect(() => {
        const node = dialog.current
        node?.showModal()
        return () => { if (node?.open) node.close() }
    }, [])
    function elegir(valor: Tipo | "") {
        setTipo(valor); setError("")
        if (valor === "otro") setImporte(recibido > 0 && recibido < total ? String(recibido / 100) : "")
    }
    function confirmar() {
        const [entero, decimal = ""] = importe.trim().split(/[,.]/)
        const monto = tipo === "sena" ? sena : tipo === "total" ? total : tipo === "sin_cobro" ? 0 :
            /^\d{1,10}([,.]\d{1,2})?$/.test(importe.trim()) ? Number(entero) * 100 + Number(decimal.padEnd(2, "0")) : NaN
        if (!tipo || !Number.isSafeInteger(monto) || (tipo !== "sin_cobro" && tipo !== "total" && (monto <= 0 || monto >= total))) {
            setError("Elegí el estado de pago e ingresá un importe válido."); return
        }
        if (monto < verificado) {
            setError("No podés registrar menos de lo que confirmó Mercado Pago."); return
        }
        finish({ tipo, centavos: monto, medio })
    }
    return <dialog ref={dialog} className="turnits-delete-dialog agenda-cobro-anulado" aria-labelledby="agenda-anulado-titulo"
        onCancel={event => { event.preventDefault(); finish(null) }} onClose={() => finish(null)}>
        <BackButton floating autoFocus onClick={() => finish(null)} aria-label="Volver" />
        <h2 id="agenda-anulado-titulo">{accion === "ausente" ? "Marcar como ausente" : "Cancelar turno"}</h2>
        <p>¿Qué importe quedó cobrado?</p>
        <strong className="agenda-cobro-anulado-total">{AgendaPanel_formatMonto(total / 100)}</strong>
        {verificado > 0 && <small>Mercado Pago confirmó {AgendaPanel_formatMonto(verificado / 100)}. Este importe no se modifica ni se reembolsa desde acá.</small>}
        <form onSubmit={event => { event.preventDefault(); confirmar() }}>
            <label style={AgendaPanel_labelStyle}>Estado del pago
                <select style={AgendaPanel_inputStyle} value={tipo} onChange={event => elegir(event.target.value as Tipo | "")}>
                    <option value="" disabled>Seleccionar estado</option>
                    <option value="sena" disabled={sena <= 0 || sena >= total || sena < verificado}>Seña · {AgendaPanel_formatMonto(sena / 100)}</option>
                    <option value="sin_cobro" disabled={verificado > 0}>Sin pago</option>
                    <option value="otro" disabled={total <= 0 || verificado >= total}>Otro importe</option>
                    {total > 0 && <option value="total">Pago completo (ya recibido)</option>}
                </select>
            </label>
            {tipo === "otro" && <label style={AgendaPanel_labelStyle}>Importe recibido
                <input style={AgendaPanel_inputStyle} inputMode="decimal" value={importe} placeholder="0,00"
                    onChange={event => { setImporte(event.target.value); setError("") }} />
            </label>}
            {tipo && <label style={AgendaPanel_labelStyle}>Medio del cobro o ajuste
                <select style={AgendaPanel_inputStyle} value={medio} onChange={event => setMedio(event.target.value)}>
                    <option value="otros">Sin especificar</option><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option>
                </select>
            </label>}
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={!tipo} className="turnits-delete-confirm is-destructive">
                {accion === "ausente" ? "Confirmar ausencia" : "Confirmar cancelación"}
            </button>
        </form>
    </dialog>
}
