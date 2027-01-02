import { everydayOtturn, otturnNonCommandReason, otturnMixedCommands } from "./otturn-language.ts"

export function serviceStatusIntent(text:string):boolean|undefined {
  const q=everydayOtturn(text)
  if(otturnNonCommandReason(text)||otturnMixedCommands(text))return
  if(/\b(?:pausad[oa]s?|activ[oa]s?|desactivad[oa]s?|reactivad[oa]s?)\b/.test(q)&&
    /\b(?:que|cual|cuales|cuantos|esta|estan|mostra\w*|ver|lista\w*)\b/.test(q))return
  if(/\b(?:no|nunca)\s+(?:quiero\s+)?(?:paus\w*|activ\w*|reactiv\w*|desactiv\w*)\b/.test(q))return
  if(/\b(?:desactiv(?:a|ar|ame|alo|ala|es)|paus(?:a|ar|ame|alo|ala|es)|suspend(?:e|er|eme|elo|ela|as))\b/.test(q))return false
  if(/\b(?:reactiv(?:a|ar|ame|alo|ala|es)|activ(?:a|ar|ame|alo|ala|es)|rehabilit(?:a|ar|ame|alo|ala|es))\b/.test(q))return true
}
