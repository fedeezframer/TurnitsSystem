import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {manualBookingFingerprint,bookingSnapshotMatches,preserveBookingSnapshot,moveProposalArgs,moveProposalMatches,isBookingCapacityConflict} from "../api/otturn-write-safety.js";

const id="11111111-1111-4111-8111-111111111111", request="22222222-2222-4222-8222-222222222222";
const team="33333333-3333-4333-8333-333333333333", otherTeam="44444444-4444-4444-8444-444444444444";
const opts={slug:"qa",actor:"owner",equipoId:team,sucursalId:null,forzar:false};
const input={nombre:" Ana ",fecha:"2030-01-02",hora:"10:00",servicio_id:id,extra_ids:[team,id],extra_cantidades:{[team]:2,[id]:1},precio_esperado:100};
test("manual retries bind logical booking, payment, price, actor and strict capacity, irrespective of product object order",()=>{
 const h=manualBookingFingerprint(input,opts);
 assert.equal(h,manualBookingFingerprint({...input,nombre:"Ana",extra_ids:[id,team],extra_cantidades:{[id]:1,[team]:2}},opts));
 for(const change of [{hora:"11:00"},{precio_esperado:200},{tipo_pago_manual:"total"},{medio_cobro:"efectivo"},{extra_cantidades:{[id]:3}}])
   assert.notEqual(h,manualBookingFingerprint({...input,...change},opts));
 for(const change of [{actor:"otro"},{equipoId:otherTeam},{sucursalId:id},{forzar:true}])
   assert.notEqual(h,manualBookingFingerprint(input,{...opts,...change}));
});

test("expected mutation snapshot detects same-hour payment/status/scope changes and preserves raw CAS",()=>{
 const turno={fecha:"2030-01-02",hora:"10:00:00",estado:"confirmado",ausente:null,equipo_id:team,sucursal_id:null,
   precio_cobrado:100,monto_pagado:null,pago_estado:null,metodo_pago:null,fecha_pago:null,ajuste_cobro:null};
 const expected={fecha:turno.fecha,hora:"10:00",estado:turno.estado,ausente:null,equipo_id:team,sucursal_id:null,
   precio_cobrado:100,monto_pagado:0,pago_estado:"sin_pago",metodo_pago:"none",fecha_pago:null,cobrado_centavos:0};
 assert.equal(bookingSnapshotMatches(turno,expected),true);
 for(const change of [{monto_pagado:42,pago_estado:"aprobado"},{equipo_id:otherTeam},{sucursal_id:id},{ausente:true},
   {ajuste_cobro:{tipo:"otro",centavos:2000}},{metodo_pago:"transferencia"},{precio_cobrado:200}])
   assert.equal(bookingSnapshotMatches({...turno,...change},expected),false);
 const calls=[];const q={eq:(...a)=>calls.push(["eq",...a]),is:(...a)=>calls.push(["is",...a])};
 preserveBookingSnapshot(q,turno);
 assert.ok(calls.some(x=>x[0]==="is"&&x[1]==="monto_pagado"&&x[2]===null));
 assert.ok(calls.some(x=>x[0]==="eq"&&x[1]==="equipo_id"&&x[2]===team));
});

test("actual server move function revalidates proposal; replay does not duplicate notice, DB conflict is 409",async()=>{
 const server=readFileSync(new URL("../api/server.js",import.meta.url),"utf8");
 const src=server.slice(server.indexOf("async function moveOtturnBooking"),server.indexOf("\nconst slotsDisponiblesHandler",server.indexOf("async function moveOtturnBooking")));
 let row={id,nombre:"QA",fecha:"2030-01-02",hora:"10:00:00",estado:"confirmado",equipo_id:team,sucursal_id:null,ausente:false,email:"qa@example.invalid"};
 let receipt=null, notices=0, blocked=false;
 const branchPanel={from:()=>({select(){return this},eq(){return this},async maybeSingle(){return {data:{...row}}}})};
 const supabase={async rpc(name,args){assert.equal(name,"mover_turno_otturn");if(receipt) return {data:{id,repetido:true}};
   if(!args.p_aplicar) return {data:{status:"nuevo"}};
   if(blocked==="trigger")return {error:{code:"P0001",message:"Ese horario ya fue reservado."}};
   if(blocked)return {data:{error:"conflicto"}};
   row={...row,fecha:args.p_fecha,hora:args.p_hora+":00"};receipt=args;return {data:{id,repetido:false}};
 }};
 const factory=new Function("branchPanel","supabase","moveProposalArgs","moveProposalMatches","isBookingCapacityConflict","slotsDisponiblesHandler","sendNotificationEmail","invalidateCache","emailEnabled","UUID_REGEX","HORA_REGEX","esFechaAgenda","ESTADOS_GESTION_TURNO","horarioDeReprogramacionVigente",src+"\nreturn moveOtturnBooking");
 const move=factory(branchPanel,supabase,moveProposalArgs,moveProposalMatches,isBookingCapacityConflict,async(_,res)=>res.json({success:true,slots:[{hora:"11:00",disponibles:1}]}),async()=>notices++,()=>{},true,/^[0-9a-f-]{36}$/i,/^\d\d:\d\d$/,()=>true,["confirmado","pendiente"],()=>true);
 const req={auth:{rol:"owner",slug:"qa"}};
 const preview=await move(req,{id,fecha:"2030-01-02",hora:"11:00"});
 const proposal={...preview.turno,solicitud_id:request};
 assert.equal(proposal.originalEquipo,team);
 blocked=true;assert.equal((await move(req,proposal,true)).status,409);assert.equal(notices,0);
 blocked="trigger";assert.equal((await move(req,proposal,true)).status,409);assert.equal(notices,0);
 blocked=false;assert.equal((await move(req,proposal,true)).turno.hora,"11:00");assert.equal(notices,1);
 assert.equal((await move(req,proposal,true)).repetido,true);assert.equal(notices,1);
 assert.equal((await move({auth:{rol:"empleado",slug:"qa"}},proposal,true)).status,403);
});
