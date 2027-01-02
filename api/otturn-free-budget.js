import {createHash,randomUUID} from "node:crypto";

// Workers AI pricing (neurons per million tokens), 10k/day Free:
 // https://developers.cloudflare.com/workers-ai/platform/pricing/
export const FREE_NEURON_LIMIT=8000; // 20% headroom, shared across Otturn instances and both models.
const RATES={
 "@cf/meta/llama-3.3-70b-instruct-fp8-fast":{input:26668,output:204805,maxInput:24000,maxOutput:450},
 "@cf/meta/llama-3.1-8b-instruct-fp8-fast":{input:4119,output:34868,maxInput:36000,maxOutput:240}
};
export const freeBudgetError=(code="OTTURN_FREE_LIMIT")=>Object.assign(new Error("Otturn está en modo gratuito. Las consultas básicas siguen disponibles."),{code});
export const isFreeBudgetError=e=>typeof e?.code==="string"&&/^OTTURN_FREE_(?:LIMIT|CONFIG|UNAVAILABLE)$/.test(e.code);
export function neuronUsage(model,usage){
 const rate=RATES[model];if(!rate||!usage||!Number.isSafeInteger(usage.inputTokens)||usage.inputTokens<1||!Number.isSafeInteger(usage.outputTokens)||usage.outputTokens<0)return null;
 const value=Math.ceil((usage.inputTokens*rate.input+usage.outputTokens*rate.output)/1e6);
 return Number.isSafeInteger(value)&&value>0?value:null;
}
export function neuronReserve(model,body){
 const rate=RATES[model];
 if(!rate||typeof body!=="string"||Buffer.byteLength(body,"utf8")>32000)throw freeBudgetError("OTTURN_FREE_CONFIG");
 let parsed;try{parsed=JSON.parse(body)}catch{throw freeBudgetError("OTTURN_FREE_CONFIG")}
 if(!Number.isInteger(parsed.max_tokens)||parsed.max_tokens<1||parsed.max_tokens>rate.maxOutput)throw freeBudgetError("OTTURN_FREE_CONFIG");
 return neuronUsage(model,{inputTokens:rate.maxInput,outputTokens:parsed.max_tokens});
}
export function providerUsage(payload){
 for(const u of [payload?.result?.usage,payload?.usage]){
  if(!u)continue;
  const inputTokens=u.prompt_tokens??u.input_tokens,outputTokens=u.completion_tokens??u.output_tokens;
  if(Number.isSafeInteger(inputTokens)&&inputTokens>0&&Number.isSafeInteger(outputTokens)&&outputTokens>=0)return {inputTokens,outputTokens};
 }
 return null;
}
// Only the server calls these RPCs. They atomically reserve before inference and
// settle once against reported usage; a failed/uncertain call keeps its reserve.
async function rpcBounded(db,name,args){let timer;try{return await Promise.race([db.rpc(name,args),new Promise((_,reject)=>{timer=setTimeout(()=>reject(freeBudgetError("OTTURN_FREE_UNAVAILABLE")),2000)})])}finally{clearTimeout(timer)}}
export function createOtturnFreeBudget({db,env=process.env,now=()=>new Date()}={}){
 return {
  async reserve({model,body,account}){
   // An operator must confirm Cloudflare account is actually Workers Free;
   // a local threshold cannot guarantee zero billing on a paid shared account.
   if(env.OTTURN_CLOUDFLARE_FREE_CONFIRMED!=="true"||!db||!/^[0-9a-f]{32}$/i.test(account||""))throw freeBudgetError("OTTURN_FREE_CONFIG");
   const t=now();if(t.getUTCHours()===23&&t.getUTCMinutes()===59&&t.getUTCSeconds()>=30)throw freeBudgetError();
   const amount=neuronReserve(model,body),key=createHash("sha256").update(account.toLowerCase()).digest("hex"),id=randomUUID();
   const configured=Number(env.OTTURN_FREE_DAILY_NEURONS??FREE_NEURON_LIMIT);
   const limit=Number.isInteger(configured)&&configured>0?Math.min(configured,FREE_NEURON_LIMIT):0;
   if(!limit||amount>limit)throw freeBudgetError();
   let result;try{result=await rpcBounded(db,"otturn_free_reserve",{p_account:key,p_request:id,p_neurons:amount,p_limit:limit})}catch{throw freeBudgetError("OTTURN_FREE_UNAVAILABLE")}
   if(result?.error||typeof result?.data!=="boolean")throw freeBudgetError("OTTURN_FREE_UNAVAILABLE");
   if(!result.data)throw freeBudgetError();
   let settled=false;
   return async usage=>{
    if(settled)return;settled=true;
    const actual=neuronUsage(model,usage);
    if(actual===null||actual>1000000)return; // missing telemetry, keep the full reservation.
    try{await rpcBounded(db,"otturn_free_settle",{p_account:key,p_request:id,p_neurons:actual})}catch{/* keep reservation, never retry inference */}
   };
  }
 };
}
