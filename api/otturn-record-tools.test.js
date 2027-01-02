import test from "node:test";
import assert from "node:assert/strict";
import {OTTURN_RECORD_TOOLS,executeOtturnRecord} from "./otturn-record-tools.js";

const slug="qa-otturn", owner="owner-test", now=new Date("2027-01-06T18:00:00Z");
const req={auth:{rol:"owner",slug,negocioId:owner}};
const business={id:owner,slug,plan:"premium",activo:true,estado_suscripcion:"activo",fecha_vencimiento:"2027-12-31",duracion_turno:30};
const service={id:"svc-1",slug,nombre:"Corte",duracion:30};
const booking=(id,extra={})=>({id,slug,fecha:"2027-01-05",hora:"10:00:00",nombre:"Juan",apellido:"Pérez",
 email:id+"@example.invalid",telefono:null,consumidor_id:null,estado:"completado",servicio_id:service.id,servicio_nombre:service.nombre,
 equipo_nombre:"Ana",duracion_reservada:30,precio_cobrado:10000,pago_estado:"aprobado",monto_pagado:10000,metodo_pago:"efectivo",ajuste_cobro:null,ausente:false,...extra});
const wait=(id,extra={})=>({id,slug,fecha:"2027-01-07",nombre:"Juan Pérez",servicio_id:service.id,estado:"pendiente",created_at:"2027-01-06T12:00:00Z",email:"secret@example.invalid",telefono:"+5493511234567",...extra});

function fixture({users=[business],services=[service],bookings=[],waiting=[],failure=null}={}){
 const tables={usuarios:users,servicios:services,turnos:bookings,lista_espera:waiting},calls=[];
 const db={from(table){
  assert.ok(Object.hasOwn(tables,table),"unexpected table "+table);
  const call={table,filters:[],columns:null},sorts=[];
  calls.push(call);let low=0,high=Infinity;
  const q={
   select(cols){call.columns=cols;return q},
   eq(k,v){call.filters.push([k,v]);return q},
   in(k,v){call.filters.push([k,{in:v}]);return q},
   order(k,o){sorts.push([k,o?.ascending!==false]);return q},
   limit(n){high=n;return q},
   range(a,b){low=a;high=b+1;return q},
   then(resolve,reject){return Promise.resolve(q.exec()).then(resolve,reject)},
   async maybeSingle(){const result=q.exec();return result.error?result:{data:result.data[0]??null,error:null}},
   exec(){
    assert.ok(call.filters.some(([k,v])=>k==="slug"&&v===slug),"all reads need trusted slug");
    if(table==="usuarios")assert.ok(call.filters.some(([k,v])=>k==="id"&&v===owner),"owner account read must bind authenticated owner id");
    if(table==="lista_espera")assert.ok(!/\b(email|telefono|id)\b/.test(call.columns),"waitlist reads no contacts/id");
    if(table===failure)return {error:Error("private@example.invalid"),data:null};
    let rows=tables[table].filter(row=>call.filters.every(([k,v])=>v&&typeof v==="object"?v.in.includes(row[k]):row[k]===v));
    rows=rows.slice().sort((a,b)=>{
     for(const [k,ascending] of sorts){const value=String(a[k]||"").localeCompare(String(b[k]||""));if(value)return ascending?value:-value;}return 0;
    }).slice(low,high);
    return {data:rows.map(row=>Object.fromEntries(call.columns.split(",").map(k=>[k,row[k]]))),error:null};
   },
  };return q;
 }};
 return {db,calls};
}
const run=(name,args,f,request=req)=>executeOtturnRecord({name,args,req:request,db:f.db,now,timezone:"America/Argentina/Buenos_Aires"});
const out=r=>[r.title,...r.lines].join("\n");
test("closed schemas, strict owner-only scope, and no query on an invalid model/actor",async()=>{
 assert.deepEqual(OTTURN_RECORD_TOOLS.map(t=>t.function.name),["listar_clientes","consultar_historial_cliente","consultar_lista_espera"]);
 for(const t of OTTURN_RECORD_TOOLS)assert.equal(t.function.parameters.additionalProperties,false);
 for(const r of [
  {auth:{rol:"empleado",slug,negocioId:owner}},
  {...req,sucursalAdmin:{id:"branch"}},
  {...req,empleado:{id:"emp"}},
  {auth:{rol:"superadmin",slug,negocioId:owner}},
  {auth:{rol:"owner",slug}},
 ]){const f=fixture();assert.equal((await run("listar_clientes",{},f,r)).kind,"unsupported");assert.equal(f.calls.length,0)}
 const f=fixture();assert.equal((await run("consultar_historial_cliente",{cliente:"Juan Pérez",slug:"other"},f)).kind,"clarify");assert.equal(f.calls.length,0);
 assert.equal((await run("consultar_lista_espera",{fecha:"2027-02-30"},f)).kind,"clarify");assert.equal(f.calls.length,0);
});
test("account and plan expiry state verified before reading customer data",async()=>{
 for(const user of [{...business,activo:false},{...business,estado_suscripcion:"suspendido"},{...business,fecha_vencimiento:"2026-12-31"},{...business,id:"other"}]){
  const f=fixture({users:[user],bookings:[booking("one")]});
  assert.equal((await run("listar_clientes",{},f)).kind,"unsupported");
  assert.ok(f.calls.every(c=>c.table==="usuarios"));
 }
});
test("same booking-derived identity, approved receipts + retained deposits, no contact fields or raw identifiers",async()=>{
 const f=fixture({bookings:[
  booking("row-one",{email:"juan@example.invalid",telefono:"+5493511234567",nombre:"Juan",apellido:"Pérez",fecha:"2027-01-03"}),
  booking("row-two",{email:"JUAN@example.invalid",telefono:"3511234567",fecha:"2027-01-05",estado:"cancelado",monto_pagado:3000}),
  booking("row-three",{email:"juan@example.invalid",fecha:"2027-01-06",estado:"pendiente",monto_pagado:99999}),
  booking("other-business",{slug:"another",email:"juan@example.invalid",monto_pagado:999999}),
 ]});
 const list=await run("listar_clientes",{},f);
 assert.equal(list.kind,"read");assert.equal(list.lines.filter(l=>l.includes("Juan Pérez")).length,1);
 const hist=await run("consultar_historial_cliente",{cliente:"juan perez"},f);
 assert.equal(hist.kind,"read");
 assert.match(out(hist),/Reservas registradas: 3/);assert.match(out(hist),/Atendidos: 1/);assert.match(out(hist),/Pendientes: 1/);
 assert.match(out(hist),/13\.000/);assert.match(out(hist),/Cancelado/);
 assert.doesNotMatch(out(hist),/example\.invalid|3511234567|row-one|row-two|999999|other-business/);
 assert.ok(f.calls.every(c=>c.table!=="finanzas_cierres_caja"));
 const unverified=fixture({bookings:[booking("unknown",{pago_estado:"aprobado",monto_pagado:null})]});
 assert.match(out(await run("consultar_historial_cliente",{cliente:"Juan Pérez"},unverified)),/No se pudo verificar/);
});
test("homonymous customers remain distinct, exact match or clarify without contact/ID",async()=>{
 const f=fixture({bookings:[
  booking("row-a",{email:"one@example.invalid",fecha:"2027-01-04"}),
  booking("row-b",{email:"two@example.invalid",fecha:"2027-01-05"}),
 ]});
 const r=await run("consultar_historial_cliente",{cliente:"Juan Pérez"},f);
 assert.equal(r.kind,"clarify");assert.match(out(r),/distintos/);assert.match(out(r),/2027-01-04/);assert.match(out(r),/2027-01-05/);
 assert.doesNotMatch(out(r),/example\.invalid|row-a|row-b|Importe cobrado/);
 const partial=await run("consultar_historial_cliente",{cliente:"Juan"},f);
 assert.equal(partial.kind,"clarify");assert.match(out(partial),/nombre completo/);
});
test("plan visibility limits: free <=10, basic <=50 (display 20), premium bounded, no hidden history",async()=>{
 const names=Array.from({length:60},(_,i)=>"Cliente "+String.fromCharCode(65+Math.floor(i/26))+String.fromCharCode(65+i%26));
 const bookings=names.map((nombre,i)=>booking("row-"+i,{nombre,apellido:"",fecha:new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10)}));
 const hiddenFree=names[40],hiddenBasic=names[0];
 let f=fixture({users:[{...business,plan:"gratis",fecha_vencimiento:null}],bookings});
 const free=await run("listar_clientes",{},f);
 assert.equal(free.lines.filter(l=>l.startsWith("Cliente ")).length,10);
 assert.equal((await run("consultar_historial_cliente",{cliente:hiddenFree},f)).kind,"clarify");
 f=fixture({users:[{...business,plan:"basico"}],bookings});
 const basic=await run("listar_clientes",{},f);assert.match(out(basic),/20 de 50/);
 assert.equal((await run("consultar_historial_cliente",{cliente:hiddenBasic},f)).kind,"clarify");
 assert.equal((await run("consultar_historial_cliente",{cliente:hiddenFree},f)).kind,"read");
 f=fixture({bookings});const premium=await run("listar_clientes",{},f);assert.match(out(premium),/20 de 60/);
 assert.equal((await run("consultar_historial_cliente",{cliente:hiddenBasic},f)).kind,"read");
});
test("bounded history explicitly limited; no false zero or partial totals; query failures never leak raw text",async()=>{
 const bookings=Array.from({length:2001},(_,i)=>booking("row-"+i,{fecha:"2027-01-05",email:"same@example.invalid"}));
 const f=fixture({bookings});
 const list=await run("listar_clientes",{},f);
 assert.equal(list.kind,"read");assert.match(out(list),/Muestra incompleta/);assert.doesNotMatch(out(list),/Atendidos:/);
 const history=await run("consultar_historial_cliente",{cliente:"Juan Pérez"},f);
 assert.equal(history.kind,"clarify");assert.match(out(history),/2\.000/);assert.doesNotMatch(out(history),/Importe cobrado registrado/);
 const failure=await run("listar_clientes",{},fixture({failure:"turnos"}));
 assert.equal(failure.kind,"clarify");assert.doesNotMatch(out(failure),/private@example\.invalid|No hay clientes/);
});
test("pending waitlist scoped, optional exact date/service/client, never read contacts or expose IDs",async()=>{
 const f=fixture({services:[service,{...service,id:"svc-2",nombre:"Barba"}],waiting:[
  wait("wait-one"), wait("wait-two",{estado:"notificado"}), wait("wait-three",{slug:"another"}),
  wait("wait-four",{fecha:"2027-01-08",nombre:"María López",servicio_id:"svc-2"}),
  wait("wait-five",{nombre:"Juan Pérez",fecha:"2027-01-09"}),
 ]});
 const r=await run("consultar_lista_espera",{fecha:"2027-01-07",servicio:"Corte",cliente:"juan perez"},f);
 assert.equal(r.kind,"read");assert.match(out(r),/Juan Pérez · Corte · Pendiente/);
 assert.match(out(r),/Solicitudes pendientes: 1/);assert.doesNotMatch(out(r),/María|wait-one|svc-1|secret@example\.invalid|3511234567/);
 const all=await run("consultar_lista_espera",{},f);assert.match(out(all),/Solicitudes pendientes: 3/);
 const more=fixture({waiting:Array.from({length:201},(_,i)=>wait("w-"+i,{nombre:"María López"}))});
 const none=await run("consultar_lista_espera",{cliente:"Juan Pérez"},more);
 assert.equal(none.kind,"clarify");assert.match(out(none),/limitada/);assert.doesNotMatch(out(none),/No hay solicitudes/);
});
