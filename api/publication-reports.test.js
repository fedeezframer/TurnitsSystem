import assert from "node:assert/strict";
import { test } from "node:test";
import { createBrowse } from "./browse.js";

const photo = "https://example.test/published.jpg";
const service = "e6f5c5cf-1d4e-45f3-ae5c-768c1cad6a06";

function setup({ photos = [photo], published = true } = {}) {
  const routes = new Map();
  const inserted = [];
  const filters = [];
  const app = Object.fromEntries(["get", "post", "put", "delete", "patch"].map(method =>
    [method, (path, ...handlers) => routes.set(`${method} ${path}`, handlers.at(-1))]));
  const supabase = { from(table) {
    const result = {
      usuarios: { activo: true },
      negocio_perfiles: published ? { slug: "barberia", fotos: photos } : null,
      resenas: [{ id: "review", consumidor_id: null, puntuacion: 5 }],
    }[table];
    return {
      select() { return this; },
      eq(column, value) { filters.push([table, column, value]); return this; },
      order() { return this; },
      limit() { return { data: result }; },
      maybeSingle() { return { data: result }; },
      insert(row) { inserted.push([table, row]); return { data: null }; },
    };
  } };
  const multer = Object.assign(() => ({ single() {} }), { memoryStorage() {} });
  createBrowse({ app, supabase, multer });

  async function call(route, properties) {
    let status = 200;
    let value;
    const res = {
      status(code) { status = code; return this; },
      json(body) { value = body; },
    };
    await routes.get(route)({ params: { slug: "barberia" }, ...properties }, res);
    return { status, value };
  }
  return { call, inserted, filters };
}

const reportRoute = "post /perfil/:slug/publicaciones/reportes";
const reviewRoute = "get /perfil/:slug/resenas";

test("public photo reports reach moderation with the selected reason", async () => {
  const { call, inserted } = setup();
  const result = await call(reportRoute, { body: { foto: photo, motivo: "privacidad" } });
  assert.equal(result.status, 201);
  assert.deepEqual(inserted, [["publication_reports", { business_slug: "barberia", photo_url: photo, reason: "privacidad" }]]);
});

test("reports cannot target a non-public photo or submit an unknown reason", async () => {
  const { call, inserted } = setup({ photos: [] });
  assert.equal((await call(reportRoute, { body: { foto: photo, motivo: "otro" } })).status, 404);
  assert.equal((await call(reportRoute, { body: { foto: photo, motivo: "inventado" } })).status, 400);
  assert.deepEqual(inserted, []);
});

test("service review requests filter by service without changing the business-wide listing", async () => {
  const { call, filters } = setup();
  assert.equal((await call(reviewRoute, { query: {} })).status, 200);
  assert.equal(filters.some(([, column]) => column === "servicio_resena_id"), false);
  const result = await call(reviewRoute, { query: { servicio_id: service } });
  assert.equal(result.status, 200);
  assert.deepEqual(filters.at(-1), ["resenas", "servicio_resena_id", service]);
  assert.equal(result.value.resenas[0].nombre, "Cliente verificado");
});
