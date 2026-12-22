import test from "node:test";
import assert from "node:assert/strict";
import { inferPanelRequest, findPanelGuidance } from "./otturn-language.js";
import { findOtturnFaq } from "./otturn-knowledge.js";
import { understandRemote } from "./otturn-bridge.js";

const requests = [
  ["Mostrame la agenda", "turnos", "listar"],
  ["Moveme el turno de Ana", "turnos", "reprogramar"],
  ["Pasá la reserva para el viernes", "turnos", "reprogramar"],
  ["Anulá la cita de mañana", "turnos", "cancelar"],
  ["Confirmame el turno", "turnos", "confirmar"],
  ["Sacame un turno", "turnos", "reservar"],
  ["Agendá una cita", "turnos", "reservar"],
  ["Cuántos turnos tengo", "turnos", "resumir"],
  ["Agregá un servicio", "servicios", "crear"],
  ["Dame de alta una prestación", "servicios", "crear"],
  ["Cambiame el precio del servicio", "servicios", "editar"],
  ["Subí la duración del servicio", "servicios", "editar"],
  ["Poné el precio del servicio", "servicios", "editar"],
  ["Enumerá los servicios", "servicios", "listar"],
  ["Quitá el adicional", "extras", "eliminar"],
  ["Sumá un extra", "extras", "crear"],
  ["Incorporá un profesional", "equipo", "crear"],
  ["Editá la sucursal", "equipo", "editar"],
  ["Pausá la promo", "promociones", "pausar"],
  ["Reactivá la promoción", "promociones", "activar"],
  ["Publicá un descuento", "promociones", "crear"],
  ["Cargá un producto", "productos", "crear"],
  ["Ajustá el stock", "productos", "editar"],
  ["Registrá un gasto", "finanzas", "crear"],
  ["Mostrá el balance de caja", "finanzas", "listar"],
  ["Consultá mis ingresos", "finanzas", "consultar"],
  ["Vinculá Mercado Pago", "pagos", "configurar"],
  ["Cuánto es la seña", "pagos", "resumir"],
  ["Configurá la membresía", "membresias", "configurar"],
  ["Listá los canjes", "membresias", "listar"],
  ["Actualizá mi logo", "perfil", "editar"],
  ["Cambiá el color del perfil", "perfil", "editar"],
  ["Pausá las notificaciones", "notificaciones", "pausar"],
  ["Consultá mi suscripción", "cuenta", "consultar"],
  ["Mostrame las estadísticas", "analisis", "listar"],
  ["Configurá el horario", "ajustes", "configurar"],
  ["No quiero que cambies el precio del servicio", "servicios", "ayuda"],
  ["Si cambiara el precio del servicio", "servicios", "ayuda"]
];

test("clasifica expresiones coloquiales por área y acción", () => {
  const mismatches = requests.map(([message, area, action]) => ({
    message, expected: { area, action }, actual: inferPanelRequest(message)
  })).filter(({ expected, actual }) => expected.area !== actual.area || expected.action !== actual.action);
  assert.deepEqual(mismatches, []);
});

test("las preguntas de navegación responden localmente sin ejecutar acciones", async () => {
  const cases = [
    ["¿Dónde veo los productos?", "productos"],
    ["¿Cómo gestiono los gastos?", "finanzas"],
    ["¿Cómo pauso una promo?", "promociones"],
    ["¿Dónde encuentro las notificaciones?", "notificaciones"],
    ["¿Cómo puedo editar mi perfil?", "perfil"]
  ];
  for (const [message, area] of cases) {
    const result = await understandRemote(message, {});
    assert.equal(result.area, area, message);
    assert.equal(result.intent, "help", message);
    assert.ok(result.reply.length > 20, message);
  }
});

test("variantes indirectas y abreviadas conservan el área y la ayuda", async () => {
  const subjects = [
    ["donde veo los productos", "productos"],
    ["como pauso una promo", "promociones"],
    ["como gestiono los gastos", "finanzas"],
    ["donde encuentro las notificaciones", "notificaciones"],
    ["como puedo editar mi perfil", "perfil"],
    ["como gestiono las membresias", "membresias"],
    ["donde veo los pagos", "pagos"],
    ["como edito los servicios", "servicios"],
    ["donde veo las sucursales", "equipo"],
    ["como consulto las estadisticas", "analisis"],
    ["donde veo la cuenta", "cuenta"]
  ];
  for (const [question, area] of subjects) {
    for (const prefix of ["", "Che, me podés decir ", "Quiero saber ", "Explicame "]) {
      const result = await understandRemote(prefix + question, {});
      assert.equal(result.area, area, prefix + question);
      assert.equal(result.intent, "help", prefix + question);
    }
  }
  assert.equal(findPanelGuidance("dnd veo los productos")?.area, "productos");
  assert.equal(inferPanelRequest("mostrame los turnitos del equipo").area, "turnos");
  assert.equal(inferPanelRequest("pausá la promoción del servicio").area, "promociones");
  assert.equal(inferPanelRequest("mostrame las notificaciones de turnos").area, "notificaciones");
});

test("los pedidos directos y las preguntas sobre datos no se convierten en guía", () => {
  for (const message of [
    "Pausá la promoción de verano", "Cambiá el precio del corte a 5000",
    "No quiero que cambies el precio", "Cuántos turnos tengo hoy",
    "Cómo está mi agenda hoy", "Si cambio el precio del servicio"
  ]) {
    assert.equal(findPanelGuidance(message), null, message);
    assert.equal(findOtturnFaq(message), null, message);
  }
});

test("negaciones e hipótesis piden aclaración", async () => {
  for (const message of [
    "No canceles el turno", "No me cambies el precio del servicio",
    "Si cambio el horario de la agenda, qué pasa", "No pauses la promoción"
  ]) {
    const result = await understandRemote(message, {});
    assert.equal(result.intent, "clarify", message);
    assert.match(result.reply, /consultar|cambio/, message);
  }
});

test("las respuestas de ayuda indican la sección correspondiente", async () => {
  for (const [message, section] of [
    ["Dónde veo los productos", /productos/i],
    ["Cómo pauso una promo", /promociones/i],
    ["Dónde encuentro las notificaciones", /notificaciones/i],
    ["Cómo gestiono los gastos", /finanzas/i],
    ["Cómo puedo editar mi perfil", /perfil/i]
  ]) {
    const result = await understandRemote(message, {});
    assert.match(result.reply, section, message);
    assert.doesNotMatch(result.reply, /ya (?:cambi[eé]|cre[eé]|paus[eé])/i);
  }
  for (const [message, detail] of [
    ["Cómo pauso una promo", /pausarla/i],
    ["Cómo puedo activar una promoción", /vigencia/i],
    ["Cómo reprogramo un turno", /fecha y hora/i]
  ]) {
    const result = await understandRemote(message, {});
    assert.match(result.reply, detail, message);
  }
});
