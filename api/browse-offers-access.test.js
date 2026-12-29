import assert from "node:assert/strict";
import { test } from "node:test";
import { createBrowse } from "./browse.js";

const slug = "test-business";
function setup(plan, { payments = true, noPayments = false, missing = false } = {}) {
  const routes = new Map();
  const filters = [];
  const app = Object.fromEntries(["get", "post", "put", "delete", "patch"].map(method =>
    [method, (path, ...handlers) => routes.set(`${method} ${path}`, handlers)]));
  const settings = missing ? null : { plan, agenda_sin_pagos: noPayments, mp_access_token: payments ? "test-secret" : null };
  const supabase = { from(table) {
    let columns;
    return {
      select(value) { columns = value; return this; },
      eq(column, value) { filters.push([table, column, value]); return this; },
      maybeSingle() {
        assert.equal(table, "usuarios");
        const selected = settings && Object.fromEntries(columns.split(",").map(key => [key, settings[key]]));
        return { data: selected };
      },
      then(resolve) { resolve({ data: [] }); },
    };
  } };
  const requireAuth = (_req, _res, next) => next();
  const multer = Object.assign(() => ({ single() {} }), { memoryStorage() {} });
  createBrowse({ app, supabase, multer, requireAuth });
  const handlers = routes.get("get /admin/browse/:slug");
  async function call(properties = {}) {
    let status = 200, value;
    const req = { params: { slug }, ...properties };
    const res = {
      status(code) { status = code; return this; },
      json(body) { value = body; },
    };
    let index = 0, routePromise;
    const next = () => {
      const handler = handlers[index++];
      const result = handler(req, res, next);
      if (index === handlers.length && result?.then) routePromise = result;
      return result;
    };
    next();
    await routePromise;
    return { status, value };
  }
  return { call, filters };
}

for (const [plan, allowed] of [["premium", true], ["basico", true], ["gratis", false], ["unknown", false], [null, false]]) {
  test(`admin Offers access uses actual business plan: ${plan}`, async () => {
    const { call, filters } = setup(plan);
    const { status, value } = await call();
    assert.equal(status, 200);
    assert.equal(value.success, true);
    assert.equal(value.offersAllowed, allowed);
    assert.deepEqual(value.offers, []);
    assert.equal(value.mercadoPagoConectado, true);
    assert.equal("mp_access_token" in value, false);
    assert.equal("plan" in value, false);
    assert.ok(filters.every(([, column, value]) => column === "slug" && value === slug));
  });
}

test("paid plan can configure offers even before connecting online payments", async () => {
  const { call } = setup("premium", { payments: false, noPayments: true });
  const { value } = await call();
  assert.equal(value.offersAllowed, true);
  assert.equal(value.agendaSinPagos, true);
  assert.equal(value.mercadoPagoConectado, false);
});

test("missing business cannot grant Offers access", async () => {
  const { call } = setup("premium", { missing: true });
  const { value } = await call();
  assert.equal(value.offersAllowed, false);
});

test("employee and branch administrator still cannot configure Offers", async () => {
  const { call } = setup("premium");
  for (const props of [{ empleado: true }, { sucursalAdmin: true }, { auth: { rol: "consumidor" } }]) {
    assert.equal((await call(props)).status, 403);
  }
});
