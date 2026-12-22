import { normalizeOtturnLanguage } from "./otturn-language.js";

// Optional UI hints. The chat remains usable by clients that only read "understanding".
const helpSuggestions = [
  { label: "Consultar una seña", message: "¿Cuánto es la seña de un servicio?" },
  { label: "Buscar un turno", message: "¿Cómo busco los turnos de un cliente?" },
  { label: "Ver servicios", message: "¿Cómo veo mis servicios?" }
];

const areaSuggestions = {
  turnos: ["¿Cómo busco los turnos de un cliente?", "¿Cómo reprogramo un turno?"],
  servicios: ["¿Cómo cambio el precio de un servicio?", "¿Cómo cambio la duración de un servicio?"],
  pagos: ["¿Cómo consulto la seña?", "¿Cómo conecto Mercado Pago?"],
  equipo: ["¿Cómo agrego un empleado?", "¿Cómo administro sucursales?"],
  finanzas: ["¿Cómo registro gastos?", "¿Cómo cierro caja?"],
  promociones: ["¿Cómo funcionan las promociones?", "¿Dónde gestiono las promociones?"],
  productos: ["¿Dónde veo el inventario?", "¿Cómo administro productos?"],
  membresias: ["¿Cómo gestiono membresías?", "¿Dónde veo los canjes?"]
};

export function requestedServiceEdit(message) {
  const q = normalizeOtturnLanguage(message);
  if (/^(?:como|donde|que|si|no)\b/.test(q) || /\b(?:producto|promocion|promo|membresia|extra)\b/.test(q) ||
      !/\b(?:cambia\w*|actualiz\w*|modific\w*|edita\w*|pone\w*|subi\w*|baja\w*|quiero cambiar)\b/.test(q)) return null;
  if (/\b(?:precio|valor|costo)\b/.test(q) && !/\b(?:duracion|minutos)\b/.test(q)) return "precio";
  if (/\b(?:duracion|minutos)\b/.test(q) && !/\b(?:precio|valor|costo)\b/.test(q)) return "duracion";
  return null;
}

export function serviceEditPresentation(field, message, services) {
  const q = normalizeOtturnLanguage(message);
  const options = services.filter(s => typeof s.id === "string" && typeof s.nombre === "string" && s.nombre.trim())
    .slice(0, 100).map(s => ({ label: s.nombre.slice(0, 100), value: s.id }));
  const matches = options.filter(s => q.includes(normalizeOtturnLanguage(s.label)));
  return { type: "service_edit", field, label: field === "precio" ? "Nuevo precio" : "Nueva duración",
    options, selected: matches.length === 1 ? matches[0].value : null };
}

export function buildOtturnPresentation(understanding = {}, context = {}, services = []) {
  const intent = understanding.intent;
  if ((intent === "deposit" && !understanding.service && /servicio/i.test(understanding.reply || "")) ||
      (intent === "booking" && !understanding.service && !context.service)) {
    const options = services.filter(s => typeof s.nombre === "string" && s.nombre.trim())
      .slice(0, 50).map(s => ({
        label: s.nombre.slice(0, 100),
        value: s.nombre.slice(0, 100)
      }));
    if (options.length) return {
      type: "select", field: "service", label: "Elegí un servicio", options,
      purpose: intent === "deposit" ? "deposit" : "booking"
    };
  }
  if (intent === "booking") {
    if (!understanding.client && !context.client) return { type: "text", field: "client", label: "Nombre del cliente" };
    if (!understanding.date && !context.date) return { type: "date", field: "date", label: "Elegí una fecha" };
    if (!understanding.time && !context.time) return { type: "time", field: "time", label: "Elegí un horario" };
    return { type: "panel", label: "Abrir agenda", section: "agenda" };
  }
  if (["greeting", "help", "clarify", "other"].includes(intent)) {
    const questions = areaSuggestions[understanding.area];
    return { type: "suggestions", options: questions
      ? questions.map(message => ({ label: message.replace(/[¿?]/g, ""), message }))
      : helpSuggestions };
  }
  return null;
}
