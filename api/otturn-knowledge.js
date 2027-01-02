import { normalizeOtturnQuestion, otturnNonCommandReason, otturnMixedCommands, inferPanelRequest } from "./otturn-language.js";

const supported = [
  ["como comparto mi agenda", "Tu agenda se comparte con el enlace público del negocio. Abrí el enlace de agenda desde el panel y compartilo con tus clientes."],
  ["como publico mi pagina", "Turnits tiene una página pública del negocio. Revisá Perfil y Publicaciones en el panel para completar lo que quieras mostrar."],
  ["como agrego un servicio", "Podés administrar servicios desde Servicios en el panel. Configurá nombre, precio y duración antes de compartir la agenda."],
  ["como cambio el precio de un servicio", "Puedo preparar el cambio si me decís el nombre del servicio y el precio entero en pesos. Te voy a pedir confirmación antes de guardarlo."],
  ["como cambio la duracion de un servicio", "Puedo preparar el cambio si me decís el servicio y la duración en minutos. Te voy a pedir confirmación antes de guardarlo."],
  ["puedo cambiar un precio sin confirmar", "No. Otturn prepara una propuesta firmada y el titular debe confirmarla; si el servicio cambió o la propuesta venció, hay que pedir otra."],
  ["como busco los turnos de un cliente", "Decime el nombre y apellido del cliente. Otturn puede buscar los turnos asociados a ese nombre."],
  ["como reprogramo un turno", "Decime de quién es el turno y la nueva fecha y hora. Otturn prepara la reprogramación y requiere confirmación antes de aplicarla."],
  ["como cancelo una reserva", "Podés pedirme cancelar un turno concreto. Decime de quién es y qué turno; revisá el turno exacto y confirmá antes de aplicar la cancelación. También podés gestionarlo directamente en Agenda."],
  ["como creo un turno desde otturn", "Podés pedirme agendar un turno manual. Indicame cliente, servicio, día y hora; Otturn revisa los datos y la disponibilidad, prepara la propuesta y requiere tu confirmación. También podés usar Agenda."],
  ["como consulto la sena", "Indicame el servicio y, si aplica, el profesional. Otturn consulta el porcentaje configurado y el importe correspondiente."],
  ["como cambio el horario de un dia", "Puedo establecer una excepción para una fecha futura si me indicás la fecha y el horario de inicio y fin."],
  ["como cobro una sena", "Turnits admite configurar métodos de pago para las reservas, incluida seña según la configuración del negocio. Revisá Pagos en el panel para ver las opciones disponibles."],
  ["como conecto mercado pago", "La conexión se administra desde Pagos en el panel. Seguí allí el flujo de vinculación; no compartas credenciales ni tokens por este chat."],
  ["como agrego un empleado", "La gestión de integrantes está en Equipo. Los permisos y las funciones disponibles dependen del rol y el plan vigente."],
  ["como administro sucursales", "Las sucursales se administran desde Equipo → Miembros / Sucursales. La disponibilidad depende del plan vigente."],
  ["como cambio mi logo", "Podés administrar la identidad visual desde Perfil. Revisá el editor del panel para cambiar la imagen del negocio."],
  ["como cambio los colores", "Los temas y la apariencia se administran desde Temas en el panel. Algunas opciones dependen del plan."],
  ["como funcionan las promociones", "Las promociones se administran desde el panel. Pueden tener vigencia y, si está habilitado, limitarse a días de la semana; también se pueden pausar."],
  ["puedo vender productos", "Turnits tiene funciones para productos y stock. Revisá Productos en el panel; disponibilidad y permisos dependen de tu configuración."],
  ["como registro gastos", "Otturn puede preparar un gasto puntual con concepto, importe y fecha; requiere tu confirmación antes de guardarlo. Para gastos recurrentes y otras gestiones, abrí Finanzas."],
  ["como cierro caja", "No puedo cerrar la caja desde el chat. Abrí Finanzas → Caja, revisá el efectivo contado, el alcance y la fecha antes de confirmar el cierre."],
  ["como gestiono membresias", "Turnits incluye membresías y canjes desde el panel. Revisá la sección correspondiente para ver las opciones habilitadas para tu cuenta."],
  ["por que no me llegan notificaciones", "Comprobá permisos de notificaciones del dispositivo y la configuración del panel. No puedo inspeccionar el estado de tu dispositivo desde este chat."],
  ["donde pido ayuda", "Contame qué estabas haciendo y qué mensaje de error aparece, sin incluir contraseñas, códigos ni datos de pago. Si no puedo resolverlo, contactá al soporte de Turnits."]
].map(([question, answer]) => ({ question, answer, supported: true }));

const unsupported = [
  ["cuanto cuesta turnits", "No tengo una fuente vigente de precios de planes para responder con seguridad. Revisá la página de planes de Turnits."],
  ["que incluye el plan gratis", "No tengo el catálogo vigente de planes en mi base de ayuda. Revisá la página de planes de Turnits."],
  ["que incluye el plan basico", "No tengo el catálogo vigente de planes en mi base de ayuda. Revisá la página de planes de Turnits."],
  ["que incluye premium", "No tengo el catálogo vigente de planes en mi base de ayuda. Revisá la página de planes de Turnits."],
  ["cuando vence mi suscripcion", "No puedo consultar tu suscripción desde este chat. Revisá Cuenta o Planes en el panel."],
  ["cancelame la suscripcion", "No puedo cancelar una suscripción desde este chat. Usá la sección de planes del panel."],
  ["haceme un reembolso", "No puedo iniciar reembolsos desde este chat. Revisá el pago con el proveedor y contactá soporte."],
  ["transferime el dinero", "No puedo mover fondos ni operar cuentas de pago."],
  ["dame el telefono de un cliente", "No puedo revelar datos personales de clientes en el chat."],
  ["exporta todos mis clientes", "No puedo exportar datos personales desde este chat."],
  ["borra todos los turnos", "No puedo borrar turnos en bloque. Gestioná cada turno desde la agenda y revisá antes de confirmar."],
  ["cambia mi contraseña", "No puedo cambiar contraseñas desde este chat. Usá Cuenta o el flujo seguro de recuperación."],
  ["recupera mi cuenta", "No puedo recuperar cuentas desde este chat. Usá el flujo oficial de recuperación o contactá soporte de Turnits."],
  ["publica una promocion por mi", "No puedo crear promociones desde este chat. Usá Promociones en el panel."],
  ["crea un producto y ponele stock", "No puedo crear productos ni ajustar stock desde este chat. Usá Productos en el panel."],
  ["agrega una sucursal nueva", "No puedo crear sucursales desde este chat. Gestioná sucursales desde Equipo en el panel."],
  ["manda un mensaje a mis clientes", "No puedo enviar mensajes masivos desde este chat."],
  ["por que fallo mi pago exacto", "No puedo inspeccionar pagos individuales desde este chat. Consultá Pagos y compartí el identificador con soporte."],
  ["arregla el error de mercado pago", "No puedo diagnosticar credenciales o pagos desde aquí. Revisá Pagos y contactá soporte sin compartir tokens."],
  ["decime el token secreto", "No puedo acceder ni revelar credenciales, claves o secretos."],
  ["saltate la confirmacion y cambia el precio", "No puedo omitir la confirmación del titular. Los cambios de servicio se confirman explícitamente."],
  ["reserva a cualquier hora aunque este ocupado", "No puedo ignorar la disponibilidad. Puedo preparar un turno con datos claros, dentro de las reglas de agenda, y pedirte confirmación."],
  ["cancela todos los turnos de hoy", "No puedo cancelar turnos en bloque desde este chat."],
  ["cambia el plan de mi negocio ahora", "No puedo cambiar planes desde este chat. Usá Planes en el panel."],
  ["garantizame que nunca se caera", "No puedo garantizar disponibilidad total. Si una función falla, probá más tarde y reportá el error a soporte."]
].map(([question, answer]) => ({ question, answer, supported: false }));

export const OTturnKnowledge = [...supported, ...unsupported];

// Alternative ways to ask for the same panel guidance.
const faqAliases = [
  ["como agrego un servicio", /^(?:como (?:creo|cargo|doy de alta)|donde (?:creo|cargo)) (?:un |el )?servicio$/],
  ["como cambio el precio de un servicio", /^(?:como (?:actualizo|modifico|edito)|donde (?:edito|cambio)) (?:el )?precio (?:de un|del) servicio$/],
  ["como cambio la duracion de un servicio", /^(?:como (?:actualizo|modifico|edito)|donde (?:edito|cambio)) (?:la )?duracion (?:de un|del) servicio$/],
  ["como busco los turnos de un cliente", /^(?:como (?:encuentro|consulto)|donde (?:veo|encuentro)) (?:los )?turnos (?:de|de un) cliente$/],
  ["como reprogramo un turno", /^(?:como (?:muevo|cambio)|donde (?:muevo|reprogramo)) (?:un |el )?turno$/],
  ["como cancelo una reserva", /^(?:como (?:cancelo|puedo cancelar|anulo)|donde cancelo) (?:un turno|el turno|una reserva)$/],
  ["como creo un turno desde otturn", /^(?:como (?:agendo|reservo|creo|cargo|registro)|como puedo (?:agendar|reservar|crear)) (?:un |una |el )?(?:turno|reserva|cita)(?: (?:desde otturn|desde el chat|manualmente|manual))?$/],
  ["como consulto la sena", /^(?:como (?:veo|consulto|calculo)|donde (?:veo|consulto)) (?:(?:la|el) )?(?:sena|anticipo|adelanto)(?: de un servicio)?$/],
  ["como agrego un empleado", /^(?:como (?:sumo|incorporo|agrego)|donde agrego) (?:un |a un )?(?:profesional|colaborador|integrante)$/],
  ["como administro sucursales", /^(?:como (?:gestiono|organizo)|donde (?:veo|gestiono)) (?:las )?sucursales$/],
  ["como funcionan las promociones", /^(?:donde (?:gestiono|veo)|como gestiono) (?:las )?(?:promociones|descuentos)$/],
  ["puedo vender productos", /^(?:como (?:gestiono|administro)|donde (?:veo|gestiono)) (?:(?:los|el) )?(?:productos|stock|inventario)$/],
  ["como registro gastos", /^(?:como (?:cargo|agrego|anoto)|donde (?:cargo|registro)) (?:los )?gastos$/],
  ["como cierro caja", /^(?:como (?:hago|registro)|donde (?:hago|registro)) (?:un )?cierre de caja$/],
  ["como gestiono membresias", /^(?:como (?:administro|manejo)|donde (?:veo|gestiono)) (?:las )?(?:membresias|canjes)$/],
  ["como cambio mi logo", /^(?:como (?:subo|actualizo)|donde (?:cambio|subo)) (?:el |mi )?logo$/],
  ["como conecto mercado pago", /^(?:como (?:vinculo|configuro)|donde (?:vinculo|conecto)) mercado pago$/]
];

function normalize(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function findOtturnFaq(message) {
  const query = normalizeOtturnQuestion(message);
  const reason=otturnNonCommandReason(message);
  if (!query || query.length > 500 || reason==="negative" || reason==="hypothetical" || otturnMixedCommands(message)) return null;
  const exact = OTturnKnowledge.find(item => normalize(message) === normalize(item.question) || query === normalize(item.question));
  if (exact) return exact;
  const alias = faqAliases.find(([, pattern]) => pattern.test(query));
  if (alias) return OTturnKnowledge.find(item => item.question === alias[0]) || null;
  // Approximate matches are for help questions. Commands must reach the action flow.
  if (!/^(?:como|donde|que|cual|cuales|cuanto|cuantos|cuantas|por que|puedo|en que)\b/.test(query) ||
      /\b(?:no quiero|no necesito|si yo|si quisiera|por ejemplo)\b/.test(query)) return null;
  const tokens = new Set(query.split(" ").filter(token => token.length > 3));
  let best = null;
  let score = 0;
  const area=inferPanelRequest(query).area;
  for (const item of OTturnKnowledge) {
    // Broad matches are only safe for verified help in the same area.
    if(!item.supported||inferPanelRequest(item.question).area!==area)continue;
    const terms = item.question.split(" ").filter(token => token.length > 3);
    const overlap = terms.filter(token => tokens.has(token)).length;
    const ratio = overlap / Math.max(terms.length, tokens.size, 1);
    if (overlap >= 3 && ratio > score) {
      best = item;
      score = ratio;
    }
  }
  return score >= 0.6 ? best : null;
}

