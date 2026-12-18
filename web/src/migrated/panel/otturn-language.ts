export function normalizeOtturn(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}
const days = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"]
function todayInArgentina(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone:"America/Argentina/Buenos_Aires", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(now)
  const part = (name: string) => Number(parts.find(p => p.type === name)?.value)
  return new Date(Date.UTC(part("year"), part("month")-1, part("day")))
}
export function dateFromText(value: string, now = new Date()): string | undefined {
  const text = normalizeOtturn(value), today = todayInArgentina(now)
  const result = new Date(today)
  if (/\bpasado manana\b/.test(text)) result.setUTCDate(result.getUTCDate()+2)
  else if (/\bmanana\b/.test(text)) result.setUTCDate(result.getUTCDate()+1)
  else if (/\bhoy\b/.test(text)) {}
  else {
    const day = days.findIndex(d => new RegExp("\\b"+d+"\\b").test(text))
    if (day >= 0) {
      let offset = (day - today.getUTCDay() + 7) % 7
      if (/\b(proximo|proxima|que viene)\b/.test(text) && offset === 0) offset = 7
      result.setUTCDate(result.getUTCDate()+offset)
    } else {
      const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
      const slash = text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/)
      if (!iso && !slash) return undefined
      const year = iso ? +iso[1] : slash?.[3] ? Number(slash[3]) + (slash[3].length === 2 ? 2000 : 0) : today.getUTCFullYear()
      const month = iso ? +iso[2] : Number(slash?.[2])
      const dayOfMonth = iso ? +iso[3] : Number(slash?.[1])
      const parsed = new Date(Date.UTC(year, month-1, dayOfMonth))
      if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month-1 || parsed.getUTCDate() !== dayOfMonth || parsed < today) return undefined
      return parsed.toISOString().slice(0,10)
    }
  }
  return result.toISOString().slice(0,10)
}
export function isBookingDismissal(value: string): boolean {
  const text = normalizeOtturn(value).replace(/[¡!¿?.,]/g," ").replace(/\s+/g," ").trim()
  if (/\b(ponelo|ponela|mejor a|mejor para|en vez|en lugar)\b/.test(text)) return false
  return /\b(?:no (?:lo |la |me lo |me la )?(?:agendes|agendes mas|reserves|hagas|confirmes|crees)|no (?:quiero|necesito) (?:agendar|reservar|el turno)|cancelar|cancela(?:lo|la)?|descarta(?:lo|la)?|dejalo|dejala)\b/.test(text) ||
    /^(?:bueno |mejor )?no(?: (?:al final|gracias|mejor no|dejalo asi))?$/.test(text)
}
export function timeFromText(value: string): string | undefined {
  const text = normalizeOtturn(value)
  const minutePhrase = text.match(/\b(?:a las?\s+)?(\d{1,2})\s+y\s+(\d{1,2})\s+minutos?\b/)
  if (minutePhrase) {
    let hour=Number(minutePhrase[1]), minute=Number(minutePhrase[2])
    if (/de la (tarde|noche)/.test(text) && hour<12) hour+=12
    if (hour<24 && minute<60) return String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0")
  }
  const m = text.match(/\b(?:a las?\s+)?(\d{1,2})(?::([0-5]\d)\s*(?:hs?|horas)?|\s*(?:hs?|horas|de la (?:tarde|noche|manana)))\b/) ||
    text.match(/\ba las?\s+(\d{1,2})(?::([0-5]\d))?\b/)
  if (!m) return undefined
  let hour = Number(m[1])
  if (/de la (tarde|noche)/.test(text) && hour < 12) hour += 12
  if (hour > 23) return undefined
  return String(hour).padStart(2,"0")+":"+String(Number(m[2]||0)).padStart(2,"0")
}
export function containsName(text: string, name: string) {
  const escaped = normalizeOtturn(name).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g,"\\s+")
  return !!escaped && new RegExp("(^|[^a-z0-9])"+escaped+"(?=$|[^a-z0-9])").test(normalizeOtturn(text))
}

export function nameFromReply(value: string): string | undefined {
  const cleaned = value.trim().replace(/[¡!¿?.,]+$/g, "").trim()
    .replace(/^(?:se llama|a nombre de|el nombre es|la nombre es|de|para)\s+/i, "")
    .replace(/\s+se llama$/i, "").trim()
  const normalized = normalizeOtturn(cleaned)
  if (!cleaned || cleaned.length > 80 || !/^[\p{L}][\p{L}\s'’-]*$/u.test(cleaned) ||
      cleaned.split(/\s+/).length > 4 ||
      /\b(hola|otturn|turno|turnos|domingo|lunes|martes|miercoles|jueves|viernes|sabado|hoy|manana|cancelar|agendar|quiero|necesito|como|que|por|favor)\b/.test(normalized))
    return undefined
  return cleaned
}

export function matchOtturnServices<T extends {nombre:string}>(message:string, services:T[]):T[] {
  const ignored = new Set(["de","del","con","para","por","una","uno","un","el","la","los","las","que","quiero","servicio","servicios","corte-y"])
  const words = (s:string) => normalizeOtturn(s).match(/[a-z0-9]+/g)?.filter(w=>w.length>2&&!ignored.has(w)) || []
  const input = new Set(words(message))
  const ranked = services.map(service=>{
    const terms=[...new Set(words(service.nombre))]
    const score=terms.filter(w=>input.has(w)).length
    return {service,score,full:containsName(message,service.nombre)}
  }).filter(x=>x.score>0)
  if(!ranked.length)return []
  const best=Math.max(...ranked.map(x=>x.score))
  const winners=ranked.filter(x=>x.score===best)
  const exact=winners.filter(x=>x.full)
  return (exact.length?exact:winners).map(x=>x.service)
}
