import PanelEmptyState from "../../components/PanelEmptyState"
import parsePhoneNumber from "libphonenumber-js/min"
import * as React from "react"
import { CatalogToolbar } from "./CatalogToolbar"
import LoadingRunner from "../../components/LoadingRunner"
import { appConfig } from "../../config"
import { ClientesGrid_getSlug, ClientesGrid_getToken } from "./common"
import { TurnitsPlanRequirement } from "./shared"
import { ClientOfferDraft } from "./client-offer"
import whatsappIcon from "../../components/whatsapp-icon.svg"
import "./clientes.css"
import { clientesVisibles, coincideCliente, type ClienteAgenda } from "./cliente-agenda"

const clientFilters = [{id:"todos",label:"Todos"},{id:"recurrentes",label:"Recurrentes"},{id:"nuevos",label:"Una reserva"}] as const
const clientSorts = [{id:"recientes",label:"Recientes"},{id:"reservas",label:"Más reservas"},{id:"total",label:"Mayor importe"},{id:"nombre",label:"Nombre A–Z"}] as const

const avatarColors = ["#d5e9df", "#f3dccf", "#dce4fb", "#ebdef4", "#f3e6b9", "#d2e9ed", "#f2dce3", "#dee7c8", "#dce2e7"]
function ClientAvatar({nombre,apellido,identity}: {nombre:string; apellido?:string; identity:string}) {
    let hash = 0
    for (const char of identity) hash = (Math.imul(hash,31) + char.charCodeAt(0)) >>> 0
    const initials = [nombre,apellido].map(part=>Array.from(part?.trim() || "")[0]).join("").toLocaleUpperCase("es")
    return <b className="client-avatar" aria-hidden="true" style={{backgroundColor:avatarColors[hash % avatarColors.length]}}>{initials}</b>
}

function ClientEmail({email}: {email: string}) {
    const ref = React.useRef<HTMLElement>(null)
    React.useLayoutEffect(() => {
        const label = ref.current
        if (!label || !email) return
        const measure = document.createRange()
        measure.selectNodeContents(label)
        let lastWidth = -1
        function fit() {
            if (!label?.isConnected) return
            lastWidth = label.clientWidth
            label.style.fontSize = ""
            label.style.whiteSpace = "nowrap"
            const baseSize = parseFloat(getComputedStyle(label).fontSize)
            const textWidth = measure.getBoundingClientRect().width
            if (textWidth > lastWidth && lastWidth > 0) {
                label.style.fontSize = Math.max(10, Math.floor(baseSize * lastWidth / textWidth * 10) / 10) + "px"
            }
            label.style.whiteSpace = ""
        }
        fit()
        const observer = new ResizeObserver(() => {
            if (label.clientWidth !== lastWidth) fit()
        })
        observer.observe(label)
        document.fonts.addEventListener("loadingdone", fit)
        return () => {
            observer.disconnect()
            document.fonts.removeEventListener("loadingdone", fit)
        }
    }, [email])
    return <small ref={ref} title={email}>{email}</small>
}

function displayPhone(value: string) {
    if (!value) return ""
    const digits = value.replace(/\D/g, "").replace(/^00/, "")
    return parsePhoneNumber("+" + digits)?.formatInternational() || value
}

export function ClientesGrid({baseUrl = appConfig.apiUrl, porPagina = 12, onReservar}: {baseUrl?:string; porPagina?:number; accentColor?:string; onReservar?:(cliente: ClienteAgenda) => void}) {
    const [sort,setSort] = React.useState("recientes")
    const [query,setQuery] = React.useState("")
    const [filter,setFilter] = React.useState("todos")
    const [recipient,setRecipient] = React.useState<any>(null)
    const [total,setTotal]=React.useState(0)
    const [clientes, setClientes] = React.useState<any[]>([])
    const [loading, setLoading] = React.useState(true)
    const [error, setError] = React.useState("")
    const [visibles, setVisibles] = React.useState(porPagina)
    const [plan, setPlan] = React.useState<"gratis" | "basico" | "premium">("gratis")

    const esPremium = plan !== "gratis"
    const limiteClientes = plan === "premium" ? Infinity : plan === "basico" ? 50 : 10
    const clientesFiltrados = clientesVisibles(clientes, plan)

    React.useEffect(() => {
        const api = baseUrl.replace(/\/+$/, "")
        let retries = 0
        let retryTimer: ReturnType<typeof setTimeout> | null = null

        const fetchData = async (slug: string, token: string) => {
            try {
                const res = await fetch(`${api}/admin/clientes/${slug}`, {
                    headers: { Authorization: `Bearer ${token}` },
                    cache: "no-cache",
                })
                if (res.status === 401) {
                    setError("Sesión expirada.")
                    setLoading(false)
                    return
                }
                if (!res.ok) throw new Error(`HTTP ${res.status}`)
                const result = await res.json()
                setPlan(
                    ["basico", "premium"].includes(
                        result?.plan || result?.config?.plan
                    )
                        ? (result?.plan || result?.config?.plan)
                        : "gratis"
                )
                setClientes(result.clientes || [])
                setTotal(result.total || 0)
                setError("")
            } catch {
                setError("Error de conexión.")
            } finally {
                setLoading(false)
            }
        }

        const tryInit = () => {
            const slug = ClientesGrid_getSlug()
            const token = ClientesGrid_getToken()
            if (slug && token) {
                fetchData(slug, token)
                return
            }
            if (++retries >= 10) {
                setError(!slug ? "Falta ?u=slug en la URL." : "Sin sesión.")
                setLoading(false)
                return
            }
            retryTimer = setTimeout(tryInit, 300)
        }
        tryInit()
        return () => {
            if (retryTimer) clearTimeout(retryTimer)
        }
    }, [baseUrl])

    React.useEffect(() => {
        setVisibles(porPagina)
    }, [porPagina, filter, query, sort])


    if (loading) return <LoadingRunner card label="Cargando clientes…" />
    if (error) return <p role="alert">{error}</p>
    const search = query.trim().toLocaleLowerCase("es")
    const results = clientesFiltrados.filter(c => (filter === "todos" || (filter === "recurrentes" ? c.turnos > 1 : c.turnos === 1)) &&
        coincideCliente(c, search))
    if(sort==="reservas")results.sort((a,b)=>b.turnos-a.turnos)
    if(sort==="total")results.sort((a,b)=>b.total-a.total)
    if(sort==="nombre")results.sort((a,b)=>(a.nombre+" "+(a.apellido || "")).localeCompare(b.nombre+" "+(b.apellido || ""),"es"))
    return <section className="clients-panel">
        <CatalogToolbar label="clientes" filters={clientFilters} filterValue={filter} onFilter={setFilter}
            sort={sort} onSort={setSort} opcionesOrden={clientSorts} search={query} onSearch={setQuery}/>
        <div className="clients-stats" role="status">
            <span><strong>{results.length}</strong> {results.length === 1 ? "cliente" : "clientes"}</span>
            <span><strong>{results.filter(c => c.turnos > 1).length}</strong> con más de una reserva</span>
            {(query || filter !== "todos") && <button type="button" onClick={() => { setQuery(""); setFilter("todos") }}>Limpiar filtros</button>}
        </div>
        <div className="clients-board">
            {results.slice(0,visibles).map(c=><article key={c.bookingId}>
                <header><ClientAvatar nombre={c.nombre} apellido={c.apellido} identity={c.telefono || c.email || [c.nombre,c.apellido].join(" ")} /><div><h3>{c.nombre} {c.apellido}</h3>
                {esPremium && <><ClientEmail email={c.email || ""} /><small>{displayPhone(c.telefono)}</small></>}</div></header>
                <dl><div><dt>Reservas</dt><dd>{c.turnos}</dd></div><div><dt>Importe</dt><dd>{money.format(c.total)}</dd></div>
                <div><dt>Última visita</dt><dd>{c.ultimaVisita || "Sin visitas"}</dd></div>
                <div><dt>Intervalo medio</dt><dd>{c.intervalo ? c.intervalo+" días" : "—"}</dd></div></dl>
                <footer>
                {onReservar && <button type="button" className="client-book" onClick={() => onReservar(c)}>+ Agendar turno</button>}
                {esPremium && <><button className="client-offer-action" disabled={!c.telefono || !c.email} title={!c.telefono || !c.email ? "Se necesita teléfono y correo para enviar una promoción." : undefined} onClick={()=>setRecipient(c)}>Ofrecer Promoción</button>
                {c.telefono && <a target="_blank" rel="noreferrer" href={"https://wa.me/"+c.telefono.replace(/\D/g,"")}><img src={whatsappIcon} alt="" width="16" height="16" />WhatsApp</a>}</>}</footer>
            </article>)}
            {!results.length && <PanelEmptyState fullPage>{clientes.length ? "No hay clientes que coincidan." : "Aún no hay clientes registrados."}</PanelEmptyState>}
        </div>
        {!!results.length && <p className="clients-info">El importe incluye pagos registrados y el valor de reservas confirmadas o completadas sin cobro online. El intervalo medio se calcula entre días de visita.</p>}
        {visibles < results.length && <button onClick={()=>setVisibles(v=>v+porPagina)}>Ver más</button>}
        {total > limiteClientes && <p>{total-limiteClientes} clientes más <TurnitsPlanRequirement premiumOnly={plan==="basico"}/></p>}
        {recipient && <ClientOfferDraft bookingId={recipient.bookingId} baseUrl={baseUrl} name={[recipient.nombre,recipient.apellido].filter(Boolean).join(" ")} onClose={()=>setRecipient(null)}/>}
    </section>
}
const money = new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0})
