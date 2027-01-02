import test from "node:test"
import assert from "node:assert/strict"
import { actionKind, prepareAction } from "../src/migrated/panel/otturn-actions.ts"
import { bookingProposal, manualBookingBody, executeManualBooking, executeOtturnAnnulment, OTTURN_PROPOSAL_TTL } from "../src/migrated/panel/otturn-confirmations.ts"
const clock = new Date("2027-01-02T18:00:00-03:00")
const now=()=>clock.getTime()
const visit={id:"turn-1",nombre:"Ana",apellido:"Paz",fecha:"2027-01-02",hora:"10:00",estado:"confirmado",ausente:false,
 precio_cobrado:10000,monto_pagado:3000,metodo_pago:"mercadopago",pago_estado:"aprobado",
 cobrado_centavos:300000,computado_centavos:300000,tipo_cobro:"sena",porcentaje_sena:30,
 equipo_id:"team",sucursal_id:null,fecha_pago:"2027-01-02T13:00:00Z"}
function fixture(row=visit, options={}){
 let writes=[],reads=0
 const request=async(path,body,method)=>{
  if(!body){
   if(path.startsWith("/agenda/")){reads++;return {success:true,dias:[{fecha:row.fecha,turnos:[options.read?.(reads)||row]}]}}
   if(path.startsWith("/settings/"))return {settings:{porcentaje_sena:30}}
   throw Error("unexpected GET "+path)
  }
  writes.push({path,body,method})
  if(options.error)throw Object.assign(Error(options.error),{status:409})
  return {success:true}
 }
 return {request,writes,get reads(){return reads}}
}
async function review(row=visit,kind="absence",options={}){
 const f=fixture(row,options)
 const result=await prepareAction({kind,name:"ana",date:row.fecha},"Ana", "demo",f.request,clock)
 assert.ok(result.next.review)
 assert.equal(f.writes.length,0,"preparation must only read")
 return {f,review:result.next.review}
}
test("confirmed absence uses explicit financial form and retains verified Mercado Pago",async()=>{
 const {f,review:r}=await review()
 let dialogs=0
 const chosen={tipo:"sena",centavos:300000,medio:"transferencia"}
 const result=await executeOtturnAnnulment(r,f.request,async(row,which,percent)=>{
  dialogs++;assert.equal(which,"ausente");assert.equal(row.monto_pagado,3000);assert.equal(percent,30);return chosen
 },()=> "demo",now)
 assert.equal(dialogs,1);assert.equal(result.applied,true)
 assert.equal(f.writes.length,1)
 assert.equal(f.writes[0].path,"/admin/turnos/demo/turn-1/asistencia")
 assert.deepEqual(f.writes[0].body.cobro_final,chosen)
 assert.equal(f.writes[0].body.turnoEsperado.cobrado_centavos,300000)
 assert.equal(f.writes[0].method,"PUT")
})
test("dialog dismissal, below-MP payment, stale snapshot and expired proposal never send write",async()=>{
 const dismissed=await review()
 assert.deepEqual(await executeOtturnAnnulment(dismissed.review,dismissed.f.request,async()=>null,()=> "demo",now),{applied:false})
 assert.equal(dismissed.f.writes.length,0)
 const under=await review()
 await assert.rejects(executeOtturnAnnulment(under.review,under.f.request,async()=>({tipo:"sin_cobro",centavos:0,medio:"otros"}),()=> "demo",now),/Mercado Pago/)
 assert.equal(under.f.writes.length,0)
 const changed=await review(visit,"cancel",{read:n=>n>=3?{...visit,cobrado_centavos:400000}:visit})
 await assert.rejects(executeOtturnAnnulment(changed.review,changed.f.request,async()=>({tipo:"sena",centavos:300000,medio:"transferencia"}),()=> "demo",now),/cambió/)
 assert.equal(changed.f.writes.length,0)
 const expired=await review()
 await assert.rejects(executeOtturnAnnulment(expired.review,expired.f.request,async()=>null,()=> "demo",()=>now()+OTTURN_PROPOSAL_TTL),/venció/)
 assert.equal(expired.f.writes.length,0)
})
test("confirmed cancellation sends cobro_final; pending cancellation does not touch cash",async()=>{
 const one=await review(visit,"cancel")
 const result=await executeOtturnAnnulment(one.review,one.f.request,async()=>({tipo:"sena",centavos:300000,medio:"transferencia"}),()=> "demo",now)
 assert.equal(result.applied,true);assert.equal(one.f.writes[0].path,"/turnos/turn-1");assert.equal(one.f.writes[0].body.estado,"cancelado")
 assert.deepEqual(one.f.writes[0].body.cobro_final,{tipo:"sena",centavos:300000,medio:"transferencia"})
 const pending=await review({...visit,estado:"pendiente",pago_estado:"pendiente",monto_pagado:0,cobrado_centavos:0},"cancel")
 await executeOtturnAnnulment(pending.review,pending.f.request,async()=>{throw Error("pending cancellation must not collect payment")},()=> "demo",now)
 assert.equal(pending.f.writes.length,1);assert.equal("cobro_final" in pending.f.writes[0].body,false)
})
test("closed cash 409 never reports applied",async()=>{
 const {f,review:r}=await review(visit,"absence",{error:"La caja correspondiente al ajuste está cerrada."})
 await assert.rejects(executeOtturnAnnulment(r,f.request,async()=>({tipo:"sena",centavos:300000,medio:"transferencia"}),()=> "demo",now),/cerrada/)
 assert.equal(f.writes.length,1)
})
const draft={client:{nombre:"Ana",apellido:"Paz"},service:{id:"cut",precio:10000},date:"2027-01-03",time:"17:00",options:[{hora:"17:00",equipo_id:"team"}]}
test("booking request id is stable for immutable proposal; corrections get a new id",async()=>{
 const first=bookingProposal(undefined,draft,"demo",now(),"uuid-1")
 const same=bookingProposal(first,{...draft,client:{...draft.client}},"demo",now()+1000,"uuid-2")
 assert.equal(same.solicitudId,"uuid-1");assert.equal(same.expiresAt,first.expiresAt)
 const changed=bookingProposal(first,{...draft,time:"18:00"},"demo",now(),"uuid-3")
 assert.equal(changed.solicitudId,"uuid-3")
 const revised=bookingProposal(undefined,draft,"demo",now(),"uuid-4",()=>first.solicitudId)
 assert.equal(revised.solicitudId,"uuid-1")
 const bodies=[]
 const post=async(path,body)=>{bodies.push(body);if(bodies.length===1)throw Error("response lost");return {success:true,turno_id:"uuid-created"}}
 await assert.rejects(executeManualBooking(first,post,()=> "demo",now),/lost/)
 assert.equal((await executeManualBooking(same,post,()=> "demo",now)).turno_id,"uuid-created")
 assert.deepEqual(bodies[0],bodies[1]);assert.equal(bodies[0].solicitud_id,"uuid-1");assert.equal(bodies[0].forzar,false);assert.equal(bodies[0].precio_esperado,10000)
})
test("manual booking distinguishes default payment from explicit debt and requires confirmed API id",async()=>{
 assert.equal(manualBookingBody(draft,"demo").tipo_pago_manual,"automatico")
 assert.equal(manualBookingBody({...draft,payment:{method:"none"}},"demo").tipo_pago_manual,"sin_cobro")
 assert.equal(manualBookingBody({...draft,payment:{method:"efectivo",kind:"sena",cents:300000}},"demo").sena_centavos,300000)
 assert.equal(manualBookingBody({...draft,payment:{method:"efectivo",kind:"sena",cents:1100000}},"demo"),undefined)
 const proposal=bookingProposal(undefined,draft,"demo",now(),"uuid")
 await assert.rejects(executeManualBooking(proposal,async()=>({success:true}),()=> "demo",now),/verificar/)
 await assert.rejects(executeManualBooking(proposal,async()=>{throw Error("unexpected write")},()=> "otro",now),/negocio/)
})
test("read-only, hypothetical, negated and mixed commands do not prepare a mutation",async()=>{
 for(const input of ["cómo cancelar un turno","si cambio el precio a 18000 qué pasa","no quiero cancelar el turno de Ana","agendame a Ana y cambia el precio del corte"]){
  assert.equal(actionKind(input),undefined,input)
  const p=await prepareAction({kind:"cancel",name:"ana"},input,"demo",()=>{throw Error("unexpected read")},clock)
  assert.equal(p.next.review,undefined)
 }
 const p=await prepareAction({kind:"absence"},"Ana no vino a las 5","demo",()=>{throw Error("ambiguous time must not query")},clock)
 assert.equal(p.next.review,undefined)
})
