import * as React from "react"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import { cargarCreditos, creditosActualizados } from "./creditos-saldo"
import "./creditos-cuenta.css"

export default function MenuFooterCreditos({ baseUrl }: { baseUrl: string }) {
    const [saldo, setSaldo] = React.useState<number>()
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()

    React.useEffect(() => {
        if (!slug || !token) return
        let controller: AbortController | undefined
        function actualizarSaldo() {
            controller?.abort()
            const solicitud = new AbortController()
            controller = solicitud
            cargarCreditos(baseUrl, slug, token, solicitud.signal)
                .then(({ saldo }) => {
                    if (!solicitud.signal.aborted) setSaldo(saldo.incluidos + saldo.adicionales)
                })
                .catch(() => { if (!solicitud.signal.aborted) setSaldo(undefined) })
        }
        actualizarSaldo()
        window.addEventListener("turno_actualizado", actualizarSaldo)
        window.addEventListener(creditosActualizados, actualizarSaldo)
        return () => {
            controller?.abort()
            window.removeEventListener("turno_actualizado", actualizarSaldo)
            window.removeEventListener(creditosActualizados, actualizarSaldo)
        }
    }, [baseUrl, slug, token])

    if (!slug || !token) return null

    return <div className="turnits-creditos-resumen">
        <span>Créditos</span>
        <span className="turnits-creditos-resumen-saldo" aria-label={saldo === undefined
            ? "Saldo pendiente" : saldo.toLocaleString("es-AR") + " disponibles"}>
            {saldo?.toLocaleString("es-AR") ?? "—"}
        </span>
    </div>
}
