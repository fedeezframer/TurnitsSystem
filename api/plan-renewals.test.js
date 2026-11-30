import assert from "node:assert/strict";
import { test } from "node:test";
import { registerPlanRenewals } from "./plan-renewals.js";

const checkoutId = "b2a7d2c5-72ba-4564-914f-ca29622e7547";
const providerId = "testpreapproval";
const reason = "Turnits — Plan Premium mensual";

function fixture({ state = "pending", remoteState = "pending", chargedAfterCancel = false, rejectedSpelling, stateAfterRejection, partialResponse = false, createdAt } = {}) {
  let row = { id: checkoutId, proveedor_id: providerId, estado: state, plan: "premium", importe: 49900, creada_at: createdAt };
  const calls = [];
  const statuses = [];
  const endpoints = new Map();
  registerPlanRenewals({
    app: {
      get(path, ...handlers) { endpoints.set("GET " + path, handlers.at(-1)); },
      post(path, ...handlers) { endpoints.set("POST " + path, handlers.at(-1)); },
    },
    db: {
      from() {
        let changes;
        const query = {
          eq: () => query,
          neq: () => query,
          lt: () => query,
          limit: () => query,
          then(resolve) { return resolve({ data: [] }); },
          select: () => query,
          update: values => { changes = values; return query; },
          async maybeSingle() {
            if (changes) row = { ...row, ...changes };
            return { data: row };
          },
        };
        return query;
      },
    },
    userBySlug: async () => ({ id: "owner" }),
    planPrice: () => 49900,
    clock: () => Date.parse("2026-11-30T12:00:00.000Z"),
    env: { MP_SUBSCRIPTIONS_ACCESS_TOKEN: "fixture", MP_SUBSCRIPTIONS_WEBHOOK_SECRET: "fixture", MP_SUBSCRIPTIONS_ENABLED: "true" },
    async fetch(url, options) {
      assert.equal(url, "https://api.mercadopago.com/preapproval/" + providerId);
      calls.push(options.method);
      if (options.method === "PUT") {
        const body = JSON.parse(options.body);
        assert.equal(body.reason, reason);
        statuses.push(body.status);
        if (body.status === rejectedSpelling) {
          if (stateAfterRejection) remoteState = stateAfterRejection;
          return { ok: false, status: 400, json: async () => ({ message: "Invalid status" }) };
        }
        remoteState = "cancelled";
        if (partialResponse) return { ok: true, json: async () => ({ id: providerId, status: remoteState }) };
      }
      return { ok: true, json: async () => ({
        id: providerId,
        external_reference: checkoutId,
        status: remoteState,
        reason,
        auto_recurring: { currency_id: "ARS", frequency: 1, frequency_type: "months", transaction_amount: 49900 },
        summarized: { charged_quantity: remoteState === "cancelled" && chargedAfterCancel ? 1 : 0 },
      }) };
    },
  });
  return {
    calls,
    statuses,
    state: () => row.estado,
    async cancel(body = { checkout_id: checkoutId, solo_pendiente: true }) {
      let status = 200;
      let result;
      await endpoints.get("POST /suscripcion/:slug/automatica/cancelar")({ body, params: { slug: "turnits" } }, {
        set() {},
        status(value) { status = value; return this; },
        json(value) { result = value; },
      });
      return { status, result };
    },
    async read() {
      let status = 200; let result;
      await endpoints.get("GET /suscripcion/:slug/automatica")({ params: { slug: "turnits" } }, {
        set() {}, status(value) { status = value; return this; }, json(value) { result = value; },
      });
      return { status, result };
    },
  };
}

test("a pending checkout older than ten minutes is cancelled before it is shown again", async () => {
  const pending = fixture({ createdAt: "2026-11-30T11:49:00.000Z" });
  const { status, result } = await pending.read();
  assert.equal(status, 200, JSON.stringify(result));
  assert.equal(result.suscripcion, null);
  assert.equal(pending.state(), "cancelled");
  assert.deepEqual(pending.calls, ["GET", "GET", "PUT"]);
});

test("a confirmed subscription is preserved when its original link is older than ten minutes", async () => {
  const pending = fixture({ createdAt: "2026-11-30T11:49:00.000Z", remoteState: "authorized" });
  const { result } = await pending.read();
  assert.equal(result.suscripcion?.estado, "authorized", JSON.stringify(result));
  assert.equal(pending.state(), "authorized");
  assert.deepEqual(pending.calls, ["GET"]);
});

test("replacing checkout verifies the pending state and closes that checkout", async () => {
  const pending = fixture({ rejectedSpelling: "canceled" });
  assert.deepEqual(await pending.cancel(), { status: 200, result: { success: true, suscripcion: null } });
  assert.equal(pending.state(), "cancelled");
  assert.deepEqual(pending.calls, ["GET", "PUT"]);
  assert.deepEqual(pending.statuses, ["cancelled"]);
});

test("an alternate provider cancellation spelling is tried after a fresh pending check", async () => {
  const pending = fixture({ rejectedSpelling: "cancelled" });
  assert.equal((await pending.cancel()).status, 200);
  assert.equal(pending.state(), "cancelled");
  assert.deepEqual(pending.calls, ["GET", "PUT", "GET", "PUT"]);
  assert.deepEqual(pending.statuses, ["cancelled", "canceled"]);
});

test("a subscription confirmed during provider rejection is protected from the retry", async () => {
  const paying = fixture({ rejectedSpelling: "cancelled", stateAfterRejection: "authorized" });
  assert.equal((await paying.cancel()).status, 409);
  assert.equal(paying.state(), "authorized");
  assert.deepEqual(paying.calls, ["GET", "PUT", "GET"]);
});

test("a partial cancellation response is verified before releasing the checkout", async () => {
  const pending = fixture({ partialResponse: true });
  assert.equal((await pending.cancel()).status, 200);
  assert.equal(pending.state(), "cancelled");
  assert.deepEqual(pending.calls, ["GET", "PUT", "GET"]);
});

test("a stale selection and an active local subscription both skip provider cancellation", async () => {
  const pending = fixture();
  const active = fixture({ state: "authorized" });
  assert.equal((await pending.cancel({ checkout_id: "9d43d298-a76a-449f-bc33-ba82d05a1122", solo_pendiente: true })).status, 409);
  assert.equal((await active.cancel()).status, 409);
  assert.deepEqual(pending.calls, []);
  assert.deepEqual(active.calls, []);
});

test("a newly confirmed subscription stays active even when the local checkout was pending", async () => {
  const paying = fixture({ remoteState: "authorized" });
  assert.equal((await paying.cancel()).status, 409);
  assert.equal(paying.state(), "authorized");
  assert.deepEqual(paying.calls, ["GET"]);
});

test("a charge reported during checkout cancellation blocks the next checkout", async () => {
  const paying = fixture({ chargedAfterCancel: true });
  assert.equal((await paying.cancel()).status, 409);
  assert.deepEqual(paying.calls, ["GET", "PUT"]);
});

test("a lower monthly plan opens a subscription with its first charge after the current period", async () => {
  const handlers = new Map();
  const nextCharge = "2026-12-11T03:00:00.000Z";
  const checkoutUrl = "https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=testpreapproval";
  let row = { id: checkoutId, usuario_id: "owner", plan: "basico", importe: 19900,
    estado: "creating", siguiente_cobro: nextCharge };
  let sent;
  registerPlanRenewals({
    app: { get() {}, post(path, ...middleware) { handlers.set(path, middleware.at(-1)); } },
    db: {
      rpc: async (_name, args) => {
        assert.equal(args.p_acepta_reduccion, true);
        return { data: { fila: row, creada: true } };
      },
      from() {
        let changes;
        const query = {
          update(values) { changes = values; return this; },
          eq() { return this; }, neq() { return this; }, select() { return this; },
          async maybeSingle() { if (changes) row = { ...row, ...changes }; return { data: row }; },
        };
        return query;
      },
    },
    userBySlug: async () => ({ id: "owner", slug: "test", email: "test@example.com", plan: "premium" }),
    planPrice: () => 19900, panelUrl: "https://turnits.com/panel",
    clock: () => Date.parse("2026-11-30T12:00:00.000Z"),
    env: { MP_SUBSCRIPTIONS_ACCESS_TOKEN: "fixture", MP_SUBSCRIPTIONS_WEBHOOK_SECRET: "fixture", MP_SUBSCRIPTIONS_ENABLED: "true" },
    async fetch(url, options) {
      assert.equal(url, "https://api.mercadopago.com/preapproval");
      sent = JSON.parse(options.body);
      return { ok: true, json: async () => ({ id: providerId, external_reference: checkoutId,
        status: "pending", init_point: checkoutUrl, next_payment_date: nextCharge,
        auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: 19900, currency_id: "ARS" } }) };
    },
  });
  let status = 200; let result;
  await handlers.get("/suscripcion/:slug/automatica")(
    { params: { slug: "test" }, body: { plan: "basico", autorizacion: true, acepta_reduccion: true } },
    { set() {}, status(value) { status = value; return this; }, json(value) { result = value; } },
  );
  assert.equal(status, 200);
  assert.equal(sent.auto_recurring.start_date, nextCharge);
  assert.equal(result.suscripcion.enlace, checkoutUrl);
});
