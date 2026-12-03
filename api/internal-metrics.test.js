import test from "node:test";
import assert from "node:assert/strict";
import { loadInternalMetrics } from "./internal-metrics.js";

test("internal metrics use the accreditation ledger and local calendar", async () => {
  const tables = {
    renovaciones_procesadas: [
      { payment_id: "1", slug: "barberia", created_at: "2026-12-03T01:00:00Z" },
      { payment_id: "2", slug: "barberia", created_at: "2026-12-03T04:00:00Z" },
      { payment_id: "3", slug: "otro", created_at: "2026-12-03T05:00:00Z" },
      { payment_id: "4", slug: "otro", created_at: "2026-12-03T06:00:00Z" },
      { payment_id: "5", slug: "otro", created_at: "2026-11-25T00:00:00Z" },
    ],
    compras_planes: [{ payment_id: "1", importe: 1000, plan: "basico", estado: "approved" }],
    renovaciones_automaticas_cuotas: [
      { payment_id: "1", suscripcion: { importe: 1000, plan: "basico" } },
      { payment_id: "2", suscripcion: { importe: "2000", plan: "premium" } },
    ],
    turnos: [
      { slug: "barberia", consumidor_id: "c1", estado: "confirmado", created_at: "2026-12-03T05:00:00Z" },
      { slug: "otro", consumidor_id: "c2", estado: "cancelado", created_at: "2026-12-03T05:00:00Z" },
    ],
    consumidores: [{ id: "c1", activo: true }, { id: "c2", activo: true }],
  };
  const db = { from(name) {
    let data = tables[name];
    return {
      select() { return this; },
      order() { return this; },
      gte(key, value) { data = data.filter(row => Date.parse(row[key]) >= Date.parse(value)); return this; },
      in(key, values) { data = data.filter(row => values.includes(row[key])); return this; },
      eq(key, value) { data = data.filter(row => row[key] === value); return this; },
      neq(key, value) { data = data.filter(row => row[key] !== value); return this; },
      range(low, high) { return { data: data.slice(low, high + 1) }; },
      then(resolve) { resolve({ data }); },
    };
  } };
  const result = await loadInternalMetrics(db, 7, new Date("2026-12-03T12:00:00Z"),
    async ({ payment_id }) => payment_id === "3" ? { importe: 500, plan: "basico" } : null);
  assert.equal(result.revenue, 3500);
  assert.equal(result.manual, 1500);
  assert.equal(result.automatic, 2000);
  assert.equal(result.totalPayments, 3);
  assert.equal(result.unmatched, 1);
  assert.equal(result.daily.find(day => day.date === "2026-12-02").revenue, 1000);
  assert.equal(result.daily.find(day => day.date === "2026-12-03").revenue, 2500);
  assert.equal(result.activeBusinesses, 1);
  assert.equal(result.payingBusinesses, 2);
  assert.equal(result.activeCustomers, 1);
  assert.equal(result.business.barberia.revenue, 3000);
  assert.equal(result.customers.find(customer => customer.id === "c2").bookings, 0);
});
