import assert from "node:assert/strict";
import { test } from "node:test";
import { registerPlanRenewals } from "./plan-renewals.js";

const ownerId = "b2a7d2c5-72ba-4564-914f-ca29622e7547";
const checkoutId = "9d43d298-a76a-449f-bc33-ba82d05a1122";
const providerId = "turnitspreapproval";

function fixture({ automatic = false, pending = false } = {}) {
  const handlers = new Map();
  const calls = [];
  let scheduled = null;
  let renewal = automatic ? { id: checkoutId, usuario_id: ownerId, proveedor_id: providerId, estado: "authorized", plan: "basico", importe: 19900 } : null;
  const db = { async rpc(name, params) {
    assert.equal(name, "canjear_basico_referido");
    assert.equal(params.p_usuario_id, ownerId);
    calls.push(params.p_verificar ? "verify" : "redeem");
    return pending ? {error:{code:"P0001",message:"Hay una compra en curso."}} : {data:"2027-01-01"};
  }, from(name) {
    const query = {
      changes: null,
      eq() { return this; }, neq() { return this; }, in() { return this; }, select() { return this; }, limit() { return this; },
      update(values) { this.changes = values; return this; },
      maybeSingle() {
        if (name === "renovaciones_automaticas" && this.changes && renewal) renewal = { ...renewal, ...this.changes };
        return Promise.resolve({ data: name === "renovaciones_automaticas" ? renewal : name === "plan_cancelaciones_programadas" ? scheduled : null });
      },
      then(resolve) { resolve({ data: name === "compras_planes" && pending ? [{ id: "pending" }] : [] }); },
    };
    if (name === "plan_cancelaciones_programadas") query.upsert = async value => { scheduled = value; return { error: null }; };
    return query;
  } };
  registerPlanRenewals({
    app: { get() {}, post(path, ...middleware) { handlers.set(path, middleware.at(-1)); } },
    db, invalidateCache() {}, clock: () => Date.parse("2026-11-29T12:00:00-03:00"),
    userBySlug: async () => ({ id: ownerId, slug: "test", plan: "basico", fecha_vencimiento: "2026-12-04" }),
    env: { MP_SUBSCRIPTIONS_ACCESS_TOKEN: "test", MP_SUBSCRIPTIONS_WEBHOOK_SECRET: "test" },
    async fetch(_url, options) {
      calls.push(options.method);
      if (options.method === "PUT") renewal.estado = "cancelled";
      return { ok: true, json: async () => ({ id: providerId, external_reference: checkoutId, status: renewal.estado,
        reason: "Turnits — Plan Básico mensual", auto_recurring: { currency_id: "ARS", frequency: 1, frequency_type: "months", transaction_amount: 19900 } }) };
    },
  });
  return { calls, scheduled: () => scheduled, async redeem(rol = "owner") {
    let status = 200, result;
    await handlers.get("/suscripcion/:slug/canjear-basico")({
      auth: { rol, slug: "test" }, params: { slug: "test" }, body: { confirmar: true },
    }, { set() {}, status(value) { status = value; return this; }, json(value) { result = value; } });
    return { status, result };
  }, async cancel() {
    let status = 200;
    let result;
    await handlers.get("/suscripcion/:slug/cancelar-al-vencimiento")({ auth: { rol: "owner" }, params: { slug: "test" }, body: {} }, {
      set() {}, status(value) { status = value; return this; }, json(value) { result = value; },
    });
    return { status, result };
  } };
}

test("a paid plan without direct debit schedules Gratis once without creating a payment", async () => {
  const flow = fixture();
  assert.equal((await flow.cancel()).status, 200);
  assert.equal(flow.scheduled().fecha_fin, "2026-12-04");
  assert.equal((await flow.cancel()).status, 200);
  assert.deepEqual(flow.calls, []);
});

test("active direct debit is cancelled before scheduling the end of the paid period", async () => {
  const flow = fixture({ automatic: true });
  assert.equal((await flow.cancel()).status, 200);
  assert.deepEqual(flow.calls, ["GET", "PUT"]);
  assert.equal(flow.scheduled().plan, "basico");
});

test("a payment in progress blocks scheduling to avoid an ambiguous second charge", async () => {
  const flow = fixture({ pending: true });
  assert.equal((await flow.cancel()).status, 409);
  assert.equal(flow.scheduled(), null);
  assert.deepEqual(flow.calls, []);
});

test("only the owner can redeem and pending purchases block cancellation", async () => {
  const flow = fixture({ automatic: true, pending: true });
  assert.equal((await flow.redeem("empleado")).status, 409);
  assert.deepEqual(flow.calls, []);
  assert.equal((await flow.redeem()).status, 409);
  assert.deepEqual(flow.calls, ["verify"]);
});

test("redemption verifies eligibility before stopping debit and activating Básico", async () => {
  const flow = fixture({ automatic: true });
  const { status, result } = await flow.redeem();
  assert.equal(status, 200);
  assert.equal(result.plan, "basico");
  assert.deepEqual(flow.calls, ["verify", "GET", "PUT", "redeem"]);
});
