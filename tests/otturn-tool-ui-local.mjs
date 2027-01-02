/** Mounted actual PanelAssistant with Vite/JSDOM + synthetic API, no browser,
 * database, model service or network. Run with web checkout root argument and
 * an explicit local jsdom install. */
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {applyOtturnAdmin} from "../api/otturn-admin-tools.js";
import {verifyAdminProposalToken} from "../api/otturn-admin-proposal.js";
import {converseOtturn} from "../api/otturn-tool-conversation.js";
const {JSDOM}=await import(process.env.OTTURN_JSDOM_MODULE||"jsdom");
const root=resolve(process.argv[2],"web");
const dom=new JSDOM("<!doctype html><html><body><div id='host'></div></body></html>",{url:"http://fixture.invalid/panel/qa",pretendToBeVisual:true});
const w=dom.window;
for(const key of ["window","document","navigator","HTMLElement","Element","HTMLDialogElement","HTMLInputElement","HTMLSelectElement","SVGElement","Node","MutationObserver","CustomEvent","Event","KeyboardEvent","MouseEvent","getComputedStyle","requestAnimationFrame","cancelAnimationFrame","localStorage","sessionStorage","innerWidth","innerHeight"]){
 const value=key==="window"?w:key==="document"?w.document:typeof w[key]==="function"&&["getComputedStyle","requestAnimationFrame","cancelAnimationFrame"].includes(key)?w[key].bind(w):w[key];
 Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
}
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}})
globalThis.ResizeObserver=w.ResizeObserver=class{observe(){}disconnect(){}};
w.HTMLElement.prototype.scrollTo=function(){};w.scrollTo=function(){};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
localStorage.setItem("access_token","qa-token");
const RealDate=Date, fixed=Date.parse("2027-01-01T18:00:00-03:00");
class FixedDate extends RealDate{constructor(...a){super(...(a.length?a:[fixed]))}static now(){return fixed}}
globalThis.Date=w.Date=FixedDate;
const now=new Date(), auth={rol:"owner",slug:"qa",negocioId:"12345678-1234-4234-8234-123456789000"},secret="testing-only";
const service={id:"12345678-1234-4234-8234-123456789abc",nombre:"Corte",precio:12000,duracion:30,activo:true,owner_equipo_id:null};
const client={nombre:"Juan",apellido:"Prueba",telefono:"0000000000",email:"qa@example.invalid"};
const visit={id:"12345678-1234-4234-8234-123456789abd",...client,fecha:"2027-01-02",hora:"15:00",estado:"confirmado",ausente:false,servicio:"Corte",servicio_nombre:"Corte",servicio_id:service.id,precio_cobrado:12000,monto_pagado:0,pago_estado:"sin_pago",metodo_pago:"none",cobrado_centavos:0,computado_centavos:0,medio_cobro:"otros",estado_cobro:"sin_cobro",porcentaje_sena:30,tipo_cobro:null,equipo_id:null,sucursal_id:null};
const biz={id:auth.negocioId,slug:"qa",activo:true,plan:"premium",estado_suscripcion:"activo",horarios:{sabado:{activo:true,jornada:["09:00","18:00"],descanso:[null,null]}},excepciones:[]};
const receipts=new Map();
const adminValidators={validarHorarios:()=>true,validarExcepciones:()=>true,obtenerIntervalosDia:()=>[[540,1080]],validarReservasPorComisiones:async()=>({permitido:true})};
const db={from(table){assert.ok(["servicios","usuarios"].includes(table),table);let rows=table==="usuarios"?[biz]:[{...service,slug:"qa"}];return{select(){return this},eq(k,v){rows=rows.filter(x=>x[k]===v);return this},order(){return this},limit(){return {data:rows}},maybeSingle(){return {data:rows[0]||null}}}},
async rpc(name,args){assert.equal(args.p_slug,"qa");assert.equal(args.p_cuenta,auth.negocioId);if(name==="otturn_admin_estado")return {data:receipts.get(args.p_nonce)||{status:"nuevo"}};assert.equal(name,"otturn_admin_aplicar");mutations.push({path:name,body:args});receipts.set(args.p_nonce,{status:"repetido",resultado:"aplicado"});return {data:{status:"aplicado",resultado:"aplicado"}}}};
let scenario,calls,mutations,unexpected;
const endpoint=(name,args={})=>({name,args});
function providerFor(message){
 if(message==="bloqueá mañana")return [endpoint("bloquear_dia",{fecha:"2027-01-02"})];
 if(message==="agendame Corte para Juan Prueba todos los lunes a las 17:00, 3 turnos")return [endpoint("preparar_serie_turnos",{cliente:"Juan Prueba",servicio:"Corte",fecha_inicio:"2027-01-04",hora:"17:00",frecuencia:"semanal",cantidad:3})];
 if(message==="Mostrame servicios y cambiá el precio de Corte a 15000")return [endpoint("listar_servicios"),endpoint("preparar_edicion_servicio",{servicio:"Corte",campo:"precio",valor:15000})];
 if(message==="cancelame el turno de Juan Prueba mañana a las 15")return [endpoint("preparar_cancelacion",{cliente:"Juan Prueba",fecha:"2027-01-02",hora:"15:00"})];
 if(message==="agendame Corte para Juan Prueba mañana a las 17")return [endpoint("preparar_reserva",{cliente:"Juan Prueba",servicio:"Corte",fecha:"2027-01-02",hora:"17:00"})];
 if(message==="mejor a las 18")return [endpoint("preparar_reserva",{hora:"18:00"})];
 if(message==="agendame Corte para Juan Prueba mañana a las 17 y pausá Corte")return [endpoint("preparar_reserva",{cliente:"Juan Prueba",servicio:"Corte",fecha:"2027-01-02",hora:"17:00"}),endpoint("preparar_estado_servicio",{servicio:"Corte",activo:false})];
 return [endpoint("listar_servicios")];
}
globalThis.fetch=w.fetch=async(input,options={})=>{
 const url=new URL(typeof input==="string"?input:input.url,"http://fixture.invalid");
 if(url.hostname!=="fixture.invalid"){unexpected.push("external:"+url.hostname);throw Error("Forbidden external fetch")}
 const path=url.pathname.replace(/^\/fixture/,""),method=options.method||"GET",body=options.body?JSON.parse(options.body):undefined;
 calls.push({path,method,body});
 const respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
 if(path==="/otturn/conversar"&&method==="POST"){
  if(scenario==="disabled")return respond({success:true,handled:false});
  if(scenario==="outage")return respond({success:false,error:"QA outage"},503);
  return respond(await converseOtturn({message:body.mensaje,context:body.contexto,req:{auth},db,provider:async()=>({calls:providerFor(body.mensaje),usage:null,durationMs:1}),now,secret,adminValidators,logger:()=>{}}));
 }
 if(path==="/otturn/confirmar-herramienta"&&method==="POST"){
  assert.deepEqual(Object.keys(body),["token"]);const proposal=verifyAdminProposalToken({token:body.token,auth,secret,now:now.getTime(),allowedNames:new Set(["bloquear_dia"])});assert.ok(proposal);
  if(scenario==="admin-network"&&calls.filter(c=>c.path===path).length===1)return respond({success:false,error:"QA outage"},503);
  const result=await applyOtturnAdmin({proposal,req:{auth},db,now,validators:adminValidators});return respond(result,result.success?200:result.status);
 }
 if(path==="/otturn/comprender"){if(scenario!=="disabled"){unexpected.push(path);throw Error("Native review must not call legacy model")}return respond({success:true,understanding:{intent:"other"}})}
 if(path==="/otturn/mensaje"&&method==="POST"){
  if(body.precioServicio||/precio/.test(body.mensaje)&&/15000/.test(body.mensaje)){
   return respond({success:true,kind:"proposal",name:"Corte",field:"precio",previous:12000,value:15000,token:"fake-service-confirmation"})
  }
  return respond({success:true,kind:"list",services:[service]})
 }
 if(path==="/otturn/confirmar"&&method==="POST"){mutations.push({path,body});return respond({success:true,service:{...service,precio:15000}})}
 if(path==="/servicios/qa"||path==="/admin/servicios/qa")return respond({success:true,servicios:[service]});
 if(path==="/admin/clientes/qa")return respond({success:true,clientes:[client]});
 if(path==="/otturn/horarios/qa")return respond({success:true,slots:[{hora:"17:00",equipo_id:null,disponibles:1,lleno:false,capacidad:1,ocupados:0},{hora:"18:00",equipo_id:null,disponibles:1,lleno:false,capacidad:1,ocupados:0}]});
 if(path==="/agenda/qa")return respond({success:true,dias:[{fecha:visit.fecha,turnos:[visit]}]});
 if(path==="/settings/qa")return respond({success:true,settings:{porcentaje_sena:30}});
 if(path==="/turnos/"+visit.id&&method==="PUT"){mutations.push({path,body});return respond({success:true})}
 if(path==="/admin/turnos/manual"&&method==="POST"){mutations.push({path,body});return respond({success:true,turno_id:visit.id})}
 unexpected.push(path+" "+method);return respond({success:false,error:"Unexpected fixture route"},500);
};
const {createServer}=await import(pathToFileURL(resolve(root,"node_modules/vite/dist/node/index.js")).href);
const React=(await import(pathToFileURL(resolve(root,"node_modules/react/index.js")).href)).default;
const {createRoot}=await import(pathToFileURL(resolve(root,"node_modules/react-dom/client.js")).href);
const {act}=React;
const vite=await createServer({logLevel:"silent",root,configFile:false,server:{middlewareMode:true,watch:null,ws:false},appType:"custom",define:{"import.meta.env.VITE_API_URL":JSON.stringify("http://fixture.invalid/fixture")}});
const {PanelAssistant}=await vite.ssrLoadModule("/src/migrated/panel/PanelAssistant.tsx");
const delay=()=>new Promise(r=>setTimeout(r,15));
async function settle(){for(let i=0;i<10;i++)await act(async()=>{await delay()})}
function buttons(label,host=w.document){return [...host.querySelectorAll("button")].filter(b=>(b.textContent||"").trim()===label||b.getAttribute("aria-label")===label)}
async function click(label,host=w.document){const b=buttons(label,host)[0];assert.ok(b,"Missing button "+label+" in "+text());assert.equal(b.disabled,false,"Disabled "+label);await act(async()=>{b.click();await delay()});await settle()}
async function fill(input,value){await act(async()=>{const prototype=input.tagName==="SELECT"?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,"value").set.call(input,value);input.dispatchEvent(new w.Event(input.tagName==="SELECT"?"change":"input",{bubbles:true}));await delay()})}
async function send(message){const input=w.document.querySelector("input[aria-label='Hablá con Otturn']");assert.ok(input);await fill(input,message);await click("Enviar mensaje")}
const text=()=>w.document.body.textContent;
const results=[];
async function test(name,fn,opts={}){
 scenario=opts.scenario;calls=[];mutations=[];unexpected=[];
 const host=w.document.getElementById("host"),app=createRoot(host);
 try{
  await act(async()=>{app.render(React.createElement(PanelAssistant,{baseUrl:"http://fixture.invalid/fixture"}));await delay()});
  await click("Abrir asistente");await fn();assert.deepEqual(unexpected,[]);
  results.push({name,passed:true});
 }catch(error){results.push({name,passed:false,error:String(error.message).slice(0,500),text:text().slice(-650),calls})}
 finally{await act(async()=>{app.unmount();await delay()});for(const d of w.document.querySelectorAll("dialog")){d.closest("div")?.remove()}}
}
await test("native read + price proposal: no mutation without explicit review and confirm",async()=>{
 await send("Mostrame servicios y cambiá el precio de Corte a 15000");
 assert.match(text(),/Corte/);assert.equal(buttons("Revisar").length,1);assert.equal(mutations.length,0);
 await send("sí");assert.equal(mutations.length,0);assert.match(text(),/Elegí «Revisar»/);
 await click("Revisar");assert.equal(mutations.length,0);assert.equal(buttons("Confirmar cambio").length,1);
 await click("Confirmar cambio");assert.equal(mutations.length,1);assert.equal(mutations[0].path,"/otturn/confirmar");
 assert.equal(calls.filter(c=>c.path==="/otturn/conversar").length,1);assert.equal(calls.filter(c=>c.path==="/otturn/comprender").length,0);
});
await test("canonical cancellation uses financial dialog; never writes on review alone",async()=>{
 await send("cancelame el turno de Juan Prueba mañana a las 15");assert.equal(mutations.length,0);
 await click("Revisar");assert.equal(mutations.length,0);
 await click("Revisar cobro");const dialog=w.document.querySelector("dialog[open]");assert.ok(dialog,"missing native dialog");
 assert.equal(mutations.length,0);await fill(dialog.querySelector("select"),"sin_cobro");await click("Confirmar cancelación",dialog);
 assert.equal(mutations.length,1);assert.equal(mutations[0].body.cobro_final.centavos,0);assert.equal(mutations[0].body.estado,"cancelado");
});
await test("context correction replaces only stale review card, no mutation",async()=>{
 await send("agendame Corte para Juan Prueba mañana a las 17");assert.equal(buttons("Revisar").length,1);
 await send("mejor a las 18");assert.equal(buttons("Revisar").length,1);
 const body=calls.filter(c=>c.path==="/otturn/conversar")[1].body;assert.ok(body.contexto.reference);
 const card=buttons("Revisar")[0].closest("section");assert.match(card.textContent,/18:00/);assert.doesNotMatch(card.textContent,/17:00/);
 assert.equal(mutations.length,0);
});
await test("native booking creates only after review and legacy confirmation, with strict flag",async()=>{
 await send("agendame Corte para Juan Prueba mañana a las 17");assert.equal(mutations.length,0);
 await click("Revisar");assert.equal(mutations.length,0);
 assert.equal(buttons("Confirmar y agendar").length,1);await click("Confirmar y agendar");
 assert.equal(mutations.length,1);assert.equal(mutations[0].body.forzar,false);assert.ok(mutations[0].body.solicitud_id);assert.equal(calls.filter(c=>c.path==="/otturn/conversar").length,1);
});
await test("multiple independent proposal cards stay available and dismiss does not write",async()=>{
 await send("agendame Corte para Juan Prueba mañana a las 17 y pausá Corte");assert.equal(buttons("Revisar").length,2);assert.equal(mutations.length,0);
 await click("Descartar");assert.equal(buttons("Revisar").length,1);assert.equal(mutations.length,0)
});
await test("handled outage never falls back or writes",async()=>{
 await send("cancelame el turno de Juan Prueba mañana a las 15");assert.equal(mutations.length,0);assert.equal(calls.length,1);assert.match(text(),/No pude verificar/);
},{scenario:"outage"});
await test("disabled flag retains existing deterministic service listing",async()=>{
 await send("Mostrame los servicios");assert.equal(mutations.length,0);assert.ok(calls.some(c=>c.path!=="/otturn/conversar"));assert.match(text(),/Corte/);
},{scenario:"disabled"});
await test("admin signed proposal: review, explicit confirmation and safe retry",async()=>{
 await send("bloqueá mañana");assert.equal(buttons("Revisar").length,1);assert.equal(mutations.length,0);
 await click("Revisar");assert.equal(mutations.length,0);assert.equal(calls.filter(c=>c.path==="/otturn/confirmar-herramienta").length,0);
 await click("Confirmar cambio");assert.equal(mutations.length,0);
 await click("Confirmar cambio");assert.equal(mutations.length,1);
 const requests=calls.filter(c=>c.path==="/otturn/confirmar-herramienta");
 assert.equal(requests.length,2);assert.equal(requests[0].body.token,requests[1].body.token);assert.match(text(),/Día bloqueado/);
},{scenario:"admin-network"});
await test("recurrence delivers three independent signed-scope review cards; no writes on drafting",async()=>{
 await send("agendame Corte para Juan Prueba todos los lunes a las 17:00, 3 turnos");assert.equal(buttons("Revisar").length,3);assert.equal(mutations.length,0);
 await click("Descartar");assert.equal(buttons("Revisar").length,2);assert.equal(mutations.length,0);
});
await vite.close();w.close();globalThis.Date=RealDate;
console.log(JSON.stringify(results,null,2));if(results.some(r=>!r.passed))process.exitCode=1;
