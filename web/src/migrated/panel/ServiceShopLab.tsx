import { useEffect, useState } from "react"
import { Link } from "react-router"
import { fetchPanelRead } from "../../shared/panel-requests"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import "./service-shop-lab.css"

type Service = { id: string; nombre: string; duracion: number | null; precio: number | null; activo: boolean }
type Catalog = { status: "loading" | "error" } | { status: "ready"; services: Service[] }

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })

export default function ServiceShopLab({ baseUrl, onCatalog, onAgenda, onExit }: {
    baseUrl: string
    onCatalog: () => void
    onAgenda: () => void
    onExit: () => void
}) {
    const slug = MenuFooter_getSlug()
    const token = MenuFooter_getToken()
    const [catalog, setCatalog] = useState<Catalog>({ status: "loading" })
    const [selectedId, setSelectedId] = useState("")
    const [retry, setRetry] = useState(0)
    const [copiedLink, setCopiedLink] = useState("")
    const [copyFailed, setCopyFailed] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        setCatalog({ status: "loading" })
        if (!slug || !token) {
            setCatalog({ status: "error" })
            return
        }
        fetchPanelRead(`${baseUrl}/admin/servicios/${encodeURIComponent(slug)}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
        }).then(async response => {
            const data = await response.json()
            if (!response.ok || !data.success || !Array.isArray(data.servicios)) throw new Error()
            if (!controller.signal.aborted) setCatalog({ status: "ready", services: data.servicios })
        }).catch(() => {
            if (!controller.signal.aborted) setCatalog({ status: "error" })
        })
        return () => controller.abort()
    }, [baseUrl, slug, token, retry])

    const activeServices = catalog.status === "ready" ? catalog.services.filter(service => service.activo) : []
    const selected = activeServices.find(service => service.id === selectedId) ?? activeServices[0]
    const bookingPath = `/agenda/${encodeURIComponent(slug)}`
    const servicePath = selected ? `${bookingPath}?servicio_id=${encodeURIComponent(selected.id)}` : ""

    async function copy() {
        setCopyFailed(false)
        try {
            await navigator.clipboard.writeText(new URL(servicePath, window.location.origin).href)
            setCopiedLink(servicePath)
        } catch {
            setCopyFailed(true)
        }
    }

    return (
        <section className="service-shop-lab" aria-labelledby="service-shop-title">
            <div className="service-shop-lab__intro">
                <h2 id="service-shop-title">Tu tienda de servicios</h2>
                <p>Elegí un servicio para abrir la reserva con la selección hecha.</p>
                <div className="service-shop-lab__actions">
                    <button type="button" onClick={onCatalog}>Gestionar catálogo</button>
                    <button type="button" onClick={onAgenda}>Ver agenda</button>
                    <button type="button" onClick={onExit}>Volver al inicio clásico</button>
                </div>
            </div>
            <div className="service-shop-lab__catalog">
                {catalog.status === "loading" && <p role="status">Cargando servicios…</p>}
                {catalog.status === "error" && <div role="status">
                    <p>No se pudo cargar el catálogo.</p>
                    <button type="button" onClick={() => setRetry(value => value + 1)}>Reintentar</button>
                </div>}
                {catalog.status === "ready" && !selected && <p>Activá un servicio en el catálogo para preparar su enlace.</p>}
                {selected && <>
                    <label htmlFor="service-shop-picker">Servicio</label>
                    <select id="service-shop-picker" value={selected.id} onChange={event => {
                        setSelectedId(event.target.value)
                        setCopiedLink("")
                        setCopyFailed(false)
                    }}>
                        {activeServices.map(service => <option value={service.id} key={service.id}>{service.nombre}</option>)}
                    </select>
                    <div className="service-shop-lab__detail" aria-live="polite" key={selected.id}>
                        <strong>{selected.nombre}</strong>
                        <span>{[selected.duracion ? `${selected.duracion} min` : null, selected.precio != null ? money.format(selected.precio) : null].filter(Boolean).join(" · ")}</span>
                    </div>
                    <div className="service-shop-lab__actions">
                        <Link className="service-shop-lab__primary" to={servicePath} target="_blank" rel="noopener noreferrer">Probar reserva</Link>
                        <button type="button" onClick={copy}>{copiedLink === servicePath ? "Enlace copiado" : "Copiar enlace de prueba"}</button>
                    </div>
                    <span className="service-shop-lab__feedback" role="status">
                        {copyFailed ? "No se pudo copiar. Abrí la reserva para copiar la URL." : copiedLink === servicePath ? "El enlace apunta a este servicio en staging." : ""}
                    </span>
                </>}
            </div>
        </section>
    )
}
