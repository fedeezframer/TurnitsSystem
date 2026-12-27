import test from "node:test"
import assert from "node:assert/strict"
import { bookingClientFromText, wantsNewBooking, timeFromText, dateFromText, matchOtturnServices, nameFromReply, isBookingConfirmation, paymentFromText } from "../src/migrated/panel/otturn-language.ts"

test("pedido completo después de elegir agendar", () => {
  const q="para jose un corte de pelo a las 2 de la tarde mañana"
  assert.equal(wantsNewBooking("Quiero agendar un turno"),true)
  assert.equal(bookingClientFromText(q),"jose")
  assert.equal(timeFromText(q),"14:00")
  assert.equal(dateFromText(q,new Date("2026-12-23T15:00:00Z")),"2026-12-24")
  assert.equal(matchOtturnServices(q,[{nombre:"Corte de pelo"}])[0].nombre,"Corte de pelo")
})
test("no confunde fechas con clientes", () => {
  assert.equal(bookingClientFromText("para mañana"),undefined)
  assert.equal(bookingClientFromText("para las 14"),undefined)
})
test("comprende una reserva coloquial completa y confirmaciones cortas",()=>{
 const q="agendame un turno para Tiago Alcantara el jueves q viene, es un corte de pelo a las 17 de la tarde, me pago por ahora la seña"
 assert.equal(wantsNewBooking(q),true)
 assert.equal(bookingClientFromText(q),"Tiago Alcantara")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-31")
 assert.equal(timeFromText(q),"17:00")
 assert.equal(paymentFromText(q)?.kind,"sena")
 assert.equal(nameFromReply("exacto agendame"),undefined)
 assert.equal(isBookingConfirmation("exacto agendame"),true)
})
