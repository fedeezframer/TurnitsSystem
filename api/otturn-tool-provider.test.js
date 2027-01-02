import test from "node:test";
import assert from "node:assert/strict";
import { callOtturnTools, OTTURN_TOOL_MODEL, OTTURN_TOOL_TIMEOUT_MS } from "./otturn-tool-provider.js";

const env = { CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "mock-provider-token" };
const tools = [
  { type: "function", function: {
    name: "consultar_turnos", description: "Consulta de turnos por fecha.",
    parameters: { type: "object", properties: { fecha: { type: "string" } }, required: ["fecha"], additionalProperties: false },
    handler: "not-provider-data"
  }},
  { name: "aclarar", description: "Pide aclaración sin cambiar datos.",
    parameters: { type: "object", properties: { pregunta: { type: "string" } }, required: ["pregunta"], additionalProperties: false } }
];
const base = {
  message: "Consultá turnos de Juan, tel 351 555-1234, mail juan@example.com, 2027-01-04 a las 17:30, precio $1500000000",
  context: { active: true, client: "Juan", professional: "Ana", service: "Corte", date: "2027-01-04", time: "17:30",
     uid: "not-provider-data", ownerId: "not-provider-data", token: "not-provider-data", transcript: "not-provider-data",
     intent: "booking", area: "turnos", action: "consultar", period: "hoy" },
  tools, now: new Date("2027-01-01T01:30:00Z"), timezone: "America/Argentina/Buenos_Aires", env
};

function mocked(payload, overrides = {}) {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => payload };
  };
  return { requests, input: { ...base, ...overrides, fetchImpl } };
}

test("one native Cloudflare request; no credentials/context leaks or date/time/price redaction", async () => {
  const fixture=mocked({ success:true, result:{
    tool_calls:[{name:"consultar_turnos",arguments:{fecha:"2027-01-04"}}],
    usage:{prompt_tokens:123,completion_tokens:45},response:"IGNORAR TEXTO NO CONFIABLE"
  } });
  const result=await callOtturnTools(fixture.input);
  assert.equal(fixture.requests.length,1);
  const {url,options}=fixture.requests[0];
  assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+env.CLOUDFLARE_ACCOUNT_ID+"/ai/run/"+OTTURN_TOOL_MODEL);
  assert.equal(options.method,"POST");
  assert.equal(options.redirect,"error");
  assert.equal(options.headers.Authorization,"Bearer mock-provider-token");
  assert.equal(options.signal.aborted,false);
  const body=JSON.parse(options.body);
  assert.equal(body.max_tokens,450);
  assert.equal(body.stream,false);
  assert.equal(body.messages.length,2);
  assert.equal(body.messages[0].role,"system");
  assert.match(body.messages[0].content,/rioplatense/);
  assert.equal(body.tools.length,2);
  assert.deepEqual(Object.keys(body.tools[0]),["type","function"]);
  assert.deepEqual(Object.keys(body.tools[0].function),["name","description","parameters"]);
  assert.equal(body.tools[1].type,"function");
  assert.doesNotMatch(options.body,/mock-provider-token|not-provider-data|351\s*555|juan@example\.com/);
  const supplied=JSON.parse(body.messages[1].content);
  assert.equal(supplied.message,"Consultá turnos de Juan, tel [teléfono], mail [correo], 2027-01-04 a las 17:30, precio $1500000000");
  assert.equal(supplied.context.client,"Juan");
  assert.equal(supplied.context.professional,"Ana");
  assert.equal(supplied.context.date,"2027-01-04");
  assert.equal(supplied.clock.today,"2026-12-31");
  assert.equal(supplied.clock.localTime,"22:30");
  assert.equal(supplied.clock.timezone,"America/Argentina/Buenos_Aires");
  assert.deepEqual(result.calls,[{name:"consultar_turnos",args:{fecha:"2027-01-04"}}]);
  assert.deepEqual(result.usage,{inputTokens:123,outputTokens:45});
  assert.ok(Number.isFinite(result.durationMs)&&result.durationMs>=0);
  assert.deepEqual(Object.keys(result),["calls","usage","durationMs"]);
});

test("OpenAI-compatible result.choices and JSON string arguments are parsed; zero usage remains zero", async () => {
  const fixture=mocked({result:{choices:[{message:{content:"El turno se hizo",tool_calls:[
    {id:"native-call-1",type:"function",function:{name:"aclarar",arguments:'{"pregunta":"¿Qué día?"}'}}
  ]}}],usage:{input_tokens:12,output_tokens:0}}});
  const result=await callOtturnTools(fixture.input);
  assert.deepEqual(result.calls,[{name:"aclarar",args:{pregunta:"¿Qué día?"}}]);
  assert.deepEqual(result.usage,{inputTokens:12,outputTokens:0});
});

test("free text, prose-wrapped JSON and missing usage never become a call or estimated token usage", async () => {
  for(const result of [
    {response:'{"name":"consultar_turnos","arguments":{"fecha":"2027-01-04"}}'},
    {choices:[{message:{content:'\`\`\`json {"name":"aclarar","arguments":{}} \`\`\`'}}],usage:{prompt_tokens:"12",completion_tokens:3}},
    {tool_calls:[],response:"Creé el turno",usage:{total_tokens:100}}
  ]){
    const f=mocked({result});
    const actual=await callOtturnTools(f.input);
    assert.deepEqual(actual.calls,[]);
    assert.equal(actual.usage,null);
    assert.equal(f.requests.length,1);
  }
});

test("bad provider calls reject the entire batch; nothing is returned partially", async () => {
  const valid={name:"consultar_turnos",arguments:{fecha:"2027-01-04"}};
  const cases=[
    {tool_calls:[valid,{name:"no_registrada",arguments:{}}]},
    {tool_calls:[{name:"consultar_turnos",arguments:'\`\`\`{} \`\`\`'}]},
    {tool_calls:[{name:"consultar_turnos",arguments:'{"__proto__":"bad"}'}]},
    {tool_calls:[{name:"consultar_turnos",arguments:'{"constructor":"bad"}'}]},
    {tool_calls:Array(5).fill(valid)},
    {tool_calls:[{name:"consultar_turnos",arguments:{fecha:{nested:1}}}]},
    {tool_calls:[{name:"consultar_turnos",arguments:{fecha:"x".repeat(501)}}]},
    {tool_calls:[{name:"consultar_turnos",arguments:{values:[{nested:1}]}}]},
    {tool_calls:[{name:"consultar_turnos",arguments:{values:Array(9).fill("x")}}]},
    {tool_calls:[{name:"consultar_turnos",arguments:null}]},
    {tool_calls:[{name:"consultar_turnos",arguments:"[1,2]"}]},
    {tool_calls:[{type:"other",name:"consultar_turnos",arguments:{}}]},
    {tool_calls:[{name:"consultar_turnos",arguments:{},function:{name:"aclarar",arguments:{}}}]},
    {tool_calls:"not-native"},
    {choices:{0:{message:{tool_calls:[valid]}}}},
    {choices:[{},{}]},
    {tool_calls:[valid],choices:[{message:{tool_calls:[{name:"consultar_turnos",arguments:{fecha:"2027-01-05"}}]}}]}
  ];
  for (const result of cases) {
    const f=mocked({result});
    await assert.rejects(()=>callOtturnTools(f.input),{code:"OTTURN_PROVIDER_INVALID"});
    assert.equal(f.requests.length,1);
  }
  const f=mocked({result:{tool_calls:Array(4).fill(valid)}});
  assert.equal((await callOtturnTools(f.input)).calls.length,4);
});

test("configuration and input errors stop before fetch; HTTP/network errors do not retry or leak details", async () => {
  for(const overrides of [
    {env:{}}, {env:{...env,CLOUDFLARE_ACCOUNT_ID:"wrong"}}, {message:" "}, {message:"a".repeat(501)},
    {timezone:"Invalid/Zone"}, {now:new Date("invalid")}, {tools:[]},{tools:[tools[0],tools[0]]}
  ]){
    const f=mocked({result:{}},overrides);
    await assert.rejects(()=>callOtturnTools(f.input));
    assert.equal(f.requests.length,0);
  }
  let hits=0;
  await assert.rejects(()=>callOtturnTools({...base,fetchImpl:async()=>{hits++;throw new Error("SECRET should not leak")}}),
     error=>error.code==="OTTURN_PROVIDER_HTTP"&&!/SECRET/.test(error.message));
  assert.equal(hits,1);
  await assert.rejects(()=>callOtturnTools({...base,fetchImpl:async()=>{hits++;return {ok:false,status:503,json:async()=>{throw Error("unread")}}}}),{code:"OTTURN_PROVIDER_HTTP"});
  assert.equal(hits,2);
  await assert.rejects(()=>callOtturnTools({...base,fetchImpl:async()=>new Response("invalid json",{status:200})}),{code:"OTTURN_PROVIDER_INVALID"});
  await assert.rejects(()=>callOtturnTools({...base,fetchImpl:async()=>new Response("x".repeat(130*1024),{status:200})}),{code:"OTTURN_PROVIDER_INVALID"});
});

test("the request is aborted at 8s, with no retry", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  let hits=0,signal;
  const pending=callOtturnTools({...base,fetchImpl:(_url,options)=>{
    hits++;signal=options.signal;
    return new Promise(()=>{});
  }});
  const rejected=assert.rejects(pending,{code:"OTTURN_PROVIDER_TIMEOUT"});
  assert.equal(hits,1);
  assert.equal(signal.aborted,false);
  assert.equal(OTTURN_TOOL_TIMEOUT_MS,8000);
  t.mock.timers.tick(OTTURN_TOOL_TIMEOUT_MS);
  await rejected;
  assert.equal(signal.aborted,true);
  assert.equal(hits,1);
});

test("actual Cloudflare dual response: identical direct and OpenAI mirrors parse once, mismatches fail closed",async()=>{
  const direct={name:"consultar_turnos",arguments:{fecha:"2027-01-04"}};
  const compatible={id:"call-qa",type:"function",function:{name:"consultar_turnos",arguments:'{"fecha":"2027-01-04"}'}};
  const fixture=mocked({result:{tool_calls:[direct],choices:[{message:{tool_calls:[compatible]}}],response:null,usage:{prompt_tokens:7498,completion_tokens:16,neurons:203.231}}});
  const result=await callOtturnTools(fixture.input);
  assert.deepEqual(result.calls,[{name:"consultar_turnos",args:{fecha:"2027-01-04"}}]);
  assert.deepEqual(result.usage,{inputTokens:7498,outputTokens:16});
  for(const bad of [{tool_calls:[direct],choices:[{message:{tool_calls:[{...compatible,function:{...compatible.function,arguments:'{"fecha":"2027-01-05"}'}}]}}]},{tool_calls:[direct, direct],choices:[{message:{tool_calls:[compatible]}}]}]){
    await assert.rejects(()=>callOtturnTools(mocked({result:bad}).input),{code:"OTTURN_PROVIDER_INVALID"});
  }
});