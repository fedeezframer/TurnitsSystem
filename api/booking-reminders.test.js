import assert from "node:assert/strict";
import test from "node:test";
import { createBookingReminders } from "./booking-reminders.js";

test("reminds confirmed turns four hours before and retries failures without repeating accepted mail", async () => {
  let clock = new Date("2026-12-02T14:29:59Z");
  const base = { slug: "local", nombre: "Ana", fecha: "2026-12-02", hora: "15:30:00", servicio_nombre: "Corte", estado: "confirmado", recordatorio_enviado: false, email: "ana@example.invalid" };
  const turns = [
    { ...base, id: "a", gestion_token: "reschedule-token" },
    { ...base, id: "b" },
    { ...base, id: "c", estado: "cancelado" },
    { ...base, id: "d", estado: "pendiente" },
    { ...base, id: "e", email: null },
    { ...base, id: "f", hora: "11:00:00" },
    { ...base, id: "g", hora: "21:00:00" },
    { ...base, id: "h", fecha: "2026-12-03", hora: "00:30:00" },
  ];
  const sent = [];
  class Query {
    constructor(table) { this.table = table; this.filters = []; }
    select() { return this; }
    eq(key, value) { this.filters.push(row => row[key] === value); return this; }
    neq(key, value) { this.filters.push(row => row[key] !== value); return this; }
    gt(key, value) { this.filters.push(row => row[key] > value); return this; }
    lte(key, value) { this.filters.push(row => row[key] <= value); return this; }
    not(key) { this.filters.push(row => row[key] != null); return this; }
    or() { this.filters.push(row => !row.recordatorio_enviado); return this; }
    in(key, values) { this.filters.push(row => values.includes(row[key])); return this; }
    order() { return this; }
    limit() { return this; }
    update(values) { this.values = values; return this; }
    rows() { return (this.table === "turnos" ? turns : [{ slug: "local", business_name: "Mi local" }]).filter(row => this.filters.every(filter => filter(row))); }
    async maybeSingle() { return { data: this.rows()[0] }; }
    then(resolve) {
      const data = this.rows();
      if (this.values) data.forEach(row => Object.assign(row, this.values));
      resolve({ data });
    }
  }
  let failOnce = true;
  const run = createBookingReminders({
    supabase: { from: table => new Query(table) }, webUrl: "https://turnits.com", now: () => clock,
    rescheduleUrl: (id, token) => `https://turnits.com/reprogramar?id=${id}&token=${token}`,
    send: async message => {
      sent.push(message);
      if (message.idempotencyKey.includes("/b/") && failOnce) { failOnce = false; throw new Error("temporary"); }
    },
  });
  assert.equal((await run()).enviados, 0);
  assert.equal(sent.length, 0);
  clock = new Date("2026-12-02T14:30:00Z");
  assert.deepEqual(await run(), { success: true, fecha: "2026-12-02", enviados: 1, fallidos: 1 });
  assert.match(sent[0].intro, /Corte.*Mi local.*15:30/);
  assert.equal(sent[0].action, "Reprogramar turno");
  assert.equal(sent[1].url, "https://turnits.com/agenda/local");
  assert.equal((await run()).enviados, 1);
  assert.equal(sent[1].idempotencyKey, sent[2].idempotencyKey);
  assert.equal((await run()).enviados, 0);
  assert.equal(sent.length, 3);
  clock = new Date("2026-12-02T23:30:00Z");
  assert.equal((await run()).enviados, 2);
  assert.deepEqual(sent.slice(3).map(message => message.idempotencyKey), ["booking-reminder/g/2026-12-02", "booking-reminder/h/2026-12-03"]);
});
