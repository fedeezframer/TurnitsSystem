import * as React from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { appConfig } from "../config"
import BrandPreloader from "../components/BrandPreloader"
import { bookingTheme, storeVariables } from "../shared/appearance.js"
import { TemplateCatalogGrid, catalogOrder, type CatalogKind, type StoreCatalogItem } from "./StoreCatalogSections"
import "./BusinessLanding.css"
import "./StoreTemplates.css"
import "./StoreMinimals.css"
import "../shared/store-fonts.css"

type Listing = { name: string; theme: ReturnType<typeof bookingTheme>; items: StoreCatalogItem[]; canPurchase: boolean }
const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es")

export default function StoreCatalogPage({ kind }: { kind: CatalogKind }) {
  const slug = (useParams().slug || "").trim().toLowerCase()
  const path = "/" + encodeURIComponent(slug)
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get("categoria") || ""
  const [query, setQuery] = React.useState("")
  const [listing, setListing] = React.useState<Listing | null>(null)
  const [error, setError] = React.useState("")
  const [retry, setRetry] = React.useState(0)
  React.useEffect(() => {
    const controller = new AbortController()
    setListing(null); setError(""); setQuery(""); window.scrollTo(0,0)
    async function get(url: string) {
      const response = await fetch(appConfig.apiUrl + url, { signal:controller.signal, cache:"no-store" })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.success) throw Error(data?.error || "No pudimos cargar el catálogo.")
      return data
    }
    async function load() {
      const businessData = await get("/negocio" + path)
      if (businessData.suspendido || !businessData.negocio) throw Error("Esta tienda no está disponible.")
      const business = businessData.negocio
      let items: StoreCatalogItem[] = []
      let canPurchase = false
      if (kind === "productos") {
        const catalog = await get("/productos" + path)
        items = catalog.productos || []
        canPurchase = catalog.compra_habilitada === true
      } else {
        const [catalog, team, profile] = await Promise.all([
          get("/servicios" + path), get("/equipo" + path).catch(() => ({equipo:[]})),
          get("/perfil" + path).catch(() => ({perfil:null})),
        ])
        const members = await Promise.all((team.equipo || []).map((member: {id:string}) =>
          get("/servicios" + path + "?equipo_id=" + encodeURIComponent(member.id)).catch(() => ({servicios:[]}))))
        items = [...new Map<string,StoreCatalogItem>([...(catalog.servicios || []),...members.flatMap(result => result.servicios || [])].map(item => [item.id,item])).values()]
        const works = profile.perfil?.fotos || []
        const posts = profile.perfil?.publicaciones || {}
        items = items.map(item => ({...item, imagen_url: item.imagen_url || item.descripcion?.match(/^\[img:(.*?)\]/s)?.[1] || works.find((url:string) => posts[url]?.servicio_id === item.id)}))
      }
      if (!controller.signal.aborted) setListing({ name:business.business_name || slug, theme:bookingTheme(business.tema,business.plan !== "gratis"), items:items.sort(catalogOrder), canPurchase })
    }
    void load().catch(failure => { if (!controller.signal.aborted) setError(failure.message || "No pudimos abrir la tienda.") })
    return () => controller.abort()
  },[path,kind,slug,retry])
  if (!listing && !error) return <BrandPreloader/>
  if (!listing) return <main className="app-page"><section className="app-card"><h1>{error}</h1><button type="button" onClick={() => setRetry(v => v + 1)}>Reintentar</button><Link to={path}>Volver al negocio</Link></section></main>
  const {theme,items,name,canPurchase} = listing
  const template = theme.plantilla_tienda
  const classes = `bl-page sc-catalog-page store-font-${theme.fuente_tienda}${template === "original" ? "" : ` bl-store bl-store-${template === "minimals" ? "catalogo bl-store-minimals" : template} bl-layout-${theme.variante_tienda}`}`
  const categories = [...new Map(items.filter(item => item.categoria).map(item => [item.categoria!.id,item.categoria!])).values()]
  const selected = categories.some(item => item.id === category) ? category : ""
  const visible = items.filter(item => (!selected || item.categoria?.id === selected) && normalize(item.nombre + " " + (item.descripcion || "")).includes(normalize(query.trim())))
  const heading = kind === "servicios" ? "Nuestros servicios" : "Nuestros productos"
  const selectCategory = (value:string) => setSearchParams(previous => {
    const next = new URLSearchParams(previous)
    if (value) next.set("categoria", value); else next.delete("categoria")
    return next
  },{replace:true})
  return <main className={classes} style={storeVariables(theme.variante_tienda,theme) as React.CSSProperties}>
    <header className="sc-catalog-page-head">
      <Link to={path + (kind === "productos" ? "#bl-products" : "#bl-services")}><span aria-hidden="true">←</span> Volver al negocio</Link>
      <strong>{name}</strong>
    </header>
    <section className="bl-section sc-catalog" aria-labelledby="catalog-heading">
      <div className="sc-heading"><h2 id="catalog-heading" role="heading" aria-level={1}>{heading}</h2><p>Explorá el catálogo completo</p></div>
      <div className="sc-catalog-filters"><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Buscar ${kind}`} aria-label={`Buscar ${kind}`}/>
        {categories.length > 0 && <div className="sc-catalog-filters" style={{margin:0}} role="group" aria-label="Categorías">
          <button className="sc-category" type="button" aria-pressed={!selected} onClick={()=>selectCategory("")}>Todos</button>
          {categories.map(cat=><button className="sc-category" type="button" key={cat.id} aria-pressed={selected===cat.id} onClick={()=>selectCategory(cat.id)}>{cat.titulo}</button>)}
        </div>}
      </div>
      {!visible.length ? <p role="status">No encontramos {kind}.</p> : <TemplateCatalogGrid full items={visible} slug={slug} kind={kind} canPurchase={canPurchase}
        getTitle={item=>kind==="servicios"?theme.contenido_tienda.servicios?.[item.id]?.titulo||item.nombre:item.nombre}
        getImage={item=>kind==="servicios"?theme.contenido_tienda.servicios?.[item.id]?.imagen||item.imagen_url:item.imagen_url}/>}
    </section>
  </main>
}
