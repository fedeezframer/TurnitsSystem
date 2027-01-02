import test from "node:test"
import assert from "node:assert/strict"
import { otturnNonCommandReason, otturnMixedCommands, otturnAmbiguousDate, otturnAmbiguousTime, dateFromText, timeFromText, wantsNewBooking, wantsBookingMove, correctedBookingDetail } from "../src/migrated/panel/otturn-language.ts"
import { financeReply, depositPercentRequest } from "../src/migrated/panel/otturn-finance.ts"
import { productIntent } from "../src/migrated/panel/otturn-products.ts"
import { serviceStatusIntent } from "../src/migrated/panel/otturn-service-status.ts"
import { navigationRequest, panelDestination } from "../src/migrated/panel/otturn-navigation.ts"

test("negaciones, hipótesis, orientación y consultas no preparan escrituras",()=>{
  const cases=[
    ["No quiero que cambies el precio","negative"],["No me pauses el servicio","negative"],
    ["Si cambio el precio qué pasa","hypothetical"],["Si cambia el precio del Corte a 15000","hypothetical"],["Si cancela el turno","hypothetical"],["Si activa el efectivo","hypothetical"],["¿Y si reprogramo a Juan?","hypothetical"],
    ["Me podés decir dónde veo clientes","explanation"],["¿Cómo puedo activar el servicio?","explanation"],
    ["¿Cuántos turnos tengo?","query"],["¿Puedo pausar esto?","query"],["¿Los servicios están activos?","query"]
  ]
  for(const [q,reason] of cases){
    assert.equal(otturnNonCommandReason(q),reason,q)
    assert.equal(wantsNewBooking(q),false,q)
    assert.equal(wantsBookingMove(q),false,q)
    assert.equal(serviceStatusIntent(q),undefined,q)
    assert.equal(panelDestination(q)?.create??false,false,q)
  }
  assert.equal(otturnNonCommandReason("sí, cambiá el precio a 15000"),undefined)
  assert.equal(otturnNonCommandReason("Si, cambiá el precio a 15000"),undefined)
  assert.equal(productIntent("No quiero vender productos"),undefined)
  assert.equal(productIntent("Si vendo dos productos, ¿qué pasa?"),undefined)
  assert.equal(productIntent("¿Cuántos productos vendí?"),undefined)
  assert.equal(productIntent("Vendí dos shampoos"),"sell")
  assert.equal(serviceStatusIntent("Pausá Corte"),false)
  assert.equal(serviceStatusIntent("Activá Corte"),true)
  assert.equal(serviceStatusIntent("¿Podés pausarme el Mechitas?"),false)
  assert.equal(serviceStatusIntent("¿Podés activarme el Mechitas?"),true)
  assert.equal(serviceStatusIntent("¿Podés desactivarlo?"),false)
  assert.equal(serviceStatusIntent("¿Cómo puedo pausarme un servicio?"),undefined)
  assert.equal(wantsNewBooking("¿Podés agendarme un turno para Juan?"),true)
  assert.equal(wantsBookingMove("¿Podés reprogramarme el turno de Juan?"),true)
  assert.equal(productIntent("¿Podés pausarme el producto Shampoo?"),"pause")
  assert.equal(productIntent("Pausá el producto Shampoo"),"pause")
  assert.equal(navigationRequest("No abras servicios"),undefined)
  assert.equal(wantsNewBooking("¿Podés agendar un turno para Juan?"),true)
  assert.equal(wantsNewBooking("Agendame un turno para Juan, no pagó todavía"),true)
})
test("horas y fechas ambiguas requieren aclaración, no cambian el parser de slots explícitos",()=>{
  for(const q of ["el otro jueves","finde","fin de semana","jueves o viernes"])assert.equal(otturnAmbiguousDate(q),true,q)
  for(const q of ["jueves que viene","sábado del finde","el 24/12","mañana a las 8 de la mañana"])assert.equal(otturnAmbiguousDate(q),false,q)
  for(const q of ["a las cinco","a las 5","a las 5:30","para las nueve y media","a las 5 o a las 17"])assert.equal(otturnAmbiguousTime(q),true,q)
  for(const q of ["a las 05:30","a las cinco de la tarde","a las 17","10:30hs","a las 10 de la mañana y 10:30hs"])assert.equal(otturnAmbiguousTime(q),false,q)
  assert.equal(timeFromText("a las once"),"11:00")
  assert.equal(dateFromText("el otro jueves",new Date("2027-01-01T15:00:00Z")),undefined)
  assert.equal(dateFromText("el jueves por la mañana",new Date("2027-01-01T15:00:00Z")),"2027-01-07")
  assert.equal(correctedBookingDetail("el jueves a las 17, mejor el otro jueves"),"el otro jueves")
})
test("dos mutaciones distintas se piden por separado; dos clientes seguidos continúan",()=>{
  assert.equal(otturnMixedCommands("Agendame a Juli mañana y cambiá el precio de corte a 15000"),true)
  assert.equal(otturnMixedCommands("Cancelá el turno de Juan y agendame a Ana"),true)
  assert.equal(otturnMixedCommands("Agendame dos turnos para Mati y Joaco, ambos seguidos"),false)
  assert.equal(wantsNewBooking("Agendame dos turnos para Mati y Joaco, ambos seguidos"),true)
})
test("la caja no se cierra ni se consulta por accidente y la seña no cambia por preguntas",async()=>{
  let reads=0
  const read=async()=>{reads++;throw Error("No debía consultar")}
  for(const q of ["Cerrame la caja","¿Podés cerrar la caja?","¿Cómo cierro caja?"]){
    const r=await financeReply(q,"demo",read)
    assert.match(r.reply,/No puedo cerrar la caja/)
    assert.equal(r.next,undefined)
  }
  assert.equal(reads,0)
  for(const q of ["Si cambio la seña a 50%","No cambies la seña a 50%","¿Puedo cambiar la seña a 50%?","¿Cómo cambio la seña a 50%?"]){
    assert.equal(depositPercentRequest(q),undefined,q)
  }
  assert.equal(depositPercentRequest("Cambiame la seña a 50%").value,50)
  const result=await financeReply("No actives efectivo","demo",read)
  assert.equal(result.next,undefined)
  assert.equal(reads,0)
})
