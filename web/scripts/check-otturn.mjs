import assert from "node:assert/strict"
import { actionKind, prepareAction, quickReply } from "../src/migrated/panel/otturn-actions.ts"
import { isBookingDismissal, moveClientName, wantsBookingMove } from "../src/migrated/panel/otturn-language.ts"

for (const [mensaje, nombre] of [
  ["mové el turno de Juan mañana a las 15", "Juan"],
  ["moveme el turno de Carla Gómez a las 14", "Carla Gómez"],
  ["mueve la reserva de Juan el martes a las 10", "Juan"],
  ["Juan me pidió pasar el turno", "Juan"],
]) {
  assert.equal(wantsBookingMove(mensaje), true, mensaje)
  assert.equal(moveClientName(mensaje), nombre, mensaje)
}
assert.equal(wantsBookingMove("¿Cómo puedo mover el turno?"), false)
assert.equal(wantsBookingMove("No quiero mover el turno de Juan"), false)
assert.equal(isBookingDismissal("cancelá el turno de Ana"), false)
assert.equal(actionKind("cancelá el turno de Ana"), "cancel")
assert.equal(isBookingDismissal("cancelá"), true)
assert.equal(isBookingDismissal("mejor no"), true)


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
assert.equal((await chat("Ana no vino a las 10:00")).review.path, "/admin/turnos/demo/0/asistencia")
assert.equal((await chat("Ana no vino a las 20")).review, undefined)
assert.equal((await chat("Ana no vino a las 10")).review, undefined, "ambiguous 12-hour time needs clarification")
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
assert.equal((await chat("Ana me canceló el de las 10:00")).review.path, "/turnos/0")
assert.equal(actionKind("No quiero cancelar el turno"), undefined)

import { financeReply } from "../src/migrated/panel/otturn-finance.ts"
const settings = {
  plan: "premium",
  planes: { premium: { mediosOffline: true } },
  mp_conectado: true,
  metodo_pago: "total",
  acepta_efectivo: false,
  acepta_transferencia: false,
  cbu_final: "1234",
  agenda_sin_pagos: false,
}
async function read(path) {
  if (path === "/settings/demo?vista=cobros") return { settings }
  if (path === "/finanzas/demo/caja/actividad")
    return {
      fecha: "2026-12-17",
      cobros: { efectivo: 150000, transferencia: 20000, mercadopago: 0, otros: 0 },
    }
  assert.match(path, /^\/finanzas\/demo\?mes=2026-(11|12)$/)
  return {
    periodo: path.slice(-7),
    summary: {
      ingresosBrutos: 20000,
      gastosTotales: 8000,
      comisionesTotales: 1000,
      balance: 12000,
      saldoPendiente: 2000,
      mayorGasto: { label: "Productos", total: 7000, porcentajeGastos: 87.5 },
    },
    gastos: [{ fecha: "2026-12-17", descripcion: "crema", monto: 7000 }],
  }
}
const askFinance = (message, pending) => financeReply(message, "demo", read, pending, now)
const expense = (await askFinance("Cargá un gasto de 12 mil")).next
assert.equal(expense.review, undefined)
const supplies = (await askFinance("en insumos", expense)).next
assert.deepEqual(supplies.review.body, {
  descripcion: "insumos",
  fecha: "2026-12-17",
  monto: 12000,
  categoria: "productos",
  tipo: "variable",
  recurrente: false,
})
assert.equal((await askFinance("mejor $15.200,50", supplies)).next.review.body.monto, 15200.5)
assert.equal((await askFinance("pagué ayer $40.000 de alquiler fijo")).next.review.body.fecha, "2026-12-16")
assert.equal((await askFinance("registrá un gasto de 10 y 12 mil")).next.review, undefined)
assert.deepEqual((await askFinance("deshabilitá pagos")).next.review.body, { agenda_sin_pagos: true })
assert.deepEqual((await askFinance("activá efectivo")).next.review.body, { acepta_efectivo: true })
assert.deepEqual((await askFinance("habilita transferencias")).next.review.body, {
  acepta_transferencia: true,
})
for (const question of [
  "¿Cómo desactivo pagos?",
  "¿Me conviene habilitar efectivo?",
  "¿Cuánto gasté hoy?",
  "no habilites pagos",
  "qué me recomendás",
  "compará los gastos con el mes pasado",
]) {
  assert.equal((await askFinance(question, supplies)).next, undefined)
}
assert.match((await askFinance("¿Cuánto cobré hoy?")).reply, /1.700/)
assert.match((await askFinance("¿Cuánto gasté hoy?")).reply, /7.000/)
assert.match((await askFinance("compará mis gastos con el mes pasado")).reply, /2026-11/)
assert.match((await askFinance("recomendaciones")).reply, /87.5/)
assert.equal(await askFinance("agendame a María en efectivo"), undefined)
