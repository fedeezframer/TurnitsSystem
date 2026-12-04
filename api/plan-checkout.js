const checkoutLifetime = 10 * 60_000;
const paymentInProgress = new Set(["approved", "pending", "in_process", "authorized"]);

export function planCheckoutExpiration(createdAt) {
  return Date.parse(createdAt) + checkoutLifetime;
}

export function isFreshPlanCheckout(checkout, now = Date.now()) {
  return planCheckoutExpiration(checkout.created_at) > now;
}

export async function expireUnusedPlanCheckout(checkout, { readPayment, expirePreference, reconcilePayment, markCancelled }) {
  const before = await readPayment(checkout);
  if (paymentInProgress.has(before?.status)) {
    await reconcilePayment(checkout, before);
    return false;
  }
  if (checkout.preference_id) await expirePreference(checkout.preference_id);
  const after = await readPayment(checkout);
  if (paymentInProgress.has(after?.status)) {
    await reconcilePayment(checkout, after);
    return false;
  }
  return markCancelled(checkout);
}
