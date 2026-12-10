import * as React from "react"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import { cargarCreditos, creditosActualizados } from "./creditos-saldo"
import CreditosCuenta from "./creditos-cuenta"

export default function MenuFooterCreditos({ baseUrl }: { baseUrl: string }) {
    const [saldo, setSaldo] = React.useState<number>()
    const [abierto, setAbierto] = React.useState(false)
    const boton = React.useRef<HTMLButtonElement>(null)
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()

    React.useEffect(() => {
        if (abierto || !slug || !token) return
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
    }, [abierto, baseUrl, slug, token])

    if (!slug || !token) return null

    return <>
        <button ref={boton} type="button" className="turnits-creditos-resumen" aria-haspopup="dialog"
            aria-label={saldo === undefined ? "Créditos" : "Créditos, " + saldo.toLocaleString("es-AR") + " disponibles"}
            onClick={() => setAbierto(true)}>
            <span className="turnits-creditos-resumen-icono" aria-hidden="true">
                <img src="/assets/account/akar-icons_ticket.svg" width="18" height="18" alt="" />
            </span>
            <span className="turnits-creditos-resumen-texto">
                <strong>Créditos</strong>
                <small>Turnos manuales</small>
            </span>
            <span className="turnits-creditos-resumen-saldo" aria-hidden="true">{saldo?.toLocaleString("es-AR") ?? "—"}</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </button>
        {abierto && <CreditosCuenta baseUrl={baseUrl} slug={slug} token={token} onClose={() => {
                setAbierto(false)
                window.requestAnimationFrame(() => boton.current?.focus())
            }} />}
    </>
}
