import {normalizeToolText,dateEvidence,timeEvidence,todayAt,validDay} from "./otturn-tool-temporal.js";
import {groundedLabel} from "./otturn-tool-drafts.js";
const n=text=>normalizeToolText(text).replace(/[^\p{L}\p{N}]+/gu," ").trim();
const weekdays=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const labels={fecha:"¿Qué fecha exacta?",inicio:"¿A qué hora empieza? Usá el formato HH:MM.",fin:"¿A qué hora termina? Usá el formato HH:MM.",dia:"¿Qué día de la semana?",activo:"¿Querés abrir o cerrar ese día?",descanso:"¿Conservo el descanso, lo quito o definimos uno nuevo?",descanso_inicio:"¿A qué hora empieza el descanso?",descanso_fin:"¿A qué hora termina el descanso?",cliente:"¿Qué cliente? Indicame nombre y apellido.",servicio:"¿Qué servicio?",canal:"¿Querés avisarle por email, WhatsApp o ambos?",profesional:"¿Qué profesional? Indicame el nombre.",nombre:"¿Qué nombre querés guardar?",apellido:"¿Qué apellido?"};
export const adminQuestion=field=>({kind:"clarify",title:labels[field]||"¿Qué dato querés usar para este cambio?",lines:[]});
const action={
 bloquear_dia:/\b(?:bloque\w*|feriado|cerr\w*|no atiend\w*|no trabaj\w*|no labur\w*)\b/,
 desbloquear_dia:/\b(?:desbloque\w*|habilit\w*|abr\w*|quit\w*|sac\w*|elimin\w*)\b/,
 bloquear_franja:/\b(?:bloque\w*|cerr\w*|no atiend\w*|no trabaj\w*)\b/,
 cambiar_horario_semanal:/\b(?:cambi\w*|modific\w*|ajust\w*|trabaj\w*|atiend\w*|abro|cerr\w*|horario|jornada|labur\w*)\b/,
 pausar_profesional:/\b(?:paus\w*|desactiv\w*|suspend\w*)\b/,
 activar_profesional:/\b(?:activ\w*|reactiv\w*|habilit\w*)\b/,
 renombrar_profesional:/\b(?:renombr\w*|cambi\w*|edit\w*|modific\w*|correg\w*)\b/,
 crear_colaborador:/\b(?:cre\w*|agreg\w*|incorpor\w*|sum\w*|añad\w*|anad\w*|carg\w*)\b/,
 agregar_lista_espera:/\b(?:agreg\w*|anot\w*|sum\w*|inscrib\w*|met\w*|pon\w*|carg\w*)\b/,
 quitar_lista_espera:/\b(?:quit\w*|sac\w*|elimin\w*|borr\w*|remov\w*)\b/
};
export const adminActionEvidence=(name,source)=>!!action[name]?.test(n(source));
export function adminContinuation(name,state,message){
 if(!state||state.name!==name||!state.awaiting)return false;
 if(/\b(?:ese no|esa no|el otro|la otra|otro negocio|otra cuenta)\b/.test(n(message)))return false;
 // A follow-up can fill the previous field, not authorize a different action.
 return !/\b(?:agend\w*|reserv\w*|cancel\w*|reprog\w*|mostr\w*|busc\w*|consult\w*)\b/.test(n(message))||adminActionEvidence(name,message)
}
const isClock=s=>typeof s==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
function exactClock(v){
 if(isClock(v))return v;
 if(typeof v==="string"){const found=timeEvidence(v);if(!found.ambiguous&&found.values.length===1)return found.values[0]}
}
function explicitTimes(source){
 const q=normalizeToolText(source);
 const values=[];
 for(const match of q.matchAll(/(?<![\d:])((?:[01]\d|2[0-3]):[0-5]\d)(?![\d:])/g))values.push(match[1]);
 for(const match of q.matchAll(/\b(?:de|desde|a|hasta)(?: las?)?\s+(1[3-9]|2[0-3])\b(?![:\d])/g))values.push(match[1]+":00");
 return new Set(values);
}
const asISO=(arg,now,timezone)=>validDay(arg)?arg:dateEvidence(arg,now,timezone).values[0];
const getError=(field,args,name)=>({error:adminQuestion(field),state:{name,args,awaiting:field}});
function groundedDay(source,day){
 return weekdays.includes(day)&&new RegExp("\\b"+day+"(?:s)?\\b").test(n(source))
}
const dangerousRole=/\b(?:admin|administrador|titular|dueno|permiso|permisos|invit\w*|email|correo|acceso|credenciales|contrasena)\b/;
export function groundAdminArgs({name,args,source,prior,now,timezone,schema}){
 const previous=prior?.args||{},out={};
 const raw={...previous,...args};
 for(const value of ["profesional","nombre","apellido","cliente","servicio"]){
  if(!Object.hasOwn(schema.properties,value)||raw[value]===undefined)continue;
  const input=raw[value];
  // Never infer a recipient or person from a similar spelling. Service only
  // may be approximate and still requires registry disambiguation.
  if(previous[value]===input||groundedLabel(source,input,{fuzzy:value==="servicio"}))out[value]=input;
  else return getError(value,out,name)
 }
 if(name==="crear_colaborador"&&dangerousRole.test(n(source)))return{error:{kind:"unsupported",title:"Puedo preparar un colaborador sin acceso ni invitación. Los permisos o correos de acceso se configuran desde Equipo.",lines:[]},state:null};
 if(Object.hasOwn(schema.properties,"fecha")){
  const evid=dateEvidence(source,now,timezone),date=evid.values[0];
  if(evid.ambiguous)return getError("fecha",out,name);
  if(date){if(raw.fecha&&args.fecha!==undefined&&asISO(args.fecha,now,timezone)!==date)return getError("fecha",out,name);out.fecha=date}
  else if(previous.fecha&&(!args.fecha||asISO(args.fecha,now,timezone)===previous.fecha))out.fecha=previous.fecha;
  else if(raw.fecha)return getError("fecha",out,name);
  if(out.fecha&&out.fecha<todayAt(now,timezone))return getError("fecha",out,name)
 }
 if(Object.hasOwn(schema.properties,"dia")){
  const mentioned=weekdays.filter(d=>groundedDay(source,d));
  if(mentioned.length>1)return getError("dia",out,name);
  if(mentioned.length===1&&(!args.dia||args.dia===mentioned[0]))out.dia=mentioned[0];
  else if(previous.dia&&(!args.dia||args.dia===previous.dia))out.dia=previous.dia;
  else if(raw.dia)return getError("dia",out,name)
 }
 if(Object.hasOwn(schema.properties,"activo")&&typeof raw.activo==="boolean"){
  const text=n(source),off=/\b(?:cerrado|cerrada|cerr\w*|no trabaj\w*|no atiend\w*)\b/.test(text),on=/\b(?:abro|abrir|abierto|trabaj\w*|atiend\w*|horarios?|jornada)\b/.test(text);
  if((raw.activo&&on&&!off)||(!raw.activo&&off)||previous.activo===raw.activo)out.activo=raw.activo;
  else return getError("activo",out,name)
 }
 const times=explicitTimes(source);
 const rangePattern=/\b(?:de|desde)\s+((?:[01]\d|2[0-3]):[0-5]\d|(?:1[3-9]|2[0-3]))\s*(?:a|hasta)\s*(?:las?\s*)?((?:[01]\d|2[0-3]):[0-5]\d|(?:1[3-9]|2[0-3]))\b/g;
 const ranges=[...normalizeToolText(source).matchAll(rangePattern)].map(m=>[m[1].includes(":")?m[1]:m[1]+":00",m[2].includes(":")?m[2]:m[2]+":00"]);
 // Bare HH:MM follows a signed clarification for exactly one field.
 const single=timeEvidence(source);
 if(!single.ambiguous&&single.values.length===1)times.add(single.values[0]);
 for(const k of ["inicio","fin","descanso_inicio","descanso_fin"]){
  if(!Object.hasOwn(schema.properties,k)||raw[k]===undefined)continue;
  const h=exactClock(raw[k]);
  if(h&&(times.has(h)||previous[k]===h)){
   const expected=k==="inicio"?ranges[0]?.[0]:k==="fin"?ranges[0]?.[1]:k==="descanso_inicio"?ranges[1]?.[0]:ranges[1]?.[1];
   if(args[k]!==undefined&&expected&&h!==expected)return getError(k,out,name);
   out[k]=h;
  }
  else return getError(k,out,name)
 }
 if(out.inicio&&out.fin&&out.inicio>=out.fin)return getError("fin",out,name);
 if(Object.hasOwn(schema.properties,"descanso")&&raw.descanso){
  const q=n(source),x=raw.descanso;
  if(previous.descanso===x||x==="conservar"&&!/\b(?:sin descanso|sin pausa|quita(?:me)? el descanso|sin corte|cambi\w* el descanso|modific\w* el descanso)\b/.test(q)||x==="sin_descanso"&&/\b(?:sin descanso|sin pausa|quita(?:me)? el descanso|sin corte)\b/.test(q)||x==="establecer"&&/\b(?:descanso|pausa)\b/.test(q))out.descanso=x;
  else return getError("descanso",out,name)
 }
 if(Object.hasOwn(schema.properties,"canal")&&raw.canal){
  const q=n(source),channel=raw.canal;
  const email=/\b(?:email|mail|correo)\b/.test(q),whatsapp=/\b(?:whatsapp|wpp|wsp|wasap)\b/.test(q);
  if(previous.canal===channel||channel==="ambos"&&(email&&whatsapp||/\bambos\b/.test(q))||channel==="email"&&email&&!whatsapp||channel==="whatsapp"&&whatsapp&&!email)out.canal=channel;
  else return getError("canal",out,name)
 }
 const missing=(schema.required||[]).find(k=>out[k]===undefined);
 if(missing)return getError(missing,out,name);
 // Active weekly schedule and partial block require exact endpoints.
 if(name==="cambiar_horario_semanal"&&out.activo===true){
  if(!out.inicio)return getError("inicio",out,name);if(!out.fin)return getError("fin",out,name);
  // Omit descanso when user didn't request a change: adapter preserves it.
 }
 if(name==="cambiar_horario_semanal"&&out.descanso==="establecer"){
  if(!out.descanso_inicio)return getError("descanso_inicio",out,name);if(!out.descanso_fin)return getError("descanso_fin",out,name)
 }
 return {args:out,state:{name,args:out,awaiting:null}}
}
