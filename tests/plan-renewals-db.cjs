const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");

test("recurring payments serialize with manual checkout and extend access once", async () => {
  const { PGlite } = require(process.env.PGLITE_MODULE_PATH || "@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table usuarios (id uuid primary key, slug text, plan text, estado_suscripcion text,
        fecha_vencimiento date, premium_promo boolean default false);
      create table compras_planes (usuario_id uuid, estado text);
      create table renovaciones_procesadas (payment_id text primary key, slug text);
      create function aplicar_limites_plan(text, text) returns int language sql as 'select 0';
      grant all on usuarios, compras_planes to service_role;
    `);
    await db.exec(fs.readFileSync("supabase/migrations/20261128230909_renovacion_automatica_planes.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261129031332_cambio_plan_suscripcion.sql", "utf8"));
    const id = "01234567-8910-4321-9123-012345678912";
    const renewal = async () => (await db.query("select preparar_renovacion_automatica($1, 'basico', 19900) as payload", [id])).rows[0].payload;
    const debit = "2024-02-29T03:00:00Z";
    const apply = async (subscription, invoice, payment, amount) =>
      (await db.query("select acreditar_cuota_plan_automatico($1,$2,$3,$4,$5) as applied",
        [subscription, invoice, payment, amount, debit])).rows[0].applied;

    await db.query("insert into usuarios values ($1,'negocio','basico','activo',date '2024-02-28',false)", [id]);
    await db.exec("set role service_role");
    await db.query("insert into compras_planes values ($1,'pending')", [id]);
    await assert.rejects(renewal(), /Terminá o cancelá/);
    await db.exec("update compras_planes set estado = 'cancelled'");
    const first = await renewal();
    const repeated = await renewal();
    assert.equal(first.creada, true);
    assert.equal(repeated.creada, false);
    assert.equal(repeated.fila.id, first.fila.id);
    await assert.rejects(db.query("insert into compras_planes values ($1,'nuevo')", [id]), /Cancelá o completá/);
    await assert.rejects(db.exec("update usuarios set plan='premium'"), /Cancelá la renovación/);
    await assert.rejects(apply(first.fila.id, "invoice", "payment", 100), /no coincide/);
    assert.equal(await apply(first.fila.id, "invoice", "payment", 19900), true);
    assert.equal(await apply(first.fila.id, "invoice", "payment-retry", 19900), false);
    assert.equal(await apply(first.fila.id, "invoice-retry", "payment", 19900), false);
    assert.equal((await db.exec("select fecha_vencimiento::text as expiry from usuarios"))[0].rows[0].expiry, "2024-03-29");
    await db.exec("update renovaciones_automaticas set estado = 'cancelled'");
    await db.query("insert into compras_planes values ($1,'nuevo')", [id]);
    await db.exec("update compras_planes set estado='cancelled'");
    const change = async (plan, amount, accepted) =>
      (await db.query("select preparar_renovacion_automatica($1,$2,$3,$4) as payload", [id, plan, amount, accepted])).rows[0].payload;
    const upgrade = await change("premium", 49900, false);
    assert.equal(upgrade.fila.plan_origen, "basico");
    assert.equal((await db.exec("select plan from usuarios"))[0].rows[0].plan, "basico");
    assert.equal(await apply(upgrade.fila.id, "upgrade", "payment-upgrade", 49900), true);
    assert.equal((await db.exec("select plan from usuarios"))[0].rows[0].plan, "premium");
    await assert.rejects(change("basico", 19900, true), /Gestioná la suscripción existente/);
    await assert.rejects(db.exec("update usuarios set plan='basico'"), /Cancelá la renovación/);
    await db.exec("update renovaciones_automaticas set estado='cancelled'");
    await assert.rejects(change("basico", 19900, false), /Confirmá la reducción/);
    const downgrade = await change("basico", 19900, true);
    assert.equal(await apply(downgrade.fila.id, "downgrade", "payment-downgrade", 19900), true);
    assert.equal((await db.exec("select plan from usuarios"))[0].rows[0].plan, "basico");
    assert.equal(await apply(downgrade.fila.id, "downgrade", "payment-downgrade", 19900), false);
    await db.exec("reset role; set role authenticated");
    await assert.rejects(db.exec("select * from renovaciones_automaticas"), /permission denied/);
    await assert.rejects(renewal(), /permission denied/);
    await assert.rejects(change("premium", 49900, true), /permission denied/);
  } finally { await db.close(); }
});
