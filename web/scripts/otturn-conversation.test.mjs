import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import {stripTypeScriptTypes} from "node:module"
const source=fs.readFileSync(new URL("../src/migrated/panel/otturn-conversation.ts",import.meta.url),"utf8")
const {parseConversationAnswer,conversationContext,requestConversation,conversationCards,canReviewCard}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64"))
const wire={success:true,handled:true,reply:"Hay dos propuestas y una consulta.",results:[
 {kind:"read",title:"Ingresos",lines:["$10.000"],command:"confirmar"},
 {kind:"draft",title:"Cancelar turno de Ana",lines:["Revisar el cobro"],command:"Cancelar turno de Ana el 2027-01-03"},
 {kind:"draft",title:"Pausar Corte",command:"Pausá el servicio Corte"},
 {kind:"clarify",title:"¿Qué día?",lines:["Indicá fecha exacta"]}
],contexto:{active:true,awaiting:"date",reference:"x".repeat(3000)}}
test("read-only payload never exposes command as a review card; multiple drafts remain distinct",()=>{
 const answer=parseConversationAnswer(wire)
 assert.equal(answer.results[0].command,undefined)
 let sequence=0
 const cards=conversationCards(answer,"demo",1000,300000,()=>String(++sequence))
 assert.deepEqual(cards.map(c=>c.command),wire.results.slice(1,3).map(r=>r.command))
 assert.equal(cards.length,2);assert.notEqual(cards[0].key,cards[1].key)
 assert.equal(canReviewCard(cards[0],"demo",1001,false,false),true)
 assert.equal(canReviewCard(cards[1],"demo",1001,true,false),false)
 assert.equal(canReviewCard(cards[0],"other",1001,false,false),false)
 assert.equal(canReviewCard(cards[0],"demo",301000,false,false),false)
})
test("404 and explicit flag disabled fall back, other failures never yield fallback",async()=>{
 const mock=status=>async()=>new Response(JSON.stringify({success:true,handled:false}),{status})
 assert.deepEqual(await requestConversation("https://mock.invalid","mock","hola",{active:false},mock(404)),{handled:false})
 assert.deepEqual(await requestConversation("https://mock.invalid","mock","hola",{active:false},mock(200)),{handled:false})
 await assert.rejects(requestConversation("https://mock.invalid","mock","hola",{active:false},mock(503)))
 await assert.rejects(requestConversation("https://mock.invalid","mock","hola",{active:false},async()=>new Response("invalid",{status:200})))
})
test("handled clarify and unsupported are displayed, never fallback or review",()=>{
 const answer=parseConversationAnswer({success:true,handled:true,reply:"Necesito aclaración",results:[{kind:"clarify",title:"Indicá la fecha"},{kind:"unsupported",title:"Abrí Agenda"}]})
 assert.equal(answer.handled,true)
 assert.deepEqual(conversationCards(answer,"demo",0,300000,()=>"id"),[])
})
test("bounded opaque server context and scoped endpoint body",async()=>{
 const ctx=conversationContext({...wire.contexto,client:"a".repeat(101),service:"Corte",unexpected:"private"})
 assert.deepEqual(ctx,{active:true,awaiting:"date",service:"Corte",reference:wire.contexto.reference})
 assert.equal(conversationContext({reference:"a".repeat(4097)}).reference,undefined)
 let requestCount=0
 const answer=await requestConversation("https://mock.invalid","mock","¿y mañana?",ctx,async(url,init)=>{
  requestCount++;assert.equal(url,"https://mock.invalid/otturn/conversar")
  assert.equal(init.method,"POST");assert.equal(init.headers.Authorization,"Bearer mock")
  assert.deepEqual(JSON.parse(init.body),{mensaje:"¿y mañana?",contexto:ctx})
  return new Response(JSON.stringify(wire))
 })
 assert.equal(requestCount,1);assert.equal(answer.contexto.reference.length,3000)
})
test("malformed or implicit-confirm draft is rejected rather than dispatchable",()=>{
 for(const command of [undefined,"confirmar","sí","dale","cancelar","a".repeat(501)]){
  assert.throws(()=>parseConversationAnswer({success:true,handled:true,reply:"x",results:[{kind:"draft",title:"x",command}]}))
 }
 assert.throws(()=>parseConversationAnswer({success:true,handled:true,results:[]}))
})
test("PanelAssistant integration keeps native model reply text display-only and legacy click explicit",()=>{
 const panel=fs.readFileSync(new URL("../src/migrated/panel/PanelAssistant.tsx",import.meta.url),"utf8")
 assert.match(panel,/if\(!legacy&&!pending&&token&&slug\)/)
 assert.match(panel,/const answer=await requestConversation/)
 assert.match(panel,/if\(answer\.handled\)\{[\s\S]*?if\(cards\.length\|\|replaces\)setToolCards[\s\S]*?return/)
 assert.match(panel,/try\{await send\(card\.command,false,true\)\}/)
 assert.match(panel,/if\(!legacy&&!phoneOnlyInput/)
 assert.match(panel,/button="Revisar" busy=\{busy\} disabled=\{toolLegacyPending\}/)
 assert.doesNotMatch(panel,/send\(answer\.reply/)
 assert.doesNotMatch(panel,/send\(result\.command/)
})

test("server-confirmed correction tags cards by opaque context reference",()=>{
 const first=parseConversationAnswer(wire),cards=conversationCards(first,"demo",0,300000,()=>"qa")
 assert.equal(cards[0].contextReference,wire.contexto.reference)
 const next=parseConversationAnswer({success:true,handled:true,reply:"",results:[{kind:"clarify",title:"¿Qué hora?"}],supersedesReference:wire.contexto.reference})
 assert.equal(next.supersedesReference,wire.contexto.reference)
 assert.equal(conversationCards(next,"demo",0,300000,()=>"id").length,0)
})
