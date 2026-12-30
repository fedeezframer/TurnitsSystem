import test from "node:test"
import assert from "node:assert/strict"
import { financeDailyActivity } from "../api/finance-daily-activity.js"

test("agrupa cobros y duración reservada de turnos atendidos", () => {
  const rows=financeDailyActivity([
    {fecha:"2026-12-01",duracion_reservada:60,amount:20000},
    {fecha:"2026-12-01",duracion_reservada:30,amount:10000},
    {fecha:"2026-12-02",duracion_reservada:null,amount:5000}
  ],turn=>({bruto:turn.amount}))
  assert.deepEqual(rows,[
    {fecha:"2026-12-01",facturado:300,minutosReservados:90,sinDuracion:0,turnos:2},
    {fecha:"2026-12-02",facturado:50,minutosReservados:0,sinDuracion:1,turnos:1}
  ])
})
