import assert from "node:assert/strict";
import { test } from "node:test";
import { registerPlanRenewals } from "./plan-renewals.js";

const checkoutId = "b2a7d2c5-72ba-4564-914f-ca29622e7547";
const providerId = "testpreapproval";

function fixture({ state = "pending", remoteState = "pending", chargedAfterCancel = false } = {}) {
  let row = { id: checkoutId, proveedor_id: providerId, estado: state, plan: "premium", importe: 49900 };
  const calls = [];
  const endpoints = new Map();
  registerPlanRenewals({
    app: {
      get() {},
      post(path, ...handlers) { endpoints.set(path, handlers.at(-1)); },
    },
    db: {
      from() {
        let changes;
        const query = {
          eq: () => query,
          neq: () => query,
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
    env: { MP_SUBSCRIPTIONS_ACCESS_TOKEN: "fixture", MP_SUBSCRIPTIONS_WEBHOOK_SECRET: "fixture" },
    async fetch(url, options) {
      assert.equal(url, "https://api.mercadopago.com/preapproval/" + providerId);
      calls.push(options.method);
      const cancelled = options.method === "PUT";
      if (cancelled) assert.deepEqual(JSON.parse(options.body), { status: "canceled" });
      return { ok: true, json: async () => ({
        id: providerId,
        external_reference: checkoutId,
        status: cancelled ? "canceled" : remoteState,
        auto_recurring: { currency_id: "ARS", frequency: 1, frequency_type: "months", transaction_amount: 49900 },
        summarized: { charged_quantity: cancelled && chargedAfterCancel ? 1 : 0 },
      }) };
    },
  });
  return {
    calls,
    state: () => row.estado,
    async cancel(body = { checkout_id: checkoutId, solo_pendiente: true }) {
      let status = 200;
      let result;
      await endpoints.get("/suscripcion/:slug/automatica/cancelar")({ body, params: { slug: "turnits" } }, {
        set() {},
        status(value) { status = value; return this; },
        json(value) { result = value; },
      });
      return { status, result };
    },
  };
}

test("replacing checkout verifies the pending state and closes that checkout", async () => {
  const pending = fixture();
  assert.deepEqual(await pending.cancel(), { status: 200, result: { success: true, suscripcion: null } });
  assert.equal(pending.state(), "cancelled");
  assert.deepEqual(pending.calls, ["GET", "PUT"]);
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
