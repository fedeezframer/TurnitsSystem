import { dateFromText, everydayOtturn } from "./otturn-language.ts"

type Read = (path:string)=>Promise<any>
type Day = {fecha:string;franjas:{disponible:number;ocupado:number}[]}

export function insightIntent(text:string):"return"|"occupancy"|"hours"|undefined {
 const q=everydayOtturn(text)
 if(/\b(?:cambia\w*|modifica\w*|pausa\w*|crea\w*|agenda\w*|carga\w*|registra\w*)\b/.test(q))return
 if(/\b(?:clientes?|clientela)\b/.test(q)&&/\b(?:vuelv\w*|volvi\w*|repet\w*|fidel\w*|retencion|regres\w*)\b/.test(q))return "return"
 if(/\b(?:ocupacion|ocupad\w*|concurrid\w*|demandad\w*|libres|disponibles)\b/.test(q)&&/\b(?:horas?|horarios?|franjas?)\b/.test(q))return "hours"
 if(/\b(?:ocupacion|ocupad\w*|concurrid\w*|demandad\w*)\b/.test(q)&&/\b(?:dias?|agenda|semana|cuando|cuanto|que|cuales)\b/.test(q))return "occupancy"
}

export function occupancyRows(days:Day[]) {
 return days.map(day=>{
  const available=day.franjas.reduce((sum,f)=>sum+f.disponible,0)
  const occupied=day.franjas.reduce((sum,f)=>sum+f.ocupado,0)
  return {date:day.fecha,available,occupied,ratio:available?occupied/available:undefined}
 })
}

export async function insightReply(text:string,slug:string,read:Read) {
 const intent=insightIntent(text)
 if(!intent)return
 if(/\b(?:mes pasado|mes anterior|ayer|este mes|el mes|ano pasado|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/.test(everydayOtturn(text)))
  return {reply:"El análisis disponible muestra ocupación de los próximos 7 días y retorno de clientes sobre los últimos 90 días. Podés consultar esos períodos desde Análisis."}
 const data=await read("/admin/analisis/"+encodeURIComponent(slug))
 if(!data.success)throw Error("No pude verificar los datos de Análisis.")
 if(intent==="return"){
  const r=data.retorno
  if(!r||!Number.isFinite(r.elegibles)||!Number.isFinite(r.volvieron))throw Error("No pude verificar el retorno de clientes.")
  if(!r.elegibles)return {reply:"Todavía no hay clientes con 30 días de seguimiento suficiente para calcular el retorno."}
  const percent=(r.volvieron/r.elegibles*100).toLocaleString("es-AR",{maximumFractionDigits:1})
  return {reply:"Retorno a 30 días · "+percent+"%.\nVolvieron "+r.volvieron+" de "+r.elegibles+" clientes elegibles en el período analizado de 90 días. Se cuentan fechas distintas de turnos confirmados."}
 }
 let days:Day[]=data.dias||[]
 const requestedDay=/\b(?:hoy|manana|pasado manana|\d{4}-\d{2}-\d{2})\b/.test(everydayOtturn(text))?dateFromText(text):undefined
 if(requestedDay)days=days.filter(d=>d.fecha===requestedDay)
 const scope=requestedDay||"próximos 7 días"
 if(!days.length)return {reply:"No hay datos de ocupación disponibles para "+scope+"."}
 const rows=occupancyRows(days).filter(r=>r.ratio!==undefined)
 if(!rows.length)return {reply:"No hay minutos disponibles configurados para calcular la ocupación."}
 const percent=(n:number)=>(n*100).toLocaleString("es-AR",{maximumFractionDigits:1})+"%"
 if(intent==="hours"){
  const hours=Array.from({length:24},(_,hour)=>({hour,available:0,occupied:0}))
  for(const day of days)day.franjas.forEach((f,hour)=>{if(hours[hour]){hours[hour].available+=f.disponible;hours[hour].occupied+=f.ocupado}})
  const free=/\b(?:libres|disponibles)\b/.test(everydayOtturn(text))
  const ratio=(h:typeof hours[number])=>free?1-h.occupied/h.available:h.occupied/h.available
  const ranked=hours.filter(h=>h.available>0).sort((a,b)=>ratio(b)-ratio(a)||a.hour-b.hour)
  return {reply:(free?"Franjas con mayor disponibilidad":"Franjas con mayor ocupación")+" · "+scope+" · agenda principal.\n"+ranked.slice(0,3).map(h=>String(h.hour).padStart(2,"0")+":00 · "+percent(ratio(h))).join("\n")}
 }
 const ranked=rows.sort((a,b)=>b.ratio!-a.ratio!||a.date.localeCompare(b.date))
 return {reply:"Ocupación de la agenda principal · "+scope+".\n"+ranked.map(r=>r.date+" · "+percent(r.ratio!)+" ("+r.occupied+" de "+r.available+" min)").join("\n")}
}
