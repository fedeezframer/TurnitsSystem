import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";

test("the running API registers booking, account, cash and membership routes", async t => {
  const id = "11111111-1111-4111-8111-111111111111";
  const secret = "local-test-session";
  const database = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/rest/v1/consumidores" && url.searchParams.get("id") === `eq.${id}`) {
      return res.end(JSON.stringify([{ id, activo: true, email_verificado: true, email: "fixture@example.com" }]));
    }
    if (url.pathname === "/rest/v1/membresia_periodos" &&
        url.searchParams.get("consumidor_id") === `eq.${id}` && url.searchParams.get("slug") === "eq.fixture") {
      const plan = { id, membresia_id: id, nombre: "Prueba", servicios: { [id]: 2 }, productos: {}, profesional_ids: [], vence_at: "2099-12-31T00:00:00Z" };
      return res.end(JSON.stringify([plan]));
    }
    if (url.pathname === "/rest/v1/membresia_canje" && url.searchParams.get("periodo_id") === `in.(${id})`) {
      return res.end(JSON.stringify([{ periodo_id: id, servicio_id: id, usa_servicio: true, productos: {} }]));
    }
    res.statusCode = 500;
    res.end("{}");
  }).listen(0, "127.0.0.1");
  await once(database, "listening");
  t.after(() => new Promise(resolve => database.close(resolve)));
  process.env.SUPABASE_URL = `http://127.0.0.1:${database.address().port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-fixture";
  process.env.JWT_SECRET = secret;
  process.env.OTTURN_ENABLED = "true";
  process.env.QUOTE_BOOKING_ENABLED = "false";

  const startup = t.mock.method(express.application, "listen", () => {});
  const { default: app } = await import("./server.js");
  startup.mock.restore();
  const api = createServer(app).listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => new Promise(resolve => api.close(resolve)));
  const root = `http://127.0.0.1:${api.address().port}`;
  const routes = [
    ["GET", "/agenda/fixture"],
    ["POST", "/admin/turnos/manual"],
    ["PUT", `/turnos/${id}`],
    ["GET", "/finanzas/fixture"],
    ["GET", "/finanzas/fixture/caja/actividad"],
    ["POST", `/finanzas/fixture/caja/${id}/cobros`],
    ["GET", "/otturn/horarios/fixture"],
    ["POST", "/otturn/confirmar"],
    ["GET", "/browse/mi-cuenta/turnos"],
    ["GET", "/membresias/fixture/tickets"],
    ["POST", "/membresias/fixture/canjear"],
    ["POST", "/membresias/fixture/canjear-grupo"],
  ];
  for (const [method, route] of routes) {
    const response = await fetch(root + route, { method });
    assert.equal(response.status, 401, `${method} ${route}`);
    await response.json();
  }

  const headers = { Authorization: `Bearer ${jwt.sign({ consumidorId: id, rol: "consumidor" }, secret)}`, "Content-Type": "application/json" };
  const tickets = await fetch(root + "/membresias/fixture/tickets", { headers });
  assert.equal(tickets.status, 200);
  const { planes } = await tickets.json();
  assert.equal(planes[0].servicios[id], 1);
  assert.deepEqual(planes[0].profesional_ids, []);
  for (const route of ["canjear", "canjear-grupo"]) {
    const response = await fetch(root + `/membresias/fixture/${route}`, { method: "POST", headers, body: "{}" });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /ticket/);
  }
});
