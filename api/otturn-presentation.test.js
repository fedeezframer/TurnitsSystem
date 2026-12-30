import test from "node:test";
import assert from "node:assert/strict";
import { buildOtturnPresentation, requestedServiceEdit, serviceEditPresentation } from "./otturn-presentation.js";

test("ofrece servicios reales para una consulta de seña ambigua", () => {
  const p = buildOtturnPresentation({ intent: "deposit", reply: "¿De qué servicio querés consultar la seña?" }, {},
    [{ id: "1", nombre: "Corte" }, { id: "2", nombre: "Color" }]);
  assert.equal(p.type, "select");
  assert.equal(p.purpose, "deposit");
  assert.deepEqual(p.options.map(o => o.value), ["Corte", "Color"]);
  assert.equal(buildOtturnPresentation({ intent: "deposit", service: "Corte", reply: "Seña del 30%" }), null);
});

test("la reserva solicita los datos faltantes en orden", () => {
  const u = { intent: "booking" };
  const services = [{ nombre: "Corte" }];
  assert.equal(buildOtturnPresentation(u, {}, services).field, "service");
  assert.equal(buildOtturnPresentation(u, { service: "Corte" }, services).field, "client");
  assert.equal(buildOtturnPresentation(u, { service: "Corte", client: "Ana" }, services).type, "date");
  assert.equal(buildOtturnPresentation(u, { service: "Corte", client: "Ana", date: "2099-01-01" }, services).type, "time");
  assert.equal(buildOtturnPresentation(u, { service: "Corte", client: "Ana", date: "2099-01-01", time: "10:00" }).type, "panel");
});

test("las preguntas ofrecen sugerencias del área", () => {
  const p = buildOtturnPresentation({ intent: "help", area: "finanzas" });
  assert.equal(p.type, "suggestions");
  assert.ok(p.options.every(o => /gastos|caja/.test(o.message)));
});

test("solo los pedidos explícitos preparan el editor", () => {
  for (const q of ["Cambiá el precio de corte", "Quiero cambiar el valor del servicio"])
    assert.equal(requestedServiceEdit(q), "precio", q);
  assert.equal(requestedServiceEdit("Editá la duración del servicio"), "duracion");
  for (const q of ["Cómo cambio el precio del servicio", "No cambies el precio", "Cambiá el precio del producto"])
    assert.equal(requestedServiceEdit(q), null, q);
  const p = serviceEditPresentation("precio", "Cambiá el precio de corte", [{ id: "s1", nombre: "Corte" }]);
  assert.equal(p.selected, "s1");
  assert.equal(p.type, "service_edit");
});
