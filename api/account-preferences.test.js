import test from "node:test";
import assert from "node:assert/strict";
import { registerAccountPreferences, notificationCategory } from "./account-preferences.js";

test("notification types use the expected push preference", () => {
  assert.equal(notificationCategory("turno_nuevo"), "bookings");
  assert.equal(notificationCategory("tip"), "recommendations");
  assert.equal(notificationCategory("sistema"), "system");
  assert.equal(notificationCategory("vencimiento"), "system");
});

test("owner preferences persist and block invalid or non-owner changes", async () => {
  let row = null;
  const routes = new Map();
  const app = { get: (path, ...handlers) => routes.set("GET " + path, handlers), put: (path, ...handlers) => routes.set("PUT " + path, handlers) };
  const db = { from(table) {
    const query = {
      select() { return query; }, eq() { return query; },
      async maybeSingle() { return { data: table === "usuarios" ? { id: "owner-id" } : row, error: null }; },
      async upsert(value) { row = value; return { error: null }; },
    };
    return query;
  } };
  const allowsPush = registerAccountPreferences({ app, db, requireAuth: (_req, _res, next) => next() });
  async function call(method, body, role = "owner") {
    let status = 200, result;
    const res = { status(code) { status = code; return res; }, set() { return res; }, json(value) { result = value; return res; } };
    const handlers = routes.get(method + " /cuenta/:slug/preferencias");
    const req = { params: { slug: "demo" }, auth: { rol: role }, body };
    for (const handler of handlers) {
      await handler(req, res, () => {});
      if (status !== 200) break;
    }
    return { status, result };
  }
  assert.equal((await call("GET")).result.notifications.bookings, true);
  assert.equal((await call("PUT", { section: "notifications", values: { bookings: false } }, "empleado")).status, 403);
  assert.equal((await call("PUT", { section: "appearance", values: { theme: "magenta" } })).status, 400);
  assert.equal((await call("PUT", { section: "notifications", values: { bookings: false } })).result.notifications.bookings, false);
  assert.equal(await allowsPush("demo", "turno_nuevo"), false);
  assert.equal(await allowsPush("demo", "sistema"), true);
  assert.equal((await call("PUT", { section: "appearance", values: { theme: "dark" } })).result.notifications.bookings, false);
  assert.equal((await call("GET")).result.appearance.theme, "dark");
});

test("connection cards reflect payment token, contact phone, and Google login binding", async () => {
  const routes = new Map();
  const account = { mp_access_token: "secret", telefono: "+543512112007" };
  let googleBinding = { google_sub: "google-owner" };
  const app = { get: (path, ...handlers) => routes.set(path, handlers), put() {} };
  const db = { from(table) {
    const query = {
      select() { return query; }, eq() { return query; },
      async maybeSingle() { return { data: table === "usuarios" ? { id: "owner-id" } : googleBinding, error: null }; },
      async single() { return { data: account, error: null }; },
    };
    return query;
  } };
  registerAccountPreferences({ app, db, requireAuth: (_req, _res, next) => next() });
  async function read() {
    let body;
    const res = { set() { return res; }, json(value) { body = value; return res; }, status() { return res; } };
    for (const handler of routes.get("/cuenta/:slug/conexiones")) await handler({ params: { slug: "demo" }, auth: { rol: "owner" } }, res, () => {});
    return body;
  }
  const linked = await read();
  assert.deepEqual([linked.mercadopago, linked.whatsapp, linked.google], [true, true, true]);
  account.telefono = "";
  googleBinding = null;
  const unlinked = await read();
  assert.deepEqual([unlinked.mercadopago, unlinked.whatsapp, unlinked.google], [true, false, false]);
});
