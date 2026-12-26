import { everydayOtturn } from "./otturn-language.ts"

export type DialogueContext = {
  booking?:boolean; client?:boolean; service?:boolean; date?:boolean; time?:boolean;
  moving?:boolean; reviewing?:boolean; pending?:boolean
}
export type DialogueHelp = { text:string; options?:{label:string;message:string}[] }

export function nextBookingDays(date:string):{label:string;message:string}[] {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return []
  const start=new Date(date+"T12:00:00Z")
  if(!Number.isFinite(start.getTime())||start.toISOString().slice(0,10)!==date)return []
  return [1,2,3].map(offset=>{
    const next=new Date(start.getTime()+offset*86400000)
    const iso=next.toISOString().slice(0,10)
    const label=new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}).format(next)
    return {label,message:iso}
  })
}

export function dialogueHelp(text:string, context:DialogueContext):DialogueHelp|undefined {
  const q=everydayOtturn(text).replace(/[¿?¡!.,]/g," ").replace(/\s+/g," ").trim()
  const repair=/^(?:no entendi|no entiendo|no te entendi|repeti|repetime|podes repetir|me lo repetis|y ahora|que hago|que sigue|como sigo)$/.test(q)
  const vague=/^(?:ayuda|ayudame|necesito ayuda|que (?:podes|puedo) hacer|que hago|una mano|me ayudas|quiero cambiar algo)$/.test(q)
  if(!repair&&!vague)return
  if(context.reviewing)return {text:"Hay una propuesta lista. Revisá la tarjeta y elegí Confirmar o Descartar."}
  if(context.moving)return {text:"Estamos reprogramando un turno. Indicame la nueva fecha y hora que preferís."}
  if(context.booking){
    if(!context.client)return {text:"Primero necesito saber para quién es el turno. Escribí su nombre o elegí un cliente de la lista."}
    if(!context.service)return {text:"Ahora elegí el servicio que necesita el cliente."}
    if(!context.date)return {text:"Elegí la fecha del turno o escribí, por ejemplo, «mañana»."}
    if(!context.time)return {text:"Elegí uno de los horarios disponibles o escribí una hora."}
  }
  if(context.pending)return {text:"Tenemos un pedido en curso. Decime qué dato querés completar o escribí «descartar» para empezar de nuevo."}
  return {text:"¿En qué querés que te ayude? Elegí una tarea o contámela con tus palabras.",options:[
    {label:"Agendar un turno",message:"Quiero agendar un turno"},
    {label:"Reprogramar",message:"Quiero reprogramar un turno"},
    {label:"Consultar el negocio",message:"¿Cómo va mi negocio?"},
    {label:"Ver servicios",message:"Mostrame los servicios"}
  ]}
}
