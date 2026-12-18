import assert from "node:assert/strict"
import { actionKind, prepareAction, quickReply } from "../src/migrated/panel/otturn-actions.ts"

const now = new Date("2026-12-17T17:00:00-03:00")
const visits = ["10:00", "15:30"].map((hora, i) => ({
  id: String(i),
  nombre: "Ana",
  apellido: "Paz",
  estado: "confirmado",
  hora,
  servicio: "Corte",
}))
const services = [
  { id: "s1", nombre: "Corte", precio: 9500 },
  { id: "s2", nombre: "Color", precio: 16000 },
]
async function request(path, body) {
  if (path.startsWith("/agenda/")) return { dias: [{ fecha: "2026-12-17", turnos: visits }] }
  if (path.startsWith("/settings/")) return { settings: { excepciones: ["2026-12-18"] } }
  assert.equal(path, "/otturn/mensaje")
  if (!body.precioServicio) return { services }
  const { id, value } = body.precioServicio
  const s = services.find((service) => service.id === id)
  return { kind: "proposal", field: "precio", name: s.nombre, previous: s.precio, value, token: "test" }
}
async function chat(...messages) {
  let state = { kind: actionKind(messages[0]) }
  assert.ok(state.kind)
  for (const message of messages) state = (await prepareAction(state, message, "demo", request, now)).next
  return state
}
assert.ok(quickReply("¡Holaaa Otturn, cómo andás?"))
assert.equal(quickReply("Hola, Ana no vino"), undefined)
assert.equal(actionKind("agendame un turno mañana"), undefined)
assert.equal((await chat("Ana me canceló", "el 2")).review.path, "/turnos/1")
assert.equal((await chat("un cliente se ausentó", "Ana", "la primera")).review.body.ausente, true)
assert.equal((await chat("Ana no vino a las 10")).review.path, "/admin/turnos/demo/0/asistencia")
assert.equal((await chat("Ana no vino a las 20")).review, undefined)
assert.equal(
  (await chat("quiero cambiar el precio de un servicio", "Corte", "12 mil")).review.body.token,
  "test"
)
assert.equal((await chat("cambiame el presio del corte a $15.000", "mejor 18k")).amount, 18000)
assert.equal((await chat("subí el precio del corte un 10%")).review, undefined)
assert.deepEqual((await chat("mañana voy a trabajar de 9:30 a 18", "mejor de 10 a 16")).review.body, {
  fecha: "2026-12-18",
  inicio: "10:00",
  fin: "16:00",
  anterior: ["2026-12-18"],
})
assert.equal((await chat("el viernes laburo", "9 a 15")).review.body.fecha, "2026-12-18")
assert.equal((await chat("el 20 de diciembre trabajo de 8 a 14")).review.body.fecha, "2026-12-20")
assert.equal((await chat("mañana trabajo de 20 a 9")).review, undefined)
assert.equal((await chat("todos los viernes trabajo de 9 a 16")).review, undefined)
assert.equal((await chat("mañana de 9 a 16", "mejor hasta las 18")).review.body.fin, "18:00")
assert.equal((await chat("Ana me canceló el de las 10")).review.path, "/turnos/0")
assert.equal(actionKind("No quiero cancelar el turno"), undefined)
