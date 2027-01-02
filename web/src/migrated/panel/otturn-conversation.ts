// Native Otturn tool responses are display-only, except an explicit user's
// review click may hand the server's canonical command to the legacy reviewer.
export type ConversationContext = { active:boolean; awaiting?:string; client?:string; service?:string; date?:string; time?:string; reference?:string }
export type ConversationResult = { kind:"read"|"draft"|"clarify"|"unsupported"; title:string; lines:string[]; command?:string }
export type ConversationAnswer = { handled:false } | { handled:true; reply:string; results:ConversationResult[]; contexto?:ConversationContext; supersedesReference?:string }
export type ConversationCard = { key:string; business:string; expiresAt:number; title:string; lines:string[]; command:string; contextReference?:string }

const bounded=(value:unknown, max:number)=>typeof value==="string"&&value.length<=max?value.trim():undefined
export function conversationContext(value:unknown):ConversationContext|undefined {
 if(!value||typeof value!=="object"||Array.isArray(value))return undefined
 const raw=value as Record<string,unknown>, result:ConversationContext={active:raw.active===true}
 for(const key of ["awaiting","client","service","date","time","reference"] as const){
  const text=bounded(raw[key],key==="reference"?4096:100)
  if(text)result[key]=text
 }
 return result
}
export function parseConversationAnswer(value:unknown):ConversationAnswer {
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("No pude verificar la respuesta de Otturn.")
 const raw=value as Record<string,unknown>
 if(raw.success===true&&raw.handled===false)return {handled:false}
 const reply=bounded(raw.reply,12000)
 if(raw.success!==true||raw.handled!==true||reply===undefined||!Array.isArray(raw.results)||raw.results.length>12)
  throw Error("No pude verificar la respuesta de Otturn.")
 const results=raw.results.map((item:unknown):ConversationResult=>{
  if(!item||typeof item!=="object"||Array.isArray(item))throw Error("La respuesta no es válida.")
  const row=item as Record<string,unknown>, title=bounded(row.title,500)
  if((row.kind!=="read"&&row.kind!=="draft"&&row.kind!=="clarify"&&row.kind!=="unsupported")||!title)throw Error("La respuesta no es válida.")
  const rawLines=row.lines??[]
  if(!Array.isArray(rawLines)||rawLines.length>40)throw Error("La respuesta no es válida.")
  const lines=rawLines.map(line=>{const text=bounded(line,2000);if(text===undefined)throw Error("La respuesta no es válida.");return text})
  const command=row.kind==="draft"?bounded(row.command,500):undefined
  if(row.kind==="draft"&&(!command||/^(?:confirmar|confirmo|sí|si|dale|cancelar|descartar)[.!]*$/iu.test(command)))throw Error("La propuesta no es válida.")
  return {kind:row.kind,title,lines,command}
 })
 return {handled:true,reply,results,contexto:conversationContext(raw.contexto),supersedesReference:bounded(raw.supersedesReference,4096)}
}
export async function requestConversation(api:string, token:string, mensaje:string, contexto:ConversationContext, request:typeof fetch=fetch):Promise<ConversationAnswer> {
 const response=await request(api+"/otturn/conversar",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},signal:AbortSignal.timeout(95000),body:JSON.stringify({mensaje,contexto})})
 if(response.status===404)return {handled:false}
 if(!response.ok)throw Error("No pude consultar Otturn. No preparé ni ejecuté ningún cambio.")
 return parseConversationAnswer(await response.json())
}
export function conversationCards(answer:ConversationAnswer,business:string,now:number,ttl:number,id:()=>string):ConversationCard[]{
 if(!answer.handled)return []
 return answer.results.flatMap(result=>result.kind==="draft"&&result.command?[{key:id(),business,expiresAt:now+ttl,title:result.title,lines:result.lines,command:result.command,contextReference:answer.contexto?.reference}]:[])
}
export function canReviewCard(card:ConversationCard,business:string,now:number,pending:boolean,busy:boolean):boolean {
 return !pending&&!busy&&card.business===business&&now<card.expiresAt
}
