import assert from "node:assert/strict";
import { test } from "node:test";
import { registerBookingAccountMenu } from "./booking-account-menu.js";

test("customer reservation menu distinguishes current and pending bookings and preserves management", async () => {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const fixture = [
    { id: "confirmed", fecha: tomorrow, estado: "confirmado" },
    { id: "pending", fecha: tomorrow, estado: "pendiente" },
    { id: "old-pending", fecha: yesterday, estado: "pendiente" },
    { id: "cancelled", fecha: tomorrow, estado: "cancelado" },
    { id: "completed", fecha: yesterday, estado: "completado" },
  ].map(row => ({ ...row, slug: "demo", hora: "12:00:00", servicio_id: "s", servicio_nombre: "Corte", gestion_token: "test-token" }));
  const routes = new Map();
  const app = { get: (path, ...handlers) => routes.set(path, handlers.at(-1)), patch() {} };
  const queries = [];
  const supabase = { from(table) {
    const data = table === "turnos" ? fixture : table === "servicios" ? [{ id: "s", slug: "demo", descripcion: "" }] : table === "usuarios" ? [{ slug: "demo", business_name: "Demo" }] : [];
    const query = {
      select() { return this; }, eq(...args) { queries.push([table, ...args]); return this; },
      or() { return this; }, order() { return this; }, range() { return this; }, in() { return this; },
      then(resolve, reject) { return Promise.resolve({ data }).then(resolve, reject); },
    };
    return query;
  }};
  registerBookingAccountMenu({ app, supabase, auth() {}, limiterRead() {}, limiterAuth() {},
    cleanSlug: value => value, rescheduleUrl: (id, _token, slug) => `/reprogramar?turno_id=${id}&slug=${slug}`,
    validPhone: () => true });
  let result;
  const response = { set() {}, status() { return this; }, json(value) { result = value; } };
  await routes.get("/browse/mi-cuenta/turnos")({ query: {}, consumer: { id: "consumer-1" } }, response);
  assert.equal(result.success, true);
  const rows = Object.fromEntries(result.reservas.map(row => [row.id, row]));
  assert.equal(rows.confirmed.actual, true);
  assert.equal(rows.confirmed.pendiente_confirmacion, false);
  assert.equal(rows.pending.actual, false);
  assert.equal(rows.pending.pendiente_confirmacion, true);
  assert.match(rows.pending.reprogramar, /turno_id=pending/);
  for (const key of ["old-pending", "cancelled", "completed"]) {
    assert.equal(rows[key].actual, false);
    assert.equal(rows[key].pendiente_confirmacion, false);
    assert.equal(rows[key].reprogramar, null);
  }
  assert.ok(queries.some(([table, column, value]) => table === "turnos" && column === "consumidor_id" && value === "consumer-1"));
});
