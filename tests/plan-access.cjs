const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");
const ts = require("../web/node_modules/typescript");

test("a lapsed owner can pay or switch to Free while owner operations are locked", async () => {
  const { diasHastaVencer, planVencido, permiteRecuperarPlan } = await import("../api/plan-access.js");
  const midnight = Date.parse("2026-11-30T03:00:00Z");
  const dated = { plan: "basico", fecha_vencimiento: "2026-11-29" };
  assert.equal(diasHastaVencer(dated.fecha_vencimiento, midnight - 1), 1);
  assert.equal(planVencido(dated, midnight - 1), false);
  assert.equal(planVencido(dated, midnight), true);
  assert.equal(planVencido({ plan: "premium", fecha_vencimiento: null }, midnight), false);

  const source = fs.readFileSync("api/server.js", "utf8");
  const syntax = ts.createSourceFile("server.js", source, ts.ScriptTarget.Latest, true);
  const auth = syntax.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === "requireAuth");
  const owner = { slug: "shop", rol: "owner" };
  const account = { plan: "premium", fecha_vencimiento: "2000-01-01" };
  const requireAuth = vm.runInNewContext(auth.getText(syntax) + "\nrequireAuth", {
    process: { env: { JWT_SECRET: "fixture" } },
    jwt: { verify: () => owner },
    cleanSlug: value => value,
    planVencido,
    permiteRecuperarPlan,
    supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: account }) }) }) }) },
  });
  const access = async (method, path, slug = owner.slug) => {
    let result;
    let status;
    await requireAuth({ headers: { authorization: "Bearer fixture" }, params: { slug }, route: { path }, method }, {
      status(value) { status = value; return this; },
      json(body) { result = body.code ?? status; },
    }, () => { result = "allowed"; });
    return result;
  };
  assert.equal(await access("GET", "/agenda/:slug"), "plan_expired");
  assert.equal(await access("POST", "/admin/turnos/manual"), "plan_expired");
  assert.equal(await access("GET", "/suscripcion/:slug"), "allowed");
  assert.equal(await access("POST", "/suscripcion/:slug/automatica"), "allowed");
  assert.equal(await access("POST", "/renovacion/downgrade/:slug"), "allowed");
  assert.equal(await access("POST", "/renovacion/downgrade/:slug", "other"), 403);
  account.plan = "gratis";
  account.fecha_vencimiento = null;
  assert.equal(await access("GET", "/agenda/:slug"), "allowed");
  account.plan = "premium";
  account.fecha_vencimiento = "2099-12-31";
  assert.equal(await access("GET", "/agenda/:slug"), "allowed");
});
