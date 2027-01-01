import test from "node:test";
import assert from "node:assert/strict";
import { registerPanelNotifications, panelNotificationScope } from "../api/panel-notifications.js";

const ana = "11111111-1111-4111-8111-111111111111";
const bob = "22222222-2222-4222-8222-222222222222";
const turn = "33333333-3333-4333-8333-333333333333";
const other = "44444444-4444-4444-8444-444444444444";
const cleanSlug = s => s.trim().toLowerCase();
const owner = { auth: { rol: "owner", slug: "business", negocioId: "owner-id" } };
const employee = id => ({ auth: { rol: "empleado", slug: "business", equipoId: id }, empleado: { slug: "business", id } });
const admin = id => ({ ...employee(id), sucursalAdmin: { id: "branch-a" } });

test("registers all legacy endpoint URLs and authorizes from authenticated actor only", () => {
  assert.deepEqual(panelNotificationScope(owner, cleanSlug), { p_slug: "business", p_employee: null, p_branch: null });
  assert.deepEqual(panelNotificationScope(employee(ana), cleanSlug, true), { p_slug: "business", p_employee: ana, p_branch: null });
  assert.deepEqual(panelNotificationScope(admin(bob), cleanSlug), { p_slug: "business", p_employee: bob, p_branch: "branch-a" });
  for (const req of [
    employee(ana), { ...owner, body: { slug: "other" } },
    { ...owner, auth: { rol: "superadmin" } }, { ...owner, auth: { rol: "consumidor", slug: "business" } },
    { ...employee(ana), empleado: { id: bob, slug: "business" } }
  ]) assert.equal(panelNotificationScope(req, cleanSlug), null);
  assert.equal(panelNotificationScope(owner, cleanSlug, true), null);
  assert.equal(panelNotificationScope(admin(bob), cleanSlug, true), null);
});

function harness() {
  const endpoints = new Map();
  const app = Object.fromEntries(["get", "put", "delete"].map(method => [method, (path, auth, fn) => endpoints.set(method + " " + path, fn)]));
  const calls = [];
  // Reference backend to test the HTTP mapping. Real PostgreSQL SQL is tested
  // separately in tests/notification-recipient-state.sql in a rolled-back transaction.
  const records = [
    { id: turn, slug: "business", titulo: "Turno", leida: false, data: { equipo_id: ana, sucursal_id: "branch-a" } },
    { id: other, slug: "other", titulo: "Otro", leida: false, data: { equipo_id: ana, sucursal_id: "branch-a" } },
  ];
  const state = new Map();
  const supabase = { rpc: async (name, args) => {
    assert.equal(name, "panel_notificaciones_destinatario");
    calls.push(args);
    const actor = args.p_employee || "owner";
    const eligible = records.filter(n => n.slug === args.p_slug && (args.p_branch ? n.data.sucursal_id === args.p_branch : args.p_employee ? n.data.equipo_id === args.p_employee : true));
    const key = n => actor + n.id;
    const current = n => state.get(key(n)) || { leida: n.leida, oculta: false };
    if (args.p_action === "list") {
      const visible = eligible.filter(n => !current(n).oculta);
      return { data: { success: true, no_leidas: visible.filter(n => !current(n).leida).length, ...(args.p_count_only ? {} : { notificaciones: visible.map(n => ({ ...n, leida: current(n).leida })) }) } };
    }
    const matching = args.p_action === "read_all" ? eligible.filter(n => !current(n).oculta) : eligible.filter(n => n.id === args.p_id);
    if (!matching.length && args.p_id) return { data: { success: false, code: "not_found" } };
    matching.forEach(n => state.set(key(n), { leida: true, oculta: current(n).oculta || args.p_action === "hide" }));
    return { data: { success: true } };
  }};
  registerPanelNotifications({ app, supabase, requireAuth: () => {}, cleanSlug, tituloNotificacionLimpio: s => s });
  async function invoke(method, path, actor, params = {}, body = {}, query = {}) {
    let status = 200, data;
    const response = { status(value) { status = value; return this; }, json(value) { data = value; return this; }};
    await endpoints.get(method + " " + path)({ ...actor, params, body, query }, response);
    return { status, data };
  }
  return { invoke, calls, endpoints };
}

test("employee read/hide and branch admin states do not mutate owner or another actor", async () => {
  const { invoke, calls, endpoints } = harness();
  assert.equal(endpoints.size, 8);
  const getOwner = () => invoke("get", "/notificaciones/:slug", owner, { slug: "business" });
  const getEmployee = () => invoke("get", "/empleado/:slug/notificaciones", employee(ana), { slug: "business" });
  const getAdmin = id => invoke("get", "/notificaciones/:slug", admin(id), { slug: "business" });
  assert.equal((await getOwner()).data.no_leidas, 1);
  assert.equal((await getEmployee()).data.no_leidas, 1);
  assert.equal((await getAdmin(bob)).data.no_leidas, 1);
  assert.equal((await invoke("put", "/empleado/:slug/notificaciones/:id/leida", employee(ana), { slug: "business", id: turn }, { p_employee: bob, p_branch: "other" })).status, 200);
  assert.equal(calls.at(-1).p_employee, ana);
  assert.equal(calls.at(-1).p_branch, null);
  assert.equal((await getEmployee()).data.no_leidas, 0);
  assert.equal((await getOwner()).data.no_leidas, 1);
  assert.equal((await getAdmin(bob)).data.no_leidas, 1);
  await invoke("delete", "/empleado/:slug/notificaciones/:id", employee(ana), { slug: "business", id: turn });
  await invoke("put", "/empleado/:slug/notificaciones/:id/leida", employee(ana), { slug: "business", id: turn });
  assert.equal((await getEmployee()).data.notificaciones.length, 0);
  assert.equal((await getOwner()).data.notificaciones.length, 1);
  assert.equal((await getAdmin(bob)).data.notificaciones.length, 1);
  // New branch role keeps the same authenticated person's hidden state.
  assert.equal((await getAdmin(ana)).data.notificaciones.length, 0);
  await invoke("put", "/notificaciones/:slug/leer-todas", admin(bob), { slug: "business" });
  assert.equal((await getAdmin(bob)).data.no_leidas, 0);
  assert.equal((await getOwner()).data.no_leidas, 1);
  await invoke("delete", "/notificaciones/:id", owner, { id: turn });
  assert.equal((await getOwner()).data.notificaciones.length, 0);
  assert.equal((await getAdmin(bob)).data.notificaciones.length, 1);
});

test("attempted cross-business and cross-employee changes are rejected, count-only compatibility", async () => {
  const { invoke, calls } = harness();
  assert.equal((await invoke("delete", "/empleado/:slug/notificaciones/:id", employee(bob), { slug: "business", id: turn })).status, 404);
  assert.equal((await invoke("delete", "/notificaciones/:id", owner, { id: other })).status, 404);
  assert.equal((await invoke("delete", "/notificaciones/:id", owner, { id: turn }, { slug: "other" })).status, 403);
  assert.equal((await invoke("delete", "/notificaciones/:id", owner, { id: "invalid" })).status, 400);
  assert.equal((await invoke("get", "/notificaciones/:slug", employee(ana), { slug: "business" })).status, 403);
  const result = await invoke("get", "/notificaciones/:slug", owner, { slug: "business" }, {}, { no_leidas: "true" });
  assert.deepEqual(result.data, { success: true, no_leidas: 1 });
  assert.equal(calls.at(-1).p_count_only, true);
});
