import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router"
import { appConfig } from "../config"
import { selectStoredSession } from "../shared/session-startup"
import { platformCheckoutPath, safeCheckoutReturn, checkoutBackPath } from "../shared/platform-checkout-path"
import { loadBookingMpSdk } from "../shared/booking-mp-sdk.js"
import { PaymentSpinner } from "../components/PaymentSpinner"
import "./PlatformCheckout.css"

type Kind = "plan" | "creditos"
type Method = "tarjeta" | "mercadopago"
type Purchase = { id: string; monto: number; medio: Method; status: string; plan?: "basico" | "premium"; periodo?: "mensual" | "anual"; dias?: number; creditos?: number; email?: string; public_key?: string; payment_url?: string | null; programada?: boolean; fecha_inicio?: string | null }
type Checkout = { tipo: Kind; compra: Purchase; comprador: string; slug: string; tarjeta_disponible: boolean; mercadopago_disponible: boolean; puede_pagar: boolean; fecha_vencimiento?: string | null }
const terminal = ["rejected","cancelled","refunded","charged_back"]
const unresolved = ["procesando","pending","unknown","in_process","authorized","review"]
const money = (n: number) => "$" + Number(n).toLocaleString("es-AR",{maximumFractionDigits:2})
const planFeatures = {
    basico:["Todo lo de Gratis","Hasta 10 servicios y 10 productos","Hasta 10 promociones y 5 suscripciones de servicios","Titular + 2 miembros de equipo","Hasta 50 clientes visibles","Temas y estadísticas completas","Acceso y rendimiento del equipo","Transferencia, efectivo y reservas sin cobro previo","Sin comisión de Turnits"],
    premium:["Todo lo de Básico","Servicios, productos, promociones y suscripciones sin límite","Profesionales y clientes ilimitados","Sucursales y encargados por sede","Soporte prioritario","Sin comisión de Turnits"],
}
function product(data: Checkout) {
    const c=data.compra
    if(data.tipo==="creditos")return {title:c.creditos+" créditos",duration:"Pago único",includes:[c.creditos+" créditos de reservas manuales","Se suman al saldo de tu negocio","Acreditación al confirmarse el pago"]}
    return {title:"Plan "+(c.plan==="premium"?"Premium":"Básico"),duration:c.periodo==="anual"?"Vigente durante un año":"Vigente durante un mes",includes:planFeatures[c.plan==="premium"?"premium":"basico"]}
}

function CardBrick({compra,onSubmit}:{compra:Purchase;onSubmit:(card:any)=>Promise<void>}) {
    const container=useRef("turnits-platform-card-"+Math.random().toString(36).slice(2))
    const callback=useRef(onSubmit); callback.current=onSubmit
    const [ready,setReady]=useState(false)
    const [slow,setSlow]=useState(false)
    const [error,setError]=useState("")
    const [retry,setRetry]=useState(0)
    const sending=useRef(false)
    useEffect(()=>{
        let cancelled=false,formReady=false,controller:any
        setReady(false);setError("");setSlow(false)
        const slowTimer=window.setTimeout(()=>{if(!cancelled&&!formReady)setSlow(true)},8000)
        const deadline=window.setTimeout(()=>{if(!cancelled&&!formReady)setError("El formulario está tardando demasiado en cargar. Reintentá o elegí Mercado Pago.")},25000)
        const clear=()=>{window.clearTimeout(slowTimer);window.clearTimeout(deadline)}
        loadBookingMpSdk().then(async()=>{
            if(cancelled)return
            const mp=new (window as any).MercadoPago(compra.public_key,{locale:"es-AR"})
            const instance=await mp.bricks().create("cardPayment",container.current,{
                initialization:{amount:Number(compra.monto),payer:{email:compra.email}},
                customization:{paymentMethods:{minInstallments:1,maxInstallments:1},visual:{hideFormTitle:true,style:{theme:"default",customVariables:{baseColor:"#196b1f",borderRadiusMedium:"12px"}}}},
                callbacks:{
                    onReady:()=>{if(!cancelled){formReady=true;clear();setReady(true);setSlow(false);setError("")}},
                    onError:()=>{if(!cancelled){if(!formReady){clear();setError("No pudimos cargar el formulario seguro.")}else setError("Revisá los datos de la tarjeta.")}},
                    onSubmit:async(card:any)=>{if(cancelled||sending.current)throw Error("Consultá el estado del pago.");sending.current=true;setError("");try{await callback.current(card)}finally{sending.current=false}},
                }
            })
            if(cancelled)void instance.unmount();else controller=instance
        }).catch(()=>{if(!cancelled){clear();setError("No pudimos abrir el formulario seguro.")}})
        return()=>{cancelled=true;clear();if(controller)Promise.resolve(controller.unmount()).catch(()=>{})}
    },[compra.id,compra.monto,compra.public_key,compra.email,retry])
    return <div className="tc-secure-form">
        {!ready&&!error&&<PaymentSpinner label={slow?"Mercado Pago está demorando en cargar…":"Cargando formulario seguro…"}/>}
        {error&&<p role="status" className="tc-message">{error}</p>}
        {!ready&&error&&<button type="button" className="tc-action" onClick={()=>setRetry(n=>n+1)}>Reintentar formulario</button>}
        <div id={container.current}/>
    </div>
}

export default function PlatformCheckout(){
    const {id:pathId}=useParams()
    const location=useLocation()
    const navigate=useNavigate()
    const params=new URLSearchParams(location.search)
    const id=pathId||params.get("id")||""
    const kind=params.get("tipo")||""
    const origin=params.get("origen")||""
    const returned=params.get("retorno")||""
    const session=selectStoredSession()
    const owner=session?.slug&&(!session.role||session.role==="owner")?session:null
    const token=owner?.token||""
    const [data,setData]=useState<Checkout|null>(null)
    const [loading,setLoading]=useState(true)
    const [notAuthorized,setNotAuthorized]=useState(false)
    const [error,setError]=useState("")
    const [message,setMessage]=useState("")
    const [busy,setBusy]=useState(false)
    const [expanded,setExpanded]=useState(false)
    const summaryRef=useRef<HTMLElement>(null)
    useLayoutEffect(()=>{
        const summary=summaryRef.current
        if(!summary)return
        const measure=()=>{
            if(window.innerWidth<=760)summary.style.setProperty("--tc-summary-bottom",Math.max(0,summary.getBoundingClientRect().bottom)+"px")
        }
        measure()
        const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null
        observer?.observe(summary)
        window.addEventListener("resize",measure);window.addEventListener("scroll",measure,{capture:true,passive:true})
        window.visualViewport?.addEventListener("resize",measure)
        return()=>{observer?.disconnect();window.removeEventListener("resize",measure);window.removeEventListener("scroll",measure,true);window.visualViewport?.removeEventListener("resize",measure)}
    },[data?.compra.id])
    useEffect(()=>{
        if(!expanded)return
        const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")setExpanded(false)}
        const onResize=()=>{if(window.innerWidth>760)setExpanded(false)}
        document.addEventListener("keydown",onKey);window.addEventListener("resize",onResize)
        return()=>{document.removeEventListener("keydown",onKey);window.removeEventListener("resize",onResize)}
    },[expanded])
    const [retry,setRetry]=useState(0)
    const [copied,setCopied]=useState(false)
    const busyRef=useRef(false)
    const checking=useRef(false)
    const currentId=useRef(id);currentId.current=id
    const currentData=useRef(data);currentData.current=data
    const api=appConfig.apiUrl
    const returnPath=safeCheckoutReturn("/checkout/"+id+location.search.replace(/([?&])id=[^&]+&?/,"$1"))||"/planes"
    const login="/login?"+new URLSearchParams({tipo:"negocio",volver:returnPath})
    const payPath=(d:Checkout)=>d.tipo==="plan"?"/suscripcion/"+encodeURIComponent(d.slug)+"/compra":"/admin/creditos/"+encodeURIComponent(d.slug)+"/compra"
    const backPath=data?checkoutBackPath(data.tipo,origin,data.slug):"/planes"
    async function request(path:string,body?:any,signal?:AbortSignal){
        const r=await fetch(api+path,{method:body===undefined?"GET":"POST",headers:{Authorization:"Bearer "+token,...(body===undefined?{}:{"Content-Type":"application/json"})},
            ...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store",signal})
        const payload=await r.json().catch(()=>({}))
        if(!r.ok||payload.success===false)throw Object.assign(Error(payload.error||"No pudimos completar la operación."),{status:payload.status,httpStatus:r.status,compra:payload.compra})
        return payload
    }
    useEffect(()=>{
        document.title="Turnits | Checkout"
        if(!id||!token)return
        const controller=new AbortController()
        setLoading(true);setData(null);setError("");setMessage("");setNotAuthorized(false)
        request("/checkout/"+encodeURIComponent(id)+(kind?"?tipo="+encodeURIComponent(kind):""),undefined,controller.signal)
            .then(result=>{if(!controller.signal.aborted)setData(result)})
            .catch(e=>{if(!controller.signal.aborted){if(e.httpStatus===401)setNotAuthorized(true);else setError(e.message)}})
            .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
        return()=>controller.abort()
    },[api,token,id,kind,retry])

    useEffect(()=>{if(data?.tarjeta_disponible&&data.puede_pagar&&!terminal.includes(data.compra.status)&&data.compra.status!=="approved")void loadBookingMpSdk().catch(()=>{})},[data?.tarjeta_disponible,data?.puede_pagar,data?.compra.status])

    function applyResult(d:Checkout,result:any){
        if(currentId.current!==d.compra.id)return
        const status=result.status||(result.estado==="acreditada"?"approved":result.estado==="revocada"?"refunded":"unknown")
        setData(previous=>previous&&previous.compra.id===d.compra.id?{...previous,
            fecha_vencimiento:result.fecha_vencimiento||previous.fecha_vencimiento,
            compra:{...previous.compra,status,programada:result.programada??previous.compra.programada,fecha_inicio:result.fecha_inicio??previous.compra.fecha_inicio}}:previous)
        setMessage(result.message||(status==="approved"?"Pago aprobado.":status==="rejected"?"El pago no se aprobó. Podés volver a elegir un medio de pago.":unresolved.includes(status)?"Estamos verificando tu pago. No vuelvas a pagar.":""))
    }
    async function checkPayment(d:Checkout,manual=false){
        if(checking.current||busyRef.current||currentId.current!==d.compra.id)return
        checking.current=true
        try{const result=await request(payPath(d)+"/"+encodeURIComponent(d.compra.id)+(d.tipo==="plan"?"/estado":""));applyResult(d,result)}
        catch(e:any){if(manual&&currentId.current===d.compra.id)setError(e.message||"No pudimos consultar el estado del pago.")}
        finally{checking.current=false}
    }
    useEffect(()=>{
        if(!data)return
        const d=data
        const poll=unresolved.includes(d.compra.status)||(d.compra.medio==="mercadopago"&&d.compra.status==="nuevo"&&["aprobado","pendiente","cancelado"].includes(returned))
        if(!poll)return
        let attempts=0
        const check=()=>{if(d.compra.status==="nuevo"&&attempts++>=12)return;void checkPayment(d)}
        check()
        const timer=window.setInterval(check,5000)
        return()=>window.clearInterval(timer)
    },[data?.compra.id,data?.compra.status,returned,token])

    async function selectMethod(medio:Method,force=false){
        const d=currentData.current
        if(!d||busyRef.current||!d.puede_pagar||unresolved.includes(d.compra.status)||d.compra.status==="approved")return
        if(medio===d.compra.medio&&d.compra.status==="nuevo"&&!force)return
        if(medio==="tarjeta"&&!d.tarjeta_disponible||medio==="mercadopago"&&!d.mercadopago_disponible)return
        busyRef.current=true;setBusy(true);setError("");setMessage("")
        try{
            if(!terminal.includes(d.compra.status))await request(payPath(d)+"/"+encodeURIComponent(d.compra.id)+"/cancelar",{})
            const offer=d.tipo==="plan"?{plan:d.compra.plan,periodo:d.compra.periodo}:{creditos:d.compra.creditos}
            const result=await request(payPath(d),{...offer,medio,origen:"checkout",origen_checkout:origin})
            if(!result.compra?.id)throw Error("No pudimos preparar la compra.")
            navigate(platformCheckoutPath(result.compra.id,d.tipo,origin),{replace:true})
        }catch(e:any){
            if(e.compra?.id&&e.compra.id!==d.compra.id)navigate(platformCheckoutPath(e.compra.id,d.tipo,origin),{replace:true})
            else{
                setError(e.message||"No pudimos cambiar de medio. Consultá el estado.")
                try{const current=await request("/checkout/"+encodeURIComponent(d.compra.id)+"?tipo="+d.tipo);if(currentId.current===d.compra.id)setData(current)}catch{}
            }
        }finally{busyRef.current=false;setBusy(false)}
    }
    async function submitCard(card:any){
        const d=currentData.current
        if(!d||busyRef.current||d.compra.status!=="nuevo"||!d.puede_pagar)throw Error("Consultá el estado antes de volver a pagar.")
        busyRef.current=true;setBusy(true);setError("");setMessage("")
        try{const result=await request(payPath(d)+"/"+encodeURIComponent(d.compra.id)+"/pagar",{card});applyResult(d,result)}
        catch(e:any){
            if(currentId.current===d.compra.id){
                setData(prev=>prev?{...prev,compra:{...prev.compra,status:e.status||"unknown"}}:prev)
                setError(e.message||"No pudimos confirmar el pago. Consultá su estado antes de volver a pagar.")
            }
            throw e
        }finally{busyRef.current=false;setBusy(false)}
    }
    if(!token||notAuthorized)return <Navigate to={login} replace/>
    if(!pathId&&id)return <Navigate to={safeCheckoutReturn("/checkout/"+id+location.search)||"/planes"} replace/>
    if(!id)return <Navigate to="/planes" replace/>
    if(loading)return <main className="tc-loading"><PaymentSpinner label="Cargando tu compra…"/></main>
    if(!data)return <main className="tc-loading"><h1>No pudimos abrir esta compra</h1><p role="alert">{error}</p><button className="tc-action" onClick={()=>setRetry(n=>n+1)}>Reintentar</button><Link to="/planes">Volver a los planes</Link></main>
    const c=data.compra,p=product(data),approved=c.status==="approved",inProgress=unresolved.includes(c.status)
    const canSelect=!busy&&!approved&&!inProgress&&data.puede_pagar
    const showMpAction=data.puede_pagar&&c.medio==="mercadopago"&&c.status==="nuevo"
    return <main className="tc-page">
        <header className="tc-brand"><Link to={backPath} aria-label="Turnits - volver"><img src={appConfig.logoUrl} alt="Turnits"/></Link></header>
        <aside ref={summaryRef} className={"tc-summary"+(expanded?" is-open":"")} aria-label="Resumen de la compra">
            <div className="tc-summary-desktop"><h1>{p.title}</h1><strong>{money(c.monto)}<small> ARS</small></strong><p>{p.duration}</p></div>
            <button type="button" className="tc-summary-mobile" aria-expanded={expanded} aria-controls="tc-summary-details" onClick={()=>setExpanded(open=>!open)}>
                <span>{p.title}</span><span className="tc-mobile-price">{money(c.monto)} <small>ARS</small><svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            </button>
            <div id="tc-summary-details" className="tc-summary-details"><p className="tc-summary-mobile-duration">{p.duration}</p><h2>Incluye:</h2><ul>{p.includes.map(item=><li key={item}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m3 10 5 5 9-11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><span>{item}</span></li>)}</ul></div>
        </aside>
        <section className="tc-payment" aria-label="Pago">
            <div className="tc-payment-inner">
                <p className="tc-buyer">Estás comprando como <strong>{data.slug}</strong></p>
                <div className="tc-order"><span>ID de compra: <span className="tc-order-id">{c.id}</span></span><button type="button" onClick={()=>void navigator.clipboard.writeText(c.id).then(()=>setCopied(true)).catch(()=>setCopied(false))}>{copied?"Copiado":"Copiar"}</button></div>
                {approved?<div className="tc-result" role="status"><span className="tc-result-icon" aria-hidden="true">✓</span><h2>Pago aprobado</h2><p>{data.tipo==="creditos"?"Tus créditos ya están acreditados.":c.programada&&c.fecha_inicio?"Tu nuevo plan comienza el "+new Date(c.fecha_inicio+"T12:00:00").toLocaleDateString("es-AR")+".":"Tu plan ya está activo."}</p><Link className="tc-action" to={backPath}>Volver a Turnits</Link></div>:<>
                <div role="group" aria-label="Medio de pago" className="tc-methods">
                    <button type="button" className={"tc-method"+(c.medio==="tarjeta"?" is-selected":"")} aria-pressed={c.medio==="tarjeta"} disabled={!canSelect||!data.tarjeta_disponible} onClick={()=>void selectMethod("tarjeta",terminal.includes(c.status))}><img src={appConfig.booking.logoTarjeta} alt=""/><span>Tarjeta de crédito o débito</span></button>
                    <button type="button" className={"tc-method"+(c.medio==="mercadopago"?" is-selected":"")} aria-pressed={c.medio==="mercadopago"} disabled={!canSelect||!data.mercadopago_disponible} onClick={()=>void selectMethod("mercadopago",terminal.includes(c.status))}><img src={appConfig.booking.logoMercadoPago} alt=""/><span>Mercado Pago</span></button>
                </div>
                <div className={"tc-form-area"+(showMpAction?" tc-form-area-mp":"")}>
                    {busy&&<PaymentSpinner label="Procesando…"/>}
                    {!data.puede_pagar?<p role="status">Renová tu plan para comprar créditos. <Link to="/planes">Ver planes</Link></p>:null}
                    {data.puede_pagar&&c.medio==="tarjeta"&&c.status==="nuevo"&&(c.public_key&&data.tarjeta_disponible?<CardBrick compra={c} onSubmit={submitCard}/>:<p role="status" className="tc-message">El formulario de tarjeta no está disponible por ahora. {data.mercadopago_disponible?"Podés elegir Mercado Pago.":"Volvé a intentar más tarde."}</p>)}
                    {showMpAction&&!busy&&(c.payment_url?<a className="tc-action tc-mp-action" href={c.payment_url}>Continuar en Mercado Pago</a>:<button type="button" className="tc-action tc-mp-action" onClick={()=>void selectMethod("mercadopago",true)}>Continuar en Mercado Pago</button>)}
                    {inProgress&&<div className="tc-result"><h2>Estamos verificando el pago</h2><p>No vuelvas a pagar mientras se confirma el resultado.</p><button type="button" disabled={busy} className="tc-action" onClick={()=>void checkPayment(data,true)}>Consultar estado</button></div>}
                    {terminal.includes(c.status)&&<div className="tc-result"><h2>{c.status==="refunded"||c.status==="charged_back"?"Pago revertido":"El pago no se completó"}</h2><button type="button" className="tc-action" disabled={!canSelect} onClick={()=>void selectMethod(c.medio,true)}>Volver a intentar</button></div>}
                    {error&&<p className="tc-error" role="alert">{error}</p>}
                    {message&&<p className="tc-message" role="status">{message}</p>}
                    {c.medio==="tarjeta"&&<p className="tc-secure-note">Pago seguro procesado por Mercado Pago. Turnits no almacena los datos de tu tarjeta.</p>}
                </div></>}
                <Link className="tc-back" to={backPath}>Volver</Link>
            </div>
        </section>
    </main>
}
