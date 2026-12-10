import { useEffect, useRef, useState } from "react"
import { BackButton } from "../../components/BackButton"
import { createPortal } from "react-dom"
import { cargarCreditos, creditosActualizados, creditosUrl, type Creditos, type Paquete } from "./creditos-saldo"

import "./creditos-cuenta.css"

const pesos = new Intl.NumberFormat("es-AR", {
    style: "currency", currency: "ARS", maximumFractionDigits: 0,
})

const precioUnitario = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 })

export default function CreditosCuenta({ baseUrl, slug, token, onClose }: {
    baseUrl: string; slug: string; token: string; onClose: () => void
}) {
    const [datos, setDatos] = useState<Creditos>()
    const [compra, setCompra] = useState<number>()
    const [aviso, setAviso] = useState("")
    const [error, setError] = useState("")
    const dialogo = useRef<HTMLDialogElement>(null)
    const bloqueado = useRef(false)
    const url = creditosUrl(baseUrl, slug)

    useEffect(() => { dialogo.current?.showModal() }, [])

    useEffect(() => {
        if (!slug || !token) return
        const controller = new AbortController()
        const headers = { Authorization: "Bearer " + token }
        const params = new URLSearchParams(window.location.search)
        const id = params.get("compra_creditos")
        let timer: number | undefined
        const cargar = async () => {
            const saldo = await cargarCreditos(baseUrl, slug, token, controller.signal)
            if (!controller.signal.aborted) setDatos(saldo)
        }
        const consultarCompra = async (intento: number) => {
            try {
                const response = await fetch(url + "/compra/" + encodeURIComponent(id || ""), {
                    headers, cache: "no-store", signal: controller.signal,
                })
                if (!response.ok) throw Error()
                const data = await response.json()
                if (data.estado === "acreditada") {
                    setAviso("Se acreditaron " + data.creditos + " créditos.")
                    await cargar()
                    if (!controller.signal.aborted) window.dispatchEvent(new Event(creditosActualizados))
                } else if (data.estado === "revocada") {
                    setAviso("El pago fue revertido.")
                } else {
                    setAviso("El saldo se actualiza cuando Mercado Pago confirma el pago.")
                    if (intento < 8) timer = window.setTimeout(() => void consultarCompra(intento + 1), 3000)
                }
            } catch {
                if (!controller.signal.aborted) setAviso("No pudimos consultar el pago. Volvé a abrir la agenda para revisar el saldo.")
            }
        }
        void cargar().catch(() => { if (!controller.signal.aborted) setError("No pudimos consultar el saldo.") })
        if (id && params.get("estado_creditos") !== "cancelada") void consultarCompra(1)
        return () => { controller.abort(); window.clearTimeout(timer) }
    }, [baseUrl, url, slug, token])

    async function comprar(paquete: Paquete) {
        if (bloqueado.current) return
        bloqueado.current = true
        setCompra(paquete.creditos)
        setError("")
        try {
            const response = await fetch(url + "/compra", {
                method: "POST",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ creditos: paquete.creditos }),
            })
            const data = await response.json()
            if (!response.ok) throw Error(data.error)
            const destino = new URL(data.url)
            if (destino.protocol !== "https:" || destino.hostname !== "www.mercadopago.com.ar") throw Error()
            window.location.assign(destino.href)
        } catch (err) {
            setError(err instanceof Error && err.message ? err.message : "No pudimos abrir el pago.")
            setCompra(undefined)
            bloqueado.current = false
        }
    }

    return createPortal(
        <dialog ref={dialogo} className="turnits-creditos-dialog" aria-labelledby="cuenta-creditos-title"
            onCancel={event => { event.preventDefault(); onClose() }}
            onClick={event => { if (event.target === event.currentTarget) onClose() }}>
            <div className="turnits-creditos-content">
                <header className="turnits-creditos-header">
                    <div>
                        <h2 id="cuenta-creditos-title">Créditos</h2>
                        <p>Para registrar turnos manuales.</p>
                    </div>
                    <BackButton onClick={onClose} aria-label="Cerrar créditos" />
                </header>
                {datos ? <p className="turnits-creditos-saldo">
                    <img src="/assets/account/akar-icons_ticket.svg" width="18" height="18" alt="" />
                    <span><strong>{datos.saldo.incluidos + datos.saldo.adicionales}</strong> créditos disponibles</span>
                </p> : !error && <p role="status">Consultando saldo…</p>}
                {aviso && <p role="status">{aviso}</p>}
                {datos?.compra_disponible && datos.paquetes.length > 0 && <section aria-labelledby="creditos-paquetes-titulo">
                    <h3 id="creditos-paquetes-titulo">Comprar créditos</h3>
                    <ul className="turnits-creditos-paquetes">
                        {datos.paquetes.map(paquete => <li key={paquete.creditos} data-recomendado={paquete.creditos === 125}>
                            {paquete.creditos === 125 && <span className="turnits-creditos-destacado">Recomendado</span>}
                            <div className="turnits-creditos-paquete">
                                <h4>{paquete.creditos} créditos</h4>
                                <strong>{pesos.format(paquete.precio_ars)}</strong>
                                <small>{precioUnitario.format(paquete.precio_ars / paquete.creditos)} por crédito</small>
                            </div>
                            <button className="turnits-creditos-buy" type="button" disabled={compra !== undefined}
                                onClick={() => void comprar(paquete)} aria-label={"Comprar " + paquete.creditos + " créditos"}>
                                {compra === paquete.creditos ? "Abriendo…" : "Comprar"}
                            </button>
                        </li>)}
                    </ul>
                    <p className="turnits-creditos-pago">Pago único por Mercado Pago.</p>
                </section>}
                {error && <p role="alert">{error}</p>}
            </div>
        </dialog>, document.body
    )
}
