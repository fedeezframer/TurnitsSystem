import test from "node:test"
import assert from "node:assert/strict"
import { paymentFromText, bookingPaymentAmount } from "../src/migrated/panel/otturn-language.ts"
import { financeReply } from "../src/migrated/panel/otturn-finance.ts"

test("reconoce importes pagados sin símbolo ni medio explícito",()=>{
 const p=paymentFromText("Agendame para Gonzalito el sábado a las 15hs, me pagó 5000")
 assert.deepEqual(p,{kind:"otro",cents:500000})
 assert.equal(paymentFromText("Me pagó 5 mil en efectivo").cents,500000)
 assert.equal(paymentFromText("Me pagó $5.000,50 por transferencia").cents,500050)
 assert.equal(paymentFromText("Me pagó 5 lucas").cents,500000)
 const frasesDeCincoMil=[
  "Agendame para Tiago el 29 a las 17hs, me pagó 5000mil pesos",
  "Para Tiago el martes, me pagó 5 mil pesos",
  "Le cobré 5.000 pesos en efectivo",
  "Me transfirió 5k",
  "Me dejó cinco lucas",
  "Me pagó cinco mil pesos",
 ]
 for(const frase of frasesDeCincoMil) assert.equal(paymentFromText(frase).cents,500000,frase)
 assert.equal(paymentFromText("Me pagó -5000").cents,0)
})
test("distingue pago total, parcial y monto excesivo",()=>{
 assert.equal(bookingPaymentAmount({kind:"otro",cents:500000},5000).payment.kind,"total")
 assert.equal(bookingPaymentAmount({kind:"otro",cents:500000},23000).payment.kind,"otro")
 assert.ok(bookingPaymentAmount({kind:"otro",cents:500000},4000).error)
 assert.equal(paymentFromText("sin cobrar").method,"none")
 assert.equal(paymentFromText("Turno a las 15hs el sábado"),undefined)
})
test("responde el mejor día usando datos diarios del período",async()=>{
 const read=async()=>({periodo:"2026-12",summary:{actividadDiaria:[
  {fecha:"2026-12-20",facturado:10000,turnos:2,minutosReservados:60,sinDuracion:0},
  {fecha:"2026-12-21",facturado:25000,turnos:3,minutosReservados:90,sinDuracion:0}
 ]}})
 const r=await financeReply("¿Cuál fue mi mejor día?","demo",read,undefined,new Date("2026-12-23T15:00:00Z"))
 assert.match(r.reply,/2026-12-21/)
 assert.match(r.reply,/turnos atendidos/)
})
