import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {OTTURN_ADMIN_TOOLS,prepareOtturnAdmin,applyOtturnAdmin} from "../api/otturn-admin-tools.js";
const server=readFileSync(new URL("../api/server.js",import.meta.url),"utf8").replace(/\r\n/g,"\n");
const cut=(a,b)=>server.slice(server.indexOf(a),server.indexOf(b,server.indexOf(a)));
const validators=new Function(cut("function obtenerIntervalosDia","// ══════════════════════════════════════════════════════════════\n// VALIDACIÓN")+
 'const HORA_REGEX=/^([01]\\d|2[0-3]):([0-5]\\d)$/;const DIAS_SEMANA_VALIDOS=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];'+
 cut("function validarHorarios","function horaDentroDeIntervalos")+"return {obtenerIntervalosDia,validarHorarios,validarExcepciones};")();
Object.assign(validators,{validateEmail:v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),validatePhone:v=>/^\d{7,15}$/.test(v),cleanPhone:v=>String(v).replace(/[\s()+-]/g,"").trim(),validarReservasPorComisiones:async()=>({permitido:true}),findOtturnAvailability:async()=>({slots:[{hora:"10:00",disponibles:0,lleno:true}]})});
const uid="11111111-1111-4111-8111-111111111111",mid="22222222-2222-4222-8222-222222222222",svc="33333333-3333-4333-8333-333333333333",src="44444444-4444-4444-8444-444444444444",nonce="55555555-5555-4555-8555-555555555555",wid="66666666-6666-4666-8666-666666666666";
const req={auth:{rol:"owner",slug:"qa",negocioId:uid}},now=new Date("2027-01-02T10:00:00-03:00"),fecha="2027-01-04";
const user={id:uid,slug:"qa",activo:true,plan:"basico",estado_suscripcion:"activo",horarios:{lunes:{activo:true,jornada:["09:00","18:00"],descanso:["12:00","13:00"]}},excepciones:[]};
const base={usuarios:[user],equipo:[{id:mid,slug:"qa",nombre:"Ana",apellido:"QA",activo:true,es_dueño:false},{id:uid,slug:"qa",nombre:"Titular",apellido:null,activo:true,es_dueño:true},{id:"foreign",slug:"other",nombre:"Ana",activo:true}],servicios:[{id:svc,slug:"qa",nombre:"Corte",activo:true}],turnos:[{id:src,slug:"qa",nombre:"Cliente",apellido:"QA",email:"privado@example.invalid",telefono:"123456789",fecha:"2026-12-01",hora:"10:00",estado:"confirmado"}],lista_espera:[]};
function harness(extra={}){
 const data={...structuredClone(base),...extra},calls=[],receipts=new Map();
 const db={from(table){let filters=[];return {select(){return this},eq(k,v){filters.push(x=>x[k]===v);return this},ilike(k,v){filters.push(x=>String(x[k]||"").toLowerCase().startsWith(v.slice(0,-1).toLowerCase()));return this},order(){return this},async maybeSingle(){return {data:(data[table]||[]).filter(x=>filters.every(p=>p(x)))[0]||null}},async limit(n){return {data:(data[table]||[]).filter(x=>filters.every(p=>p(x))).slice(0,n)}}};},
 async rpc(name,args){calls.push({name,args});if(name==="otturn_admin_estado")return {data:receipts.get(args.p_nonce)||{status:"nuevo"}};if(name==="otturn_admin_aplicar"){receipts.set(args.p_nonce,{status:"repetido",resultado:"aplicado"});return {data:{status:"aplicado",resultado:"aplicado"}}}throw Error(name)}};
 return {data,calls,prepare:(name,args,v=validators,r=req)=>prepareOtturnAdmin({name,args,req:r,db,now,validators:v}),apply:(proposal,v=validators,r=req)=>applyOtturnAdmin({proposal,req:r,db,now,validators:v})};
}
test("owner scoped exact schema, no raw IDs/model side writes, invalid dates rejected",async()=>{
 const h=harness();
 assert.equal(OTTURN_ADMIN_TOOLS.length,10);
 for(const t of OTTURN_ADMIN_TOOLS){assert.equal(t.function.parameters.additionalProperties,false);assert.equal("id" in t.function.parameters.properties,false);assert.equal("slug" in t.function.parameters.properties,false);}
 for(const args of [{fecha:"2027-02-30"},{fecha:"2027-01-01"},{fecha,slug:"other"}]) assert.equal((await h.prepare("bloquear_dia",args)).result.kind,"clarify");
 assert.equal((await h.prepare("bloquear_dia",{fecha},validators,{auth:{...req.auth,rol:"empleado"}})).result.kind,"unsupported");
 assert.equal(h.calls.length,0);
});
test("full day, partial interval preserving split and weekly rest handling; stale change rejected",async()=>{
 const h=harness();
 const block=await h.prepare("bloquear_dia",{fecha});assert.equal(block.result.kind,"draft");
 assert.deepEqual(block.proposal.payload.nuevaExcepcion,{fecha,type:"block"});
 assert.equal(h.calls.length,0);
 const partial=await h.prepare("bloquear_franja",{fecha,inicio:"10:00",fin:"14:00"});
 assert.deepEqual(partial.proposal.payload.nuevaExcepcion.slots,[["09:00","10:00"],["14:00","18:00"]]);
 const weekly=await h.prepare("cambiar_horario_semanal",{dia:"lunes",activo:true,inicio:"10:00",fin:"17:00"});
 assert.deepEqual(weekly.proposal.payload.nuevoHorario.descanso,["12:00","13:00"]);
 assert.equal((await h.prepare("cambiar_horario_semanal",{dia:"lunes",activo:true,inicio:"13:30",fin:"17:00"})).result.kind,"clarify");
 assert.deepEqual((await h.prepare("cambiar_horario_semanal",{dia:"lunes",activo:true,inicio:"13:30",fin:"17:00",descanso:"sin_descanso"})).proposal.payload.nuevoHorario.descanso,[null,null]);
 h.data.usuarios[0].excepciones=[{fecha,type:"custom",slots:[["09:00","10:00"]]}];
 const changed=await h.apply({...block.proposal,nonce});assert.equal(changed.status,409);
 assert.ok(h.calls.every(c=>c.name!=="otturn_admin_aplicar"));
});
test("durable receipt repeat is explicit and only one apply RPC; professional scope and owner protected",async()=>{
 const h=harness();const p=await h.prepare("pausar_profesional",{profesional:"Ana QA"});
 assert.equal(p.result.kind,"draft");assert.equal(p.proposal.payload.id,mid);
 assert.equal((await h.prepare("pausar_profesional",{profesional:"Titular"})).result.kind,"clarify");
 assert.equal((await h.prepare("renombrar_profesional",{profesional:"Ana QA",nombre:"Anabel"})).proposal.payload.apellido,"QA");
 const applied=await h.apply({...p.proposal,nonce});assert.equal(applied.success,true);assert.equal(applied.repeated,false);
 const again=await h.apply({...p.proposal,nonce});assert.equal(again.success,true);assert.equal(again.repeated,true);
 assert.equal(h.calls.filter(c=>c.name==="otturn_admin_aplicar").length,1);
 const denied=await h.apply({...p.proposal,nonce},validators,{auth:{...req.auth,rol:"empleado"}});assert.equal(denied.status,403);
});
test("Basic quota includes inactive collaborators and high-risk access fields are rejected",async()=>{
 const h=harness();
 const p=await h.prepare("crear_colaborador",{nombre:"Nuevo",apellido:"QA"});assert.equal(p.result.kind,"draft");
 assert.equal((await h.prepare("crear_colaborador",{nombre:"Nuevo",login_email:"other@example.invalid"})).result.kind,"clarify");
 h.data.equipo.push({slug:"qa",id:"extra",nombre:"Otro",activo:false,es_dueño:false});
 assert.equal((await h.prepare("crear_colaborador",{nombre:"Tercero"})).result.kind,"clarify");
});
test("waitlist gets verified scoped contact, never signs raw contacts, rechecks availability and stale source",async()=>{
 const h=harness();const p=await h.prepare("agregar_lista_espera",{cliente:"Cliente QA",fecha,servicio:"Corte",canal:"ambos"});
 assert.equal(p.result.kind,"draft");
 assert.doesNotMatch(JSON.stringify(p),/privado@example|123456789/);
 assert.equal(p.proposal.payload.fuente_id,src);
 const open={...validators,findOtturnAvailability:async()=>({slots:[{hora:"10:00",disponibles:1,lleno:false}]})};
 assert.match(JSON.stringify(await h.prepare("agregar_lista_espera",{cliente:"Cliente QA",fecha,servicio:"Corte",canal:"email"},open)),/Hay cupo/);
 const applied=await h.apply({...p.proposal,nonce});assert.equal(applied.success,true);
 const applyCall=h.calls.find(c=>c.name==="otturn_admin_aplicar");assert.equal(applyCall.args.p_contacto.email,"privado@example.invalid");
 const stale=harness();const planned=await stale.prepare("agregar_lista_espera",{cliente:"Cliente QA",fecha,servicio:"Corte",canal:"email"});
 stale.data.turnos[0].email="nuevo@example.invalid";
 assert.equal((await stale.apply({...planned.proposal,nonce})).status,409);
 assert.ok(stale.calls.every(c=>c.name!=="otturn_admin_aplicar"));
});
test("waitlist removal exact single pending row, no raw contact token, ambiguous removal not prepared",async()=>{
 const h=harness({lista_espera:[{id:wid,slug:"qa",nombre:"Cliente QA",fecha,servicio_id:svc,email:"privado@example.invalid",telefono:null,canal_aviso:"email",estado:"pendiente"}]});
 const p=await h.prepare("quitar_lista_espera",{cliente:"Cliente QA",fecha,servicio:"Corte"});assert.equal(p.result.kind,"draft");assert.equal(p.proposal.payload.id,wid);
 assert.doesNotMatch(JSON.stringify(p),/privado@example/);
 h.data.lista_espera.push({...h.data.lista_espera[0],id:"duplicate"});
 assert.equal((await h.prepare("quitar_lista_espera",{cliente:"Cliente QA",fecha,servicio:"Corte"})).result.kind,"clarify");
});
