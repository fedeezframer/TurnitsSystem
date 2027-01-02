// Spanish panel vocabulary. These labels describe requests, never execute them.
export function normalizeOtturnLanguage(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(?:q|dnd|xq|pq)\b/g, word => ({ q: "que", dnd: "donde", xq: "por que", pq: "por que" })[word])
    .replace(/\s+/g, " ").trim();
}

// Retain punctuation for question and clock disambiguation; the area parser
// intentionally strips it separately.
function normalizeOtturnInput(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\bq\b/g,"que").replace(/\bdnd\b/g,"donde");
}

export function otturnNonCommandReason(value) {
  const text=normalizeOtturnInput(value).replace(/[^\p{L}\p{N}%\s]/gu," ").replace(/\s+/g," ").trim()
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
export function otturnMixedCommands(value) {
  const q=normalizeOtturnInput(value)
  const clauses=q.split(/[,;]|\b(?:y|ademas|tambien|despues)\b/).map(part=>part.trim()).filter(Boolean)
  if(clauses.length<2)return false
  if(/\b(?:cambi|actualiz|ajust|modific|pon|edit)\w*\b/.test(q)&&/\b(?:precio|valor)\b/.test(q)&&/\bduracion\b/.test(q))return true
  const intents=new Set()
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

export function otturnAmbiguousDate(value) {
  const q=normalizeOtturnInput(value).replace(/\b(?:de la|por la|a la|en la) manana\b/g,"")
  const weekday="(?:domingo|lunes|martes|miercoles|jueves|viernes|sabado)"
  if(new RegExp("\\b(?:el |la )?otr[oa] "+weekday+"\\b").test(q)||/\b(?:otra semana|semana posterior|semana subsiguiente|pasado el otro)\b/.test(q))return true
  if(/\b(?:finde|findes|fin de semana|fines de semana|entre semana)\b/.test(q)&&!new RegExp("\\b"+weekday+"\\b").test(q)&&!/(?:\b\d{1,2}[/-]\d{1,2}\b|\b\d{4}-\d{2}-\d{2}\b)/.test(q))return true
  const day="(?:"+weekday+"|hoy|manana|pasado manana|(?:el )?dia \\d{1,2})"
  return new RegExp("\\b"+day+" +(?:o|u|y) +(?:el |la )?"+day+"\\b").test(q)
}

const clockWords={una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20}
function otturnClockText(value) {
  return normalizeOtturnInput(value).replace(/\b(a las?|para las?|desde las?)\s+(una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte)\b/g,
    (_all,prefix,word)=>prefix+" "+clockWords[word])
}
export function otturnAmbiguousTime(value) {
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


// Accept a service edit only when the operator names one service, one field,
// and one final integer. Never trust a model-suggested ID or amount alone.
export function explicitServiceEdit(message, services) {
  if(otturnNonCommandReason(message)||otturnMixedCommands(message))return null;
  const q=normalizeOtturnInput(message);
  if(/\b(?:productos?|promos?|promociones?|membresias?|extras?)\b/.test(q))return null;
  if(!/\b(?:cambi(?:a|ar(?:me|le|lo|la)?|ame|ale|alo|ala)|actualiz(?:a|ar(?:me|le|lo|la)?|ame|ale)|modific(?:a|ar(?:me|le|lo|la)?|ame|ale)|edit(?:a|ar(?:me|le|lo|la)?|ame|ale)|pon(?:e|er(?:me|le|lo|la)?|eme|ele)?|dej(?:a|ar(?:me|le|lo|la)?|ame|ale)|ajust(?:a|ar(?:me|le|lo|la)?|ame|ale)|sub(?:i|ir(?:me|le|lo|la)?|ile|ime)|baj(?:a|ar(?:me|le|lo|la)?|ale|ame)|fij(?:a|ar(?:me|le|lo|la)?|ale|ame)|establec(?:e|er(?:me|le|lo|la)?|ele|eme))\b/.test(q))return null;
  const price=/\b(?:precio|valor|costo)\b/.test(q),duration=/\b(?:duracion|minutos)\b/.test(q);
  if(price===duration||/%|\b(?:por ciento|aumenta|incrementa|disminuye|descuenta)\b/.test(q))return null;
  const names=services.map(service=>({service,name:normalizeOtturnInput(service.nombre).trim()}))
    .filter(x=>x.name.length>1&&new RegExp("(^|[^\\p{L}\\p{N}])"+x.name.replace(/[.*+?^$()|[\]{}\\]/g,"\\$&")+"(?=$|[^\\p{L}\\p{N}])","u").test(q));
  if(names.length!==1)return null;
  const {name,service}=names[0];
  const rest=q.replace(name," ");
  // "subí/bajá ... 500" can mean a difference; only an explicit target permits a change.
  if(/\b(?:sub(?:i|ir(?:me|le|lo|la)?|ile|ime)|baj(?:a|ar(?:me|le|lo|la)?|ale|ame))\b/.test(rest)&&!/\b(?:a|al)\s+\$?\s*\d/.test(rest))return null;
  if(/(?:^|\s)-\s*\d|\b(?:menos|mas)\s+\d|\b(?:por|en)\s+\d+\s*%/.test(rest))return null;
  const numbers=[...rest.matchAll(/\d+(?:\.\d+)*(?:,\d+)?/g)].map(m=>m[0]);
  if(numbers.length!==1||! /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(numbers[0]))return null;
  const value=Number(numbers[0].replace(/\./g,""));
  const field=price?"precio":"duracion";
  if(!Number.isSafeInteger(value)||(price?value<2500||value>1000000000:value<1||value>1440))return null;
  return {kind:"propose",id:service.id,field,value};
}

// Only provider-bound text is redacted; local intent and exact amounts still
// use the original input. Names remain for booking interpretation (further
// tool/data minimization belongs to the next stage).
export function redactOtturnExternalText(value) {
  if(typeof value!=="string")return value;
  let text=value.replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/giu,"[correo]");
  const digitsOf=candidate=>candidate.replace(/\D/g,"");
  const clearPhone=candidate=>{const n=digitsOf(candidate).length;return n>=7&&n<=15};
  // Labeled contact details may use parentheses, spaces or hyphens.
  text=text.replace(/(\b(?:tel[eé]fonos?|tel\.?|celulares?|cel\.?|whats?app|wpp|wsp|n[uú]mero de (?:tel[eé]fono|celular))\b[\s:#=.-]*)(\+?[\d(][\d() .-]{5,29}\d)(?!\d)/giu,
    (whole,label,phone)=>clearPhone(phone)?label+"[teléfono]":whole);
  const monetary=(whole,index,source)=>{
    const before=source.slice(Math.max(0,index-38),index).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const after=source.slice(index+whole.length,index+whole.length+16).toLowerCase();
    return /\$\s*$|\b(?:precio|valor|monto|importe|costo|sale|pago|pague|cobre|gaste|pesos|ars)(?:\s+(?:de|a|es|fue|en))?\s*[:=]?\s*$/.test(before)||/^\s*(?:pesos|ars|mil|lucas|k)\b/.test(after);
  };
  // International numbers and common grouped phone forms. ISO/DD-MM dates
  // and HH:MM are excluded by grouping and boundaries.
  text=text.replace(/(?<![\p{L}\p{N}])\+[\d(][\d() .-]{6,28}\d(?![\d:/-])/gu,
    (phone,index,source)=>clearPhone(phone)&&!monetary(phone,index,source)?"[teléfono]":phone);
  text=text.replace(/(?<![\d:/.-])\(?\d{2,4}\)?[ .-]+(?:\d{2}[ .-]+)?\d{3,4}[ .-]?\d{4}(?![\d:/.-])/g,
    (phone,index,source)=>digitsOf(phone).length>=10&&clearPhone(phone)&&!monetary(phone,index,source)?"[teléfono]":phone);
  // Long contiguous values are potential contact numbers, but never hide an
  // explicit money amount. A short numeric date/time is not a phone candidate.
  text=text.replace(/(?<![\d:/.-])\d{10,15}(?![\d:/.-])/g,
    (phone,index,source)=>!monetary(phone,index,source)?"[teléfono]":phone);
  return text;
}

export function otturnExternalContext(context={}) {
  const short=value=>typeof value==="string"?redactOtturnExternalText(value.slice(0,100)):null;
  return {active:context?.active===true,awaiting:short(context?.awaiting),client:short(context?.client),
    service:short(context?.service),date:short(context?.date),time:short(context?.time)};
}

export function normalizeOtturnQuestion(value) {
  let q = normalizeOtturnLanguage(value);
  q = q.replace(/^(?:(?:che|hola|por favor) )+/, "");
  q = q.replace(/^(?:me (?:podes|podrias|podrias vos) (?:decir|explicar|mostrar)|decime|explicame|me decis|me explicas|me mostras|necesito saber|quiero saber|quisiera saber) /, "");
  q = q.replace(/^(?:necesito|quiero) (?:encontrar|ubicar) /, "donde esta ");
  return q.replace(/^que (?:tengo|hay) que hacer para /, "como ");
}

const areas = [
  ["pagos", /\b(?:pagos?|cobros?|cobrar|cobrame|senas?|anticipos?|adelantos?|mercado pago|transferencias?|efectivo)\b/],
  ["turnos", /\b(?:turnos?|turnitos?|reservas?|reservitas?|reservar|reservame|reservalo|citas?|agenda|agendamiento|agendar|agendame|agendalo|agendale|ausencias?|asistencia|reprogramaciones?|reprograma|reprogramame)\b/],
  ["extras", /\b(?:extras?|adicional(?:es)?|complementos?)\b/],
  ["servicios", /\b(?:servicios?|catalogo|prestacion(?:es)?)\b/],
  ["equipo", /\b(?:equipo|empleados?|profesional(?:es)?|colaboradores?|integrantes?|sucursal(?:es)?|personal)\b/],
  ["clientes", /\b(?:clientes?|ficha del cliente|contactos?)\b/],
  ["promociones", /\b(?:promos?|promocion(?:es)?|descuentos?|ofertas?)\b/],
  ["productos", /\b(?:productos?|stock|inventario|existencias?)\b/],
  ["finanzas", /\b(?:finanzas?|gastos?|ingresos?|balance|caja|egresos?|rentabilidad)\b/],
  ["membresias", /\b(?:membresias?|canjes?|tickets?|abonos?)\b/],
  ["perfil", /\b(?:logo|logotipo|colores?|temas?|pagina publica|perfil|imagen del negocio)\b/],
  ["notificaciones", /\b(?:notificaciones?|avisos?|alertas?)\b/],
  ["cuenta", /\b(?:cuenta|suscripcion|planes?|plan)\b/],
  ["analisis", /\b(?:analisis|estadisticas?|rendimiento|reportes?|metricas?)\b/],
  ["ajustes", /\b(?:ajustes?|configuracion|jornadas?|horarios?)\b/]
];

const actions = [
  ["reprogramar", /\b(?:reprogram\w*|pospon\w*|pospusi\w*|muev\w*|mov(?:er|eme|ele)\w*|pas(?:a|ar|ame|alo|ala)\b.+\b(?:para|al)|cambiar (?:de )?(?:dia|hora|horario))\b/],
  ["cancelar", /\b(?:cancel\w*|anul\w*|dar de baja|dame de baja)\b/],
  ["pausar", /\b(?:paus\w*|desactiv\w*|suspend\w*|suspens\w*)\b/],
  ["activar", /\b(?:activ\w*|reactiv\w*|reanuda\w*|habilit\w*|retom\w*|poner en marcha)\b/],
  ["eliminar", /\b(?:borr\w*|elimin\w*|quit\w*|sac(?:ale|arle))\b/],
  ["crear", /\b(?:cre(?:a|ar|ame|amele|ale|alo|ala|emos)|agreg\w*|a[nñ]ad\w*|sum(?:a|ar|ame|ale)|carg\w*|registr\w*|d(?:a|ar|ame) de alta|public\w*|incorpor\w*)\b/],
  ["editar", /\b(?:cambi\w*|modific\w*|actualiz\w*|edit\w*|ajust\w*|sub(?:i|ir(?:me|le|lo|la)?|ile|ime)|baj(?:a|ar(?:me|le|lo|la)?|ale|ame)|pon(?:e|er|ele|eme)?|dej(?:a|ar|ale|ame))\b/],
  ["confirmar", /\b(?:confirm\w*|aproba\w*)\b/],
  ["reservar", /\b(?:reserv(?:a|ar|ame|ale|en|emos)|agend(?:ar|ame|ale|en|emos)|agenda(?= un | una | el | la )|sac(?:ar|ame) un turno|pedir un turno)\b/],
  ["configurar", /\b(?:configur\w*|conect\w*|vincul\w*|establec\w*)\b/],
  ["listar", /\b(?:list\w*|enumer\w*|mostr\w*|muestr\w*|pasame la lista|pasame los|ver todos|ver todas)\b/],
  ["resumir", /\b(?:resum\w*|balance|cuanto|cuanta|cuantos|cuantas|rendimiento|estadisticas)\b/]
];

export function inferPanelRequest(message) {
  const q = normalizeOtturnLanguage(message);
  const matches = areas.map(([area, pattern], priority) => ({
    area, priority, index: q.search(pattern)
  })).filter(item => item.index >= 0);
  // A specific subject takes precedence over a generic setting or time reference.
  const specific = matches.filter(item => item.area !== "ajustes");
  const area = (specific.length ? specific : matches)
    .sort((a, b) => a.index - b.index || a.priority - b.priority)[0]?.area || "general";
  const reason = otturnNonCommandReason(message);
  const mixed = otturnMixedCommands(message);
  const matchedAction = actions.find(([, pattern]) => pattern.test(q))?.[0] || "consultar";
  // Preserve descriptive action only for procedural guidance. Read questions
  // must not suggest a write, even when they mention its verb.
  const action = mixed || reason === "negative" || reason === "hypothetical" ? "ayuda"
    : reason === "query" && !["consultar","listar","resumir"].includes(matchedAction) ? "consultar" : matchedAction;
  return { area, action };
}

const panelGuides = {
  agenda: "Podés revisar los horarios desde Agenda en el panel.",
  turnos: "Podés revisar y gestionar los turnos desde Agenda en el panel.",
  servicios: "Entrá a Servicios en el panel para revisar el catálogo, los precios y las duraciones.",
  extras: "Revisá los adicionales desde la sección de servicios del panel.",
  equipo: "La gestión de integrantes y sucursales está en Equipo en el panel.",
  clientes: "Desde Clientes podés revisar las fichas y los datos de tus clientes.",
  promociones: "Revisá Promociones en el panel para gestionar la vigencia y el estado de cada promoción.",
  productos: "Revisá Productos en el panel para administrar el catálogo y el stock.",
  finanzas: "Desde Finanzas podés revisar ingresos, gastos y cierres de caja.",
  pagos: "Revisá Pagos en el panel para ver las opciones de cobro y señas del negocio.",
  membresias: "Revisá Membresías en el panel para gestionar membresías y canjes.",
  perfil: "Revisá Perfil y las opciones de apariencia del panel para editar la presentación del negocio.",
  ajustes: "Revisá los ajustes del panel y la agenda para consultar la configuración disponible.",
  analisis: "Revisá Análisis en el panel para consultar los indicadores disponibles.",
  notificaciones: "Revisá la configuración de notificaciones del panel y los permisos del dispositivo.",
  cuenta: "Revisá Cuenta o Planes en el panel para consultar las opciones disponibles."
};

const actionGuides = {
  turnos: {
    reprogramar: "Desde Agenda, buscá el turno y revisá la opción de reprogramación. Elegí la nueva fecha y hora según la disponibilidad.",
    cancelar: "Abrí el turno en Agenda y revisá la opción de cancelación antes de confirmar.",
    listar: "Abrí Agenda y elegí la fecha para ver los turnos correspondientes."
  },
  servicios: {
    crear: "En Servicios, agregá el nombre, el precio y la duración del nuevo servicio.",
    editar: "En Servicios, abrí el servicio que querés editar y revisá su precio y duración antes de guardar."
  },
  extras: {
    crear: "Revisá los adicionales del servicio en el panel para agregar un extra.",
    editar: "Abrí el servicio y revisá sus adicionales para editar el extra correspondiente."
  },
  equipo: {
    crear: "Desde Equipo, revisá las opciones para incorporar integrantes o sucursales según tu plan.",
    editar: "En Equipo, abrí el integrante o la sucursal que querés revisar y comprobá los cambios antes de guardar."
  },
  promociones: {
    pausar: "En Promociones, buscá la promoción y revisá la opción para pausarla.",
    activar: "En Promociones, revisá la vigencia de la promoción antes de activarla.",
    crear: "Desde Promociones, revisá las opciones para crear una promoción y definir su vigencia."
  },
  productos: {
    crear: "Desde Productos, revisá las opciones para agregar un producto y configurar su stock.",
    editar: "En Productos, abrí el producto y revisá el stock o los datos que querés modificar."
  },
  finanzas: {
    crear: "Desde Finanzas podés registrar gastos. Revisá el importe y la fecha antes de guardar.",
    resumir: "En Finanzas, revisá los ingresos, gastos y cierres del período que te interesa."
  },
  pagos: {
    configurar: "Revisá Pagos en el panel para consultar las opciones de cobro y vinculación disponibles.",
    resumir: "En Pagos podés revisar la configuración de cobros y señas del negocio."
  },
  membresias: {
    listar: "Desde Membresías, revisá las membresías y los canjes disponibles."
  },
  notificaciones: {
    configurar: "Revisá Notificaciones en el panel y los permisos de notificaciones del dispositivo."
  }
};

export function findPanelGuidance(message) {
  const q = normalizeOtturnQuestion(message);
  // Only answer navigation questions locally. Direct requests stay in the normal flow.
  if (!/^(?:como (?:hago para|puedo|se hace para|se|funciona|gestiono|administro|cambio|actualizo|edito|agrego|creo|pauso|activo|cancelo|registro|consulto|veo|listo|muevo|reprogramo|configuro|busco|encuentro|ubico|entro|accedo|crear|agregar|cambiar|editar|pausar|activar|cancelar|registrar|consultar|reprogramar|configurar)|donde (?:puedo|se|esta|estan|encuentro|veo)|en que (?:parte|seccion))\b/.test(q)) return null;
  const { area, action } = inferPanelRequest(q);
  if (action === "ayuda" || !panelGuides[area]) return null;
  if (/\b(?:cuanto|cuantos|cuantas|hoy|manana|ayer|ahora|este mes|esta semana)\b/.test(q)) return null;
  return { area, action, reply: actionGuides[area]?.[action] || panelGuides[area] };
}
