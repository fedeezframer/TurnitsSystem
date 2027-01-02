import type { SeccionId } from "./common"
import { normalizeOtturn, otturnNonCommandReason, otturnMixedCommands } from "./otturn-language.ts"

export type PanelDestination = { section:SeccionId; view?:string; create?:boolean; label:string; path:string }
type Target = Omit<PanelDestination, "label" | "create"> & { name:string; pattern:RegExp; help:string }

// Specific destinations come before the general catalog and agenda sections.
const targets:Target[] = [
 {section:"servicios",view:"promociones",name:"Promociones",path:"Panel › Servicios › Promociones",
  pattern:/\b(?:promos?|promocion(?:es)?|descuentos?|combos?)\b/,help:"Ahí podés revisar la vigencia y el estado de las promociones."},
 {section:"servicios",view:"suscripciones",name:"Suscripciones",path:"Panel › Servicios › Suscripciones",
  pattern:/\b(?:membresias?|suscripcion(?:es)?|canjes?|plan mensual)\b/,help:"Ahí podés revisar los planes y sus canjes."},
 {section:"servicios",view:"extras",name:"Productos y adicionales",path:"Panel › Servicios › Productos",
  pattern:/\b(?:productos?|stock|inventario|extras?|adicional(?:es)?)\b/,help:"Ahí podés revisar los productos, adicionales y su stock."},
 {section:"equipo",view:"sucursales",name:"Sucursales",path:"Panel › Equipo › Sucursales",
  pattern:/\b(?:sucursal(?:es)?|locales)\b/,help:"Ahí podés revisar las sucursales del negocio."},
 {section:"pagos",view:"metodos",name:"Cobros",path:"Panel › Cobros › Medios de pago",
  pattern:/\b(?:pagos?|cobros?|senas?|anticipos?|mercado pago|transferencias?|efectivo|medios de pago)\b/,help:"Ahí podés consultar los medios de pago y la configuración de cobros."},
 {section:"finanzas",name:"Finanzas",path:"Panel › Finanzas",
  pattern:/\b(?:finanzas?|gastos?|ingresos?|balance|caja|cierres?)\b/,help:"Ahí podés revisar ingresos, gastos y cierres de caja."},
 {section:"clientes",name:"Clientes",path:"Panel › Clientes",
  pattern:/\b(?:clientes?|fichas de clientes|contactos?)\b/,help:"Ahí podés buscar clientes y revisar sus fichas."},
 {section:"equipo",view:"miembros",name:"Equipo",path:"Panel › Equipo › Integrantes",
  pattern:/\b(?:equipo|empleados?|profesional(?:es)?|colaboradores?|integrantes?)\b/,help:"Ahí podés revisar los integrantes del negocio."},
 {section:"agenda",view:"turnos",name:"Turnos",path:"Panel › Agenda › Turnos",
  pattern:/\b(?:turnos?|reservas?|citas?|agenda)\b/,help:"Ahí podés revisar los turnos y sus fechas."},
 {section:"horarios",view:"exceptions",name:"Excepciones laborales",path:"Panel › Horarios › Excepciones laborales",
  pattern:/\b(?:excepcion(?:es)?|feriados?|dia no laborable|fecha puntual)\b/,help:"Ahí podés revisar los horarios especiales de una fecha."},
 {section:"horarios",view:"weekly",name:"Horarios",path:"Panel › Horarios › Horario semanal",
  pattern:/\b(?:horarios?|jornadas?|disponibilidad)\b/,help:"Ahí podés revisar el horario semanal y sus cambios."},
 {section:"temas",name:"Temas",path:"Panel › Temas",
  pattern:/\b(?:temas?|colores?|apariencia)\b/,help:"Ahí podés revisar la apariencia del negocio."},
 {section:"perfil",view:"publicaciones",name:"Perfil",path:"Panel › Perfil",
  pattern:/\b(?:logo|perfil|pagina publica|publicaciones?|redes sociales)\b/,help:"Ahí podés revisar la información pública del negocio."},
 {section:"analisis",name:"Análisis",path:"Panel › Análisis",
  pattern:/\b(?:analisis|estadisticas?|rendimiento|metricas?)\b/,help:"Ahí podés consultar los indicadores disponibles."},
 {section:"servicios",view:"servicios",name:"Servicios",path:"Panel › Servicios",
  pattern:/\b(?:servicios?|catalogo|prestacion(?:es)?)\b/,help:"Ahí podés abrir un servicio y revisar su precio y duración."}
]

function normalized(value:string) {
 return normalizeOtturn(value).replace(/[¡!¿?.,]/g," ").replace(/\bq\b/g,"que").replace(/\bdnd\b/g,"donde").replace(/\s+/g," ").trim()
}

export function navigationRequest(value:string):"open"|"guide"|undefined {
 const q=normalized(value).replace(/^(?:che|otturn|por favor) /,"")
 const nonCommand=otturnNonCommandReason(value)
 if(nonCommand==="negative"||nonCommand==="hypothetical"||otturnMixedCommands(value))return
 if (/\b(?:no quiero|no me lleves|no abras|si abro|si cambio|cuanto|cuantos|cuantas|quien)\b/.test(q)) return
 if (/^(?:donde (?:esta|estan|encuentro|veo|puedo encontrar|puedo ver)|en que (?:parte|seccion)|como (?:hago para|puedo|se hace para|se configura|se crea|cambio|actualizo|edito|agrego|creo|gestiono|administro|pauso|activo|consulto|veo|listo|registro|reprogramo|cancelo|busco|encuentro|ubico|entro|accedo|llego|miro|cambiar|editar|agregar|crear|consultar|reprogramar))\b/.test(q)) return "guide"
 if (/^(?:me (?:podes|podrias) (?:decir|mostrar|explicar) |me (?:decis|mostras|explicas) |decime |explicame |mostrame donde |necesito saber |quiero saber )/.test(q)) {
  const rest=q.replace(/^(?:me (?:podes|podrias) (?:decir|mostrar|explicar)|me (?:decis|mostras|explicas)|decime|explicame|mostrame|necesito saber|quiero saber) /,"")
  return navigationRequest(rest)
 }
 if (/^(?:llevame a|me llevas a|abrime|abrir|abri|ir a|vamos a|quiero entrar a|quiero ir a|quiero ver la seccion|mostrame (?:la seccion|el panel de))\b/.test(q)) return "open"
 return
}

export function panelDestination(value:string, area?:string|null, _action?:string|null):PanelDestination|undefined {
 const q=normalized(value)
 if (/\b(?:notificaciones?|cuenta|suscripcion del plan)\b/.test(q)) return
 const matches=targets.map((target,index)=>({target,index,at:q.search(target.pattern)}))
  .filter(match=>match.at>=0).sort((a,b)=>a.at-b.at||a.index-b.index)
 const movingTurn=/\b(?:turno|reserva|cita)\b/.test(q) && /\b(?:reprogram\w*|mover|muevo|cambiar horario|cambio el horario|cambiar la hora)\b/.test(q)
 const target=(movingTurn ? targets.find(t=>t.section==="agenda") : matches[0]?.target) ||
  targets.find(t=>t.pattern.test(normalized(area||"")))
 if (!target) return
 const create=!otturnNonCommandReason(value)&&!otturnMixedCommands(value)&&!navigationRequest(value) && /\b(?:crear|crea|agregar|agrega|anadir|anadi|sumar|suma|cargar|carga|nueva|nuevo|armar|publicar|publica)\b/.test(q)
 const profileView=target.section==="perfil" && !/\b(?:pagina publica|publicaciones?|redes sociales)\b/.test(q) ? "negocio" : target.view
 return {section:target.section,view:profileView,create,label:create?"Crear "+target.name:"Ir a "+target.name,path:target.path}
}

export function explainDestination(destination:PanelDestination, question=""):string {
 const q=normalized(question)
 if(destination.section==="perfil") return "Abrí Perfil para revisar la información pública y los datos de tu negocio."
 if(destination.section==="agenda" && /\b(?:reprogram\w*|muev\w*|mover|cambiar)\b/.test(q))
  return "Abrí Agenda, buscá el turno y revisá la opción de reprogramar. Elegí la nueva fecha y hora según la disponibilidad."
 if(destination.section==="servicios" && destination.view==="servicios" && /\b(?:precio|duracion|valor)\b/.test(q))
  return "Abrí Servicios, elegí el servicio y revisá su precio o duración antes de guardar."
 return targets.find(t=>t.section===destination.section && t.view===destination.view)?.help ||
  "Podés abrir esa sección desde el panel."
}
