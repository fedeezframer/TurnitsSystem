import test from "node:test";
import assert from "node:assert/strict";
import {createAdminProposalToken,verifyAdminProposalToken} from "./otturn-admin-proposal.js";
import {prepareOtturnRecurrence} from "./otturn-recurrence.js";
import {groundAdminArgs} from "./otturn-stage3-grounding.js";
const now=new Date("2027-01-02T01:00:00Z"),timezone="America/Argentina/Buenos_Aires",secret="QA-only";
const auth={rol:"owner",slug:"qa",negocioId:"owner-qa"},req={auth};
const name="bloquear_dia",allowedNames=new Set([name]);
const nonce="00000000-0000-4000-8000-000000000011";
test("encrypted admin token pins payload, identity, expiry and server nonce",()=>{
 const token=createAdminProposalToken({proposal:{name,payload:{fecha:"2027-01-02"},expected:{contact:"fixture@example.invalid"},nonce:"evil"},auth,secret,now:now.getTime(),nonce});
 assert.ok(token.startsWith("v3."));assert.ok(!Buffer.from(token.split(".")[2],"base64url").toString().includes("fixture@example.invalid"));
 const decode=(opts={})=>verifyAdminProposalToken({token,auth,secret,allowedNames,now:now.getTime(),...opts});
 const one=decode(),two=decode();assert.equal(one.nonce,nonce);assert.equal(one.payload.fecha,"2027-01-02");assert.deepEqual(one,two);
 assert.equal(decode({auth:{...auth,slug:"otro"}}),null);assert.equal(decode({auth:{...auth,negocioId:"otro"}}),null);assert.equal(decode({auth:{...auth,rol:"empleado"}}),null);
 const parts=token.split(".");parts[2]=(parts[2][0]==="a"?"b":"a")+parts[2].slice(1);
 assert.equal(decode({token:parts.join(".")}),null);assert.equal(decode({now:now.getTime()+301000}),null);assert.equal(decode({allowedNames:new Set()}),null);
});
test("oversized token and unapproved scope fail closed",()=>{
 assert.throws(()=>createAdminProposalToken({proposal:{name,payload:{huge:"a".repeat(18000)}},auth,secret,nonce}));
 assert.throws(()=>createAdminProposalToken({proposal:{name,payload:{}},auth:{...auth,rol:"empleado"},secret,nonce}));
});
const db={from(table){assert.equal(table,"servicios");return {select(){return this},eq(k,v){assert.equal(k,"slug");assert.equal(v,"qa");return this},limit(){return {data:[{nombre:"Corte",activo:true,owner_equipo_id:null}]}}}}};
const recurrence=(source,args,prior)=>
 prepareOtturnRecurrence({source,args,prior,req,db,now,timezone});
test("weekly and fortnightly series are exact, independently reviewed and bounded",async()=>{
 const s=await recurrence("Agendame Corte para Juan todos los lunes a las 17:00 durante 4 semanas",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-04",hora:"17:00",frecuencia:"semanal",cantidad:4});
 assert.equal(s.results.length,4);assert.ok(s.results.every(r=>r.kind==="draft"));
 assert.match(s.results[0].command,/2027-01-04/);assert.match(s.results[3].command,/2027-01-25/);
 assert.ok(s.results.every(r=>r.lines.some(x=>/por separado/.test(x))));
 const f=await recurrence("Agendame Corte para Juan cada dos semanas desde el 5/1/2027 a las 17:00, 3 turnos",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-05",hora:"17:00",frecuencia:"quincenal",cantidad:3});
 assert.equal(f.results.length,3);assert.match(f.results[2].command,/2027-02-02/);
});
test("series does not invent dates, counts, frequency, named staff or ambiguous hours",async()=>{
 const cases=[
 ["Agendame Corte para Juan todos los lunes a las 5 durante 4 semanas",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-04",hora:"17:00",frecuencia:"semanal",cantidad:4},"clarify"],
 ["Agendame Corte para Juan cada dos semanas desde el 5/1/2027 a las 17:00",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-05",hora:"17:00",frecuencia:"quincenal",cantidad:2},"clarify"],
 ["Agendame Corte para Juan todos los lunes a las 17:00 durante 4 semanas",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-11",hora:"17:00",frecuencia:"semanal",cantidad:4},"clarify"],
 ["Agendame Corte para Juan todos los lunes a las 17:00 durante 12 semanas",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-04",hora:"17:00",frecuencia:"semanal",cantidad:6},"clarify"],
 ["Agendame Corte para Juan todos los lunes a las 17 con Luis, 3 turnos",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-04",hora:"17:00",frecuencia:"semanal",cantidad:3,profesional:"Luis"},"unsupported"]
 ];
 for(const [source,args,kind] of cases){const r=await recurrence(source,args);assert.equal(r.results[0].kind,kind,source);assert.ok(r.results.every(x=>!x.command))}
});
test("recurrence retains only scoped known data while asking for count",async()=>{
 const first=await recurrence("Agendame Corte para Juan todos los lunes a las 17:00",{cliente:"Juan",servicio:"Corte",fecha_inicio:"2027-01-04",hora:"17:00",frecuencia:"semanal"});
 assert.equal(first.results[0].kind,"clarify");assert.equal(first.state.awaiting,"cantidad");
 const next=await recurrence("3",{cantidad:3},first.state);assert.equal(next.results.length,3);assert.match(next.results[2].command,/2027-01-18/);
});
const schema=(properties,required=Object.keys(properties))=>({properties,required});
test("admin grounding refuses invented dates, times, identities and recipients",()=>{
 const cases=[
 ["bloquear_dia","Bloqueá mañana",{fecha:"2027-01-03"},schema({fecha:{}}),"fecha"],
 ["bloquear_franja","Bloqueá mañana de 09:00 a 13:00",{fecha:"2027-01-02",inicio:"10:00",fin:"13:00"},schema({fecha:{},inicio:{},fin:{}}),"inicio"],
 ["renombrar_profesional","Cambiá a Ana por Juana",{profesional:"Pedro",nombre:"Juana"},schema({profesional:{},nombre:{}}),"profesional"],
 ["agregar_lista_espera","Anotá a Juan mañana para Corte por WhatsApp",{cliente:"Juan",fecha:"2027-01-02",servicio:"Corte",canal:"email"},schema({cliente:{},fecha:{},servicio:{},canal:{}}),"canal"],
 ["cambiar_horario_semanal","Cambiá el horario de lunes a viernes",{dia:"lunes",activo:true,inicio:"09:00",fin:"18:00"},schema({dia:{},activo:{},inicio:{},fin:{}}),"dia"]
 ];
 for(const [name,source,args,s,field]of cases){const r=groundAdminArgs({name,source,args,schema:s,now,timezone});assert.ok(r.error,name);assert.equal(r.state.awaiting,field)}
 const valid=groundAdminArgs({name:"bloquear_franja",source:"Bloqueá mañana de 09:00 a 13:00",args:{fecha:"2027-01-02",inicio:"09:00",fin:"13:00"},schema:schema({fecha:{},inicio:{},fin:{}}),now,timezone});
 assert.deepEqual(valid.args,{fecha:"2027-01-02",inicio:"09:00",fin:"13:00"});
});

test("actual HTTP final confirmation: owner only, exact body, tamper, disabled and failure guard",async()=>{
 const {registerOtturn}=await import("./otturn.js");
 const routes=new Map(),app={get(){},put(){},post(path,...handlers){routes.set(path,handlers.filter(Boolean))}};
 const old=process.env.JWT_SECRET;process.env.JWT_SECRET=secret;
 let enabled=true,executed=[],success=true;
 try{
  const next=(_req,_res,next)=>next();
  registerOtturn({app,db:{},requireAuth:next,limiter:next,toolCallingEnabled:()=>enabled,adminExecutor:async({proposal})=>{executed.push(proposal);return success?{success:true,reply:"Aplicado",repeated:executed.length>1}:{success:false,status:503,error:"QA failure"}}});
  const token=createAdminProposalToken({proposal:{name:"bloquear_dia",payload:{argumentos:{fecha:"2027-01-04"}},expected:{}},auth,secret});
  function request(body,identity=auth,extra={}){return new Promise((resolve,reject)=>{const hs=routes.get("/otturn/confirmar-herramienta");let code=200;const req={auth:identity,body,...extra};const res={status(n){code=n;return this},json(value){resolve({code,result:value});return this}};function invoke(i){if(i<hs.length)Promise.resolve(hs[i](req,res,()=>invoke(i+1))).catch(reject)}invoke(0)})}
  assert.equal((await request({token},{...auth,rol:"empleado"})).code,403);
  assert.equal((await request({token},{...auth,slug:"foreign"})).code,400);
  assert.equal((await request({token,payload:{}})).code,400);
  assert.equal((await request({token:token+"x"})).code,400);
  assert.equal((await request({token},auth,{sucursalAdmin:true})).code,403);
  enabled=false;assert.equal((await request({token})).code,403);enabled=true;
  assert.equal(executed.length,0);
  assert.equal((await request({token})).result.success,true);
  assert.equal((await request({token})).result.repeated,true);
  assert.equal(executed[0].nonce,executed[1].nonce);
  success=false;assert.equal((await request({token})).code,503);
 }finally{if(old===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=old}
});
