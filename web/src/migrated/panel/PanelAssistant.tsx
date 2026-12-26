import React, { useEffect, useRef, useState } from "react"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import { BackButton } from "../../components/BackButton"
import "./PanelAssistant.css"

type Message = { role:"assistant"|"user"; text:string }
type Service = { id:string; nombre:string; precio:number; duracion:number; activo?:boolean|string }
type Client = { bookingId:string; nombre:string; apellido?:string; telefono?:string; email?:string }
type Draft = { client?:Client; service?:Service; date?:string; time?:string; options?:{hora:string;equipo_id:string|null;disponibles:number}[] }

function isoDay(offset:number) {
  const date=new Date()
  date.setDate(date.getDate()+offset)
  return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires"}).format(date)
}
function normalize(value:string){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}
function dateFromText(value:string) {
  const text=normalize(value)
  if(/\bpasado manana\b/.test(text))return isoDay(2)
  if(/\bmanana\b/.test(text))return isoDay(1)
  if(/\bhoy\b/.test(text))return isoDay(0)
  const m=text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/)
  if(!m)return undefined
  const year=m[3]?Number(m[3].length===2?"20"+m[3]:m[3]):new Date().getFullYear()
  return year+"-"+String(Number(m[2])).padStart(2,"0")+"-"+String(Number(m[1])).padStart(2,"0")
}
function timeFromText(value:string){const m=value.match(/\b([01]?\d|2[0-3])(?::([0-5]\d))?\s*(?:hs?|horas?)?\b/i);return m?String(m[1]).padStart(2,"0")+":"+String(m[2]||"00"):""}
async function getJson(url:string,token:string) {
  const response=await fetch(url,{cache:"no-store",headers:{Authorization:"Bearer "+token}})
  const data=await response.json()
  if(!response.ok||data.success===false)throw Error(data.error||"No pude consultar los datos del negocio.")
  return data
}
export function PanelAssistant({baseUrl}:{baseUrl:string}) {
 const [open,setOpen]=useState(false),[mounted,setMounted]=useState(false),[closing,setClosing]=useState(false),[position,setPosition]=useState<{left:number;top:number}|null>(null),[text,setText]=useState(""),[busy,setBusy]=useState(false),[draft,setDraft]=useState<Draft>({})
 const [messages,setMessages]=useState<Message[]>([{role:"assistant",text:"Puedo ayudarte con tareas simples del panel. Por ahora, agendar turnos. Decime quién viene, qué servicio necesita y cuándo."}])
 const list=useRef<HTMLDivElement>(null)
 const launcher=useRef<HTMLButtonElement>(null)
 const dragStart=useRef<{x:number;y:number;left:number;top:number;moved:boolean}|null>(null)
 const dragPosition=useRef<{left:number;top:number}|null>(null)
 const dragFrame=useRef<number|null>(null)
 const wasDragged=useRef(false)
 useEffect(()=>{try{const raw=localStorage.getItem("turnits.otturn.launcher.position");if(raw){const saved=JSON.parse(raw);if(Number.isFinite(saved.left)&&Number.isFinite(saved.top))setPosition({left:Math.max(8,Math.min(innerWidth-74,saved.left)),top:Math.max(8,Math.min(innerHeight-74,saved.top))})}}catch{}},[])
 useEffect(()=>{const clamp=()=>setPosition(current=>current?{left:Math.max(8,Math.min(window.innerWidth-74,current.left)),top:Math.max(8,Math.min(window.innerHeight-74,current.top))}:current);window.addEventListener("resize",clamp);return()=>window.removeEventListener("resize",clamp)},[])
 const openChat=()=>{setClosing(false);setMounted(true);setOpen(true)}
 const closeChat=()=>{if(!open||closing)return;setClosing(true);window.setTimeout(()=>{setOpen(false);setMounted(false);setClosing(false)},460)}
 const pointerDown=(event:React.PointerEvent<HTMLButtonElement>)=>{
  if(open)return
  const rect=event.currentTarget.getBoundingClientRect()
  dragStart.current={x:event.clientX,y:event.clientY,left:rect.left,top:rect.top,moved:false}
  event.currentTarget.setPointerCapture(event.pointerId)
 }
 const pointerMove=(event:React.PointerEvent<HTMLButtonElement>)=>{
  const start=dragStart.current;if(!start)return
  const dx=event.clientX-start.x,dy=event.clientY-start.y
  if(!start.moved&&Math.hypot(dx,dy)<5)return
  start.moved=true
  const rect=event.currentTarget.getBoundingClientRect()
  const next={left:Math.max(8,Math.min(window.innerWidth-rect.width-8,start.left+dx)),top:Math.max(8,Math.min(window.innerHeight-rect.height-8,start.top+dy))}
  dragPosition.current=next
  if(dragFrame.current===null)dragFrame.current=requestAnimationFrame(()=>{
   dragFrame.current=null
   const active=dragStart.current,button=launcher.current
   if(active?.moved&&button&&dragPosition.current)button.style.transform=`translate3d(${dragPosition.current.left-active.left}px,${dragPosition.current.top-active.top}px,0)`
  })
 }
 const pointerUp=(event:React.PointerEvent<HTMLButtonElement>)=>{
  const start=dragStart.current;if(!start)return
  if(dragFrame.current!==null){cancelAnimationFrame(dragFrame.current);dragFrame.current=null}
  if(start.moved){
   const next=dragPosition.current||{left:start.left+event.clientX-start.x,top:start.top+event.clientY-start.y}
   wasDragged.current=true;setPosition(next);dragPosition.current=null
   try{localStorage.setItem("turnits.otturn.launcher.position",JSON.stringify(next))}catch{}
  }
  event.currentTarget.style.transform=""
  dragStart.current=null
 }
 useEffect(()=>{if(!open)return
  const previous=document.body.style.overflow
  document.body.style.overflow="hidden"
  const close=(event:KeyboardEvent)=>{if(event.key==="Escape")closeChat()}
  window.addEventListener("keydown",close)
  return()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",close)}
 },[open])
 const slug=MenuFooter_getSlug(),token=MenuFooter_getToken(),api=baseUrl.replace(/\/+$/,"")
 useEffect(()=>{if(open)list.current?.scrollTo({top:list.current.scrollHeight,behavior:"smooth"})},[messages,open])
 const say=(value:string)=>setMessages(items=>[...items,{role:"assistant",text:value}])
 const send=async()=>{
  const prompt=text.trim()
  if(!prompt||busy)return
  setText("");setMessages(items=>[...items,{role:"user",text:prompt}]);
  const greeting=normalize(prompt).replace(/[¡!¿?.,]/g," ").trim().replace(/\s+/g," ")
  if(/^(hola+|buenas|buen dia|hola+ otturn|hola+ otturn como andas|como andas|como estas|gracias)$/.test(greeting)){say(greeting==="gracias"?"¡De nada!":"¡Hola! Todo bien 😊 ¿En qué te ayudo?");return}
  setBusy(true)
  try {
   const next={...draft}
   const day=dateFromText(prompt);if(day)next.date=day
   const clock=timeFromText(prompt);if(clock)next.time=clock
   const [serviceData,clientData]=await Promise.all([
    getJson(api+"/servicios/"+encodeURIComponent(slug),token),
    getJson(api+"/admin/clientes/"+encodeURIComponent(slug),token)
   ])
   const services:Service[]=(serviceData.servicios||[]).filter((s:Service)=>s.activo!==false&&s.activo!=="false")
   const clients:Client[]=(clientData.clientes||[])
   const q=normalize(prompt)
   const serviceMatches=services.filter(s=>q.includes(normalize(s.nombre)))
   if(serviceMatches.length===1)next.service=serviceMatches[0]
   else if(serviceMatches.length>1){setDraft(next);say("Encontré varios servicios parecidos. Abrí Agenda para elegir el servicio exacto.");return}
   const clientMatches=clients.filter(c=>q.includes(normalize([c.nombre,c.apellido].filter(Boolean).join(" "))))
   if(clientMatches.length===1)next.client=clientMatches[0]
   else if(clientMatches.length>1){setDraft(next);say("Hay más de un cliente con ese nombre. Decime su teléfono para identificarlo.");return}
   if(!next.client){
    const words=q.split(/\s+/).filter(w=>w.length>2&&!["agendame","agenda","turno","turnos","para","con","corte","pelo","manana","hoy","lunes","martes","miercoles","jueves","viernes","sabado","domingo"].includes(w))
    const matches=clients.filter(c=>words.some(w=>normalize([c.nombre,c.apellido].filter(Boolean).join(" ")).includes(w)))
    if(matches.length===1)next.client=matches[0]
   }
   if(!next.service&&services.length===1)next.service=services[0]
   if(!next.date){setDraft(next);say("¿Para qué día lo agendo? Podés decir hoy, mañana o indicar una fecha.");return}
   if(!next.client){setDraft(next);say("¿A nombre de quién agendo el turno?");return}
   if(!next.service){setDraft(next);say("¿Qué servicio necesita "+[next.client.nombre,next.client.apellido].filter(Boolean).join(" ")+"?");return}
   const params=new URLSearchParams({fecha:next.date,servicio_id:next.service.id})
   const availability=await getJson(api+"/slots-disponibles/"+encodeURIComponent(slug)+"?"+params,token)
   next.options=(availability.slots||[]).filter((s:any)=>!s.lleno&&s.disponibles>0).map((s:any)=>({hora:s.hora.slice(0,5),equipo_id:s.equipo_id||null,disponibles:s.disponibles}))
   if(next.time&&!next.options.some(s=>s.hora===next.time)){setDraft(next);say("Ese horario no aparece disponible. Elegí uno de los horarios libres que te muestro.");return}
   if(!next.time){
    setDraft(next)
    say(next.options.length?"Encontré horarios disponibles. Elegí uno para revisar la reserva.":"No encontré horarios libres para ese día. Probá con otra fecha.")
    return
   }
   setDraft(next);say("Revisá la propuesta y confirmala cuando esté correcta.")
  }catch(error){say(error instanceof Error?error.message:"No pude preparar la acción.")}
  finally{setBusy(false)}
 }
 const chooseTime=(time:string)=>{setDraft(d=>({...d,time}));say("Elegiste las "+time+". Escribí «confirmar» para crear el turno, o corregí algún dato.")}
 const confirm=async()=>{
  if(!draft.client||!draft.service||!draft.date||!draft.time||busy)return
  setBusy(true)
  try {
   const choice=draft.options?.find(s=>s.hora===draft.time)
   const response=await fetch(api+"/admin/turnos/manual",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({slug,solicitud_id:crypto.randomUUID(),nombre:[draft.client.nombre,draft.client.apellido].filter(Boolean).join(" "),telefono:draft.client.telefono||"",email:draft.client.email||"",fecha:draft.date,hora:draft.time,servicio_id:draft.service.id,equipo_id:choice?.equipo_id||null,medio_cobro:"none"})})
   const data=await response.json()
   if(!response.ok||!data.success)throw Error(data.error||"No pude crear el turno.")
   say("Turno creado para "+[draft.client.nombre,draft.client.apellido].filter(Boolean).join(" ")+" · "+draft.date+" · "+draft.time+".")
   window.dispatchEvent(new CustomEvent("turno_actualizado",{detail:{id:data.turno_id}}));setDraft({})
  }catch(error){say(error instanceof Error?error.message:"No se pudo crear el turno.")}
  finally{setBusy(false)}
 }
 const submit=async()=>{const value=normalize(text);if(value==="confirmar"&&draft.client&&draft.service&&draft.time){setText("");setMessages(items=>[...items,{role:"user",text:"Confirmar turno"}]);await confirm();return}await send()}
 return <div className={"panel-assistant"+(open?" is-open":"")+(closing?" is-closing":"")}>
  {mounted&&<div className={"panel-assistant-expansion"+(closing?" is-closing":"")} aria-hidden="true" />}
  {mounted&&<section className={"panel-assistant-window"+(closing?" is-closing":"")} aria-label="Asistente de Turnits">
   <header><div><strong>Otturn</strong><small>Tu asistente para el negocio</small></div><BackButton className="panel-assistant-back" onClick={closeChat} aria-label="Volver" /></header>
   <div className="panel-assistant-messages" ref={list} aria-live="polite">
    {messages.map((m,i)=><p key={i} className={"panel-assistant-message "+m.role}>{m.text}</p>)}
    {draft.options?.length&&!draft.time&&<div className="panel-assistant-options" aria-label="Horarios disponibles">{draft.options.slice(0,8).map(option=><button key={option.hora} onClick={()=>chooseTime(option.hora)}>{option.hora}</button>)}</div>}
    {draft.client&&draft.service&&draft.date&&draft.time&&<div className="panel-assistant-confirm">
      <strong>{draft.client.nombre} {draft.client.apellido||""}</strong><span>{draft.service.nombre} · {draft.date} · {draft.time}</span>
      <button disabled={busy} onClick={confirm}>{busy?"Agendando…":"Confirmar y agendar"}</button>
    </div>}
   </div>
   <form onSubmit={e=>{e.preventDefault();void submit()}}><input value={text} onChange={e=>setText(e.target.value)} placeholder="Hablá con Otturn" aria-label="Hablá con Otturn"/><button className="panel-assistant-send" type="submit" disabled={busy||!text.trim()} aria-label="Enviar mensaje"><img src="/assets/boxicons_arrow-down-right-stroke-filled.svg" alt="" width="20" height="20" /></button></form>
  </section>}
  <button ref={launcher} className="panel-assistant-launcher" style={position?{left:position.left,top:position.top,right:"auto",bottom:"auto"}:undefined} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onClick={()=>{if(wasDragged.current){wasDragged.current=false;return}open?closeChat():openChat()}} aria-label={open?"Cerrar asistente":"Abrir asistente"} aria-expanded={open}><svg className="otturn-mark" viewBox="0 0 48 48" aria-hidden="true">
    <g className="otturn-head">
      <path d="M30.76 13.5C34.061 15.039 36.738 17.658 38.349 20.924c1.611 3.266 2.06 6.984 1.272 10.54-.788 3.555-2.766 6.736-5.606 9.016C31.175 42.759 27.642 44.002 24 44.002c-3.642 0-7.175-1.243-10.015-3.522-2.84-2.28-4.818-5.46-5.606-9.016-.788-3.556-.34-7.274 1.272-10.54C11.262 17.658 13.939 15.039 17.24 13.5M24 6v6M18 6h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M16 20.336l-2 .795-2 .794c.941-.817 2.436-1.308 4-1.589ZM20 20c3.314 0 3 .685 3 3.999S20.314 30 17 30s-6-2.687-6-6c0-.857.38-1.538 1-2.077l4-1.59C17.394 20.084 18.842 20 20 20ZM37 23.997c0 3.314-2.686 6-6 6s-6-2.686-6-6 0-1.504 4-1.504 8-1.81 8 1.504Z" fill="currentColor"/>
      <circle className="otturn-pupil otturn-pupil-left" cx="18" cy="24" r="1.15" fill="#176b25"/>
      <circle className="otturn-pupil otturn-pupil-right" cx="31" cy="24" r="1.15" fill="#176b25"/>
      <path d="M22 33c1.748.431 2.13.864 4 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
    </g></svg></button>
 </div>
}
