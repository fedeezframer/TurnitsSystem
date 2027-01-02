import { buildOtturnPresentation, requestedServiceEdit, serviceEditPresentation } from "./otturn-presentation.js";
import { understandRemote, interpretRemote as interpretWithModel } from "./otturn-bridge.js";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { otturnNonCommandReason, otturnMixedCommands, otturnAmbiguousDate, otturnAmbiguousTime, explicitServiceEdit, inferPanelRequest } from "./otturn-language.js";
import { findOtturnFaq } from "./otturn-knowledge.js";
import { createOtturnFreeBudget,isFreeBudgetError } from "./otturn-free-budget.js";
import {callOtturnTools} from "./otturn-tool-provider.js";
import { converseOtturn } from "./otturn-tool-conversation.js";
import { OTTURN_ADMIN_TOOLS,applyOtturnAdmin } from "./otturn-admin-tools.js";
import {verifyAdminProposalToken} from "./otturn-admin-proposal.js";

function normalizeMessage(text) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function readSmallTalk(message) {
  const text = normalizeMessage(message).replace(/[¡!¿?.,]/g, " ").replace(/\bq\b/g, "que").trim().replace(/\s+/g, " ");
  const checkIn = "(?:como andas|como estas|como va|que tal|que onda|todo bien|que contas)";
  const greeting = new RegExp("^(?:(?:h+o+l+a+|ola+|buenas(?: tardes| noches)?|buen(?:os)? dias?)(?: otturn)?(?: " + checkIn + ")?|" + checkIn + ")$");
  if (greeting.test(text))
    return { intent: "greeting", reply: "¡Todo bien! ¿En qué te ayudo?" };
  if (/^(?:(?:muchas )?gracias+|grasia+s|genial|perfecto|buenisimo)$/.test(text))
    return { intent: "other", reply: "¡De nada! Si necesitás algo más, decime." };
  if (/^(?:ayuda|help|que podes hacer|en que me podes ayudar)$/.test(text))
    return { intent: "help", reply: "Puedo ayudarte con turnos, servicios y consultas del panel. ¿Qué querés hacer?" };
  return null;
}

function señaQuery(message) {
  const q = normalizeMessage(String(message || "")).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  return /\b(?:sena|senia|anticipo|adelanto|porcentaje)\b/.test(q) &&
    /\b(?:cuanto|cuanta|que|cual|decime|dime|consultar|consulta|tengo|es|cobro|pido|configurad[ao]|cobrar|pedir)\b/.test(q);
}

function clarificationFor(message) {
  const text = normalizeMessage(message);
  if (/\b(?:precio|valor|duracion|minutos|cuesta|dura)\b/.test(text))
    return "¿De qué servicio hablás? Si querés cambiarlo, pasame también el nuevo precio o la duración en minutos.";
  if (/\b(?:reserva|reservar|turno|agendar|reprogramar)\b/.test(text))
    return "¿Querés crear un turno o mover uno existente? Decime para quién y qué día y horario te sirven.";
  return "No pude comprender tu mensaje. ¿Podrías aclarar qué necesitás?";
}

export function parseOtturnMessage(message, services) {
  const text = String(message || "").trim();
  if (!text || text.length > 500) return { kind: "help" };
  if (/^(hola|ayuda|help|que podes hacer|qué podés hacer)[.!¿? ]*$/i.test(text)) return { kind: "help" };
  const reason=otturnNonCommandReason(text);
  if(reason==="negative"||reason==="hypothetical"||otturnMixedCommands(text))return {kind:"clarify"};
  if(reason==="explanation")return {kind:"help"};
  const proposal=explicitServiceEdit(text,services);
  if(proposal)return proposal;
  const q=normalizeMessage(text);
  const price=/\b(precio|precios|cuesta|cuestan|valor|costo)\b/.test(q);
  const duration=/\b(duracion|dura|minutos)\b/.test(q);
  const change=/\b(cambi\w*|actualiz\w*|pon\w*|subi\w*|baj\w*|dej\w*|ajust\w*|modific\w*|edit\w*)\b/.test(q);
  if(/\b(lista|listar|servicios|catalogo)\b/.test(q)&&!change&&!price&&!duration)return {kind:"list"};
  const matches=services.filter(service=>{
    const name=normalizeMessage(service.nombre).trim();
    return name.length>1&&new RegExp("(^|[^\\p{L}\\p{N}])"+name.replace(/[.*+?^$()|[\]{}\\]/g,"\\$&")+"(?=$|[^\\p{L}\\p{N}])","u").test(q);
  });
  if(matches.length===1&&(!change||reason==="query")&&(price||duration))return {kind:"read",id:matches[0].id};
  return {kind:"clarify"};
}

function signature(body, secret) {
  return createHmac("sha256", secret).update("otturn-proposal-v1:" + body).digest();
}
export function signProposal(payload, secret) {
  if (!secret) throw new Error("Missing signing secret");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return body + "." + signature(body, secret).toString("base64url");
}
export function verifyProposal(token, secret, now = Date.now()) {
  if (!secret || typeof token !== "string" || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const expected = signature(parts[0], secret);
    const received = Buffer.from(parts[1], "base64url");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
    const p = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    if (!Number.isFinite(p.expires) || p.expires <= now || !["precio","duracion"].includes(p.field)) return null;
    if (!Number.isSafeInteger(p.value) || (p.field === "precio" ? p.value < 2500 || p.value > 1000000000 : p.value < 1 || p.value > 1440)) return null;
    return p;
  } catch { return null; }
}

export function registerOtturn({ app, db, findOtturnBookings, moveOtturnBooking, requireAuth, isQuoteMode, invalidateCache, limiter, findOtturnAvailability, findOtturnFinance, findOtturnBookingsRead, toolProvider, toolValidators={}, adminExecutor=applyOtturnAdmin, toolCallingEnabled = () => process.env.OTTURN_TOOL_CALLING_ENABLED === "true" }) {
  const modelBudget=req=>createOtturnFreeBudget({db,req});
  const ownerOnly = (req, res, next) => {
    if (req.auth?.rol !== "owner" || !req.auth.slug || !req.auth.negocioId)
      return res.status(403).json({ success: false, error: "Disponible para el titular del negocio." });
    next();
  };
  const fail = (res, status, error) => res.status(status).json({ success: false, error });
  const read = async slug => {
    const { data, error } = await db.from("servicios")
      .select("id,nombre,precio,duracion,duracion_variable,owner_equipo_id")
      .eq("slug", slug).is("owner_equipo_id", null);
    if (error) throw error;
    return data || [];
  };
  // Native tool calling is deliberately opt-in until QA and rollout approval.
  // Existing routes remain available to old clients. Owner scope is enforced
  // BEFORE the model is asked anything, and no model path can perform a write.
  const attemptsByOwner=new Map();
  app.post("/otturn/conversar", limiter, requireAuth, ownerOnly, async (req,res) => {
    if(!toolCallingEnabled())return res.json({success:true,handled:false});
    if(req.empleado||req.sucursalAdmin)return fail(res,403,"Disponible para el titular del negocio.");
    const message=typeof req.body?.mensaje==="string"?req.body.mensaje.trim():"";
    if(!message||message.length>500)return fail(res,400,"Mensaje inválido.");
    const local=readSmallTalk(message);
    if(local)return res.json({success:true,handled:true,reply:local.intent==="help"?"Puedo consultar tu agenda, clientes, historial, lista de espera, catálogo, equipo, horarios, señas y finanzas del mes; preparar turnos individuales o recurrentes, cambios de horarios, profesionales, servicios, gastos, stock y lista de espera. Los cambios requieren revisión y confirmación.":local.reply,results:[]});
    const now=Date.now(),key=req.auth.negocioId;
    if(attemptsByOwner.size>=10000)for(const [owner,value] of attemptsByOwner)if(now-value.since>=60000)attemptsByOwner.delete(owner);
    let count=attemptsByOwner.get(key);
    if(!count||now-count.since>=60000){if(!count&&attemptsByOwner.size>=10000)return fail(res,429,"Demasiadas solicitudes. Probá de nuevo.");count={since:now,n:0};attemptsByOwner.set(key,count);}
    if(count.n>=12)return fail(res,429,"Demasiadas consultas de Otturn. Probá en un momento.");
    count.n++;
    try{
      const response=await converseOtturn({message,context:req.body?.contexto,req,db,findOtturnBookings:findOtturnBookingsRead||findOtturnBookings,findOtturnAvailability,findOtturnFinance,
        now:new Date(now),adminValidators:toolValidators,preferLocal:!toolProvider,provider:toolProvider||(args=>callOtturnTools({...args,budget:modelBudget(req)}))});
      return res.status(response.success?200:400).json(response);
    }catch{return fail(res,503,"No pude preparar la respuesta de Otturn. No se ejecutó ningún cambio.");}
  });
  // Explicit final confirmation. Only the server-encrypted proposal is
  // accepted, never a model argument, raw payload, URL, table or identity.
  const adminNames=new Set(OTTURN_ADMIN_TOOLS.map(t=>t.function.name));
  app.post("/otturn/confirmar-herramienta",limiter,requireAuth,ownerOnly,async(req,res)=>{
    if(!toolCallingEnabled()||req.empleado||req.sucursalAdmin)return fail(res,403,"La herramienta no está habilitada.");
    if(!req.body||Object.keys(req.body).length!==1||typeof req.body.token!=="string")return fail(res,400,"Propuesta inválida.");
    const proposal=verifyAdminProposalToken({token:req.body.token,auth:req.auth,secret:process.env.JWT_SECRET,allowedNames:adminNames});
    if(!proposal)return fail(res,400,"La propuesta venció o no es válida. Prepará un cambio nuevo.");
    try{
      const result=await adminExecutor({proposal,req,db,now:new Date(),timezone:"America/Argentina/Buenos_Aires",validators:{...toolValidators,findOtturnAvailability},invalidateCache});
      if(!result?.success||typeof result.reply!=="string"){
        const status=Number.isInteger(result?.status)&&result.status>=400&&result.status<=599?result.status:503;
        return fail(res,status,result?.error||"No pude verificar el cambio.");
      }
      return res.json({success:true,reply:result.reply,repeated:result.repeated===true});
    }catch{return fail(res,503,"No pude verificar el resultado. Podés reintentar esta misma propuesta o revisar el panel.");}
  });
  app.get("/otturn/turnos", limiter, requireAuth, ownerOnly, async (req,res) => {
    const name=String(req.query.nombre||"").trim();
    if(name.length<2||name.length>80||! /^[\p{L} '\u2019-]+$/u.test(name))return fail(res,400,"Indicá un nombre válido.");
    try {
      const result = await findOtturnBookings(req, name);
      return res.json({ success: true, ...result });
    } catch { return fail(res, 503, "No pude buscar los turnos."); }
  });
  app.post("/otturn/reprogramar", limiter, requireAuth, ownerOnly, async (req,res) => {
    try{
      let input=req.body||{}, apply=input.confirmar===true;
      if(apply){
        const parts=typeof input.token==="string"?input.token.split("."):[];
        if(parts.length!==2||parts[0].length>4096||!process.env.JWT_SECRET)return fail(res,400,"Propuesta inválida.");
        const expected=signature(parts[0],process.env.JWT_SECRET),received=Buffer.from(parts[1],"base64url");
        if(expected.length!==received.length||!timingSafeEqual(expected,received))return fail(res,400,"Propuesta inválida.");
        input=JSON.parse(Buffer.from(parts[0],"base64url").toString());
        if(input.kind!=="move"||input.slug!==req.auth.slug||input.owner!==req.auth.negocioId||input.expires<Date.now())
          return fail(res,400,"La propuesta venció o no es válida.");
      }
      const result=await moveOtturnBooking(req,input,apply);
      if(result.error)return fail(res,result.status||409,result.error);
      if(apply)return res.json({success:true,turno:result.turno});
      const t=result.turno;
      const token=signProposal({kind:"move",slug:req.auth.slug,owner:req.auth.negocioId,id:t.id,
        solicitud_id:randomUUID(),originalFecha:t.originalFecha,originalHora:t.originalHora,originalEquipo:t.originalEquipo,originalSucursal:t.originalSucursal,originalEstado:t.originalEstado,originalServicio:t.originalServicio,originalDuracion:t.originalDuracion,fecha:t.fecha,hora:t.hora,expires:Date.now()+300000},process.env.JWT_SECRET);
      return res.json({success:true,turno:t,token});
    }catch{return fail(res,503,"No se pudo preparar o confirmar la reprogramación.");}
  });
  app.get("/otturn/sena", limiter, requireAuth, ownerOnly, async (req, res) => {
    try {
      const validId = id => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      const serviceId=req.query.servicio_id, teamId=req.query.equipo_id;
      if(!validId(serviceId) || (teamId && !validId(teamId))) return fail(res,400,"Servicio o profesional inválido.");
      const slug=req.auth.slug;
      const [{data:user,error:ue},{data:service,error:se}]=await Promise.all([
        db.from("usuarios").select("metodo_pago,porcentaje_sena").eq("slug",slug).maybeSingle(),
        db.from("servicios").select("precio").eq("slug",slug).eq("id",serviceId).maybeSingle()
      ]);
      if(ue||se)throw ue||se;
      if(!user||!service)return fail(res,404,"No encontré el servicio.");
      let percent=user.porcentaje_sena, mode=user.metodo_pago, price=Number(service.precio);
      if(teamId){
        const {data:team,error:te}=await db.from("equipo").select("es_dueño,puede_recibir_pagos_personales,metodo_pago,porcentaje_sena").eq("slug",slug).eq("id",teamId).maybeSingle();
        if(te)throw te;
        if(!team)return fail(res,404,"Profesional no encontrado.");
        if(team.puede_recibir_pagos_personales){if(team.porcentaje_sena!=null)percent=team.porcentaje_sena;if(team.metodo_pago!=null)mode=team.metodo_pago;}
        if(!team.es_dueño){
          const {data:variant,error:ve}=await db.from("servicio_equipo").select("precio_override").eq("servicio_id",serviceId).eq("equipo_id",teamId).maybeSingle();
          if(ve)throw ve;
          if(!variant)return fail(res,400,"El servicio no está disponible para ese profesional.");
          price=Number(variant.precio_override??price);
        }
      }
      percent=mode==="sena"?Math.max(20,Math.min(100,Math.round(Number(percent)||30))):Number(percent);
      if(!Number.isFinite(percent)||percent<=0||percent>100||!Number.isFinite(price)||price<=0)
        return fail(res,400,"No hay una seña configurada válida para este servicio.");
      return res.json({success:true,percent,cents:Math.round(price*100*percent/100),totalCents:Math.round(price*100)});
    } catch {return fail(res,503,"No pude consultar la seña configurada.");}
  });
  app.post("/otturn/comprender", limiter, requireAuth, ownerOnly, async (req, res) => {
    const message=typeof req.body?.mensaje==="string"?req.body.mensaje.trim():"";
    if(!message || message.length>500) return fail(res,400,"Mensaje inválido.");
    const raw=req.body?.contexto || {};
    const short=v=>typeof v==="string"?v.slice(0,100):null;
    const context={active:raw.active===true,awaiting:short(raw.awaiting),client:short(raw.client),
      service:short(raw.service),date:short(raw.date),time:short(raw.time)};
    let availableServices;
    const respond = async payload => {
      const understanding = payload.understanding;
      if (!understanding) return res.json(payload);
      const needsServices = (understanding.intent === "deposit" && !understanding.service && /servicio/i.test(understanding.reply || "")) ||
        (understanding.intent === "booking" && !understanding.service && !context.service);
      if (needsServices && !availableServices) {
        try { availableServices = await read(req.auth.slug); } catch { availableServices = []; }
      }
      const presentation = buildOtturnPresentation(understanding, context, availableServices || []);
      return res.json({ ...payload, ...(presentation ? { presentation } : {}) });
    };
    const smallTalk = !context.active && !context.awaiting && readSmallTalk(message);
    if (smallTalk) return respond({ success: true, understanding: smallTalk });
    const reason=otturnNonCommandReason(message);
    const inferred=inferPanelRequest(message);
    if(reason==="negative"||reason==="hypothetical"||otturnMixedCommands(message))
      return res.json({success:true,understanding:{intent:"clarify",area:inferred.area,action:"ayuda",
        reply:otturnMixedCommands(message)?"Hay más de un cambio distinto. Pedime uno por vez para poder revisarlo.":"No preparé ningún cambio. Decime si querés consultar algo o pedir una operación concreta."}});
    if((context.active||inferred.area==="turnos"||["reservar","reprogramar"].includes(inferred.action))&&(otturnAmbiguousDate(message)||otturnAmbiguousTime(message)))
      return res.json({success:true,understanding:{intent:"clarify",area:"turnos",action:"ayuda",
        reply:otturnAmbiguousDate(message)?"¿Qué fecha exacta querés? Indicame el día y mes.":"¿Te referís a la mañana o a la tarde/noche? Indicame la hora exacta."}});
    const faq=findOtturnFaq(message);
    if(reason&&faq)return respond({success:true,understanding:{intent:faq.supported?"help":"unsupported",area:inferred.area,action:"ayuda",reply:faq.answer}});
    const editField = !reason && requestedServiceEdit(message);
    if (editField) {
      try {
        const services = await read(req.auth.slug);
        const presentation = serviceEditPresentation(editField, message, services);
        if (services.length && (presentation.selected || /\bservicios?\b/.test(normalizeMessage(message)))) return res.json({
          success: true,
          understanding: { intent: "help", area: "servicios", reply: "Elegí el servicio y el nuevo valor para preparar la propuesta." },
          presentation
        });
      } catch {
        return respond({ success: true, understanding: { intent: "clarify", reply: "No pude consultar los servicios ahora." } });
      }
    }
    if (reason === "query" && señaQuery(message)) {
      try {
        const services = availableServices = await read(req.auth.slug);
        const q = normalizeMessage(message);
        const matching = services.filter(service => q.includes(normalizeMessage(service.nombre).trim()));
        const service = matching.length === 1 ? matching[0] : services.length === 1 ? services[0] : null;
        if (!service) return respond({ success: true, understanding: {
          intent: "deposit", client: null, service: null, date: null, time: null, payment: null,
          reply: services.length ? "¿De qué servicio querés consultar la seña?" : "Todavía no hay servicios para consultar la seña."
        } });
        const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(service.id);
        if (!validId) return respond({ success: true, understanding: {
          intent: "deposit", client: null, service: service.nombre, date: null, time: null, payment: null,
          reply: `Encontré ${service.nombre}, pero no pude consultar su configuración de seña.`
        } });
        const {data:user,error:ue}=await db.from("usuarios").select("metodo_pago,porcentaje_sena").eq("slug",req.auth.slug).maybeSingle();
        if (ue) throw ue;
        let mode=user?.metodo_pago, percent=user?.porcentaje_sena, price=Number(service.precio);
        const teamName=message.match(/\b(?:con|para)\s+([\p{L}][\p{L} '\u2019-]{1,60})/u)?.[1]?.trim();
        let team=null;
        if(teamName){
          const {data:members,error:te}=await db.from("equipo").select("id,nombre,apellido,es_dueño,puede_recibir_pagos_personales,metodo_pago,porcentaje_sena").eq("slug",req.auth.slug);
          if(te)throw te;
          const normalized=normalizeMessage(teamName);
          const matchingMembers=(members||[]).filter(m=>normalizeMessage(`${m.nombre||""} ${m.apellido||""}`).trim()===normalized);
          if(matchingMembers.length===1)team=matchingMembers[0];
        }
        if(team){
          if(team.puede_recibir_pagos_personales){if(team.porcentaje_sena!=null)percent=team.porcentaje_sena;if(team.metodo_pago!=null)mode=team.metodo_pago;}
          if(!team.es_dueño){
            const {data:variant,error:ve}=await db.from("servicio_equipo").select("precio_override").eq("servicio_id",service.id).eq("equipo_id",team.id).maybeSingle();
            if(ve)throw ve;
            if(!variant)return respond({success:true,understanding:{intent:"deposit",client:null,service:service.nombre,date:null,time:null,payment:null,reply:`${service.nombre} no está disponible con ese profesional.`}});
            price=Number(variant.precio_override??price);
          }
        }
        percent=mode==="sena" ? Math.max(20,Math.min(100,Math.round(Number(percent)||30))) : Number(percent)||30;
        const totalCents=Math.round(price*100);
        if (!Number.isFinite(totalCents) || totalCents<=0) return respond({ success: true, understanding: {
          intent:"deposit",client:null,service:service.nombre,date:null,time:null,payment:null,
          reply:`Encontré ${service.nombre}, pero no tiene un precio configurado para calcular la seña.`
        } });
        const depositCents=Math.round(totalCents*percent/100);
        const money=cents=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(cents/100);
        const label=team?`Para ${service.nombre} con ${team.nombre}${team.apellido?` ${team.apellido}`:""}`:`Para ${service.nombre}`;
        const reply=mode==="sena"
          ? `${label}, tenés configurada una seña del ${percent}%: ${money(depositCents)} sobre un total de ${money(totalCents)}.`
          : mode==="total"
            ? `${label}, está configurado el cobro del total: ${money(totalCents)}. No hay una seña parcial configurada.`
            : `${label}, no hay seña configurada; el modo de pago actual es ${mode||"sin pago"}.`;
        return respond({success:true,understanding:{intent:"deposit",client:null,service:service.nombre,date:null,time:null,payment:null,reply}});
      } catch {
        return respond({success:true,understanding:{intent:"clarify",client:null,service:null,date:null,time:null,payment:null,reply:"No pude consultar la seña ahora. Probá de nuevo en un momento."}});
      }
    }
    const clarification = clarificationFor(message);
    try {
      const understanding=await understandRemote(message,context,modelBudget(req));
      if (["other", "clarify"].includes(understanding.intent) && !understanding.reply) understanding.reply = clarification;
      if (understanding.intent === "unsupported" && !understanding.reply)
        understanding.reply = "Esa acción todavía no la puedo hacer desde el chat.";
      return respond({success:true,understanding});
    } catch (error) { return respond({ success: true, understanding: { intent: "clarify", reply: isFreeBudgetError(error)?"Otturn está en modo gratuito. Podés seguir usando las consultas y acciones básicas o abrir la pantalla correspondiente.":clarification } }); }
  });
  app.put("/otturn/jornada", limiter, requireAuth, ownerOnly, async (req, res) => {
    const { fecha, inicio, fin, anterior } = req.body || {};
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
    const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    const day = new Date(fecha + "T00:00:00Z");
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== fecha || fecha < today ||
        typeof inicio !== "string" || typeof fin !== "string" || !clock.test(inicio) || !clock.test(fin) || inicio >= fin)
      return fail(res, 400, "Indicá una fecha vigente y un horario válido dentro del día.");
    try {
      const slug = req.auth.slug;
      const { data, error } = await db.from("usuarios").select("excepciones").eq("slug", slug).single();
      if (error) throw error;
      const previous = data.excepciones ?? [];
      const sameDay = item => (typeof item === "string" ? item : item.fecha) === fecha;
      const conflict = () => fail(res, 409, "Cambió la agenda. Volvé a pedirme el horario para revisar el cambio.");
      if (JSON.stringify(previous.filter(sameDay)) !== JSON.stringify(anterior)) return conflict();
      const excepciones = previous.filter(item => !sameDay(item));
      excepciones.push({ fecha, type: "custom", slots: [[inicio, fin]] });
      const query = db.from("usuarios").update({ excepciones }).eq("slug", slug);
      if (data.excepciones == null) query.is("excepciones", null);
      else query.eq("excepciones", JSON.stringify(previous));
      const saved = await query.select("slug").maybeSingle();
      if (saved.error) throw saved.error;
      if (!saved.data) return conflict();
      invalidateCache(slug);
      return res.json({ success: true });
    } catch { return fail(res, 503, "No pude guardar el horario. Revisá la agenda antes de reintentar."); }
  });
  app.post("/otturn/mensaje", limiter, requireAuth, ownerOnly, async (req, res) => {
    try {
      const message = typeof req.body?.mensaje === "string" ? req.body.mensaje.trim() : "";
      if (!message || message.length > 500) return fail(res, 400, "Mensaje inválido.");
      const smallTalk = readSmallTalk(message);
      if (smallTalk) return res.json({ success: true, kind: "answer", answer: smallTalk.reply });
      const reason=otturnNonCommandReason(message);
      if(reason==="negative"||reason==="hypothetical"||otturnMixedCommands(message))
        return res.json({success:true,kind:"answer",answer:otturnMixedCommands(message)?"Pedime un cambio por vez para poder revisarlo.":"No preparé ningún cambio. Decime si querés consultar algo o pedir una operación concreta."});
      const explicitSelection=req.body.precioServicio!==undefined||req.body.duracionServicio!==undefined;
      if(req.body.precioServicio!==undefined&&req.body.duracionServicio!==undefined)return fail(res,400,"Prepará un solo cambio por vez.");
      if(reason&&explicitSelection)return fail(res,400,"Una consulta no autoriza preparar un cambio.");
      const faq=findOtturnFaq(message);
      if(reason&&faq)return res.json({success:true,kind:"answer",answer:faq.answer});
      const services = await read(req.auth.slug);
      let intent;
      if (req.body.precioServicio !== undefined) {
        const { id, value } = req.body.precioServicio || {};
        if (!services.some(service => service.id === id)) return fail(res, 404, "Revisá el servicio elegido.");
        if (!Number.isSafeInteger(value) || value < 2500 || value > 1000000000)
          return fail(res, 400, "Indicá el precio final en pesos enteros, entre $2.500 y $1.000.000.000.");
        intent = { kind: "propose", field: "precio", id, value };
      } else if (req.body.duracionServicio !== undefined) {
        const { id, value } = req.body.duracionServicio || {};
        if (!services.some(service => service.id === id)) return fail(res, 404, "Revisá el servicio elegido.");
        if (!Number.isSafeInteger(value) || value < 1 || value > 1440)
          return fail(res, 400, "Indicá una duración en minutos, entre 1 y 1440.");
        intent = { kind: "propose", field: "duracion", id, value };
      } else intent = parseOtturnMessage(message, services);
      if (req.body.determinista !== true && (intent.kind === "clarify" || intent.kind === "help")) {
        try { intent = await interpretWithModel(message, services,modelBudget(req)) || intent; } catch { intent = { kind: "clarify" }; }
      }
      if (intent.kind === "answer") return res.json({ success: true, kind: "answer", answer: /[$€]|\b(?:ARS|USD)\s*\d/i.test(intent.answer) ? "Para consultar un precio, indicame el servicio que querés revisar." : intent.answer });
      if (intent.kind === "list") return res.json({ success: true, kind: "list", services });
      if (intent.kind === "read") return res.json({ success: true, kind: "read", service: services.find(s => s.id === intent.id) });
      if (intent.kind !== "propose" || reason || (!explicitSelection && !explicitServiceEdit(message, services)))
        return res.json({ success: true, kind: "answer", answer: clarificationFor(message) });
      if (!explicitSelection) {
        const verified=explicitServiceEdit(message,services);
        if(!verified||verified.id!==intent.id||verified.field!==intent.field||verified.value!==intent.value)
          return res.json({success:true,kind:"answer",answer:clarificationFor(message)});
      }
      if (intent.field === "precio" && await isQuoteMode(req.auth.slug))
        return fail(res, 400, "Este negocio trabaja con presupuestos. Editá el precio desde el panel correspondiente.");
      const service = services.find(s => s.id === intent.id);
      const proposal = { id: service.id, slug: req.auth.slug, owner: req.auth.negocioId, field: intent.field,
        value: intent.value, previous: service[intent.field], variable: service.duracion_variable,
        expires: Date.now() + 300000, nonce: randomUUID() };
      const token = signProposal(proposal, process.env.JWT_SECRET);
      return res.json({ success: true, kind: "proposal", name: service.nombre, field: proposal.field,
        previous: proposal.field === "duracion" && proposal.variable ? null : proposal.previous, value: proposal.value, token });
    } catch { return fail(res, 503, "No se pudo preparar la respuesta."); }
  });
  app.post("/otturn/confirmar", limiter, requireAuth, ownerOnly, async (req, res) => {
    try {
      const p = verifyProposal(req.body?.token, process.env.JWT_SECRET);
      if (!p || p.slug !== req.auth.slug || p.owner !== req.auth.negocioId)
        return fail(res, 400, "La propuesta venció o no es válida. Pedí un cambio nuevo.");
      if (p.field === "precio" && await isQuoteMode(p.slug)) return fail(res, 400, "El negocio trabaja con presupuestos.");
      const update = { [p.field]: p.value };
      if (p.field === "duracion") update.duracion_variable = false;
      let query = db.from("servicios").update(update).eq("id", p.id).eq("slug", p.slug).is("owner_equipo_id", null);
      query = p.previous === null ? query.is(p.field, null) : query.eq(p.field, p.previous);
      if (p.field === "duracion") query = p.variable === null ? query.is("duracion_variable", null) : query.eq("duracion_variable", p.variable);
      const { data, error } = await query.select("id,nombre,precio,duracion,duracion_variable").maybeSingle();
      if (error) throw error;
      if (!data) return fail(res, 409, "El servicio cambió. Prepará una propuesta nueva.");
      invalidateCache(p.slug);
      return res.json({ success: true, service: data });
    } catch { return fail(res, 503, "No se pudo confirmar el cambio. Revisá el servicio antes de reintentar."); }
  });
}


