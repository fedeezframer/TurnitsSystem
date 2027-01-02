import test from "node:test";
import assert from "node:assert/strict";
import { OTTURN_READ_TOOLS,executeOtturnRead } from "../api/otturn-tool-reads.js";
const req={auth:{rol:"owner",slug:"qa-local",negocioId:"owner-qa"}};
const other="other-local", sid="11111111-1111-4111-8111-111111111111",mid="22222222-2222-4222-8222-222222222222";
const date="2027-01-02",now=new Date("2027-01-02T10:00:00-03:00");
const base={usuarios:[{slug:req.auth.slug,plan:"premium",modo_agenda:"normal",metodo_pago:"sena",porcentaje_sena:30,agenda_sin_pagos:false,horarios:{sabado:{activo:true,jornada:["09:00","18:00"],descanso:["12:00","13:00"]}},excepciones:[]}],
 servicios:[{slug:req.auth.slug,id:sid,nombre:"Corte de pelo",precio:10000,duracion:30,capacidad:1,activo:true,owner_equipo_id:null},{slug:req.auth.slug,id:"33333333-3333-4333-8333-333333333333",nombre:"Barba",precio:5000,duracion_variable:true,activo:false,owner_equipo_id:null},{slug:other,id:"foreign",nombre:"Servicio ajeno",precio:123456}],
 equipo:[{slug:req.auth.slug,id:mid,nombre:"Ana",apellido:"QA",activo:true,es_dueño:false,puede_recibir_pagos_personales:true,metodo_pago:"sena",porcentaje_sena:40},{slug:other,id:"foreign",nombre:"Profesional ajeno",activo:true}],
 servicio_equipo:[{servicio_id:sid,equipo_id:mid,precio_override:12500}],
 turnos:[{slug:req.auth.slug,fecha:date,hora:"10:00:00",nombre:"Cliente",apellido:"QA",servicio_nombre:"Corte de pelo",equipo_nombre:"Ana QA",estado:"confirmado",email:"private@example.invalid",telefono:"123456789"},
 {slug:other,fecha:date,hora:"11:00:00",nombre:"Nombre ajeno",estado:"pendiente"}]};
function harness(overrides={},failTable=null){
 const data={...structuredClone(base),...overrides},calls=[];
 const db={from(table){const call={table,filters:[],selected:[],limit:null};calls.push(call);
   const selected=()=> (data[table]||[]).filter(row=>call.filters.every(([key,value])=>row[key]===value));
   return {select(fields){call.selected=fields.split(",");return this},eq(...pair){call.filters.push(pair);return this},order(){return this},
    async maybeSingle(){const found=selected();return failTable===table?{error:{message:"db error"}}:{data:found[0]||null}},
    async limit(n){call.limit=n;return failTable===table?{error:{message:"db error"}}:{data:selected().slice(0,n)}}};
 }};
 return {db,calls,run:(name,args={},more={})=>executeOtturnRead({name,args,req,db,now,...more})};
}
const text=r=>JSON.stringify(r);
test("native read schemas are bounded, never expose tenant/identity args; invalid/auth calls do not query",async()=>{
 const h=harness();
 assert.equal(OTTURN_READ_TOOLS.length,10);
 for(const t of OTTURN_READ_TOOLS){assert.equal(t.type,"function");const p=t.function.parameters;assert.equal(p.additionalProperties,false);assert.equal("slug" in p.properties,false);assert.equal("user_id" in p.properties,false);}
 for(const [name,args] of [["listar_servicios",{slug:other}],["consultar_servicio",{nombre:"x".repeat(101)}],["consultar_servicio",{nombre:" ".repeat(2000)+"Corte"}],["consultar_agenda",{fecha:"2027-02-30"}],["consultar_agenda",{fecha:"2031-01-01"}],["consultar_finanzas",{mes:"2028-01"}],["consultar_finanzas",{metrica:"inventar"}],["buscar_huecos",{fecha:"2027-01-01",servicio:"Corte"}]])assert.equal((await h.run(name,args)).kind,"clarify");
 assert.equal((await h.run("listar_servicios",{}, {req:{auth:{rol:"empleado",slug:req.auth.slug,negocioId:"x"}}})).kind,"unsupported");
 assert.equal((await h.run("listar_servicios",{},{req:{auth:{rol:"owner",slug:req.auth.slug}}})).kind,"unsupported");
 assert.equal((await h.run("borrar_clientes")).kind,"unsupported");
 assert.equal(h.calls.length,0);
});
test("real scoped catalog, professionals and date agenda; no IDs or contacts in output",async()=>{
 const h=harness();
 const catalog=await h.run("listar_servicios"),service=await h.run("consultar_servicio",{nombre:"corte"}),team=await h.run("listar_profesionales"),agenda=await h.run("consultar_agenda",{fecha:date});
 assert.equal(catalog.kind,"read");assert.match(text(catalog),/Corte de pelo/);assert.match(text(catalog),/Inactivo/);
 assert.equal(service.kind,"read");assert.match(text(service),/Duración: 30 min/);
 assert.match(text(team),/Ana QA/);assert.match(text(agenda),/Cliente QA/);
 for(const r of [catalog,service,team,agenda])assert.doesNotMatch(text(r),/ajeno|private@example|123456789|11111111-1111/);
 for(const c of h.calls)assert.ok(c.filters.some(([k,v])=>k==="slug"&&v===req.auth.slug));
 assert.ok(h.calls.every(c=>!c.selected.some(field=>/token|email|telefono|datos_bancarios/.test(field))));
 assert.equal((await h.run("consultar_servicio",{nombre:"Servicio ajeno"})).kind,"clarify");
});
test("duplicate service names clarify; DB failure is not an empty result",async()=>{
 const h=harness({servicios:[base.servicios[0],{...base.servicios[0],id:"dup",owner_equipo_id:mid}]});
 assert.equal((await h.run("consultar_servicio",{nombre:"Corte de pelo"})).kind,"clarify");
 const empty=harness({servicios:[]});
 assert.match(text(await empty.run("listar_servicios")),/Todavía no hay/);
 const fail=harness({},"servicios");
 assert.equal((await fail.run("listar_servicios")).kind,"clarify");
 assert.match(text(await fail.run("listar_servicios")),/No pude consultar/);
});
test("deposit reads personal percentage and service variant, actual pause/full collection; no credentials",async()=>{
 const h=harness();const result=await h.run("consultar_sena",{servicio:"Corte",profesional:"Ana"});
 assert.equal(result.kind,"read");assert.match(text(result),/40%/);assert.match(text(result),/5\.000/);assert.match(text(result),/12\.500/);
 const baseResult=await h.run("consultar_sena",{servicio:"Corte"});assert.match(text(baseResult),/30%/);assert.match(text(baseResult),/3\.000/);
 const total=harness({usuarios:[{...base.usuarios[0],metodo_pago:"total"}]});
 assert.match(text(await total.run("consultar_sena",{servicio:"Corte"})),/No hay seña parcial/);
 const pause=harness({usuarios:[{...base.usuarios[0],agenda_sin_pagos:true}]});
 assert.match(text(await pause.run("consultar_sena",{servicio:"Corte",profesional:"Ana"})),/sin cobros/);
 const noVariant=harness({servicio_equipo:[]});
 assert.equal((await noVariant.run("consultar_sena",{servicio:"Corte",profesional:"Ana"})).kind,"clarify");
 const foreign=await h.run("consultar_sena",{servicio:"Corte",profesional:"Profesional ajeno"});
 assert.equal(foreign.kind,"clarify");
 assert.ok(h.calls.filter(c=>c.table==="servicio_equipo").every(c=>c.filters.some(x=>x[1]===sid)&&c.filters.some(x=>x[1]===mid)));
 assert.ok(h.calls.every(c=>!c.selected.some(field=>/token|email|telefono|datos_bancarios/.test(field))));
});
test("schedule date exception is authoritative; availability uses only scoped server IDs and period filters",async()=>{
 const h=harness();
 assert.match(text(await h.run("consultar_horarios",{fecha:date})),/09:00–18:00/);
 const block=harness({usuarios:[{...base.usuarios[0],excepciones:[{fecha:date,type:"block"}]}]});
 assert.match(text(await block.run("consultar_horarios",{fecha:date})),/Cerrado por excepción/);
 const custom=harness({usuarios:[{...base.usuarios[0],excepciones:[{fecha:date,type:"custom",slots:[["10:00","11:00"],["15:00","16:30"]]}]}]});
 assert.match(text(await custom.run("consultar_horarios",{fecha:date})),/15:00–16:30/);
 const requests=[];const findOtturnAvailability=async(r,query)=>{requests.push([r.auth.slug,query]);return {slots:[{hora:"10:00",disponibles:1},{hora:"11:00",disponibles:0,lleno:true},{hora:"15:00",disponibles:2}]}};
 const gaps=await h.run("buscar_huecos",{fecha:date,servicio:"Corte",profesional:"Ana",franja:"mañana"},{findOtturnAvailability});
 assert.equal(gaps.kind,"read");assert.match(text(gaps),/10:00/);assert.doesNotMatch(text(gaps),/11:00|15:00/);
 assert.deepEqual(requests,[[req.auth.slug,{fecha:date,servicio_id:sid,equipo_id:mid}]]);
 await h.run("buscar_huecos",{fecha:date,servicio:"Servicio ajeno"},{findOtturnAvailability});assert.equal(requests.length,1);
});
test("client search uses real lookup and strips identifiers/contact fields; finance uses exact provided data",async()=>{
 const h=harness();let invoked=false;
 const bookings=await h.run("buscar_turnos",{cliente:"Cliente QA"},{findOtturnBookings:async(r,n)=>{invoked=true;assert.equal(r.auth.slug,req.auth.slug);assert.equal(n,"Cliente QA");return {turnos:[{...base.turnos[0],id:sid}]}}});
 assert.equal(invoked,true);assert.equal(bookings.kind,"read");assert.doesNotMatch(text(bookings),/private@|123456789|11111111-/);
 const finance=await h.run("consultar_finanzas",{mes:"2027-01"},{findOtturnFinance:async(r,q)=>{assert.equal(r.auth.slug,req.auth.slug);assert.equal(q.mes,"2027-01");return {periodo:"2027-01",summary:{ingresosBrutos:10000,ingresosNetos:9000,gastosTotales:2000,balance:7000,ticket:null,turnosAtendidos:2,cantidadTurnos:3}}}});
 assert.equal(finance.kind,"read");assert.match(text(finance),/7\.000/);assert.match(text(finance),/Ticket promedio: No disponible/);
 assert.equal((await h.run("consultar_finanzas",{})).kind,"unsupported");
 assert.equal((await h.run("consultar_finanzas",{mes:"2027-01"},{findOtturnFinance:async()=>({periodo:"2026-12",summary:{ingresosBrutos:1000}})})).kind,"clarify");
});
test("FAQ uses verified supported and unsupported guidance; unknown topic is a clarification",async()=>{
 const h=harness();
 assert.match(text(await h.run("ayuda_turnits",{tema:"como cierro caja"})),/Finanzas/);
 assert.equal((await h.run("ayuda_turnits",{tema:"haceme un reembolso"})).kind,"unsupported");
 assert.equal((await h.run("ayuda_turnits",{tema:"física cuántica"})).kind,"clarify");
});
