import test from "node:test";
import assert from "node:assert/strict";
import {createOtturnFreeBudget,neuronReserve,neuronUsage} from "./otturn-free-budget.js";
import {localOtturnRead,localOtturnDraft} from "./otturn-local-reads.js";
import {callOtturnTools,OTTURN_TOOL_MODEL} from "./otturn-tool-provider.js";
import {OTTURN_NATIVE_TOOLS,converseOtturn} from "./otturn-tool-conversation.js";
import {registerOtturn} from "./otturn.js";
const account="a".repeat(32),verified={OTTURN_CLOUDFLARE_FREE_CONFIRMED:"true"},now=new Date("2027-01-01T17:00:00-03:00"),timezone="America/Argentina/Buenos_Aires";
const body=JSON.stringify({max_tokens:450}),req={auth:{rol:"owner",slug:"qa",negocioId:"11111111-1111-4111-8111-111111111100"}};
const biz={id:req.auth.negocioId,slug:"qa",plan:"gratis",activo:true,fecha_vencimiento:null};
const scopeDb=(actual=biz)=>({from(table){assert.equal(table,"usuarios");let row=actual;return {select(){return this},eq(k,v){if(row?.[k]!==v)row=null;return this},maybeSingle(){return Promise.resolve({data:row})}}}});
const service={id:"11111111-1111-4111-8111-111111111111",nombre:"Corte",precio:12000,duracion:30,activo:true,owner_equipo_id:null};
test("shared preflight denies unverified Free plan, absent DB, unavailable ledger, invalid cap and model",async()=>{
 let calls=0;const db={...scopeDb(),rpc:async()=>{calls++;return {data:true}}};
 const run=(env=verified,dbx=db,model=OTTURN_TOOL_MODEL)=>createOtturnFreeBudget({db:dbx,req,env,now:()=>now}).reserve({model,body,account});
 await assert.rejects(run({}),e=>e.code==="OTTURN_FREE_CONFIG");
 await assert.rejects(run({...verified,OTTURN_FREE_DAILY_NEURONS:"0"}),e=>e.code==="OTTURN_FREE_LIMIT");
 await assert.rejects(run(verified,db,"some-paid-model"),e=>e.code==="OTTURN_FREE_CONFIG");
 assert.equal(calls,0);
 await assert.rejects(run(verified,{...scopeDb(),rpc:async()=>({error:{message:"db down"}})}),e=>e.code==="OTTURN_FREE_UNAVAILABLE");
 assert.equal(neuronReserve(OTTURN_TOOL_MODEL,body),733);
 assert.equal(neuronUsage(OTTURN_TOOL_MODEL,{inputTokens:6000,outputTokens:150}),191);
});
test("reserve precedes network, only reported usage settles, no second inference after errors",async()=>{
 const seen=[];let allowance=true,fail=false,unknown=false;
 const db={...scopeDb(),rpc:async(name,args)=>{seen.push({name,args});return {data:allowance}}};
 const budget=createOtturnFreeBudget({db,req,env:verified,now:()=>now});
 const call=()=>callOtturnTools({message:"consulta complicada",tools:OTTURN_NATIVE_TOOLS,now,timezone,budget,env:{CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:"fixture"},fetchImpl:async()=>{
  seen.push({name:"fetch"});if(fail)throw Error("timeout");return new Response(JSON.stringify({success:true,result:{tool_calls:[],...(unknown?{}:{usage:{prompt_tokens:6000,completion_tokens:150}})}}))
 }});
 await call();
 assert.deepEqual(seen.map(x=>x.name),["otturn_free_reserve_v2","fetch","otturn_free_settle_v2"]);
 assert.equal(seen[0].args.p_limit,8000);assert.equal(seen[0].args.p_business_limit,1600);assert.equal(seen[0].args.p_business,seen[2].args.p_business);assert.equal(seen[0].args.p_neurons,733);assert.equal(seen[2].args.p_neurons,191);assert.equal(seen[0].args.p_request,seen[2].args.p_request);
 assert.doesNotMatch(JSON.stringify(seen),/fixture|consulta complicada|a{32}/);
 seen.length=0;unknown=true;await call();assert.deepEqual(seen.map(x=>x.name),["otturn_free_reserve_v2","fetch"]);
 seen.length=0;allowance=false;await assert.rejects(call(),e=>e.code==="OTTURN_FREE_LIMIT");assert.deepEqual(seen.map(x=>x.name),["otturn_free_reserve_v2"]);
 seen.length=0;allowance=true;fail=true;await assert.rejects(call());assert.deepEqual(seen.map(x=>x.name),["otturn_free_reserve_v2","fetch"]);
});
test("local selection requires complete literal safe reads and fully grounded drafts",()=>{
 for(const [message,name] of [["mostrame los servicios","listar_servicios"],["ver clientes","listar_clientes"],["listame los profesionales","listar_profesionales"],["mi lista de espera","consultar_lista_espera"],["horarios de atención","consultar_horarios"],["finanzas de este mes","consultar_finanzas"],["la agenda de mañana","consultar_agenda"],["agendame Corte para Juan mañana a las 17","preparar_reserva"],["cancelame el turno de Juan mañana a las 15:00","preparar_cancelacion"],["moveme el turno de Juan para mañana a las 17:00","preparar_reprogramacion"]]){
  assert.equal((localOtturnRead(message,now,timezone)||localOtturnDraft(message,now,timezone))?.name,name,message);
 }
 for(const message of ["no me muestres los servicios","mostrame servicios y cambiá el precio","clientes de otro negocio","agendame Corte para Juan mañana a las 5","agendame Corte para Juan mañana a las 17 con Luis","si cancelo el turno de Juan","moveme el turno de Juan para mañana a las 17 y cancela otro","mostrame servicios activos","agendame Corte para todos mañana a las 17"]){
  assert.equal(localOtturnRead(message,now,timezone)||localOtturnDraft(message,now,timezone),null,message);
 }
});
function dbFixture(){
 return {from(table){if(table==="usuarios")return scopeDb().from(table);assert.equal(table,"servicios");return {select(){return this},eq(k,v){assert.equal(k,"slug");assert.equal(v,"qa");return this},is(){return Promise.resolve({data:[service]})},order(){return this},limit(){return {data:[service]}}}}};
}
test("actual dispatcher: a read and booking draft use zero model calls, no writes",async()=>{
 let invoked=0;const f=dbFixture();
 const call=message=>converseOtturn({message,now,timezone,req,db:f,preferLocal:true,provider:async()=>{invoked++;throw Error("must never call model")},secret:"qa-secret",logger:()=>{}});
 const a=await call("mostrame los servicios");assert.equal(a.results[0].kind,"read");assert.equal(a.metrics.modelCalls,0);assert.match(JSON.stringify(a),/Corte/);
 const b=await call("agendame Corte para Juan mañana a las 17");assert.equal(b.results[0].kind,"draft");assert.equal(b.metrics.modelCalls,0);assert.equal(invoked,0);
});
test("actual HTTP routes share the Free quota; legacy and native cannot call Cloudflare on exhausted budget",async()=>{
 const oldFetch=globalThis.fetch,keys=["CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_API_TOKEN","OTTURN_CLOUDFLARE_FREE_CONFIRMED"];const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 let network=0;globalThis.fetch=async()=>{network++;throw Error("unexpected live request")};
 process.env.CLOUDFLARE_ACCOUNT_ID=account;process.env.CLOUDFLARE_API_TOKEN="fixture";process.env.OTTURN_CLOUDFLARE_FREE_CONFIRMED="true";
 const routes=new Map();const rpcCalls=[];const app={get(){},put(){},post(path,...handlers){routes.set(path,handlers.filter(Boolean))}},db={...dbFixture(),rpc:async(name,args)=>{rpcCalls.push({name,args});return {data:false}}};
 const next=(_req,_res,n)=>n();
 registerOtturn({app,db,requireAuth:next,limiter:next,toolCallingEnabled:()=>true,findOtturnBookings:async()=>({turnos:[]}),isQuoteMode:async()=>false,invalidateCache(){}});
 function request(path,message){return new Promise((resolve,reject)=>{let status=200;const hs=routes.get(path),r={...req,body:{mensaje:message}},res={status(n){status=n;return this},json(result){resolve({status,result});return this}};function invoke(i){if(i<hs.length)Promise.resolve(hs[i](r,res,()=>invoke(i+1))).catch(reject)}invoke(0)})}
 try{
  const a=await request("/otturn/conversar","mostrame los servicios");assert.equal(a.result.results[0].kind,"read");assert.equal(rpcCalls.length,0);
  const b=await request("/otturn/conversar","fijate si podemos coordinar las necesidades de un cliente");assert.equal(b.result.metrics.status,"free_limit");
  const c=await request("/otturn/comprender","fijate si podemos coordinar las necesidades de un cliente");assert.equal(c.result.understanding.intent,"clarify");
  const d=await request("/otturn/mensaje","revisame una cosa rara");assert.equal(d.result.success,true);
  assert.equal(network,0);assert.equal(rpcCalls.length,3);assert.equal(new Set(rpcCalls.map(x=>x.args.p_account)).size,1);assert.equal(rpcCalls.every(x=>x.name==="otturn_free_reserve_v2"),true);
 }finally{globalThis.fetch=oldFetch;for(const k of keys)if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}
});

test("Gratis, Básico and Premium retain the same Otturn allowance; verified scope only",async()=>{
 let requests=[];
 for(const plan of ["gratis","basico","premium"]){
  const db={...scopeDb({...biz,plan}),rpc:async(name,args)=>{requests.push({name,args});return {data:true}}};
  await createOtturnFreeBudget({db,req,env:verified,now:()=>now}).reserve({model:OTTURN_TOOL_MODEL,body,account});
 }
 assert.equal(requests.length,3);assert.equal(new Set(requests.map(x=>x.args.p_business)).size,1);
 assert.ok(requests.every(x=>x.args.p_business_limit===1600));
 const foreign={...req,auth:{...req.auth,negocioId:"22222222-2222-4222-8222-222222222200"}};
 const expired={...biz,plan:"premium",fecha_vencimiento:"2026-12-20"};
 for(const [r,actual] of [[foreign,biz],[{auth:{...req.auth,rol:"empleado"}},biz],[req,expired],[req,{...biz,activo:false}]]){
  const db={...scopeDb(actual),rpc:async()=>{throw Error("unauthorized attempted reserve")}};
  await assert.rejects(createOtturnFreeBudget({db,req:r,env:verified,now:()=>now}).reserve({model:OTTURN_TOOL_MODEL,body,account}),e=>e.code==="OTTURN_FREE_CONFIG");
 }
 const db={...scopeDb(),rpc:async(name,args)=>{assert.equal(args.p_business_limit,1600);return {data:true}}};
 await createOtturnFreeBudget({db,req,env:{...verified,OTTURN_FREE_BUSINESS_NEURONS:"999999"},now:()=>now}).reserve({model:OTTURN_TOOL_MODEL,body,account});
});
