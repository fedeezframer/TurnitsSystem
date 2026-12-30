import test from "node:test";
import assert from "node:assert/strict";
import { sendAccountEmail } from "./account-email.js";

const message = {
  to: "titular@example.com", name: "Ana", subject: "Confirmá tu correo",
  intro: "Pediste un cambio.", action: "Confirmar correo",
  url: "https://turnits.com/confirmar?token=abc", expiry: "Vence en una hora.",
  idempotencyKey: "email-change/test", apiKey: "test-key",
};

test("account mail uses Resend and waits for an accepted message", async () => {
  let request;
  const id = await sendAccountEmail({ ...message, fetchImpl: async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ id: "mail-id" }) };
  } });
  assert.equal(id, "mail-id");
  assert.equal(request.url, "https://api.resend.com/emails");
  assert.equal(request.options.headers["Idempotency-Key"], message.idempotencyKey);
  assert.equal(request.options.headers.Authorization, "Bearer test-key");
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.to, [message.to]);
  assert.match(body.text, /Confirmar correo: https:\/\/turnits.com/);
  assert.match(body.html, /Confirmar correo/);
  assert.match(body.html, /turnits\.com\/apple-touch-icon\.png/);
  assert.match(body.html, /SEGURIDAD DE TU CUENTA/);
});

test("account mail rejects missing configuration and unconfirmed responses", async () => {
  await assert.rejects(sendAccountEmail({ ...message, apiKey: "" }), /not configured/);
  await assert.rejects(sendAccountEmail({ ...message, fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), /did not confirm/);
  await assert.rejects(sendAccountEmail({ ...message, fetchImpl: async () => ({ ok: false, status: 429 }) }), /rejected/);
});

test("password code mail shows six digits without a reset link", async () => {
  let body;
  await sendAccountEmail({ ...message, code: "004219", action: undefined, url: undefined, fetchImpl: async (_url, options) => {
    body = JSON.parse(options.body);
    return { ok: true, json: async () => ({ id: "code-mail" }) };
  } });
  assert.match(body.text, /Código: 004219/);
  assert.match(body.html, /004219/);
  assert.doesNotMatch(body.text, /undefined/);
  assert.doesNotMatch(body.html, /undefined/);
  assert.doesNotMatch(body.html, /href="undefined"/);
});

test("account mail escapes user-controlled text and action URLs", async () => {
  let body;
  await sendAccountEmail({ ...message, name: '<Ana & Co>', url: 'https://turnits.com/?a=1&b="2"', fetchImpl: async (_url, options) => {
    body = JSON.parse(options.body);
    return { ok: true, json: async () => ({ id: "escaped-mail" }) };
  } });
  assert.match(body.html, /Hola, &lt;Ana &amp; Co&gt;\./);
  assert.match(body.html, /href="https:\/\/turnits\.com\/\?a=1&amp;b=&quot;2&quot;"/);
});
