import {prepareOtturnDraft,groundedLabel,actionEvidence} from "./otturn-tool-drafts.js";
import {dateEvidence,timeEvidence,normalizeToolText,todayAt,validDay} from "./otturn-tool-temporal.js";
import {toolLabel} from "./otturn-tool-context.js";
const s=description=>({type:"string",description,maxLength:100});
export const OTTURN_RECURRENCE_TOOL={type:"function",function:{name:"preparar_serie_turnos",description:"Preparar una serie de turnos recurrentes explícita, no reservar todavía. Cada ocurrencia tendrá su propia propuesta. Solo fechas y frecuencia indicadas por el titular.",parameters:{type:"object",additionalProperties:false,properties:{cliente:s("Nombre del cliente"),servicio:s("Nombre del servicio"),fecha_inicio:s("Primera fecha explícita YYYY-MM-DD o día relativo"),hora:s("Hora explícita HH:MM"),cantidad:{type:"integer",minimum:2,maximum:6,description:"Cantidad TOTAL de turnos, pedida explícitamente, de 2 a 6"},frecuencia:{type:"string",enum:["semanal","quincenal","diaria"]},profesional:s("Profesional solicitado, si lo indica")},required:[]}}};
const clarify=title=>({kind:"clarify",title,lines:[]});
const numbers={dos:2,tres:3,cuatro:4,cinco:5,seis:6};
function occurrences(source){
 const text=normalizeToolText(source);
 const matches=[...text.matchAll(/\b(\d{1,2}|dos|tres|cuatro|cinco|seis)\s+(turnos|reservas|veces|semanas|dias|ocurrencias)\b/g)];
 for(const match of matches){
   if(/\bcada\s*$/.test(text.slice(0,match.index)))continue;
   const f=frequency(source);
   if(match[2]==="semanas"&&f!=="semanal"||match[2]==="dias"&&f!=="diaria")continue;
   return numbers[match[1]]??Number(match[1])
 }
 return undefined
}
function frequency(source){
 const q=normalizeToolText(source);
 if(/\b(?:cada\s+(?:15|quince)\s+dias|cada\s+(?:2|dos)\s+semanas|quincenal\w*)\b/.test(q))return "quincenal";
 if(/\b(?:todos los dias|cada dia|diari\w*)\b/.test(q))return "diaria";
 if(/\b(?:cada semana|semanal\w*|todas las semanas|todos los (?:lunes|martes|miercoles|jueves|viernes|sabados|domingos)|cada (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo))\b/.test(q))return "semanal";
 return undefined
}
function recurrenceContext(prior,source){
 return prior?.name==="preparar_serie_turnos"&&prior.awaiting&&!/\b(?:cambi\w* el precio|cancel\w*|otro negocio|mostr\w*|consult\w*)\b/.test(normalizeToolText(source))?prior.args||{}:{}
}
export function recurrenceIntent(source,prior){
 return (actionEvidence("preparar_reserva",source)||/\bturnos? recurrentes?\b/.test(normalizeToolText(source))||/\b(?:repet\w*|reserv\w*|agend\w*)\b/.test(normalizeToolText(source)))&&!!frequency(source)||!!(prior?.name==="preparar_serie_turnos"&&prior.awaiting)
}
export async function prepareOtturnRecurrence({args,source,prior,req,db,now,timezone}){
 const previous=recurrenceContext(prior,source),a={};
 const need=(field,title)=>({results:[clarify(title)],state:{name:"preparar_serie_turnos",args:a,awaiting:field}});
 if(req.auth?.rol!=="owner"||!req.auth.slug||!req.auth.negocioId||req.empleado||req.sucursalAdmin)return {results:[clarify("No tenés permiso para preparar esta serie.")],state:null};
 if(!recurrenceIntent(source,prior))return need("frecuencia","¿Querés preparar varios turnos recurrentes? Indicame la frecuencia.");
 for(const key of ["cliente","servicio"]){
  const value=args[key]??previous[key];
  if(value&&toolLabel(value)&&(groundedLabel(source,value,{fuzzy:key==="servicio"})||previous[key]===value))a[key]=value;
 }
 const rawCount=args.cantidad??previous.cantidad,stated=occurrences(source);
 // Numeric short follow-up only to explicit signed count clarification.
 const followCount=prior?.awaiting==="cantidad"&&/^\s*[2-6]\s*$/.test(source)?Number(source.trim()):undefined;
 const count=stated??followCount??previous.cantidad;
 if(Number.isInteger(count)&&count>=2&&count<=6&&(!rawCount||rawCount===count))a.cantidad=count;
 const freq=frequency(source)??previous.frecuencia;
 if(freq&&(!args.frecuencia||args.frecuencia===freq))a.frecuencia=freq;
 const date=dateEvidence(source,now,timezone),argDate=args.fecha_inicio;
 if(!date.ambiguous&&date.values.length===1){
   const modelDate=validDay(argDate)?argDate:argDate?dateEvidence(argDate,now,timezone).values[0]:null;
   if(!argDate||modelDate===date.values[0])a.fecha_inicio=date.values[0];
 }else if(!date.ambiguous&&previous.fecha_inicio&&(!argDate||argDate===previous.fecha_inicio))a.fecha_inicio=previous.fecha_inicio;
 const time=followCount!==undefined?{values:[],ambiguous:false}:timeEvidence(source);
 if(!time.ambiguous&&time.values.length===1){
   const proposed=args.hora&&(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(args.hora)?args.hora:timeEvidence(args.hora).values[0]);
   if(!args.hora||proposed===time.values[0])a.hora=time.values[0];
 }else if(!time.ambiguous&&previous.hora&&(!args.hora||args.hora===previous.hora))a.hora=previous.hora;
 if(args.profesional||previous.profesional||/\bcon\s+(?!pago|sena|transferencia|efectivo)[\p{L}]/u.test(normalizeToolText(source)))
   return {results:[{kind:"unsupported",title:"Para una serie con un profesional específico, prepará las reservas desde Agenda. No voy a elegir otra persona.",lines:[]}],state:null};
 if(/\b(?:pago|cobro|sena|transferencia|efectivo|tarjeta|fiado)\b/.test(normalizeToolText(source)))return {results:[{kind:"unsupported",title:"Los cobros de la serie se revisan en cada turno. No voy a asumir un importe para todas las reservas.",lines:[]}],state:null};
 if(!a.cliente)return need("cliente","¿Para qué cliente es la serie?");
 if(!a.servicio)return need("servicio","¿Qué servicio se va a repetir?");
 if(!a.frecuencia)return need("frecuencia","¿Cada semana, cada quince días o todos los días?");
 if(!a.cantidad)return need("cantidad","¿Cuántos turnos querés preparar? Podés elegir entre 2 y 6 por serie.");
 if(!a.fecha_inicio||a.fecha_inicio<todayAt(now,timezone))return need("fecha_inicio","¿Qué fecha exacta debe ser la primera?");
 if(!a.hora)return need("hora","¿A qué hora exacta? Indicame HH:MM para todos los turnos.");
 if(a.fecha_inicio===todayAt(now,timezone)&&a.hora<=new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now))return need("fecha_inicio","El horario de hoy ya pasó. ¿Qué fecha debe ser la primera?");
 const step={semanal:7,quincenal:14,diaria:1}[a.frecuencia],results=[];
 for(let i=0;i<a.cantidad;i++){
  const d=new Date(a.fecha_inicio+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+step*i);const fecha=d.toISOString().slice(0,10);
  // Derived only from explicitly selected start, frequency and count; route
  // through the same safe individual preparation and later manual booking.
  const sourceCanonical="Agendame un turno de "+a.servicio+" para "+a.cliente+" el "+fecha+" a las "+a.hora;
  const one=await prepareOtturnDraft({name:"preparar_reserva",args:{cliente:a.cliente,servicio:a.servicio,fecha,hora:a.hora},source:sourceCanonical,req,db,now,timezone});
  if(one.result.kind!=="draft")return {results:[one.result],state:{name:"preparar_serie_turnos",args:a,awaiting:"servicio"}};
  results.push({...one.result,title:"Turno recurrente "+(i+1)+"/"+a.cantidad,lines:[...one.result.lines,"Revisá y confirmá cada reserva por separado. Se descontará un crédito manual por turno creado."]});
 }
 // No writes, no bulk operation, no guarantee of slots until each review.
 return {results,state:null};
}
