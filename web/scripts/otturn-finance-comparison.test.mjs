import test from "node:test"
import assert from "node:assert/strict"
import { financeReply } from "../src/migrated/panel/otturn-finance.ts"

const read=async path=>{
  const periodo=new URL("https://example.test"+path).searchParams.get("mes")
  const current=periodo==="2026-12"
  return {periodo,summary:{ingresosBrutos:current?300:100,gastosTotales:50,balance:current?250:50,
    saldoPendiente:0,comisionesTotales:0,turnosAtendidos:2,actividadDiaria:[{fecha:periodo+"-01",facturado:100,minutosReservados:60,sinDuracion:0,turnos:1}]}}
}
const now=new Date("2026-12-23T15:00:00Z")
test("resumen y comparación son componentes diferentes", async()=>{
  const overview=await financeReply("¿Cómo va mi negocio?","demo",read,undefined,now)
  const compare=await financeReply("Compará mis finanzas con el mes anterior","demo",read,undefined,now)
  assert.equal(overview.visual.title,"Resumen financiero")
  assert.equal(overview.visual.activity.length,1)
  assert.ok(overview.advice.length)
  assert.equal(compare.visual.title,"Comparación mensual")
  assert.equal(compare.visual.items.length,6)
  assert.match(compare.reply,/\+.*200/)
  assert.equal(compare.visual.activity,undefined)
})
