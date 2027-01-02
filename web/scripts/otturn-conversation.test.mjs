import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import {stripTypeScriptTypes} from "node:module"
const source=fs.readFileSync(new URL("../src/migrated/panel/otturn-conversation.ts",import.meta.url),"utf8")
const {parseConversationAnswer,conversationContext,requestConversation,conversationCards,canReviewCard,confirmNativeProposal,definitiveNativeRejection,nativePendingKey,nativeAdminSection,isNativeAdminRefresh}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64"))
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
 assert.match(panel,/else if\(card\.command\)await send\(card\.command,false,true\)/)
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

const signed={kind:"draft",title:"Bloquear día",lines:["Fecha: 2027-01-03","Alcance: negocio"],proposalToken:"opaque."+ "x".repeat(20000),actionType:"bloquear_dia"}
const nativeAnswer=(results)=>parseConversationAnswer({success:true,handled:true,reply:"Revisá las propuestas.",results})
test("signed native review and recurrence cards preserve individual payloads and scope",()=>{
 const rows=[signed,...Array.from({length:6},(_,index)=>({kind:"draft",title:"Turno "+index,command:"Agendá a Ana el 2027-01-0"+(index+3)+" a las 10:00"}))]
 let next=0
 const cards=conversationCards(nativeAnswer(rows),"demo",100,300000,()=>String(++next))
 assert.equal(cards.length,7)
 assert.equal(cards[0].proposalToken,signed.proposalToken)
 assert.equal(cards[0].command,undefined)
 assert.equal(cards[0].actionType,"bloquear_dia")
 assert.deepEqual(cards.slice(1).map(card=>card.command),rows.slice(1).map(row=>row.command))
 assert.equal(nativePendingKey(cards[0]),"excepciones")
 assert.equal(nativePendingKey({...cards[0],actionType:"cambiar_horario_semanal"}),"horarios")
 assert.equal(nativePendingKey({...cards[0],actionType:"renombrar_profesional"}),"equipo")
 assert.equal(nativePendingKey({...cards[0],actionType:"agregar_lista_espera"}),undefined)
})
test("native token and canonical command are mutually exclusive, unknown admin types rejected",()=>{
 for(const row of [
  {...signed,command:"Pausá el servicio Corte"},
  {...signed,proposalToken:undefined},
  {...signed,proposalToken:"x".repeat(24001)},
  {...signed,proposalToken:" opaque "},
  {...signed,actionType:"url_arbitraria"},
  {...signed,actionType:undefined}
 ])assert.throws(()=>nativeAnswer([row]))
})
test("native confirmation sends token only, strict success and stable token on retry",async()=>{
 const [card]=conversationCards(nativeAnswer([signed]),"demo",0,300000,()=>"id")
 const calls=[]
 const uncertain=Object.assign(Error("connection reset"),{status:503})
 const request=async(path,body,method)=>{
  calls.push({path,body,method})
  if(calls.length===1)throw uncertain
  return {success:true,reply:"Día bloqueado",repeated:true}
 }
 await assert.rejects(confirmNativeProposal(card,request),uncertain)
 assert.equal(definitiveNativeRejection(uncertain),false)
 assert.deepEqual(await confirmNativeProposal(card,request),{reply:"Día bloqueado",repeated:true})
 assert.deepEqual(calls[0],calls[1])
 assert.deepEqual(calls[0],{path:"/otturn/confirmar-herramienta",body:{token:signed.proposalToken},method:"POST"})
 await assert.rejects(confirmNativeProposal(card,async()=>({success:true})))
 await assert.rejects(confirmNativeProposal(card,async()=>({success:false,reply:"no"})))
 for(const status of [400,401,403,404,409,410,422])assert.equal(definitiveNativeRejection({status}),true)
 for(const status of [408,425,429,500,503,200])assert.equal(definitiveNativeRejection({status}),false)
 assert.equal(definitiveNativeRejection(Error("network")),false)
})
test("native review is local and confirmation guarded; no second card while pending",()=>{
 const panel=fs.readFileSync(new URL("../src/migrated/panel/PanelAssistant.tsx",import.meta.url),"utf8")
 const review=panel.slice(panel.indexOf("const reviewToolCard="),panel.indexOf("const submit="))
 assert.match(review,/if\(card\.proposalToken\)\{\s*setNativeReview/)
 assert.doesNotMatch(review,/confirmNativeProposal|requestAction|fetch\(/)
 assert.match(panel,/if\(nativeReviewRef\.current\)\{await confirmNativeReview\(\);return\}/)
 assert.match(panel,/const toolLegacyPending=!!\(nativeReview\|\|/)
 assert.match(panel,/scopeMatches=\(\)=>review\.card\.business===MenuFooter_getSlug\(\)&&review\.auth===MenuFooter_getToken\(\)/)
 assert.match(panel,/if\(pendingKey&&TurnitsGlobalSaveManager_get\(\)\?\.getPending\(pendingKey\)\)/)
 assert.match(panel,/if\(definitiveNativeRejection\(error\)\)\{\s*setNativeReview\(undefined\)/)
 assert.doesNotMatch(panel,/localStorage\.setItem\([^\n]*proposalToken/)
 assert.match(panel,/nativeReview&&<ReviewCard title=\{nativeReview\.card\.title\} button="Confirmar cambio"/)
})

test("confirmed admin refresh is limited to the matching business and section",()=>{
 const evt=(actionType,business="demo")=>new CustomEvent("otturn_admin_actualizado",{detail:{actionType,business}})
 assert.equal(nativeAdminSection("cambiar_horario_semanal"),"horarios")
 assert.equal(nativeAdminSection("bloquear_franja"),"excepciones")
 assert.equal(nativeAdminSection("crear_colaborador"),"equipo")
 assert.equal(nativeAdminSection("quitar_lista_espera"),"lista_espera")
 assert.equal(isNativeAdminRefresh(evt("bloquear_dia"),"demo","excepciones"),true)
 assert.equal(isNativeAdminRefresh(evt("bloquear_dia"),"demo","horarios"),false)
 assert.equal(isNativeAdminRefresh(evt("bloquear_dia","other"),"demo","excepciones"),false)
 assert.equal(isNativeAdminRefresh(evt("renombrar_profesional"),"demo","equipo"),true)
 assert.equal(isNativeAdminRefresh(evt("agregar_lista_espera"),"demo","equipo"),false)
 assert.equal(isNativeAdminRefresh(new Event("otturn_admin_actualizado"),"demo","equipo"),false)
})
test("panel refresh handlers retain local drafts and ignore stale async responses",()=>{
 const horarios=fs.readFileSync(new URL("../src/migrated/panel/horarios.tsx",import.meta.url),"utf8")
 const equipo=fs.readFileSync(new URL("../src/migrated/panel/equipo.tsx",import.meta.url),"utf8")
 assert.match(horarios,/weeklyDraftBusy.current \|\| !!TurnitsGlobalSaveManager_get\(\)\?\.getPending\("horarios"\)/)
 assert.match(horarios,/exceptionsDraftBusy.current = !!selectedKey/)
 assert.match(horarios,/if \(disposed \|\| \(refresh && blocked\(\)\)\) return/)
 assert.match(horarios,/generation === request && slug === ExcepcionesConfig_getSlug\(\) && token === ExcepcionesConfig_getToken\(\) && \(!refresh \|\| !blocked\(\)\)/)
 assert.match(equipo,/teamDraftBusy.current = guardando \|\| mostrarForm \|\| !!editando/)
 assert.match(equipo,/revision===nativeTeamWrites.current.revision/)
 assert.match(equipo,/if \(!branch && isNativeAdminRefresh\(event, slug, "equipo"\)\) void tryLoad\(true\)/)
 assert.match(equipo,/removeEventListener\("otturn_admin_actualizado", onNative\)/)
})
