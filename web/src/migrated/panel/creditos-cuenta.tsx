import { useEffect, useId, useRef, useState } from "react"
import { BackButton } from "../../components/BackButton"
import { createPortal } from "react-dom"
import { cargarCreditos, creditosActualizados, creditosUrl, type Creditos } from "./creditos-saldo"

import "./creditos-cuenta.css"

const pesos = new Intl.NumberFormat("es-AR", {
    style: "currency", currency: "ARS", maximumFractionDigits: 0,
})

const precioUnitario = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 })

const paquetesIniciales: { creditos: number; precio_ars?: number }[] = [50, 125, 250].map(creditos => ({ creditos }))

export default function CreditosCuenta({ baseUrl, slug, token, onClose }: {
    baseUrl: string; slug: string; token: string; onClose?: () => void
}) {
    const titulo = useId()
    const inline = !onClose
    const [datos, setDatos] = useState<Creditos>()
    const [compra, setCompra] = useState<number>()
    const [aviso, setAviso] = useState("")
    const [error, setError] = useState("")
    const dialogo = useRef<HTMLDialogElement>(null)
    const seccion = useRef<HTMLElement>(null)
    const bloqueado = useRef(false)
    const url = creditosUrl(baseUrl, slug)

    useEffect(() => {
        if (!inline) dialogo.current?.showModal()
        if (inline && window.location.hash === "#creditos") seccion.current?.scrollIntoView({ block: "start" })
    }, [inline])

    useEffect(() => {
        if (!slug || !token) return
        const controller = new AbortController()
        const headers = { Authorization: "Bearer " + token }
        const params = new URLSearchParams(window.location.search)
        const id = params.get("compra_creditos")
        let timer: number | undefined
        let frame: number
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
                if (!controller.signal.aborted) setAviso("No pudimos consultar el pago. Volvé a abrir Créditos para revisar el saldo.")
            }
        }
        frame = window.requestAnimationFrame(() => {
            frame = window.requestAnimationFrame(() => {
                void cargar()
                    .catch(() => { if (!controller.signal.aborted) setError("No pudimos consultar el saldo.") })
                    .then(() => {
                        if (!controller.signal.aborted && id && params.get("estado_creditos") !== "cancelada") {
                            void consultarCompra(1)
                        }
                    })
            })
        })
        return () => {
            window.cancelAnimationFrame(frame)
            controller.abort()
            window.clearTimeout(timer)
        }
    }, [baseUrl, url, slug, token])

    async function comprar(creditos: number) {
        if (bloqueado.current || !datos?.compra_disponible) return
        bloqueado.current = true
        setCompra(creditos)
        setError("")
        try {
            const response = await fetch(url + "/compra", {
                method: "POST",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ creditos, ...(inline && { origen: "cuenta" }) }),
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

    const paquetes = datos ? (datos.compra_disponible ? datos.paquetes : []) : paquetesIniciales
    const content = <div className="turnits-creditos-content">
        <header className="turnits-creditos-header">
            <div>
                <h2 id={titulo}>Créditos</h2>
                <p>Para registrar turnos manuales.</p>
            </div>
            {onClose && <BackButton onClick={onClose} aria-label="Cerrar créditos" />}
        </header>
        {datos ? <p className="turnits-creditos-saldo">
            <img src="/assets/account/akar-icons_ticket.svg" width="18" height="18" alt="" />
            <span><strong>{datos.saldo.incluidos + datos.saldo.adicionales}</strong> créditos disponibles</span>
        </p> : !error && <p role="status">Consultando saldo…</p>}
        {aviso && <p role="status">{aviso}</p>}
        {paquetes.length > 0 && <ul className="turnits-creditos-paquetes" aria-label="Paquetes de créditos" aria-busy={!datos && !error}>
            {paquetes.map(paquete => {
                const ultimaCompra = paquete.creditos === datos?.ultima_compra?.creditos
                const recomendado = paquete.creditos === 125 && !ultimaCompra
                return <li key={paquete.creditos} data-recomendado={recomendado} data-ultima-compra={ultimaCompra}>
                    {(ultimaCompra || recomendado) && <span className="turnits-creditos-destacado">
                        {ultimaCompra ? "Última compra" : "Recomendado"}
                    </span>}
                    <div className="turnits-creditos-paquete">
                        <h3>{paquete.creditos} créditos</h3>
                        {paquete.precio_ars === undefined ? <>
                            <strong><span className="turnits-creditos-precio-pendiente" aria-hidden="true" /></strong>
                            <small><span className="turnits-creditos-precio-pendiente" aria-hidden="true" /></small>
                        </> : <>
                            <strong>{pesos.format(paquete.precio_ars)}</strong>
                            <small>{precioUnitario.format(paquete.precio_ars / paquete.creditos)} por crédito</small>
                        </>}
                    </div>
                    <button className="turnits-creditos-buy" type="button" disabled={!datos || compra !== undefined}
                        data-procesando={compra === paquete.creditos} aria-busy={compra === paquete.creditos}
                        onClick={() => void comprar(paquete.creditos)} aria-label={"Comprar " + paquete.creditos + " créditos"}>
                        Comprar
                    </button>
                </li>
            })}
        </ul>}
        {error && <p role="alert">{error}</p>}
    </div>

    if (inline) return <section ref={seccion} id="creditos" className="turnits-creditos-inline" aria-labelledby={titulo}>{content}</section>

    return createPortal(
        <dialog ref={dialogo} className="turnits-creditos-dialog" aria-labelledby={titulo}
            onCancel={event => { event.preventDefault(); onClose() }}
            onClick={event => { if (event.target === event.currentTarget) onClose() }}>
            {content}
        </dialog>, document.body
    )
}
