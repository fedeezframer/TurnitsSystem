import { everydayOtturn, wantsNewBooking, wantsBookingMove } from "./otturn-language.ts"

export function serviceQueryIntent(text:string):"catalog"|"deposit"|undefined {
  const q=everydayOtturn(text)
  if(wantsNewBooking(q)||wantsBookingMove(q)||/\b(?:cambia\w*|cambie\w*|pon\w*|ajust\w*|modific\w*|fij\w*|dej\w*|subi\w*|baja\w*)\b/.test(q))return
  if(/\b(?:sena|senia|anticipo|adelanto)\b/.test(q)&&/\b(?:cuanto|cual|que|consulta\w*|mostra\w*|ver|sena de|sena del)\b/.test(q))return "deposit"
  if(/\b(?:servicios|catalogo)\b/.test(q)&&/\b(?:mostra\w*|ver|lista\w*|cuales|que|todos|catalogo)\b/.test(q))return "catalog"
}

export function shouldAnswerDepositIntent(text:string,intent:string|undefined,bookingActive:boolean,moveActive:boolean):boolean {
  return intent==="deposit" && !bookingActive && !moveActive && !wantsNewBooking(text)
}
