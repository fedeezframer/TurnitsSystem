import * as React from "react"
import { Link } from "react-router"
import type { Membership } from "./MembershipCatalog"
import "./StoreCatalogSections.css"

export type StoreCatalogItem = {
  id: string; nombre: string; precio: number; imagen_url?: string | null
  descripcion?: string | null; duracion?: number; orden?: number
  categoria?: { id: string; titulo: string; descripcion?: string } | null
  stock?: number | null; reservas_90d?: number
}
export type Pickup = { id: string; nombre: string; direccion: string; foto_url?: string | null }
export type CatalogKind = "servicios" | "productos"
export const catalogPath = (slug: string, kind: CatalogKind) =>
  `/catalogo/${encodeURIComponent(slug)}${kind === "productos" ? "/productos" : ""}`
export const productCheckoutPath = (slug: string, id: string) =>
  `/catalogo/${encodeURIComponent(slug)}/productos/${encodeURIComponent(id)}`
export const catalogMoney = (value: number) => "$" + Number(value || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })
export const catalogOrder = (a: StoreCatalogItem, b: StoreCatalogItem) =>
  (Number(a.orden) || 0) - (Number(b.orden) || 0) || a.nombre.localeCompare(b.nombre, "es")
const Arrow = () => <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12h15M13 5l7 7-7 7" /></svg>
const Check = () => <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.8" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="m5 10 3.3 3.4 6-6.7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>

export function TemplateMemberships({ plans, slug, canPurchase, fallbackImage }: {
  plans: Membership[]; slug: string; canPurchase: boolean; fallbackImage?: string
}) {
  if (!plans.length) return null
  return <section id="bl-memberships" className="bl-section bl-memberships sc-memberships" aria-labelledby="bl-memberships-title">
    <div className="sc-heading"><h2 id="bl-memberships-title">{plans.length === 1 ? "Suscripción" : "Suscripciones"}</h2><p>Pagá una vez y asegurá tus reservas</p></div>
    <div className="sc-membership-rail" data-multiple={plans.length > 1 || undefined}>
      {plans.map(plan => {
        const included = [...(plan.servicios_incluidos || plan.servicios.map(nombre => ({ nombre, cantidad: 1 }))),
          ...(plan.productos_incluidos || plan.productos.map(nombre => ({ nombre, cantidad: 1 })))]
        const image = plan.imagen_url || fallbackImage
        return <article className="sc-membership-card" key={plan.id} data-image={image ? "yes" : "no"}>
          <div className="sc-membership-photo">{image && <img src={image} loading="lazy" alt="" />}</div>
          <div className="sc-membership-copy">
            <h3>{plan.nombre}</h3>
            {included.length > 0 && <><p className="sc-includes">Incluye:</p><ul>{included.map((item, i) =>
              <li key={i}><Check/><span>{item.cantidad} x {item.nombre}</span></li>)}</ul></>}
            {canPurchase && <Link className="sc-subscribe" aria-label={`Suscribirse a ${plan.nombre} por ${catalogMoney(plan.precio_mensual)} al mes`} to={`/agenda/${encodeURIComponent(slug)}?suscripcion=${encodeURIComponent(plan.id)}`}>Suscribirse</Link>}
          </div>
        </article>
      })}
    </div>
  </section>
}

export function TemplateCatalogGrid({ items, slug, kind, full = false, getImage, getTitle, getPrice, canPurchase = true }: {
  items: StoreCatalogItem[]; slug: string; kind: CatalogKind; full?: boolean
  getImage?: (item: StoreCatalogItem) => string | null | undefined
  getTitle?: (item: StoreCatalogItem) => string
  getPrice?: (item: StoreCatalogItem) => string
  canPurchase?: boolean
}) {
  return <div className={"sc-grid" + (full ? " sc-grid-full" : "")}>
    {items.map(item => {
      const title = getTitle?.(item) || item.nombre
      const image = getImage?.(item) || item.imagen_url
      const product = kind === "productos"
      const description = full ? item.descripcion?.replace(/^\[img:[\s\S]*?\]/, "").trim() : undefined
      const soldOut = product && item.stock === 0
      const href = product ? productCheckoutPath(slug, item.id) : `/agenda/${encodeURIComponent(slug)}?servicio_id=${encodeURIComponent(item.id)}`
      const allowed = !soldOut && (!product || canPurchase)
      const detail = <><span className="sc-card-name">{title}</span><span className="sc-card-price">{getPrice?.(item) || catalogMoney(item.precio)}</span>{!allowed ? <span className="sc-card-unavailable">{soldOut ? "Sin stock" : "No disponible"}</span> : <span className="sc-card-arrow"><Arrow/></span>}</>
      const photo = <div className="sc-card-photo">{image && <img loading="lazy" src={image} alt="" />}</div>
      return <article className="sc-card" key={item.id}>
        {allowed ? <Link className="sc-item-link" to={href} aria-label={`${product ? "Comprar" : "Reservar"} ${title}, ${getPrice?.(item) || catalogMoney(item.precio)}`}>
          {photo}<div className="sc-card-copy">{detail}</div>
        </Link> : <div className="sc-item-link" aria-disabled="true">{photo}<div className="sc-card-copy">{detail}</div></div>}
        {full && (!!item.duracion || description) && <p className="sc-card-detail">{item.duracion ? `${item.duracion} min` : ""}{item.duracion && description ? " · " : ""}{description}</p>}
      </article>
    })}
  </div>
}

export function TemplateCatalogSection({ items, slug, kind, title, titleColor, getImage, getTitle, getPrice, canPurchase }: {
  items: StoreCatalogItem[]; slug: string; kind: CatalogKind; title?: string; titleColor?: string
  getImage?: (item: StoreCatalogItem) => string | null | undefined
  getTitle?: (item: StoreCatalogItem) => string
  getPrice?: (item: StoreCatalogItem) => string
  canPurchase?: boolean
}) {
  if (!items.length) return null
  const id = kind === "servicios" ? "bl-services" : "bl-products"
  return <section id={id} className="bl-section sc-catalog" data-studio-field={kind === "servicios" ? "servicios_titulo" : undefined} aria-labelledby={id + "-title"}>
    <div className="sc-heading"><h2 id={id + "-title"} style={{color:titleColor}}>{title || (kind === "servicios" ? "Nuestros servicios" : "Nuestros productos")}</h2><p>Explorá el catálogo</p></div>
    <TemplateCatalogGrid items={items.slice(0,4)} slug={slug} kind={kind} getImage={getImage} getTitle={getTitle} getPrice={getPrice} canPurchase={canPurchase}/>
    <Link className="sc-more" to={catalogPath(slug, kind)} aria-label={`Ver más ${kind}`}>Ver más</Link>
  </section>
}
