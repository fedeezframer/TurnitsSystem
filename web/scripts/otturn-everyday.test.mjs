import test from "node:test"
import assert from "node:assert/strict"
import { everydayOtturn, wantsNewBooking, matchOtturnServices, bookingChoice } from "../src/migrated/panel/otturn-language.ts"
import { actionKind, prepareAction } from "../src/migrated/panel/otturn-actions.ts"

test("entiende abreviaturas y pedidos cotidianos", () => {
  assert.equal(everydayOtturn("q onda, dnd, tmb dsp"), "que onda, donde, tambien despues")
  for (const phrase of ["Poneme un turno", "Me anotás un turno", "Quiero agendar un turno"]) {
    assert.equal(wantsNewBooking(phrase), true, phrase)
  }
  assert.equal(actionKind("El viernes laburamos de 9 a 13"), "hours")
  assert.equal(wantsNewBooking("No quiero agendar un turno"), false)
})

test("servicios parecidos conservan las alternativas", () => {
  const services = [{nombre:"Corte clásico"}, {nombre:"Corte largo"}]
  assert.equal(matchOtturnServices("corte", services).length, 2)
  assert.equal(bookingChoice("segundo"), 1)
})

test("precio permite elegir entre servicios antes de proponer", async () => {
  const services = [{id:"a",nombre:"Corte clásico",precio:5000},{id:"b",nombre:"Corte largo",precio:7000}]
  const request = async () => ({services})
  const result = await prepareAction({kind:"price"}, "Cambiar precio", "demo", request)
  assert.equal(result.next.services.length, 2)
  assert.equal(result.next.review, undefined)
  const choice = await prepareAction(result.next, "2", "demo", request)
  assert.equal(choice.next.service.id, "b")
  assert.equal(choice.next.review, undefined)
})
