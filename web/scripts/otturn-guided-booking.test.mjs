import test from "node:test"
import assert from "node:assert/strict"
import { bookingClientFromText, bookingClientsAfterService, bookingClientsFromText, sequentialBookingFollowup, sequentialBookingForClient, sequentialBookingClientFromText, secondBookingTimeFromText, startsFromTime, isAtOrAfterTime, relativeBookingDirection, relativeBookingTime, requiresClientIdentityConfirmation, wantsNewBooking, timeFromText, dateFromText, matchOtturnServices, nameFromReply, isBookingConfirmation, paymentFromText } from "../src/migrated/panel/otturn-language.ts"
import { serviceQueryIntent, shouldAnswerDepositIntent } from "../src/migrated/panel/otturn-service-queries.ts"

test("pedido completo después de elegir agendar", () => {
  const q="para jose un corte de pelo a las 2 de la tarde mañana"
  assert.equal(wantsNewBooking("Quiero agendar un turno"),true)
  assert.equal(bookingClientFromText(q),"jose")
  assert.equal(timeFromText(q),"14:00")
  assert.equal(dateFromText(q,new Date("2026-12-23T15:00:00Z")),"2026-12-24")
  assert.equal(matchOtturnServices(q,[{nombre:"Corte de pelo"}])[0].nombre,"Corte de pelo")
})
test("no confunde fechas con clientes", () => {
  assert.equal(bookingClientFromText("para mañana"),undefined)
  assert.equal(bookingClientFromText("para las 14"),undefined)
})
test("comprende una reserva coloquial completa y confirmaciones cortas",()=>{
 const q="agendame un turno para Tiago Alcantara el jueves q viene, es un corte de pelo a las 17 de la tarde, me pago por ahora la seña"
 assert.equal(wantsNewBooking(q),true)
 assert.equal(bookingClientFromText(q),"Tiago Alcantara")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-31")
 assert.equal(timeFromText(q),"17:00")
 assert.equal(paymentFromText(q)?.kind,"sena")
 assert.equal(nameFromReply("exacto agendame"),undefined)
 assert.equal(isBookingConfirmation("exacto agendame"),true)
})
test("separa el cliente del servicio cuando aparecen con a y para",()=>{
 const services=[{nombre:"Corte de pelo"}]
 const q="agendalo a Dani para corte de pelo a las 7 de la tarde el jueves q viene, me pago 9k en transferencia"
 assert.equal(bookingClientFromText(q,services),"Dani")
 assert.equal(bookingClientFromText("agendame un turno para corte de pelo a las 19",services),undefined)
 assert.equal(matchOtturnServices(q,services)[0].nombre,"Corte de pelo")
 assert.equal(timeFromText(q),"19:00")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-31")
 assert.equal(paymentFromText(q)?.cents,900000)
})
test("un monto de seña pagada no se interpreta como porcentaje a cambiar",()=>{
 const q="agendalo a Dani para corte de pelo a las 4 de la tarde el jueves q viene, me pago una seña de 9k en transferencia"
 const payment=paymentFromText(q)
 assert.equal(payment?.kind,"sena")
 assert.equal(payment?.cents,900000)
 assert.equal(payment?.method,"transferencia")
 assert.equal(bookingClientFromText(q,[{nombre:"Corte de pelo"}]),"Dani")
})
test("entiende cliente al principio y no toma la mañana como mañana de fecha",()=>{
 const q="agendame un turno, Dani quiere corte de pelo para el jueves a las 8 de la mañana, me pagó una seña de 8k en efectivo"
 assert.equal(wantsNewBooking(q),true)
 assert.equal(bookingClientFromText(q,[{nombre:"Corte de pelo"}]),"Dani")
 assert.equal(matchOtturnServices(q,[{nombre:"Corte de pelo"}])[0].nombre,"Corte de pelo")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-31")
 assert.equal(timeFromText(q),"08:00")
 assert.deepEqual(paymentFromText(q),{method:"efectivo",kind:"sena",cents:800000})
})
test("prioriza una reserva con agendes sobre una consulta de seña",()=>{
 const q="hola, tengo 2 turnos nuevos, necesito q agendes corte de pelo para Dani a las 7 de la tarde el miercoles y a Marcos el mismo dia para el turno q le sigue, ambos me pagaron la seña"
 assert.equal(wantsNewBooking(q),true)
 assert.equal(serviceQueryIntent(q),undefined)
 assert.equal(shouldAnswerDepositIntent(q,"deposit",false,false),false)
 assert.equal(bookingClientFromText(q,[{nombre:"Corte de Pelo"}]),"Dani")
 assert.equal(matchOtturnServices(q,[{nombre:"Corte de Pelo"}])[0].nombre,"Corte de Pelo")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-30")
 assert.equal(timeFromText(q),"19:00")
 assert.equal(paymentFromText(q)?.kind,"sena")
 const followup=sequentialBookingFollowup(q,"Corte de Pelo","2026-12-30","19:00",40)
 assert.equal(followup,"agendalo a Marcos para Corte de Pelo el 2026-12-30 a las 19:40, también pagó la seña")
 assert.equal(bookingClientFromText(followup,[{nombre:"Corte de Pelo"}]),"Marcos")
})
test("elige el horario disponible anterior al que no estaba libre",()=>{
 assert.equal(relativeBookingDirection("bueno el horario de antes"),"earlier")
 assert.equal(relativeBookingTime("bueno el horario de antes",["19:00","19:20","20:00"],"19:40"),"19:20")
 assert.equal(relativeBookingTime("el horario de antes",["20:00"],"19:40"),undefined)
})
test("conserva dos clientes y dos horas mientras se completa el día",()=>{
 const q="agendame dos corte de pelo, uno para guille y otro para el pola, 17hs y 18hs, hace q ambos turnos esten seguidos"
 const answer="a los dos agendamelos para el martes"
 assert.equal(bookingClientFromText(q,[{nombre:"Corte de Pelo"}]),"guille")
 assert.equal(sequentialBookingClientFromText(q),"pola")
 assert.equal(timeFromText(q),"17:00")
 assert.equal(secondBookingTimeFromText(q),"18:00")
 assert.equal(dateFromText(answer,new Date("2026-12-27T15:00:00Z")),"2026-12-29")
 assert.equal(sequentialBookingForClient("pola","Corte de Pelo","2026-12-29","17:00",40,"18:00","transferencia",true),"agendalo a pola para Corte de Pelo el 2026-12-29 a las 18:00, también pagó la seña en transferencia")
})
test("separa dos nombres después del servicio y toma desde como hora mínima",()=>{
 const q="agendame dos turnos seguidos para corte de pelo a Mati y Joaco, el martes a partir de las 16hs"
 const services=[{nombre:"Corte de Pelo"}]
 assert.deepEqual(bookingClientsAfterService(q,services),["mati","joaco"])
 assert.equal(bookingClientFromText(q,services),"mati")
 assert.equal(startsFromTime(q),true)
 assert.equal(timeFromText(q),"16:00")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-29")
 assert.equal(sequentialBookingForClient("Joaco","Corte de Pelo","2026-12-29","16:00",40),"agendalo a Joaco para Corte de Pelo el 2026-12-29 a las 16:40")
})
test("separa nombres con para y rechaza opciones antes de apartir de",()=>{
 const q="agendame dos turnos de corte de pelo para el pola y mati, que esten seguidos apartir de las 14hs del martes"
 const services=[{nombre:"Corte de Pelo"}]
 assert.deepEqual(bookingClientsAfterService(q,services),["pola","mati"])
 assert.equal(bookingClientFromText(q,services),"pola")
 assert.equal(startsFromTime(q),true)
 assert.equal(timeFromText(q),"14:00")
 assert.equal(isAtOrAfterTime("09:00","14:00"),false)
 assert.equal(isAtOrAfterTime("14:00","14:00"),true)
})
test("recorta artículos de los dos clientes cuando comparten servicio",()=>{
 const q="agendame dos turnos de corte de pelo para nico y el chichi el martes a partir de las 15hs"
 const services=[{nombre:"Corte de Pelo"}]
 assert.deepEqual(bookingClientsAfterService(q,services),["nico","chichi"])
 assert.equal(bookingClientFromText(q,services),"nico")
 assert.equal(sequentialBookingClientFromText(q),undefined)
 assert.equal(sequentialBookingForClient("chichi","Corte de Pelo","2026-12-29","15:00",40),"agendalo a chichi para Corte de Pelo el 2026-12-29 a las 15:40")
})
test("entiende dos clientes antes del verbo de reserva",()=>{
 const q="nico y hugo quieren turno para cortar el pelo el dia 30 para las 6 de la tarde, ambos turnos deben estar seguidos"
 const services=[{nombre:"Corte de Pelo"}]
 assert.equal(wantsNewBooking(q),true)
 assert.deepEqual(bookingClientsFromText(q,services),["nico","hugo"])
 assert.equal(bookingClientFromText(q,services),"nico")
 assert.equal(sequentialBookingClientFromText(q),"hugo")
 assert.equal(matchOtturnServices(q,services)[0].nombre,"Corte de Pelo")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-30")
 assert.equal(timeFromText(q),"18:00")
 assert.equal(sequentialBookingForClient("hugo","Corte de Pelo","2026-12-30","18:00",40),"agendalo a hugo para Corte de Pelo el 2026-12-30 a las 18:40")
})
test("no inventa que pagaron seña en el segundo turno",()=>{
 const q="tomi y chacho quieren agendar turno para corte de pelo a las 17hs ambos turnos seguidos el dia 30"
 const followup=sequentialBookingFollowup(q,"Corte de Pelo","2027-01-01","17:00",40)
 assert.equal(followup,"agendalo a chacho para Corte de Pelo el 2027-01-01 a las 17:40")
})
test("entiende dos clientes al principio aunque no diga agendar",()=>{
 const q="Tiago y Hugo, corte de pelo para las 17hs y el horario siguiente, ambos seguidos para el miercoles"
 const services=[{nombre:"Corte de Pelo"}]
 assert.equal(wantsNewBooking(q),true)
 assert.deepEqual(bookingClientsFromText(q,services),["Tiago","Hugo"])
 assert.equal(bookingClientFromText(q,services),"Tiago")
 assert.equal(sequentialBookingClientFromText(q),"Hugo")
 assert.equal(matchOtturnServices(q,services)[0].nombre,"Corte de Pelo")
 assert.equal(timeFromText(q),"17:00")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-30")
 assert.equal(sequentialBookingForClient("Hugo","Corte de Pelo","2026-12-30","17:00",40),"agendalo a Hugo para Corte de Pelo el 2026-12-30 a las 17:40")
})
test("reconoce dos clientes que quieren un servicio con dos horas explícitas",()=>{
 const q="lauti y yuyo quieren corte de pelo a las 17hs y 18hs para el martes"
 const services=[{nombre:"Corte de Pelo"}]
 assert.equal(wantsNewBooking(q),true)
 assert.deepEqual(bookingClientsFromText(q,services),["lauti","yuyo"])
 assert.equal(bookingClientFromText(q,services),"lauti")
 assert.equal(sequentialBookingClientFromText(q),"yuyo")
 assert.equal(timeFromText(q),"17:00")
 assert.equal(secondBookingTimeFromText(q),"18:00")
 assert.equal(dateFromText(q,new Date("2026-12-27T15:00:00Z")),"2026-12-29")
})
test("respeta la segunda hora escrita y confirma un apellido inferido",()=>{
 const q="joaco y pipo quieren corte de pelo para el martes a las 10 de la mañana y 10:30hs"
 assert.equal(timeFromText(q),"10:00")
 assert.equal(secondBookingTimeFromText(q),"10:30")
 assert.equal(sequentialBookingForClient("Pipo","Corte de Pelo","2026-12-29","10:00",40,"10:30"),"agendalo a Pipo para Corte de Pelo el 2026-12-29 a las 10:30")
 assert.equal(requiresClientIdentityConfirmation("Joaco quiere corte","Joaco",{nombre:"Joaco",apellido:"Mall"}),true)
 assert.equal(requiresClientIdentityConfirmation("Joaco Mall quiere corte","Joaco Mall",{nombre:"Joaco",apellido:"Mall"}),false)
 assert.equal(requiresClientIdentityConfirmation("Joaco quiere corte","Joaco",{nombre:"Joaco"}),false)
})
