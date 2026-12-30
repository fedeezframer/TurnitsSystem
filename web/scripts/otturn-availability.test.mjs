import test from "node:test"
import assert from "node:assert/strict"
import { asksAvailability, availabilitySummary } from "../src/migrated/panel/otturn-availability.ts"

test("distingue consultas de pedidos de reserva", () => {
  for(const q of ["¿Hay lugar mañana?", "¿Qué horarios libres hay?", "Consultar disponibilidad de corte"])
    assert.equal(asksAvailability(q), true, q)
  for(const q of ["Quiero agendar un turno mañana", "Reprogramar turno", "¿Cuánto cuesta el corte?"])
    assert.equal(asksAvailability(q), false, q)
})
test("muestra horarios únicos y libres", () => {
  const result=availabilitySummary([
    {hora:"10:00:00",disponibles:1}, {hora:"10:00",disponibles:2},
    {hora:"11:00",disponibles:0}, {hora:"12:00",disponibles:1,lleno:true}
  ],"2027-01-05","Corte")
  assert.deepEqual(result.times,["10:00"])
  assert.match(availabilitySummary([],"2027-01-05","Corte").text,/No encontré/)
})
