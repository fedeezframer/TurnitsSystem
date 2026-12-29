import * as React from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { appConfig } from "../config"
import BrandPreloader from "../components/BrandPreloader"
import { PublicHeaderLogo } from "../components/PublicHeaderLogo"
import { bookingTheme, storeVariables } from "../shared/appearance.js"
import { TemplateCatalogGrid, catalogOrder, catalogPath, catalogMoney, type CatalogKind, type StoreCatalogItem } from "./StoreCatalogSections"
import "./BusinessLanding.css"
import "./StoreTemplates.css"
import "./StoreMinimals.css"
import "../shared/store-fonts.css"
import "./StoreCatalogPage.css"

type Listing = { scope: string; name: string; theme: ReturnType<typeof bookingTheme>; items: StoreCatalogItem[]; canPurchase: boolean; hasOtherCatalog: boolean }
type Sort = "catalog" | "price-asc" | "price-desc" | "name"
const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es")
const cleanDescription = (value?: string | null) => (value || "").replace(/^\[img:[\s\S]*?\]/, "").trim()
const Icon = ({ name }: {name:"back"|"search"|"chevron"|"filters"|"close"}) => <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
  {name==="back"?<path d="M20 12H4m7-7-7 7 7 7"/>:name==="search"?<><circle cx="10.7" cy="10.7" r="6.7"/><path d="m16 16 4.5 4.5"/></>:name==="chevron"?<path d="m6 9 6 6 6-6"/>:name==="close"?<path d="m6 6 12 12M18 6 6 18"/>:<><path d="M3 7h7m4 0h7M3 17h11m4 0h3"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/></>}
</svg>
const countLabel = (count:number,kind:CatalogKind) => count + " " + (count===1 ? kind==="servicios"?"servicio":"producto" : kind)

export default function StoreCatalogPage({ kind }: { kind: CatalogKind }) {
  const slug = (useParams().slug || "").trim().toLowerCase()
  const path = "/" + encodeURIComponent(slug)
  const scope = path + ":" + kind
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get("categoria") || ""
  const [query, setQuery] = React.useState("")
  const [sort, setSort] = React.useState<Sort>("catalog")
  const [min, setMin] = React.useState("")
  const [max, setMax] = React.useState("")
  const [duration, setDuration] = React.useState("")
  const [inStock, setInStock] = React.useState(false)
  const [mobileFilters, setMobileFilters] = React.useState(false)
  const [desktopFilters, setDesktopFilters] = React.useState(true)
  const categoriesMenu = React.useRef<HTMLDetailsElement>(null)
  const [listing, setListing] = React.useState<Listing | null>(null)
  const [error, setError] = React.useState("")
  const [retry, setRetry] = React.useState(0)
  React.useEffect(() => {
    const controller = new AbortController()
    setListing(null); setError(""); setQuery(""); setSort("catalog"); setMin(""); setMax(""); setDuration(""); setInStock(false); setMobileFilters(false); setDesktopFilters(true); window.scrollTo(0,0)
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
      let hasOtherCatalog = false
      if (kind === "productos") {
        const [catalog, services] = await Promise.all([get("/productos" + path), get("/servicios" + path).catch(() => ({servicios:[]}))])
        items = catalog.productos || []
        canPurchase = catalog.compra_habilitada === true
        hasOtherCatalog = !!services.servicios?.length
      } else {
        const [catalog, team, profile, products] = await Promise.all([
          get("/servicios" + path), get("/equipo" + path).catch(() => ({equipo:[]})),
          get("/perfil" + path).catch(() => ({perfil:null})), get("/productos" + path).catch(() => ({productos:[]})),
        ])
        const members = await Promise.all((team.equipo || []).map((member: {id:string}) =>
          get("/servicios" + path + "?equipo_id=" + encodeURIComponent(member.id)).catch(() => ({servicios:[]}))))
        items = [...new Map<string,StoreCatalogItem>([...(catalog.servicios || []),...members.flatMap(result => result.servicios || [])].map(item => [item.id,item])).values()]
        const works = profile.perfil?.fotos || []
        const posts = profile.perfil?.publicaciones || {}
        items = items.map(item => ({...item, imagen_url: item.imagen_url || item.descripcion?.match(/^\[img:(.*?)\]/s)?.[1] || works.find((url:string) => posts[url]?.servicio_id === item.id)}))
        hasOtherCatalog = !!products.productos?.length
      }
      if (!controller.signal.aborted) setListing({ scope, name:business.business_name || slug, theme:bookingTheme(business.tema,business.plan !== "gratis"), items:items.sort(catalogOrder), canPurchase, hasOtherCatalog })
    }
    void load().catch(failure => { if (!controller.signal.aborted) setError(failure.message || "No pudimos abrir la tienda.") })
    return () => controller.abort()
  },[path,kind,slug,scope,retry])
  React.useEffect(() => {
    function closeOutside(event:MouseEvent) {
      if (categoriesMenu.current?.open && !categoriesMenu.current.contains(event.target as Node)) categoriesMenu.current.open=false
    }
    function closeKey(event:KeyboardEvent) {
      if (event.key==="Escape" && categoriesMenu.current?.open) {
        categoriesMenu.current.open=false
        categoriesMenu.current.querySelector("summary")?.focus()
      }
    }
    document.addEventListener("click",closeOutside); document.addEventListener("keydown",closeKey)
    return () => { document.removeEventListener("click",closeOutside); document.removeEventListener("keydown",closeKey) }
  },[])
  if ((listing && listing.scope!==scope) || (!listing && !error)) return <BrandPreloader/>
  if (!listing) return <main className="app-page"><section className="app-card"><h1>{error}</h1><button type="button" onClick={() => setRetry(v => v + 1)}>Reintentar</button><Link to={path}>Volver al negocio</Link></section></main>
  const {theme,items,name,canPurchase,hasOtherCatalog} = listing
  const template = theme.plantilla_tienda
  const product = kind === "productos"
  const classes = `bl-page sc-catalog-page sc-catalog-${kind} store-font-${theme.fuente_tienda}${template === "original" ? "" : ` bl-store bl-store-${template === "minimals" ? "catalogo bl-store-minimals" : template} bl-layout-${theme.variante_tienda}`}`
  const categories = [...new Map(items.filter(item => item.categoria).map(item => [item.categoria!.id,item.categoria!])).values()]
  const selected = categories.some(item => item.id === category) ? category : ""
  const categoryName = categories.find(cat=>cat.id===selected)?.titulo
  const getTitle = (item:StoreCatalogItem) => product ? item.nombre : theme.contenido_tienda.servicios?.[item.id]?.titulo || item.nombre
  const minPrice = min!=="" ? Math.max(0,Number(min)) : null
  const maxPrice = max!=="" ? Math.max(0,Number(max)) : null
  const invalidPrice = minPrice!==null && maxPrice!==null && minPrice>maxPrice
  const visible = items.filter(item => (!selected || item.categoria?.id === selected)
    && normalize(getTitle(item) + " " + item.nombre + " " + cleanDescription(item.descripcion) + " " + (item.categoria?.titulo || "")).includes(normalize(query.trim()))
    && (minPrice===null || item.precio>=minPrice) && (maxPrice===null || item.precio<=maxPrice)
    && (!duration || !!item.duracion && (duration==="long" ? item.duracion>60 : item.duracion<=Number(duration)))
    && (!inStock || item.stock!==0))
  if (sort==="price-asc") visible.sort((a,b)=>a.precio-b.precio||catalogOrder(a,b))
  if (sort==="price-desc") visible.sort((a,b)=>b.precio-a.precio||catalogOrder(a,b))
  if (sort==="name") visible.sort((a,b)=>getTitle(a).localeCompare(getTitle(b),"es"))
  const heading = product ? "Nuestros productos" : "Nuestros servicios"
  const selectCategory = (value:string) => {
    if (categoriesMenu.current) categoriesMenu.current.open=false
    setSearchParams(previous => {
      const next = new URLSearchParams(previous)
      if (value) next.set("categoria", value); else next.delete("categoria")
      return next
    },{replace:true})
  }
  const activeFilters = Number(!!selected)+Number(min!==""||max!=="")+Number(!!duration)+Number(inStock)
  const clear = () => { selectCategory(""); setMin(""); setMax(""); setDuration(""); setInStock(false); setQuery("") }
  const categoryOptions = (menu:boolean) => <>
    <button type="button" className="scp-category-option" aria-pressed={!selected} onClick={()=>selectCategory("")}><span>Todos</span><small>{items.length}</small></button>
    {categories.map(cat=><button className="scp-category-option" key={cat.id} type="button" aria-pressed={selected===cat.id} onClick={()=>selectCategory(cat.id)}><span>{cat.titulo}</span><small>{items.filter(item=>item.categoria?.id===cat.id).length}</small></button>)}
    {menu && !categories.length && <p className="scp-no-categories">Todavía no hay categorías.</p>}
  </>
  const prices=items.map(item=>Number(item.precio)).filter(Number.isFinite)
  const priceRange=prices.length ? catalogMoney(Math.min(...prices))+" – "+catalogMoney(Math.max(...prices)) : ""
  return <main className={classes} style={storeVariables(theme.variante_tienda,theme) as React.CSSProperties}>
    <header className="scp-header">
      <div className="scp-header-inner">
        <Link className="scp-back" to={path + (product ? "#bl-products" : "#bl-services")} aria-label="Volver al negocio"><Icon name="back"/><span>Volver</span></Link>
        <Link className="scp-brand" to={path} aria-label={name}><PublicHeaderLogo src={theme.contenido_tienda.logo_encabezado} name={name} fallback={<strong>{name}</strong>}/></Link>
        <nav className="scp-navigation" aria-label="Catálogos">
          {(!product||hasOtherCatalog) && <Link aria-current={!product?"page":undefined} to={catalogPath(slug,"servicios")}>Servicios</Link>}
          {(product||hasOtherCatalog) && <Link aria-current={product?"page":undefined} to={catalogPath(slug,"productos")}>Productos</Link>}
          {!!categories.length && <details className="scp-categories-menu" ref={categoriesMenu}>
            <summary>Categorías <Icon name="chevron"/></summary>
            <div className="scp-dropdown"><strong>Explorar {kind}</strong>{categoryOptions(true)}</div>
          </details>}
        </nav>
        <div className="scp-search"><Icon name="search"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Buscar ${kind}`} aria-label={`Buscar ${kind}`}/>
          {query && <button type="button" aria-label="Borrar búsqueda" onClick={()=>setQuery("")}><Icon name="close"/></button>}
        </div>
      </div>
    </header>
    <div className="scp-shell">
      <div className="scp-breadcrumb"><Link to={path}>Inicio</Link><span aria-hidden="true">/</span><span>Catálogo</span><span aria-hidden="true">/</span><span>{product?"Productos":"Servicios"}</span></div>
      <section className="scp-intro" aria-labelledby="catalog-heading">
        <div><p className="scp-eyebrow">Catálogo</p><h1 id="catalog-heading">{heading}</h1><p>{product ? (canPurchase ? "Elegí lo que necesitás y retiralo en el local." : "Explorá los productos de este negocio.") : "Encontrá el servicio ideal y reservá tu próximo turno."}</p></div>
      </section>
      <div className="scp-toolbar">
        <div className="scp-results" role="status">{countLabel(visible.length,kind)}{visible.length!==items.length && <span> de {items.length}</span>}</div>
        <div className="scp-toolbar-actions">
          <button type="button" className="scp-filters-toggle scp-desktop-toggle" aria-expanded={desktopFilters} aria-controls="catalog-filters" onClick={()=>setDesktopFilters(v=>!v)}><Icon name="filters"/>{desktopFilters?"Ocultar filtros":"Mostrar filtros"}</button>
          <button type="button" className="scp-filters-toggle scp-mobile-toggle" aria-expanded={mobileFilters} aria-controls="catalog-filters" onClick={()=>setMobileFilters(v=>!v)}><Icon name="filters"/>Filtros{activeFilters>0&&<> ({activeFilters})</>}</button>
          <label className="scp-sort"><span>Ordenar por</span><select aria-label="Ordenar por" value={sort} onChange={e=>setSort(e.target.value as Sort)}><option value="catalog">Relevancia</option><option value="price-asc">Menor precio</option><option value="price-desc">Mayor precio</option><option value="name">Nombre A–Z</option></select></label>
        </div>
      </div>
      <div className="scp-layout" data-desktop-filters={desktopFilters} data-mobile-filters={mobileFilters}>
        <aside className="scp-filters" id="catalog-filters" aria-label="Filtros del catálogo">
          <div className="scp-filter-heading"><strong>Filtrar</strong>{activeFilters>0 && <button type="button" onClick={clear}>Limpiar</button>}</div>
          {!!categories.length && <details open className="scp-filter-group"><summary>Categorías <Icon name="chevron"/></summary><div className="scp-filter-options">{categoryOptions(false)}</div></details>}
          <details open className="scp-filter-group"><summary>Precio <Icon name="chevron"/></summary>
            <p className="scp-price-range">{priceRange}</p><div className="scp-price-inputs"><label>Mínimo<input type="number" min="0" inputMode="decimal" placeholder="Desde" value={min} onChange={e=>setMin(e.target.value)} aria-label="Precio mínimo"/></label><label>Máximo<input type="number" min="0" inputMode="decimal" placeholder="Hasta" value={max} onChange={e=>setMax(e.target.value)} aria-label="Precio máximo"/></label></div>
            {invalidPrice && <p className="scp-filter-error">El mínimo no puede superar el máximo.</p>}
          </details>
          {!product && items.some(item=>!!item.duracion) && <details open className="scp-filter-group"><summary>Duración <Icon name="chevron"/></summary>
            <div className="scp-radio-options">{[["","Cualquier duración"],["30","Hasta 30 min"],["60","Hasta 60 min"],["long","Más de 60 min"]].map(([value,label])=><label key={value}><input type="radio" name="catalog-duration" value={value} checked={duration===value} onChange={()=>setDuration(value)}/>{label}</label>)}</div>
          </details>}
          {product && <details open className="scp-filter-group"><summary>Disponibilidad <Icon name="chevron"/></summary><label className="scp-stock"><input type="checkbox" checked={inStock} onChange={e=>setInStock(e.target.checked)}/>Solo con stock</label></details>}
          <button className="scp-apply-filters" type="button" onClick={()=>setMobileFilters(false)}>Ver {countLabel(visible.length,kind)}</button>
        </aside>
        <section className="scp-listing" aria-label={heading}>
          {(activeFilters>0 || query) && <div className="scp-active-filters">
            {categoryName && <button onClick={()=>selectCategory("")}>{categoryName}<Icon name="close"/></button>}
            {(min!==""||max!=="") && <button onClick={()=>{setMin("");setMax("")}}>Precio<Icon name="close"/></button>}
            {duration && <button onClick={()=>setDuration("")}>Duración<Icon name="close"/></button>}
            {inStock && <button onClick={()=>setInStock(false)}>Con stock<Icon name="close"/></button>}
            {query && <button onClick={()=>setQuery("")}>“{query}”<Icon name="close"/></button>}
            <button className="scp-clear" onClick={clear}>Borrar filtros</button>
          </div>}
          {!visible.length ? <div className="scp-empty"><Icon name="search"/><h2>{items.length?"No encontramos resultados":"Todavía no hay "+kind}</h2><p>{items.length?"Probá otra búsqueda o cambiá los filtros.":"Volvé pronto para conocer las novedades."}</p>{items.length>0&&<button type="button" onClick={clear}>Ver todo</button>}</div> : <TemplateCatalogGrid full items={visible} slug={slug} kind={kind} canPurchase={canPurchase}
            getTitle={getTitle}
            getImage={item=>product?item.imagen_url:theme.contenido_tienda.servicios?.[item.id]?.imagen||item.imagen_url}/>}
        </section>
      </div>
    </div>
    <footer className="bl-footer">
      <span className="bl-footer-credit"><span>Hecho en</span><span className="bl-footer-logo" role="img" aria-label="Turnits"><img src="/assets/turnits-logo-completo.png" alt="" aria-hidden="true"/></span></span>
      <div className="bl-footer-links"><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos y condiciones</Link></div>
    </footer>
  </main>
}
