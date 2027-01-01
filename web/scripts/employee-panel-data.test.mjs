import { test } from "node:test"
import assert from "node:assert/strict"
import { dashboardUpcoming, hasKnownPrice } from "../src/shared/dashboard-upcoming.js"

const turno = (hora, estado, extra = {}) => ({
    id: hora, fecha: "2027-01-01", hora, estado, duracion: 30, ...extra
})
test("shows only today's live/future appointments, using reserved duration", () => {
    const now = Date.parse("2027-01-01T15:15:00-03:00")
    const input = [
        turno("09:00", "no_asistio"),
        turno("12:00", "confirmado"),
        turno("15:00", "completado"),
        turno("15:00", "confirmado", { duracion_reservada: 40 }),
        turno("15:10", "pendiente"),
        turno("15:20", "pendiente"),
        turno("16:00", "confirmado"),
        turno("17:00", "cancelado"),
        turno("19:00", "confirmado", { ausente: true }),
        turno("22:00", "confirmado", { fecha: "2027-01-02" }),
    ]
    assert.deepEqual(dashboardUpcoming(input, now).map(t => [t.hora, t.dashboardStatus]), [
        ["15:00", "En curso"], ["15:20", "Pendiente"], ["16:00", "Confirmado"]
    ])
})
test("Argentina date remains correct around UTC midnight", () => {
    assert.equal(dashboardUpcoming([turno("23:45", "confirmado")], Date.parse("2027-01-02T02:30:00Z")).length, 1)
})
test("zero is a real price, absence or invalid data does not mean zero", () => {
    for (const value of [null, undefined, "", " ", "bad", false, Infinity]) assert.equal(hasKnownPrice(value), false)
    for (const value of [0, "0", 10000, "10000"]) assert.equal(hasKnownPrice(value), true)
})
