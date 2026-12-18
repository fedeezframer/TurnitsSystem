import React, { useEffect, useRef, useState } from "react"
import { MenuFooter_getSlug, MenuFooter_getToken } from "./common"
import { BackButton } from "../../components/BackButton"
import "./PanelAssistant.css"
import { normalizeOtturn as normalize, dateFromText, timeFromText, containsName, nameFromReply } from "./otturn-language"

type Message = { role:"assistant"|"user"; text:string }
type Service = { id:string; nombre:string; precio:number; duracion:number; activo?:boolean|string }
type Client = { bookingId?:string; nuevo?:boolean; nombre:string; apellido?:string; telefono?:string; email?:string }
type Draft = { active?:boolean; awaitingClient?:boolean; candidates?:Client[]; client?:Client; service?:Service; date?:string; time?:string; options?:{hora:string;equipo_id:string|null;disponibles:number}[] }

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
  const next={left:Math.max(8,Math.min(window.innerWidth-74,start.left+dx)),top:Math.max(8,Math.min(window.innerHeight-74,start.top+dy))}
  setPosition(next)
 }
 const pointerUp=()=>{
  const start=dragStart.current;if(!start)return
  if(start.moved){wasDragged.current=true;const rect=launcher.current?.getBoundingClientRect();if(rect){const next={left:rect.left,top:rect.top};try{localStorage.setItem("turnits.otturn.launcher.position",JSON.stringify(next))}catch{}}}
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
  setText("");setMessages(items=>[...items,{role:"user",text:prompt}])
  const q=normalize(prompt)
  const phoneOnlyInput=/^[+\d\s().-]+$/.test(prompt)&&prompt.replace(/\D/g,"").length>=7
  let understanding: {intent:string;client?:string|null;service?:string|null;date?:string|null;time?:string|null;reply?:string|null}|null=null
  if(!phoneOnlyInput){
   setBusy(true)
   try {
    const response=await fetch(api+"/otturn/comprender",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      signal:AbortSignal.timeout(95000),body:JSON.stringify({mensaje:prompt,contexto:{active:!!draft.active,awaiting:draft.awaitingClient?"client":draft.active&&!draft.service?"service":null,
        client:draft.client?.nombre,service:draft.service?.nombre,date:draft.date,time:draft.time}})})
    if(!response.ok)throw Error("IA no disponible")
    const data=await response.json();understanding=data.understanding||null
   }catch{say("La IA local está temporalmente desconectada. Voy a intentar interpretar los datos básicos.")}
   finally{setBusy(false)}
  }
  const greeting=q.replace(/[¡!¿?.,]/g," ").trim().replace(/\s+/g," ")
  const clearGreeting=/^(hola+|buenas|buen dia|hola+ otturn|hola+ otturn como andas|hola+ otturn como estas|hola+ como andas|hola+ como estas|como andas|como estas|gracias)$/.test(greeting)
  const explicitBooking=/\b(agendame|agendar|agenda|turno|turnos|reservar|reservame|reserva)\b/.test(q)
  if(clearGreeting || (understanding?.intent==="greeting"&&!explicitBooking)){
    say(greeting==="gracias"?"¡De nada!":"¡Hola! Todo bien 😊 ¿En qué te ayudo?");return
  }
  if(/\b(cancelar|cancela|cancelalo|empezar de nuevo)\b/.test(q) || (understanding?.intent==="cancel" && /cancel|descart/.test(q))){
    setDraft({});say("Listo, descarté la preparación del turno.");return
  }
  const bookingIntent=explicitBooking||understanding?.intent==="booking"
  if(!draft.active&&!bookingIntent){
    say(understanding?.reply && ["help","other"].includes(understanding.intent)?understanding.reply:"Puedo ayudarte a preparar un turno. Decime para quién y qué servicio necesita.");return
  }
  setBusy(true)
  try {
   const next:Draft={...draft,active:true}
   const day=dateFromText(prompt)|| (understanding?.date?dateFromText(understanding.date):undefined);if(day){next.date=day;next.options=undefined}
   const clock=timeFromText(prompt)|| (understanding?.time?timeFromText(understanding.time):undefined);if(clock)next.time=clock
   const [serviceData,clientData]=await Promise.all([
    getJson(api+"/servicios/"+encodeURIComponent(slug),token),
    getJson(api+"/admin/clientes/"+encodeURIComponent(slug),token)
   ])
   const services:Service[]=(serviceData.servicios||[]).filter((s:Service)=>s.activo!==false&&s.activo!=="false")
   const clients:Client[]=clientData.clientes||[]
   let serviceMatches=services.filter(s=>containsName(prompt,s.nombre))
   if(serviceMatches.length>1) {
     const longest=Math.max(...serviceMatches.map(s=>s.nombre.length))
     serviceMatches=serviceMatches.filter(s=>s.nombre.length===longest)
   }
   if(!serviceMatches.length&&understanding?.service)serviceMatches=services.filter(s=>containsName(s.nombre,understanding!.service!))
   if(!serviceMatches.length){
     const phrase=q.match(/(?:\b(?:un|una|servicio de)\s+)(.+?)(?=\s+(?:para|el|este|esta|a las)\b|[,.!?]|$)/)?.[1]?.trim()
     const short=phrase||(!next.awaitingClient&&!bookingIntent&&q.split(/\s+/).length<=4?q.trim():"")
     if(short&&short.length>=3)serviceMatches=services.filter(s=>containsName(s.nombre,short))
   }
   if(serviceMatches.length===1){next.service=serviceMatches[0];next.options=undefined}
   else if(serviceMatches.length>1){setDraft(next);say("Encontré varios servicios: "+serviceMatches.map(s=>s.nombre).join(", ")+". ¿Cuál elegís?");return}
   const digits=prompt.replace(/\D/g,"")
   const phoneOnly=/^[+\d\s().-]+$/.test(prompt)&&digits.length>=7
   if(phoneOnly&&next.candidates?.length){
     const found=next.candidates.filter(c=>(c.telefono||"").replace(/\D/g,"")===digits)
     if(found.length===1){next.client=found[0];next.candidates=undefined;next.awaitingClient=false}
     else {setDraft(next);say("Ese teléfono no identifica a un cliente de la lista. Podés indicar su nombre completo.");return}
   } else if(!phoneOnly) {
     const replyName=understanding?.client?nameFromReply(understanding.client):next.awaitingClient?nameFromReply(prompt):undefined
     const matches=clients.filter(c=>{
       const full=[c.nombre,c.apellido].filter(Boolean).join(" ")
       return containsName(prompt,full) || (!!replyName && (normalize(full)===normalize(replyName) || normalize(c.nombre)===normalize(replyName)))
     })
     if(matches.length===1){next.client=matches[0];next.candidates=undefined;next.awaitingClient=false}
     else if(matches.length>1){next.client=undefined;next.candidates=matches;next.awaitingClient=true;setDraft(next);say("Hay más de un cliente con ese nombre. Indicá el nombre completo o el teléfono.");return}
     else if(replyName){
       next.client={nombre:replyName,nuevo:true};next.candidates=undefined;next.awaitingClient=false
     }
   }
   if(!next.client){
     next.awaitingClient=true;setDraft(next)
     say("¿A nombre de quién agendo el turno? Podés escribir el nombre, aunque sea un cliente nuevo.");return
   }
   if(!next.service){setDraft(next);say("¿Qué servicio necesita "+next.client.nombre+"?");return}
   if(!next.date){setDraft(next);say("¿Qué día le queda bien? Podés decir domingo, mañana o una fecha.");return}
   const params=new URLSearchParams({fecha:next.date,servicio_id:next.service.id})
   const availability=await getJson(api+"/slots-disponibles/"+encodeURIComponent(slug)+"?"+params,token)
   next.options=(availability.slots||[]).filter((s:any)=>!s.lleno&&s.disponibles>0).map((s:any)=>({hora:s.hora.slice(0,5),equipo_id:s.equipo_id||null,disponibles:s.disponibles}))
   if(next.time&&!next.options?.some(s=>s.hora===next.time)){next.time=undefined;setDraft(next);say("Ese horario no está disponible. Elegí uno de los horarios libres.");return}
   setDraft(next)
   if(!next.time){say(next.options?.length?"Tengo a "+next.client.nombre+" para "+next.service.nombre+" el "+next.date+". Elegí un horario disponible.":"No hay horarios libres para esa fecha. ¿Probamos otro día?");return}
   say("Revisá la propuesta y confirmala cuando esté correcta.")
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
