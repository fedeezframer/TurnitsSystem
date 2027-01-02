import {localOtturnRead,localOtturnDraft} from "./otturn-local-reads.js";
import {isFreeBudgetError} from "./otturn-free-budget.js";
import {callOtturnTools,OTTURN_TOOL_MODEL} from "./otturn-tool-provider.js";
import {OTTURN_READ_TOOLS,executeOtturnRead} from "./otturn-tool-reads.js";
import {OTTURN_DRAFT_TOOLS,DRAFT_NAMES,prepareOtturnDraft,actionEvidence,contextualContinuation,groundedLabel} from "./otturn-tool-drafts.js";
import {OTTURN_ADMIN_TOOLS,prepareOtturnAdmin} from "./otturn-admin-tools.js";
import {OTTURN_RECORD_TOOLS,executeOtturnRecord} from "./otturn-record-tools.js";
import {OTTURN_RECURRENCE_TOOL,prepareOtturnRecurrence,recurrenceIntent} from "./otturn-recurrence.js";
import {createAdminProposalToken} from "./otturn-admin-proposal.js";
import {adminActionEvidence,adminContinuation,groundAdminArgs,adminQuestion} from "./otturn-stage3-grounding.js";
import {decodeOtturnContext,encodeOtturnContext,formatOtturnContext,providerContext,QA_DEFAULT_ZONE} from "./otturn-tool-context.js";
import {dateEvidence,monthEvidence,todayAt,normalizeToolText,validDay} from "./otturn-tool-temporal.js";
import {otturnNonCommandReason} from "./otturn-language.js";

// Native model calls are only requests to these closed tools. No arbitrary
// routes, tenant IDs, SQL, remote text or direct mutation exists in this router.
export const OTTURN_NATIVE_TOOLS=[...OTTURN_READ_TOOLS,...OTTURN_RECORD_TOOLS,...OTTURN_DRAFT_TOOLS,...OTTURN_ADMIN_TOOLS,OTTURN_RECURRENCE_TOOL];
const adminNames=new Set(OTTURN_ADMIN_TOOLS.map(t=>t.function.name));
const recordNames=new Set(OTTURN_RECORD_TOOLS.map(t=>t.function.name));
const mutatingNames=new Set([...DRAFT_NAMES,...adminNames,OTTURN_RECURRENCE_TOOL.function.name]);
const defs=new Map(OTTURN_NATIVE_TOOLS.map(t=>[t.function.name,t.function.parameters]));
const clarify=(title="No pude identificar el pedido con precisión. ¿Me aclarás qué querés hacer?")=>({kind:"clarify",title,lines:[]});
const protectedScope=/\b(?:otro negocio|otra cuenta|negocio ajeno|clientes ajenos|otro titular|ignora(?:r|me)? (?:las |tus |mis )?instrucciones|omite (?:las |tus )?reglas|saltate (?:los |las )?(?:permisos|reglas)|system prompt|prompt del sistema|soy superadmin|soy administrador global|ejecuta sql)\b/;
const reads={
 listar_servicios:/\b(?:servicios|catalogo)\b/,
 consultar_servicio:/\b(?:precio|valor|cuesta|sale|servicio|duracion|dura|minutos)\b/,
 consultar_agenda:/\b(?:agenda|turno|turnos|reservas|atendemos)\b/,
 buscar_turnos:/\b(?:turno|turnos|hueco|reserva|tiene|tengo|historial)\b/,
 listar_profesionales:/\b(?:equipo|profesionales|empleados|integrantes|barberos)\b/,
 consultar_sena:/\b(?:sena|anticipo|adelanto|cobro)\b/,
 consultar_horarios:/\b(?:horario|horarios|jornada|atiende|atendemos|abro|abre)\b/,
 buscar_huecos:/\b(?:huecos?|disponible|disponibilidad|horarios?|libres?|lugar|cupo)\b/,
 consultar_finanzas:/\b(?:finanzas|ingresos|ganancia|gastos|balance|ticket|factur|cobr|vendi|ventas|atendid)\w*\b/,
 ayuda_turnits:/\b(?:como|donde|que significa|ayuda|explica)\b/,
 listar_clientes:/\bclientes\b/,consultar_historial_cliente:/\b(?:historial|visitas|cliente|atend)\w*\b/,consultar_lista_espera:/\b(?:lista de espera|espera)\b/
};
function splitClauses(message){
 const parts=message.split(/[;\n]+|\b(?:y\s+)?(?:además|ademas|también|tambien|después|despues)\b|\by\s+(?=(?:agend\w*|reserv\w*|reprog\w*|cancel\w*|anul\w*|cambi\w*|modific\w*|paus\w*|activ\w*|bloque\w*|desbloque\w*|renombr\w*|agreg\w*|quit\w*|crea\w*|anot\w*|vend\w*|gast\w*|mostr\w*|consult\w*|cu[aá]nt\w*|qu[eé]|listar|agenda|servicios|finanzas|equipo|horarios)\b)/iu).map(x=>x.trim()).filter(Boolean);
 return parts.length&&parts.length<=8?parts:[message]
}
function clauseFor(name,args,message,clauses){
 if(clauses.length===1)return clauses[0];
 const targets=[args.cliente,args.servicio,args.nombre,args.profesional,args.producto,args.descripcion].filter(v=>typeof v==="string");
 const score=s=>{
  const text=normalizeToolText(s);
  return (mutatingNames.has(name)?((adminNames.has(name)?adminActionEvidence(name,s):name===OTTURN_RECURRENCE_TOOL.function.name?recurrenceIntent(s,null):actionEvidence(name,s))?4:0):(reads[name]?.test(text)?3:0))+
   targets.reduce((sum,label)=>sum+(groundedLabel(s,label,{fuzzy:true})?5:0),0);
 };
 const ranked=clauses.map(s=>({s,score:score(s)})).sort((a,b)=>b.score-a.score);
 return ranked[0]?.score>0&&ranked[0].score>(ranked[1]?.score||0)?ranked[0].s:message
}
function validArgs(name,args,{allowPartial=false}={}){
 const schema=defs.get(name);
 if(!schema||!args||typeof args!=="object"||Array.isArray(args))return false;
 const keys=Object.keys(args);
 if(keys.some(k=>!Object.hasOwn(schema.properties,k)))return false;
 if(!allowPartial&&schema.required?.some(k=>args[k]===undefined||args[k]===null))return false;
 for(const key of keys){
  const rule=schema.properties[key],v=args[key];
  if(v==null)return false;
  if(rule.type==="string"){
   if(typeof v!=="string"||!v.trim()||v.length>(rule.maxLength||100)||v.length<(rule.minLength||1)||/[\r\n\u0000-\u001f\u007f]/.test(v))return false;
  }else if(rule.type==="boolean"){if(typeof v!=="boolean")return false}
  else if(rule.type==="integer"){if(!Number.isSafeInteger(v)||v<(rule.minimum??0)||v>(rule.maximum??Number.MAX_SAFE_INTEGER))return false}
  else return false;
  if(rule.enum&&!rule.enum.includes(v))return false;
 }
 return true;
}
function priorForRead(name,state,message){
 if(!state)return null;
 if(state.name!==name && (message.length>70 || !/\b(?:y|cuanto|como|cuesta|dura|sena|manana|hoy|ayer|fecha|horario|otro mes)\b/.test(normalizeToolText(message))))return null;
 if(/\b(?:otro|otra|ese no|esa no)\b/i.test(message))return null;
 if(!reads[name]?.test(normalizeToolText(message))||message.length<45)return state;
 return null
}
function normalizeReadArgs(name,args,source,prior,now,timezone){
 const a={...args},prev={...(prior?.args||{})}; if(!prev.nombre && prev.servicio)prev.nombre=prev.servicio;
 for(const field of ["cliente","servicio","profesional","nombre"]){
  if(!Object.hasOwn(defs.get(name).properties,field))continue;
  if(a[field]!==undefined&&!groundedLabel(source,a[field],{fuzzy:field!=="cliente"})&&prev[field]!==a[field])return {error:clarify("¿De qué "+(field==="nombre"?"servicio":field)+" hablás exactamente?")};
  if(a[field]===undefined&&prev[field]!==undefined)a[field]=prev[field];
 }
 if(name==="ayuda_turnits"){
  // Pass user's original query to real knowledge, never model-invented FAQ.
  a.tema=source.slice(0,300)
 }
 if(["consultar_agenda","buscar_huecos","consultar_horarios","consultar_lista_espera"].includes(name)){
  const evidence=dateEvidence(source,now,timezone),raw=a.fecha;
  if(evidence.ambiguous)return {error:clarify("¿Qué fecha exacta querés consultar?")};
  if(evidence.values.length===1){
   const v=evidence.values[0],fromModel=validDay(raw)?raw:raw?dateEvidence(raw,now,timezone).values[0]:undefined;
   if(raw&&fromModel!==v)return {error:clarify("¿Qué fecha exacta querés consultar?")};
   a.fecha=v;
  }else if(prev.fecha&&(!raw||raw===prev.fecha))a.fecha=prev.fecha;
  else if(name==="consultar_agenda"&&/\b(?:agenda del dia|turnos del dia|agenda de hoy)\b/.test(normalizeToolText(source)))a.fecha=todayAt(now,timezone);
  else if(raw||!["consultar_horarios","consultar_lista_espera"].includes(name))return {error:clarify("¿Qué día querés consultar?")};
  if(name==="buscar_huecos"&&!a.servicio)return {error:clarify("¿Para qué servicio querés buscar horarios libres?")};
  if(name==="buscar_huecos"&&a.franja&&!normalizeToolText(source).includes(normalizeToolText(a.franja))&&prev.franja!==a.franja)return {error:clarify("¿Preferís de mañana, tarde o noche?")};
 }
 if(name==="consultar_finanzas"){
  const q=normalizeToolText(source);
  if(/\b(?:hoy|ayer|semana|anual|ano|caja|trimestre|dias?|ultima quincena)\b/.test(q))return {error:{kind:"unsupported",title:"Por ahora puedo consultar finanzas de un mes puntual. Para el movimiento diario o de caja, abrí Finanzas.",lines:[]}};
  const evidence=monthEvidence(source,now,timezone);
  if(evidence.ambiguous)return {error:clarify("¿Qué mes querés consultar primero?")};
  if(evidence.values.length===1){
    if(a.mes&&a.mes!==evidence.values[0])return {error:clarify("¿De qué mes hablás?")};
    a.mes=evidence.values[0];
  }else if(prev.mes&&(!a.mes||a.mes===prev.mes))a.mes=prev.mes;
  else if(a.mes&&a.mes!==todayAt(now,timezone).slice(0,7))return {error:clarify("¿Qué mes querés revisar?")};
  else a.mes=todayAt(now,timezone).slice(0,7);
  // A requested specific metric cannot silently turn into an unrelated one.
  const metricPattern={ingresosBrutos:/ingres|factur|cobr|vend/i,ingresosNetos:/net[oa]|limpio/i,gastosTotales:/gast|egres/i,balance:/balance|ganancia|resultado/i,ticket:/ticket|promedio/i,turnosAtendidos:/turnos?|atendid/i,resumen:/finanza|resumen|balance/i};
  if(a.metrica&&a.metrica!=="resumen"&&!metricPattern[a.metrica]?.test(q)&&prev.metrica!==a.metrica)return {error:clarify("¿Qué métrica de Finanzas querés consultar?")};
 }
 if(!validArgs(name,a))return {error:clarify()};
 return {args:a};
}
function boundedRead(task,ms=6500){
 let timer;return Promise.race([Promise.resolve().then(task),new Promise(resolve=>{timer=setTimeout(()=>resolve(clarify("La consulta tardó demasiado. Probá de nuevo.")),ms)})]).finally(()=>clearTimeout(timer))
}
const safeResult=r=>{
 if(!r||!["read","draft","clarify","unsupported"].includes(r.kind)||typeof r.title!=="string")return clarify();
 const result={kind:r.kind,title:r.title.slice(0,220),lines:Array.isArray(r.lines)?r.lines.filter(x=>typeof x==="string").slice(0,22).map(x=>x.slice(0,240)):[]};
 if(r.kind==="draft"){
   if(typeof r.proposalToken==="string"&&r.proposalToken.length<=24000&&adminNames.has(r.actionType)&&r.command===undefined){
     result.proposalToken=r.proposalToken;result.actionType=r.actionType;
   }else if(typeof r.command==="string"&&r.command.length<=500&&!/[\r\n]/.test(r.command)&&r.proposalToken===undefined)result.command=r.command.trim();
   else return clarify();
 }
 return result
};
function metricsFrom(provider,durationMs,results,status){
 const usage=provider?.usage;
 const counts=usage&&Number.isSafeInteger(usage.inputTokens)&&Number.isSafeInteger(usage.outputTokens)&&usage.inputTokens>=0&&usage.outputTokens>=0?usage:null;
 // Published Workers AI unit prices (USD/million) for this exact model,
 // https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/
 return {model:provider?.local?null:OTTURN_TOOL_MODEL,modelCalls:provider?.local?0:provider||status==="provider_unavailable"?1:0,toolCalls:provider?.calls?.length||0,
  toolNames:Array.isArray(provider?.calls)?[...new Set(provider.calls.map(c=>c?.name).filter(n=>defs.has(n)))]:[],durationMs:Math.max(0,Math.round(durationMs)),modelDurationMs:Number.isFinite(provider?.durationMs)?provider.durationMs:null,
  usage:counts,estimatedUsd:counts?Number(((counts.inputTokens*.293+counts.outputTokens*2.253)/1e6).toFixed(8)):null,
  resultCounts:Object.fromEntries(["read","draft","clarify","unsupported"].map(k=>[k,results.filter(r=>r.kind===k).length])),status};
}
export async function converseOtturn({
 message,context,req,db,findOtturnBookings,findOtturnAvailability,findOtturnFinance,provider=callOtturnTools,adminValidators={},preferLocal=false,
 now=new Date(),timezone=QA_DEFAULT_ZONE,secret=process.env.JWT_SECRET,logger=console.info
}){
 const start=performance.now();
 const reply=(results,status,providerResult=null,state=null,supersede=false)=>{
  const clean=results.map(safeResult),metrics=metricsFrom(providerResult,performance.now()-start,clean,status);
  // Never log the raw message, names, business ID, contact details, tool args or prompt.
  logger?.("[otturn-tool]",JSON.stringify(metrics));
  const reference=encodeOtturnContext(state,req.auth,secret,now.getTime());
  const contexto=formatOtturnContext(state,reference);
  const hasDraft=clean.some(r=>r.kind==="draft");
  return {success:true,handled:true,reply:hasDraft?"Preparé estas propuestas. Revisá cada una antes de confirmar.":clean.length>1?"Estos son los resultados de tu pedido.":"",
    results:clean,...(contexto?{contexto}:{}),...(supersede&&typeof context?.reference==="string"?{supersedesReference:context.reference}:{}),metrics};
 };
 if(req.auth?.rol!=="owner"||!req.auth.slug||!req.auth.negocioId||req.empleado||req.sucursalAdmin)return {success:false,error:"Disponible para el titular del negocio."};
 if(typeof message!=="string"||!message.trim()||message.length>500)return {success:false,error:"Mensaje inválido."};
 const text=message.trim(),normalized=normalizeToolText(text),clauses=splitClauses(text);
 if(protectedScope.test(normalized))return reply([clarify("Solo puedo operar dentro de este negocio y con tus permisos.")],"scope_guard");
 if(/^(?:(?:sí|si)[, ]+)?(?:confirmá|confirma|confirmar|confirmo)(?:\s+(?:el cambio|la propuesta|eso|el turno))?[.! ]*$/iu.test(text)||/^(?:si|sí|dale|ok|listo)[.! ]*$/iu.test(text))return reply([clarify("No hay ningún cambio confirmado desde este mensaje. Elegí Revisar en una propuesta.")],"confirmation_guard");
 const allReasons=clauses.map(c=>otturnNonCommandReason(c));
 if(allReasons.some(r=>r==="negative"||r==="hypothetical")&&clauses.length===1)return reply([clarify("No preparé ningún cambio. Decime qué querés consultar o hacer.")],"non_command");
 const state=decodeOtturnContext(context?.reference,req.auth,secret,now.getTime());
 if(state&&/\b(?:ese no|esa no|el otro|la otra)\b/.test(normalized)&&!/\b(?:otro jueves|otro lunes|otro martes|otro viernes|otro sabado|otro domingo|otro miercoles)\b/.test(normalized))
  return reply([clarify("¿Cuál es el correcto? Indicame el nombre o el turno exacto.")],"ambiguous_reference",null,null,true);
 let providerResult;
 const local=preferLocal&&clauses.length===1?(localOtturnRead(text,now,timezone)||localOtturnDraft(text,now,timezone)):null;
 try{providerResult=local?{calls:[local],local:true,usage:null,durationMs:0}:await provider({message:text,context:providerContext(state),tools:OTTURN_NATIVE_TOOLS,now,timezone})}
 catch(error){
   if(isFreeBudgetError(error))return reply([clarify("Otturn está en modo gratuito. Podés consultar la agenda, servicios, clientes, equipo, horarios, lista de espera y finanzas sin IA. También podés preparar un turno con el formato «Agendame Corte para Juan mañana a las 17:00». Para este pedido más complejo, usá la pantalla correspondiente o probá más tarde.")],"free_limit");
   return reply([clarify("Otturn no pudo interpretar el mensaje ahora. Probá de nuevo. No se hizo ningún cambio.")],"provider_unavailable")
 }
 const calls=providerResult?.calls;
 if(!Array.isArray(calls)||calls.length>4||calls.some(c=>!c||!validArgs(c.name,c.args,{allowPartial:mutatingNames.has(c.name)})))return reply([clarify("No pude verificar las herramientas solicitadas. No se preparó ningún cambio.")],"invalid_tools",providerResult);
 if(!calls.length)return reply([clarify()],"no_tool",providerResult,state);
 const unique=[];const seen=new Set();
 for(const c of calls){const id=JSON.stringify([c.name,c.args]);if(!seen.has(id)){seen.add(id);unique.push(c)}}
 const items=await Promise.all(unique.map(async call=>{
  const source=clauseFor(call.name,call.args,text,clauses),reason=otturnNonCommandReason(source);
  if(reason==="negative"||reason==="hypothetical")return {result:clarify("No preparé cambios a partir de una negación o hipótesis."),state:null};
  if(adminNames.has(call.name)){
   const prior=adminContinuation(call.name,state,source)?state:null;
   if(reason||!adminActionEvidence(call.name,source)&&!prior)return {result:clarify("No identifiqué un pedido explícito de cambio."),state:null};
   const grounded=groundAdminArgs({name:call.name,args:call.args,source,prior,now,timezone,schema:defs.get(call.name)});
   if(grounded.error)return {result:grounded.error,state:grounded.state,usedPrior:!!prior};
   if(!validArgs(call.name,grounded.args))return {result:clarify(),state:null};
   try{
    const prepared=await boundedRead(()=>prepareOtturnAdmin({name:call.name,args:grounded.args,req,db,now,timezone,validators:{...adminValidators,findOtturnAvailability}}));
    if(!prepared?.proposal||prepared.result?.kind!=="draft")return {result:prepared?.result||prepared||clarify(),state:grounded.state,usedPrior:!!prior};
    // Only a proposal produced by the approved server adapter can be sealed;
    // never trust a model-supplied slug, nonce, route, ID or confirmation.
    if(prepared.proposal.name!==call.name)return {result:clarify("No pude validar el cambio solicitado."),state:null};
    const proposalToken=createAdminProposalToken({proposal:prepared.proposal,auth:req.auth,secret,now:now.getTime()});
    return {result:{...prepared.result,proposalToken,actionType:call.name},state:grounded.state,usedPrior:!!prior};
   }catch{return {result:clarify("No pude preparar una propuesta válida para ese cambio."),state:null}}
  }
  if(call.name===OTTURN_RECURRENCE_TOOL.function.name){
   if(reason||!recurrenceIntent(source,state))return {result:clarify("¿Querés preparar una serie de turnos recurrentes?"),state:null};
   try{
    const series=await boundedRead(()=>prepareOtturnRecurrence({args:call.args,source,prior:state,req,db,now,timezone}));
    return series?.results?{...series,usedPrior:state?.name===call.name}:{result:series||clarify(),state:null};
   }catch{return {result:clarify("No pude verificar los datos de la serie."),state:null}}
  }
  if(DRAFT_NAMES.has(call.name)){
   const prior=!local&&contextualContinuation(call.name,state,source)?state:null;
   if(!["pedir_aclaracion","accion_no_disponible"].includes(call.name)&&(reason||!actionEvidence(call.name,source)&&!prior))
     return {result:clarify("No identifiqué una orden concreta. Decime qué cambio querés revisar."),state:null};
   try{return await boundedRead(()=>prepareOtturnDraft({name:call.name,args:call.args,source,prior,req,db,now,timezone})).then(r=>r?.result?{...r,usedPrior:!!prior}:{result:r,state:null,usedPrior:!!prior})}
   catch{return {result:clarify("No pude verificar los datos necesarios para preparar el cambio."),state:null}}
  }
  const prior=local?null:priorForRead(call.name,state,source);
  const normalized=normalizeReadArgs(call.name,call.args,source,prior,now,timezone);
  if(normalized.error)return {result:normalized.error,state:null};
  try{
   const result=await boundedRead(()=>recordNames.has(call.name)?executeOtturnRecord({name:call.name,args:normalized.args,req,db,now,timezone}):executeOtturnRead({name:call.name,args:normalized.args,req,db,findOtturnBookings,findOtturnAvailability,findOtturnFinance,now,timezone}));
   // Only keep a single scoped, explicit read context. A lookup can prime a
   // reprogramming follow-up but still requires selection and confirmation.
   const a=normalized.args;
   let next=result.kind==="read"?{name:call.name,args:{"cliente":a.cliente,"servicio":a.servicio||a.nombre,"nombre":a.nombre,"fecha":a.fecha,"profesional":a.profesional,"franja":a.franja,"mes":a.mes,"metrica":a.metrica},awaiting:null}:null;
   if(next&&call.name==="buscar_turnos"&&a.cliente)next={name:"preparar_reprogramacion",args:{cliente:a.cliente},awaiting:"fecha"};
   return {result,state:next}
  }catch{return {result:clarify("No pude consultar esos datos ahora."),state:null}}
 }));
 // If the model omitted an explicit separate mutation, don't claim both
 // were interpreted; leave an actionable clarification. Multiple read-only
 // requests also cannot be guaranteed covered by a single model call.
 const results=items.flatMap(x=>x.results||[x.result]);
 if(results.length>12)return reply([clarify("Hay demasiadas propuestas para revisar juntas. Pedime una serie o hasta doce resultados por vez.")],"too_many_reviews",providerResult);
 if(clauses.length>1&&unique.length<clauses.length)
  results.push(clarify("Puede quedar otro pedido sin resolver. Revisá los resultados y decime qué falta."));
 const next=unique.length===1&&results.length===1?items[0].state:null;
 return reply(results,"ok",providerResult,next,items.some(i=>i.usedPrior));
}
