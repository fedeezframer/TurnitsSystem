import { everydayOtturn, otturnNonCommandReason, otturnMixedCommands } from "./otturn-language.ts"

export type Product = {id:string;nombre:string;precio:number;stock:number|null;activo:boolean|string;imagen_url?:string|null}
export type ProductIntent = "list"|"stock"|"sell"|"pause"|"activate"
export function productSalesQuery(text:string):boolean {
  const q=everydayOtturn(text)
  return (/\b(?:productos?|extras?|inventario)\b/.test(q)||/\b(?:vendi|vendimos|vendieron|vendio)\b/.test(q))&&
    /\b(?:que|cuales|cuant[oa]s?|quien|mostra\w*|lista\w*|historial|resumen|estadisticas)\b/.test(q)&&
    /\b(?:vendi\w*|vendimos|vendieron|vendid\w*|ventas?)\b/.test(q)&&
    !/\b(?:registra\w*|carga\w*|anota\w*)\b/.test(q)
}
export function productIntent(text:string):ProductIntent|undefined {
  const q=everydayOtturn(text)
  if(/\b(?:no|nunca)\s+(?:quiero\s+)?(?:vend\w*|vendi\w*|paus\w*|activ\w*)\b/.test(q))return
  if(productSalesQuery(q)||otturnMixedCommands(text))return
  const nonCommand=otturnNonCommandReason(text)
  if(nonCommand==="negative"||nonCommand==="hypothetical"||nonCommand==="explanation")return
  if(/\b(?:stock|inventario|unidades disponibles|unidades quedan|cuantas quedan)\b/.test(q)&&
     !/\b(?:cambia\w*|ajust\w*|modifica\w*|carga\w*|suma\w*|resta\w*|pone\w*|pon\w*)\b/.test(q))return "stock"
  if(!nonCommand&&/\b(?:vendi|vendimos|vendieron|registr\w* (?:una )?venta|carg\w* (?:una )?venta|se vendi\w*)\b/.test(q))return "sell"
  if(/\b(?:productos?|extras?)\b/.test(q)&&/\b(?:mostra\w*|ver|lista\w*|que|cuales)\b/.test(q))return "list"
  if(!nonCommand&&/\b(?:productos?|extras?)\b/.test(q)&&/\b(?:desactiv(?:a|ar(?:me|le|lo|la)?|ame|alo|ala|es)|paus(?:a|ar(?:me|le|lo|la)?|ame|alo|ala|es))\b/.test(q))return "pause"
  if(!nonCommand&&/\b(?:productos?|extras?)\b/.test(q)&&/\b(?:reactiv(?:a|ar(?:me|le|lo|la)?|ame|alo|ala|es)|activ(?:a|ar(?:me|le|lo|la)?|ame|alo|ala|es))\b/.test(q))return "activate"
}
export function soldQuantity(text:string):number|undefined {
  const q=everydayOtturn(text)
  const words:Record<string,number>={un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5}
  const number="(\\d+|un|una|uno|dos|tres|cuatro|cinco)"
  const match=q.trim().match(new RegExp("^"+number+"[.!]?$")) ||
    q.match(new RegExp("\\b(?:vendi|vendimos|vendieron|vendio)\\s+"+number+"\\b")) ||
    q.match(new RegExp("\\b"+number+"\\s+(?:unidades?|productos?|extras?)\\b"))
  if(!match)return
  const n=words[match[1]]??Number(match[1])
  return Number.isSafeInteger(n)&&n>0&&n<=999999?n:undefined
}
export function stockAfterSale(stock:number|null,quantity:number):number|undefined {
  if(stock===null||!Number.isSafeInteger(stock)||!Number.isSafeInteger(quantity)||quantity<1||quantity>stock)return
  return stock-quantity
}
