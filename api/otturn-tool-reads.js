import { findOtturnFaq, OTturnKnowledge } from "./otturn-knowledge.js";
import { findPanelGuidance } from "./otturn-language.js";
import { planTieneFuncionesPremium } from "./plan-access.js";

const MAX_ROWS=200, MAX_DISPLAY=20, TZ="America/Argentina/Buenos_Aires";
const dayNames=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const financeMetrics=["ingresosBrutos","ingresosNetos","gastosTotales","balance","ticket","turnosAtendidos","resumen"];
const nameArg={type:"string",minLength:1,maxLength:100,description:"Nombre real, sin identificadores internos."};
const dateArg={type:"string",pattern:"^\\d{4}-\\d{2}-\\d{2}$",description:"Fecha exacta YYYY-MM-DD del mensaje o contexto confirmado."};
const tool=(name,description,properties={},required=[])=>({type:"function",function:{name,description,parameters:{type:"object",properties,required,additionalProperties:false}}});
export const OTTURN_READ_TOOLS=[
 tool("listar_servicios","Consultar el catálogo real del negocio, incluidos servicios inactivos. No modifica nada."),
 tool("consultar_servicio","Consultar precio, duración y estado de un servicio por nombre. No modifica nada.",{nombre:nameArg},["nombre"]),
 tool("consultar_agenda","Consultar los turnos registrados para una fecha exacta, sin mostrar datos de contacto.",{fecha:dateArg},["fecha"]),
 tool("buscar_turnos","Buscar turnos registrados por nombre del cliente. Es una consulta, no preparar un cambio.",{cliente:{type:"string",minLength:2,maxLength:80}},["cliente"]),
 tool("listar_profesionales","Consultar los profesionales e integrantes del negocio y su estado."),
 tool("consultar_sena","Consultar la seña realmente configurada sobre un servicio. Opcionalmente con un profesional.",{servicio:nameArg,profesional:nameArg},["servicio"]),
 tool("consultar_horarios","Consultar el horario general configurado, no la disponibilidad de turnos; con fecha, incluir la excepción de ese día.",{fecha:dateArg}),
 tool("buscar_huecos","Consultar disponibilidad real de un servicio para una fecha futura, opcional profesional y franja. No crea una reserva.",{fecha:dateArg,servicio:nameArg,profesional:nameArg,franja:{type:"string",enum:["mañana","tarde","noche"]}},["fecha","servicio"]),
 tool("consultar_finanzas","Consultar datos financieros reales por mes, no caja diaria ni estimaciones; omitir mes solo si preguntan por este mes o en general.",{mes:{type:"string",pattern:"^\\d{4}-\\d{2}$",description:"Mes exacto YYYY-MM"},metrica:{type:"string",enum:financeMetrics}}),
 tool("ayuda_turnits","Responder cómo usar una función de Turnits con la base de ayuda verificada, sin ejecutar acciones.",{tema:{type:"string",minLength:1,maxLength:300}},["tema"]),
];

const result=(kind,title,lines)=>({kind,title,lines});
const read=(title,...lines)=>result("read",title,lines);
const clarify=(title,...lines)=>result("clarify",title,lines);
const unsupported=(title,...lines)=>result("unsupported",title,lines);
const notAuthorized=()=>unsupported("Acceso restringido","Esta consulta está disponible solo para el titular del negocio.");
const invalid=()=>clarify("Necesito un dato válido","Revisá los datos de la consulta y decime qué querés ver.");
const failure=()=>clarify("No pude consultar los datos","Probá de nuevo en un momento. No voy a mostrar cifras o resultados sin verificarlos.");
const safe=(value,max=100)=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,"[correo omitido]").replace(/(?:\+?\d[\d ().-]{6,}\d)/g,"[número omitido]").replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,"[identificador omitido]").replace(/\s+/g," ").trim().slice(0,max):"";
const norm=value=>safe(value,300).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const isActive=v=>v===true||v==="true";
const validName=v=>typeof v==="string"&&v.trim().length>=1&&v.length<=100&&!/[\u0000-\u001f\u007f-\u009f]/.test(v);
const validClient=v=>typeof v==="string"&&v.trim().length>=2&&v.length<=80&&/^[\p{L} '\u2019-]+$/u.test(v.trim());
const validDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!v.startsWith("0000-")&&
 Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const validMonth=v=>typeof v==="string"&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(v)&&!v.startsWith("0000-");
const isoDay=(now,timezone)=>new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
const span=(a,b)=>(Date.parse(a+"T00:00:00Z")-Date.parse(b+"T00:00:00Z"))/86400000;
const monthIndex=v=>Number(v.slice(0,4))*12+Number(v.slice(5,7))-1;
const amount=v=>v!==null&&v!==undefined&&(typeof v==="number"||typeof v==="string"&&v.trim()!=="")&&Number.isFinite(Number(v))?Number(v):null;
const money=v=>amount(v)===null?"No disponible":new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",minimumFractionDigits:0,maximumFractionDigits:2}).format(Number(v))+" ARS";
const count=v=>amount(v)!==null&&Number.isSafeInteger(Number(v))&&Number(v)>=0?String(v):"No disponible";
const clock=v=>typeof v==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(v)?v.slice(0,5):null;
const labelService=s=>safe(s.nombre)||"Servicio sin nombre";
const labelMember=m=>[safe(m?.nombre),safe(m?.apellido)].filter(Boolean).join(" ")||"Profesional sin nombre";
const serviceStatus=s=>isActive(s.activo)?"Activo":"Inactivo";
const serviceDuration=s=>s.duracion_variable?"Duración variable":Number.isSafeInteger(Number(s.duracion))&&Number(s.duracion)>0?`${s.duracion} min`:"Duración no disponible";
const statusLabels={confirmado:"Confirmado",pendiente:"Pendiente",completado:"Finalizado",cancelado:"Cancelado",no_asistio:"Ausente"};
const labelStatus=t=>t.ausente===true?"Ausente":Object.hasOwn(statusLabels,t.estado)?statusLabels[t.estado]:"Estado no disponible";
const labelBooking=t=>[
 validDate(t.fecha)?t.fecha:null,clock(t.hora),[safe(t.nombre),safe(t.apellido)].filter(Boolean).join(" ")||"Sin nombre",
 safe(t.servicio_nombre)||"Sin servicio",safe(t.equipo_nombre)||"Sin profesional asignado",labelStatus(t)
].filter(Boolean).join(" · ");

async function rows(query,limit=MAX_ROWS){
 const {data,error}=await query.limit(limit+1);
 if(error||!Array.isArray(data))throw Error("Read query failed");
 return {data:data.slice(0,limit),more:data.length>limit};
}
async function catalog(db,slug,limit=MAX_ROWS){
 return rows(db.from("servicios").select("id,nombre,precio,duracion,duracion_variable,capacidad,activo,owner_equipo_id")
  .eq("slug",slug).order("orden",{ascending:true}).order("id",{ascending:true}),limit);
}
async function members(db,slug,limit=MAX_ROWS){
 return rows(db.from("equipo").select("id,nombre,apellido,es_dueño,activo,puede_recibir_pagos_personales,metodo_pago,porcentaje_sena,agenda_sin_pagos")
  .eq("slug",slug).order("es_dueño",{ascending:false}).order("id",{ascending:true}),limit);
}
async function single(query){
 const {data,error}=await query.maybeSingle();
 if(error)throw Error("Read query failed");
 return data||null;
}
const matching=(items,query,label)=>{
 const n=norm(query);
 if(!n)return [];
 const exact=items.filter(x=>norm(label(x))===n);
 return exact.length?exact:items.filter(x=>norm(label(x)).includes(n));
};
const shortlist=(values,format)=>[...new Set(values.slice(0,6).map(format))];
async function resolveService(db,slug,nombre,{activeOnly=false,profesional=null}={}){
 const all=await catalog(db,slug);
 if(all.more)return {response:clarify("Catálogo extenso","No pude verificar todas las coincidencias. Buscá el servicio en el panel de Servicios.")};
 let options=matching(all.data,nombre,labelService);
 if(profesional)options=options.filter(s=>!s.owner_equipo_id||s.owner_equipo_id===profesional.id);
 if(!options.length)return {response:clarify("Servicio no encontrado","No encontré ese nombre en el catálogo. Indicame el nombre exacto.")};
 if(options.length>1){
   const team=await members(db,slug);
   const names=new Map(team.data.map(m=>[m.id,labelMember(m)]));
   return {response:clarify("Hay más de un servicio con ese nombre",...shortlist(options,s=>`${labelService(s)} · ${s.owner_equipo_id?names.get(s.owner_equipo_id)||"Servicio personal":"Catálogo general"}`),"Indicame cuál de estos servicios.")};
 }
 const servicio=options[0];
 if(activeOnly&&!isActive(servicio.activo))return {response:clarify("Servicio inactivo",`${labelService(servicio)} está inactivo en el catálogo.`)};
 return {servicio};
}
async function resolveMember(db,slug,nombre,{activeOnly=true}={}){
 const all=await members(db,slug);
 if(all.more)return {response:clarify("Equipo extenso","No pude verificar todas las coincidencias. Elegí el profesional desde el panel de Equipo.")};
 const options=matching(all.data,nombre,labelMember);
 if(!options.length)return {response:clarify("Profesional no encontrado","Indicame el nombre exacto del profesional.")};
 if(options.length>1)return {response:clarify("Hay más de un profesional",...shortlist(options,labelMember),"Indicame nombre y apellido.")};
 if(activeOnly&&!isActive(options[0].activo))return {response:clarify("Profesional inactivo",`${labelMember(options[0])} no está activo.`)};
 return {member:options[0]};
}
async function memberById(db,slug,id){
 return single(db.from("equipo").select("id,nombre,apellido,es_dueño,activo,puede_recibir_pagos_personales,metodo_pago,porcentaje_sena,agenda_sin_pagos").eq("slug",slug).eq("id",id));
}

const allowed=Object.fromEntries(OTTURN_READ_TOOLS.map(t=>[t.function.name,t.function.parameters]));
function validate(name,args,today){
 const params=allowed[name];
 if(!params||args===null||typeof args!=="object"||Array.isArray(args))return false;
 const keys=Object.keys(args);
 if(keys.some(k=>!Object.hasOwn(params.properties,k))||params.required.some(k=>!Object.hasOwn(args,k)))return false;
 for(const [key,value] of Object.entries(args)){
   if(key==="fecha"){
     if(!validDate(value)||Math.abs(span(value,today))>366||name==="buscar_huecos"&&span(value,today)<0)return false;
   }else if(key==="mes"){
     if(!validMonth(value)||monthIndex(value)>monthIndex(today.slice(0,7))||monthIndex(today.slice(0,7))-monthIndex(value)>36)return false;
   }else if(key==="metrica"){if(!financeMetrics.includes(value))return false;}
   else if(key==="franja"){if(!["mañana","tarde","noche"].includes(value))return false;}
   else if(key==="cliente"){if(!validClient(value))return false;}
   else if(key==="tema"){if(typeof value!=="string"||!value.trim()||value.length>300||/[\u0000-\u001f\u007f-\u009f]/.test(value))return false;}
   else if(!validName(value))return false;
 }
 return true;
}

async function serviceRead(db,slug,args){
 if(args.nombre===undefined){
   const list=await catalog(db,slug,MAX_DISPLAY);
   if(!list.data.length)return read("Servicios","Todavía no hay servicios registrados.");
   return read("Servicios registrados",...list.data.map(s=>`${labelService(s)} · ${money(s.precio)} · ${serviceDuration(s)} · ${serviceStatus(s)}`),...(list.more?["Hay más servicios; consultame por un nombre específico."]:[]));
 }
 const {servicio,response}=await resolveService(db,slug,args.nombre);
 if(response)return response;
 const details=[`Precio base: ${money(servicio.precio)}`,`Duración: ${serviceDuration(servicio)}`,`Estado: ${serviceStatus(servicio)}`];
 if(Number.isSafeInteger(Number(servicio.capacidad))&&Number(servicio.capacidad)>0)details.push(`Capacidad configurada: ${servicio.capacidad}`);
 if(servicio.owner_equipo_id){
   const m=await memberById(db,slug,servicio.owner_equipo_id);
   details.push(m?`Servicio de ${labelMember(m)}`:"Servicio personal de un profesional.");
 }else details.push("Precio base del catálogo; puede variar por profesional.");
 return read(labelService(servicio),...details);
}

async function agendaRead(db,slug,fecha){
 const r=await rows(db.from("turnos").select("nombre,apellido,fecha,hora,estado,ausente,servicio_nombre,equipo_nombre")
  .eq("slug",slug).eq("fecha",fecha).order("hora",{ascending:true}).order("id",{ascending:true}),MAX_DISPLAY);
 if(!r.data.length)return read(`Agenda · ${fecha}`,"No hay turnos registrados para ese día.");
 return read(`Agenda · ${fecha}`,...r.data.map(labelBooking),...(r.more?["Hay más turnos para ese día; abrí Agenda para verlos todos."]:[]));
}
async function clientRead(req,args,findOtturnBookings){
 if(typeof findOtturnBookings!=="function")return unsupported("Consulta no disponible","Buscá el cliente desde Agenda.");
 const r=await findOtturnBookings(req,args.cliente.trim());
 if(!r||!Array.isArray(r.turnos))throw Error("Booking lookup failed");
 if(!r.turnos.length){
   if(r.busquedaIncompleta)return clarify("Búsqueda limitada","No pude completar la búsqueda sin revisar demasiados turnos. Consultá Agenda o indicame más datos.");
   if(r.turnoNoVigente)return read("Turno no vigente",`${validDate(r.turnoNoVigente.fecha)?r.turnoNoVigente.fecha:""} · ${clock(r.turnoNoVigente.hora)||"Hora no disponible"} · ${labelStatus(r.turnoNoVigente)}`,"No encontré turnos vigentes para ese nombre.");
   return read("Búsqueda de turnos","No encontré turnos vigentes ni recientes para ese nombre.");
 }
 const names=new Set(r.turnos.slice(0,MAX_DISPLAY).map(t=>norm([t.nombre,t.apellido].filter(Boolean).join(" "))).filter(Boolean));
 const lines=r.turnos.slice(0,MAX_DISPLAY).map(labelBooking);
 if(r.busquedaIncompleta)lines.push("La búsqueda quedó limitada; podrían existir otros turnos. Consultá Agenda.");
 else if(r.hayMas||r.turnos.length>MAX_DISPLAY)lines.push("Hay más coincidencias. Indicame el nombre completo o consultá Agenda.");
 if(names.size>1)return clarify("Hay coincidencias con distintos nombres",...lines,"Indicame el nombre y apellido del cliente.");
 return read("Turnos encontrados",...lines);
}

async function professionalRead(db,slug){
 const r=await members(db,slug,MAX_DISPLAY);
 if(!r.data.length)return read("Profesionales","Todavía no hay profesionales registrados.");
 return read("Profesionales",...r.data.map(m=>`${labelMember(m)} · ${m.es_dueño?"Titular":"Integrante"} · ${isActive(m.activo)?"Activo":"Inactivo"}`),...(r.more?["Hay más integrantes en la sección Equipo."]:[]));
}

async function resolvedServiceAndMember(db,slug,args){
 let member=null;
 if(args.profesional&&norm(args.profesional)!=="cualquiera"){
   const result=await resolveMember(db,slug,args.profesional);
   if(result.response)return result;
   member=result.member;
 }
 const selected=await resolveService(db,slug,args.servicio,{activeOnly:true,profesional:member});
 if(selected.response)return selected;
 const {servicio}=selected;
 if(servicio.owner_equipo_id){
   if(member&&member.id!==servicio.owner_equipo_id)return {response:clarify("Servicio no disponible","El servicio pertenece a otro profesional.")};
   if(!member)member=await memberById(db,slug,servicio.owner_equipo_id);
   if(!member||!isActive(member.activo))return {response:clarify("Profesional no disponible","Ese servicio pertenece a un profesional no disponible.")};
 }
 return {servicio,member};
}
async function depositRead(db,slug,args){
 const {servicio,member,response}=await resolvedServiceAndMember(db,slug,args);
 if(response)return response;
 const user=await single(db.from("usuarios").select("plan,modo_agenda,metodo_pago,porcentaje_sena,agenda_sin_pagos").eq("slug",slug));
 if(!user)throw Error("Missing business config");
 let price=amount(servicio.precio),mode=user.metodo_pago,percent=user.porcentaje_sena,paused=user.agenda_sin_pagos===true;
 if(member){
   if(member.puede_recibir_pagos_personales===true){
     mode=member.metodo_pago??mode;percent=member.porcentaje_sena??percent;
     paused=paused||member.agenda_sin_pagos===true;
   }
   const variant=await single(db.from("servicio_equipo").select("precio_override").eq("servicio_id",servicio.id).eq("equipo_id",member.id));
   if(!variant&&!member.es_dueño)return clarify("Servicio no asignado",`${labelMember(member)} no ofrece ese servicio.`);
   if(variant?.precio_override!=null)price=amount(variant.precio_override);
 }
 const title=`Seña · ${labelService(servicio)}${member?" · "+labelMember(member):""}`;
 if(user.modo_agenda==="presupuesto")return read(title,"El importe depende del presupuesto aprobado. No puedo calcular una seña fija desde el catálogo.");
 if(!planTieneFuncionesPremium(user.plan)){paused=false;if(!mode||mode==="none")mode="total";}
 if(paused)return read(title,"La agenda está configurada sin cobros; no se solicita una seña en la reserva.");
 if(price===null||price<=0)return read(title,"El servicio no tiene un precio válido para calcular la seña.");
 const priceCents=Math.round(price*100);
 if(mode==="sena"){
   const p=Math.max(20,Math.min(100,Math.round(Number(percent)||30)));
   return read(title,`Seña configurada: ${p}%`,`Importe: ${money(Math.round(priceCents*p/100)/100)}`,`Total del servicio: ${money(priceCents/100)}`,...(!member?["Consulta de la configuración general; puede variar por profesional."]:[]));
 }
 if(mode==="total")return read(title,`Cobro total configurado: ${money(priceCents/100)}`,"No hay seña parcial configurada.");
 return read(title,"No hay una seña configurada para este servicio.",...(mode==="none"||!mode?["Modo de cobro: sin pago previo."]:[]));
}

function intervalText(pair){
 if(!Array.isArray(pair)||pair.length!==2)return null;
 const from=clock(pair[0]),to=clock(pair[1]);
 return from&&to&&from<to?`${from}–${to}`:null;
}
function dayText(config){
 if(!config||typeof config!=="object")return "Sin horario configurado";
 if(config.activo===false)return "Cerrado";
 if(config.activo!==true)return "Sin horario válido";
 const jornada=intervalText(config.jornada);
 if(!jornada)return "Horario no disponible";
 const descanso=intervalText(config.descanso);
 return descanso?`${jornada} · Descanso ${descanso}`:jornada;
}
async function scheduleRead(db,slug,fecha){
 const user=await single(db.from("usuarios").select("horarios,excepciones").eq("slug",slug));
 if(!user)throw Error("Missing business config");
 if(fecha){
   const exception=Array.isArray(user.excepciones)?user.excepciones.find(x=>typeof x==="string"?x===fecha:x?.fecha===fecha):null;
   if(user.excepciones!=null&&!Array.isArray(user.excepciones))return clarify("Horario no verificable","No pude verificar las excepciones de esa fecha. Revisá Horarios.");
   const title=`Horario general · ${fecha}`;
   if(typeof exception==="string"||exception?.type==="block")return read(title,"Cerrado por excepción laboral.");
   if(exception?.type==="custom"){
     const slots=Array.isArray(exception.slots)?exception.slots.map(intervalText):[];
     return slots.length&&slots.every(Boolean)?read(title,`Excepción: ${slots.join(" · ")}`,"Este horario no indica los cupos libres."):clarify(title,"La excepción no tiene intervalos verificables.");
   }
   const day=dayNames[new Date(fecha+"T12:00:00Z").getUTCDay()];
   return read(title,`${day[0].toUpperCase()+day.slice(1)}: ${dayText(user.horarios?.[day])}`,"Este es el horario general, no la disponibilidad de turnos.");
 }
 return read("Horario general semanal",...dayNames.slice(1).concat(dayNames[0]).map(day=>`${day[0].toUpperCase()+day.slice(1)}: ${dayText(user.horarios?.[day])}`),"Puede haber excepciones por fecha y horarios propios de profesionales.");
}

async function availabilityRead(req,db,slug,args,findOtturnAvailability){
 if(typeof findOtturnAvailability!=="function")return unsupported("Disponibilidad no disponible","Consultá Agenda para ver los huecos reales.");
 const {servicio,member,response}=await resolvedServiceAndMember(db,slug,args);
 if(response)return response;
 let equipoId=member?.id||"cualquiera";
 if(!member){
   const team=await members(db,slug);
   if(!team.data.some(m=>isActive(m.activo)))equipoId="";
 }
 const r=await findOtturnAvailability(req,{fecha:args.fecha,servicio_id:servicio.id,equipo_id:equipoId});
 if(!r||r.error||!Array.isArray(r.slots))throw Error("Availability lookup failed");
 const title=`Huecos · ${labelService(servicio)} · ${args.fecha}${member?" · "+labelMember(member):""}`;
 if(r.suspendido)return read(title,"La agenda está pausada; no se pueden ofrecer huecos.");
 const franja=h=>{const hour=Number(h.slice(0,2));return hour<12?"mañana":hour<19?"tarde":"noche";};
 const slots=[...new Set(r.slots.filter(s=>clock(s.hora)&&Number(s.disponibles)>0&&!s.lleno)
    .map(s=>clock(s.hora)).filter(h=>!args.franja||franja(h)===args.franja))].sort();
 if(!slots.length)return read(title,`No encontré huecos disponibles${args.franja?" en esa franja":""}.`);
 return read(title,slots.slice(0,MAX_DISPLAY).join(" · "),...(slots.length>MAX_DISPLAY?["Hay más horarios; abrí Agenda para verlos."]:[]),"Disponibilidad consultada ahora; puede cambiar antes de confirmar una reserva.");
}

async function financeRead(req,args,today,findOtturnFinance){
 if(typeof findOtturnFinance!=="function")return unsupported("Finanzas no disponibles","Consultá Finanzas para ver tus datos reales.");
 const mes=args.mes||today.slice(0,7);
 const r=await findOtturnFinance(req,{mes});
 if(!r||!r.summary||typeof r.summary!=="object"||Array.isArray(r.summary)||r.error||
    (r.periodo!=null&&r.periodo!==mes))throw Error("Finance lookup failed");
 const values=r.summary;const spec={
  ingresosBrutos:["Ingresos brutos",money],ingresosNetos:["Ingresos netos",money],
  gastosTotales:["Gastos totales",money],balance:["Balance",money],ticket:["Ticket promedio",money],
  turnosAtendidos:["Turnos atendidos",count],cantidadTurnos:["Turnos registrados",count],
 };
 const keys=args.metrica&&args.metrica!=="resumen"?[args.metrica]:Object.keys(spec);
 return read(`Finanzas del mes · ${mes}`,...keys.map(k=>`${spec[k][0]}: ${spec[k][1](values[k])}`),"Datos calculados del apartado Finanzas; no equivalen al efectivo disponible en Caja.");
}

function helpRead(tema){
 const faq=findOtturnFaq(tema);
 if(faq)return result(faq.supported?"read":"unsupported","Ayuda Turnits",[faq.answer]);
 const aliases={"cierre de caja":"como cierro caja","mercado pago":"como conecto mercado pago","vincular mercado pago":"como conecto mercado pago","compartir agenda":"como comparto mi agenda","agregar servicio":"como agrego un servicio","registrar gastos":"como registro gastos","membresias":"como gestiono membresias"};
 const key=aliases[norm(tema)],match=key&&OTturnKnowledge.find(x=>x.question===key);
 if(match)return result(match.supported?"read":"unsupported","Ayuda Turnits",[match.answer]);
 const guidance=findPanelGuidance(tema);
 if(guidance?.reply)return read("Ayuda Turnits",guidance.reply);
 return clarify("Ayuda Turnits","No encontré una respuesta verificada para ese tema. Decime qué función del panel querés usar.");
}

export async function executeOtturnRead({name,args={},req,db,findOtturnBookings,findOtturnAvailability,findOtturnFinance,now=Date.now(),timezone=TZ}={}){
 if(req?.auth?.rol!=="owner"||typeof req.auth.slug!=="string"||!req.auth.slug||!req.auth.negocioId||req.empleado||req.sucursalAdmin)return notAuthorized();
 if(!Object.hasOwn(allowed,name))return unsupported("Consulta no disponible","Esa consulta todavía no está habilitada en Otturn.");
 try{
   const today=isoDay(new Date(now),timezone||TZ);
   if(!validate(name,args,today))return invalid();
   const slug=req.auth.slug;
   switch(name){
    case "listar_servicios":case "consultar_servicio":return await serviceRead(db,slug,args);
    case "consultar_agenda":return await agendaRead(db,slug,args.fecha);
    case "buscar_turnos":return await clientRead(req,args,findOtturnBookings);
    case "listar_profesionales":return await professionalRead(db,slug);
    case "consultar_sena":return await depositRead(db,slug,args);
    case "consultar_horarios":return await scheduleRead(db,slug,args.fecha);
    case "buscar_huecos":return await availabilityRead(req,db,slug,args,findOtturnAvailability);
    case "consultar_finanzas":return await financeRead(req,args,today,findOtturnFinance);
    case "ayuda_turnits":return helpRead(args.tema);
   }
   return unsupported("Consulta no disponible","Esa consulta todavía no está habilitada.");
 }catch{return failure();}
}
