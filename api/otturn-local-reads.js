import {dateEvidence,timeEvidence,normalizeToolText,todayAt} from "./otturn-tool-temporal.js";
import {findOtturnFaq} from "./otturn-knowledge.js";

// Intentionally narrow, complete phrases only. Never infer mutations, ignore
// qualifications, or replace ambiguous/compound language with a single read.
export function localOtturnRead(message,now,timezone){
 const q=normalizeToolText(message).replace(/^[¡¿!?.\s]+|[¡¿!?.\s]+$/g,"").replace(/\s+/g," ").trim();
 const call=(name,args={})=>({name,args});
 const intro="(?:(?:mostrame|mostra|listame|lista|listar|consultame|consulta|consultar|ver|quiero ver|decime|dame) )?";
 const groups=[
  ["(?:mis |los )?servicios|(?:mi |el )?catalogo(?: de servicios)?","listar_servicios"],
  ["(?:mis |los )?(?:profesionales|empleados|colaboradores)|(?:mi |el )?equipo","listar_profesionales"],
  ["(?:mis |los )?clientes","listar_clientes"],
  ["(?:mis |los )?horarios(?: de atencion)?|(?:mi |el )?horario(?: semanal| general| de atencion)?","consultar_horarios"],
  ["(?:mi |la )?lista de espera","consultar_lista_espera"],
  ["(?:mis |las )?finanzas(?: de este mes)?|resumen financiero(?: de este mes)?","consultar_finanzas"]
 ];
 for(const [phrase,name] of groups)if(new RegExp("^"+intro+"(?:"+phrase+")$").test(q))
  return call(name,name==="consultar_finanzas"?{metrica:"resumen"}:{});
 if(new RegExp("^"+intro+"(?:(?:mi |la )?agenda|(?:mis |los )?turnos)(?: de | para | del )(?:hoy|manana|ayer|dia)$").test(q)){
  const evidence=dateEvidence(message,now,timezone);
  if(!evidence.ambiguous&&evidence.values.length===1)return call("consultar_agenda",{fecha:evidence.values[0]});
  if(/\bdia$/.test(q))return call("consultar_agenda",{fecha:todayAt(now,timezone)});
 }
 if(/^(?:como|donde|que significa)\b/.test(q)&&findOtturnFaq(message))
  return call("ayuda_turnits",{tema:message.slice(0,300)});
 return null;
}

// Zero-inference fast path for unmistakable complete everyday appointment
// phrases only. The shared draft dispatcher still grounds and validates every
// field, and the normal UI always requires a separate explicit confirmation.
export function localOtturnDraft(message,now,timezone){
 const raw=String(message).trim().replace(/[.!?]+$/,"");
 const label="[\\p{L}][\\p{L} '\u2019-]{1,79}";
 const day="(?:hoy|ma[nñ]ana|ayer|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/\\d{4})?)";
 const time="(?:(?:[01]\\d|2[0-3]):[0-5]\\d|1[3-9]|2[0-3])";
 const tail=" ("+day+") a las? ("+time+")$";
 const date=dateEvidence(raw,now,timezone),hour=timeEvidence(raw);
 if(date.ambiguous||date.values.length!==1||hour.ambiguous||hour.values.length!==1)return null;
 const booking=raw.match(new RegExp("^(?:agendame|agend[aá]|reservame|reserv[aá]) (?:un turno de )?("+label+") para ("+label+")"+tail,"iu"));
 const args={fecha:date.values[0],hora:hour.values[0]};
 if(booking&&!/\b(?:otro|otra|alguien|ese|esa|con|sin|cualquier|todos|cada|no)\b/i.test(booking[1]+" "+booking[2]))
  return {name:"preparar_reserva",args:{servicio:booking[1].trim(),cliente:booking[2].trim(),...args}};
 for(const [prefix,name] of [
  ["(?:cancelame|cancel[aá]|anulame|anul[aá]) (?:el )?turno de ","preparar_cancelacion"],
  ["(?:moveme|mov[eé]|reprogramame|reprogram[aá]|pasame|pas[aá]) (?:el )?turno de ","preparar_reprogramacion"]
 ]){
  const pattern="^"+prefix+"("+label+")"+(name==="preparar_reprogramacion"?" para":"")+tail;
  const match=raw.match(new RegExp(pattern,"iu"));
  if(match&&!/\b(?:otro|otra|alguien|ese|esa|con|sin|cualquier|todos|cada|no)\b/i.test(match[1]))
   return {name,args:{cliente:match[1].trim(),...args}};
 }
 return null;
}
