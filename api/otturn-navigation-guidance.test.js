import test from "node:test";
import assert from "node:assert/strict";
import { findPanelGuidance } from "./otturn-language.js";
import { understandRemote } from "./otturn-bridge.js";

test("preguntas indirectas sobre el panel reciben ayuda local concreta", async () => {
  for (const [message, area, detail] of [
    ["¿Cómo busco un cliente?", "clientes", /fichas/i],
    ["Necesito ubicar los clientes", "clientes", /clientes/i],
    ["Me mostras dónde veo los gastos", "finanzas", /finanzas/i],
    ["¿Cómo editar un servicio?", "servicios", /servicios/i],
    ["¿Cómo reprogramar un turno?", "turnos", /agenda/i],
    ["¿Dónde puedo ver las promociones?", "promociones", /promociones/i]
  ]) {
    const guidance = findPanelGuidance(message);
    assert.equal(guidance?.area, area, message);
    assert.match(guidance.reply, detail, message);
    const answer = await understandRemote(message, {});
    assert.equal(answer.intent, "help", message);
  }
});

test("las consultas de datos y los cambios no se convierten en ayuda de navegación", () => {
  for (const message of ["Cuántos clientes tengo hoy", "Cambiá el precio del servicio", "Cómo van mis ingresos hoy"])
    assert.equal(findPanelGuidance(message), null, message);
});
