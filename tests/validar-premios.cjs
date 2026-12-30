const fs = require("fs"),
  assert = require("assert/strict"),
  vm = require("vm"),
  { test } = require("node:test");
const read = (f) => fs.readFileSync("api/" + f + ".js", "utf8"),
  s = read("server");
function db(t) {
  return {
    from(k) {
      let r = t[k],
        patch;
      const q = {
        select() {
          return q;
        },
        order() {
          return q;
        },
        limit() {
          r = r.slice(-1);
          return q;
        },
        eq(a, b) {
          r = r.filter((x) => x[a] === b);
          return q;
        },
        is(a, b) {
          return q.eq(a, b);
        },
        in(a, b) {
          r = r.filter((x) => b.includes(x[a]));
          return q;
        },
        lte(a, b) {
          r = r.filter((x) => x[a] <= b);
          return q;
        },
        range(a, b) {
          r = r.slice(a, b + 1);
          return q;
        },
        or(c) {
          r = r.filter((x) =>
            c.startsWith("ausente")
              ? !x.ausente
              : !x.pago_id || x.pago_id === c.split(".").pop(),
          );
          return q;
        },
        insert(x) {
          r = (Array.isArray(x) ? x : [x]).map((y) => ({
            id: "a".repeat(36),
            pago_id: null,
            revocado_at: null,
            premio_entregado_at: null,
            ...y,
          }));
          t[k].push(...r);
          return q;
        },
        update(x) {
          patch = x;
          return q;
        },
        single() {
          return { data: r[0] };
        },
        maybeSingle() {
          return q.single();
        },
        then(ok) {
          if (patch) r.forEach((x) => Object.assign(x, patch));
          ok({ data: r, count: r.length });
        },
      };
      return q;
    },
  };
}
for (const [creditos, precio] of [
  [50, 9200],
  [125, 16700],
  [250, 29300],
])
  test("Créditos " + creditos, async () => {
    const t = {
        usuarios: [{ slug: "a", id: "u" }],
        creditos_manuales_compras: [],
      },
      routes = {};
    let pref, pay, code;
    const res = {
      sendStatus(n) {
        code = n;
      },
      status(n) {
        code = n;
        return this;
      },
      json() {},
    };
    vm.runInNewContext(
      read("manual-credits")
        .replace(/^import.*$/m, "")
        .replaceAll("export ", "") + "\nregisterManualCredits(opts)",
      {
        URL,
        AbortSignal,
        console,
        MercadoPagoConfig: class {},
        Preference: class {
          create({ body }) {
            pref = body;
            return { init_point: "mock" };
          }
        },
        fetch: async () => ({ ok: true, json: () => pay }),
        opts: {
          app: {
            get() {},
            post(k, ...a) {
              routes[k] = a.at(-1);
            },
          },
          supabase: db(t),
          cleanSlug: (x) => x,
          paymentToken: "mock",
          panelUrl: "https://example.org/panel",
        },
      },
    );
    await routes["/admin/creditos/:slug/compra"](
      { params: { slug: "a" }, body: { creditos } },
      res,
    );
    assert.equal(code, 201);
    assert.equal(pref.items[0].unit_price, precio);
    const row = t.creditos_manuales_compras[0],
      send = async (status, x = {}) => {
        pay = {
          id: 1,
          status,
          live_mode: true,
          metadata: pref.metadata,
          external_reference: pref.external_reference,
          currency_id: "ARS",
          transaction_amount: precio,
          ...x,
        };
        await routes["/webhook/creditos-manuales"](
          { query: { topic: "payment", id: 1 } },
          res,
        );
        assert.equal(code, 200);
      };
    await send("pending");
    await send("rejected");
    await send("approved", { transaction_amount: 1 });
    await send("approved", { currency_id: "USD" });
    assert.ok(!row.acreditado_at);
    await send("approved");
    assert.ok(row.acreditado_at);
    let a = row.acreditado_at;
    await send("approved");
    assert.equal(row.acreditado_at, a);
    await send(creditos === 50 ? "charged_back" : "refunded");
    await send("approved");
    assert.ok(row.revocado_at);
  });
test("Planes: conciliación", async () => {
  const c = { id: "c", usuario_id: "u", importe: 100, fecha_activada: null },
    p = {
      external_reference: "c",
      metadata: { compra_id: "c", user_id: "u" },
      currency_id: "ARS",
      transaction_amount: 100,
    };
  let n = 0;
  const f = vm.runInNewContext(
    s.slice(
      s.indexOf("async function resultadoCompraPlan("),
      s.indexOf("async function cerrarCheckoutPlanSinPago("),
    ) + "\nresultadoCompraPlan",
    {
      supabase: db({ compras_planes: [c] }),
      procesarRenovacion: () => {
        n++;
        return {};
      },
    },
  );
  for (const status of [
    "pending",
    "rejected",
    "cancelled",
    "refunded",
    "charged_back",
  ])
    assert.equal((await f(c, { ...p, status })).status, status);
  await assert.rejects(
    f(c, { ...p, status: "approved", transaction_amount: 1 }),
  );
  assert.equal(n, 0);
  await f(c, { ...p, status: "approved" });
  assert.equal(n, 1);
});
test("Referidos", async (testContext) => {
  const { PGlite } = require("@electric-sql/pglite");
  const pg = new PGlite();
  testContext.after(() => pg.close());
  await pg.exec(`
create role service_role; create role anon; create role authenticated;
create table usuarios(id uuid primary key default gen_random_uuid(),slug text,plan text,fecha_vencimiento date,estado_suscripcion text,premium_promo boolean default false);
create table referidos(invitado_slug text,premio_entregado_at timestamptz);
create table plan_cancelaciones_programadas(usuario_id uuid,plan text,fecha_fin date);
create table renovaciones_automaticas(usuario_id uuid,estado text);
create table compras_planes(usuario_id uuid,estado text,fecha_activada timestamptz);
create function aplicar_limites_plan(text,text) returns int language sql as 'select 0';
create function reducir_plan_gratis(uuid,text) returns void language sql as 'update public.usuarios set plan=''gratis'' where id=$1';
`);
  await pg.exec(
    fs.readFileSync(
      "supabase/migrations/20261212192000_premio_premium.sql",
      "utf8",
    ),
  );
  await pg.exec(fs.readFileSync("tests/premio-premium.sql", "utf8"));

  await pg.exec(
    "insert into usuarios(slug,plan) values ('a','gratis'),('b','gratis'),('c','premium'); insert into referidos(invitado_slug) values ('a'),('b'),('c')",
  );
  const notices = [];

  const t = {
    usuarios: [{ slug: "r", referral_code: "ABC123", email: "r@test" }],
    referidos: [],
    turnos: [],
  };
  const ctx = {
    process: { env: {} },
    supabase: db(t),
    app: { post() {} },
    rateLimit() {},
    cleanPhone: (x) => x,
    crearNotificacion() {},
    invalidateCache() {},
    console,
    finTurno: (
      await import(
        require("url").pathToFileURL(process.cwd() + "/api/booking-income.js")
      )
    ).finTurno,
  };
  vm.runInNewContext(
    s.match(/const esPlanVip = .*;/)[0] +
      s.match(/const calcularVencimiento = [\s\S]*?\n};/)[0] +
      s.slice(
        s.indexOf("const REFERIDOS_GRUPO_SIZE"),
        s.indexOf('app.get("/referidos/:slug"'),
      ),
    ctx,
  );
  ctx.crearNotificacion = (notice) => notices.push(notice);
  ctx.supabase.rpc = async (name, args) => {
    assert.equal(name, "adjudicar_referido");
    const { rows } = await pg.query(
      "select adjudicar_referido($1,$2) as premio",
      [args.p_slug, args.p_dias],
    );
    t.referidos.find(
      (r) => r.invitado_slug === args.p_slug,
    ).premio_entregado_at = new Date();
    return { data: rows[0].premio };
  };
  const add = (u) => ctx.registrarReferido(u, { referral_code: "abc123" });
  await add({ slug: "x", email: "R@test" });
  assert.equal(t.referidos.length, 0);
  for (const slug of "abcd") {
    const u = { slug, plan: slug === "c" ? "premium" : "gratis" };
    t.usuarios.push(u);
    await add(u);
    for (let i = 0; i < 75; i++)
      t.turnos.push({
        slug,
        fecha: "2025-01-01",
        hora: "10:00",
        estado: "confirmado",
        turnits_comisiones: [{ importe: 10, estado: "pendiente" }],
      });
  }
  assert.deepEqual(
    t.referidos.map((x) => x.grupo_nro),
    [1, 1, 1, 2],
  );
  t.turnos[0].ausente = true;
  const run = () => ctx.evaluarGrupoReferidos("r", 1);
  assert.equal((await run()).completo, false);
  t.turnos[0].ausente = false;
  const result = await run();
  assert.equal(result.completo, true);
  assert.equal(
    (await pg.query("select plan from usuarios where slug='a'")).rows[0].plan,
    "basico",
  );
  assert.equal((await run()).entregados.length, 0);
  const row = (
    await pg.query(
      "select plan,dias from usuarios join premios_basico_pendientes on usuario_id=id where slug='c'",
    )
  ).rows[0];
  assert.equal(row.plan, "premium");
  assert.equal(row.dias, 30);
  assert.ok(
    notices.some((n) => n.slug === "c" && n.mensaje.includes("Guardamos 30")),
  );
});
