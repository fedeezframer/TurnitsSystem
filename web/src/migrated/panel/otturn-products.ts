import { everydayOtturn } from "./otturn-language.ts"

export type Product = {id:string;nombre:string;precio:number;stock:number|null;activo:boolean|string;imagen_url?:string|null}
export type ProductIntent = "list"|"sell"|"pause"|"activate"
export function productIntent(text:string):ProductIntent|undefined {
  const q=everydayOtturn(text)
  if(/\b(?:no|nunca)\s+(?:quiero\s+)?(?:vend\w*|vendi\w*|paus\w*|activ\w*)\b/.test(q))return
  if(/\b(?:vendi|vendimos|vendimos|vendid[oa]s?|registr\w* (?:una )?venta|carg\w* (?:una )?venta|se vendi\w*)\b/.test(q))return "sell"
  if(/\b(?:productos?|extras?)\b/.test(q)&&/\b(?:mostra\w*|ver|lista\w*|que|cuales)\b/.test(q))return "list"
  if(/\b(?:productos?|extras?)\b/.test(q)&&/\b(?:desactiv\w*|paus\w*)\b/.test(q))return "pause"
  if(/\b(?:productos?|extras?)\b/.test(q)&&/\b(?:reactiv\w*|activ\w*)\b/.test(q))return "activate"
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
