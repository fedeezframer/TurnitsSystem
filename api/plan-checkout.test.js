import test from "node:test";
import assert from "node:assert/strict";
import { expireUnusedPlanCheckout, isFreshPlanCheckout, planCheckoutExpiration } from "./plan-checkout.js";

const purchase = { id: "old", preference_id: "preference", created_at: "2026-12-03T23:00:00Z" };

test("a plan preference stops being reusable after exactly ten minutes", () => {
  const expiration = Date.parse("2026-12-03T23:10:00Z");
  assert.equal(planCheckoutExpiration(purchase.created_at), expiration);
  assert.equal(isFreshPlanCheckout(purchase, expiration - 1), true);
  assert.equal(isFreshPlanCheckout(purchase, expiration), false);
});

test("an abandoned preference is invalidated before releasing the purchase", async () => {
  const steps = [];
  const result = await expireUnusedPlanCheckout(purchase, {
    readPayment: async () => { steps.push("read"); return null; },
    expirePreference: async id => steps.push(id),
    reconcilePayment: async () => assert.fail("No payment to reconcile"),
    markCancelled: async row => { steps.push(row.id); return true; },
  });
  assert.equal(result, true);
  assert.deepEqual(steps, ["read", "preference", "read", "old"]);
});

test("a payment detected before or after invalidation prevents a replacement", async () => {
  for (const detectedAt of [1, 2]) {
    let checks = 0;
    let expired = false;
    const payment = { status: detectedAt === 1 ? "approved" : "pending" };
    const result = await expireUnusedPlanCheckout(purchase, {
      readPayment: async () => ++checks === detectedAt ? payment : null,
      expirePreference: async () => { expired = true; },
      reconcilePayment: async (row, found) => { assert.equal(row, purchase); assert.equal(found, payment); },
      markCancelled: async () => assert.fail("Payment must be preserved"),
    });
    assert.equal(result, false);
    assert.equal(expired, detectedAt === 2);
  }
});
