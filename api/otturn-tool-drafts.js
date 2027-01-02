import {toolLabel} from "./otturn-tool-context.js";
import {normalizeToolText,dateEvidence,timeEvidence,integerEvidence,todayAt,validDay} from "./otturn-tool-temporal.js";
const string=(description)=>({type:"string",description,maxLength:100});
const integer=(description,min,max)=>({type:"integer",description,minimum:min,maximum:max});
const enumeration=(description,values)=>({type:"string",description,enum:values});
const schema=(name,description,properties={},required=[])=>({type:"function",function:{name,description,parameters:{type:"object",properties,required,additionalProperties:false}}});
const fecha=string("Fecha dicha por el usuario: YYYY-MM-DD o expresión original; no inventar");
const hora=string("Hora explícita 24 horas HH:MM o expresión original. Omitir si ambigua.");
const cliente=string("Nombre del cliente tal como lo menciona, sin contacto ni identificadores");
const servicio=string("Nombre del servicio tal como lo menciona");
export const OTTURN_DRAFT_TOOLS=[
 schema("preparar_reserva","Preparar una reserva nueva, no crearla. Incluir únicamente datos pedidos; si falta algo, omitir.",{cliente,servicio,fecha,hora,profesional:string("Profesional pedido, si lo menciona"),pago:enumeration("Estado de pago explícito, no inferir",["sin_pago","efectivo_total","transferencia_total"])}),
 schema("preparar_reprogramacion","Preparar reprogramación de turno existente. No aplicar sin confirmación.",{cliente,fecha,hora,fecha_original:fecha,hora_original:hora}),
 schema("preparar_cancelacion","Preparar cancelación de turno existente, no cancelar.",{cliente,fecha,hora}),
 schema("preparar_ausencia","Preparar registro de ausencia; pago se revisa en formulario.",{cliente,fecha,hora}),
 schema("preparar_edicion_servicio","Preparar precio FINAL o duración de un servicio. Nunca calcular aumentos relativos.",{servicio,campo:enumeration("Campo",["precio","duracion"]),valor:integer("Precio final en pesos o duración en minutos",1,1000000000)}),
 schema("preparar_estado_servicio","Preparar pausa o reactivación de servicio; no aplicar.",{servicio,activo:{type:"boolean",description:"true activar, false pausar"}}),
 schema("preparar_jornada","Preparar modificación de horario para una fecha puntual; no feriados recurrentes.",{fecha,inicio:hora,fin:hora}),
 schema("preparar_gasto","Preparar registro de un gasto manual. No tocar caja sin revisión.",{descripcion:string("Descripción explícita del gasto"),monto:integer("Importe exacto en pesos",1,1000000000),fecha}),
 schema("preparar_venta_producto","Preparar descuento de unidades vendidas del stock; no registra un cobro en Finanzas ni descuenta aún.",{producto:string("Nombre del producto"),cantidad:integer("Unidades exactas",1,1000)}),
 schema("preparar_porcentaje_sena","Preparar cambio explícito de porcentaje de seña del negocio.",{valor:integer("Porcentaje final de 20 a 100",20,100)}),
 schema("pedir_aclaracion","Falta un campo o hay ambigüedad. No adivinar.",{campo:enumeration("Dato faltante",["cliente","servicio","fecha","hora","profesional","pago","campo","valor","inicio","fin","descripcion","monto","cantidad","producto","mes","accion","turno"])}),
 schema("accion_no_disponible","Pedido que no puede ejecutarse con las herramientas disponibles; nunca simular éxito.",{tema:enumeration("Sección",["agenda","clientes","servicios","equipo","horarios","productos","promociones","membresias","finanzas","pagos","notificaciones","perfil","ajustes","analisis","general"])})
];
const found=(schemaName)=>OTTURN_DRAFT_TOOLS.find(s=>s.function.name===schemaName);
export const DRAFT_NAMES=new Set(OTTURN_DRAFT_TOOLS.map(x=>x.function.name));
const fields={
 preparar_reserva:["cliente","servicio","fecha","hora"],preparar_reprogramacion:["cliente","fecha","hora"],
 preparar_cancelacion:["cliente"],preparar_ausencia:["cliente","fecha"],preparar_edicion_servicio:["servicio","campo","valor"],
 preparar_estado_servicio:["servicio","activo"],preparar_jornada:["fecha","inicio","fin"],preparar_gasto:["descripcion","monto"],
 preparar_venta_producto:["producto","cantidad"],preparar_porcentaje_sena:["valor"]
};
const fieldQuestions={
 cliente:"¿Para qué cliente? Indicame el nombre.",servicio:"¿Qué servicio querés elegir?",fecha:"¿Qué fecha exacta querés?",hora:"¿Qué hora exacta? Indicame el horario en formato de 24 horas.",profesional:"¿Con qué profesional?",pago:"¿Cómo se registró el pago?",campo:"¿Querés cambiar el precio o la duración?",valor:"¿Cuál es el valor final exacto?",inicio:"¿A qué hora empieza la jornada? Indicame HH:MM.",fin:"¿A qué hora termina la jornada? Indicame HH:MM.",descripcion:"¿Qué gasto querés registrar?",monto:"¿Cuál fue el importe exacto?",cantidad:"¿Cuántas unidades?",producto:"¿Qué producto?",mes:"¿De qué mes hablás?",accion:"¿Qué operación querés hacer?",turno:"¿Cuál de los turnos querés revisar?"
};
const clarify=(field)=>({kind:"clarify",title:fieldQuestions[field]||"Necesito precisar qué querés hacer.",lines:[]});
const unsupported=title=>({kind:"unsupported",title,lines:[]});
const draft=(title,lines,command)=>({kind:"draft",title,lines,command});
const n=v=>normalizeToolText(v).replace(/[^\p{L}\p{N}]+/gu," ").trim();
const escape=s=>s.replace(/[.*+?^$()|[\]{}\\]/g,"\\$&");
const includesLabel=(source,label)=>new RegExp("(^| )"+escape(n(label))+"( |$)","u").test(n(source));
function editDistance(a,b){
 const previous=Array.from({length:b.length+1},(_,index)=>index);
 for(let i=0;i<a.length;i++){let diag=previous[0];previous[0]=i+1;for(let j=0;j<b.length;j++){const above=previous[j+1];previous[j+1]=Math.min(previous[j+1]+1,previous[j]+1,diag+(a[i]===b[j]?0:1));diag=above}}
 return previous[b.length]
}
function approximateLabel(source,label){
 const target=n(label),tokens=n(source).split(" "),length=target.split(" ").length;
 if(target.length<5)return false;
 for(let i=0;i<=tokens.length-length;i++){const candidate=tokens.slice(i,i+length).join(" ");if(Math.abs(candidate.length-target.length)<=1&&editDistance(candidate,target)<=1)return true}
 return false;
}
export function groundedLabel(source,label,{fuzzy=false}={}){
 return !!toolLabel(label)&&(includesLabel(source,label)||(fuzzy&&approximateLabel(source,label)));
}
const ACTION_PATTERNS={
 preparar_reserva:/\b(?:agend\w*|ajend\w*|reserv\w*|reserb\w*|sacame un turno|sacar un turno|pone\w* un turno|quiere|necesita|pidio)\b/,
 preparar_reprogramacion:/\b(?:reprog\w*|reagend\w*|mov\w*|muev\w*|pas\w*|cambi\w*|pospon\w*)\b/,
 preparar_cancelacion:/\b(?:cancel\w*|cansel\w*|anul\w*|dar de baja|dio de baja|no (?:va a venir|puede venir))\b/,
 preparar_ausencia:/\b(?:no (?:vino|bino|asistio|se presento|llego|aparecio)|falto|ausent\w*|inasistencia|me planto)\b/,
 preparar_edicion_servicio:/\b(?:cambi\w*|modific\w*|actualiz\w*|ajust\w*|pon\w*|dej\w*|subi\w*|baj\w*|fij\w*|cobra\w*)\b/,
 preparar_estado_servicio:/\b(?:paus\w*|desactiv\w*|reactiv\w*|activ\w*|suspend\w*|habilit\w*|deja de ofrecer|volv\w* a ofrecer)\b/,
 preparar_jornada:/\b(?:atiend\w*|trabaj\w*|labur\w*|horario|jornada|abro|abrir|cierro|cerrar)\b/,
 preparar_gasto:/\b(?:gast\w*|pague|registr\w*|carg\w*|anot\w*)\b/,
 preparar_venta_producto:/\b(?:vendi\w*|vend\w*|registr\w*|carg\w*|anot\w*)\b/,
 preparar_porcentaje_sena:/\b(?:cambi\w*|modific\w*|ajust\w*|subi\w*|baj\w*|pon\w*|dej\w*|fij\w*)\b/
};
export function actionEvidence(name,source){
 const q=n(source);
 return ACTION_PATTERNS[name]?.test(q)??false
}
const FRESH_ACTION=/\b(?:agend\w*|reserv\w*|reprog\w*|reagend\w*|cancel\w*|anul\w*|cambi\w*|modific\w*|activ\w*|paus\w*|vendi\w*|gast\w*|registr\w*|anot\w*|mostra\w*|consulta\w*|cuanto\w*)\b/;
export function contextualContinuation(name,state,message){
 if(!state||state.name!==name)return false;
 const text=n(message);
 if(!text||/\b(?:el otro|la otra|ese no|esa no|cualquiera|otro cliente)\b/.test(text))return false;
 if(!state.awaiting&&!/^(?:mejor|quise decir|corrijo|pasalo|movelo|cambialo|el mismo|la misma|ese dia|a las?|para las?)\b/.test(text)&&!/^\d{1,2}(?: \d{2})?$/.test(text))return false;
 if(!FRESH_ACTION.test(text)||/^(?:mejor|quise decir|corrijo|pasalo|movelo|cambialo|el mismo|la misma|ese dia)\b/.test(text))return true;
 const a=state.args;
 return actionEvidence(name,message)&&[a.cliente,a.servicio,a.producto].some(x=>x&&groundedLabel(message,x));
}
async function canonicalService(db,slug,name){
 const {data,error}=await db.from("servicios").select("id,nombre,activo,owner_equipo_id").eq("slug",slug).limit(101);
 if(error)throw error;
 const list=(data||[]).filter(s=>s.owner_equipo_id==null);
 if(list.length>=101)return null;
 const exact=list.filter(s=>n(s.nombre)===n(name));
 if(exact.length===1)return exact[0];
 if(!exact.length){const near=list.filter(s=>n(name).length>=5&&editDistance(n(s.nombre),n(name))<=1);if(near.length===1)return near[0]}
 return null
}
function convertDate(source,arg,prior,now,timezone){
 const evidence=dateEvidence(source,now,timezone);
 if(evidence.ambiguous)return undefined;
 const fromSource=evidence.values[0];
 if(fromSource){
   if(!arg)return fromSource;
   const proposed=validDay(arg)?arg:dateEvidence(arg,now,timezone).values[0];
   return proposed===fromSource?fromSource:undefined
 }
 if(prior&&validDay(prior)&&(!arg||arg===prior))return prior;
}
function convertTime(source,arg,prior){
 const evidence=timeEvidence(source);
 if(evidence.ambiguous)return undefined;
 const fromSource=evidence.values[0];
 if(fromSource){
  if(!arg)return fromSource;
  const proposed=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(arg))?arg:timeEvidence(arg).values[0];
  return proposed===fromSource?fromSource:undefined
 }
 if(prior&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(prior)&&(!arg||arg===prior))return prior;
}
const priceMode=(source)=>/\b(?:precio|valor|sale|costo|costar|pesos|lucas|mil)\b/.test(n(source))||/\$/.test(source);
const durationMode=(source)=>/\b(?:duracion|minutos|dura|min)\b/.test(n(source));
function groundValue(source,value,prior){
 if(!Number.isSafeInteger(value))return undefined;
 return integerEvidence(source).has(value)||prior===value?value:undefined;
}
export async function prepareOtturnDraft({name,args,source,prior,req,db,now,timezone}){
 if(!found(name))return {result:unsupported("Esa operación no está disponible."),state:null};
 if(req.auth?.rol!=="owner"||!req.auth.slug||!req.auth.negocioId||req.empleado||req.sucursalAdmin)return {result:unsupported("No tenés permiso para esa operación."),state:null};
 if(name==="pedir_aclaracion")return {result:clarify(args.campo),state:prior||null};
 if(name==="accion_no_disponible")return {result:unsupported("Todavía no puedo ejecutar esa operación desde Otturn. Revisá la sección "+args.tema+" del panel."),state:null};
 const a={},previous=prior?.args||{};
 for(const key of ["cliente","servicio","profesional","producto","descripcion"]){
  const value=args[key]??previous[key];
  if(value&&toolLabel(value)&&(groundedLabel(source,value,{fuzzy:key==="servicio"||key==="producto"})||previous[key]===value))a[key]=toolLabel(value);
 }
 if(["preparar_reserva","preparar_reprogramacion","preparar_cancelacion","preparar_ausencia","preparar_jornada","preparar_gasto"].includes(name)){
  a.fecha=convertDate(source,args.fecha,previous.fecha,now,timezone);
  if(name!=="preparar_jornada")a.hora=convertTime(source,args.hora,previous.hora);
 }
 if(name==="preparar_reprogramacion"&&args.fecha_original){
  // The legacy flow asks user to select the original from actual matching turnos.
  // Never silently pick it; the server cannot pre-authorize which appointment.
  return {result:clarify("turno"),state:{name,args:a,awaiting:"cliente"}};
 }
 if(name==="preparar_reserva"&&(a.profesional||/\bcon\s+(?!efectivo|transferencia|sena|anticipo|pago|tarjeta|mercado pago|mp\b)[\p{L}]/u.test(normalizeToolText(source))))
  return {result:unsupported("Para reservar con un profesional específico, elegilo desde Agenda. No voy a seleccionar a otro."),state:null};
 if(name==="preparar_reserva"&&args.pago){
  const q=n(source);
  const supported=(args.pago==="sin_pago"&&/\b(?:sin pago|sin cobrar|no pago|fiado)\b/.test(q))||
   (args.pago==="efectivo_total"&&/\befectivo\b/.test(q)&&/\b(?:total|completo|todo)\b/.test(q))||
   (args.pago==="transferencia_total"&&/\btransferencia\b/.test(q)&&/\b(?:total|completo|todo)\b/.test(q));
  if(!supported&&previous.pago!==args.pago)return {result:clarify("pago"),state:{name,args:a,awaiting:"pago"}};
  a.pago=args.pago
 }else if(previous.pago)a.pago=previous.pago;
 // Payment intent present but model omitted it: do not silently assume defaults.
 if(name==="preparar_reserva"&&!a.pago&&/\b(?:sena|anticipo|efectivo|transferencia|mercado pago|mp|tarjeta|fiado|sin pago|pago parcial|pago total|pago completo)\b/.test(n(source)))
  return {result:clarify("pago"),state:{name,args:a,awaiting:"pago"}};
 if(name==="preparar_edicion_servicio"){
  const proposed=args.campo||previous.campo;
  if((proposed==="precio"&&(priceMode(source)||previous.campo===proposed))||(proposed==="duracion"&&(durationMode(source)||previous.campo===proposed)))a.campo=proposed;
  if(/\b(?:subi|subir|baja|baja(r)?|aumenta|incrementa|disminui)\b/.test(n(source))&&!/\b(?:a|al)\s+\$?\s*\d/.test(normalizeToolText(source)))return {result:clarify("valor"),state:{name,args:a,awaiting:"valor"}};
  if(/\b(?:menos|mas)\s+\d|%/.test(n(source)))return {result:clarify("valor"),state:{name,args:a,awaiting:"valor"}};
  const amountSource=a.servicio?normalizeToolText(source).replace(normalizeToolText(a.servicio)," "):source;
  a.valor=groundValue(amountSource,args.valor??previous.valor,previous.valor);
 }
 if(name==="preparar_estado_servicio"){
  const q=n(source),on=/\b(?:activ\w*|reactiv\w*|habilit\w*|volv\w* a ofrecer)\b/.test(q),off=/\b(?:paus\w*|desactiv\w*|suspend\w*|deja de ofrecer)\b/.test(q);
  const active=args.activo??previous.activo;
  if(typeof active==="boolean"&&((active&&on&&!off)||(!active&&off&&!on)||previous.activo===active))a.activo=active
 }
 if(name==="preparar_jornada"){
  const range=normalizeToolText(source).match(/\b(?:de|desde)\s+(\d{2}:[0-5]\d|(?:1[3-9]|2[0-3]))\s*(?:a|hasta)\s*(?:las?\s*)?(\d{2}:[0-5]\d|(?:1[3-9]|2[0-3]))\b/);
  const fmt=v=>v?.includes(":")?v:v?v+":00":undefined;
  const start=fmt(range?.[1])||previous.inicio, end=fmt(range?.[2])||previous.fin;
  if(start&&(!args.inicio||fmt(args.inicio)===start))a.inicio=start;
  if(end&&(!args.fin||fmt(args.fin)===end))a.fin=end;
  if(/\b(?:cada|todos|siempre|lunes a viernes|todas las semanas)\b/.test(n(source)))return {result:unsupported("Otturn puede ajustar una fecha puntual; los horarios recurrentes se configuran desde Ajustes."),state:null};
 }
 if(name==="preparar_gasto")a.monto=groundValue(source,args.monto??previous.monto,previous.monto);
 if(name==="preparar_venta_producto")a.cantidad=groundValue(a.producto?normalizeToolText(source).replace(normalizeToolText(a.producto)," "):source,args.cantidad??previous.cantidad,previous.cantidad);
 if(name==="preparar_porcentaje_sena"){
  const raw=args.valor??previous.valor;
  if(/\b(?:sena|anticipo|porcentaje)\b/.test(n(source))||previous.valor!=null||prior?.awaiting==="valor")a.valor=groundValue(source,raw,previous.valor)
 }
 // Do not show a partial draft that omits explicitly supplied uncertain values.
 const dateInput=dateEvidence(source,now,timezone);
 if(["preparar_reserva","preparar_reprogramacion","preparar_cancelacion","preparar_ausencia","preparar_jornada","preparar_gasto"].includes(name)&&(dateInput.ambiguous||args.fecha&&!a.fecha)){
  delete a.fecha;return {result:clarify("fecha"),state:{name,args:a,awaiting:"fecha"}}
 }
 if(["preparar_reserva","preparar_reprogramacion","preparar_cancelacion","preparar_ausencia"].includes(name)&&
    (timeEvidence(source).ambiguous||args.hora&&!a.hora)){
  delete a.hora;return {result:clarify("hora"),state:{name,args:a,awaiting:"hora"}}
 }
 if(name==="preparar_cancelacion"&&a.hora&&!a.fecha)return {result:clarify("fecha"),state:{name,args:a,awaiting:"fecha"}};
 for(const required of fields[name]||[])if(a[required]===undefined||a[required]===null){
  return {result:clarify(required),state:{name,args:a,awaiting:required}}
 }
 if(a.servicio){
  const service=await canonicalService(db,req.auth.slug,a.servicio);
  if(!service)return {result:clarify("servicio"),state:{name,args:{...a,servicio:null},awaiting:"servicio"}};
  if(!toolLabel(service.nombre))return {result:unsupported("El nombre del servicio requiere una selección manual desde el panel."),state:null};
  a.servicio=service.nombre;
  if(name==="preparar_reserva"&&(service.activo===false||service.activo==="false"))return {result:unsupported("Ese servicio está pausado. Elegí uno activo."),state:null};
 }
 const current=todayAt(now,timezone);
 if(a.fecha&&a.fecha<current&&["preparar_reserva","preparar_reprogramacion","preparar_jornada","preparar_cancelacion"].includes(name))return {result:clarify("fecha"),state:{name,args:{...a,fecha:null},awaiting:"fecha"}};
 const schedule=a.fecha? " el "+a.fecha+(a.hora?" a las "+a.hora:""):"";
 let item;
 switch(name){
  case"preparar_reserva":{
   const pay={sin_pago:" sin pago",efectivo_total:" pago completo en efectivo",transferencia_total:" pago completo por transferencia"}[a.pago]||"";
   item=draft("Preparar reserva",[a.cliente+" · "+a.servicio,a.fecha+" a las "+a.hora,a.pago?pay.trim():"Importe y profesional se revisan antes de confirmar."],"Agendame un turno de "+a.servicio+" para "+a.cliente+schedule+pay);break
  }
  case"preparar_reprogramacion":item=draft("Revisar reprogramación",[a.cliente,"Nuevo horario: "+a.fecha+" a las "+a.hora,"Elegí el turno original si hay más de uno."],"Reprogramame el turno de "+a.cliente+" para"+schedule);break;
  case"preparar_cancelacion":item=draft("Revisar cancelación",[a.cliente,a.fecha?a.fecha+(a.hora?" a las "+a.hora:""):"Elegí el turno en la revisión.","El estado de cobro se revisará antes de cancelar."],"Cancelame el turno de "+a.cliente+schedule);break;
  case"preparar_ausencia":{
   const yesterday=new Date(Date.parse(current+"T00:00:00Z")-86400000).toISOString().slice(0,10);
   if(a.fecha!==current&&a.fecha!==yesterday)return {result:unsupported("Para una ausencia de otra fecha, abrí Agenda y seleccioná el turno."),state:null};
   item=draft("Revisar ausencia",[a.cliente,a.fecha+(a.hora?" a las "+a.hora:""),"El pago se confirmará por separado."],a.cliente+" no vino "+(a.fecha===current?"hoy":"ayer")+(a.hora?" a las "+a.hora:""));break
  }
  case"preparar_edicion_servicio":{
   if(a.campo==="precio"&&(a.valor<2500||a.valor>1000000000)||a.campo==="duracion"&&(a.valor<1||a.valor>1440))return {result:clarify("valor"),state:{name,args:a,awaiting:"valor"}};
   item=draft("Revisar "+(a.campo==="precio"?"precio":"duración"),[a.servicio,(a.campo==="precio"?"Precio final: $":"Duración: ")+a.valor+(a.campo==="duracion"?" minutos":"")],"Cambiá "+(a.campo==="precio"?"el precio":"la duración")+" de "+a.servicio+" a "+a.valor+(a.campo==="duracion"?" minutos":""));break
  }
  case"preparar_estado_servicio":item=draft(a.activo?"Reactivar servicio":"Pausar servicio",[a.servicio]," "+(a.activo?"Activá":"Pausá")+" el servicio "+a.servicio);break;
  case"preparar_jornada":{
   if(a.inicio>=a.fin)return {result:clarify("fin"),state:{name,args:a,awaiting:"fin"}};
   item=draft("Revisar jornada",[a.fecha,a.inicio+" a "+a.fin],"Trabajo el "+a.fecha+" de "+a.inicio+" a "+a.fin);break
  }
  case"preparar_gasto":{
   if(a.monto<1||a.monto>1000000000)return {result:clarify("monto"),state:{name,args:a,awaiting:"monto"}};
   // The existing entry flow supports current-day expense and reviews category.
   if(a.fecha&&a.fecha!==current)return {result:unsupported("Registrá gastos de fechas anteriores desde Finanzas."),state:null};
   item=draft("Revisar gasto",[a.descripcion,"Importe: $"+a.monto],"Gasté $"+a.monto+" en "+a.descripcion);break
  }
  case"preparar_venta_producto":{
   if(a.cantidad<1||a.cantidad>1000)return {result:clarify("cantidad"),state:{name,args:a,awaiting:"cantidad"}};
   item=draft("Revisar descuento de stock",[a.producto,"Unidades: "+a.cantidad,"Esta operación no registra un cobro en Finanzas."],"Vendí "+a.cantidad+" "+a.producto);break
  }
  case"preparar_porcentaje_sena":{
   if(a.valor<20||a.valor>100)return {result:clarify("valor"),state:{name,args:a,awaiting:"valor"}};
   item=draft("Revisar porcentaje de seña",[a.valor+"%"],"Cambiame la seña a "+a.valor+"%");break
  }
 }
 return {result:item||unsupported("No puedo preparar esa operación."),state:item?{name,args:a,awaiting:null}:null}
}
