import test from "node:test";
import assert from "node:assert/strict";
import { registerOtturn, parseOtturnMessage, verifyProposal } from "./otturn.js";
import { findOtturnFaq } from "./otturn-knowledge.js";
import { understandRemote } from "./otturn-bridge.js";
import { otturnNonCommandReason, otturnAmbiguousDate, otturnAmbiguousTime, otturnMixedCommands, explicitServiceEdit } from "./otturn-language.js";

const services=[{id:"s1",nombre:"Corte",precio:10000,duracion:30,duracion_variable:false}];
function fixture() {
  const routes=new Map();
  let reads=0, modelCalls=0;
  const app={get(){},post(path,...handlers){routes.set(path,handlers.at(-1));},put(path,...handlers){routes.set(path,handlers.at(-1));}};
  const db={from(table){reads++;assert.equal(table,"servicios");return {select(){return this},eq(){return this},is(){return {data:services}}}}};
  const calls=[];
  const preview={id:"t1",originalFecha:"2027-01-02",originalHora:"14:00",originalEquipo:null,originalSucursal:null,originalEstado:"confirmado",originalServicio:"s1",originalDuracion:30,fecha:"2027-01-03",hora:"15:00"};
  registerOtturn({app,db,requireAuth(){},isQuoteMode:async()=>false, invalidateCache(){}, findOtturnBookings:async()=>({turnos:[]}),moveOtturnBooking:async(req,input,apply)=>{calls.push({input,apply});return {turno:preview}}});
  async function call(path,body){
    const req={body,auth:{rol:"owner",slug:"demo",negocioId:"owner"}};
    const res={status(code){this.code=code;return this},json(data){return {code:this.code??200,...data}}};
    return routes.get("/otturn/"+path)(req,res);
  }
  return {call,reads:()=>reads,calls,preview};
}

test("la clasificación determinística bloquea negaciones, hipótesis, consultas y fechas ambiguas",()=>{
  for(const message of ["No cambies el precio de Corte a 15000","Si cambio el precio de Corte a 15000","Si cambia el precio de Corte a 15000","¿Cómo cambio el precio de Corte a 15000?","¿Puedo cambiar el precio de Corte a 15000?"]){
    assert.notEqual(parseOtturnMessage(message,services).kind,"propose",message);
    assert.equal(explicitServiceEdit(message,services),null);
    assert.ok(otturnNonCommandReason(message),message);
  }
  for(const message of ["el otro jueves","finde","fin de semana","jueves o viernes"])assert.equal(otturnAmbiguousDate(message),true,message);
  for(const message of ["a las 5","a las cinco","a las 5:30"])assert.equal(otturnAmbiguousTime(message),true,message);
  for(const message of ["a las 05:30","a las 17","a las cinco de la tarde"])assert.equal(otturnAmbiguousTime(message),false,message);
  assert.equal(otturnMixedCommands("Agendame a Juli mañana y cambiá el precio de corte a 15000"),true);
  assert.equal(otturnMixedCommands("Agendame dos turnos para Mati y Joaco"),false);
  assert.equal(parseOtturnMessage("¿Cuánto cuesta Corte?",services).kind,"read");
  assert.deepEqual(parseOtturnMessage("Cambiá el precio de Corte a 15.000",services),{kind:"propose",id:"s1",field:"precio",value:15000});
  assert.equal(explicitServiceEdit("Subí el precio de Corte 5000",services),null);
  assert.equal(explicitServiceEdit("¿Podés cambiarme el precio de Corte a 15.000?",services).value,15000);
  assert.equal(otturnNonCommandReason("No gasté 500 pesos"),"negative");
  assert.equal(otturnNonCommandReason("Si cancela el turno"),"hypothetical");
  assert.equal(otturnNonCommandReason("Si activa el efectivo"),"hypothetical");
  assert.equal(otturnNonCommandReason("sí, cambiá el precio a 15000"),undefined);
});
test("comprender/mensaje bloquean propuestas antes de DB o modelo; selección estructurada no elude guard",async()=>{
  const f=fixture();
  for(const mensaje of ["No me cambies el precio de Corte a 15000","Si cambiara el precio de Corte a 15000","Agendame a Juli mañana y cambiá el precio de Corte a 15000"]){
    const c=await f.call("comprender",{mensaje});
    assert.equal(c.understanding.intent,"clarify",mensaje);
    const m=await f.call("mensaje",{mensaje,precioServicio:{id:"s1",value:15000}});
    assert.equal(m.kind,"answer",mensaje);assert.equal(m.token,undefined);
  }
  for(const mensaje of ["Agendame el otro jueves","Agendame el finde","Agendame a las 5"]){
    const c=await f.call("comprender",{mensaje});
    assert.equal(c.understanding.intent,"clarify",mensaje);
    assert.equal(c.understanding.date,undefined);
    assert.equal(c.understanding.time,undefined);
  }
  const q=await f.call("mensaje",{mensaje:"¿Cuánto cuesta Corte?",precioServicio:{id:"s1",value:15000}});
  assert.equal(q.code,400);
  assert.equal(f.reads(),0);
});
test("propuesta explícita conserva la validación de campo, servicio y valor",async()=>{
  const f=fixture(),previous=process.env.JWT_SECRET;
  process.env.JWT_SECRET="otturn-test-only";
  try{
    const result=await f.call("mensaje",{mensaje:"Cambiá el precio de Corte a 15.000"});
    assert.equal(result.kind,"proposal");
    assert.equal(verifyProposal(result.token,process.env.JWT_SECRET).value,15000);
    assert.equal(f.reads(),1);
  }finally{if(previous===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=previous}
});
test("FAQ y ayuda no niegan flujos habilitados ni simulan cierre",async()=>{
  for(const q of ["Cómo cancelo una reserva","Cómo creo un turno desde Otturn"]){
    const faq=findOtturnFaq(q);assert.ok(faq?.supported);assert.match(faq.answer,/confirm/i);assert.doesNotMatch(faq.answer,/No puedo (?:cancelar reservas|crear una reserva)/i);
    const result=await understandRemote(q,{});
    assert.equal(result.intent,"help");assert.match(result.reply,/confirm/i);
  }
  assert.match(findOtturnFaq("Cómo cierro caja").answer,/No puedo cerrar la caja desde el chat/i);
});
test("propuesta de mover conserva campos originales y un ID de solicitud firmado",async()=>{
  const f=fixture(),previous=process.env.JWT_SECRET;
  process.env.JWT_SECRET="move-test-only";
  try{
    const initial=await f.call("reprogramar",{id:"t1",fecha:"2027-01-03",hora:"15:00"});
    assert.equal(initial.success,true);
    const payload=JSON.parse(Buffer.from(initial.token.split(".")[0],"base64url").toString());
    assert.match(payload.solicitud_id,/^[\da-f]{8}-/);
    for(const key of ["originalEquipo","originalSucursal","originalEstado","originalServicio","originalDuracion"])
      assert.deepEqual(payload[key],f.preview[key]);
    const confirmed=await f.call("reprogramar",{confirmar:true,token:initial.token});
    assert.equal(confirmed.success,true);
    assert.equal(f.calls.at(-1).input.solicitud_id,payload.solicitud_id);
  }finally{if(previous===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=previous}
});
