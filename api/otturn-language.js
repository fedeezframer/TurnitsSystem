// Spanish panel vocabulary. These labels describe requests, never execute them.
export function normalizeOtturnLanguage(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(?:q|dnd|xq|pq)\b/g, word => ({ q: "que", dnd: "donde", xq: "por que", pq: "por que" })[word])
    .replace(/\s+/g, " ").trim();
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
  ["turnos", /\b(?:turnos?|turnitos?|reservas?|reservitas?|reservar|citas?|agenda|agendamiento|ausencias?|asistencia|reprogramaciones?)\b/],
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
  ["editar", /\b(?:cambi\w*|modific\w*|actualiz\w*|edit\w*|ajust\w*|sub(?:i|ir|ile|ime)|baj(?:a|ar|ale|ame)|pon(?:e|er|ele|eme)?|dej(?:a|ar|ale|ame))\b/],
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
  // Explicit negation and hypothetical wording are requests for clarification.
  const uncertain = /\b(?:no (?:me |lo |la )?(?:quiero|necesito|cambies|borres|elimines|canceles|agregues|pauses|reprogrames|muevas)|si (?:yo |quisiera |quisieramos |quiero |cambio |cambiara |cambiase |cambiamos |borro |cancelo |creo ))\b/.test(q);
  const action = uncertain ? "ayuda" : actions.find(([, pattern]) => pattern.test(q))?.[0] || "consultar";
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
