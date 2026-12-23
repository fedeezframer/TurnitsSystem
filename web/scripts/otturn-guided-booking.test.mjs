import test from "node:test"
import assert from "node:assert/strict"
import { bookingClientFromText, wantsNewBooking, timeFromText, dateFromText, matchOtturnServices } from "../src/migrated/panel/otturn-language.ts"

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
