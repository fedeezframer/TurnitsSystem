import {resumenClientes, identificarTurnos} from "./customer-model.js";
import {crearCobroTurno} from "./booking-income.js";
import {planVencido} from "./plan-access.js";

// The panel's Clients list is derived from bookings; no standalone customer
// table or mutation, no automatic cash settlement, and no data sent to a model.
const BOOKING_LIMIT=2000, PAGE_SIZE=1000, WAIT_LIMIT=200, DISPLAY=20, HISTORY_DISPLAY=17;
const SERVICE_LIMIT=500, TZ="America/Argentina/Buenos_Aires";
const nameArg={type:"string",minLength:1,maxLength:100,description:"Nombre exacto del servicio, sin identificadores."};
const clientArg={type:"string",minLength:2,maxLength:80,description:"Nombre y apellido exactos del cliente, sin teléfono ni correo."};
const dateArg={type:"string",pattern:"^\\d{4}-\\d{2}-\\d{2}$",description:"Fecha exacta YYYY-MM-DD del pedido."};
const tool=(name,description,properties={},required=[])=>({type:"function",function:{name,description,parameters:{type:"object",properties,required,additionalProperties:false}}});
export const OTTURN_RECORD_TOOLS=[
 tool("listar_clientes","Consultar clientes reales visibles en el plan, derivados de las reservas. No muestra datos de contacto ni modifica nada."),
 tool("consultar_historial_cliente","Consultar el historial y cobros registrados de un cliente visible por nombre completo exacto; si hay homónimos, aclarar.",{cliente:clientArg},["cliente"]),
 tool("consultar_lista_espera","Consultar las solicitudes pendientes de la lista de espera del negocio, opcionalmente por fecha exacta y nombre de servicio o cliente. No envía avisos.",{fecha:dateArg,cliente:clientArg,servicio:nameArg}),
];
const defs=Object.fromEntries(OTTURN_RECORD_TOOLS.map(t=>[t.function.name,t.function.parameters]));
const result=(kind,title,...lines)=>({kind,title,lines});
const read=(title,...lines)=>result("read",title,...lines);
const clarify=(title,...lines)=>result("clarify",title,...lines);
const unsupported=(title,...lines)=>result("unsupported",title,...lines);
const denied=()=>unsupported("Acceso restringido","Solo el titular puede consultar estos registros.");
const failed=()=>clarify("No pude verificar los registros","Probá de nuevo en un momento. No voy a inventar resultados ni importes.");
const safe=(value,max=100)=>typeof value==="string"?value
 .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ")
 .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,"[correo omitido]")
 .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,"[identificador omitido]")
 .replace(/(?:\+?\d[\d ().-]{6,}\d)/g,"[número omitido]")
 .replace(/\s+/g," ").trim().slice(0,max):"";
const norm=value=>safe(value,300).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const fullname=t=>[safe(t?.nombre,80),safe(t?.apellido,60)].filter(Boolean).join(" ")||"Cliente sin nombre";
const validClient=v=>typeof v==="string"&&v.trim().length>=2&&v.length<=80&&/^[\p{L} '\u2019-]+$/u.test(v.trim());
const validService=v=>typeof v==="string"&&v.trim().length>=1&&v.length<=100&&!/[\u0000-\u001f\u007f-\u009f]/.test(v)&&norm(v)!=="";
const validDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!v.startsWith("0000-")&&
 Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const isoDay=(now,timezone)=>new Intl.DateTimeFormat("sv-SE",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
const clock=v=>typeof v==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(v)?v.slice(0,5):"";
const when=t=>[validDate(t?.fecha)?t.fecha:"Fecha no disponible",clock(t?.hora)].filter(Boolean).join(" ");
const money=cents=>Number.isSafeInteger(cents)&&cents>=0?new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2}).format(cents/100)+" ARS":"No disponible";
const labels={confirmado:"Confirmado",pendiente:"Pendiente",completado:"Finalizado",cancelado:"Cancelado",no_asistio:"Ausente"};
const status=t=>t.ausente===true?"Ausente":Object.hasOwn(labels,t.estado)?labels[t.estado]:"Estado no disponible";
const lastService=t=>safe(t?.servicio_nombre)||"Sin servicio";
const latest=(a,b)=>String(b.fecha||"").localeCompare(String(a.fecha||""))||String(b.hora||"").localeCompare(String(a.hora||""))||String(a.id||"").localeCompare(String(b.id||""));
const isActive=v=>v===true||v==="true";
const configuredPlan=v=>["gratis","basico","premium"].includes(v)?v:"gratis";
const visibleLimit=plan=>plan==="premium"?Infinity:plan==="basico"?50:10;

async function array(query){
 const {data,error}=await query;
 if(error||!Array.isArray(data))throw Error("Read query failed");
 return data;
}
async function single(query){
 const {data,error}=await query.maybeSingle();
 if(error)throw Error("Read query failed");
 return data||null;
}
async function limited(query,limit){
 const found=await array(query.limit(limit+1));
 return {data:found.slice(0,limit),more:found.length>limit};
}
function validate(name,args,today){
 const schema=defs[name];
 if(!schema||!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!Object.hasOwn(schema.properties,k))||schema.required.some(k=>!Object.hasOwn(args,k)))return false;
 for(const [k,v] of Object.entries(args)){
  if(k==="cliente"&&!validClient(v))return false;
  if(k==="servicio"&&!validService(v))return false;
  if(k==="fecha"&&(!validDate(v)||Math.abs(Date.parse(v+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))>366*86400000))return false;
 }
 return true;
}
async function ownerAccount(req,db,now){
 const auth=req?.auth;
 if(auth?.rol!=="owner"||typeof auth.slug!=="string"||!auth.slug||typeof auth.negocioId!=="string"||!auth.negocioId||req?.empleado||req?.sucursalAdmin)return null;
 const account=await single(db.from("usuarios").select("id,slug,plan,activo,fecha_vencimiento,estado_suscripcion,duracion_turno").eq("slug",auth.slug).eq("id",auth.negocioId));
 if(!account||account.id!==auth.negocioId||account.slug!==auth.slug||!isActive(account.activo)||account.estado_suscripcion==="suspendido"||planVencido(account,now.getTime()))return null;
 return {...account,plan:configuredPlan(account.plan)};
}
async function bookingRows(db,slug){
 const data=[];
 const query=()=>db.from("turnos")
  .select("id,nombre,apellido,telefono,email,consumidor_id,estado,servicio_nombre,equipo_nombre,fecha,hora,servicio_id,duracion_reservada,precio_cobrado,ajuste_cobro,ausente,metodo_pago,pago_estado,monto_pagado")
  .eq("slug",slug).order("fecha",{ascending:false}).order("hora",{ascending:false}).order("id",{ascending:true});
 for(let offset=0;offset<BOOKING_LIMIT;offset+=PAGE_SIZE){
  const page=await array(query().range(offset,offset+PAGE_SIZE-1));
  data.push(...page.slice(0,PAGE_SIZE));
  if(page.length<PAGE_SIZE)return {data,more:false};
 }
 const next=await array(query().range(BOOKING_LIMIT,BOOKING_LIMIT));
 return {data,more:next.length>0};
}
async function servicesById(db,slug,ids,columns){
 const unique=[...new Set(ids.filter(id=>typeof id==="string"&&id))];
 if(unique.length>SERVICE_LIMIT)throw Error("Service lookup limit exceeded");
 const groups=[];
 for(let offset=0;offset<unique.length;offset+=100)groups.push(unique.slice(offset,offset+100));
 const lists=await Promise.all(groups.map(group=>array(db.from("servicios").select(columns).eq("slug",slug).in("id",group).limit(group.length))));
 return lists.flat();
}
async function customerRecords(db,account,now){
 const booked=await bookingRows(db,account.slug);
 const serviceIds=[...new Set(booked.data.map(t=>t.servicio_id).filter(id=>typeof id==="string"&&id))];
 if(serviceIds.length>SERVICE_LIMIT)return {serviceLimit:true};
 const services=await servicesById(db,account.slug,serviceIds,"id,duracion");
 // Same calculation as Clientes, but no synchronization that would write.
 const calculate=crearCobroTurno(services,account.duracion_turno||30,now.getTime());
 const customers=resumenClientes(booked.data,calculate).filter(c=>c.ultimaReserva).sort((a,b)=>latest(a.ultimaReserva,b.ultimaReserva));
 return {booked,customers,visible:customers.slice(0,visibleLimit(account.plan))};
}
const planText=account=>account.plan==="premium"?"Premium":account.plan==="basico"?"Básico":"Gratis";
const listLine=(customer,partial=false)=>{
 const row=customer.ultimaReserva;
 const details=[fullname(row),"Última reserva: "+when(row)];
 if(!partial)details.push("Atendidos: "+customer.visitas.length);
 return details.join(" · ");
};
async function customerList(db,account,now){
 const {booked,customers,visible,serviceLimit}=await customerRecords(db,account,now);
 if(serviceLimit)return clarify("Historial de clientes limitado","El catálogo es demasiado extenso para verificar las duraciones de todas las reservas. Consultá Clientes para ver los datos completos.");
 if(!visible.length){
  if(booked.more)return clarify("Búsqueda de clientes limitada","No pude verificar todo el historial; no puedo afirmar que no haya clientes.");
  return read("Clientes","No hay clientes identificados con reservas visibles en el panel.","Clientes se genera a partir de reservas, no de una libreta independiente.");
 }
 const shown=visible.slice(0,DISPLAY);
 const lines=shown.map(c=>listLine(c,booked.more));
 if(booked.more)lines.push("Muestra incompleta: se revisaron los 2.000 turnos más recientes. No puedo verificar el total ni las visitas históricas.");
 else if(visible.length>shown.length)lines.push("Mostrando "+shown.length+" de "+visible.length+" clientes visibles. Consultá Clientes para ver el resto.");
 if(account.plan!=="premium")lines.push("Tu plan "+planText(account)+" permite hasta "+visibleLimit(account.plan)+" clientes visibles.");
 else if(!booked.more&&customers.length===shown.length)lines.push("Clientes identificados: "+customers.length+".");
 return read(booked.more?"Clientes · muestra limitada":"Clientes registrados",...lines);
}
const ambiguousLine=c=>fullname(c.ultimaReserva)+" · Última reserva: "+when(c.ultimaReserva)+" · "+lastService(c.ultimaReserva);
function validReceipt(t){
 if(t.pago_estado==="aprobado"&&(t.monto_pagado===null||t.monto_pagado===undefined||t.monto_pagado===""||!Number.isFinite(Number(t.monto_pagado))||Number(t.monto_pagado)<0))return false;
 return true;
}
async function history(db,account,args,now){
 const {booked,customers,visible,serviceLimit}=await customerRecords(db,account,now);
 if(serviceLimit)return clarify("Historial limitado","El catálogo es demasiado extenso para verificar este historial. Consultá Clientes.");
 if(booked.more)return clarify("Historial limitado","No pude revisar más de 2.000 turnos. Para no mezclar clientes ni dar un saldo parcial, consultá el historial desde Clientes.");
 const query=norm(args.cliente);
 const exact=customers.filter(c=>norm(fullname(c.ultimaReserva))===query);
 const allowed=new Set(visible.map(c=>c.identificador));
 const matches=exact.filter(c=>allowed.has(c.identificador));
 if(!matches.length){
  const partial=visible.filter(c=>norm(fullname(c.ultimaReserva)).includes(query)).slice(0,6);
  if(partial.length)return clarify("Indicame el nombre completo",...partial.map(c=>fullname(c.ultimaReserva)));
  return clarify("Cliente no encontrado entre los visibles","Revisá el nombre exacto y los límites de tu plan en Clientes.");
 }
 if(exact.length>1){
  // Do not include identities outside the plan or expose contact identifiers.
  return clarify("Hay clientes distintos con ese mismo nombre",...matches.slice(0,6).map(ambiguousLine),
   "No puedo identificar a cuál te referís solamente por el nombre. Elegilo desde el panel de Clientes.");
 }
 const customer=matches[0];
 const records=identificarTurnos(booked.data).filter(r=>r.identificador===customer.identificador).map(r=>r.turno).sort(latest);
 if(!records.length)throw Error("Missing identified bookings");
 const lines=["Reservas registradas: "+records.length+" · Atendidos: "+customer.visitas.length+" · Pendientes: "+customer.pendientes,
  "Importe cobrado registrado: "+(records.every(validReceipt)?money(customer.cobrado):"No se pudo verificar"),
  "Última reserva: "+when(customer.ultimaReserva)];
 for(const row of records.slice(0,HISTORY_DISPLAY))lines.push([when(row),lastService(row),safe(row.equipo_nombre)||"Sin profesional asignado",status(row)].join(" · "));
 if(records.length>HISTORY_DISPLAY)lines.push("Mostrando "+HISTORY_DISPLAY+" de "+records.length+" reservas. El importe y los totales corresponden al historial completo verificado.");
 return read("Historial · "+fullname(customer.ultimaReserva),...lines);
}
async function waiterService(db,slug,name){
 const catalog=await limited(db.from("servicios").select("id,nombre").eq("slug",slug).order("id",{ascending:true}),SERVICE_LIMIT);
 if(catalog.more)return {response:clarify("Catálogo extenso","No pude verificar todas las coincidencias de servicio. Consultá Lista de espera en el panel.")};
 const exact=catalog.data.filter(s=>norm(safe(s.nombre))===norm(name));
 if(exact.length!==1){
  const partial=catalog.data.filter(s=>norm(safe(s.nombre)).includes(norm(name))).slice(0,6);
  return {response:clarify(exact.length>1?"Hay más de un servicio con ese nombre":"Indicame el servicio exacto",
    ...partial.map(s=>safe(s.nombre)||"Servicio sin nombre"))};
 }
 return {service:exact[0]};
}
async function waitlist(db,account,args){
 let selected=null;
 if(args.servicio){
  const match=await waiterService(db,account.slug,args.servicio);
  if(match.response)return match.response;
  selected=match.service;
 }
 let query=db.from("lista_espera").select("fecha,nombre,servicio_id,estado")
  .eq("slug",account.slug).eq("estado","pendiente")
  .order("fecha",{ascending:true}).order("created_at",{ascending:true});
 if(args.fecha)query=query.eq("fecha",args.fecha);
 if(selected)query=query.eq("servicio_id",selected.id);
 const found=await limited(query,WAIT_LIMIT);
 const data=args.cliente?found.data.filter(row=>norm(safe(row.nombre))===norm(args.cliente)):found.data;
 const title="Lista de espera pendiente"+(args.fecha?" · "+args.fecha:"");
 if(!data.length){
  if(found.more)return clarify("Búsqueda de lista de espera limitada","No pude revisar todas las solicitudes pendientes. Indicame una fecha exacta o consultá el panel.");
  if(args.cliente){
   const alternatives=found.data.filter(row=>norm(safe(row.nombre)).includes(norm(args.cliente))).slice(0,6);
   if(alternatives.length)return clarify("Indicame el nombre completo",...[...new Set(alternatives.map(row=>safe(row.nombre)))]);
  }
  return read(title,"No hay solicitudes pendientes que coincidan con esta consulta.");
 }
 const shown=data.slice(0,DISPLAY);
 const services=selected?[selected]:await servicesById(db,account.slug,shown.map(row=>row.servicio_id),"id,nombre");
 const labels=new Map(services.map(s=>[s.id,safe(s.nombre)||"Servicio sin nombre"]));
 const lines=shown.map(row=>[
  validDate(row.fecha)?row.fecha:"Fecha no disponible",safe(row.nombre)||"Cliente sin nombre",
  row.servicio_id?(labels.get(row.servicio_id)||"Servicio no disponible"):"Sin servicio especificado","Pendiente"
 ].join(" · "));
 if(found.more)lines.push("Muestra limitada: no pude revisar todas las solicitudes pendientes; puede haber más coincidencias.");
 else if(data.length>shown.length)lines.push("Mostrando "+shown.length+" de "+data.length+" solicitudes pendientes.");
 else lines.push("Solicitudes pendientes: "+data.length+".");
 return read(title,...lines);
}
export async function executeOtturnRecord({name,args,req,db,now=new Date(),timezone=TZ}){
 // Never take tenant/role/record scope from model arguments.
 if(req?.auth?.rol!=="owner"||!req.auth.slug||!req.auth.negocioId||req.empleado||req.sucursalAdmin)return denied();
 try{
  const instant=now instanceof Date?now:new Date(now);
  if(!Object.hasOwn(defs,name))return unsupported("Consulta no disponible");
  if(!validate(name,args,isoDay(instant,timezone)))return clarify("Necesito datos válidos","Indicame el nombre completo o la fecha exacta de la consulta.");
  const account=await ownerAccount(req,db,instant);
  if(!account)return denied();
  if(name==="listar_clientes")return await customerList(db,account,instant);
  if(name==="consultar_historial_cliente")return await history(db,account,args,instant);
  if(name==="consultar_lista_espera")return await waitlist(db,account,args);
  return unsupported("Consulta no disponible");
 }catch{return failed()}
}
