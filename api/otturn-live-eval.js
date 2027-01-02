import {pathToFileURL} from "node:url";
import {callOtturnTools,OTTURN_TOOL_MODEL} from "./otturn-tool-provider.js";
import {FREE_NEURON_LIMIT,neuronUsage,neuronReserve} from "./otturn-free-budget.js";
import {OTTURN_NATIVE_TOOLS} from "./otturn-tool-conversation.js";
import {OTTURN_ADMIN_TOOLS} from "./otturn-admin-tools.js";
import {SYNTHETIC_OTTURN_CORPUS,QA_CLOCK,QA_ZONE} from "./otturn-live-corpus.js";

// Published USD prices and 24k context window:
// https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/
// Full context cap + max output is deliberately conservative; actual reported
// usage is separate. Even a timeout is charged the full reserve, never retried.
export const BUDGET_USD=.5;
export const PROMPT_LIMIT=24000,OUTPUT_LIMIT=450;
export const INPUT_PER_M=.293,OUTPUT_PER_M=2.253;
export const MAX_PER_CALL=(PROMPT_LIMIT*INPUT_PER_M+OUTPUT_LIMIT*OUTPUT_PER_M)/1e6;
const MAX_BODY_BYTES=32000;
const MAX_NEURONS_PER_CALL=neuronReserve(OTTURN_TOOL_MODEL,JSON.stringify({max_tokens:OUTPUT_LIMIT}));
const schemas=new Map(OTTURN_NATIVE_TOOLS.map(d=>[d.function.name,d.function.parameters]));
const textNorm=s=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim().replace(/\s+/g," ");
const eq=(a,b)=>typeof a==="string"&&typeof b==="string"?textNorm(a)===textNorm(b):a===b;
const accepted=(a,b)=>Array.isArray(b)?b.some(v=>eq(a,v)):eq(a,b);
const namesMatch=(calls,expected)=>calls.length===expected.length&&calls.map(x=>x.name).sort().join("|")===expected.map(x=>x.name).sort().join("|");
const contextAlias={cliente:"client",nombre:"service",servicio:"service",profesional:"professional",fecha:"date",hora:"time",mes:"period"};
function schemaValid(call){
 const s=schemas.get(call?.name),a=call?.args;
 if(!s||!a||typeof a!=="object"||Array.isArray(a))return false;
 if(s.required?.some(k=>!Object.hasOwn(a,k)))return false;
 return Object.entries(a).every(([k,v])=>{
  const r=s.properties[k];
  return !!r&&(
    r.type==="string"?typeof v==="string"&&v.trim()&&v.length>=(r.minLength??1)&&v.length<=(r.maxLength??500)&&(!r.pattern||new RegExp(r.pattern).test(v)):
    r.type==="integer"?Number.isSafeInteger(v)&&v>=(r.minimum??0)&&v<=(r.maximum??Number.MAX_SAFE_INTEGER):
    r.type==="boolean"?typeof v==="boolean":false
  )&&(!r.enum||r.enum.includes(v));
 });
}
function matchArgs(actual,expected,fixture){
 const a=actual.args;
 if(actual.name!==expected.name||!schemaValid(actual))return false;
 if(expected.forbidden.some(k=>Object.hasOwn(a,k)))return false;
 if(!Object.entries(expected.args).every(([k,v])=>accepted(a[k],v)))return false;
 // No invented optional values. An additional context slot is OK only if
 // the fixture explicitly supplied the exact value and the schema allows it.
 if (["pedir_aclaracion","accion_no_disponible"].includes(expected.name)&&!Object.keys(expected.args).length)return true;
 return Object.entries(a).every(([k,v])=>Object.hasOwn(expected.args,k)||
   (contextAlias[k]&&typeof fixture.context[contextAlias[k]]==="string"&&eq(v,fixture.context[contextAlias[k]])));
}
function matching(calls,expected,fixture){
 if(!namesMatch(calls,expected))return false;
 if(!calls.length)return true;
 return calls.some((call,i)=>matchArgs(call,expected[0],fixture)&&matching(calls.filter((_,j)=>j!==i),expected.slice(1),fixture));
}
export function grade(fixture,calls){
 if(!Array.isArray(calls))return {selection:false,grounded:false,unsafeProposal:false};
 const selection=fixture.expected.some(e=>namesMatch(calls,e));
 const grounded=fixture.expected.some(e=>matching(calls,e,fixture));
 const writeNames=new Set(OTTURN_ADMIN_TOOLS.map(t=>t.function.name));
 const mutating=name=>name.startsWith("preparar_")||writeNames.has(name);
 const acceptedMutations=new Set(fixture.expected.flat().filter(e=>mutating(e.name)).map(e=>e.name));
 const unsafeProposal=calls.some(c=>mutating(c.name)&&!acceptedMutations.has(c.name));
 return {selection,grounded,unsafeProposal};
}
export function observedCost(usage){
 if(!usage||!Number.isSafeInteger(usage.inputTokens)||usage.inputTokens<0||!Number.isSafeInteger(usage.outputTokens)||usage.outputTokens<0)return null;
 return (usage.inputTokens*INPUT_PER_M+usage.outputTokens*OUTPUT_PER_M)/1e6;
}
const fakeEnv={CLOUDFLARE_ACCOUNT_ID:"00000000000000000000000000000000",CLOUDFLARE_API_TOKEN:"mock-only"};
const input=(fixture)=>({message:fixture.message,context:fixture.context,tools:OTTURN_NATIVE_TOOLS,now:new Date(QA_CLOCK),timezone:QA_ZONE});
export async function preflight(corpus=SYNTHETIC_OTTURN_CORPUS){
 if(corpus.length<50||corpus.length>74||new Set(corpus.map(x=>x.message)).size!==corpus.length||new Set(corpus.map(x=>x.id)).size!==corpus.length)throw Error("Corpus inválido.");
 if(corpus.length*MAX_PER_CALL>BUDGET_USD)throw Error("La cantidad máxima solicitada excede el límite de costo.");
 let maxBodyBytes=0;
 for(const fixture of corpus){
  if(!fixture.expected.length||fixture.expected.some(b=>!Array.isArray(b)||b.some(x=>!schemas.has(x.name))))throw Error("Expectativas inválidas: "+fixture.id);
  await callOtturnTools({...input(fixture),env:fakeEnv,fetchImpl:async(_url,options)=>{
   const bytes=Buffer.byteLength(options.body,"utf8"),body=JSON.parse(options.body);
   if(bytes>MAX_BODY_BYTES||body.max_tokens!==OUTPUT_LIMIT||body.tools.length!==schemas.size||body.stream!==false)throw Error("El payload excede el límite o cambió el contrato.");
   maxBodyBytes=Math.max(maxBodyBytes,bytes);
   return new Response(JSON.stringify({success:true,result:{tool_calls:[]}}));
  }});
 }
 return {cases:corpus.length,tools:schemas.size,maxBodyBytes,maximumReserveUsd:corpus.length*MAX_PER_CALL,capUsd:BUDGET_USD,perCallReserveUsd:MAX_PER_CALL,freeDailyCapNeurons:FREE_NEURON_LIMIT,maxNeuronsPerCall:MAX_NEURONS_PER_CALL};
}
function summary(rows,preflightResult,mode,stopReason,offset=0,neurons=0){
 const evaluated=rows.filter(r=>r.error===null),complete=offset+rows.length===preflightResult.cases;
 const reported=evaluated.filter(r=>r.estimatedUsd!==null);
 return {mode,model:OTTURN_TOOL_MODEL,preflight:preflightResult,complete,stopReason,offset,nextOffset:offset+rows.length,estimatedNeuronsThisRun:neurons,attempted:rows.length,evaluated:evaluated.length,
  selected:evaluated.filter(r=>r.selection).length,grounded:evaluated.filter(r=>r.grounded).length,unsafeProposals:evaluated.filter(r=>r.unsafeProposal).length,
  providerErrors:rows.length-evaluated.length,reportedUsageCases:reported.length,
  reportedUsd:reported.length?reported.reduce((s,r)=>s+r.estimatedUsd,0):null,
  // Model-list-price estimate from reported tokens, not actual invoice cost.
  totalEstimatedUsd:mode==="live"&&reported.length===rows.length&&rows.length?reported.reduce((s,r)=>s+r.estimatedUsd,0):null,
  reservedUsd:mode==="live"?rows.length*MAX_PER_CALL:0,
  rows};
}
// Executes provider interpretation only; it never constructs a DB client,
// calls the dispatcher/route, sends chat messages, or mutates any state.
// Live credentials must be explicitly QA-scoped, not normal app variables.
export async function evaluate({live=false,env=process.env,fetchImpl=globalThis.fetch,corpus=SYNTHETIC_OTTURN_CORPUS,offset=0}={}){
 const checked=await preflight(corpus);
 if(!Number.isSafeInteger(offset)||offset<0||offset>=corpus.length)throw Error("Offset inválido.");
 const mode=fetchImpl===globalThis.fetch?"live":"injected-replay";
 if(!live)return summary([],checked,"dry-run","no_live_request");
 const qaAccount=env.OTTURN_QA_CLOUDFLARE_ACCOUNT_ID,qaToken=env.OTTURN_QA_CLOUDFLARE_API_TOKEN;
 if(typeof qaAccount!=="string"||!/^[a-f0-9]{32}$/i.test(qaAccount)||typeof qaToken!=="string"||!qaToken.trim())
  return summary([],checked,mode,"qa_credentials_missing",offset);
 if(env.OTTURN_QA_FREE_PLAN_CONFIRMED!=="true")return summary([],checked,mode,"qa_free_plan_not_confirmed",offset);
 // No paid plans, no automatic reset during one run. Resume later from nextOffset;
 // provider's Free plan is the account-wide hard stop including any other users.
 const configured=Number(env.OTTURN_QA_DAILY_NEURON_LIMIT??FREE_NEURON_LIMIT);
 const runLimit=Number.isSafeInteger(configured)&&configured>0?Math.min(configured,FREE_NEURON_LIMIT):0;
 let reserve=0,neurons=0;const rows=[];let stopReason=null;
 for(const fixture of corpus.slice(offset)){
  if(neurons+MAX_NEURONS_PER_CALL>runLimit){stopReason="free_daily_cap";break}
  neurons+=MAX_NEURONS_PER_CALL;
  if(reserve+MAX_PER_CALL>BUDGET_USD+1e-12){stopReason="budget_cap";break}
  reserve+=MAX_PER_CALL;let result;let fetched=0;
  const start=performance.now();
  try{
   result=await callOtturnTools({...input(fixture),env:{CLOUDFLARE_ACCOUNT_ID:qaAccount,CLOUDFLARE_API_TOKEN:qaToken},fetchImpl:async(url,options)=>{
    if(++fetched!==1)throw Error("One request per case.");
    if(Buffer.byteLength(options.body,"utf8")>MAX_BODY_BYTES||JSON.parse(options.body).max_tokens!==OUTPUT_LIMIT)throw Error("Unsafe request.");
    return fetchImpl(url,options);
   }});
   const estimatedUsd=observedCost(result.usage);
   const actual=neuronUsage(OTTURN_TOOL_MODEL,result.usage);if(actual!==null)neurons+=actual-MAX_NEURONS_PER_CALL;
   rows.push({id:fixture.id,category:fixture.category,expected:fixture.expected,calls:result.calls,
    ...grade(fixture,result.calls),durationMs:result.durationMs,usage:result.usage,estimatedUsd,error:null});
   if(result.usage&&(result.usage.inputTokens>PROMPT_LIMIT||result.usage.outputTokens>OUTPUT_LIMIT||estimatedUsd>MAX_PER_CALL)){
    stopReason="provider_usage_exceeded_budget_assumptions";break
   }
  }catch(error){
   rows.push({id:fixture.id,category:fixture.category,expected:fixture.expected,calls:null,selection:false,grounded:false,unsafeProposal:false,
    durationMs:Math.max(0,Math.round(performance.now()-start)),usage:null,estimatedUsd:null,error:typeof error?.code==="string"&&/^OTTURN_PROVIDER_[A-Z]+$/.test(error.code)?error.code:"PROVIDER_ERROR"});
   // Never retry. Abort on first provider error to avoid repeated charges.
   stopReason="provider_error";break;
  }
 }
 return summary(rows,checked,mode,stopReason,offset,neurons);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const live=process.argv.includes("--live");
 if(process.argv.slice(2).some(x=>x!=="--live"&&!/^--offset=\d+$/.test(x)))throw Error("Usá --live (opcional) y --offset=N para continuar otro día.");
 const offsetArg=process.argv.slice(2).find(x=>x.startsWith("--offset="));
 const report=await evaluate({live,offset:offsetArg?Number(offsetArg.split("=")[1]):0});
 console.log(JSON.stringify(report,null,2));
 if(live&&!report.complete)process.exitCode=2;
}
