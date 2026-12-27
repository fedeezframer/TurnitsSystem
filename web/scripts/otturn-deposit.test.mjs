import test from "node:test"
import assert from "node:assert/strict"
import { depositPercentRequest, financeReply } from "../src/migrated/panel/otturn-finance.ts"

test("entiende pedidos de porcentaje de seña", () => {
  for(const q of ["Cambiame el porcentaje de seña a 50","cambiame la seña a 50%","Poné la seña en 40 por ciento"])
    assert.equal(depositPercentRequest(q).value, q.includes("40")?40:50, q)
})
test("rechaza importes y porcentajes fuera de rango", () => {
  for(const q of ["Cambiá la seña a 10%","Cambiá la seña a 101%","Cambiá la seña a 50 pesos","Cambiá la seña a -50%"])
    assert.equal(depositPercentRequest(q).invalid,true,q)
  assert.equal(depositPercentRequest("¿Cuánto es la seña de 50%?"),undefined)
  assert.equal(depositPercentRequest("agendalo a Dani para corte de pelo a las 4 de la tarde el jueves q viene, me pago una seña de 9k en transferencia"),undefined)
})
test("prepara una propuesta sin guardar", async () => {
  const calls=[]
  const result=await financeReply("cambiame la seña a 50%","demo",async path=>{
    calls.push(path)
    return {settings:{planes:{basico:{}},plan:"basico",metodo_pago:"sena",porcentaje_sena:30}}
  })
  assert.equal(calls.length,1)
  assert.deepEqual(result.next.review.body,{porcentaje_sena:50})
  assert.match(result.next.review.title,/30% → 50%/)
})
