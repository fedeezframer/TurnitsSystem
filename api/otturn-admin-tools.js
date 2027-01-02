import { createHash } from "node:crypto";
import { identificarTurnos } from "./customer-model.js";
import { planTieneFuncionesPremium, diasHastaVencer } from "./plan-access.js";

const TZ="America/Argentina/Buenos_Aires", MAX=300, UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAYS=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const CHANNELS=["email","whatsapp","ambos"],REST=["conservar","sin_descanso","establecer"];
const nameArg={type:"string",minLength:1,maxLength:80},dateArg={type:"string",pattern:"^\\d{4}-\\d{2}-\\d{2}$"},timeArg={type:"string",pattern:"^(?:[01]\\d|2[0-3]):[0-5]\\d$"};
const tool=(name,description,properties,required)=>({type:"function",function:{name,description,parameters:{type:"object",properties,required,additionalProperties:false}}});
export const OTTURN_ADMIN_TOOLS=[
 tool("bloquear_dia","Preparar cierre del negocio para una fecha exacta. No cancela reservas existentes.",{fecha:dateArg},["fecha"]),
 tool("desbloquear_dia","Preparar eliminación de un bloqueo completo de fecha. No elimina horarios personalizados.",{fecha:dateArg},["fecha"]),
 tool("bloquear_franja","Preparar bloqueo parcial de una fecha; conserva los demás intervalos.",{fecha:dateArg,inicio:timeArg,fin:timeArg},["fecha","inicio","fin"]),
 tool("cambiar_horario_semanal","Preparar cambio recurrente de un solo día semanal. Para activar, indicar inicio y fin; conservar el descanso salvo pedido explícito.",{dia:{type:"string",enum:DAYS},activo:{type:"boolean"},inicio:timeArg,fin:timeArg,descanso:{type:"string",enum:REST},descanso_inicio:timeArg,descanso_fin:timeArg},["dia","activo"]),
 tool("pausar_profesional","Preparar pausa de un profesional (no titular); no elimina ni cancela turnos.",{profesional:nameArg},["profesional"]),
 tool("activar_profesional","Preparar reactivación de un profesional.",{profesional:nameArg},["profesional"]),
 tool("renombrar_profesional","Preparar modificación del nombre visible de un profesional. Si no se indica apellido, conservarlo.",{profesional:nameArg,nombre:nameArg,apellido:nameArg},["profesional","nombre"]),
 tool("crear_colaborador","Preparar alta de colaborador sin acceso, invitación, email ni permisos adicionales.",{nombre:nameArg,apellido:nameArg},["nombre"]),
 tool("agregar_lista_espera","Preparar inscripción de un cliente existente para fecha y servicio exactos, con canal explícito. No envía mensajes ahora.",{cliente:nameArg,fecha:dateArg,servicio:nameArg,canal:{type:"string",enum:CHANNELS}},["cliente","fecha","servicio","canal"]),
 tool("quitar_lista_espera","Preparar eliminación de una única entrada pendiente de un cliente y fecha; servicio opcional para desambiguar.",{cliente:nameArg,fecha:dateArg,servicio:nameArg},["cliente","fecha"]),
];
const schemas=Object.fromEntries(OTTURN_ADMIN_TOOLS.map(x=>[x.function.name,x.function.parameters]));
const draft=(title,...lines)=>({kind:"draft",title,lines});
const clarify=(title,...lines)=>({result:{kind:"clarify",title,lines}});
const unsupported=(title,...lines)=>({result:{kind:"unsupported",title,lines}});
const forbidden=()=>unsupported("Acceso restringido","Disponible solamente para el titular del negocio.");
const failure=()=>clarify("No pude verificar los datos","Probá de nuevo en un momento; no preparé ningún cambio.");
const safe=v=>typeof v==="string"?v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,"[correo omitido]").replace(/(?:\+?\d[\d ().-]{6,}\d)/g,"[número omitido]").replace(/\s+/g," ").trim().slice(0,100):"";
const norm=v=>safe(v).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const person=m=>[safe(m.nombre),safe(m.apellido)].filter(Boolean).join(" ")||"Sin nombre";
const active=v=>v===true||v==="true";
const dateValid=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!v.startsWith("0000-")&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const clock=v=>typeof v==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const nameValid=v=>typeof v==="string"&&v.length<=80&&v.trim().length>=1&&!/[\u0000-\u001f\u007f-\u009f]/.test(v)&&!UUID.test(v);
const anchor=(now,timezone)=>new Intl.DateTimeFormat("sv-SE",{timeZone:timezone||TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now));
const span=(a,b)=>(Date.parse(a+"T00:00:00Z")-Date.parse(b+"T00:00:00Z"))/86400000;
const diaFecha=fecha=>DAYS[new Date(fecha+"T12:00:00Z").getUTCDay()];
const toMin=h=>Number(h.slice(0,2))*60+Number(h.slice(3,5));
const fromMin=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const equal=(a,b)=>canonical(a)===canonical(b);
const digest=v=>createHash("sha256").update(canonical(v)).digest("hex");
const authOK=req=>req?.auth?.rol==="owner"&&typeof req.auth.slug==="string"&&req.auth.slug&&UUID.test(String(req.auth.negocioId))&&!req.empleado&&!req.sucursalAdmin;

function cleanArgs(name,args,today){
 const schema=schemas[name];
 if(!Object.hasOwn(schemas,name)||!args||typeof args!=="object"||Array.isArray(args))return null;
 if(Object.keys(args).some(k=>!Object.hasOwn(schema.properties,k))||schema.required.some(k=>!Object.hasOwn(args,k)))return null;
 const out={};
 for(const [k,v] of Object.entries(args)){
  if(k==="fecha"){if(!dateValid(v)||span(v,today)<0||span(v,today)>366)return null;out[k]=v;}
  else if(k==="dia"){if(!DAYS.includes(v))return null;out[k]=v;}
  else if(k==="activo"){if(typeof v!=="boolean")return null;out[k]=v;}
  else if(k==="canal"){if(!CHANNELS.includes(v))return null;out[k]=v;}
  else if(k==="descanso"){if(!REST.includes(v))return null;out[k]=v;}
  else if(["inicio","fin","descanso_inicio","descanso_fin"].includes(k)){if(!clock(v))return null;out[k]=v;}
  else {if(!nameValid(v))return null;out[k]=v.trim();}
 }
 return out;
}
async function single(q){const {data,error}=await q.maybeSingle();if(error)throw Error("query failed");return data||null;}
async function rows(q,limit=MAX){const {data,error}=await q.limit(limit+1);if(error||!Array.isArray(data))throw Error("query failed");return {data:data.slice(0,limit),more:data.length>limit};}
const biz=(db,slug)=>single(db.from("usuarios").select("id,activo,plan,estado_suscripcion,fecha_vencimiento,horarios,excepciones").eq("slug",slug));
function validBusiness(user,now){
 if(!user||!active(user.activo)||user.estado_suscripcion==="suspendido")return false;
 if(user.fecha_vencimiento){const remaining=diasHastaVencer(String(user.fecha_vencimiento),new Date(now).getTime());if(remaining===null||remaining<=0)return false;}
 return true;
}
function match(items,value,label){
 const n=norm(value),exact=items.filter(x=>norm(label(x))===n);
 return exact.length?exact:items.filter(x=>norm(label(x)).includes(n));
}
async function team(db,slug){
 return rows(db.from("equipo").select("id,nombre,apellido,activo,es_dueño,rol").eq("slug",slug).order("id"));
}
async function catalog(db,slug){
 return rows(db.from("servicios").select("id,nombre,activo,owner_equipo_id").eq("slug",slug).order("id"));
}
async function memberByName(db,slug,nombre){
 const all=await team(db,slug);
 if(all.more)return clarify("Equipo extenso","No pude verificar todas las coincidencias. Elegí desde Equipo.");
 const found=match(all.data,nombre,person);
 if(found.length!==1)return clarify("Profesional no identificado",found.length?"Hay varios profesionales con ese nombre. Indicame nombre y apellido.":"No encontré ese profesional.");
 return {member:found[0]};
}
async function serviceByName(db,slug,nombre,onlyActive){
 const list=await catalog(db,slug);
 if(list.more)return clarify("Catálogo extenso","No pude verificar todas las coincidencias. Elegí desde Servicios.");
 const found=match(list.data,nombre,s=>safe(s.nombre));
 if(found.length!==1)return clarify("Servicio no identificado",found.length?"Hay varios servicios con ese nombre. Elegí el servicio exacto desde Servicios.":"No encontré ese servicio.");
 if(onlyActive&&!active(found[0].activo))return clarify("Servicio inactivo","Ese servicio está inactivo.");
 return {service:found[0]};
}
function daySnapshot(user,dia,fecha){
 if(user.horarios!=null&&(typeof user.horarios!=="object"||Array.isArray(user.horarios)))return null;
 const day=user.horarios?.[dia]??null;
 if(!fecha)return {horarioDia:day};
 if(user.excepciones!=null&&!Array.isArray(user.excepciones))return null;
 const exceptions=(user.excepciones||[]).filter(x=>typeof x==="string"?x===fecha:x?.fecha===fecha);
 return {horarioDia:day,excepcionesDia:exceptions};
}
function action(name,args,payload,expected,title,lines,contacto){
 return {result:draft(title,...lines),proposal:{name,payload:{...payload,argumentos:args},expected},...(contacto?{contacto}:{})};
}
function validConfig(validators,user){
 return typeof validators.validarHorarios==="function"&&typeof validators.validarExcepciones==="function"&&validators.validarHorarios(user.horarios??{})&&validators.validarExcepciones(user.excepciones??[]);
}
function describeIntervals(r){
 return Array.isArray(r)&&r.length?r.map(([i,f])=>`${fromMin(i)}–${fromMin(f)}`).join(" · "):"Cerrado";
}
async function schedulePrepare(name,args,user,validators){
 if(!validConfig(validators,user))return clarify("Horario no verificable","Revisá la configuración de Horarios antes de preparar cambios.");
 const dia=name==="cambiar_horario_semanal"?args.dia:diaFecha(args.fecha);
 const snapshot=daySnapshot(user,dia,args.fecha);
 if(!snapshot||snapshot.excepcionesDia?.length>1)return clarify("Horario ambiguo","Hay excepciones duplicadas o configuración no verificable. Revisá Horarios.");
 if(name==="cambiar_horario_semanal"){
   const before=snapshot.horarioDia;
   if(!args.activo&&["inicio","fin","descanso","descanso_inicio","descanso_fin"].some(k=>args[k]!==undefined))
     return clarify("Horario semanal","Para cerrar el día no hace falta indicar intervalos.");
   let next={...(before||{}),activo:args.activo};
   if(args.activo){
     if(!args.inicio||!args.fin||args.inicio>=args.fin)return clarify("Horario semanal","Indicame inicio y fin, con el fin después del inicio.");
     next.jornada=[args.inicio,args.fin];
     const rest=args.descanso||"conservar";
     if(rest==="establecer"){
       if(!args.descanso_inicio||!args.descanso_fin||args.descanso_inicio>=args.descanso_fin||args.descanso_inicio<args.inicio||args.descanso_fin>args.fin)
         return clarify("Descanso inválido","Indicame un descanso válido que esté dentro de la jornada.");
       next.descanso=[args.descanso_inicio,args.descanso_fin];
     }else if(args.descanso_inicio||args.descanso_fin)return clarify("Descanso","Indicá si querés establecer un nuevo descanso.");
     else if(rest==="sin_descanso")next.descanso=[null,null];
     else if(Array.isArray(next.descanso)&&next.descanso.some(v=>v!=null)&&(!next.descanso.every(clock)||next.descanso[0]>=next.descanso[1]||next.descanso[0]<args.inicio||next.descanso[1]>args.fin))
       return clarify("Descanso anterior no cabe","El horario nuevo no permite conservar el descanso anterior. Indicá si lo quitamos o cuál será el nuevo.");
   }
   const updated={...(user.horarios||{}),[dia]:next};
   if(!validators.validarHorarios(updated))return clarify("Horario inválido","No pude validar el nuevo horario.");
   if(equal(before,next))return clarify("Sin cambios","Ese horario ya está configurado.");
   return action(name,args,{dia,nuevoHorario:next},snapshot,"Cambiar horario semanal",[
     `${dia}: ${args.activo?`${args.inicio}–${args.fin}`:"Cerrado"}`,args.activo?`Descanso: ${Array.isArray(next.descanso)&&next.descanso.every(clock)?next.descanso.join("–"):"Sin descanso"}`:"Se conserva la configuración anterior para una futura reapertura.",
     "Este cambio es recurrente; las excepciones y los turnos ya reservados no se eliminan."]);
 }
 const previous=snapshot.excepcionesDia[0],block=typeof previous==="string"||previous?.type==="block";
 let next=null;
 if(name==="bloquear_dia"){
   if(block)return clarify("Sin cambios","Ese día ya está bloqueado.");
   next={fecha:args.fecha,type:"block"};
 }else if(name==="desbloquear_dia"){
   if(!block)return clarify("No hay bloqueo completo",previous?"Ese día tiene un horario personalizado. No lo voy a borrar sin una instrucción exacta.":"Ese día no tiene un bloqueo por excepción.");
 }else{
   if(args.inicio>=args.fin)return clarify("Franja inválida","La hora de fin debe ser posterior al inicio.");
   if(typeof validators.obtenerIntervalosDia!=="function")return failure();
   const current=validators.obtenerIntervalosDia(user.horarios,user.excepciones,args.fecha);
   if(!Array.isArray(current)||!current.length)return clarify("Día cerrado","No encontré una franja laboral abierta para bloquear.");
   if(current.some(x=>!Array.isArray(x)||x.length!==2||!x.every(Number.isInteger)||x[0]<0||x[1]>1439||x[0]>=x[1]))return failure();
   const start=toMin(args.inicio),end=toMin(args.fin);
   const reduced=current.flatMap(([a,b])=>b<=start||a>=end?[[a,b]]:[...(a<start?[[a,start]]:[]),...(b>end?[[end,b]]:[])]);
   if(equal(current,reduced))return clarify("Sin cambios","Esa franja ya está fuera del horario laboral.");
   next=reduced.length?{...(typeof previous==="object"?previous:{}),fecha:args.fecha,type:"custom",slots:reduced.map(([a,b])=>[fromMin(a),fromMin(b)])}:{fecha:args.fecha,type:"block"};
 }
 const updated=(user.excepciones||[]).filter(x=>(typeof x==="string"?x:x?.fecha)!==args.fecha);
 if(next)updated.push(next);
 if(!validators.validarExcepciones(updated))return failure();
 const title=name==="bloquear_dia"?"Bloquear día":name==="desbloquear_dia"?"Desbloquear día":"Bloquear franja";
 const intervals=typeof validators.obtenerIntervalosDia==="function"?validators.obtenerIntervalosDia(user.horarios,updated,args.fecha):null;
 return action(name,args,{fecha:args.fecha,dia,nuevaExcepcion:next},snapshot,title,[
   `Fecha: ${args.fecha}`,...(name==="bloquear_franja"?[`Franja: ${args.inicio}–${args.fin}`]:[]),
   name==="bloquear_dia"?"Quedará cerrado por excepción.":name==="desbloquear_dia"?"Se elimina el bloqueo y vuelve a regir el horario semanal.":`Horario resultante: ${describeIntervals(intervals)}`,
   ...(name==="bloquear_dia"&&previous?.type==="custom"?["Reemplaza el horario personalizado de ese día."]:[]),
   "No se cancelan los turnos ya reservados."]);
}

async function professionalPrepare(name,args,user,db,slug){
 const found=await memberByName(db,slug,args.profesional);if(found.result)return found;
 const m=found.member,expected={nombre:m.nombre??null,apellido:m.apellido??null,activo:m.activo??null,"es_dueño":m.es_dueño??null};
 if(name==="renombrar_profesional"){
   const nuevoApellido=args.apellido??m.apellido??null;
   if(m.nombre===args.nombre&&m.apellido===nuevoApellido)return clarify("Sin cambios","El profesional ya tiene ese nombre.");
   return action(name,args,{id:m.id,nombre:args.nombre,apellido:nuevoApellido},expected,"Renombrar profesional",[`De ${person(m)} a ${[safe(args.nombre),safe(nuevoApellido)].filter(Boolean).join(" ")}`,"Solo cambia el nombre visible del integrante; no sus permisos ni acceso."]);
 }
 if(m.es_dueño===true)return clarify("Titular protegido","No se puede pausar ni cambiar el estado del titular.");
 const desired=name==="activar_profesional";
 if(active(m.activo)===desired)return clarify("Sin cambios",`${person(m)} ya está ${desired?"activo":"pausado"}.`);
 return action(name,args,{id:m.id},expected,desired?"Activar profesional":"Pausar profesional",[
  person(m),desired?"Volverá a estar activo con sus permisos actuales.":"Dejará de estar disponible para nuevas reservas y no podrá acceder mientras esté pausado.",
  "No se eliminan ni cancelan las reservas existentes."]);
}
async function collaboratorPrepare(args,user,db,slug){
 if(!planTieneFuncionesPremium(user.plan))return unsupported("Equipo requiere un plan pago","El alta de integrantes requiere Básico o Premium.");
 const all=await team(db,slug);
 if(all.more)return clarify("Equipo extenso","No pude verificar el equipo completo.");
 if(user.plan==="basico"&&all.data.filter(x=>x.es_dueño===false).length>=2)return clarify("Límite del plan Básico","Básico permite hasta dos colaboradores además del titular.");
 if(all.data.some(x=>norm(person(x))===norm([args.nombre,args.apellido].filter(Boolean).join(" "))))return clarify("Ya hay un integrante con ese nombre","No voy a crear otro integrante ambiguo; revisalo en Equipo.");
 return action("crear_colaborador",args,{nombre:args.nombre,apellido:args.apellido||null},{plan:user.plan},"Crear colaborador",[
  [safe(args.nombre),safe(args.apellido)].filter(Boolean).join(" "),"Rol: colaborador. Sin acceso individual, invitación, correo ni permisos adicionales.","Sucursal principal; podrás configurarla desde Equipo."]);
}

function contactValid(validators,row,canal){
 const email=typeof row.email==="string"&&row.email.trim()?row.email.trim().toLowerCase():null;
 const phone=row.telefono?validators.cleanPhone(String(row.telefono)):null;
 const emailOK=!!email&&validators.validateEmail(email),phoneOK=!!phone&&validators.validatePhone(phone);
 if(canal==="email"&&!emailOK||canal==="whatsapp"&&!phoneOK||canal==="ambos"&&(!emailOK||!phoneOK))return null;
 return {email:canal==="whatsapp"?null:email,telefono:canal==="email"?null:phone};
}
async function waitSource(db,slug,cliente,canal,validators){
 if(!/^[\p{L} '\u2019-]{2,80}$/u.test(cliente))return clarify("Cliente no identificado","Indicame el nombre y apellido del cliente existente.");
 if(!["cleanPhone","validatePhone","validateEmail"].every(k=>typeof validators[k]==="function"))return failure();
 const prefix=cliente.trim().split(/\s+/)[0];
 const list=await rows(db.from("turnos").select("id,nombre,apellido,email,telefono,consumidor_id,fecha,hora,estado").eq("slug",slug).ilike("nombre",prefix+"%").order("fecha",{ascending:false}).order("hora",{ascending:false}).order("id"),500);
 if(list.more)return clarify("Demasiadas coincidencias","No pude verificar la identidad completa. Indicame el nombre exacto o usá Agenda.");
 const people=identificarTurnos(match(list.data,cliente,person));
 const identities=new Set(people.map(x=>x.identificador));
 if(identities.size!==1)return clarify("Cliente no identificado",identities.size?"Hay más de un cliente con ese nombre; no voy a usar un contacto ambiguo.":"No encontré un cliente identificable con ese nombre.");
 const choices=people.map(x=>x.turno).sort((a,b)=>String(b.fecha+b.hora).localeCompare(String(a.fecha+a.hora)));
 const source=choices.find(x=>contactValid(validators,x,canal));
 if(!source)return clarify("Contacto no disponible","Ese cliente no tiene un contacto guardado válido para el canal elegido.");
 const contacto={original:{nombre:source.nombre??null,apellido:source.apellido??null,email:source.email??null,telefono:source.telefono??null},...contactValid(validators,source,canal)};
 return {source,contacto};
}
async function waitAdd(args,user,db,req,validators,today){
 const slug=req.auth.slug;
 if(typeof validators.validarReservasPorComisiones!=="function"||typeof validators.obtenerIntervalosDia!=="function"||typeof validators.findOtturnAvailability!=="function")return failure();
 if(!active(user.activo)||user.estado_suscripcion==="suspendido")return clarify("Agenda pausada","No hay una agenda activa para agregar una entrada.");
 if(!(await validators.validarReservasPorComisiones(slug))?.permitido)return clarify("Agenda pausada","La agenda no está habilitada para nuevas reservas.");
 const dia=diaFecha(args.fecha),snapshot=daySnapshot(user,dia,args.fecha);
 if(!snapshot||snapshot.excepcionesDia.length>1||!validConfig(validators,user))return failure();
 if(!validators.obtenerIntervalosDia(user.horarios,user.excepciones,args.fecha)?.length)return clarify("Día no laboral","La fecha elegida no es un día laboral del negocio.");
 const svc=await serviceByName(db,slug,args.servicio,true);if(svc.result)return svc;
 const service=svc.service;
 const allTeam=await team(db,slug);
 if(allTeam.more)return failure();
 const equipo_id=service.owner_equipo_id|| (allTeam.data.some(m=>active(m.activo))?"cualquiera":"");
 if(service.owner_equipo_id&&!allTeam.data.some(m=>m.id===service.owner_equipo_id&&active(m.activo)))return clarify("Profesional no disponible","No pudo verificarse este servicio.");
 const availability=await validators.findOtturnAvailability(req,{fecha:args.fecha,servicio_id:service.id,equipo_id});
 if(!availability||availability.error||!Array.isArray(availability.slots))return failure();
 if(availability.suspendido)return clarify("Agenda pausada","No se puede anotar el cliente mientras la agenda esté pausada.");
 if(!availability.slots.length)return clarify("Sin horarios válidos","Ese servicio no tiene horarios disponibles para reservar ese día; revisá la agenda.");
 if(availability.slots.some(s=>!s.lleno&&Number(s.disponibles)>0))return clarify("Hay cupo","Todavía hay horarios libres para ese servicio. Podés reservar un turno en vez de agregar a lista de espera.");
 const source=await waitSource(db,slug,args.cliente,args.canal,validators);if(source.result)return source;
 const {contacto}=source;
 const nombre=person(source.source);
 if(nombre.length<2||nombre.length>80)return clarify("Nombre no verificable","Revisá el nombre guardado del cliente.");
 const list=await rows(db.from("lista_espera").select("id,nombre,telefono,email,fecha,servicio_id,estado,canal_aviso").eq("slug",slug).eq("fecha",args.fecha).eq("estado","pendiente"));
 if(list.more)return failure();
 if(list.data.some(w=>(contacto.email&&w.email?.trim().toLowerCase()===contacto.email)||(contacto.telefono&&String(w.telefono||"").replace(/\D/g,"")===String(contacto.telefono).replace(/\D/g,""))))
   return clarify("Ya está en lista de espera","El cliente ya tiene una entrada pendiente para ese día.");
 return action("agregar_lista_espera",args,{fecha:args.fecha,dia,servicio_id:service.id,fuente_id:source.source.id,nombre,canal:args.canal},
  {...snapshot,contactHash:digest(contacto)},"Agregar a lista de espera",[`${nombre} · ${safe(service.nombre)} · ${args.fecha}`,`Canal: ${args.canal==="ambos"?"Email y WhatsApp":args.canal==="whatsapp"?"WhatsApp":"Email"} (contacto guardado)`,"No se enviará ningún mensaje ahora. Se usará el aviso cuando se libere un turno."],contacto);
}
async function waitRemove(args,db,slug){
 let service=null;
 if(args.servicio){const r=await serviceByName(db,slug,args.servicio,false);if(r.result)return r;service=r.service;}
 const list=await rows(db.from("lista_espera").select("id,nombre,telefono,email,fecha,servicio_id,estado,canal_aviso").eq("slug",slug).eq("fecha",args.fecha).eq("estado","pendiente"));
 if(list.more)return failure();
 const found=match(list.data.filter(w=>!service||w.servicio_id===service.id),args.cliente,w=>safe(w.nombre));
 if(found.length!==1)return clarify("Entrada no identificada",found.length?"Hay varias entradas pendientes con ese nombre. Indicá el servicio o elegí la entrada exacta desde Lista de espera.":"No encontré una entrada pendiente para ese cliente y fecha.");
 const w=found[0],contacto={original:{email:w.email??null,telefono:w.telefono??null}};
 return action("quitar_lista_espera",args,{id:w.id,fecha:args.fecha},{fila:{nombre:w.nombre,fecha:w.fecha,servicio_id:w.servicio_id??null,estado:w.estado,canal_aviso:w.canal_aviso},contactHash:digest(contacto)},
  "Quitar de lista de espera",[`${safe(w.nombre)} · ${args.fecha}`,...(service?[`Servicio: ${safe(service.nombre)}`]:[]),"Se quitará esta entrada pendiente. No modifica turnos ni envía mensajes."],contacto);
}
async function prepareInternal({name,args,req,db,now,timezone,validators}){
 if(!authOK(req))return forbidden();
 const today=anchor(now,timezone),clean=cleanArgs(name,args,today);
 if(!clean)return clarify("Datos incompletos o inválidos","Indicame los datos exactos del cambio.");
 const slug=req.auth.slug,user=await biz(db,slug);
 if(!user||user.id!==req.auth.negocioId||!validBusiness(user,now))return forbidden();
 if(["bloquear_dia","desbloquear_dia","bloquear_franja","cambiar_horario_semanal"].includes(name))return schedulePrepare(name,clean,user,validators);
 if(["pausar_profesional","activar_profesional","renombrar_profesional"].includes(name))return professionalPrepare(name,clean,user,db,slug);
 if(name==="crear_colaborador")return collaboratorPrepare(clean,user,db,slug);
 if(name==="agregar_lista_espera")return waitAdd(clean,user,db,req,validators,today);
 if(name==="quitar_lista_espera")return waitRemove(clean,db,slug);
 return unsupported("Acción no disponible","No puedo preparar esa operación.");
}
export async function prepareOtturnAdmin({name,args={},req,db,now=Date.now(),timezone=TZ,validators={}}={}){
 try{const r=await prepareInternal({name,args,req,db,now,timezone,validators});return {result:r.result,...(r.proposal?{proposal:r.proposal}:{})};}
 catch{return failure();}
}
const err=(status,error)=>({success:false,status,error});
const messages={cambio:[409,"Los datos cambiaron. Prepará el cambio de nuevo."],solicitud_usada:[409,"Esta solicitud ya fue utilizada."],invalida:[400,"La propuesta no es válida."],fecha:[409,"La fecha ya no está vigente."],no_autorizado:[403,"No tenés acceso a esta operación."],titular:[403,"El titular no se puede pausar."],plan:[403,"El alta requiere Básico o Premium."],limite_equipo:[409,"Básico permite hasta dos colaboradores."],ya_en_espera:[409,"El cliente ya está anotado para esa fecha."]};
const replyFor=(name,repeated=false,resultado)=>repeated?"Este cambio ya fue aplicado. No lo repetí.":resultado==="ya_no_estaba"?"La entrada ya no estaba pendiente; no eliminé otros datos.":({
 bloquear_dia:"Día bloqueado.",desbloquear_dia:"Día desbloqueado.",bloquear_franja:"Franja bloqueada.",cambiar_horario_semanal:"Horario semanal actualizado.",
 pausar_profesional:"Profesional pausado. Los turnos existentes no se cancelaron.",activar_profesional:"Profesional activado.",renombrar_profesional:"Nombre actualizado.",
 crear_colaborador:"Colaborador creado sin acceso individual ni invitación.",agregar_lista_espera:"Cliente anotado en lista de espera. No se envió ningún mensaje.",quitar_lista_espera:"Entrada pendiente quitada."
})[name]||"Cambio aplicado.";
function rpcError(body){const m=messages[body?.error];return m?err(...m):err(409,"No pude aplicar el cambio. Preparalo de nuevo.");}
export async function applyOtturnAdmin({proposal,req,db,now=Date.now(),timezone=TZ,validators={},invalidateCache}={}){
 if(!authOK(req))return err(403,"No tenés acceso a esta operación.");
 if(!proposal||!UUID.test(String(proposal.nonce))||!Object.hasOwn(schemas,proposal.name)||!proposal.payload||!proposal.expected)return err(400,"Propuesta inválida.");
 try{
   const {name,payload,expected,nonce}=proposal,slug=req.auth.slug,cuenta=req.auth.negocioId;
   const huella=digest({name,payload,expected});
   const common={p_cuenta:cuenta,p_slug:slug,p_nonce:nonce,p_accion:name,p_huella:huella};
   const {data:receipt,error:receiptError}=await db.rpc("otturn_admin_estado",common);
   if(receiptError)throw Error("receipt lookup failed");
   if(receipt?.status==="repetido")return {success:true,repeated:true,reply:replyFor(name,true,receipt.resultado)};
   if(receipt?.status!=="nuevo")return rpcError(receipt);
   const fresh=await prepareInternal({name,args:payload.argumentos,req,db,now,timezone,validators});
   let contact=fresh.contacto||null;
   if(!fresh.proposal||!equal(fresh.proposal.payload,payload)||!equal(fresh.proposal.expected,expected)){
     if(name!=="quitar_lista_espera")return err(409,"Los datos cambiaron o ya no están disponibles. Prepará el cambio nuevamente.");
     const row=await single(db.from("lista_espera").select("id").eq("slug",slug).eq("id",payload.id));
     if(row)return err(409,"La entrada cambió. Volvé a buscarla antes de confirmar.");
     contact=null; // exact previously signed ID is gone; idempotent no-op
   }
   const {data,error}=await db.rpc("otturn_admin_aplicar",{...common,p_payload:payload,p_expected:expected,p_contacto:contact});
   if(error)throw Error("admin mutation failed");
   if(data?.status!=="aplicado"&&data?.status!=="repetido")return rpcError(data);
   if(data.status==="aplicado"&&data.resultado!=="ya_no_estaba")invalidateCache?.(slug);
   return {success:true,repeated:data.status==="repetido",reply:replyFor(name,data.status==="repetido",data.resultado)};
 }catch{return err(503,"No pude aplicar el cambio. Reintentalo en un momento.");}
}
