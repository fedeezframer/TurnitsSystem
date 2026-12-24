import test from "node:test"
import assert from "node:assert/strict"
import { dialogueHelp } from "../src/migrated/panel/otturn-dialog.ts"

test("orienta pedidos vagos con opciones accionables", () => {
  assert.equal(dialogueHelp("Me ayudas?", {}).options.length, 4)
  assert.equal(dialogueHelp("¿Qué puedo hacer?", {}).options.length, 4)
})
test("retoma el paso pendiente sin perder contexto", () => {
  assert.match(dialogueHelp("No entendí", {booking:true}).text, /nombre/)
  assert.match(dialogueHelp("¿Y ahora?", {booking:true,client:true}).text, /servicio/)
  assert.match(dialogueHelp("¿Qué sigue?", {booking:true,client:true,service:true}).text, /fecha/)
  assert.match(dialogueHelp("No entiendo", {reviewing:true})?.text || dialogueHelp("No entendí", {reviewing:true}).text, /Descartar/)
})
test("no interfiere con pedidos concretos", () => {
  assert.equal(dialogueHelp("Agendame a Ana mañana", {}), undefined)
})
