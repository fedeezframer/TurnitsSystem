import test from "node:test"
import assert from "node:assert/strict"
import { financeReply } from "../src/migrated/panel/otturn-finance.ts"

const read=async path=>({periodo:new URL("https://example.test"+path).searchParams.get("mes"),summary:{
  ingresosBrutos:10000,gastosTotales:3000,balance:7000,saldoPendiente:500,comisionesTotales:200,
  ticket:2500,turnosAtendidos:4,categorias:[{categoria:"alquiler",total:1000}]
}})
const now=new Date("2026-12-23T15:00:00Z")
test("preguntas distintas muestran indicadores distintos", async () => {
  for(const [q,title,value] of [
    ["¿Cuánto cobré este mes?","Cobros brutos",10000],
    ["¿Cuánto gasté este mes?","Gastos totales",3000],
    ["¿Cuánto gané?","Balance operativo estimado",7000],
    ["¿Cuánto tengo pendiente de cobrar?","Saldo pendiente",500],
    ["¿Cuál es el ticket promedio?","Ticket promedio",2500],
    ["¿Cuánto gasté en alquiler?","Alquiler",1000]
  ]){
    const result=await financeReply(q,"demo",read,undefined,now)
    assert.equal(result.visual.title,title,q)
    assert.equal(result.visual.items[0].value,value,q)
    assert.equal(result.visual.items.length,1,q)
  }
})
test("resumen general conserva varios indicadores", async () => {
  const result=await financeReply("¿Cómo va mi negocio?","demo",read,undefined,now)
  assert.equal(result.visual.items.length,4)
})
