import test from "node:test"
import assert from "node:assert/strict"
import { wantsNewBooking, asksForExplanation, dateFromText } from "../src/migrated/panel/otturn-language.ts"

test("pedidos manuales y cotidianos inician la preparación", () => {
  for (const text of ["Quiero agendar un turno manual", "Me anotás un turno", "Necesito cargar un turno presencial", "Reservame un turno"]) {
    assert.equal(wantsNewBooking(text), true, text)
  }
})

test("preguntas informativas no crean turnos", () => {
  for (const text of ["¿Cómo agendo un turno?", "¿Cómo funciona la agenda online?"]) {
    assert.equal(asksForExplanation(text), true, text)
    assert.equal(wantsNewBooking(text), false, text)
  }
})

test("la fecha del calendario conserva el día elegido", () => {
  assert.equal(dateFromText("2027-01-15"), "2027-01-15")
})
