import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validPlanCardType, isLivePlanPayment, matchesPlanPurchase } from "./plan-checkout.js";

const source = readFileSync(new URL("./server.js", import.meta.url), "utf8");
const prices = { basico: 10000, premium: 20000 };
const fakeToken = "platform-credential-for-test";
const user = { id: "owner-id", slug: "demo", email: "owner@example.invalid" };
const planPrice = plan => prices[plan];
const conditions = new Function("precioMensualPlan", source.slice(source.indexOf("function condicionesCompraPlan("), source.indexOf("async function usuarioCompraPlan(")) + "\nreturn condicionesCompraPlan;")(planPrice);
const methods = ["credit_card", "debit_card", "prepaid_card"];
function paymentFor(c, type = "prepaid_card", status = "approved") {
  return { id: 123456, live_mode: true, status, external_reference: c.id, transaction_amount: c.importe, currency_id: "ARS", payment_type_id: type,
    metadata: { tipo: "renovacion_associe", compra_id: c.id, user_id: c.usuario_id } };
}
function callRoute(sourceStart, sourceEnd, context) {
  const app = { handler: null, post(path, ...handlers) { this.handler = handlers.at(-1); } };
  new Function("app", ...Object.keys(context), source.slice(source.indexOf(sourceStart), source.indexOf(sourceEnd)))(app, ...Object.values(context));
  return async req => {
    const response = { code: 200, json(value) { this.value = value; return this; }, status(code) { this.code = code; return this; } };
    await app.handler(req, response);
    return response;
  };
}

test("plan payment validation requires live provider ID, exact purchase, owner, currency and amount; accepts prepaid cards", () => {
  const c = { id: "purchase-id", usuario_id: user.id, medio: "tarjeta", importe: 1234 };
  for (const type of methods) {
    assert.ok(validPlanCardType(type));
    assert.ok(matchesPlanPurchase(paymentFor(c, type), c));
  }
  assert.equal(validPlanCardType("ticket"), false);
  const p = paymentFor(c);
  for (const override of [{ id: "token-like-value" }, { live_mode: false }, { external_reference: "other" }, { transaction_amount: 1 }, { currency_id: "USD" }, { payment_type_id: "ticket" }, { metadata: { ...p.metadata, user_id: "other" } }, { metadata: { ...p.metadata, tipo: "creditos_manuales" } }]) {
    assert.equal(matchesPlanPurchase({ ...p, ...override }, c), false);
  }
  assert.ok(isLivePlanPayment(p));
  assert.ok(matchesPlanPurchase(paymentFor(c, "account_money"), { ...c, medio: "mercadopago" }));
});

test("all four plan choices build a direct Checkout Pro preference with platform token, exact price and unique purchase reference", async () => {
  for (const plan of ["basico", "premium"]) for (const periodo of ["mensual", "anual"]) {
    let saved, preference;
    const route = callRoute('app.post("/suscripcion/:slug/compra",', 'app.post("/suscripcion/:slug/compra/:id/cancelar",', {
      requireAuth() {}, limiterAuth() {}, MP_PLATFORM_TOKEN: fakeToken, process: { env: { MP_PLATFORM_PUBLIC_KEY: "public-test" } },
      cleanSlug: value => value, usuarioCompraPlan: async () => user, condicionesCompraPlan: conditions, hasAutomaticPlanRenewal: async () => false,
      supabase: { from(table) {
        assert.equal(table, "compras_planes");
        const q = {
          select() { return q; }, eq() { return q; }, in() { return q; }, is() { return q; }, not() { return q; },
          maybeSingle: async () => ({ data: null, error: null }),
          insert(data) { saved = { ...data, id: "purchase-"+plan+"-"+periodo, importe: data.importe, created_at: "2026-12-31T00:00:00.000Z" }; return q; },
          single: async () => ({ data: saved, error: null }),
          update() { return q; }, then(resolve) { resolve({ error: null }); },
        }; return q;
      }},
      solicitarPreferenciaPlan: async body => { preference = body; return { id: "pref", init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect" }; },
      compraParaPanel: c => c, planCheckoutExpiration: created => Date.parse(created)+600000,
      nombrePlan: n => n, API_URL: "https://api.example.invalid", PANEL_URL: "https://panel.example.invalid",
    });
    const response = await route({ params: { slug: user.slug }, body: { plan, periodo, medio: "mercadopago", importe: 1 } });
    assert.equal(response.code, 200);
    const expected = periodo === "anual" ? Math.round(prices[plan]*12*67/100) : prices[plan];
    assert.equal(preference.items[0].unit_price, expected);
    assert.equal(preference.external_reference, saved.id);
    assert.equal(preference.metadata.compra_id, saved.id);
    assert.equal(preference.metadata.user_id, user.id);
    assert.equal(preference.notification_url, "https://api.example.invalid/webhook/renovacion");
    assert.ok(!("marketplace_fee" in preference));
    assert.ok(!("application_fee" in preference));
  }
  const prefSource = source.slice(source.indexOf("async function solicitarPreferenciaPlan("), source.indexOf("function compraParaPanel("));
  assert.match(prefSource, /Bearer \$\{MP_PLATFORM_TOKEN\}/);
});

test("embedded plan card for all four choices uses the platform bearer and stable idempotency key; no seller split", async () => {
  for (const plan of ["basico", "premium"]) for (const periodo of ["mensual", "anual"]) for (const type of methods) {
    const c = { ...conditions(plan, periodo), id: "purchase-"+plan+"-"+periodo, usuario_id: user.id, slug: user.slug, medio: "tarjeta", estado: "nuevo" };
    const calls = [];
    const route = callRoute('app.post("/suscripcion/:slug/compra/:id/pagar",', 'app.post("/renovacion/checkout/:slug",', {
      requireAuth() {}, limiterAuth() {}, compraDelTitular: async () => ({ compra: c }),
      fetch: async (url, options) => {
        calls.push({ url, options });
        return url.endsWith("/v1/payment_methods") ? { ok: true, json: async () => [{ id: "visa", payment_type_id: type }] } :
          { ok: true, status: 201, json: async () => paymentFor(c, type) };
      },
      MP_PLATFORM_TOKEN: fakeToken, validateEmail: email => Boolean(email), validPlanCardType,
      supabase: { from() { const q = { update() { return q; }, eq() { return q; }, select: async () => ({ data: [{ id: c.id }], error: null }) }; return q; }},
      nombrePlan: n => n, API_URL: "https://api.example.invalid", resultadoCompraPlan: async (purchase, p) => { assert.ok(matchesPlanPurchase(p, purchase)); return { success: true, status: "approved" }; },
      cardRejectionDetail: () => ({ code: "unknown", paymentId: null }), console: { warn() {} },
    });
    const response = await route({ params: { slug: user.slug, id: c.id }, body: { card: { token: "fake-card-token", payment_method_id: "visa", installments: 1, payer: { email: "buyer@example.invalid" }, transaction_amount: 1 } } });
    assert.equal(response.code, 200);
    assert.equal(response.value.status, "approved");
    assert.equal(calls.length, 2);
    const { options } = calls[1];
    assert.equal(options.headers.Authorization, "Bearer "+fakeToken);
    assert.equal(options.headers["X-Idempotency-Key"], c.id);
    const body = JSON.parse(options.body);
    assert.equal(body.transaction_amount, c.importe);
    assert.equal(body.external_reference, c.id);
    assert.equal(body.metadata.user_id, user.id);
    assert.equal(body.metadata.compra_id, c.id);
    assert.equal(body.notification_url, "https://api.example.invalid/webhook/renovacion");
    assert.ok(!("application_fee" in body));
    assert.ok(!("marketplace_fee" in body));
  }
});
