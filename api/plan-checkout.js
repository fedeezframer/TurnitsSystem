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

const planCardTypes = new Set(["credit_card", "debit_card", "prepaid_card"]);

export function validPlanCardType(type) {
  return planCardTypes.has(type);
}

// Payment data is fetched from Mercado Pago using the platform's collector token.
// Never trust a browser or webhook payload directly to activate a plan.
export function isLivePlanPayment(pay) {
  return pay?.live_mode === true && /^\d{1,32}$/.test(String(pay.id || "")) &&
    pay.metadata?.tipo === "renovacion_associe";
}

export function matchesPlanPurchase(pay, purchase) {
  return isLivePlanPayment(pay) && pay.external_reference === purchase.id &&
    pay.metadata.compra_id === purchase.id && pay.metadata.user_id === purchase.usuario_id &&
    pay.currency_id === "ARS" && Number(pay.transaction_amount) === Number(purchase.importe) &&
    (purchase.medio !== "tarjeta" || validPlanCardType(pay.payment_type_id));
}
