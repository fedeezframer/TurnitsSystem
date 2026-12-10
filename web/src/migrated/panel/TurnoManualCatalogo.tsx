import { useEffect, useId, useState } from "react"
import { AgendaPanel_formatMonto, AgendaPanel_inputStyle, AgendaPanel_labelStyle, ServiciosManager_parseDesc } from "./common"
import "./turno-manual-catalogo.css"

type Item = {
    id: string
    nombre: string
    precio: number
    descripcion?: string
    imagen_url?: string
    activo?: boolean | string
    owner_equipo_id?: string
}

function CatalogItem({ item }: { item: Item }) {
    const image = item.imagen_url || ServiciosManager_parseDesc(item.descripcion || "").imagen
    return (
        <>
            <span className="manual-catalog-photo" aria-hidden="true">
                {image && <img src={image} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true }} />}
            </span>
            <span className="manual-catalog-name">{item.nombre}</span>
            <strong className="manual-catalog-price">{AgendaPanel_formatMonto(Number(item.precio) || 0)}</strong>
        </>
    )
}

export function ManualServicePicker({ services, value, onChange }: {
    services: Item[]
    value: string
    onChange: (value: string) => void
}) {
    const [open, setOpen] = useState(false)
    const listId = useId()
    const selected = services.find((service) => service.id === value)

    return (
        <div style={AgendaPanel_labelStyle}>
            <span>Servicio</span>
            <button
                type="button"
                className="manual-catalog-row manual-catalog-trigger"
                style={AgendaPanel_inputStyle}
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setOpen(!open)}
            >
                {selected ? <CatalogItem item={selected} /> : <span>Elegí un servicio</span>}
                <span aria-hidden="true">⌄</span>
            </button>
            <div id={listId} hidden={!open} className="manual-catalog-list" role="group" aria-label="Servicios">
                {services.map((service) => (
                    <button
                        type="button"
                        key={service.id}
                        className="manual-catalog-row"
                        aria-pressed={service.id === value}
                        onClick={(event) => {
                            event.currentTarget.closest(".manual-catalog-list")?.parentElement
                                ?.querySelector<HTMLButtonElement>("button")?.focus()
                            onChange(service.id)
                            setOpen(false)
                        }}
                    >
                        <CatalogItem item={service} />
                    </button>
                ))}
            </div>
        </div>
    )
}

export function ManualProductPicker({ url, token, professionalId, value, onChange }: {
    url: string
    token: string
    professionalId?: string
    value: string[]
    onChange: (value: string[], total: number) => void
}) {
    const [catalog, setCatalog] = useState<Item[] | null>(null)
    const [error, setError] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        setCatalog(null)
        setError(false)
        fetch(url, { headers: { Authorization: "Bearer " + token }, signal: controller.signal })
            .then(async (response) => {
                const body = await response.json()
                if (!response.ok || !body.success) throw new Error("No se pudieron cargar los productos.")
                setCatalog(body.extras || [])
            })
            .catch(() => {
                if (!controller.signal.aborted) setError(true)
            })
        return () => controller.abort()
    }, [url, token])

    const products = catalog?.filter((product) =>
        (product.activo === true || product.activo === "true") &&
        (!product.owner_equipo_id || product.owner_equipo_id === professionalId)
    )
    return (
        <div style={AgendaPanel_labelStyle}>
            <span>Productos comprados</span>
            <details className="manual-catalog-products">
                <summary className="manual-catalog-row manual-catalog-trigger" style={AgendaPanel_inputStyle}>
                    <span>{value.length === 0 ? "Elegí productos" : value.length === 1 ? "1 producto seleccionado" : `${value.length} productos seleccionados`}</span>
                    <span className="manual-catalog-chevron" aria-hidden="true">⌄</span>
                </summary>
                <div className="manual-catalog-list">
                    {error && <p role="status">No se pudieron cargar los productos.</p>}
                    {!error && !products && <p role="status">Cargando productos…</p>}
                    {products?.length === 0 && <p>No hay productos disponibles.</p>}
                    {products?.map((product) => (
                        <label key={product.id} className="manual-catalog-row">
                            <CatalogItem item={product} />
                            <input
                                type="checkbox"
                                checked={value.includes(product.id)}
                                onChange={(event) => {
                                    const ids = event.target.checked
                                        ? [...value, product.id]
                                        : value.filter((id) => id !== product.id)
                                    const cents = products.reduce((total, item) =>
                                        total + (ids.includes(item.id) ? Math.round(Number(item.precio) * 100) : 0), 0)
                                    onChange(ids, cents / 100)
                                }}
                            />
                        </label>
                    ))}
                </div>
            </details>
        </div>
    )
}
