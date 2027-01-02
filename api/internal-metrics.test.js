import test from "node:test";
import assert from "node:assert/strict";
import { loadInternalMetrics } from "./internal-metrics.js";
import { loadInternalBusinessScope, scopedQuery } from "./internal-business-scope.js";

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
      { slug: "barberia", consumidor_id: "c1", estado: "confirmado", fecha: "2026-12-03",
        pago_estado: "aprobado", monto_pagado: 2000, metodo_pago: "mercadopago", fecha_pago: "2026-12-03T05:00:00Z",
        payment_id: "booking-1", comision_plataforma: 300 },
      { slug: "otro", consumidor_id: "c2", estado: "cancelado", fecha: "2026-12-03" },
      { slug: "barberia", estado: "confirmado", fecha: "2026-12-04" },
    ],
    consumidores: [{ id: "c1", activo: true }, { id: "c2", activo: true }],
    usuarios: [{ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", slug: "barberia" }, { id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", slug: "otro" }, { id: "cccccccc-cccc-cccc-cccc-cccccccccccc", slug: "nuevo-real" }],
    creditos_manuales_compras: [
      { usuario_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", importe: 700, acreditado_at: "2026-12-03T05:00:00Z", revocado_at: null },
      { importe: 800, acreditado_at: "2026-12-03T05:00:00Z", revocado_at: "2026-12-03T06:00:00Z" },
    ],
    turnits_comision_cobros: [{ slug: "otro", importe: 100, estado: "pagada", paid_at: "2026-12-03T05:00:00Z" }],
  };
  const db = { async rpc() { return { data: { incluidos: 10, adicionales: 2 } }; }, from(name) {
    let data = tables[name];
    return {
      select() { return this; },
      order() { return this; },
      gte(key, value) { data = data.filter(row => Date.parse(row[key]) >= Date.parse(value)); return this; },
      lte(key, value) { data = data.filter(row => Date.parse(row[key]) <= Date.parse(value)); return this; },
      gt(key, value) { data = data.filter(row => row[key] > value); return this; },
      is(key, value) { return this.eq(key, value); },
      in(key, values) { data = data.filter(row => values.includes(row[key])); return this; },
      eq(key, value) { data = data.filter(row => row[key] === value); return this; },
      neq(key, value) { data = data.filter(row => row[key] !== value); return this; },
      range(low, high) { return { data: data.slice(low, high + 1) }; },
      then(resolve) { resolve({ data }); },
    };
  } };
  const result = await loadInternalMetrics(db, 0, new Date("2026-12-03T12:00:00Z"),
    async ({ payment_id }) => payment_id === "3" ? { importe: 500, plan: "basico" } : null);
  assert.equal(result.revenue, 3500);
  assert.equal(result.manual, 1500);
  assert.equal(result.automatic, 2000);
  assert.equal(result.totalPayments, 3);
  assert.equal(result.unmatched, 1);
  assert.equal(result.daily.find(day => day.date === "2026-12-02").revenue, 1000);
  assert.equal(result.daily.find(day => day.date === "2026-12-03").revenue, 2500);
  assert.equal(result.activeBusinesses, 1);
  assert.equal(result.firstBookingBusinesses, 1);
  assert.equal(result.activeBusinessesLast7, 1);
  assert.equal(result.payingBusinesses, 2);
  assert.equal(result.activeCustomers, 1);
  assert.equal(result.business.barberia.revenue, 3000);
  assert.equal(result.first, "2026-12-01");
  assert.equal(result.business.barberia.bookings, 1);
  assert.equal(result.business.barberia.collected, 2000);
  assert.equal(result.business.otro.credits, 12);
  assert.equal(result.creditRevenue, 700);
  assert.equal(result.commissionRevenue, 400);
  assert.equal(result.platformRevenue, 4600);
  assert.equal(result.customers.find(customer => customer.id === "c2").bookings, 0);
  const scope = await loadInternalBusinessScope(db, false, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  assert.equal(scope.testCount, 1);
  const { data: visible } = await scopedQuery(db.from("usuarios").select("id,slug"), scope, "id");
  assert.deepEqual(visible.map(row=>row.slug), ["barberia", "nuevo-real"]);
  const scoped = await loadInternalMetrics(db, 0, new Date("2026-12-03T12:00:00Z"), async () => null, undefined, scope);
  assert.equal(scoped.testBusinessesExcluded, 1);
  assert.equal(scoped.revenue, 3000);
  assert.equal(scoped.creditRevenue, 0);
  assert.equal(scoped.commissionRevenue, 300);
  assert.equal(scoped.platformRevenue, 3300);
  assert.equal(scoped.bookings, 1);
  assert.equal(scoped.unmatched, 0);
  assert.equal(scoped.payingBusinesses, 1);
  assert.equal(scoped.activeBusinesses, 1);
  assert.equal(Object.hasOwn(scoped.business,"otro"), false);
  assert.equal(Object.hasOwn(scoped.business,"nuevo-real"), true);
  assert(scoped.recent.every(p => p.slug !== "otro"));
  const all = await loadInternalBusinessScope(db, true, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  const restored = await loadInternalMetrics(db, 0, new Date("2026-12-03T12:00:00Z"),
    async ({ payment_id }) => payment_id === "3" ? { importe: 500, plan: "basico" } : null, undefined, all);
  assert.equal(restored.platformRevenue, result.platformRevenue);
  assert.equal(restored.testBusinessesExcluded, 0);
  assert.equal(restored.business.otro.credits, 12);
  await assert.rejects(loadInternalBusinessScope(db, false, "not-a-uuid"));
});
