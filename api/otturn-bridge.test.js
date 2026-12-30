import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MODEL, interpretRemote, understandRemote } from "./otturn-bridge.js";
import { OTturnKnowledge, findOtturnFaq } from "./otturn-knowledge.js";

test("el set de 50 preguntas frecuentes devuelve respuesta de ayuda o abstención", () => {
  assert.equal(OTturnKnowledge.length, 50);
  for (const faq of OTturnKnowledge) {
    assert.equal(findOtturnFaq(faq.question), faq, faq.question);
    assert.ok(faq.answer.length > 20);
  }
  assert.equal(OTturnKnowledge.filter(item => item.supported).length, 25);
  assert.equal(OTturnKnowledge.filter(item => !item.supported).length, 25);
});

test("Workers AI se usa sin depender de la URL del túnel para interpretar", async () => {
  const previous = {
    account: process.env.CLOUDFLARE_ACCOUNT_ID,
    token: process.env.CLOUDFLARE_API_TOKEN,
    model: process.env.OTTURN_AI_MODEL,
    tunnel: process.env.OTTURN_BRIDGE_URL
  };
  const originalFetch = globalThis.fetch;
  process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  process.env.CLOUDFLARE_API_TOKEN = "test-token";
  process.env.OTTURN_AI_MODEL = "@cf/example/another-model";
  delete process.env.OTTURN_BRIDGE_URL;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return { ok: true, json: async () => ({ result: { response: JSON.stringify({ kind: "propose", id: "svc-1", field: "duracion", value: 45 }) } }) };
  };
  try {
    const intent = await interpretRemote("Corte dura 45", [{ id: "svc-1", nombre: "Corte" }]);
    assert.deepEqual(intent, { kind: "propose", id: "svc-1", field: "duracion", value: 45 });
    assert.match(request.url, /\/ai\/run\/@cf\/meta\/llama-3\.1-8b-instruct-fp8-fast$/);
    assert.equal(request.options.headers.Authorization, "Bearer test-token");
    assert.equal(request.options.signal.aborted, false);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous.account === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID; else process.env.CLOUDFLARE_ACCOUNT_ID = previous.account;
    if (previous.token === undefined) delete process.env.CLOUDFLARE_API_TOKEN; else process.env.CLOUDFLARE_API_TOKEN = previous.token;
    if (previous.model === undefined) delete process.env.OTTURN_AI_MODEL; else process.env.OTTURN_AI_MODEL = previous.model;
    if (previous.tunnel === undefined) delete process.env.OTTURN_BRIDGE_URL; else process.env.OTTURN_BRIDGE_URL = previous.tunnel;
  }
});

test("FAQ conocida responde sin llamar al modelo", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("FAQ should not call the model"); };
  try {
    const result = await understandRemote("¿Cómo comparto mi agenda?", {});
    assert.equal(result.intent, "help");
    assert.match(result.reply, /enlace público/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("la intención no inventa acciones cuando Workers AI no está configurado", async () => {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  try {
    await assert.rejects(() => understandRemote("hola", {}), /Workers AI not configured/);
  } finally {
    if (account === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID; else process.env.CLOUDFLARE_ACCOUNT_ID = account;
    if (token === undefined) delete process.env.CLOUDFLARE_API_TOKEN; else process.env.CLOUDFLARE_API_TOKEN = token;
  }
});
