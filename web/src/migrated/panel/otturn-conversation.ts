// Native Otturn tool responses are display-only, except an explicit user's
// review click may hand the server's canonical command to the legacy reviewer.
export type ConversationContext = { active:boolean; awaiting?:string; client?:string; service?:string; date?:string; time?:string; reference?:string }
export const NATIVE_ADMIN_ACTIONS=["bloquear_dia","desbloquear_dia","bloquear_franja","cambiar_horario_semanal","pausar_profesional","activar_profesional","renombrar_profesional","crear_colaborador","agregar_lista_espera","quitar_lista_espera"] as const
export type NativeAdminAction=(typeof NATIVE_ADMIN_ACTIONS)[number]
const nativeAction=(value:unknown):NativeAdminAction|undefined=>NATIVE_ADMIN_ACTIONS.find(action=>action===value)
export type ConversationResult = { kind:"read"|"draft"|"clarify"|"unsupported"; title:string; lines:string[]; command?:string; proposalToken?:string; actionType?:NativeAdminAction }
export type ConversationAnswer = { handled:false } | { handled:true; reply:string; results:ConversationResult[]; contexto?:ConversationContext; supersedesReference?:string }
export type ConversationCard = { key:string; business:string; expiresAt:number; title:string; lines:string[]; contextReference?:string } & ({command:string;proposalToken?:never;actionType?:never}|{command?:never;proposalToken:string;actionType:NativeAdminAction})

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
  const proposalToken=row.kind==="draft"?bounded(row.proposalToken,24000):undefined
  const actionType=proposalToken?nativeAction(row.actionType):undefined
  if(row.kind==="draft"){
   // Exactly one review mechanism is legal; never treat a signed token as
   // natural language or send a command to the native confirmation endpoint.
   const hasCommand=row.command!==undefined, hasToken=row.proposalToken!==undefined
   if(hasCommand===hasToken||(hasCommand&&(!command||/^(?:confirmar|confirmo|sí|si|dale|cancelar|descartar)[.!]*$/iu.test(command)))||
      (hasToken&&(!proposalToken||proposalToken!==row.proposalToken||/\s/.test(proposalToken)||!actionType)))throw Error("La propuesta no es válida.")
  }
  return {kind:row.kind,title,lines,command,proposalToken,actionType}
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
 return answer.results.flatMap((result):ConversationCard[]=>{
  if(result.kind!=="draft")return []
  const common={key:id(),business,expiresAt:now+ttl,title:result.title,lines:result.lines,contextReference:answer.contexto?.reference}
  if(result.proposalToken&&!result.command&&result.actionType)return [{...common,proposalToken:result.proposalToken,actionType:result.actionType}]
  if(result.command&&!result.proposalToken)return [{...common,command:result.command}]
  return []
 })
}
export function canReviewCard(card:ConversationCard,business:string,now:number,pending:boolean,busy:boolean):boolean {
 return !pending&&!busy&&card.business===business&&now<card.expiresAt
}

export async function confirmNativeProposal(card:ConversationCard,request:(path:string,body:object,method:string)=>Promise<unknown>):Promise<{reply:string;repeated?:boolean}>{
 if(!card.proposalToken||card.command)throw Error("La propuesta no es válida.")
 const data=await request("/otturn/confirmar-herramienta",{token:card.proposalToken},"POST")
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("No pude verificar si se guardó el cambio.")
 const raw=data as Record<string,unknown>, reply=bounded(raw.reply,12000)
 if(raw.success!==true||!reply||(raw.repeated!==undefined&&typeof raw.repeated!=="boolean"))throw Error("No pude verificar si se guardó el cambio.")
 return {reply,repeated:raw.repeated as boolean|undefined}
}
export function definitiveNativeRejection(error:unknown):boolean {
 const status=typeof error==="object"&&error!==null?Number((error as {status?:unknown}).status):NaN
 return status>=400&&status<500&&![408,425,429].includes(status)
}

export function nativeAdminSection(actionType:unknown):"horarios"|"excepciones"|"equipo"|"lista_espera"|undefined {
 if(actionType==="cambiar_horario_semanal")return "horarios"
 if(actionType==="bloquear_dia"||actionType==="desbloquear_dia"||actionType==="bloquear_franja")return "excepciones"
 if(actionType==="pausar_profesional"||actionType==="activar_profesional"||actionType==="renombrar_profesional"||actionType==="crear_colaborador")return "equipo"
 if(actionType==="agregar_lista_espera"||actionType==="quitar_lista_espera")return "lista_espera"
 return undefined
}
export function nativePendingKey(card:ConversationCard):"horarios"|"excepciones"|"equipo"|undefined {
 const section=nativeAdminSection(card.actionType)
 return section==="lista_espera"?undefined:section
}
export function isNativeAdminRefresh(event:Event,business:string,section:NonNullable<ReturnType<typeof nativeAdminSection>>):boolean {
 const detail=(event as CustomEvent).detail
 return !!business&&event.type==="otturn_admin_actualizado"&&detail?.business===business&&nativeAdminSection(detail?.actionType)===section
}
