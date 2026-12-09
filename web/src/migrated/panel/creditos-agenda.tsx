import { useEffect, useRef, useState } from "react"
import { BackButton } from "../../components/BackButton"
import { AgendaPanel_getSlug, AgendaPanel_getToken } from "./common"
import "./creditos-agenda.css"

type Paquete = { creditos: number; precio_ars: number }
type Creditos = {
    saldo: { incluidos: number; adicionales: number; cupo: number }
    paquetes: Paquete[]
    compra_disponible: boolean
}

const pesos = new Intl.NumberFormat("es-AR", {
    style: "currency", currency: "ARS", maximumFractionDigits: 0,
})

export default function CreditosAgenda({ baseUrl, revision }: { baseUrl: string; revision: number }) {
    const [datos, setDatos] = useState<Creditos>()
    const [compra, setCompra] = useState<number>()
    const [aviso, setAviso] = useState("")
    const [error, setError] = useState("")
    const dialogo = useRef<HTMLDialogElement>(null)
    const bloqueado = useRef(false)
    const slug = AgendaPanel_getSlug()
    const token = AgendaPanel_getToken()
    const url = baseUrl.replace(/\/+$/, "") + "/admin/creditos/" + encodeURIComponent(slug)

    useEffect(() => {
        if (!slug || !token) return
        const controller = new AbortController()
        const headers = { Authorization: "Bearer " + token }
        const params = new URLSearchParams(window.location.search)
        const id = params.get("compra_creditos")
        let timer: number | undefined
        const cargar = async () => {
            const response = await fetch(url, { headers, cache: "no-store", signal: controller.signal })
            if (response.ok) setDatos(await response.json())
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
        void cargar().catch(() => {})
        if (id && params.get("estado_creditos") !== "cancelada") void consultarCompra(1)
        return () => { controller.abort(); window.clearTimeout(timer) }
    }, [url, slug, token, revision])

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

    if (!datos) return aviso ? <p role="status">{aviso}</p> : null
    const { incluidos, adicionales, cupo } = datos.saldo
    return <div className="turnits-creditos">
        <div>
            <strong>{incluidos + adicionales} créditos para turnos manuales</strong>
            <p>{incluidos} de {cupo} incluidos este mes · {adicionales} adicionales</p>
        </div>
        {datos.compra_disponible && <button className="agenda-add" type="button"
            onClick={() => { setError(""); dialogo.current?.showModal() }}>Comprar créditos</button>}
        {aviso && <p role="status" className="turnits-creditos-aviso">{aviso}</p>}
        <dialog ref={dialogo} className="agenda-manual-dialog" aria-labelledby="agenda-creditos-title">
            <div className="agenda-manual-content">
                <header>
                    <h2 id="agenda-creditos-title">Comprar créditos</h2>
                    <BackButton onClick={() => dialogo.current?.close()} aria-label="Cerrar compra" />
                </header>
                <p>Los créditos adicionales se acumulan y no vencen. Tu plan sigue igual.</p>
                <ul className="turnits-creditos-paquetes">
                    {datos.paquetes.map(paquete => <li key={paquete.creditos}>
                        <div><strong>{paquete.creditos} créditos</strong><span>{pesos.format(paquete.precio_ars)}</span></div>
                        <button className="agenda-add" type="button" disabled={compra !== undefined}
                            onClick={() => void comprar(paquete)} aria-label={"Comprar " + paquete.creditos + " créditos"}>
                            {compra === paquete.creditos ? "Abriendo…" : "Comprar"}
                        </button>
                    </li>)}
                </ul>
                {error && <p role="alert">{error}</p>}
            </div>
        </dialog>
    </div>
}
