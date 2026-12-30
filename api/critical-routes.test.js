import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";

test("the running API registers booking, account, cash and membership routes", async t => {
  const id = "11111111-1111-4111-8111-111111111111";
  const secret = "local-test-session";
  const date = "2099-12-30";
  const database = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/rest/v1/usuarios" && url.searchParams.get("slug") === "eq.fixture") {
      return res.end(JSON.stringify([{ activo: true, plan: "premium", duracion_turno: 40, capacidad_por_turno: 1,
        excepciones: [{ fecha: date, type: "custom", slots: [["17:00", "19:00"]] }],
      }]));
    }
    if (url.pathname === "/rest/v1/sucursales" && url.searchParams.get("slug") === "eq.fixture") {
      return res.end("[]");
    }
    if (url.pathname === "/rest/v1/servicios" && url.searchParams.get("slug") === "eq.fixture") {
      return res.end(JSON.stringify([{ id, duracion: 40 }]));
    }
    if (url.pathname === "/rest/v1/turnos" && url.searchParams.get("slug") === "eq.fixture" &&
        url.searchParams.get("fecha") === `eq.${date}`) {
      return res.end(JSON.stringify(["17:00", "17:20"].map(hora => ({ hora, servicio_id: id, duracion_reservada: 40 }))));
    }
    if (req.method === "POST" && /^\/storage\/v1\/object\/servicios\/fixture\/\d+\.png$/.test(url.pathname)) {
      req.resume();
      req.once("end", () => res.end(JSON.stringify({ Key: url.pathname.split("/").slice(-3).join("/") })));
      return;
    }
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

  await t.test("availability still frees a slot at the end of overlapping manual bookings", async () => {
    const response = await fetch(root + `/slots-disponibles/fixture?fecha=${date}`);
    assert.equal(response.status, 200);
    const { slots } = await response.json();
    assert.deepEqual(slots.filter(slot => !slot.lleno).map(slot => slot.hora), ["18:00", "18:20"]);
  });

  await t.test("the API accepts compressed JSON and handles an invalid upload request body safely", async () => {
    const gzipResponse = await fetch(root + "/membresias/fixture/canjear", {
      method: "POST", headers: { ...headers, "Content-Encoding": "gzip" }, body: gzipSync("{}"),
    });
    assert.equal(gzipResponse.status, 409);
    await gzipResponse.json();
    const invalid = await fetch(root + "/admin/turnos/manual", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
    });
    assert.equal(invalid.status, 400);
    assert.match(invalid.headers.get("cache-control"), /no-store/);
    assert.deepEqual(await invalid.json(), { success: false, error: "No se pudo leer el contenido de la solicitud." });
  });

  await t.test("an owner can still upload a PNG to the service image route", async () => {
    const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=", "base64");
    const form = new FormData();
    form.append("imagen", new Blob([image], { type: "image/png" }), "fixture.png");
    form.append("slug", "fixture");
    const token = jwt.sign({ slug: "fixture", rol: "owner", negocioId: id }, secret);
    const response = await fetch(root + "/admin/servicios/upload-imagen", {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form,
    });
    assert.equal(response.status, 200);
    const { url } = await response.json();
    assert.match(url, /\/storage\/v1\/object\/public\/servicios\/fixture\/\d+\.png$/);
  });
  await t.test("missing routes preserve their path, never temporary query secrets", async () => {
    const response = await fetch(root + "/no-existe/prueba?token=fixture-secret");
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { success: false, error: "Ruta no encontrada.", path: "/no-existe/prueba" });
  });

  await t.test("new business slugs cannot collide with fixed app pages", async () => {
    process.env.RESEND_API_KEY = "fixture-only-not-a-real-key";
    for (const usuario of ["eliminar-cuenta", "plan-vencido"]) {
      const response = await fetch(root + "/registro/iniciar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario }) });
      assert.equal(response.status, 409);
      assert.match((await response.json()).error, /reservado/);
    }
  });

  await t.test("booking rate limits remain JSON, rather than producing a frontend parse failure", async () => {
    let response;
    for (let i = 0; i < 22; i++) {
      response = await fetch(root + "/turnos/lista-espera", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (response.status === 429) break;
    }
    assert.equal(response.status, 429);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.match((await response.json()).error, /Demasiadas/);
  });

});
