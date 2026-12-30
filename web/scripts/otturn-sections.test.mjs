import test from "node:test"
import assert from "node:assert/strict"
import { wantsNewBooking, wantsBookingMove, dateFromText, timeFromText, matchOtturnServices, containsName } from "../src/migrated/panel/otturn-language.ts"
import { actionKind, quickReply } from "../src/migrated/panel/otturn-actions.ts"
import { asksAvailability } from "../src/migrated/panel/otturn-availability.ts"
import { navigationRequest, panelDestination } from "../src/migrated/panel/otturn-navigation.ts"
import { depositPercentRequest, financeReply } from "../src/migrated/panel/otturn-finance.ts"

test("agenda reconoce pedidos cotidianos y distingue mover", () => {
  for(const q of ["Poneme un turno", "Agendame a Juan", "Quiero agendar un turno"]) assert.equal(wantsNewBooking(q),true,q)
  for(const q of ["Moveme el turno de Juan", "Reprogramá el turno"]) assert.equal(wantsBookingMove(q),true,q)
  assert.equal(asksAvailability("¿Hay lugar mañana?"),true)
  assert.equal(wantsNewBooking("¿Hay turnos libres mañana?"),false)
})
test("servicios y datos de reserva", () => {
  const q="para jose un corte de pelo a las 2 de la tarde mañana"
  assert.equal(timeFromText(q),"14:00")
  assert.equal(dateFromText(q,new Date("2026-12-23T15:00:00Z")),"2026-12-24")
  assert.equal(matchOtturnServices(q,[{nombre:"Corte de pelo"},{nombre:"Masajes"}])[0].nombre,"Corte de pelo")
})
test("horas y fechas habladas en mensajes de agenda", () => {
  for(const [q,expected] of [
    ["a las dos de la tarde","14:00"],["para las nueve y media","09:30"],
    ["a las tres y cuarto de la tarde","15:15"],["a las once","11:00"]
  ])assert.equal(timeFromText(q),expected,q)
  const now=new Date("2026-12-23T15:00:00Z")
  assert.equal(dateFromText("en dos días",now),"2026-12-25")
  assert.equal(dateFromText("dentro de tres días",now),"2026-12-26")
})
test("secciones y navegación cotidiana", () => {
  for(const [q,section] of [
    ["¿Dónde veo mis gastos?","finanzas"],["¿Cómo veo los medios de pago?","pagos"],
    ["¿Dónde están los clientes?","clientes"],["Abrime servicios","servicios"],
    ["¿Dónde están los feriados?","horarios"],["¿Dónde veo el equipo?","equipo"]
  ]) {
    assert.ok(navigationRequest(q),q)
    assert.equal(panelDestination(q)?.section,section,q)
  }
})
test("cambios y consultas se mantienen separados", () => {
  assert.equal(actionKind("El viernes laburamos de 9 a 13"),"hours")
  assert.equal(actionKind("Cancelá el turno de Juan"),"cancel")
  assert.equal(actionKind("Juan no vino"),"absence")
  assert.equal(depositPercentRequest("Cambiame la seña a 50%").value,50)
  assert.equal(depositPercentRequest("¿Cuánto es la seña?"),undefined)
  assert.ok(quickReply("q onda"))
})
test("clientes y servicios con nombres parecidos conservan coincidencias", () => {
  assert.equal(containsName("turno de José Pérez","Jose Perez"),true)
  assert.equal(matchOtturnServices("corte",[{nombre:"Corte clásico"},{nombre:"Corte largo"}]).length,2)
})
test("finanzas y cobros responden con datos del negocio", async () => {
  const read=async path=>path.includes("/finanzas/")
    ? {periodo:new URL("https://example.test"+path).searchParams.get("mes"),summary:{ingresosBrutos:10000,gastosTotales:3000,comisionesTotales:0,balance:7000,saldoPendiente:500,turnosAtendidos:2}}
    : {settings:{planes:{basico:{}},plan:"basico",metodo_pago:"sena",porcentaje_sena:30}}
  assert.match((await financeReply("¿Cómo va mi negocio?","demo",read)).reply,/Consejos/)
  assert.match((await financeReply("¿Cuánto tengo pendiente de cobrar?","demo",read)).reply,/Saldo pendiente/)
  assert.match((await financeReply("¿Qué medios de pago tengo?","demo",read)).reply,/Efectivo/)
})
