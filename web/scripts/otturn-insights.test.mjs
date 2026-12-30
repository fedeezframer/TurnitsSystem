import test from "node:test"
import assert from "node:assert/strict"
import { insightIntent, insightReply } from "../src/migrated/panel/otturn-insights.ts"
import { comparisonPeriods, financeReply } from "../src/migrated/panel/otturn-finance.ts"

test("distingue retorno, ocupación y acciones",()=>{
 assert.equal(insightIntent("¿Cuántos clientes vuelven?"),"return")
 assert.equal(insightIntent("¿Qué días están más ocupados?"),"occupancy")
 assert.equal(insightIntent("¿Qué horas están más libres?"),"hours")
 assert.equal(insightIntent("Agendame un turno mañana"),undefined)
})
test("calcula retorno y ordena ocupación según minutos disponibles",async()=>{
 const read=async()=>({success:true,retorno:{elegibles:8,volvieron:2},dias:[
  {fecha:"2026-12-23",franjas:[{disponible:100,ocupado:50}]},
  {fecha:"2026-12-24",franjas:[{disponible:40,ocupado:36}]}
 ]})
 assert.match((await insightReply("¿Cuántos clientes vuelven?","demo",read)).reply,/25%/)
 const result=await insightReply("¿Qué días están más ocupados?","demo",read)
 assert.ok(result.reply.indexOf("2026-12-24")<result.reply.indexOf("2026-12-23"))
 assert.match((await insightReply("¿Qué horas están más libres?","demo",read)).reply,/disponibilidad/)
})
test("compara los meses solicitados y prioriza el indicador",async()=>{
 assert.deepEqual(comparisonPeriods("compara gastos de enero con marzo","2026-12-23"),["2026-01","2026-03"])
 assert.deepEqual(comparisonPeriods("compara con noviembre","2026-12-23"),["2026-12","2026-11"])
 const read=async path=>({periodo:path.split("mes=")[1],summary:{ingresosBrutos:100,gastosTotales:30,balance:70}})
 const result=await financeReply("Compará gastos de enero con marzo","demo",read,undefined,new Date("2026-12-23T15:00:00Z"))
 assert.equal(result.visual.items.length,2)
 assert.match(result.visual.items[0].label,/Gastos/)
})
test("desglosa gastos sin repetir el resumen",async()=>{
 const read=async path=>({periodo:path.split("mes=")[1],summary:{categorias:[
  {label:"Alquiler",total:100},{label:"Productos",total:200}
 ]}})
 const result=await financeReply("¿En qué categoría gasté más?","demo",read,undefined,new Date("2026-12-23T15:00:00Z"))
 assert.equal(result.visual.items[0].label,"Productos")
})
test("distingue horas reservadas y cobros atribuidos al equipo",async()=>{
 const read=async path=>({periodo:path.split("mes=")[1],summary:{
  actividadDiaria:[{fecha:"2026-12-23",facturado:12000,minutosReservados:90,sinDuracion:1,turnos:2}],
  colaboradores:[{nombre:"Ana",cobrado:100,neto:90},{nombre:"Luis",cobrado:200,neto:150}]
 }})
 const now=new Date("2026-12-23T15:00:00Z")
 const hours=await financeReply("¿Cuántas horas trabajé hoy?","demo",read,undefined,now)
 assert.match(hours.reply,/1,5 h/)
 assert.match(hours.reply,/sin duración/)
 const team=await financeReply("¿Quién del equipo cobró más?","demo",read,undefined,now)
 assert.equal(team.visual.items[0].label,"Luis")
})
