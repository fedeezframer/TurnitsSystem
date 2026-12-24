import { everydayOtturn } from "./otturn-language.ts"

export function serviceStatusIntent(text:string):boolean|undefined {
  const q=everydayOtturn(text)
  if(/\b(?:pausad[oa]s?|activ[oa]s?|desactivad[oa]s?|reactivad[oa]s?)\b/.test(q)&&
    /\b(?:que|cual|cuales|cuantos|esta|estan|mostra\w*|ver|lista\w*)\b/.test(q))return
  if(/\b(?:no|nunca)\s+(?:quiero\s+)?(?:paus\w*|activ\w*|reactiv\w*|desactiv\w*)\b/.test(q))return
  if(/\b(?:desactiv\w*|paus\w*|suspend\w*)\b/.test(q))return false
  if(/\b(?:reactiv\w*|activ\w*|rehabilit\w*)\b/.test(q))return true
}
