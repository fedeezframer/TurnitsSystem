import { everydayOtturn, wantsNewBooking, wantsBookingMove } from "./otturn-language.ts"

export function asksAvailability(value:string):boolean {
  const q=everydayOtturn(value)
  if(wantsNewBooking(q)||wantsBookingMove(q)||/\b(?:cancelar|cancelame|reprogramar)\b/.test(q))return false
  return /\b(?:disponibilidad|horarios? libres?|horarios? disponibles?|hay (?:lugar|turnos?|horarios?)|tenes (?:lugar|turnos?|horarios?)|tienen (?:lugar|turnos?|horarios?)|que horarios? hay|a que hora hay)\b/.test(q)
}

export function availabilitySummary(slots:{hora:string;lleno?:boolean;disponibles:number}[], date:string, service:string) {
  const times=[...new Set(slots.filter(s=>!s.lleno&&s.disponibles>0).map(s=>s.hora.slice(0,5)))].sort()
  return {times,text:times.length
    ? "Disponibilidad para "+service+" el "+date+" · "+times.join(", ")+"."
    : "No encontré horarios libres para "+service+" el "+date+"."}
}
