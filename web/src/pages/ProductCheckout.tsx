import * as React from "react"
import { AnimatePresence } from "framer-motion"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { appConfig } from "../config"
import BookingLogin, { readBookingToken, saveBookingToken } from "../components/BookingLogin"
import BrandPreloader from "../components/BrandPreloader"
import { BookingBackButton, BookingCardPayment, BookingCheckoutFrame, BookingCheckoutHeader, BookingCheckoutSummary,
  DEFAULT_TEMA, FillButton, FilaResumen, PagoBlock, StepTitle, bookingPaymentLabel, type BookingHeaderBusiness } from "../migrated/Booking"
import { catalogPath, type StoreCatalogItem, type Pickup } from "./StoreCatalogSections"
import "./ProductCheckout.css"

type Method = "mercadopago" | "tarjeta" | "transferencia" | "efectivo"
type Business = Omit<BookingHeaderBusiness,"business_name"|"logo_url"> & { business_name?:string;logo_url?:string|null;datos_bancarios?:{alias?:string;cbu?:string;titular?:string;banco?:string} }
type Listing = { business:Business; product:StoreCatalogItem|null; branches:Pickup[]; methods:Method[]; canPurchase:boolean }
type Buyer = { nombre_persona:string; apellido:string; telefono:string; email:string }
type Order = { id:string; estado:string; nombre:string; cantidad:number; importe:number; metodo_pago:Method; sucursal_nombre:string; sucursal_direccion?:string; telefono?:string }
type CardSession = {checkout_token:string;public_key:string;monto:number;email:string}
const money = new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"})
const emptyBuyer = {nombre_persona:"",apellido:"",telefono:"",email:""}
const methodData = {
  mercadopago:{ label:"Mercado Pago",hint:"Pagá desde tu cuenta de Mercado Pago.", logo:appConfig.booking.logoMercadoPago },
  tarjeta:{ label:"Tarjeta de crédito o débito",hint:"Completá el pago desde Turnits.", logo:appConfig.booking.logoTarjeta },
  transferencia:{label:"Transferencia bancaria",hint:"Adjuntá el comprobante para que el negocio lo confirme.",logo:appConfig.booking.logoTransferencia},
  efectivo:{label:"Efectivo",hint:"Pagá cuando retires en el local.",logo:appConfig.booking.logoEfectivo},
}
const terminal = new Set(["pagado","retirado","cancelado","vencido","reintegrado","reintegro_pendiente","no_encontrado"])
const orderLabels:Record<string,string> = {pendiente:"Tu pedido está pendiente de confirmación.",pagado:"Pago confirmado. Coordiná el retiro con el negocio.",retirado:"El negocio marcó tu pedido como retirado.",cancelado:"El pedido quedó cancelado.",vencido:"El pedido está vencido. No vuelvas a pagar este pedido.",reintegrado:"El pago fue reintegrado.",reintegro_pendiente:"Estamos gestionando un reintegro. No vuelvas a pagar.",no_encontrado:"Este pedido no está disponible para tu cuenta."}

export default function ProductCheckout() {
  const navigate=useNavigate()
  const params=useParams(),slug=(params.slug||"").trim().toLowerCase(), productId=params.productId||""
  const path="/"+encodeURIComponent(slug), endpoint=appConfig.apiUrl+"/productos"+path
  const [search,setSearch]=useSearchParams(), orderId=search.get("pedido")||"", paymentId=search.get("payment_id")||""
  const [listing,setListing]=React.useState<Listing|null>(null)
  const [token,setToken]=React.useState(readBookingToken), [loginRequest,setLoginRequest]=React.useState(0)
  const [buyer,setBuyer]=React.useState<Buyer>(emptyBuyer)
  const [branchId,setBranchId]=React.useState("")
  const [quantity,setQuantity]=React.useState(1),[method,setMethod]=React.useState<Method|"">("")
  const [proof,setProof]=React.useState<File|null>(null),[fileError,setFileError]=React.useState("")
  const [order,setOrder]=React.useState<Order|null>(null),[card,setCard]=React.useState<CardSession|null>(null)
  const [error,setError]=React.useState(""),[busy,setBusy]=React.useState(false),[loadError,setLoadError]=React.useState("")
  const [checkoutKey,setCheckoutKey]=React.useState(()=>crypto.randomUUID())
  const busyRef=React.useRef(false)
  React.useEffect(()=>{
    const controller=new AbortController()
    setListing(null);setLoadError("");setError("");setBranchId("");setQuantity(1);setMethod("");setOrder(null);setProof(null);setCheckoutKey(crypto.randomUUID())
    window.scrollTo(0,0)
    const get=async(url:string)=>{
      const r=await fetch(url,{signal:controller.signal,cache:"no-store"})
      const d=await r.json().catch(()=>null)
      if(!r.ok||!d?.success)throw new Error(d?.error||"No pudimos cargar el checkout.")
      return d
    }
    Promise.all([get(appConfig.apiUrl+"/negocio"+path),get(endpoint)]).then(([business,catalog])=>{
      if(controller.signal.aborted)return
      const b=business.negocio
      if(!b)throw Error("Negocio no disponible.")
      const branches:Pickup[]=catalog.retiros||[]
      setListing({business:b,product:(catalog.productos||[]).find((item:StoreCatalogItem)=>item.id===productId)||null,branches,
        methods:catalog.metodos_pago_disponibles||[],canPurchase:!business.suspendido&&catalog.compra_habilitada===true})
      if(branches.length===1)setBranchId(branches[0].id)
    }).catch(e=>{if(!controller.signal.aborted)setLoadError(e.message)})
    return ()=>controller.abort()
  },[endpoint,path,productId])
  React.useEffect(()=>{
    if(!token){setBuyer(emptyBuyer);return}
    const controller=new AbortController()
    fetch(appConfig.apiUrl+"/browse/identidad",{headers:{Authorization:`Bearer ${token}`},signal:controller.signal,cache:"no-store"}).then(async res=>{
      const d=await res.json()
      if(controller.signal.aborted)return
      if(res.status===401||res.status===403){saveBookingToken("");setToken("");return}
      if(res.ok&&d.perfil)setBuyer({nombre_persona:d.perfil.nombre_persona||"",apellido:d.perfil.apellido||"",telefono:d.perfil.telefono||"",email:d.perfil.email||""})
    }).catch(()=>{})
    return ()=>controller.abort()
  },[token])
  React.useEffect(()=>{
    if(!orderId||!token||order&&terminal.has(order.estado))return
    const controller=new AbortController()
    const check=async()=>{
      try{
        const r=await fetch(`${endpoint}/pedido/${encodeURIComponent(orderId)}?payment_id=${encodeURIComponent(paymentId)}`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal,cache:"no-store"})
        const d=await r.json()
        if(controller.signal.aborted)return
        if(r.status===401){saveBookingToken("");setToken("");return}
        if(r.status===404){setOrder({id:orderId,estado:"no_encontrado",nombre:"Pedido",cantidad:0,importe:0,metodo_pago:"mercadopago",sucursal_nombre:""});return}
        if(r.ok&&d.success)setOrder(d.pedido)
      }catch{}
    }
    void check();const timer=window.setInterval(check,7000)
    return ()=>{controller.abort();window.clearInterval(timer)}
  },[endpoint,orderId,paymentId,token,order?.estado])
  if(!listing&&!loadError)return <BrandPreloader/>
  if(!listing)return <main className="app-page"><section className="app-card"><h1>{loadError}</h1><Link to={catalogPath(slug,"productos")}>Volver al catálogo</Link></section></main>
  const {business,product,branches,canPurchase,methods}=listing
  const accent=/^#[\da-f]{6}$/i.test(business.tema?.primario||"")?business.tema!.primario!:DEFAULT_TEMA.primario
  const chosen=methods.includes(method as Method)?method:methods.length===1?methods[0]:""
  const branch=branches.find(item=>item.id===branchId)
  const maxQuantity=product?.stock==null?99:Math.min(99,Math.max(0,product.stock))
  const total=Number(product?.precio||0)*quantity
  const pay=async()=>{
    if(busyRef.current||!product||!chosen||!canPurchase)return
    setError("")
    if(!token){setLoginRequest(v=>v+1);return}
    if(!branch){setError("Elegí el punto de retiro.");return}
    if(!buyer.nombre_persona.trim()||!buyer.apellido.trim()||!buyer.telefono.trim()||!buyer.email){setError("Completá los datos de contacto.");return}
    if(quantity<1||quantity>maxQuantity){setError("Revisá la cantidad disponible.");return}
    if(chosen==="transferencia"&&!proof){setError("Adjuntá el comprobante.");return}
    busyRef.current=true;setBusy(true)
    try{
      const values={metodo:chosen,cantidad:quantity,sucursal_id:branch.id,nombre:buyer.nombre_persona,apellido:buyer.apellido,telefono:buyer.telefono,checkout_key:checkoutKey}
      const offline=chosen==="transferencia"||chosen==="efectivo"
      const headers:Record<string,string>={Authorization:`Bearer ${token}`}
      let body:BodyInit
      if(chosen==="transferencia"){
        const data=new FormData();for(const [key,value] of Object.entries(values))data.append(key,String(value))
        data.append("comprobante",proof!);body=data
      }else{headers["Content-Type"]="application/json";body=JSON.stringify(values)}
      const r=await fetch(`${endpoint}/${encodeURIComponent(product.id)}/${offline?"pago-manual/"+chosen:"checkout"}`,{method:"POST",headers,body})
      const d=await r.json()
      if(r.status===401){saveBookingToken("");setToken("");setLoginRequest(v=>v+1)}
      if(!r.ok||!d.success)throw Error(d.error||"No pudimos crear el pedido.")
      if(d.payment_url){const url=new URL(d.payment_url);if(url.protocol!=="https:"||!/(^|\.)mercadopago\.(com|com\.ar)$/.test(url.hostname))throw Error("No se pudo abrir el medio de pago.");window.location.assign(url.href)}
      else if(d.tarjeta){setCard(d.tarjeta);setSearch({pedido:d.tarjeta.checkout_token},{replace:true})}
      else if(d.pedido){setOrder(d.pedido);setSearch({pedido:d.pedido.id},{replace:true})}
      else throw Error("No recibimos confirmación del pedido.")
    }catch(e){setError(e instanceof Error?e.message:"No pudimos iniciar el pago.")}
    finally{busyRef.current=false;setBusy(false)}
  }
  const canBuy=!!product&&canPurchase&&maxQuantity>0
  const input=(key:keyof Buyer,label:string,type="text")=><label className="pc-field">{label}<input type={type} value={buyer[key]} readOnly={key==="email"} disabled={busy||!token} maxLength={key==="telefono"?35:100} onChange={e=>setBuyer(b=>({...b,[key]:e.target.value}))}/></label>
  const returnPath=catalogPath(slug,"productos")
  const left=<>
    <BookingCheckoutHeader business={{...business,business_name:business.business_name||slug,logo_url:business.logo_url||null}} accent={accent}/>
    <BookingBackButton label="Volver al catálogo" onClick={()=>navigate(returnPath)}/>
    <BookingLogin api={appConfig.apiUrl} slug={slug} loginRequest={loginRequest} onSession={setToken}/>
    <StepTitle title={orderId?"Estado de tu pedido":"Confirmá tu compra"}/>
    {orderId?<section className="pc-status" role="status">
      <strong>{order?.nombre||"Tu pedido"}</strong>
      <p>{!token?"Iniciá sesión para consultar el estado.":order?order.estado==="pendiente"&&order.metodo_pago==="efectivo"?"Pedido recibido. Pagá en el local cuando lo retires.":orderLabels[order.estado]||"Verificando el pago…":"Verificando el pedido…"}</p>
      {order&&order.estado!=="no_encontrado"&&<><FilaResumen label="Cantidad" valor={String(order.cantidad)}/><FilaResumen label="Total" valor={money.format(order.importe)}/><strong>Punto de retiro Local</strong><span>{order.sucursal_nombre}</span>{order.sucursal_direccion&&<span>{order.sucursal_direccion}</span>}<small>Pedido {order.id.slice(0,8).toUpperCase()}</small></>}
      {!token&&<FillButton fill={accent} onClick={()=>setLoginRequest(v=>v+1)}>Iniciar sesión</FillButton>}
      {token&&order&&canBuy&&((order.estado==="pendiente"&&order.metodo_pago==="mercadopago")||order.estado==="vencido")&&
        <FillButton fill={accent} onClick={()=>{setOrder(null);setCheckoutKey(crypto.randomUUID());setSearch({},{replace:true})}}>Volver al checkout</FillButton>}
      <Link to={returnPath}>Volver a productos</Link>
    </section>:!canBuy?<p role="status">Este producto no está disponible para comprar en este momento.</p>:<>
      <section className="pc-product">
        {product?.imagen_url&&<img src={product.imagen_url} alt="" />}
        <div><strong>{product?.nombre}</strong><p>{money.format(Number(product?.precio))}</p><label>Cantidad <input type="number" min={1} max={maxQuantity} step={1} value={quantity} disabled={busy} onChange={e=>setQuantity(Math.max(1,Math.min(maxQuantity,Math.floor(Number(e.target.value)||1))))}/></label></div>
      </section>
      <section className="pc-contact"><h2>Tus datos</h2>{!token&&<p>Iniciá sesión para completar los datos de tu compra.</p>}
        {input("nombre_persona","Nombre")}{input("apellido","Apellido")}{input("email","Email","email")}{input("telefono","Teléfono","tel")}
      </section>
      <section className="pc-pickups"><h2>Punto de retiro Local</h2><p>Retirá tu producto en el local. No realizamos envíos.</p>
        <div role="radiogroup" aria-label="Punto de retiro Local">{branches.map(item=><label key={item.id} className="pc-pickup" data-selected={branchId===item.id} >
          <input type="radio" name="pickup" value={item.id} checked={branchId===item.id} disabled={busy} onChange={()=>setBranchId(item.id)}/>
          {item.foto_url&&<img src={item.foto_url} alt="" loading="lazy"/>}<span><strong>{item.nombre}</strong>{item.direccion&&<small>{item.direccion}</small>}</span>
        </label>)}</div>
        {!branches.length&&<p>El negocio aún no tiene un punto de retiro disponible.</p>}
      </section>
    </>}
  </>
  const right=!orderId&&canBuy?<><BookingCheckoutSummary title="Resumen de tu compra"><FilaResumen label={product!.nombre} valor={money.format(Number(product!.precio))}/><FilaResumen label="Cantidad" valor={String(quantity)}/><FilaResumen label="Punto de retiro" valor={branch?.nombre||"Seleccioná el local"}/><FilaResumen label="Total a pagar" valor={money.format(total)}/></BookingCheckoutSummary>
    {methods.length?<><div className="pc-payment-heading">Método de pago</div><PagoBlock metodos={methods.map(value=>({key:value,label:methodData[value].label,detalle:methodData[value].hint}))}
      seleccionado={chosen} onSelect={(value:Method)=>{setMethod(previous=>previous===value?"":value);setError("");setFileError("")}}
      logos={Object.fromEntries(Object.entries(methodData).map(([key,value])=>[key,value.logo]))} datosBancarios={business.datos_bancarios} comprobante={proof} errorArchivo={fileError}
      onArchivo={(file:File|null)=>{if(file&&(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>3*1024*1024)){setFileError("Adjuntá una imagen JPG, PNG o WEBP de hasta 3 MB.");setProof(null)}else{setFileError("");setProof(file)}}}
      onQuitarArchivo={()=>{setFileError("");setProof(null)}} montoATransferir={total} accent={accent} pickup disabled={busy}/></>:<p>El negocio todavía no configuró un medio de pago.</p>}
    {error&&<p role="alert" className="pc-error">{error}</p>}
    <FillButton fill={accent} disabled={!chosen||busy||(!branch&&!!token)} onClick={()=>void pay()}>{busy?"Procesando…":!token?"Iniciar sesión para continuar":bookingPaymentLabel(chosen,"Elegí un medio de pago")}</FillButton>
  </>:undefined
  return <><BookingCheckoutFrame theme={business.tema} left={left} right={right}/><AnimatePresence>{card&&<BookingCardPayment session={card} api={appConfig.apiUrl} accent={accent} authorization={`Bearer ${token}`} paymentPath={`/productos${path}/tarjeta`} statusPath={`/productos${path}/tarjeta/estado`} onClose={()=>{setCard(null);setCheckoutKey(crypto.randomUUID())}}/>}</AnimatePresence></>
}
