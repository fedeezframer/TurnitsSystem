import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const code=readFileSync(new URL("../api/server.js",import.meta.url),"utf8");
const cut=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
const pendingId="11111111-1111-4111-8111-111111111111";
const mockOwner={email:"qa@example.invalid",business_name:"QA"};
const basePay={slug:"qa",fecha:"2030-01-01",hora:"10:00",nombre:"QA",monto:500,moneda:"ARS",estado:"aprobado",payment_id:"qa-1",tipo_cobro:"sena",precio_servicio:1000,pending_id:pendingId,stock_pago_id:pendingId};
function paymentHarness(){
 const events=[], seen=new Set();let result={status:"review",estado_pago:"aprobado"},existing=null;
 const supabase={from(table){return {select(){return this},eq(){return this},update(v){events.push(["update",table,v]);return this},then(resolve){resolve({error:null})},async maybeSingle(){return {data:table==="usuarios"?mockOwner:existing}}};},async rpc(name,args){events.push(["rpc",name,args]);return result instanceof Error?{error:result}:{data:result};}};
 const fn=new Function("supabase","idAlertaSobreventa","crearNotificacion","enviarMailConflictoTurno","invalidateCache","cleanPhone","enviarMailTurno","enviarWhatsapp","WHATSAPP_TEMPLATES","armarReprogramarUrl",cut("async function notificarRevisionPagoReserva","\napp.post(\"/webhook/mp\"")+
 "\nreturn procesarPagoConfirmadoUnaVez;")(supabase,(_,p)=>p,async n=>{events.push(["notice",n]);if(seen.has(n.idempotencyId))return false;seen.add(n.idempotencyId);return true;}, n=>events.push(["conflictMail",n]),()=>{},x=>x, n=>events.push(["successMail",n]),async()=>{}, {},()=>"/qa");
 return {fn,events,setResult:v=>result=v,setExisting:v=>existing=v};
}
test("review must be durable before notification, retry does not duplicate email, rejected can become approved",async()=>{
 const {fn,events}=paymentHarness();
 await fn({...basePay,estado:"rechazado"});assert.equal(events.length,0);
 await fn(basePay);assert.equal(events[0][0],"rpc");assert.equal(events[0][1],"confirmar_pago_turno_seguro");
 assert.equal(events[0][2].p_turno.stock_pago_id,pendingId);
 assert.equal(events[1][0],"notice");assert.equal(events[2][0],"conflictMail");
 await fn(basePay);
 assert.equal(events.filter(x=>x[0]==="conflictMail").length,1);
 assert.equal(events.filter(x=>x[0]==="successMail").length,0);
});
test("review persistence failures remain retriable; approved prior payment and refund cannot generate a new turn",async()=>{
 const {fn,events,setResult,setExisting}=paymentHarness();
 setResult(new Error("database unavailable"));
 await assert.rejects(fn(basePay),/database unavailable/);assert.equal(events.filter(x=>x[0]==="notice").length,0);
 setExisting({id:"booked",slug:"qa"});await fn(basePay);
 assert.equal(events.filter(x=>x[0]==="rpc").length,1);
 await fn({...basePay,estado:"rechazado",estado_original:"refunded"});
 assert.ok(events.some(x=>x[0]==="update"&&x[1]==="turnos"&&x[2].pago_estado==="reembolsado"));
 assert.ok(events.some(x=>x[0]==="update"&&x[1]==="pagos_reserva_revision"&&x[2].estado_pago==="reembolsado"));
});
test("checkout state transitions preserve an approved payment identity",async()=>{
 const attempts=[];const db={from(){return {update(v){attempts.push(["update",v]);return this},eq(...a){attempts.push(["eq",...a]);return this},neq(...a){attempts.push(["neq",...a]);return this},then(resolve){resolve({error:null})}}}};
 const fn=new Function("supabase",cut("async function actualizarPagoPendienteReserva","async function finishCardPayment")+"\nreturn actualizarPagoPendienteReserva;")(db);
 await fn(pendingId,"late-rejected","rechazado");await fn(pendingId,"new-approved","aprobado");
 assert.equal(attempts.filter(x=>x[0]==="neq"&&x[1]==="estado"&&x[2]==="aprobado").length,2);
});
test("booking webhook uses DB group claim and responds 503 when durable review fails",async()=>{
 let handler;const events=[];let reply={status:"review",estado_pago:"aprobado"};
 const pending={id:pendingId,slug:"qa",nombre:"QA",monto:500,reserva_items:[{}]};
 const pay={external_reference:pendingId,id:"qa-group",status:"approved",transaction_amount:500,currency_id:"ARS"};
 const supabase={from(table){return {select(){return this},eq(){return this},async maybeSingle(){return {data:table==="pagos_pendientes"?pending:table==="usuarios"?mockOwner:null}}}},async rpc(name,args){events.push(["rpc",name,args]);return reply instanceof Error?{error:reply}:{data:reply}}};
 const app={post(path,fn){handler=fn}};
 new Function("app","fetch","MP_PLATFORM_TOKEN","supabase","UUID_REGEX","cleanSlug","obtenerTokenMpVigente","notificarRevisionPagoReserva","notificarReservaGrupo","actualizarPagoPendienteReserva","invalidateCache",cut('app.post("/webhook/mp"',"\nasync function procesarRenovacion"))(app,async()=>({ok:true,json:async()=>pay}),"qa",supabase,/^[0-9a-f-]{36}$/i,x=>x,async()=>null,async x=>events.push(["review",x]),async(...x)=>events.push(["group",x]),async(...x)=>events.push(["pending",x]),()=>{});
 const invoke=async(body={})=>{let status;const res={sendStatus(n){status=n;return this}};await handler({query:{topic:"payment",id:"qa-group"},body},res);return status};
 assert.equal(await invoke(),200);assert.equal(events[0][1],"confirmar_reserva_grupo_pago_seguro");assert.equal(events[1][0],"review");assert.equal(events[2][0],"pending");
 reply=new Error("review write failed");assert.equal(await invoke(),503);
 reply={status:"inserted",ids:["a","b"]};assert.equal(await invoke(),200);
 reply={status:"duplicate"};assert.equal(await invoke(),200);
 assert.equal(events.filter(x=>x[0]==="group").length,1);
 // Untrusted body cannot override the verified external_reference.
 const count=events.length;
 assert.equal(await invoke({external_reference:"22222222-2222-4222-8222-222222222222"}),200);
 assert.equal(events[count][1],"confirmar_reserva_grupo_pago_seguro");
 pay.id="different-payment";
 const before=events.length;assert.equal(await invoke(),503);assert.equal(events.length,before);
 pay.id="qa-group";delete pay.external_reference;
 assert.equal(await invoke({external_reference:pendingId}),503);
 pay.metadata={slug:"qa"};reply={status:"review",estado_pago:"aprobado"};
 const start=events.length;assert.equal(await invoke({external_reference:pendingId}),200);
 assert.equal(events[start][1],"registrar_pago_reserva_revision");
 assert.equal(events[start][2].p_pending_id,null);
});
