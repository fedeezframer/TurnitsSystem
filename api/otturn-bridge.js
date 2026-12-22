import { findOtturnFaq } from "./otturn-knowledge.js";

const DEFAULT_MODEL = "@cf/meta/llama-3.1-8b-instruct-fp8-fast";
const INTENTS = new Set(["greeting", "booking", "cancel", "confirm", "deposit", "help", "other", "clarify", "unsupported"]);
const PANEL_AREAS = new Set(["agenda", "turnos", "servicios", "extras", "equipo", "promociones", "productos", "finanzas", "pagos", "membresias", "perfil", "ajustes", "analisis", "notificaciones", "cuenta", "general"]);
const PANEL_ACTIONS = new Set(["consultar", "listar", "crear", "editar", "eliminar", "activar", "pausar", "reservar", "reprogramar", "cancelar", "confirmar", "configurar", "resumir", "ayuda"]);

function cloudflareConfig() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!account || !/^[a-z0-9]{32}$/i.test(account) || !token) throw new Error("Workers AI not configured");
  const model = process.env.OTTURN_AI_MODEL?.trim() || DEFAULT_MODEL;
  if (!/^@[a-z0-9-]+\/[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(model)) throw new Error("Invalid Workers AI model");
  return { account, token, model };
}

async function runModel(messages) {
  const { account, token, model } = cloudflareConfig();
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages, max_tokens: 240, temperature: 0.1 })
  });
  if (!response.ok) throw new Error("Workers AI unavailable");
  const payload = await response.json();
  const text = payload?.result?.response;
  if (typeof text !== "string" || text.length > 12000) throw new Error("Invalid Workers AI response");
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new Error("Workers AI did not return JSON");
  return JSON.parse(json);
}

function normalizeUnderstanding(value) {
  if (!value || !INTENTS.has(value.intent)) throw new Error("Invalid response");
  const result = { intent: value.intent };
  result.area = PANEL_AREAS.has(value.area) ? value.area : null;
  result.action = PANEL_ACTIONS.has(value.action) ? value.action : null;
  result.target = typeof value.target === "string" ? value.target.slice(0, 120) : null;
  for (const key of ["client", "service", "date", "time", "payment", "reply"]) {
    result[key] = typeof value[key] === "string"
      ? value[key].slice(0, key === "reply" ? 1000 : 100)
      : null;
  }
  return result;
}

function inferPanelRequest(message) {
  const q = String(message || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const areas = [
    ["pagos", /sena|anticipo|adelanto|mercado pago|cobro|pago|transferencia|efectivo/],
    ["turnos", /turno|reserva|agenda|reprogram|cancelar|cancelacion/],
    ["servicios", /servicio|catalogo/], ["extras", /extra|adicional/],
    ["equipo", /equipo|empleado|profesional|sucursal|colaborador/],
    ["promociones", /promocion|promo|descuento/], ["productos", /producto|stock|inventario/],
    ["finanzas", /finanza|gasto|ingreso|balance|caja|cierre de caja/],
    ["membresias", /membresia|canje|ticket/], ["perfil", /logo|color|tema|pagina publica|perfil/],
    ["notificaciones", /notificacion|aviso/], ["cuenta", /contrasena|suscripcion|plan|cuenta/],
    ["analisis", /analisis|estadistica|rendimiento|reporte/], ["ajustes", /configuracion|ajuste|horario|jornada/],
  ];
  const area = areas.find(([, pattern]) => pattern.test(q))?.[0] || "general";
  let action = "consultar";
  if (/\b(?:crea|crear|agrega|agregar|registra|registrar|reserva|reservar|publica|publicar)\b/.test(q)) action = "crear";
  else if (/\b(?:borra|borrar|elimina|eliminar|quita|quitar)\b/.test(q)) action = "eliminar";
  else if (/\b(?:pausa|pausar|desactiva|desactivar)\b/.test(q)) action = "pausar";
  else if (/\b(?:activa|activar|reanuda|reanudar)\b/.test(q)) action = "activar";
  else if (/\b(?:cambia|cambiar|edita|editar|actualiza|actualizar|modifica|modificar|ajusta|ajustar)\b/.test(q)) action = "editar";
  else if (/\b(?:mueve|mover|reprograma|reprogramar)\b/.test(q)) action = "reprogramar";
  else if (/\b(?:cancela|cancelar)\b/.test(q)) action = "cancelar";
  else if (/\b(?:cuanto|cuantos|cuantas|cual es|como esta|resumen|balance|rendimiento)\b/.test(q)) action = "resumir";
  else if (/\b(?:lista|listar|mostrame|mostrar|ver)\b/.test(q)) action = "listar";
  return { area, action };
}

// Keep the server's proposal confirmation and range checks authoritative.
export async function interpretRemote(message, services) {
  const intent = await runModel([
    {
      role: "system",
      content: [
        "Interpretá el objetivo de la instrucción del titular, aunque use sinónimos, errores menores, frases coloquiales u orden distinto.",
        "Separá intención, entidad y datos: no confundas preguntar por un dato con pedir que se cambie.",
        "Respondé solo JSON con kind: answer, list, read, propose o clarify.",
        "Para list, el titular pide ver o enumerar servicios; para read, consultar un dato actual de un servicio.",
        "Para propose, solo cuando pide explícitamente cambiar un precio o duración, usá id, field (precio o duracion) y value entero.",
        "Reconocé verbos de cambio equivalentes como cambiar, actualizar, subir, bajar, ajustar, dejar y poner, pero exigí que el campo y el valor sean claros.",
        "Si falta el servicio, hay varios servicios posibles, falta el valor, la frase es una pregunta general, o no queda claro si pide consultar o cambiar, usá clarify.",
        "No interpretes deseos hipotéticos, ejemplos, negaciones ni pedidos de explicación como una orden de cambio.",
        "Solo asociá servicios cuyos id y nombre aparecen en el catálogo entregado; el nombre debe corresponder sin ambigüedad.",
        "No inventes datos, precios, servicios ni acciones. No afirmes haber realizado ninguna acción.",
        "No confirmes ni ejecutes cambios; el servidor siempre solicita confirmación al titular."
      ].join(" ")
    },
    { role: "user", content: JSON.stringify({
      message,
      services: services.map(({ id, nombre }) => ({ id, nombre }))
    }) }
  ]);
  if (!intent || !["answer", "list", "read", "propose", "clarify"].includes(intent.kind)) return { kind: "clarify" };
  if (intent.kind === "answer") return typeof intent.answer === "string" ? { kind: "answer", answer: intent.answer.slice(0, 1500) } : { kind: "clarify" };
  if (intent.kind === "list" || intent.kind === "clarify") return { kind: intent.kind };
  if (!services.some(service => service.id === intent.id)) return { kind: "clarify" };
  if (intent.kind === "read") return { kind: "read", id: intent.id };
  if (!["precio", "duracion"].includes(intent.field) || !Number.isSafeInteger(intent.value) ||
      (intent.field === "precio" ? intent.value < 2500 || intent.value > 1000000000 : intent.value < 1 || intent.value > 1440)) return { kind: "clarify" };
  return { kind: "propose", id: intent.id, field: intent.field, value: intent.value };
}

export async function understandRemote(message, context) {
  const inferred = inferPanelRequest(message);
  const faq = findOtturnFaq(message);
  if (faq) return { intent: faq.supported ? "help" : "unsupported", ...inferred, target: null, client: null, service: null, date: null, time: null, payment: null, reply: faq.answer };

  const understanding = await runModel([
    {
      role: "system",
      content: [
        "Sos Otturn, asistente del panel de Turnits para el titular del negocio.",
        "Interpretá qué intenta hacer el titular aunque escriba de forma coloquial, con sinónimos, errores menores o frases incompletas.",
        "Respondé solo JSON válido con intent: greeting, booking, cancel, confirm, deposit, help, other, clarify o unsupported.",
        "Incluí area y action cuando se puedan identificar. area puede ser agenda, turnos, servicios, extras, equipo, promociones, productos, finanzas, pagos, membresias, perfil, ajustes, analisis, notificaciones, cuenta o general. action puede ser consultar, listar, crear, editar, eliminar, activar, pausar, reservar, reprogramar, cancelar, confirmar, configurar, resumir o ayuda. target es el nombre concreto del elemento si aparece.",
        "No confundas preguntar cómo se hace algo con pedir que lo hagas. No conviertas una pregunta en una operación ni una intención en una confirmación.",
        "Distingí las consultas de saldo, ingresos, gastos y cierres en finanzas; cobros, señas y Mercado Pago en pagos; agenda, turnos, reservas y reprogramaciones en turnos; catálogo y extras en servicios; integrantes y sucursales en equipo; descuentos y vigencia en promociones; productos y stock en productos; membresías y canjes en membresias; imagen, colores y perfil en perfil o ajustes.",
        "Usá deposit cuando el titular consulte por seña, anticipo, adelanto o porcentaje de cobro; extraé service si lo menciona.",
        "Extraé client, service, date, time, payment y reply cuando correspondan; los campos desconocidos deben ser null.",
        "Diferenciá consultar, crear, reprogramar, cancelar y confirmar; no conviertas una consulta o un ejemplo hipotético en una orden.",
        "Reconocé una reprogramación como pedido de mover o cambiar un turno existente; una reserva nueva es booking solo si es explícita.",
        "Si el pedido es ambiguo, faltan datos indispensables o no se distingue la acción, usá clarify; pedí únicamente la aclaración necesaria y no sugieras datos inventados.",
        "Si el titular pide una operación que esta ruta no puede ejecutar, explicá brevemente el límite en reply; no la presentes como realizada.",
        "No afirmes que creaste, cancelaste, cobraste o modificaste algo: esta ruta solo interpreta el mensaje.",
        "No inventes políticas, precios de planes, disponibilidad ni pasos de producto. Si no sabés, usá unsupported.",
        "Respondé en español rioplatense, breve y claro."
      ].join(" ")
    },
    { role: "user", content: JSON.stringify({ message, context }) }
  ]);
  return normalizeUnderstanding({ area: inferred.area, action: inferred.action, ...understanding });
}

export { DEFAULT_MODEL };
