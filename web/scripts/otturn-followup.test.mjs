import test from "node:test"
import assert from "node:assert/strict"
import { financeFollowup } from "../src/migrated/panel/otturn-followup.ts"
import { financeReply } from "../src/migrated/panel/otturn-finance.ts"
import { productIntent, productSalesQuery } from "../src/migrated/panel/otturn-products.ts"

test("conserva el indicador al cambiar el período",async()=>{
 const next=financeFollowup("¿Y el mes pasado?","¿Cuánto cobré este mes?")
 assert.match(next,/cuánto cobré mes pasado/i)
 const paths=[]
 const result=await financeReply(next,"demo",async path=>{
  paths.push(path);return {periodo:"2026-11",summary:{ingresosBrutos:12000}}
 },undefined,new Date("2026-12-23T15:00:00Z"))
 assert.match(paths[0],/mes=2026-11/)
 assert.equal(result.visual.items[0].value,12000)
})
test("cambia indicador conservando período y evita repetir acciones",()=>{
 assert.match(financeFollowup("¿Y los gastos?","¿Cuánto cobré en enero de 2026?"),/gastos enero de 2026/)
 assert.equal(financeFollowup("¿Y el mes pasado?","Cargá un gasto de 5000"),undefined)
 assert.equal(financeFollowup("Agendame un turno","¿Cuánto cobré este mes?"),undefined)
})
test("una consulta de ventas nunca prepara un descuento de stock",()=>{
 for(const q of ["¿Qué productos vendí?","¿Cuántos productos vendimos?","¿Cuánto vendí este mes?"]){
  assert.equal(productSalesQuery(q),true)
  assert.equal(productIntent(q),undefined)
 }
 assert.equal(productIntent("Vendí 2 shampoo"),"sell")
 assert.equal(productIntent("¿Cuánto stock queda de shampoo?"),"stock")
 assert.equal(productIntent("Cambiá el stock de shampoo"),undefined)
})
