import test from "node:test";
import assert from "node:assert/strict";
import { registerOtturn, verifyProposal } from "./otturn.js";

function fixture() {
  const routes = new Map();
  const app = {
    get() {},
    post(path, ...handlers) { routes.set(path, handlers.at(-1)); },
    put(path, ...handlers) { routes.set(path, handlers.at(-1)); }
  };
  const settings = { excepciones: ["2099-12-05", "2099-12-06"] };
  const db = {
    from(table) {
      let update;
      return {
        select() { return this; },
        eq(key, value) {
          if (key === "slug") assert.equal(value, "demo");
          if (key === "excepciones") assert.equal(value, JSON.stringify(settings.excepciones));
          return this;
        },
        is() { return {data:[{id:"s1",nombre:"Corte 2",precio:4000}]}; },
        single() { return {data:settings}; },
        update(patch) { update = patch; return this; },
        maybeSingle() {
          assert.equal(table, "usuarios");
          Object.assign(settings, update);
          return {data:{slug:"demo"}};
        }
      };
    }
  };
  registerOtturn({app, db, invalidateCache() {}, isQuoteMode: async () => false});
  async function call(path, body) {
    const req = { body, auth:{slug:"demo",negocioId:"owner"} };
    const res = { status(code) { this.code = code; return this; }, json(data) { return {code:this.code ?? 200,...data}; } };
    return routes.get("/otturn/"+path)(req, res);
  }
  return {call,settings};
}

test("jornada conserva otras fechas y rechaza una segunda confirmación desactualizada", async () => {
  const {call,settings} = fixture();
  const body = {fecha:"2099-12-05", inicio:"09:00", fin:"17:00", anterior:["2099-12-05"]};
  assert.equal((await call("jornada",{...body, fin:"08:00"})).code,400);
  assert.equal((await call("jornada",body)).success,true);
  assert.deepEqual(settings.excepciones,["2099-12-06",{fecha:body.fecha,type:"custom",slots:[[body.inicio,body.fin]]}]);
  assert.equal((await call("jornada",body)).code,409);
});

test("precio por id valida servicio e importe antes de firmar", async () => {
  const {call} = fixture();
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only";
  try {
    const propose = (id,value) => call("mensaje",{mensaje:"Cambiar precio", precioServicio:{id,value}});
    assert.equal((await propose("otro",9000)).code,404);
    assert.equal((await propose("s1",10)).code,400);
    const result = await propose("s1",9000);
    assert.equal(verifyProposal(result.token,process.env.JWT_SECRET).value,9000);
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  }
});

test("duración por id valida minutos antes de preparar la propuesta", async () => {
  const { call } = fixture();
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only";
  try {
    const propose = value => call("mensaje", { mensaje: "Preparar cambio", duracionServicio: { id: "s1", value } });
    assert.equal((await propose(0)).code, 400);
    assert.equal((await propose(1441)).code, 400);
    const result = await propose(45);
    assert.equal(verifyProposal(result.token, process.env.JWT_SECRET).field, "duracion");
    assert.equal(verifyProposal(result.token, process.env.JWT_SECRET).value, 45);
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  }
});

test("la aclaración genérica es profesional y no da ejemplos", async () => {
  const {call} = fixture();
  const previousAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
  const previousToken = process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  try {
    const result = await call("comprender", {mensaje:"Necesito ayuda con esto"});
    assert.equal(result.understanding.reply, "No pude comprender tu mensaje. ¿Podrías aclarar qué necesitás?");
    assert.doesNotMatch(result.understanding.reply, /Pipi|por ejemplo|mové/i);
  } finally {
    if (previousAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = previousAccount;
    if (previousToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = previousToken;
  }
});
