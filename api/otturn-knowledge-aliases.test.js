import test from "node:test";
import assert from "node:assert/strict";
import { findOtturnFaq } from "./otturn-knowledge.js";

test("variantes de preguntas del panel usan la guía local", () => {
  const cases = [
    ["¿Cómo doy de alta un servicio?", "como agrego un servicio"],
    ["¿Dónde edito el precio del servicio?", "como cambio el precio de un servicio"],
    ["¿Cómo actualizo la duración de un servicio?", "como cambio la duracion de un servicio"],
    ["¿Dónde veo los turnos de un cliente?", "como busco los turnos de un cliente"],
    ["¿Cómo muevo un turno?", "como reprogramo un turno"],
    ["¿Cómo cancelo un turno?", "como cancelo una reserva"],
    ["¿Dónde consulto el anticipo?", null],
    ["¿Cómo consulto el anticipo?", "como consulto la sena"],
    ["¿Cómo incorporo un profesional?", "como agrego un empleado"],
    ["¿Dónde gestiono las sucursales?", "como administro sucursales"],
    ["¿Cómo gestiono las promociones?", "como funcionan las promociones"],
    ["¿Dónde veo el inventario?", "puedo vender productos"],
    ["¿Cómo anoto los gastos?", "como registro gastos"],
    ["¿Cómo hago un cierre de caja?", "como cierro caja"],
    ["¿Cómo manejo las membresías?", "como gestiono membresias"],
    ["¿Cómo actualizo mi logo?", "como cambio mi logo"],
    ["¿Cómo vinculo Mercado Pago?", "como conecto mercado pago"]
  ];
  for (const [question, expected] of cases) {
    if (expected) assert.equal(findOtturnFaq(question)?.question, expected, question);
  }
});
