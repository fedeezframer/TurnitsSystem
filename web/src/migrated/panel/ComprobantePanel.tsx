import BookingReceipt from "../../components/BookingReceipt"
import type { ComponentProps } from "react"
import "./comprobante-panel.css"

export function ComprobantePanel({ etiqueta = "Comprobante de reserva", ...props }: ComponentProps<typeof BookingReceipt> & { etiqueta?: string }) {
    return <details className="panel-comprobante">
        <summary>
            <span className="panel-comprobante-icono" aria-hidden="true">
                <img src="/assets/account/uix-sharp_purchase-agreement.svg" width="17" height="17" alt="" />
            </span>
            <span>{etiqueta}</span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
        </summary>
        <div className="panel-comprobante-contenido"><BookingReceipt {...props} /></div>
    </details>
}
