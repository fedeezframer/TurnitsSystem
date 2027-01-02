// Server-issued, expiring conversational context. No transcript or external
// storage; the client cannot supply authoritative entity, scope or action.
import {createHmac,timingSafeEqual} from "node:crypto";
const CONTEXT_TTL=10*60*1000;
const FIELDS=new Set(["cliente","servicio","nombre","fecha","hora","profesional","pago","campo","valor","activo","inicio","fin","descripcion","monto","cantidad","producto","fecha_original","hora_original","franja","mes","metrica","fecha_inicio","frecuencia","dia","canal","apellido","descanso","descanso_inicio","descanso_fin"]);
export const QA_DEFAULT_ZONE="America/Argentina/Buenos_Aires";
export function toolLabel(value,max=80){
 if(typeof value!=="string")return undefined;
 const text=value.trim().replace(/\s+/g," ");
 if(text.length<2||text.length>max||!/^\p{L}[\p{L}\p{N} '\u2019().+&_-]*$/u.test(text))return undefined;
 return text;
}
function validatedContext(input){
 if(!input||typeof input!=="object"||typeof input.name!=="string"||!/^[a-z_]{3,45}$/.test(input.name))return null;
 const args={};
 for(const [k,v] of Object.entries(input.args||{})){
  if(!FIELDS.has(k))continue;
  if(typeof v==="string"&&v.length<=100&&v.length>0&&!/[\r\n<>]/.test(v))args[k]=v;
  else if(typeof v==="boolean"||Number.isSafeInteger(v))args[k]=v;
 }
 return {name:input.name,args,awaiting:typeof input.awaiting==="string"&&FIELDS.has(input.awaiting)?input.awaiting:null};
}
const sig=(body,secret)=>createHmac("sha256",secret).update("otturn-context-v2:"+body).digest();
export function encodeOtturnContext(value,auth,secret,now=Date.now()){
 const state=validatedContext(value);
 if(!state||!secret||auth?.rol!=="owner"||!auth.slug||!auth.negocioId)return undefined;
 const body=Buffer.from(JSON.stringify({scope:{slug:auth.slug,owner:auth.negocioId},expires:now+CONTEXT_TTL,state})).toString("base64url");
 return body+"."+sig(body,secret).toString("base64url");
}
export function decodeOtturnContext(token,auth,secret,now=Date.now()){
 if(!secret||auth?.rol!=="owner"||typeof token!=="string"||token.length>4096)return null;
 try{
  const parts=token.split(".");if(parts.length!==2)return null;
  const expected=sig(parts[0],secret),actual=Buffer.from(parts[1],"base64url");
  if(expected.length!==actual.length||!timingSafeEqual(expected,actual))return null;
  const decoded=JSON.parse(Buffer.from(parts[0],"base64url").toString());
  if(decoded.scope?.slug!==auth.slug||decoded.scope?.owner!==auth.negocioId||!Number.isFinite(decoded.expires)||decoded.expires<=now||decoded.expires>now+CONTEXT_TTL)return null;
  return validatedContext(decoded.state);
 }catch{return null}
}
export function formatOtturnContext(state,reference){
 if(!state||!reference)return undefined;
 const a=state.args||{};
 return {active:true,awaiting:state.awaiting||null,client:a.cliente||null,service:a.servicio||a.nombre||null,date:a.fecha||a.fecha_inicio||a.dia||null,time:a.hora||a.inicio||null,reference};
}
export function providerContext(state){
 if(!state)return {};
 const a=state.args||{};
 return {active:true,awaiting:state.awaiting,client:a.cliente,service:a.servicio||a.nombre,date:a.fecha||a.fecha_inicio||a.dia,time:a.hora||a.inicio,professional:a.profesional,intent:state.name,period:a.mes,action:state.name};
}
