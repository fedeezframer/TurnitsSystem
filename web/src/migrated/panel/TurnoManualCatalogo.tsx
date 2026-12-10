import { useEffect, useId, useMemo, useState } from "react"
import { AgendaPanel_formatMonto, AgendaPanel_inputStyle, AgendaPanel_labelStyle, ServiciosManager_parseDesc } from "./common"
import "./turno-manual-catalogo.css"

export type ManualProductQuantities = Record<string, number>

type Item = {
    id: string
    nombre: string
    precio: number
    descripcion?: string
    imagen_url?: string
    activo?: boolean | string
    owner_equipo_id?: string
}

function CatalogChevron() {
    return <svg className="manual-catalog-chevron" aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="currentColor"><path d="m2 4 4 4 4-4" /></svg>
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
                <CatalogChevron />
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
    value: ManualProductQuantities
    onChange: (value: ManualProductQuantities, total: number) => void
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

    const products = useMemo(() => catalog?.filter((product) =>
        (product.activo === true || product.activo === "true") &&
        (!product.owner_equipo_id || product.owner_equipo_id === professionalId)
    ), [catalog, professionalId])
    useEffect(() => {
        if (!products) return
        const available = new Set(products.map(product => product.id))
        const selected = Object.entries(value)
        const retained = selected.filter(([id]) => available.has(id))
        if (retained.length === selected.length) return
        const next = Object.fromEntries(retained)
        const total = products.reduce((cents, item) =>
            cents + (next[item.id] || 0) * Math.round(Number(item.precio) * 100), 0) / 100
        onChange(next, total)
    }, [onChange, products, value])
    const units = Object.values(value).reduce((total, quantity) => total + quantity, 0)

    function changeQuantity(product: Item, quantity: number) {
        if (quantity < 0 || quantity > 99) return
        const next = { ...value }
        if (quantity === 0) delete next[product.id]
        else next[product.id] = quantity
        const cents = products?.reduce((total, item) =>
            total + (next[item.id] || 0) * Math.round(Number(item.precio) * 100), 0) || 0
        onChange(next, cents / 100)
    }

    return (
        <div style={AgendaPanel_labelStyle}>
            <span>Productos comprados</span>
            <details className="manual-catalog-products">
                <summary className="manual-catalog-row manual-catalog-trigger" style={AgendaPanel_inputStyle}>
                    <span>{units === 0 ? "Elegí productos" : units === 1 ? "1 unidad seleccionada" : `${units} unidades seleccionadas`}</span>
                    <CatalogChevron />
                </summary>
                <div className="manual-catalog-list">
                    {error && <p role="status">No se pudieron cargar los productos.</p>}
                    {!error && !products && <p role="status">Cargando productos…</p>}
                    {products?.length === 0 && <p>No hay productos disponibles.</p>}
                    {products?.map((product) => {
                        const quantity = value[product.id] || 0
                        return (
                            <div key={product.id} className="manual-product-option" data-selected={quantity > 0}>
                                <button type="button" className="manual-catalog-row"
                                    aria-label={quantity ? `Sumar una unidad de ${product.nombre}` : `Agregar ${product.nombre}`}
                                    disabled={quantity >= 99}
                                    onClick={() => changeQuantity(product, quantity + 1)}>
                                    <CatalogItem item={product} />
                                </button>
                                {quantity > 0 && <div className="manual-product-stepper" role="group" aria-label={`Cantidad de ${product.nombre}`}>
                                    <button type="button" aria-label={`Restar una unidad de ${product.nombre}`}
                                        onClick={() => changeQuantity(product, quantity - 1)}>−</button>
                                    <span aria-live="polite">{quantity}</span>
                                    <button type="button" aria-label={`Sumar una unidad de ${product.nombre}`}
                                        disabled={quantity >= 99} onClick={() => changeQuantity(product, quantity + 1)}>+</button>
                                </div>}
                            </div>
                        )
                    })}
                </div>
            </details>
        </div>
    )
}
