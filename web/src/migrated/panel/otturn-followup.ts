import { everydayOtturn } from "./otturn-language.ts"

const periodPattern=/\b(?:este mes|mes actual|mes pasado|mes anterior|hoy|ayer|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+)?20\d{2})?\b/g

export function financeFollowup(text:string,previous?:string):string|undefined {
 if(!previous||/\b(?:compar\w*|carg\w*|registra\w*|cambia\w*|pagame|cobrale|agend\w*)\b/.test(everydayOtturn(previous)))return
 const q=everydayOtturn(text).replace(/[¿?¡!.,]/g," ").replace(/\s+/g," ").trim()
 const period=q.match(/^(?:y |ahora |y ahora )?(?:en |durante |el |en el |durante el )?(este mes|mes actual|mes pasado|mes anterior|hoy|ayer|(?:mes de )?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?: (?:de )?20\d{2})?)$/)
 if(period)return previous.replace(periodPattern,"").replace(/[¿?¡!.,]/g," ").replace(/\s+/g," ").trim()+" "+period[1]
 const metric=q.match(/^(?:y |ahora |y ahora )?(?:el |los |las |la )?(balance|gastos|ingresos|saldo pendiente|ticket promedio)$/)
 if(metric){
  const old=everydayOtturn(previous).match(periodPattern)?.[0]||"este mes"
  return "Consultar "+metric[1]+" "+old
 }
}
