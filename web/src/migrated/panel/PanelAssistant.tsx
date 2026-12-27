import { panelDestination, navigationRequest, explainDestination, type PanelDestination } from "./otturn-navigation"
import { financeReply, barGeometry, type FinanceAction, type FinanceVisual } from "./otturn-finance"
import { dialogueHelp, nextBookingDays } from "./otturn-dialog"
import { asksAvailability, availabilitySummary } from "./otturn-availability"
import { serviceQueryIntent, shouldAnswerDepositIntent } from "./otturn-service-queries"
import { serviceStatusIntent } from "./otturn-service-status"
import { productIntent, productSalesQuery, soldQuantity, stockAfterSale, type Product, type ProductIntent } from "./otturn-products"
import { financeFollowup } from "./otturn-followup"
import { insightIntent, insightReply } from "./otturn-insights"
import { actionKind, prepareAction, quickReply, type Action } from "./otturn-actions"
import { TurnitsGlobalSaveManager_get } from "./common"
import React, { useEffect, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { MenuFooter_getSlug, MenuFooter_getToken, type SeccionId } from "./common"
import { BackButton } from "../../components/BackButton"
import "./PanelAssistant.css"
import { normalizeOtturn as normalize, isBookingDismissal, isBookingConfirmation, asksForExplanation, cannotExecuteFromChat, unclearRequestReply, wantsNewBooking, needsMessageRepeated, bookingChoice, relativeMinutes, relativeBookingDirection, relativeBookingTime, isAtOrAfterTime, shiftBookingTime, moveClientName, moveTimePreference, wantsBookingMove, moveDestinationDate, paymentFromText, bookingPaymentAmount, type OtturnPayment, dateFromText, timeFromText, containsName, nameFromReply, requiresClientIdentityConfirmation, matchOtturnServices, everydayOtturn, correctedBookingDetail, bookingClientFromText, bookingClientsFromText, sequentialBookingClientFromText, secondBookingTimeFromText, startsFromTime, sequentialBookingForClient } from "./otturn-language"

type ServiceProposal = { name:string; field:"precio"|"duracion"; previous:number|null; value:number; token:string }

type Interactive = {
 type:"suggestions"|"select"|"service_edit";
 field?:"service"|"precio"|"duracion"; purpose?:"deposit"|"booking";
 label?:string; selected?:string|null; options?:{label:string;value?:string;message?:string;image?:string;icon?:HintIconName}[]
}
type Message = { role:"assistant"|"user"; text:string; proposal?:ServiceProposal; destination?:PanelDestination; clientOptions?:Client[]; newClientAllowed?:boolean; interactive?:Interactive; serviceList?:Service[]; visual?:FinanceVisual; advice?:string[]; statusOptions?:{services:Service[];active:boolean}; products?:Product[]; productChoices?:{items:Product[];intent:ProductIntent;quantity?:number} }
type Service = { id:string; nombre:string; precio:number; duracion:number; activo?:boolean|string; imagen_url?:string|null; descripcion?:string|null }
type Client = { bookingId?:string; nuevo?:boolean; nombre:string; apellido?:string; telefono?:string; email?:string }
type Slot = {hora:string;equipo_id:string|null;disponibles:number;capacidad:number;ocupados:number;demanda_historica:number|null}
type ExistingBooking = {id:string;nombre:string;apellido?:string;fecha:string;hora:string;servicio_id:string;servicio_nombre:string;equipo_id?:string|null;equipo_nombre?:string|null}
type MoveDraft = {active?:boolean; offset?:number; preference?:ReturnType<typeof moveTimePreference>; name?:string; bookings?:ExistingBooking[]; selected?:ExistingBooking; date?:string; time?:string; token?:string; summary?:string}
type Draft = { payment?:OtturnPayment; showOptions?:boolean; preferLatest?:boolean; active?:boolean; awaitingClient?:boolean; candidates?:Client[]; services?:Service[]; serviceChoices?:Service[]; client?:Client; service?:Service; date?:string; time?:string; requestedTime?:string; earliestTime?:string; options?:Slot[]; followup?:string; followupClient?:string; followupTime?:string }

type HintIconName = "calendar"|"service"|"phone"|"mail"|"money"|"person"|"spark"|"arrow"
function HintIcon({name}:{name:HintIconName}) {
 const paths:Record<HintIconName,React.ReactNode>={
  calendar:<><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h3"/></>,
  service:<><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/></>,
  phone:<path d="M7 3 4 5c-1 5 7 14 13 16l3-3-4-4-3 2c-3-2-5-4-6-7l2-2z"/>,
  mail:<><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></>,
  money:<><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3"/></>,
  person:<><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
  spark:<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>,
  arrow:<path d="M4 12h15m-6-6 6 6-6 6"/>
 }
 return <svg className="otturn-hint-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
function hintIcon(label:string):HintIconName {
 const q=normalize(label)
 if(/turno|agenda|fecha|horario|reprogram/.test(q))return "calendar"
 if(/servicio|corte|catalogo/.test(q))return "service"
 if(/pago|sena|cobro|gasto|finanza|balance|precio/.test(q))return "money"
 if(/cliente/.test(q))return "person"
 return "spark"
}
function serviceImage(service:Service):string|undefined {
 return service.imagen_url || service.descripcion?.match(/^\[img:(.*?)\]/s)?.[1]
}
function OptionVisual({image,icon}:{image?:string;icon:HintIconName}) {
 const [failed,setFailed]=useState(false)
 return image&&!failed
  ? <img className="otturn-option-image" src={image} alt="" loading="lazy" onError={()=>setFailed(true)}/>
  : <span className="otturn-option-icon"><HintIcon name={icon}/></span>
}

function FinanceChart({visual}:{visual:FinanceVisual}) {
 const {zero,bars}=barGeometry(visual.items.map(item=>item.value))
 const format=(value:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2}).format(value)
 return <section className="otturn-finance-chart" aria-label={visual.title+" · "+visual.period}>
  <header><span className="otturn-option-icon"><HintIcon name="money"/></span><div><small>Finanzas · {visual.period}</small><strong>{visual.title}</strong></div></header>
  <div className="otturn-chart-rows">{visual.items.map((item,index)=><div className={"otturn-chart-row "+item.tone} key={item.label}>
   <div><span>{item.label}</span><b>{format(item.value)}</b></div>
   {visual.items.length>1&&<svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
    <rect x="0" y="0" width="100" height="8" rx="3" className="otturn-chart-track"/>
    <rect x={bars[index].x} y="0" width={bars[index].width} height="8" rx="2" className="otturn-chart-bar"/>
    {zero>0&&<line x1={zero} x2={zero} y1="0" y2="8" className="otturn-chart-zero"/>}
   </svg>}
  </div>)}</div>
  {visual.items.length>1&&<small>Escala relativa a los importes del período.</small>}
  {visual.activity&&<DailyFinanceChart activity={visual.activity}/>}
 </section>
}

function DailyFinanceChart({activity}:{activity:NonNullable<FinanceVisual["activity"]>}) {
 const rows=activity.filter(row=>Number.isFinite(row.facturado)&&Number.isFinite(row.minutosReservados))
 if(!rows.length)return <p className="otturn-chart-note">Sin turnos atendidos para graficar.</p>
 const width=Math.max(360,rows.length*24), step=width/rows.length
 const money=(v:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2}).format(v)
 const panels=[
  {label:"Facturado por día",values:rows.map(r=>Math.max(0,r.facturado)),format:money,tone:"billed"},
  {label:"Horas reservadas de turnos atendidos",values:rows.map(r=>r.minutosReservados/60),format:(v:number)=>v.toLocaleString("es-AR",{maximumFractionDigits:2})+" h",tone:"hours"}
 ]
 return <div className="otturn-daily-charts">{panels.map(panel=>{
  const max=Math.max(0,...panel.values)
  return <section key={panel.tone} className={"otturn-daily-panel "+panel.tone}>
   <strong>{panel.label}</strong><small>Máximo diario · {panel.format(max)}</small>
   <div className="otturn-daily-scroll"><svg viewBox={`0 0 ${width} 110`} role="img" aria-label={panel.label}>
    {rows.map((row,index)=>{
     const value=panel.values[index], height=max?value/max*78:0
     return <g key={row.fecha}><rect x={index*step+3} y={84-height} width={step-6} height={height} rx="2" className="otturn-daily-bar"><title>{row.fecha+" · "+panel.format(value)}</title></rect>
      {(rows.length<=10||index%5===0||index===rows.length-1)&&<text x={index*step+step/2} y="101" textAnchor="middle">{row.fecha.slice(8)}</text>}</g>
    })}
   </svg></div>
  </section>
 })}{rows.some(r=>r.sinDuracion>0)&&<small>Algunos turnos no tienen duración registrada y no suman horas.</small>}</div>
}

function CardIcon({kind}:{kind:"review"|"navigate"}) {
 return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {kind==="navigate"?<><path d="M5 12h14M13 6l6 6-6 6"/></>:<><rect x="5" y="4" width="14" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/></>}
 </svg>
}

function ReviewCard({title,children,button,onConfirm,onCancel,busy}:{title:string;children?:React.ReactNode;button:string;onConfirm:()=>void;onCancel?:()=>void;busy:boolean}) {
 return <section className="panel-assistant-confirm otturn-review-card" aria-label={title}>
  <div className="otturn-card-heading"><span className="otturn-card-icon"><CardIcon kind="review"/></span><div><small>Revisá antes de continuar</small><strong>{title}</strong></div></div>
  {children&&<div className="otturn-card-details">{children}</div>}
  <div className="otturn-card-buttons"><button type="button" disabled={busy} onClick={onConfirm}>{busy?"Procesando…":button}</button>
   {onCancel&&<button type="button" className="otturn-secondary" disabled={busy} onClick={onCancel}>Descartar</button>}</div>
 </section>
}

function OtturnInteractive({item, onMessage, onPrepare, busy}: {
 item:Interactive; onMessage:(message:string)=>void;
 onPrepare:(field:"precio"|"duracion", id:string, value:number)=>Promise<void>; busy:boolean
}) {
 const [id,setId]=useState(item.selected||"")
 const [value,setValue]=useState("")
 if(item.type==="service_edit"){
  const field=item.field==="duracion"?"duracion":"precio"
  return <form className="otturn-inline-editor" onSubmit={event=>{event.preventDefault();void onPrepare(field,id,Number(value))}}>
   <label>Servicio<select required value={id} onChange={event=>setId(event.target.value)}>
    <option value="">Elegí un servicio</option>
    {item.options?.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
   </select></label>
   <label>{item.label}<input required type="number" step="1" min={field==="precio"?2500:1}
    max={field==="precio"?1000000000:1440} value={value} onChange={event=>setValue(event.target.value)}/></label>
   <button disabled={busy||!id||!value} type="submit">Revisar propuesta</button>
  </form>
 }
 return <div className="panel-assistant-options otturn-interactive" role="group" aria-label={item.label||"Sugerencias"}>
  {item.label&&<span>{item.label}</span>}
  {(item.type==="suggestions"?item.options?.slice(0,3):item.options)?.map((option,index)=><button type="button" key={option.value||option.message||index} disabled={busy}
   onClick={()=>onMessage(option.message||(item.purpose==="deposit"?"¿Cuánto es la seña de "+option.value+"?":option.value||option.label))}>
    <OptionVisual key={option.image||option.label} image={option.image} icon={option.icon||hintIcon(option.label)}/><span>{option.label}</span></button>)}
 </div>
}

function OtturnDateChoice({onMessage}: {onMessage:(message:string)=>void}) {
 const [date,setDate]=useState("")
 return <form className="otturn-inline-editor" onSubmit={event=>{event.preventDefault();if(date)onMessage(date)}}>
  <label>Fecha del turno<input type="date" required value={date} onChange={event=>setDate(event.target.value)}/></label>
  <button type="submit" disabled={!date}>Elegir fecha</button>
 </form>
}

function OtturnMark({thinking=false}:{thinking?:boolean}) {
 return <svg className={"otturn-mark"+(thinking?" is-thinking":"")} viewBox="0 0 48 48" aria-hidden="true">
    <g className="otturn-head">
      <path d="M30.76 13.5C34.061 15.039 36.738 17.658 38.349 20.924c1.611 3.266 2.06 6.984 1.272 10.54-.788 3.555-2.766 6.736-5.606 9.016C31.175 42.759 27.642 44.002 24 44.002c-3.642 0-7.175-1.243-10.015-3.522-2.84-2.28-4.818-5.46-5.606-9.016-.788-3.556-.34-7.274 1.272-10.54C11.262 17.658 13.939 15.039 17.24 13.5M24 6v6M18 6h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M16 20.336l-2 .795-2 .794c.941-.817 2.436-1.308 4-1.589ZM20 20c3.314 0 3 .685 3 3.999S20.314 30 17 30s-6-2.687-6-6c0-.857.38-1.538 1-2.077l4-1.59C17.394 20.084 18.842 20 20 20ZM37 23.997c0 3.314-2.686 6-6 6s-6-2.686-6-6 0-1.504 4-1.504 8-1.81 8 1.504Z" fill="currentColor"/>
      <circle className="otturn-pupil otturn-pupil-left" cx="18" cy="24" r="1.15" fill="#176b25"/>
      <circle className="otturn-pupil otturn-pupil-right" cx="31" cy="24" r="1.15" fill="#176b25"/>
      <path d="M22 33c1.748.431 2.13.864 4 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
    </g></svg>
}

async function getJson(url:string,token:string) {
  const response=await fetch(url,{cache:"no-store",headers:{Authorization:"Bearer "+token}})
  const data=await response.json()
  if(!response.ok||data.success===false)throw Error(data.error||"No pude consultar los datos del negocio.")
  return data
}
export function PanelAssistant(props: {baseUrl:string;onNavigate?:(section:SeccionId,view?:string,create?:boolean)=>void}) {
  return <OtturnChat {...props} />
}

function OtturnChat({baseUrl,onNavigate}:{baseUrl:string;onNavigate?:(section:SeccionId,view?:string,create?:boolean)=>void}) {
 const [open,setOpen]=useState(false),[mounted,setMounted]=useState(false),[closing,setClosing]=useState(false),[position,setPosition]=useState<{left:number;top:number}|null>(null),[text,setText]=useState(""),[busy,setBusy]=useState(false),[draft,setDraft]=useState<Draft>({}),[queuedPrompt,setQueuedPrompt]=useState<string>()
 const [messages,setMessages]=useState<Message[]>([])
 const lastFinanceQuery=useRef<string|undefined>(undefined)
 const [productFlow,setProductFlow]=useState<{product:Product;intent:ProductIntent;quantity?:number;slug:string;review:boolean}|null>(null)
 const prepareProduct=(product:Product,intent:ProductIntent,quantity?:number)=>{
  if(intent==="sell"&&!quantity){
   setProductFlow({product,intent,slug,review:false})
   say("¿Cuántas unidades de "+product.nombre+" se vendieron?");return
  }
  if(intent==="sell"&&stockAfterSale(product.stock,quantity!)===undefined){
   setProductFlow(null);say(product.stock===null?"Este producto no tiene stock controlado. Configurá su stock para descontar unidades.":"No hay suficientes unidades en stock.");return
  }
  if((intent==="pause"||intent==="activate")&&
    (product.activo===true||product.activo==="true")===(intent==="activate")){
   setProductFlow(null);say(product.nombre+" ya tiene ese estado.");return
  }
  setProductFlow({product,intent,quantity,slug,review:true})
  say("Revisá el cambio de "+product.nombre+".")
 }
 const confirmProduct=async()=>{
  if(!productFlow?.review||busy||applying.current)return
  applying.current=true
  const {product,intent,quantity,slug:target}=productFlow
  setProductFlow(null);setBusy(true)
  try{
   if(target!==MenuFooter_getSlug())throw Error("Cambió el negocio. Volvé a preparar el cambio.")
   const stock=intent==="sell"?stockAfterSale(product.stock,quantity!):undefined
   if(intent==="sell"&&stock===undefined)throw Error("Revisá las unidades disponibles.")
   const body=intent==="sell"?{slug:target,stock,stock_anterior:product.stock}:{slug:target,activo:intent==="activate"}
   await requestAction("/admin/extras/"+encodeURIComponent(product.id),body,"PUT")
   say(intent==="sell"?"Desconté "+quantity+" unidad(es) de "+product.nombre+" del stock. Esta acción no registra un cobro en Finanzas."
    :product.nombre+" quedó "+(intent==="activate"?"activo":"pausado")+".")
  }catch(error){say(error instanceof Error?error.message:"No pude actualizar el producto.")}
  finally{applying.current=false;setBusy(false)}
 }
 const [serviceStatus,setServiceStatus]=useState<{service:Service;active:boolean;slug:string}|null>(null)
 const proposeServiceStatus=(service:Service,active:boolean)=>{
  const current=service.activo===true||service.activo==="true"
  if(current===active){setServiceStatus(null);say(service.nombre+" ya está "+(active?"activo":"pausado")+".");return}
  setServiceStatus({service,active,slug})
  say("Revisá el cambio para "+service.nombre+".")
 }
 const confirmServiceStatus=async()=>{
  if(!serviceStatus||busy)return
  const {service,active,slug:target}=serviceStatus
  setServiceStatus(null);setBusy(true)
  try{
   if(target!==MenuFooter_getSlug())throw Error("Cambió el negocio. Volvé a preparar el cambio.")
   await requestAction("/admin/servicios/"+encodeURIComponent(service.id),{slug:target,activo:active},"PUT")
   say(service.nombre+" quedó "+(active?"activo":"pausado")+".")
   window.dispatchEvent(new Event("otturn_servicios_actualizados"))
  }catch(error){say(error instanceof Error?error.message:"No pude guardar el servicio.")}
  finally{setBusy(false)}
 }
 const [availability,setAvailability]=useState<{service?:string;date?:string}|null>(null)
 const [showAll,setShowAll]=useState(false)
 const [move,setMove]=useState<MoveDraft>({})
 const list=useRef<HTMLElement>(null)
 const nearBottom=useRef(true)
 const launcher=useRef<HTMLButtonElement>(null)
 const dragStart=useRef<{x:number;y:number;left:number;top:number;moved:boolean}|null>(null)
  const dragFrame=useRef<number|null>(null)
  const pendingPosition=useRef<{left:number;top:number}|null>(null)
 const wasDragged=useRef(false)
 useEffect(()=>{
  const preventPageScroll=(event:TouchEvent)=>{if(dragStart.current)event.preventDefault()}
  document.addEventListener("touchmove",preventPageScroll,{passive:false})
  return()=>{document.removeEventListener("touchmove",preventPageScroll);document.body.classList.remove("otturn-launcher-dragging")}
 },[])
 useEffect(()=>{try{const raw=localStorage.getItem("turnits.otturn.launcher.position");if(raw){const saved=JSON.parse(raw);if(Number.isFinite(saved.left)&&Number.isFinite(saved.top))setPosition({left:Math.max(8,Math.min(innerWidth-74,saved.left)),top:Math.max(8,Math.min(innerHeight-74,saved.top))})}}catch{}},[])
 useEffect(()=>{const clamp=()=>setPosition(current=>current?{left:Math.max(8,Math.min(window.innerWidth-74,current.left)),top:Math.max(8,Math.min(window.innerHeight-74,current.top))}:current);window.addEventListener("resize",clamp);return()=>window.removeEventListener("resize",clamp)},[])
 const openChat=()=>{setClosing(false);setMounted(true);setOpen(true)}
 const closeChat=()=>{if(!open||closing)return;setClosing(true);window.setTimeout(()=>{setOpen(false);setMounted(false);setClosing(false)},460)}
 const pointerDown=(event:React.PointerEvent<HTMLButtonElement>)=>{
  if(open)return
  const rect=event.currentTarget.getBoundingClientRect()
  dragStart.current={x:event.clientX,y:event.clientY,left:rect.left,top:rect.top,moved:false}
  document.body.classList.add("otturn-launcher-dragging")
  event.currentTarget.setPointerCapture(event.pointerId)
 }
 const pointerMove=(event:React.PointerEvent<HTMLButtonElement>)=>{
  const start=dragStart.current;if(!start)return
  const dx=event.clientX-start.x,dy=event.clientY-start.y
  if(!start.moved&&Math.hypot(dx,dy)<5)return
  start.moved=true
  const next={left:Math.max(8,Math.min(window.innerWidth-74,start.left+dx)),top:Math.max(8,Math.min(window.innerHeight-74,start.top+dy))}
    pendingPosition.current=next
    if(dragFrame.current===null)dragFrame.current=requestAnimationFrame(()=>{
     const position=pendingPosition.current,button=launcher.current
     if(position&&button){button.style.left=`${position.left}px`;button.style.top=`${position.top}px`;button.style.right="auto";button.style.bottom="auto"}
     dragFrame.current=null
    })
 }
 const pointerUp=()=>{
  const start=dragStart.current;if(!start)return
    if(dragFrame.current!==null){cancelAnimationFrame(dragFrame.current);dragFrame.current=null}
    if(start.moved){wasDragged.current=true;const rect=launcher.current?.getBoundingClientRect(),next=pendingPosition.current??(rect?{left:rect.left,top:rect.top}:null);if(next){setPosition(next);try{localStorage.setItem("turnits.otturn.launcher.position",JSON.stringify(next))}catch{}}}
    pendingPosition.current=null
  dragStart.current=null
  document.body.classList.remove("otturn-launcher-dragging")
 }
 useEffect(()=>{if(!open)return
  const previous=document.body.style.overflow
  document.body.style.overflow="hidden"
  const close=(event:KeyboardEvent)=>{if(event.key==="Escape")closeChat()}
  window.addEventListener("keydown",close)
  return()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",close)}
 },[open])
 const slug=MenuFooter_getSlug(),token=MenuFooter_getToken(),api=baseUrl.replace(/\/+$/,"")
 useEffect(()=>{
  if(!open)return
  nearBottom.current=true
  const viewport=list.current
  if(!viewport)return
  const content=viewport.querySelector(".panel-assistant-messages")
  const observer=new ResizeObserver(()=>{
   if(nearBottom.current)viewport.scrollTo({top:viewport.scrollHeight,behavior:"instant"})
  })
  if(content)observer.observe(content)
  observer.observe(viewport)
  return()=>observer.disconnect()
 },[open,mounted])
 useEffect(()=>{
  if(!open||!nearBottom.current)return
  const frame=requestAnimationFrame(()=>{
   const viewport=list.current
   if(viewport)viewport.scrollTo({top:viewport.scrollHeight,behavior:"instant"})
  })
  return()=>cancelAnimationFrame(frame)
 },[messages,open])
 const say=(value:string)=>setMessages(items=>[...items,{role:"assistant",text:value}])
 const askPaymentMethod=()=>setMessages(items=>[...items,{role:"assistant",text:"¿Cómo pagó el cliente?",
  interactive:{type:"suggestions",options:[{label:"Efectivo",message:"En efectivo"},{label:"Transferencia",message:"Por transferencia"}]}}])
 const resolveDeposit=async(payment:OtturnPayment,service:Service,team?:string|null):Promise<OtturnPayment>=>{
  if(payment.kind!=="sena" || (payment.cents && !payment.configured))return payment
  const params=new URLSearchParams({servicio_id:service.id})
  if(team)params.set("equipo_id",team)
  const data=await getJson(api+"/otturn/sena?"+params,token)
  return data.cents===data.totalCents?{...payment,kind:"total",cents:undefined,configured:true}:{...payment,cents:data.cents,configured:true}
 }
 const confirmMove=async()=>{
   if(!move.token||busy)return
   setBusy(true)
   try{
     const response=await fetch(api+"/otturn/reprogramar",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({confirmar:true,token:move.token})})
     const data=await response.json();if(!response.ok||!data.success)throw Error(data.error||"No pude reprogramar.")
     setMove({});say("Turno reprogramado · "+move.summary);window.dispatchEvent(new CustomEvent("turno_actualizado",{detail:{id:data.turno.id}}))
   }catch(error){setMove(m=>({...m,token:undefined}));say(error instanceof Error?error.message:"No pude reprogramar.")}
   finally{setBusy(false)}
 }
 const [action,setAction] = useState<Action | FinanceAction>()
 const applying = useRef(false)
 const requestAction = async (path:string, body?:object, method="POST") => {
  if (!token || !slug) throw Error("Volvé a iniciar sesión en el panel.")
  if (!body) return getJson(api+path,token)
  const response = await fetch(api+path,{
   method, headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
   body:JSON.stringify(body)
  })
  const data = await response.json()
  if (!response.ok || !data.success) throw Error(data.error || "No pude completar el cambio. Revisá el panel.")
  return data
 }
 const applyAction = async () => {
  if (!action?.review || busy || applying.current) return
  const {path,body,done} = action.review
  applying.current = true
  setBusy(true)
  setAction(undefined)
  try {
   if (action.kind === "hours" && TurnitsGlobalSaveManager_get()?.getPending("excepciones"))
    throw Error("Tenés horarios especiales sin guardar. Guardalos o descartalos antes de volver a pedir el cambio.")
   if ("slug" in action && action.slug !== MenuFooter_getSlug()) throw Error("Cambió el negocio. Volvé a preparar la operación.")
   if (action.kind==="payment" && TurnitsGlobalSaveManager_get()?.getPending("pagos"))
    throw Error("Tenés cambios sin guardar en Cobros. Revisalos antes de continuar.")
   const post = action.kind==="price" || action.kind==="expense"
   await requestAction(path,body,post?"POST":"PUT")
   if (action.kind==="expense" || action.kind==="absence" || action.kind==="cancel")
    window.dispatchEvent(new Event("turno_actualizado"))
   if (action.kind==="payment") window.dispatchEvent(new Event("otturn_cobros_guardados"))
   say(done)
  } catch (error) {
   say(error instanceof Error ? error.message : "Revisá el panel para verificar si se guardó el cambio.")
  } finally {
   applying.current = false
   setBusy(false)
  }
 }
 const prepareInteractive=async(field:"precio"|"duracion",id:string,value:number)=>{
  if(busy||!id||!Number.isSafeInteger(value)||value<(field==="precio"?2500:1)||value>(field==="precio"?1000000000:1440))return
  setBusy(true)
  try{
   const data=await requestAction("/otturn/mensaje",{mensaje:"Preparar cambio de servicio",
    [field==="precio"?"precioServicio":"duracionServicio"]:{id,value}})
   if(data.kind!=="proposal")throw Error("No pude preparar la propuesta.")
   setMessages(ms=>[...ms.map(m=>({...m,interactive:undefined,proposal:undefined})),{role:"assistant",text:"Revisá el cambio antes de confirmarlo.",proposal:data}])
  }catch(error){say(error instanceof Error?error.message:"No pude preparar el cambio.")}
  finally{setBusy(false)}
 }
 const send=async(override?:string)=>{
  const prompt=(override??text).trim()
  if(!prompt||busy)return
  nearBottom.current=true
  setText("");setMessages(items=>[...items,{role:"user",text:prompt}])
  const q=everydayOtturn(prompt)
  const contextualFinance=financeFollowup(prompt,lastFinanceQuery.current)
  lastFinanceQuery.current=undefined
  if(productFlow?.review&&/^(?:confirmar|confirmo|si|dale)[.!]*$/.test(q)){await confirmProduct();return}
  if(productFlow&&/^(?:descartar|cancelar|no|dejalo)[.!]*$/.test(q)){setProductFlow(null);say("Descarté el cambio.");return}
  if(productFlow&&!productFlow.review){
   const quantity=soldQuantity(prompt)
   if(quantity){prepareProduct(productFlow.product,productFlow.intent,quantity);return}
  }
  if(productSalesQuery(prompt)&&!draft.active&&!move.active){
   say("Hoy puedo consultar el stock actual. Todavía no hay un historial independiente de ventas de productos para calcular ese total.");return
  }
  const productRequest=productIntent(prompt)
  if(productRequest&&!draft.active&&!move.active){
   setProductFlow(null);setBusy(true)
   try{
    const data=await getJson(api+"/admin/extras/"+encodeURIComponent(slug),token)
    const products:Product[]=data.extras||[]
    if(productRequest==="list"||productRequest==="stock"){
     const matches=productRequest==="stock"?matchOtturnServices(prompt,products):[]
     const shown=matches.length?matches:products
     setMessages(items=>[...items,{role:"assistant",text:shown.length?(productRequest==="stock"?"Este es el stock registrado.":"Estos son tus productos."):"No hay productos cargados.",products:shown}]);return
    }
    const matches=matchOtturnServices(prompt,products)
    const quantity=productRequest==="sell"?soldQuantity(prompt):undefined
    if(matches.length===1){prepareProduct(matches[0],productRequest,quantity);return}
    setMessages(items=>[...items,{role:"assistant",text:"Elegí el producto.",productChoices:{items:matches.length?matches:products,intent:productRequest,quantity}}]);return
   }catch(error){say(error instanceof Error?error.message:"No pude consultar los productos.")}
   finally{setBusy(false)}
   return
  }
  if(productFlow?.review)setProductFlow(null)
  if(serviceStatus&&/^(?:confirmar|confirmo|si|dale)[.!]*$/.test(q)){await confirmServiceStatus();return}
  if(serviceStatus&&/^(?:descartar|cancelar|no|dejalo)[.!]*$/.test(q)){setServiceStatus(null);say("Descarté el cambio.");return}
  const active=serviceStatusIntent(prompt)
  if(active!==undefined&&!draft.active&&!move.active){
   setServiceStatus(null);setBusy(true)
   try{
    const data=await getJson(api+"/admin/servicios/"+encodeURIComponent(slug),token)
    const services:Service[]=data.servicios||[]
    const matches=matchOtturnServices(prompt,services)
    if(matches.length===1){proposeServiceStatus(matches[0],active);return}
    else if(matches.length>1||/\bservicios?\b/.test(q)){
     const choices=matches.length?matches:services
     setMessages(items=>[...items,{role:"assistant",text:choices.length?"¿Qué servicio querés "+(active?"activar":"pausar")+"?":"No encontré servicios.",
      statusOptions:{services:choices,active}}])
     return
    }
    const productData=await getJson(api+"/admin/extras/"+encodeURIComponent(slug),token)
    const products:Product[]=productData.extras||[]
    const productMatches=matchOtturnServices(prompt,products)
    if(productMatches.length===1){prepareProduct(productMatches[0],active?"activate":"pause");return}
    if(productMatches.length>1){
     setMessages(items=>[...items,{role:"assistant",text:"Elegí el producto.",productChoices:{items:productMatches,intent:active?"activate":"pause"}}]);return
    }
   }catch(error){say(error instanceof Error?error.message:"No pude consultar los servicios.");return}
   finally{setBusy(false)}
  }
  if(serviceStatus)setServiceStatus(null)
  const serviceIntent=serviceQueryIntent(prompt)
  if(serviceIntent&&!draft.active&&!move.active){
   setBusy(true)
   try{
    const statusFilter=serviceIntent==="catalog"&&/\b(?:pausados|inactivos|desactivados)\b/.test(q)
    const catalog=await getJson(api+(statusFilter?"/admin/servicios/":"/servicios/")+encodeURIComponent(slug),token)
    const services:Service[]=(catalog.servicios||[]).filter((s:Service)=>statusFilter
     ? s.activo===false||s.activo==="false" : s.activo!==false&&s.activo!=="false")
    if(serviceIntent==="catalog"){
     setMessages(items=>[...items,{role:"assistant",text:services.length?"Estos son tus servicios.":"No hay servicios activos.",serviceList:services}]);return
    }
    const matches=matchOtturnServices(prompt,services)
    if(matches.length!==1){
     const choices=matches.length?matches:services
     setMessages(items=>[...items,{role:"assistant",text:choices.length?"Elegí un servicio para consultar su seña.":"No hay servicios activos.",
      interactive:choices.length?{type:"select",purpose:"deposit",options:choices.map(service=>({
       label:service.nombre,image:serviceImage(service),icon:"service",message:"¿Cuánto es la seña de "+service.nombre+"?"
      }))}:undefined}]);return
    }
    const service=matches[0]
    const deposit=await getJson(api+"/otturn/sena?"+new URLSearchParams({servicio_id:service.id}),token)
    const amount=new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(deposit.cents/100)
    setMessages(items=>[...items,{role:"assistant",text:"Seña de "+service.nombre+" · "+deposit.percent+"% · "+amount,
     serviceList:[service]}]);return
   }catch(error){say(error instanceof Error?error.message:"No pude consultar los servicios.")}
   finally{setBusy(false)}
   return
  }
  const availabilityRequest=asksAvailability(prompt)
  const availabilityDay=dateFromText(prompt)
  if(availabilityRequest||(availability && !wantsNewBooking(prompt) && !wantsBookingMove(prompt) && (availabilityDay||availability.service===prompt))) {
   setBusy(true)
   try {
    const data=await getJson(api+"/servicios/"+encodeURIComponent(slug),token)
    const services:Service[]=(data.servicios||[]).filter((s:Service)=>s.activo!==false&&s.activo!=="false")
    const matches=matchOtturnServices(prompt,services)
    const service=matches.length===1?matches[0]:!matches.length?services.find(s=>s.id===availability?.service):undefined
    const date=availabilityDay||availability?.date
    if(!service){
     setAvailability({date})
     const choices=matches.length?matches:services
     setMessages(items=>[...items,{role:"assistant",text:choices.length?"¿Para qué servicio consultamos los horarios?":"No encontré servicios activos.",
      interactive:choices.length?{type:"select",options:choices.map(s=>({label:s.nombre,image:serviceImage(s),icon:"service",message:"Consultar disponibilidad de "+s.nombre+(date?" el "+date:"")}))}:undefined}]);return
    }
    if(!date){
     setAvailability({service:service.id})
     setMessages(items=>[...items,{role:"assistant",text:"¿Qué día querés consultar para "+service.nombre+"?",
      interactive:{type:"suggestions",options:["hoy","mañana"].map(day=>({label:day,message:"Consultar disponibilidad de "+service.nombre+" "+day}))}}]);return
    }
    const params=new URLSearchParams({fecha:date,servicio_id:service.id})
    const slots=await getJson(api+"/otturn/horarios/"+encodeURIComponent(slug)+"?"+params,token)
    const summary=availabilitySummary(slots.slots||[],date,service.nombre)
    setAvailability(null)
    setMessages(items=>[...items,{role:"assistant",text:summary.text,
     interactive:summary.times.length?{type:"suggestions",options:[{label:"Agendar turno",message:"Quiero agendar un turno de "+service.nombre+" el "+date}]}:undefined}])
   }catch(error){say(error instanceof Error?error.message:"No pude consultar la disponibilidad.")}
   finally{setBusy(false)}
   return
  }
  if(availability)setAvailability(null)
  const help=dialogueHelp(prompt,{booking:draft.active,client:!!draft.client,service:!!draft.service,date:!!draft.date,time:!!draft.time,
   moving:!!move.active,reviewing:!!(action?.review||move.token||(draft.client&&draft.service&&draft.date&&draft.time)),pending:!!action})
  if(help){
   const services=draft.serviceChoices||draft.services
   const options=help.options || (draft.active&&draft.client&&!draft.service&&services?.length
    ? services.map((service,index)=>({label:service.nombre,image:serviceImage(service),icon:"service" as const,message:draft.serviceChoices?String(index+1):service.nombre})) : undefined)
   setMessages(items=>[...items,{role:"assistant",text:help.text,
    clientOptions:draft.active&&!draft.client?draft.candidates:undefined,
    interactive:options?{type:"suggestions",options}:undefined}])
   return
  }
  const reply = quickReply(q)
  if (reply) {
   setMessages(items=>[...items,{role:"assistant",text:reply,interactive:{type:"suggestions",options:[
    {label:"Ver servicios",message:"Mostrame los servicios"},
    {label:"Consultar una seña",message:"¿Cuánto es la seña de un servicio?"},
    {label:"Ayuda con turnos",message:"¿Cómo busco los turnos de un cliente?"}
   ]}}]);return
  }
  if(draft.awaitingClient&&draft.candidates?.length&&/\b(?:lista|sugerencias?|opciones?|seleccionar|seleccion|mostra|verlos|verlas)\b/.test(q)){
    setMessages(items=>[...items,{role:"assistant",text:"Elegí el cliente correcto para continuar con el turno:",clientOptions:draft.candidates}])
    return
  }
  if(draft.awaitingClient&&draft.candidates?.length){
    const number=q.match(/^(?:(?:el|la|opcion|numero)\s+)?(\d{1,2})$/)
    const selected=number?draft.candidates[Number(number[1])-1]:draft.candidates.find(client=>containsName(prompt,[client.nombre,client.apellido].filter(Boolean).join(" ")))
    if(selected){
      const fullName=[selected.nombre,selected.apellido].filter(Boolean).join(" ")
      setDraft(current=>({...current,client:selected,candidates:undefined,awaitingClient:false}))
      setMessages(items=>[...items,{role:"user",text:fullName},{role:"assistant",text:`Perfecto, seleccioné a ${fullName}. ¿Qué servicio necesita?`}])
      return
    }
  }
  if (cannotExecuteFromChat(prompt)) { say(unclearRequestReply("unsupported")); return }
  if (asksForExplanation(prompt) && /\b(?:turnos?|agendar|agendo|reservar|reservo|agenda)\b/.test(q) && !draft.active && !move.active && !action) {
    setMessages(items=>[...items,{role:"assistant",text:"Podés agendar manualmente cuando alguien te llama, escribe o llega al local. Elegís cliente, servicio, fecha y horario, y confirmás. Para reservas online, tus clientes eligen un horario disponible desde la página pública del negocio. ¿Cómo querés seguir?",
     interactive:{type:"suggestions",options:[
      {label:"Agendar manualmente",message:"Quiero agendar un turno manual"},
      {label:"Abrir agenda",message:"Abrir agenda"}
     ]}}])
    return
  }
  const navigation = navigationRequest(prompt)
  const destination = navigation && !draft.active && !move.active && !action ? panelDestination(prompt) : undefined
  if (destination) {
    setMessages(items=>[...items,{role:"assistant",
      text:navigation==="open" ? "Podés abrir esta sección desde acá." : explainDestination(destination,prompt),
      destination:{...destination,create:false}
    }])
    return
  }
  if (needsMessageRepeated(prompt)) {
    const last = [...messages].reverse().find(message => message.role === "assistant")
    say(last?.text || unclearRequestReply())
    return
  }
  setMessages(items=>items.map(message=>message.proposal?{...message,proposal:undefined}:message))
  setDraft(current=>({...current,showOptions:false}))
  setShowAll(false)
  if (asksForExplanation(prompt) && /\b(?:turno|turnos|agendar|agendo|reservar|reservo)\b/.test(q) && !draft.active && !move.active && !action) {
    setMessages(items=>[...items,{role:"assistant",text:"Podés crear un turno, reprogramar uno existente o consultar la agenda.",
     interactive:{type:"suggestions",options:[
      {label:"Crear turno",message:"Quiero agendar un turno"},
      {label:"Reprogramar",message:"Quiero reprogramar un turno"},
      {label:"Ver agenda",message:"Abrir agenda"}
     ]}}])
    return
  }
  if (action && /^(no|cancelar|dejalo|descartar|descarta|olvidalo|mejor no|salir)[.!]*$/.test(q)) {
   setAction(undefined)
   say("Listo, descarté el cambio.")
   return
  }
  if (action?.review && /^(si|confirmo|confirmar|dale)[.!]*$/.test(q)) {
   await applyAction()
   return
  }
  if (!draft.active && !move.active && !move.name && !move.selected) {
   setBusy(true)
   try {
    if(insightIntent(prompt)){
     const insight=await insightReply(prompt,slug,path=>getJson(api+path,token))
     if(insight){say(insight.reply);return}
    }
    const pending = action && "slug" in action && action.slug===slug ? action : undefined
    const financePrompt=contextualFinance||prompt
    const result = await financeReply(financePrompt,slug,path=>getJson(api+path,token),pending)
    if (result) {
     if(!result.next&&!pending&&/\b(?:finanzas|balance|gastos?|gaste|gano|gane|facturacion|facture|ingresos|cobre|cobrado|cobros|rentabilidad|ganancias?|ticket|margen|pendiente|negocio|mejor dia|peor dia)\b/.test(everydayOtturn(financePrompt)))
      lastFinanceQuery.current=financePrompt
     setAction(result.next)
     if(result.visual) setMessages(items=>[...items,{role:"assistant",text:result.reply,visual:result.visual,advice:result.advice}])
     else say(result.reply)
     return
    }
   } catch(error) {
    setAction(undefined)
    say(error instanceof Error ? error.message : "No pude consultar los datos del negocio.")
    return
   } finally { setBusy(false) }
  }
  if (action && "slug" in action) {
   setAction(undefined)
   say("Descarté la propuesta. Decime qué querés hacer ahora.")
   return
  }
  const wantsMove=wantsBookingMove(prompt)
  const kind = actionKind(q)
  if (action || (kind && kind!=="price" && !wantsMove && !move.active && !move.selected && !move.name && (!draft.active || (kind === "cancel" && !isBookingDismissal(prompt))))) {
   setBusy(true)
   try {
    const current = action && !("slug" in action) && (!kind || kind === action.kind) ? action : {kind:kind!}
    const result = await prepareAction(current,prompt,slug,requestAction)
    if (kind === "cancel") setDraft({})
    setAction(result.next)
    const choices=result.next.visits?.length
     ? result.next.visits.map((visit,index)=>({label:[visit.nombre,visit.apellido,visit.fecha,visit.hora,visit.servicio,visit.equipo_nombre].filter(Boolean).join(" · "),message:String(index+1)}))
     : result.next.services?.length
      ? result.next.services.slice(0,8).map((service,index)=>({label:service.nombre+" · $"+Number(service.precio).toLocaleString("es-AR"),message:String(index+1)}))
      : undefined
    if(choices&&!result.next.review) {
     setMessages(items=>[...items,{role:"assistant",text:result.reply.split("\n")[0],interactive:{type:"select",label:"Elegí la opción correcta",options:choices}}])
    } else say(result.reply)
   } catch (error) {
    setAction(undefined)
    say(error instanceof Error ? error.message : "No pude consultar el panel.")
   } finally { setBusy(false) }
   return
  }
  if(draft.active && isBookingDismissal(prompt)){setDraft({});say("Listo, descarté la preparación. No agendé ningún turno nuevo.");return}
  let assistantOffline=false
  if (!draft.active && !move.active && !action && /^(?:confirmar|confirmo)[.!]*$/.test(q)) {
    say("No hay ningún cambio listo para confirmar. Decime qué querés hacer.")
    return
  }
  const phoneOnlyInput=/^[+\d\s().-]+$/.test(prompt)&&prompt.replace(/\D/g,"").length>=7
  let understanding: {intent:string;area?:string|null;action?:string|null;client?:string|null;service?:string|null;date?:string|null;time?:string|null;payment?:string|null;reply?:string|null}|null=null
  let interactive:Interactive|undefined
  const localMoveName=moveClientName(prompt)
  if(!phoneOnlyInput && !(move.name || (wantsMove && localMoveName))){
   setBusy(true)
   try {
    const response=await fetch(api+"/otturn/comprender",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      signal:AbortSignal.timeout(95000),body:JSON.stringify({mensaje:prompt,contexto:{active:!!draft.active,awaiting:draft.awaitingClient?"client":draft.active&&!draft.service?"service":null,
        client:draft.client?.nombre,service:draft.service?.nombre,date:draft.date,time:draft.time}})})
    if(!response.ok)throw Error("IA no disponible")
    const data=await response.json();understanding=data.understanding||null;interactive=data.presentation
   }catch{assistantOffline=true}
   finally{setBusy(false)}
  }
  if(interactive && !wantsNewBooking(prompt) && !draft.active && !move.active && !wantsMove &&
     (interactive.type==="service_edit" || interactive.type==="suggestions" ||
       (interactive.type==="select" && interactive.purpose==="deposit"))){
   setMessages(items=>[...items,{role:"assistant",text:understanding?.reply||"Elegí una opción para continuar.",interactive}])
   return
  }
  if(shouldAnswerDepositIntent(prompt,understanding?.intent,!!draft.active,!!move.active) && understanding?.reply){
   say(understanding.reply);return
  }
  if (understanding?.intent === "unsupported" && !wantsMove && !move.active) {
    const destination=panelDestination(prompt,understanding?.area,understanding?.action)
    if(destination) setMessages(items=>[...items,{role:"assistant",text:explainDestination(destination),destination}])
    else say(unclearRequestReply("unsupported"))
    return
  }
  const localDestination=panelDestination(prompt)
  if(localDestination?.create && !wantsMove && !move.active && !wantsNewBooking(prompt) && !/\b(?:turno|reserva|reservacion)\b/.test(q)){
    setMessages(items=>[...items,{role:"assistant",text:"Puedo llevarte directo a esa parte del panel.",destination:localDestination}])
    return
  }
  if(wantsMove||move.active||move.name||move.selected){
    if(/\b(no lo hagas|descarta\w*|cancelar cambio|dejalo asi|no lo reprogrames)\b/.test(q)){
      setMove({});say("Listo, descarté el cambio. El turno original sigue igual.");return
    }
    if(move.token && /^(confirmar|confirmo|si|dale)$/.test(q)){
      await confirmMove();return
    }
    const next:MoveDraft={...move,active:true,token:undefined,summary:undefined}
    const choice=move.bookings&&!move.selected?bookingChoice(prompt):undefined
    const sameDay=/\b(?:ese dia|mismo dia|misma fecha)\b/.test(q)
    const day=choice===undefined?moveDestinationDate(prompt):undefined
    if(sameDay)next.date=undefined
    else if(day)next.date=day
    const offset=relativeMinutes(prompt)
    const clock=timeFromText(prompt)
    const preference=moveTimePreference(prompt)
    if(offset!==undefined){
      next.offset=offset;next.time=undefined;next.preference=undefined;next.date=undefined
    } else if(clock){
      next.time=clock;next.offset=undefined;next.preference=undefined
    } else if(preference){
      next.preference=preference;next.time=undefined;next.offset=undefined
    }
    const leading=localMoveName
    const named=prompt.match(/\b(?:turno de|turno para|reprograma(?:lo)? a)\s+([\p{L}]+(?:\s+[\p{L}]+)?)(?=\s+(?:para|el|a las|me|por|del|tambien|también|una?|media|\d+|dos|tres)\b|$)/iu)?.[1]
    if(!next.name){
      const candidate=leading||named?.replace(/\s+(?:tambien|también)$/i,"")||understanding?.client
      if(candidate)next.name=candidate.trim()
    }
    if(!next.name){
      const candidate=nameFromReply(prompt)
      if(candidate&&!wantsMove)next.name=candidate
    }
    setDraft({})
    if(!next.name){setMove(next);say("¿De quién es el turno que querés reprogramar?");return}
    setBusy(true)
    try{
      if(!next.bookings){
        const data=await getJson(api+"/otturn/turnos?"+new URLSearchParams({nombre:next.name}),token)
        next.bookings=data.turnos||[]
        const past=data.turnoNoVigente
        if(!next.bookings?.length && past){
          setMove({})
          const date=past.fecha.split("-").reverse().join("/")
          const status=past.estado==="cancelado"?"figura cancelado":past.estado==="completado"?"figura completado":past.estado==="no_asistio"?"figura como ausencia":"ya pasó"
          say("Encontré el turno de "+next.name+" del "+date+" a las "+past.hora+", pero "+status+". No hay un turno vigente con ese nombre para mover.")
          return
        }
      }
      if(!next.bookings?.length){setMove({...next,name:undefined,bookings:undefined});say("No encontré turnos vigentes para "+next.name+". ¿Con qué nombre o apellido figura en la Agenda?");return}
      if(!next.selected){
        const index=next.bookings.length===1?0:choice
        if(index!==undefined&&Number.isInteger(index)&&index>=0&&index<next.bookings.length)next.selected=next.bookings[index]
        else{
          setMove(next);setMessages(items=>[...items,{role:"assistant",text:"Encontré varios turnos. Elegí el que querés reprogramar:",
           interactive:{type:"select",options:next.bookings!.map((t,i)=>({
            label:[t.servicio_nombre,t.fecha,t.hora.slice(0,5),t.equipo_nombre].filter(Boolean).join(" · "),message:String(i+1)
           }))}}]);return
        }
      }
      if(next.offset!==undefined&&!next.time){
        const shifted=shiftBookingTime(next.selected.fecha,next.selected.hora,next.offset)
        if(shifted){next.date=shifted.date;next.time=shifted.time}
      }
      if(!next.time&&!next.preference){setMove(next);say("Encontré el turno de "+next.selected.nombre+" para "+next.selected.fecha+" a las "+next.selected.hora.slice(0,5)+". ¿A qué hora lo paso?");return}
      const fecha=next.date||next.selected.fecha
      const response=await fetch(api+"/otturn/reprogramar",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({id:next.selected.id,fecha,hora:next.time,preferencia:next.preference})})
      const data=await response.json()
      if(!response.ok||!data.success){next.time=undefined;setMove(next);say(data.error||"Ese horario no está disponible. Indicame otro.");return}
      next.time=data.turno.hora
      next.token=data.token
      next.summary=next.selected.nombre+" · "+next.selected.servicio_nombre+" · "+data.turno.fecha+" "+data.turno.hora
      setMove(next)
      const proposedTime=next.preference==="primero"?"El horario disponible más temprano es a las "+next.time+". ":next.preference==="ultimo"?"El horario disponible más tarde es a las "+next.time+". ":""
      say(proposedTime+"Revisá el cambio y confirmalo para reprogramar.");return
    }catch(error){setMove(next);say(error instanceof Error?error.message:"No pude buscar el turno.");return}
    finally{setBusy(false)}
  }
  const greeting=q.replace(/[¡!¿?.,]/g," ").trim().replace(/\s+/g," ")
  const clearGreeting=/^(hola+|buenas|buen dia|hola+ otturn|hola+ otturn como andas|hola+ otturn como estas|hola+ como andas|hola+ como estas|como andas|como estas|gracias)$/.test(greeting)
  const explicitBooking=wantsNewBooking(q)
  if(clearGreeting || (understanding?.intent==="greeting"&&!explicitBooking)){
    say(greeting==="gracias"?"¡De nada!":"¡Hola! Todo bien 😊 ¿En qué te ayudo?");return
  }
  if(/\b(cancelar|cancela|cancelalo|cancelo|empezar de nuevo)\b/.test(q) || (understanding?.intent==="cancel" && /cancel|descart/.test(q))){
    if(!draft.active){say("¿Querés cancelar un turno ya agendado? Para evitar cancelar uno equivocado, revisalo en la Agenda.");return}
    setDraft({});say("Listo, descarté la preparación del turno.");return
  }
  const bookingIntent=explicitBooking||(!asksForExplanation(prompt) && !/^[¿¡]?(?:que|cuando|cual|cuantos?|quien|tengo|hay|mostrame|consulta)\b/.test(q) &&
    understanding?.intent==="booking" && !!understanding.client && !!understanding.service &&
    !!(understanding.date || understanding.time))
  if(!bookingIntent&&!draft.active&&!move.active&&/\b(?:cuanto (?:sale|vale|cobran?|est[aá])|que precio tiene)\b/.test(q)){
   setBusy(true)
   try{
    const data=await getJson(api+"/servicios/"+encodeURIComponent(slug),token)
    const services:Service[]=(data.servicios||[]).filter((s:Service)=>s.activo!==false&&s.activo!=="false")
    const matches=matchOtturnServices(prompt,services)
    if(matches.length){
     setMessages(items=>[...items,{role:"assistant",text:matches.length>1?"Encontré estos servicios parecidos.":"Este es el servicio encontrado.",serviceList:matches}]);return
    }
   }catch(error){say(error instanceof Error?error.message:"No pude consultar los servicios.");return}
   finally{setBusy(false)}
  }
  if(!bookingIntent && /\b(servicios|servicio|precio|precios|duracion|cuesta|catalogo)\b/.test(q) && (!draft.active || /\b(precio|precios|duracion|cuesta)\b/.test(q))){
   setBusy(true)
   try{
    const response=await fetch(api+"/otturn/mensaje",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({mensaje:prompt}),signal:AbortSignal.timeout(95000)})
    const data=await response.json()
    if(!response.ok||!data.success)throw Error(data.error||"No pude consultar los servicios.")
    if(data.kind==="proposal"){setMessages(ms=>[...ms,{role:"assistant",text:"Revisá el cambio antes de confirmarlo.",proposal:data}]);return}
    if(data.kind==="list"){
     const catalog=await getJson(api+"/servicios/"+encodeURIComponent(slug),token)
     const services:Service[]=catalog.servicios||data.services||[]
     setMessages(items=>[...items,{role:"assistant",text:services.length?"Estos son tus servicios.":"No hay servicios.",serviceList:services}]);return
    }
    if(data.kind==="read"){say(data.service.nombre+" · $"+Number(data.service.precio).toLocaleString("es-AR")+" · "+data.service.duracion+" min");return}
    say(data.answer||"Indicame el servicio y el precio o duración que querés revisar.");return
   }catch(error){say(error instanceof Error?error.message:"No pude consultar los servicios.");return}
   finally{setBusy(false)}
  }
  if(!draft.active&&!bookingIntent){
    say(understanding?.intent==="help" && understanding.reply ? understanding.reply : unclearRequestReply(understanding?.intent,assistantOffline))
    return
  }
  setBusy(true)
  try {
   const next:Draft={...draft,active:true,showOptions:false}
   next.followupClient=sequentialBookingClientFromText(prompt)||next.followupClient
   next.followupTime=secondBookingTimeFromText(prompt)||next.followupTime
   const payment=paymentFromText(prompt) || (understanding?.payment?paymentFromText(understanding.payment):undefined) || (next.payment && /^(?:\$\s*)?\d[\d.,]*(?:\s*pesos)?$/.test(q)?paymentFromText("otro importe "+prompt+" pesos"):undefined)
   if(payment){
     next.payment=payment.method==="none"?payment:{...next.payment,...payment}
     if(payment.method!=="none"&&next.payment.method==="none")delete next.payment.method
     if(payment.cents)next.payment.configured=false
     if(payment.kind==="total"){delete next.payment.cents;delete next.payment.configured}
   }
   if(/\b(ultimo|ultima|mas tarde|final del dia)\b/.test(q)&&/horario|hora|turno|disponible|tarde/.test(q))next.preferLatest=true
   const detail=correctedBookingDetail(prompt)
   const day=dateFromText(detail)|| (detail===prompt&&understanding?.date?dateFromText(understanding.date):undefined);if(day){if(next.date&&day!==next.date)next.time=undefined;next.date=day;next.options=undefined}
   const clock=timeFromText(detail)|| (detail===prompt&&understanding?.time?timeFromText(understanding.time):undefined)
   if(clock&&startsFromTime(prompt))next.earliestTime=clock
   const [serviceData,clientData]=await Promise.all([
    getJson(api+"/servicios/"+encodeURIComponent(slug),token),
    getJson(api+"/admin/clientes/"+encodeURIComponent(slug),token)
   ])
   const services:Service[]=(serviceData.servicios||[]).filter((s:Service)=>s.activo!==false&&s.activo!=="false")
   const clients:Client[]=clientData.clientes||[]
   next.services=services
   const pair=bookingClientsFromText(prompt,services)
   if(pair)next.followupClient=pair[1]
   const selectedService=next.serviceChoices?.[bookingChoice(prompt)??-1]
   let serviceMatches=selectedService?[selectedService]:matchOtturnServices(prompt,services)
   if(!serviceMatches.length&&understanding?.service)serviceMatches=matchOtturnServices(understanding.service,services)
   if(!serviceMatches.length&&!next.awaitingClient&&!bookingIntent&&q.split(/\s+/).length<=4)
     serviceMatches=matchOtturnServices(q,services)
   if(serviceMatches.length===1){if(next.service?.id!==serviceMatches[0].id)next.time=undefined;next.service=serviceMatches[0];next.options=undefined;next.serviceChoices=undefined}
   else if(serviceMatches.length>1){
    next.serviceChoices=serviceMatches;setDraft(next)
    setMessages(items=>[...items,{role:"assistant",text:"Encontré varios servicios. Elegí el correcto.",interactive:{type:"select",label:"Servicios encontrados",options:serviceMatches.map((service,index)=>({label:service.nombre+" · "+service.duracion+" min · $"+Number(service.precio).toLocaleString("es-AR"),image:serviceImage(service),icon:"service",message:String(index+1)}))}}]);return
   }
   const digits=prompt.replace(/\D/g,"")
   const phoneOnly=/^[+\d\s().-]+$/.test(prompt)&&digits.length>=7
   if(phoneOnly&&next.candidates?.length){
     const found=next.candidates.filter(c=>(c.telefono||"").replace(/\D/g,"")===digits)
     if(found.length===1){next.client=found[0];next.candidates=undefined;next.awaitingClient=false}
     else {setDraft(next);say("Ese teléfono no identifica a un cliente de la lista. Podés indicar su nombre completo.");return}
   } else if(!phoneOnly) {
     const replyName=pair?.[0]||bookingClientFromText(prompt,services)||(understanding?.client?nameFromReply(understanding.client):next.awaitingClient?nameFromReply(prompt):undefined)
     const matches=clients.filter(c=>{
       const full=[c.nombre,c.apellido].filter(Boolean).join(" ")
       return containsName(prompt,full) || (!!replyName && (normalize(full)===normalize(replyName) || normalize(c.nombre)===normalize(replyName)))
     })
     if(matches.length===1&&replyName&&requiresClientIdentityConfirmation(prompt,replyName,matches[0])){
       next.client=undefined;next.candidates=matches;next.awaitingClient=true;setDraft(next)
       const fullName=[matches[0].nombre,matches[0].apellido].filter(Boolean).join(" ")
       setMessages(items=>[...items,{role:"assistant",text:"Encontré a "+fullName+". ¿Es ese cliente?",clientOptions:matches}]);return
     }
     if(matches.length===1){next.client=matches[0];next.candidates=undefined;next.awaitingClient=false}
     else if(matches.length>1){next.client=undefined;next.candidates=matches;next.awaitingClient=true;setDraft(next);setMessages(items=>[...items,{role:"assistant",text:"Encontré más de un cliente con ese nombre. Elegí uno de la lista o indicá su teléfono:",clientOptions:matches}]);return}
     else if(replyName){
       next.client={nombre:replyName,nuevo:true};next.candidates=undefined;next.awaitingClient=false
     }
   }
   if(clock){next.time=clock;next.requestedTime=undefined;next.preferLatest=false}
   if(!next.client){
     next.awaitingClient=true;setDraft(next)
     setMessages(items=>[...items,{role:"assistant",text:"Paso 1 · Cliente. Elegí uno de la lista o escribí el nombre completo de un cliente nuevo.",clientOptions:clients.slice(0,5),newClientAllowed:true}]);return
   }
   if(!next.service){
    setDraft(next)
    setMessages(items=>[...items,{role:"assistant",text:"Paso 2 · ¿Qué servicio necesita "+next.client!.nombre+"?",
     interactive:{type:"select",options:services.map(s=>({label:s.nombre,image:serviceImage(s),icon:"service",message:s.nombre}))}}])
    return
   }
   if(!next.date){setDraft(next);say(draft.active && draft.service && !draft.date ? "No pude identificar el día. Probá con «mañana», un día de la semana o una fecha como «24/12»." : "Paso 3 · ¿Qué día le queda bien? Elegí una fecha o escribí mañana o un día de la semana.");return}
   const params=new URLSearchParams({fecha:next.date,servicio_id:next.service.id})
   const availability=await getJson(api+"/otturn/horarios/"+encodeURIComponent(slug)+"?"+params,token)
   next.options=(availability.slots||[]).filter((s:any)=>!s.lleno&&s.disponibles>0).map((s:any)=>({
     hora:s.hora.slice(0,5),equipo_id:s.equipo_id||null,disponibles:s.disponibles,capacidad:Number(s.capacidad)||1,ocupados:Number(s.ocupados)||0,demanda_historica:typeof s.demanda_historica==="number"?s.demanda_historica:null
   }))
   if(next.followupClient&&next.service&&next.date&&next.time)
    next.followup=sequentialBookingForClient(next.followupClient,next.service.nombre,next.date,next.time,Number(next.service.duracion||0),next.followupTime,next.payment?.method==="efectivo"||next.payment?.method==="transferencia"?next.payment.method:undefined,next.payment?.kind==="sena")
   const relativeDirection=relativeBookingDirection(prompt)
   const relativeTime=relativeBookingTime(prompt,next.options.map(slot=>slot.hora),next.requestedTime)
   if(relativeDirection&&next.requestedTime&&!relativeTime){setDraft(next);say("No encontré otro horario disponible "+(relativeDirection==="earlier"?"antes de ":"después de ")+next.requestedTime+". Elegí uno de los horarios sugeridos.");return}
   if(relativeTime){next.time=relativeTime;next.requestedTime=undefined}
   if(next.earliestTime){
    // En turnos manuales, “a partir de” fija el inicio que pidió el negocio.
    // La grilla de slots corresponde a reservas online y no debe moverlo.
    next.time=next.earliestTime
   }
   if(next.preferLatest&&next.options?.length){
     next.time=[...next.options].sort((a,b)=>b.hora.localeCompare(a.hora))[0].hora
     next.preferLatest=false
   }
   if(!next.time){
     next.showOptions=!!next.options?.length;setDraft(next)
     if(!next.options?.length){
      setMessages(items=>[...items,{role:"assistant",text:"No hay horarios libres para esa fecha. Puedo consultar otro día. Estas fechas todavía no tienen disponibilidad verificada.",interactive:{type:"select",label:"Consultar otra fecha",options:nextBookingDays(next.date!)}}]);return
     }
     say(next.options?.length?"Te sugiero estos horarios para "+next.service.nombre+" el "+next.date+(next.options.some(s=>s.demanda_historica!==null)?", según la demanda reciente.":", según la disponibilidad actual."):"No hay horarios libres para esa fecha. ¿Probamos otro día?");return
   }
   if(next.payment?.kind==="sena" && next.time){
     const team=next.options?.find(s=>s.hora===next.time)?.equipo_id
     next.payment=await resolveDeposit(next.payment,next.service,team)
   }
   if(next.payment&&next.service){
    const checked=bookingPaymentAmount(next.payment,Number(next.service.precio))
    next.payment=checked.payment
    if(checked.error){setDraft(next);say(checked.error);return}
   }
   if(next.payment && next.payment.method!=="none" && (!next.payment.method || !next.payment.kind || ((next.payment.kind==="sena"||next.payment.kind==="otro")&&!next.payment.cents))){
     setDraft(next)
     if(!next.payment.method)askPaymentMethod()
     else say(!next.payment.kind?"¿Pagó el total, una seña o un importe parcial?":"¿Qué importe pagó?")
     return
   }
   setDraft(next)
   say("Revisá la propuesta y confirmala cuando esté correcta.")
  }catch(error){say(error instanceof Error?error.message:"No pude preparar la acción.")}
  finally{setBusy(false)}
 }
 const confirmService=async(proposal:ServiceProposal)=>{
  if(busy)return
  setBusy(true);setMessages(ms=>ms.map(m=>({...m,proposal:undefined})))
  try{
   const response=await fetch(api+"/otturn/confirmar",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({token:proposal.token})})
   const data=await response.json();if(!response.ok||!data.success)throw Error(data.error||"No se pudo aplicar el cambio.")
   say("Actualicé "+proposal.name+".")
  }catch(error){say(error instanceof Error?error.message:"No se pudo confirmar el cambio.")}finally{setBusy(false)}
 }
 const hasHistory=!!draft.options?.some(s=>s.demanda_historica!==null)
 const selectableOptions=(draft.options||[]).filter(option=>isAtOrAfterTime(option.hora,draft.earliestTime))
 const recommended=[...selectableOptions].sort((a,b)=>(hasHistory?((a.demanda_historica??Infinity)-(b.demanda_historica??Infinity)):0)||(a.ocupados/a.capacidad)-(b.ocupados/b.capacidad)||a.hora.localeCompare(b.hora)).slice(0,3)
 const chooseTime=async(time:string)=>{
  const next={...draft,time,showOptions:false,preferLatest:false}
  if(!isAtOrAfterTime(time,next.earliestTime)){setDraft(current=>({...current,showOptions:true}));say("Ese horario es anterior a las "+next.earliestTime+". Elegí uno desde esa hora en adelante.");return}
  if(next.followupClient&&next.service&&next.date)
   next.followup=sequentialBookingForClient(next.followupClient,next.service.nombre,next.date,time,Number(next.service.duracion||0),next.followupTime,next.payment?.method==="efectivo"||next.payment?.method==="transferencia"?next.payment.method:undefined,next.payment?.kind==="sena")
  if(next.payment?.kind==="sena" && next.service){
   setBusy(true)
   try{next.payment=await resolveDeposit(next.payment,next.service,next.options?.find(s=>s.hora===time)?.equipo_id)}
   catch(error){say(error instanceof Error?error.message:"No pude consultar la seña.");return}
   finally{setBusy(false)}
  }
  if(next.payment&&next.service){
   const checked=bookingPaymentAmount(next.payment,Number(next.service.precio))
   next.payment=checked.payment
   if(checked.error){setDraft(next);say(checked.error);return}
  }
  setDraft(next)
  if(next.payment&&next.payment.method!=="none"&&!next.payment.method){askPaymentMethod();return}
  if(next.payment&&next.payment.method!=="none"&&(!next.payment.kind||(next.payment.kind!=="total"&&!next.payment.cents))){say("¿Qué importe pagó el cliente?");return}
  say("Elegiste las "+time+". Escribí «confirmar» para crear el turno, o corregí algún dato.")
 }
 useEffect(()=>{
  if(!queuedPrompt||busy||draft.active)return
  const prompt=queuedPrompt
  setQueuedPrompt(undefined)
  void send(prompt)
 },[queuedPrompt,busy,draft.active])
 const confirm=async()=>{
  if(!draft.client||!draft.service||!draft.date||!draft.time||busy)return
  if(draft.payment&&draft.payment.method!=="none"&&(!draft.payment.method||!draft.payment.kind||(draft.payment.kind!=="total"&&!draft.payment.cents))){say("Completá el importe y el medio de pago antes de confirmar.");return}
  if(draft.payment&&bookingPaymentAmount(draft.payment,Number(draft.service.precio)).error){say("Revisá el importe pagado antes de confirmar.");return}
  setBusy(true)
  try {
   const followup=draft.followup
   const choice=draft.options?.find(s=>s.hora===draft.time)
   const response=await fetch(api+"/admin/turnos/manual",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({slug,solicitud_id:crypto.randomUUID(),nombre:draft.client.nombre,apellido:draft.client.apellido||undefined,telefono:draft.client.telefono||"",email:draft.client.email||"",fecha:draft.date,hora:draft.time,servicio_id:draft.service.id,equipo_id:choice?.equipo_id||null,medio_cobro:draft.payment?.method||"none",sena_centavos:draft.payment?.kind==="sena"||draft.payment?.kind==="otro"?draft.payment.cents:undefined,tipo_pago_manual:draft.payment?.kind==="sena"||draft.payment?.kind==="otro"?draft.payment.kind:undefined})})
   const data=await response.json()
   if(!response.ok||!data.success)throw Error(data.error||"No pude crear el turno.")
   say("Turno creado para "+[draft.client.nombre,draft.client.apellido].filter(Boolean).join(" ")+" · "+draft.date+" · "+draft.time+".")
   try{sessionStorage.setItem("turnits.otturn.created_turn_id",String(data.turno_id))}catch{}
   window.dispatchEvent(new CustomEvent("turno_actualizado",{detail:{id:data.turno_id}}));setDraft({});if(followup)setQueuedPrompt(followup)
  }catch(error){say(error instanceof Error?error.message:"No se pudo crear el turno.")}
  finally{setBusy(false)}
 }
 const submit=async()=>{const value=normalize(text);if(isBookingConfirmation(value)&&draft.client&&draft.service&&draft.time&&(!draft.payment||draft.payment.method==="none"||(draft.payment.method&&(draft.payment.kind==="total"||!!draft.payment.cents)))){setText("");setMessages(items=>[...items,{role:"user",text:"Confirmar turno"}]);await confirm();return}await send()}
 return <div className={"panel-assistant"+(open?" is-open":"")+(closing?" is-closing":"")}>
  {mounted&&<div className={"panel-assistant-expansion"+(closing?" is-closing":"")} aria-hidden="true" />}
  {mounted&&<section ref={list} tabIndex={0} className={"panel-assistant-window"+(closing?" is-closing":"")} aria-label="Asistente de Turnits"
   onScroll={event=>{const el=event.currentTarget;nearBottom.current=el.scrollHeight-el.clientHeight-el.scrollTop<100}}>
   <header><div><strong>Otturn</strong><small>Tu asistente para el negocio</small></div><BackButton className="panel-assistant-back" onClick={closeChat} aria-label="Volver" /></header>
   <div className="panel-assistant-messages" aria-live="polite">
    {!messages.length&&<><p className="panel-assistant-message assistant">¡Hola! ¿En qué te ayudo hoy?</p>
     <OtturnInteractive item={{type:"suggestions",options:[
      {label:"Agendar turno",message:"Quiero agendar un turno"},
      {label:"Ver servicios",message:"Mostrame los servicios"},
      {label:"Consultar negocio",message:"¿Cómo va mi negocio?"}
     ]}} busy={busy} onMessage={message=>void send(message)} onPrepare={prepareInteractive}/></>}
    {messages.map((m,i)=><React.Fragment key={i}>{m.visual
     ? <><FinanceChart visual={m.visual}/>
       {m.visual.title==="Comparación mensual"&&<div className="otturn-finance-notes"><strong>Variación</strong>{m.text.split("\n").slice(1).map(line=><span key={line}>{line}</span>)}</div>}
       {!!m.advice?.length&&<div className="otturn-finance-notes"><strong>{m.visual.title==="Comparación mensual"?"Cambios":"Recomendaciones"}</strong><ul>{m.advice.map(note=><li key={note}>{note}</li>)}</ul></div>}</>
     : <p className={"panel-assistant-message "+m.role}>{m.text}</p>}
      {m.proposal&&<ReviewCard title={m.proposal.name} button="Confirmar cambio" busy={busy} onConfirm={()=>void confirmService(m.proposal!)}
       onCancel={()=>{setMessages(items=>items.map((item,index)=>index===i?{...item,proposal:undefined}:item));say("Descarté la propuesta.")}}>
       <span>{m.proposal.field==="precio"?"Precio":"Duración"} · {m.proposal.previous??"Variable"} → {m.proposal.value} {m.proposal.field==="precio"?"ARS":"min"}</span>
      </ReviewCard>}
      {m.destination&&<section className="panel-assistant-confirm otturn-destination" aria-label={m.destination.label}>
       <div className="otturn-card-heading"><span className="otturn-card-icon"><CardIcon kind="navigate"/></span><div><small>Destino del panel</small><strong>{m.destination.label}</strong></div></div>
       <div className="otturn-destination-preview" aria-label={`Vista previa del destino: ${m.destination.path}`}><span>Ruta</span><b>{m.destination.path}</b></div>
       <button type="button" aria-label={m.destination.label+" · Ir"} onClick={()=>{const destination=m.destination!;closeChat();window.setTimeout(()=>onNavigate?.(destination.section,destination.view,destination.create),460)}}>Ir <CardIcon kind="navigate"/></button>
      </section>}
      {m.serviceList&&<div className="otturn-service-list">{m.serviceList.map(service=>
       <article key={service.id} className="otturn-service-card">
        <OptionVisual image={serviceImage(service)} icon="service"/>
        <div><strong>{service.nombre}</strong><small>${Number(service.precio).toLocaleString("es-AR")} · {service.duracion} min</small></div>
        {service.activo===false||service.activo==="false"?<small>Pausado</small>
         :<button type="button" disabled={busy} onClick={()=>void send("Quiero agendar un turno de "+service.nombre)}>Agendar <HintIcon name="arrow"/></button>}
       </article>)}</div>}
      {m.statusOptions&&i===messages.length-1&&<div className="otturn-service-list">{m.statusOptions.services.map(service=>
       <button type="button" className="otturn-service-card" key={service.id} disabled={busy} onClick={()=>{
        setMessages(items=>[...items,{role:"user",text:service.nombre}]);proposeServiceStatus(service,m.statusOptions!.active)
       }}><OptionVisual image={serviceImage(service)} icon="service"/><strong>{service.nombre}</strong></button>)}</div>}
      {m.products&&<div className="otturn-service-list">{m.products.map(product=>
       <article key={product.id} className="otturn-service-card">
        <OptionVisual image={product.imagen_url||undefined} icon="service"/>
        <div><strong>{product.nombre}</strong><small>${Number(product.precio).toLocaleString("es-AR")} · {product.stock==null?"Sin stock controlado":product.stock+" unidades"} · {product.activo===true||product.activo==="true"?"Activo":"Pausado"}</small></div>
        {i===messages.length-1&&<button type="button" disabled={busy} onClick={()=>{
         setMessages(items=>[...items,{role:"user",text:"Vendí "+product.nombre}]);prepareProduct(product,"sell")
        }}>Vendí unidades</button>}
       </article>)}</div>}
      {m.productChoices&&i===messages.length-1&&<div className="otturn-service-list">{m.productChoices.items.map(product=>
       <button type="button" className="otturn-service-card" key={product.id} disabled={busy} onClick={()=>{
        setMessages(items=>[...items,{role:"user",text:product.nombre}]);prepareProduct(product,m.productChoices!.intent,m.productChoices!.quantity)
       }}><OptionVisual image={product.imagen_url||undefined} icon="service"/><strong>{product.nombre}</strong>
       <small>{product.stock==null?"Sin stock controlado":product.stock+" unidades"}</small></button>)}</div>}
      {m.clientOptions&&i===messages.length-1&&<div className="panel-assistant-options otturn-client-options" role="group" aria-label="Clientes encontrados">{m.clientOptions.map((client,index)=>{
       const fullName=[client.nombre,client.apellido].filter(Boolean).join(" ")
       return <button type="button" disabled={busy} key={(client.bookingId||client.telefono||client.email||fullName)+index} onClick={()=>{
        const next={...draft,client,candidates:undefined,awaitingClient:false}
        setDraft(next)
        const response:Message=next.service
         ? {role:"assistant",text:next.date?"Cliente seleccionado. Consultemos los horarios disponibles.":"Paso 3 · Elegí la fecha del turno."}
         : {role:"assistant",text:"Paso 2 · ¿Qué servicio necesita "+client.nombre+"?",interactive:{type:"select",options:(next.services||[]).map(service=>({label:service.nombre,image:serviceImage(service),icon:"service",message:service.nombre}))}}
        if(next.service&&next.date)response.interactive={type:"suggestions",options:[{label:"Consultar horarios",message:"continuar"}]}
        setMessages(items=>[...items,{role:"user",text:fullName},response])
       }}><strong>{fullName}</strong>{!m.newClientAllowed&&<span className="otturn-contact-details">
        <small><HintIcon name="phone"/><span>Teléfono · {client.telefono||"Sin teléfono"}</span></small>
        <small><HintIcon name="mail"/><span>Correo · {client.email||"Sin correo"}</span></small>
       </span>}</button>
      })}{m.newClientAllowed&&<button type="button" disabled={busy} onClick={()=>{
       setDraft(current=>({...current,awaitingClient:true,candidates:undefined}))
       setMessages(items=>[...items,{role:"user",text:"Cliente nuevo"},{role:"assistant",text:"Escribí el nombre completo del cliente nuevo."}])
      }}>Cliente nuevo</button>}</div>}
      {m.interactive&&i===messages.length-1&&<OtturnInteractive item={m.interactive} busy={busy}
       onMessage={message=>void send(message)} onPrepare={prepareInteractive}/>}
     </React.Fragment>)}
    {!busy&&draft.active&&draft.client&&draft.service&&!draft.date&&
      <OtturnDateChoice onMessage={message=>void send(message)}/>}
    <AnimatePresence>
     {busy&&<motion.div key="thinking" className="otturn-thinking" role="status" aria-label="Otturn está pensando" initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0}}><OtturnMark thinking/><span>Otturn está pensando</span><span className="otturn-thinking-dots">…</span></motion.div>}
     {draft.showOptions&&draft.options?.length&&!draft.time&&<motion.div key="slots" className="panel-assistant-options otturn-suggestions" aria-label="Horarios sugeridos" initial={{opacity:0,y:10,scale:.98}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:-8,scale:.96}} transition={{duration:.22}}>
      <span>{hasHistory?"Menor demanda en las últimas 4 semanas":"Menor ocupación actual"}</span>
     {(showAll?[...selectableOptions].sort((a,b)=>a.hora.localeCompare(b.hora)):recommended).map(option=><button key={option.hora} onClick={()=>chooseTime(option.hora)}>{option.hora}</button>)}
      <button className="otturn-show-all" onClick={()=>setShowAll(v=>!v)}>{showAll?"Ver sugeridos":"Ver todos"}</button>
     </motion.div>}
    </AnimatePresence>
    {productFlow?.review&&<ReviewCard title={(productFlow.intent==="sell"?"Descontar venta · ":productFlow.intent==="activate"?"Activar ":"Pausar ")+productFlow.product.nombre} button="Confirmar cambio" busy={busy}
     onConfirm={()=>void confirmProduct()} onCancel={()=>{setProductFlow(null);say("Descarté el cambio.")}}>
      {productFlow.intent==="sell"?<><span>{productFlow.quantity} unidad(es) · Stock {productFlow.product.stock} → {stockAfterSale(productFlow.product.stock,productFlow.quantity!)}</span>
       <span>Solo se descuenta stock. No se registra un cobro en Finanzas.</span></>:<span>{productFlow.intent==="activate"?"El producto volverá a estar disponible.":"El producto quedará pausado."}</span>}
    </ReviewCard>}
    {serviceStatus&&<ReviewCard title={(serviceStatus.active?"Activar ":"Pausar ")+serviceStatus.service.nombre} button="Confirmar cambio" busy={busy}
     onConfirm={()=>void confirmServiceStatus()} onCancel={()=>{setServiceStatus(null);say("Descarté el cambio.")}}>
      <span>{serviceStatus.active?"Volverá a estar disponible para nuevas reservas.":"Dejará de ofrecerse para nuevas reservas."}</span>
    </ReviewCard>}
    {action?.review && <ReviewCard title={action.review.title} button="Confirmar cambio" busy={busy} onConfirm={()=>void applyAction()} onCancel={()=>{setAction(undefined);say("Descarté la propuesta.")}}/>}
    {move.token&&<ReviewCard title="Reprogramar turno" button="Confirmar reprogramación" busy={busy} onConfirm={()=>void confirmMove()} onCancel={()=>{setMove({});say("Descarté la reprogramación.")}}><span>{move.summary}</span></ReviewCard>}
    {draft.client&&draft.service&&draft.date&&draft.time&&(!draft.payment||draft.payment.method==="none"||(draft.payment.method && (draft.payment.kind==="total" || !!draft.payment.cents)))&&<ReviewCard title={[draft.client.nombre,draft.client.apellido].filter(Boolean).join(" ")} button="Confirmar y agendar" busy={busy} onConfirm={()=>void confirm()} onCancel={()=>{setDraft({});say("Descarté la preparación del turno.")}}>
      <span>{draft.service.nombre} · {draft.date} · {draft.time}</span>
      <span>{draft.payment?.method&&draft.payment.method!=="none"?`${draft.payment.kind==="sena"?"Seña":draft.payment.kind==="otro"?"Pago parcial":"Pago total"} · ${draft.payment.method} ${draft.payment.cents?"· $"+(draft.payment.cents/100).toLocaleString("es-AR"):""}`:"Sin cobro registrado"}</span>
    </ReviewCard>}
   </div>
   <form onSubmit={e=>{e.preventDefault();void submit()}}><input value={text} onChange={e=>setText(e.target.value)} placeholder="Hablá con Otturn" aria-label="Hablá con Otturn"/><button className="panel-assistant-send" type="submit" disabled={busy||!text.trim()} aria-label="Enviar mensaje"><img src="/assets/boxicons_arrow-down-right-stroke-filled.svg" alt="" width="20" height="20" /></button></form>
  </section>}
  <button ref={launcher} className="panel-assistant-launcher" style={position?{left:position.left,top:position.top,right:"auto",bottom:"auto"}:undefined} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onClick={()=>{if(wasDragged.current){wasDragged.current=false;return}open?closeChat():openChat()}} aria-label={open?"Cerrar asistente":"Abrir asistente"} aria-expanded={open}><OtturnMark /></button>
 </div>
}
