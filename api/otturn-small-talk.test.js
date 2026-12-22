import test from "node:test";
import assert from "node:assert/strict";
import { readSmallTalk } from "./otturn.js";

test("saludos coloquiales mantienen la misma voz de Otturn", () => {
  for (const message of ["¿Cómo andás?", "q onda", "Qué onda", "Todo bien", "Cómo va",
    "Qué contás", "Hola, ¿cómo estás?", "Buenas, ¿qué tal?", "Hola Otturn, q onda"]) {
    assert.deepEqual(readSmallTalk(message), { intent: "greeting", reply: "¡Todo bien! ¿En qué te ayudo?" }, message);
  }
  assert.equal(readSmallTalk("Qué onda con mis turnos"), null);
  assert.equal(readSmallTalk("Cómo va la promoción"), null);
});
