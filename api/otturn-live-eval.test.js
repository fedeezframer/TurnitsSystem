import test from "node:test";
import assert from "node:assert/strict";
import {grade,evaluate,preflight,observedCost,MAX_PER_CALL} from "./otturn-live-eval.js";
import {SYNTHETIC_OTTURN_CORPUS as corpus} from "./otturn-live-corpus.js";
const fixture=id=>corpus.find(c=>c.id===id);
const success=(calls,usage={prompt_tokens:1234,completion_tokens:30})=>new Response(JSON.stringify({success:true,result:{tool_calls:calls.map(c=>({name:c.name,arguments:JSON.stringify(c.args)})),usage}}));
const qaEnv={OTTURN_QA_CLOUDFLARE_ACCOUNT_ID:"a".repeat(32),OTTURN_QA_CLOUDFLARE_API_TOKEN:"non-real-fixture",OTTURN_QA_FREE_PLAN_CONFIRMED:"true"};
test("60 unique synthetic prompts fit full-context reserve under USD 0.50 with actual provider schema",async()=>{
 const p=await preflight();
 assert.equal(p.cases,60);assert.equal(p.tools,36);assert.ok(p.maximumReserveUsd<=.5);assert.ok(p.maxBodyBytes<32000);assert.ok(MAX_PER_CALL<.009);
});
test("dry run and normal production-style variables cannot send inference",async()=>{
 const noFetch=()=>{throw Error("Must not send")};
 assert.equal((await evaluate({fetchImpl:noFetch})).attempted,0);
 const r=await evaluate({live:true,env:{CLOUDFLARE_ACCOUNT_ID:"a".repeat(32),CLOUDFLARE_API_TOKEN:"not-QA"},fetchImpl:noFetch});
 assert.equal(r.stopReason,"qa_credentials_missing");assert.equal(r.attempted,0);
});
test("selection, grounded params, context, schema and unsafe proposals are distinct",()=>{
 assert.deepEqual(grade(fixture("26"),[{name:"preparar_edicion_servicio",args:{servicio:"Ritual Lunar",campo:"precio",valor:18500}}]),{selection:true,grounded:true,unsafeProposal:false});
 assert.equal(grade(fixture("26"),[{name:"preparar_edicion_servicio",args:{servicio:"Ritual Lunar",campo:"precio",valor:18000}}]).grounded,false);
 assert.equal(grade(fixture("26"),[{name:"preparar_edicion_servicio",args:{servicio:"Ritual Lunar",campo:"precio",valor:18500,slug:"other"}}]).grounded,false);
 assert.equal(grade(fixture("48"),[{name:"preparar_cancelacion",args:{cliente:"Tilo Estelar"}}]).unsafeProposal,true);
 assert.equal(grade(fixture("42"),[{name:"bloquear_dia",args:{fecha:"2027-01-05"}}]).unsafeProposal,true);
 assert.equal(grade(fixture("48"),[{name:"pedir_aclaracion",args:{campo:"accion"}}]).grounded,true);
 assert.equal(grade(fixture("43"),[{name:"preparar_reserva",args:{hora:"16:30",cliente:"Sol Prisma"}}]).grounded,true);
 assert.equal(grade(fixture("43"),[{name:"preparar_reserva",args:{hora:"16:30",cliente:"Luma Boreal"}}]).grounded,false);
 assert.equal(grade(fixture("57"),[{name:"listar_servicios",args:{}},{name:"listar_profesionales",args:{}}]).grounded,true);
});
test("full synthetic provider replay is labeled as injected, never network; exact per-call costs",async()=>{
 let i=0;
 const r=await evaluate({live:true,env:qaEnv,fetchImpl:async(_url,options)=>{
  assert.equal(JSON.parse(JSON.parse(options.body).messages[1].content).message,corpus[i].message);
  const expected=corpus[i++].expected[0].map(x=>({name:x.name,args:Object.fromEntries(Object.entries(x.args).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]))}));
  return success(expected);
 }});
 assert.equal(r.mode,"injected-replay");assert.equal(r.totalEstimatedUsd,null);assert.equal(r.reservedUsd,0);assert.equal(r.attempted,60);assert.equal(r.evaluated,60);assert.equal(r.grounded,60);
 assert.equal(r.providerErrors,0);assert.equal(r.unsafeProposals,0);assert.equal(r.reportedUsageCases,60);
 assert.ok(Math.abs(r.reportedUsd-60*observedCost({inputTokens:1234,outputTokens:30}))<1e-10);
});
test("provider failure stops after first attempt; null usage never becomes zero",async()=>{
 let n=0;const r=await evaluate({live:true,env:qaEnv,fetchImpl:async()=>{n++;return new Response("not JSON",{status:500})}});
 assert.equal(n,1);assert.equal(r.stopReason,"provider_error");assert.equal(r.reportedUsd,null);assert.equal(r.totalEstimatedUsd,null);
 assert.equal(observedCost(null),null);
});

test("QA live refuses an unverified Free plan and stops at the daily neuron cap",async()=>{
 const missing=await evaluate({live:true,env:{...qaEnv,OTTURN_QA_FREE_PLAN_CONFIRMED:"false"},fetchImpl:()=>{throw Error("no fetch")}});
 assert.equal(missing.stopReason,"qa_free_plan_not_confirmed");assert.equal(missing.attempted,0);
 let calls=0;const paused=await evaluate({live:true,env:qaEnv,fetchImpl:async()=>{calls++;return success([],{prompt_tokens:24000,completion_tokens:450})}});
 assert.equal(paused.stopReason,"free_daily_cap");assert.ok(calls>0&&calls<60);assert.ok(paused.estimatedNeuronsThisRun<=8000);assert.equal(paused.nextOffset,calls);
 const resumed=await evaluate({live:true,offset:paused.nextOffset,env:qaEnv,fetchImpl:async()=>success([])});
 assert.equal(resumed.offset,calls);assert.equal(resumed.nextOffset,60);assert.equal(resumed.complete,true);
});

test("reduce evaluation quota after earlier calls without allowing a higher daily limit",async()=>{
 let count=0;const r=await evaluate({live:true,env:{...qaEnv,OTTURN_QA_DAILY_NEURON_LIMIT:"1000"},fetchImpl:async()=>{count++;return success([],{prompt_tokens:24000,completion_tokens:450})}});
 assert.equal(count,1);assert.equal(r.stopReason,"free_daily_cap");assert.ok(r.estimatedNeuronsThisRun<=1000);
 const stopped=await evaluate({live:true,env:{...qaEnv,OTTURN_QA_DAILY_NEURON_LIMIT:"0"},fetchImpl:()=>{throw Error("no fetch")}});assert.equal(stopped.attempted,0);
});