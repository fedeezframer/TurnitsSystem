export function normalizeOtturn(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

// Expand common chat abbreviations for intent detection without changing names or dates.
export function everydayOtturn(value:string) {
  return normalizeOtturn(value)
    .replace(/\bq\b/g,"que")
    .replace(/\bdnd\b/g,"donde")
    .replace(/\btmb\b/g,"tambien")
    .replace(/\bdsp\b/g,"despues")
    .replace(/\blaburamos\b/g,"trabajamos")
    .replace(/\blaburo\b/g,"trabajo")
    .replace(/\blaburar\b/g,"trabajar")
}

// Read-only questions, negations and hypotheses never authorize preparing a change.
// Mirror this vocabulary in api/otturn-language.js; model output cannot override it.
export type OtturnNonCommandReason = "negative" | "hypothetical" | "explanation" | "query"
export function otturnNonCommandReason(value:string): OtturnNonCommandReason|undefined {
  const text=everydayOtturn(value).replace(/[^\p{L}\p{N}%\s]/gu," ").replace(/\s+/g," ").trim()
  const q=text.replace(/^(?:(?:hola|che|otturn|buenas|por favor|bueno|ahora) )+/,"")
  const action="(?:agend|reserv|reprogram|reagend|mov|muev|pas|cancel|anul|borr|elimin|paus|suspend|activ|reactiv|desactiv|habilit|deshabilit|cambi|modific|ajust|actualiz|edit|cre|carg|registr|agreg|anot|sum|vend|cobr|confirm|aprob|pon|dej|cerr|abre|abr|quita|sac)\\w*"
  // A non-payment or absence is a factual detail, not negation of the command.
  if(new RegExp("\\b(?:no|nunca|jamas) (?:(?:me|lo|la|le|nos|los|las|te|se|quiero|quiere|necesito|necesita|hace falta|debes|tienes que|hay que|quieras|vayas a|vas a|que) )*"+action+"\\b").test(q)||
     /\b(?:no (?:lo|la) hagas|mejor no|no hagas (?:el |ningun )?cambio|no hagamos cambios|no quiero que|no necesito que|no hace falta que)\b/.test(q)||/^(?:no|nunca) (?:gaste|pague|abone)\b/.test(q))return "negative"
  if(/\b(?:por ejemplo|supongamos|si yo|si quisiera|si quisieramos|si pudiera|si pudieramos|si fuera|si fuesen|si hubiera|si hubiese|que pasaria|que pasa si|en caso de|hipoteticamente|imaginemos|ponele que|digamos que)\b/.test(q)||
     (!/^(?:(?:hola|che|otturn|bueno)[,\s]+)*(?:sí(?=[,\s.!])|si\s*,)/iu.test(value.trim()) && /(?:^|\b(?:y|pero|a ver) )si (?:cambi(?:a|o|an|amos|ara|ase)|cancel(?:a|o|an|amos|ara)|borr(?:a|o|an)|elimin(?:a|o|an)|activ(?:a|o|an)|paus(?:a|o|an)|desactiv(?:a|o|an)|reprogram(?:a|o|an)|agend(?:a|o|an)|reserv(?:a|o|an)|registr(?:a|o|an)|carg(?:a|o|an)|cre(?:a|o|an)|muev(?:e|o|en)|vend(?:e|o|en)|cierr(?:a|o|an)|abr(?:e|o|en)|pag(?:a|o|an)|quier(?:e|o|en)|necesit(?:a|o|an)|no hay)\b/.test(q))||
     /^(?:podria|podriamos)\b/.test(q))return "hypothetical"
  const request=q.replace(/^(?:me (?:podes|podrias) (?:decir|explicar|mostrar)|me (?:decis|explicas|mostras)|decime|explicame|mostrame|quiero saber|necesito saber|quisiera saber) +/,"")
  if(/^(?:como|donde|en que (?:parte|seccion)|que significa|por que|que tengo que hacer para|que hay que hacer para)\b/.test(request))return "explanation"
  // «¿Podés cancelar…?» requests action; «¿Puedo cancelar…?» requests advice.
  if(/^(?:cuant[oa]s?|cual(?:es)?|que|cuando|quien(?:es)?|hay|puedo|podemos|se puede|es posible|esta|estan|tengo|tenemos)\b/.test(request)||
     /^(?:consulta(?:me|r)?|consultame|ver|mostra(?:me)?|mostrame|lista(?:me|r)?|enumer(?:a|ame)|decime|dime|explicame|recomenda(?:me)?|quiero (?:ver|saber|consultar|mostrar|entender|revisar|listar)|necesito (?:ver|saber|consultar|mostrar|entender|revisar|listar)|quisiera saber)\b/.test(q)||
     /\b(?:que opinas|que recomendas|me conviene|seria posible que yo)\b/.test(q)) {
    // "Tengo dos clientes, necesito que agendes..." contains an explicit request.
    if(!/\b(?:necesito|quiero) (?:que )?(?:agend|reserv|reprogram|mov|muev|cancel|cre|registr|carg|anot|cambi|activ|paus|vend|cerr)\w*\b/.test(q)||
       /^(?:como|que|cuanto|cuando|puedo|quiero saber|necesito saber|quiero ver)\b/.test(q))return "query"
  }
  // Questions not starting with interrogatives may still be read-only.
  // A direct request addressed to Otturn ("¿me podés ...?") remains a command.
  if(/[¿?]/.test(value)&&!new RegExp("^(?:me )?(?:podes|podrias|puedes|podrias vos) "+action+"\\b").test(q)&&
     !/^(?:agendame|agendalo|reservame|reprogramame|reprogramalo|moveme|movelo|cancelame|cancelalo|cambiame|cambiale|registrame|cargame|anotame|pausame|activame|desactivame|cerrame|poneme|dejame)\b/.test(q))return "query"
  return undefined
}

// This version of Otturn prepares a single mutation category at a time.
// Multiple clients in one booking request remain a supported reservation flow.
export function otturnMixedCommands(value:string):boolean {
  const q=everydayOtturn(value)
  const clauses=q.split(/[,;]|\b(?:y|ademas|tambien|despues)\b/).map(part=>part.trim()).filter(Boolean)
  if(clauses.length<2)return false
  if(/\b(?:cambi|actualiz|ajust|modific|pon|edit)\w*\b/.test(q)&&/\b(?:precio|valor)\b/.test(q)&&/\bduracion\b/.test(q))return true
  const intents=new Set<string>()
  for(const part of clauses){
    if(/\b(?:agend(?:a|ar(?:me|le|lo|la|melo|melos)?|ame|alo|ala|ale|amelo|amelos|es)|reserv(?:a|ar(?:me|le|lo|la)?|ame|alo|ala|ale|es)|sacame un turno|pone(?:me)? un turno)\b/.test(part))intents.add("reserve")
    if(/\b(?:reprogram(?:a|ar(?:me|le|lo|la)?|ame|alo|ala)|reagend(?:a|ar(?:me|le|lo|la)?|ame|alo|ala)|mov(?:er(?:me|le|lo|la)?|eme|elo|ela)|muev(?:e|elo|ela)|pas(?:a|alo|ala|ame))\b/.test(part)&&/\b(?:turno|reserva|cita)\b/.test(part))intents.add("move")
    if(/\b(?:cancel(?:a|ame|alo|ala|ar(?:me|le|lo|la)?)|anul(?:a|ame|alo|ar(?:me|le|lo|la)?))\b/.test(part)&&/\b(?:turno|reserva|cita)\b/.test(part))intents.add("cancel")
    const change=/\b(?:cambi|actualiz|ajust|modific|subi|baj|pon|dej|fij|establec|edit)\w*\b/.test(part)
    if(change&&/\b(?:precio|valor)\b/.test(part))intents.add("price")
    if(change&&/\b(?:duracion|minutos)\b/.test(part))intents.add("duration")
    if(change&&/\b(?:sena|porcentaje|cobro)\b/.test(part))intents.add("payment")
    if(/\b(?:cierra|cerrame|cerrar|cerrala|cerra|hac(?:e|eme|er) (?:el |un )?cierre)\b/.test(part)&&/\bcaja\b/.test(part))intents.add("cash-close")
    if(/\b(?:registr|carg|anot|agreg)\w*\b.*\bgastos?\b|\b(?:gaste|pague)\s+\$?\d+.*\b(?:en|por|de)\b/.test(part))intents.add("expense")
    if(/\b(?:vend(?:i|imos|ieron)|registr\w* (?:una )?venta|carg\w* (?:una )?venta)\b/.test(part))intents.add("sale")
    if(/\b(?:desactiv(?:a|ame|ar(?:me|le|lo|la)?|alo|ala)|paus(?:a|ame|ar(?:me|le|lo|la)?|alo|ala))\b/.test(part))intents.add("pause")
    if(/\b(?:reactiv(?:a|ame|ar(?:me|le|lo|la)?|alo|ala)|activ(?:a|ame|ar(?:me|le|lo|la)?|alo|ala))\b/.test(part))intents.add("activate")
  }
  return intents.size>1
}

export function otturnAmbiguousDate(value:string):boolean {
  const q=everydayOtturn(value).replace(/\b(?:de la|por la|a la|en la) manana\b/g,"")
  const weekday="(?:domingo|lunes|martes|miercoles|jueves|viernes|sabado)"
  if(new RegExp("\\b(?:el |la )?otr[oa] "+weekday+"\\b").test(q)||/\b(?:otra semana|semana posterior|semana subsiguiente|pasado el otro)\b/.test(q))return true
  if(/\b(?:finde|findes|fin de semana|fines de semana|entre semana)\b/.test(q)&&!new RegExp("\\b"+weekday+"\\b").test(q)&&!/(?:\b\d{1,2}[/-]\d{1,2}\b|\b\d{4}-\d{2}-\d{2}\b)/.test(q))return true
  const day="(?:"+weekday+"|hoy|manana|pasado manana|(?:el )?dia \\d{1,2})"
  return new RegExp("\\b"+day+" +(?:o|u|y) +(?:el |la )?"+day+"\\b").test(q)
}

const clockWords:Record<string,number>={una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20}
function otturnClockText(value:string):string {
  return everydayOtturn(value).replace(/\b(a las?|para las?|desde las?)\s+(una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte)\b/g,
    (_all,prefix:string,word:string)=>prefix+" "+clockWords[word])
}
export function otturnAmbiguousTime(value:string):boolean {
  const q=otturnClockText(value)
  // Explicit low 24-hour clock (e.g. 05:30, 10:30) or a period is precise;
  // informal "a las cinco / 5 / 5:30" isn't. Do not infer from the model.
  const matches=[...q.matchAll(/\b(?:a las?|para las?|desde las?)\s+(\d{1,2})(?::([0-5]\d)|\s+y\s+(?:media|cuarto)|\s+y\s+\d{1,2}\s+minutos?)?(?:\s*(?:hs?|horas?))?(?:\s*(de la (?:tarde|noche|manana)|a\.?m\.?|p\.?m\.?))?\b/g)]
  if(matches.some(m=>Number(m[1])>=1&&Number(m[1])<=12&&!m[3]&&!(m[2]&&m[1].length===2)))return true
  if(matches.some((m,i)=>i>0&&/\b(?:o|u)\b/.test(q.slice((matches[i-1].index??0)+matches[i-1][0].length,m.index))))return true
  if(/^\s*(?:[1-9]|1[0-2])(?:[.!?]|\s)*$/.test(q))return true
  if(/^\s*[1-9]:[0-5]\d(?:\s*(?:hs?|horas?))?\s*$/.test(q))return true
  return false
}

// When a user corrects a detail, prefer the part after the correction marker.
export function correctedBookingDetail(value:string):string {
  const parts=value.split(/\b(?:mejor dicho|quise decir|mejor|corrijo|cambiemos a|cambialo a)\b[\s,:]*/iu)
  if(parts.length<2)return value
  const tail=parts.at(-1)?.trim()||""
  return dateFromText(tail)||timeFromText(tail)||otturnAmbiguousDate(tail)||otturnAmbiguousTime(tail)?tail:value
}
const days = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"]
function todayInArgentina(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone:"America/Argentina/Buenos_Aires", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(now)
  const part = (name: string) => Number(parts.find(p => p.type === name)?.value)
  return new Date(Date.UTC(part("year"), part("month")-1, part("day")))
}
export function dateFromText(value: string, now = new Date()): string | undefined {
  if (otturnAmbiguousDate(value)) return undefined
  const text = everydayOtturn(value).replace(/\b(?:de la|por la|a la|en la) manana\b/g,""), today = todayInArgentina(now)
  const result = new Date(today)
  const relative=text.match(/\b(?:dentro de|en)\s+(un|uno|dos|tres|cuatro|cinco|\d{1,2})\s+dias?\b/)
  if(relative){
    const numbers:Record<string,number>={un:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5}
    const daysAhead=numbers[relative[1]]??Number(relative[1])
    if(daysAhead<1||daysAhead>90)return
    result.setUTCDate(result.getUTCDate()+daysAhead)
  }
  else if (/\bpasado manana\b/.test(text)) result.setUTCDate(result.getUTCDate()+2)
  else if (/\bmanana\b/.test(text)) result.setUTCDate(result.getUTCDate()+1)
  else if (/\bhoy\b/.test(text)) {}
  else {
    const day = days.findIndex(d => new RegExp("\\b"+d+"\\b").test(text))
    if (day >= 0) {
      let offset = (day - today.getUTCDay() + 7) % 7
      if (/\b(proximo|proxima|que viene)\b/.test(text) && offset === 0) offset = 7
      result.setUTCDate(result.getUTCDate()+offset)
    } else {
      const numbered = text.match(/\b(?:el |para el )?dia\s+(\d{1,2})\b|\b(?:el|para el)\s+(\d{1,2})(?=\s*(?:$|[,.;]))/)
      if (numbered) {
        const dayOfMonth=Number(numbered[1]||numbered[2])
        if(dayOfMonth<1||dayOfMonth>31)return undefined
        for(let monthOffset=0;monthOffset<12;monthOffset++){
          const candidate=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()+monthOffset,dayOfMonth))
          const monthIndex=(today.getUTCMonth()+monthOffset)%12
          if(candidate.getUTCMonth()===monthIndex && candidate>=today)return candidate.toISOString().slice(0,10)
        }
        return undefined
      }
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
  // A named cancellation refers to a reservation, not the unsaved draft.
  if (/\b(?:cancelar|cancela|cancelame)\s+(?:el(?:\s+turno)?|la(?:\s+reserva)?)\s+(?:de|del|hoy|manana|a las?)\b/.test(text) && !/\bno\b/.test(text))
    return false
  return /\b(?:no (?:lo |la |me lo |me la )?(?:agendes|agendes mas|reserves|hagas|confirmes|crees)|no (?:quiero|necesito) (?:agendar|reservar|el turno)|cancelar|cancela(?:lo|la)?|descarta(?:lo|la)?|dejalo|dejala)\b/.test(text) ||
    /^(?:bueno |mejor )?no(?: (?:al final|gracias|mejor no|dejalo asi))?$/.test(text)
}
export function timeFromText(value: string): string | undefined {
  const words:Record<string,number>={una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20}
  const text = normalizeOtturn(value).replace(/\b(a las?|para las?)\s+(una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte)\b/g,
    (_all, prefix:string, word:string)=>prefix+" "+words[word])
  const fraction=text.match(/\b(?:a|para) las?\s+(\d{1,2})\s+y\s+(media|cuarto)\b/)
  if(fraction){
    let hour=Number(fraction[1])
    if(/de la (tarde|noche)/.test(text)&&hour<12)hour+=12
    if(hour<24)return String(hour).padStart(2,"0")+":"+(fraction[2]==="media"?"30":"15")
  }
  const minutePhrase = text.match(/\b(?:a las?\s+)?(\d{1,2})\s+y\s+(\d{1,2})\s+minutos?\b/)
  if (minutePhrase) {
    let hour=Number(minutePhrase[1]), minute=Number(minutePhrase[2])
    if (/de la (tarde|noche)/.test(text) && hour<12) hour+=12
    if (hour<24 && minute<60) return String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0")
  }
  const m = text.match(/\b(?:a las?\s+)?(\d{1,2})(?::([0-5]\d)\s*(?:hs?|horas)?|\s*(?:hs?|horas|de la (?:tarde|noche|manana)))\b/) ||
    text.match(/\b(?:a|para) las?\s+(\d{1,2})(?::([0-5]\d))?\b/)
  if (!m) return undefined
  let hour = Number(m[1])
  if (/(?:de la (tarde|noche)|\bp\.?m\.?\b)/.test(text) && hour < 12) hour += 12
  if (/\ba\.?m\.?\b/.test(text) && hour === 12) hour = 0
  if (hour > 23) return undefined
  return String(hour).padStart(2,"0")+":"+String(Number(m[2]||0)).padStart(2,"0")
}
export function containsName(text: string, name: string) {
  const escaped = normalizeOtturn(name).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g,"\\s+")
  return !!escaped && new RegExp("(^|[^a-z0-9])"+escaped+"(?=$|[^a-z0-9])").test(normalizeOtturn(text))
}

export function requiresClientIdentityConfirmation(text:string,requestedName:string,client:{nombre:string;apellido?:string}):boolean {
  const fullName=[client.nombre,client.apellido].filter(Boolean).join(" ")
  return !!client.apellido && !/\s/.test(requestedName.trim()) && normalizeOtturn(client.nombre)===normalizeOtturn(requestedName) &&
    normalizeOtturn(fullName)!==normalizeOtturn(requestedName) && !containsName(text,fullName)
}

export function nameFromReply(value: string): string | undefined {
  const cleaned = value.trim().replace(/[¡!¿?.,]+$/g, "").trim()
    .replace(/^(?:se llama|a nombre de|el nombre es|la nombre es|de|para)\s+/i, "")
    .replace(/\s+se llama$/i, "").trim()
  const normalized = normalizeOtturn(cleaned)
  if (!cleaned || cleaned.length > 80 || !/^[\p{L}][\p{L}\s'’-]*$/u.test(cleaned) ||
      cleaned.split(/\s+/).length > 4 ||
      /\b(hola|otturn|turno|turnos|domingo|lunes|martes|miercoles|jueves|viernes|sabado|hoy|manana|cancelar|agendar|agendame|exacto|confirmo|dale|ok|oka|quiero|necesito|como|que|por|favor)\b/.test(normalized))
    return undefined
  return cleaned
}

export function isBookingConfirmation(value:string):boolean {
  const text=everydayOtturn(value).trim().replace(/[¡!¿?.,]/g,"").replace(/\s+/g," ")
  return /^(?:confirmar|confirmo|exacto agendame|exacto agendalo|exacto agendala|dale agendame|dale agendalo|si agendame|sí agendame)$/.test(text)
}

export function bookingClientsAfterService(value:string,services:{nombre:string}[]):[string,string]|undefined {
  const text=everydayOtturn(value)
  for(const service of services){
    const serviceName=normalizeOtturn(service.nombre)
    const at=text.indexOf(serviceName)
    if(at<0)continue
    const tail=text.slice(at+serviceName.length)
    const pair=tail.match(/\b(?:a|para)\s+(?:(?:el|la)\s+)?([\p{L}][\p{L}'’-]{0,39})\s+y\s+(?:(?:el|la)\s+)?([\p{L}][\p{L}'’-]{0,39})(?=\s*(?:[,.;!?]|$)|\s+(?:el|la|a las?)\b)/iu)
    if(pair){
      const first=nameFromReply(pair[1]),second=nameFromReply(pair[2])
      if(first&&second)return [first,second]
    }
  }
}

export function bookingClientsFromText(value:string,services:{nombre:string}[]=[]):[string,string]|undefined {
  const pair=value.match(/(?:^|[,;]\s*)([\p{L}][\p{L}'’-]{0,39})\s+y\s+([\p{L}][\p{L}'’-]{0,39})\s+(?:quiere|quieren|necesita|necesitan|pide|piden)\b/iu)||
    value.match(/^\s*([\p{L}][\p{L}'’-]{0,39})\s+y\s+([\p{L}][\p{L}'’-]{0,39})(?=,\s*(?:corte|servicio|turno)\b)/iu)
  if(pair){
    const first=nameFromReply(pair[1]),second=nameFromReply(pair[2])
    if(first&&second)return [first,second]
  }
  return bookingClientsAfterService(value,services)
}

export function bookingClientFromText(value:string,services:{nombre:string}[]=[]):string|undefined {
  const pair=bookingClientsFromText(value,services)
  if(pair)return pair[0]
  const pattern="([\\p{L}][\\p{L} '\\u2019-]{0,60}?)"
  const stop="(?=\\s+(?:un|una|el|la|a las?|para|y otro|y otra|mañana|manana|hoy|el lunes|el martes|el miércoles|el jueves|el viernes|el sábado|el domingo)\\b|[,.;!?]|$)"
  const subject=value.match(new RegExp("(?:^|[,;]\\s*)"+pattern+"\\s+(?:quiere|necesita|pide|pidio|solicita|solicito)\\b","iu"))
  const explicit=value.match(new RegExp("\\bagend(?:a(?:lo|la|me)?|ar|alo|ala)\\s+a\\s+"+pattern+"(?=\\s+para\\b)","iu"))
  const match=subject||explicit||value.match(new RegExp("\\b(?:a nombre de|para)\\s+"+pattern+stop,"iu"))
  if(!match)return
  const name=match[1].trim()
  if(/^(?:hoy|ma[ñn]ana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|las?\b)/iu.test(name))return
  if(services.some(service=>normalizeOtturn(service.nombre)===normalizeOtturn(name)))return
  return nameFromReply(name)
}

export function sequentialBookingClientFromText(value:string):string|undefined {
  const namedPair=value.match(/(?:^|[,;]\s*)([\p{L}][\p{L}'’-]{0,39})\s+y\s+([\p{L}][\p{L}'’-]{0,39})\s+(?:quiere|quieren|necesita|necesitan|pide|piden)\b/iu)
    ||value.match(/^\s*([\p{L}][\p{L}'’-]{0,39})\s+y\s+([\p{L}][\p{L}'’-]{0,39})(?=,\s*(?:corte|servicio|turno)\b)/iu)
  if(namedPair){const second=nameFromReply(namedPair[2]);if(second)return second}
  const match=value.match(/\by\s+a\s+([\p{L}][\p{L} '\u2019-]{0,60}?)(?=\s+(?:el|ese) mismo dia\b)/iu)
  const name=match?.[1]?.trim()
  if(name&&/\b(?:turno|horario)\s+que\s+(?:le\s+)?sigue\b/.test(everydayOtturn(value)))return nameFromReply(name)
  const next=value.match(/\by\s+(?:el\s+)?(?:otro|otra)\s+para\s+(?:(?:el|la)\s+)?([\p{L}][\p{L}'’-]{0,40})(?=\s*[,.;!?]|\s+\d|$)/iu)?.[1]
  return next?nameFromReply(next):undefined
}

export function secondBookingTimeFromText(value:string):string|undefined {
  const text=normalizeOtturn(value)
  const matches=[...text.matchAll(/\b(\d{1,2})(?::([0-5]\d))?\s*(?:(hs?|horas?)\b|de la (manana|tarde|noche)\b)/g)]
  if(matches.length<2)return
  const match=matches[1]
  let hour=Number(match[1])
  const period=match[4]||text.slice(Math.max(0,(match.index||0)-16),match.index||0).match(/de la (?:tarde|noche)\s*$/)?.[0]
  if(period&&/tarde|noche/.test(period)&&hour<12)hour+=12
  if(hour>23)return
  return String(hour).padStart(2,"0")+":"+String(Number(match[2]||0)).padStart(2,"0")
}

export function startsFromTime(value:string):boolean {
  return /\b(?:a\s*partir\s*de|desde)\s+(?:las?\s+)?\d{1,2}/.test(everydayOtturn(value))
}

export function isAtOrAfterTime(time:string,minimum?:string):boolean {
  return !minimum||time>=minimum
}

export function sequentialBookingFollowup(value:string,serviceName:string,date:string,time:string,duration:number):string|undefined {
  const client=sequentialBookingClientFromText(value)
  return client?sequentialBookingForClient(client,serviceName,date,time,duration,undefined,undefined,paymentFromText(value)?.kind==="sena"):undefined
}

export function sequentialBookingForClient(client:string,serviceName:string,date:string,time:string,duration:number,explicitTime?:string,method?:"efectivo"|"transferencia",paidDeposit=false):string|undefined {
  if(!client||!Number.isFinite(duration)||duration<=0)return
  const [hour,minute]=time.split(":").map(Number)
  if(!Number.isInteger(hour)||!Number.isInteger(minute))return
  const followingMinutes=hour*60+minute+Math.round(duration)
  if(followingMinutes>=24*60)return
  const followingTime=explicitTime||String(Math.floor(followingMinutes/60)).padStart(2,"0")+":"+String(followingMinutes%60).padStart(2,"0")
  return `agendalo a ${client} para ${serviceName} el ${date} a las ${followingTime}${paidDeposit?", también pagó la seña"+(method?" en "+method:""):""}`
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

export type OtturnPayment = {method?:"none"|"efectivo"|"transferencia"; kind?:"total"|"sena"|"otro"; cents?:number; configured?:boolean}
export function paymentFromText(value:string): OtturnPayment | undefined {
  const q=normalizeOtturn(value)
  const payment:OtturnPayment={}
  if(/\b(sin cobrar|sin pago|no pago|no pagaron|no me pago|pendiente de pago)\b/.test(q))return {method:"none"}
  if(/\b(transferencia|transferido|transferencia bancaria|mercado pago|mp|alias|cbu)\b/.test(q))payment.method="transferencia"
  else if(/\b(efectivo|en mano)\b/.test(q))payment.method="efectivo"
  if(/\b(sena|seno|senia|adelanto|anticipo)\b/.test(q))payment.kind="sena"
  else if(/\b(pago parcial|otro importe|otro monto|a cuenta|parte del total)\b/.test(q))payment.kind="otro"
  else if(/\b(pago completo|pago total|pago todo|pago entero|cobro total|totalmente pagado)\b/.test(q)||/^(?:el )?(?:total|completo)[.!]?$/.test(q.trim()))payment.kind="total"
  else if(/^(?:un )?parcial[.!]?$/.test(q.trim()))payment.kind="otro"
  if(/(?:\$\s*-\s*\d|\b(?:pago|pagaron|cobre|cobro|abono)\s+-\s*\d)/.test(q))
    return {...payment,kind:"otro",cents:0}
  let amount=q.match(/\$\s*(\d[\d.,]*)(?:\s*(mil|lucas|k))?/) ||
    q.match(/\b(\d[\d.,]*)\s*(mil|lucas|k)?\s*pesos\b/) ||
    q.match(/\b(?:pago|pagaron|pague|cobre|cobro|abono|abonaron|dejo|dejaron|transfiri|transfirio|deposito|depositaron)\s+(?:(?:unos|aproximadamente|como)\s+)?(\d[\d.,]*)(?:\s*(mil|lucas|k))?(?![\w:])/) ||
    (payment.kind==="sena"||payment.kind==="otro"?q.match(/\b(\d[\d.,]*)\s*(mil|lucas|k)\b/) : null)
  if(!amount){
    const palabras:Record<string,number>={un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,quince:15,veinte:20,veinticinco:25,treinta:30,cuarenta:40,cincuenta:50,cien:100}
    const enPalabras=q.match(/\b(un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|veinticinco|treinta|cuarenta|cincuenta|cien)\s+(mil|lucas)\b/)
    if(enPalabras&&(enPalabras[2]==="lucas"||/\b(pago|pagaron|pague|cobre|cobro|abono|abonaron|dejo|dejaron|transfiri|transfirio|deposito|depositaron|pesos)\b/.test(q)))
      amount=[enPalabras[0],String(palabras[enPalabras[1]]),enPalabras[2]] as RegExpMatchArray
  }
  if(amount && (!payment.kind||payment.kind==="total"))payment.kind="otro"
  if(amount && payment.kind && payment.kind!=="total"){
    payment.cents=0
    let raw=amount[1].replace(/[.,]+$/,"")
    const unidad=(amount[2]||"").toLowerCase()
    const valorNumerico=Number(raw.replace(/[.,]/g,""))
    // En el habla cotidiana se escribe a veces "5000mil" queriendo decir
    // cinco mil. Si la cifra ya incluye los miles, no volver a multiplicarla.
    const factor=unidad==="mil"&&valorNumerico>=1000?1:unidad?1000:1
    if(/[,\.]\d{2}$/.test(raw)&&!/[.,]\d{3}$/.test(raw)){
      const split=raw.match(/^(.*)[,.](\d{2})$/)
      if(split){const n=Number(split[1].replace(/[.,]/g,""))*100+Number(split[2]);if(Number.isSafeInteger(n)&&n>0)payment.cents=n*factor}
    }else{const n=valorNumerico*100*factor;if(Number.isSafeInteger(n)&&n>0)payment.cents=n}
  }
  return Object.keys(payment).length?payment:undefined
}

export function bookingPaymentAmount(payment:OtturnPayment,price:number):{payment:OtturnPayment;error?:string} {
  if(payment.method==="none"||!payment.cents)return {payment}
  const total=Math.round(price*100)
  if(!Number.isSafeInteger(total)||total<=0||payment.cents>total)
    return {payment,error:"El importe pagado supera el precio del servicio. Revisá el monto antes de confirmar."}
  if(payment.cents===total)return {payment:{...payment,kind:"total",cents:undefined,configured:false}}
  return {payment:{...payment,kind:payment.kind==="sena"?"sena":"otro"}}
}

export function bookingChoice(value:string):number|undefined {
  const q=normalizeOtturn(value).trim().replace(/[.!¿?¡]/g,"")
  const m=q.match(/^(?:(?:el|la|opcion|numero)\s+)?(\d{1,2})$/)
  if(m)return Number(m[1])-1
  const words:Record<string,number>={primero:0,primera:0,segundo:1,segunda:1,tercero:2,tercera:2}
  return words[q.replace(/^(?:el|la)\s+/,"")]
}
export function relativeMinutes(value:string):number|undefined {
  const q=normalizeOtturn(value)
  const m=q.match(/\b(una?|media|\d{1,3}|dos|tres|cuatro|quince|treinta)\s+(horas?|minutos?)\s+(antes|despues|mas tarde|mas temprano)\b/)
  if(!m)return undefined
  const numbers:Record<string,number>={un:1,una:1,media:.5,dos:2,tres:3,cuatro:4,quince:15,treinta:30}
  const amount=numbers[m[1]]??Number(m[1])
  const minutes=amount*(m[2].startsWith("hora")?60:1)
  if(!Number.isInteger(minutes)||minutes<=0||minutes>1440)return undefined
  return /antes|temprano/.test(m[3])?-minutes:minutes
}
export function relativeBookingDirection(value:string):"earlier"|"later"|undefined {
  const q=everydayOtturn(value)
  const earlier=/\b(?:el|la|un|una)?\s*(?:horario|hora|turno)?\s*(?:de antes|anterior|mas temprano|previo)\b/.test(q)
  const later=/\b(?:el|la|un|una)?\s*(?:horario|hora|turno)?\s*(?:de despues|siguiente|mas tarde|posterior)\b/.test(q)
  return earlier?"earlier":later?"later":undefined
}
export function relativeBookingTime(value:string,availableTimes:string[],referenceTime?:string):string|undefined {
  const direction=relativeBookingDirection(value)
  if(!referenceTime||!direction)return
  const earlier=direction==="earlier"
  const candidates=availableTimes.filter(time=>earlier?time<referenceTime:time>referenceTime).sort((a,b)=>earlier?b.localeCompare(a):a.localeCompare(b))
  return candidates[0]
}
export function shiftBookingTime(date:string,time:string,minutes:number):{date:string;time:string}|undefined {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}/.test(time))return undefined
  const value=new Date(date+"T"+time.slice(0,5)+":00Z")
  if(!Number.isFinite(value.getTime()))return undefined
  value.setUTCMinutes(value.getUTCMinutes()+minutes)
  const iso=value.toISOString()
  return {date:iso.slice(0,10),time:iso.slice(11,16)}
}


const unclearMessage = "No entendí bien qué querés hacer. ¿Me lo podés explicar de otra forma?"
const unsupportedMessage = "Esa acción todavía no la puedo hacer desde el chat. Puedo ayudarte con turnos, precios, horarios y consultas del negocio."

export function asksForExplanation(value: string) {
  return otturnNonCommandReason(value) === "explanation"
}

export function cannotExecuteFromChat(value: string) {
  const text = normalizeOtturn(value).trim().replace(/^¿/, "")
  return /^(?:(?:che|otturn)[, ]+)?(?:(?:podes|podrias|me ayudas a|quiero|necesito)\s+)?(?:mand(?:a|ar|ame|ale|ales)|envi(?:a|ar|ame|ale|ales))\s+.{0,70}\b(?:whatsapp|mail|correo|sms)\b/.test(text) ||
    /\b(?:borr|elimin)[a-z]*\s+(?:(?:mi|la|el|tu|una)\s+)?(?:cuenta|negocio)\b/.test(text)
}

export function unclearRequestReply(intent?: string, assistantOffline = false) {
  if (intent === "unsupported") return unsupportedMessage
  if (assistantOffline) return "No pude procesar el pedido ahora. ¿Me lo podés explicar de otra forma?"
  return unclearMessage
}

export function wantsNewBooking(value: string) {
  const text = everydayOtturn(value)
  return !otturnNonCommandReason(value) && !otturnMixedCommands(value) && (
    /\b(?:agend(?:a(?:me|le|lo|la|melo|melos)|es|ar(?:me|le|lo|la|melo|melos)?)|reserv(?:a(?:me|le|lo|la|melo|melos)|es|ar(?:me|le|lo|la|melo|melos)?))\b/.test(text) || /\b(?:agenda|reserva)\s+(?:un|una|otro|otra|el|la|dos|tres)\s+(?:turnos?|reservas?|citas?)\b/.test(text) ||
    /\b(?:crea(?:me|r|s)?|carga(?:me|r|s)?|anota(?:me|r|s)?|agrega(?:me|r|s)?|suma(?:me|r|s)?|pone(?:me|r|s)?|quiero|necesito|dame)\b.{0,30}\b(?:un|otro|nuevo)\s+turno\b/.test(text) ||
    /\b(?:quiere|quieren|necesita|necesitan|busca|buscan|pide|piden)\b.{0,40}\b(?:un\s+)?turnos?\b/.test(text) ||
    /^\s*[\p{L}][\p{L}'’-]{0,39}\s+y\s+[\p{L}][\p{L}'’-]{0,39},\s*(?:corte|servicio|turno)\b.*\b(?:\d{1,2}|hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/u.test(text) ||
    /^\s*[\p{L}][\p{L}'’-]{0,39}\s+y\s+[\p{L}][\p{L}'’-]{0,39}\s+quieren\b.{0,70}\b(?:corte|servicio|turno)\b.{0,90}\b(?:\d{1,2}|hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/u.test(text)
  )
}

export function needsMessageRepeated(value: string) {
  return /^[¿¡]*(?:que|como|no entendi|no entiendo|no se|no te entendi|repeti|repetime|podes repetir|me lo repetis|cual)[!?¿¡. ]*$/i.test(normalizeOtturn(value).trim())
}


export function moveClientName(value: string) {
  const text = value.trim().replace(/^(?:(?:y|tamb[ií]en|bueno|che|ahora|al final)\b[\s,]+)+/iu, "")
  const name = text.match(
    /^([\p{L}][\p{L} '\u2019-]{1,65}?)\s+(?:me\s+(?:pidi[oó]|pide|cancel[oó]|solicit[oó]|dijo)|necesita|quiere|prefiere)(?=\s+(?:(?:q(?:ue)?\s+)?(?:pasar|mover|cambiar|reprogramar|reagendar)|.*\b(?:turno|horario|reserva)\b))/iu
  )?.[1] || text.match(/^([\p{L}][\p{L} '\u2019-]{1,65}?)\s+(?:pasalo|movelo|reprogramalo|reagendalo)\b/iu)?.[1]
  const namedBooking = text.match(/\b(?:turno|reserva)\s+(?:de|para)\s+([\p{L}][\p{L} '\u2019-]{1,65}?)(?=\s+(?:hoy|ma[nñ]ana|pasado\s+ma[nñ]ana|el|para|a\s+las?|de\s+la|por\s+la|un[ao]?|media|\d+|dos|tres|m[aá]s)\b|[,.!?]|$)/iu)?.[1]
  return (name || namedBooking)?.trim()
}

export function moveTimePreference(value: string): "primero" | "ultimo" | undefined {
  const text = normalizeOtturn(value)
  const earlier = /\b(?:mas temprano|a primera hora|lo antes posible|primer(?:a|ito)?\s+(?:horario|turno|hora)(?:\s+(?:libre|disponible))?|hora mas temprana)\b/.test(text)
  const later = /\b(?:mas tarde posible|a ultima hora|ultim[oa]\s+(?:horario|turno|hora)|hora mas tardia)\b/.test(text)
  if (earlier === later) return
  return earlier ? "primero" : "ultimo"
}

export function wantsBookingMove(value: string) {
  const text = normalizeOtturn(value)
  if (otturnNonCommandReason(value) || otturnMixedCommands(value)) return false
  if (/\b(?:no (?:lo )?(?:muevas|pases|cambies|reprogram(?:es|ar))|no (?:quiere|quiero) (?:mover|pasar|cambiar|reprogramar))\b/.test(text))
    return false
  if (/\b(?:reprog(?:r)?am(?:a|ar(?:me|le|lo|la)?|ame|alo|ala|ale|es)|reagend(?:a|ar(?:me|le|lo|la)?|ame|alo|ala|ale|es))\b/.test(text)) return true
  return /\b(?:mover|movelo|moverlo|moverme|moverle|moverla|move|moveme|movele|mueve|muevelo|pasarlo|pasalo|pasar|pasa|cambiar|cambialo)\b/.test(text) &&
    (/\b(?:turno|reserva|su horario|el horario (?:de su turno|del turno))\b/.test(text) || !!moveClientName(value))
}


export function moveDestinationDate(value: string, now = new Date()) {
  const text = normalizeOtturn(value)
  if (/\b(?:ese dia|mismo dia|misma fecha)\b/.test(text)) return undefined
  const destination = text.replace(/\b(?:para el|al|el)\s+(\d{1,2})(?![\d:/-])(?=\s|[,.;!?]|$)(?!\s+de\b)/g, "el día $1")
  return dateFromText(destination.replace(/\b(?:de la|por la|a la) manana\b/g, ""), now)
}
