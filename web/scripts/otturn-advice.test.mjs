import test from "node:test"
import assert from "node:assert/strict"
import { businessAdvice, financeReply } from "../src/migrated/panel/otturn-finance.ts"

test("prioriza pendientes y balance negativo con cifras registradas", () => {
  const advice = businessAdvice({ ingresosBrutos:100, gastosTotales:150, balance:-50, saldoPendiente:25, turnosAtendidos:3 })
  assert.equal(advice.length, 3)
  assert.match(advice[0], /pendientes/)
  assert.match(advice[1], /superan/)
})

test("sin datos evita inventar resultados", () => {
  assert.match(businessAdvice({ ingresosBrutos:0, gastosTotales:0, balance:0, saldoPendiente:0, turnosAtendidos:0 })[0], /Registrá/)
})

test("consulta cotidiana del negocio obtiene un informe del período", async () => {
  const result = await financeReply("¿Cómo va mi negocio?", "demo", async path => {
    const mes = new URL("https://example.test" + path).searchParams.get("mes")
    return { periodo:mes, summary:{ ingresosBrutos:100, gastosTotales:150, balance:-50, saldoPendiente:25, comisionesTotales:0, turnosAtendidos:3 } }
  }, undefined, new Date("2026-12-22T15:00:00Z"))
  assert.match(result.reply, /Consejos según los datos registrados/)
})
