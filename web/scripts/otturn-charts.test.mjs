import test from "node:test"
import assert from "node:assert/strict"
import { barGeometry, financeVisual, financeReply } from "../src/migrated/panel/otturn-finance.ts"

test("barras positivas, negativas y cero comparten escala", () => {
  const {zero,bars}=barGeometry([-50,100,0])
  assert.ok(Math.abs(zero-100/3)<0.001)
  assert.ok(Math.abs(bars[0].x)<0.001)
  assert.equal(bars[2].width,0)
  assert.deepEqual(barGeometry([0,0]).bars,[{x:0,width:0},{x:0,width:0}])
})
test("resumen financiero conserva valores y período", async () => {
  const result=await financeReply("¿Cómo va mi negocio?","demo",async path=>({
    periodo:new URL("https://example.test"+path).searchParams.get("mes"),
    summary:{ingresosBrutos:100,gastosTotales:150,comisionesTotales:0,balance:-50,saldoPendiente:20,turnosAtendidos:2}
  }),undefined,new Date("2026-12-23T15:00:00Z"))
  assert.equal(result.visual.period,"2026-12")
  assert.equal(result.visual.items.find(x=>x.tone==="balance").value,-50)
  assert.equal(financeVisual("mes",{ingresosBrutos:0,gastosTotales:0,balance:0,saldoPendiente:0}).items.length,4)
})
