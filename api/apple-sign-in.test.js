import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import jwt from "jsonwebtoken";
import { exchangeAppleCode, revokeAppleToken, verifiedAppleSubject } from "./apple-sign-in.js";

test("Apple sign-in verifies identity and stores a revocable encrypted token", async t => {
  const issuer = "https://appleid.apple.com";
  const appId = "com.turnits.business";
  const signing = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const client = generateKeyPairSync("ec", { namedCurve: "P-256" });
  process.env.APPLE_SIGN_IN_PRIVATE_KEY_BASE64 = Buffer.from(client.privateKey.export({ format: "pem", type: "pkcs8" })).toString("base64");
  process.env.APPLE_SIGN_IN_TEAM_ID = "TEAM123456";
  process.env.APPLE_SIGN_IN_KEY_ID = "KEY1234567";
  process.env.JWT_SECRET = "isolated-test-secret";
  const identity = (nonce, audience = appId) => jwt.sign({ nonce }, signing.privateKey, {
    issuer, audience, subject: "apple-subject", algorithm: "RS256", keyid: "apple-test", expiresIn: "10m",
  });
  let revoked, expected = appId;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.endsWith("/auth/keys")) {
      return Response.json({ keys: [{ ...signing.publicKey.export({ format: "jwk" }), kid: "apple-test" }] });
    }
    jwt.verify(options.body.get("client_secret"), client.publicKey, { algorithms: ["ES256"], audience: issuer, subject: expected });
    assert.equal(options.body.get("client_id"), expected);
    if (url.endsWith("/auth/token")) {
      assert.equal(options.body.get("code"), "one-use-code");
      if (expected !== appId) assert.equal(options.body.get("redirect_uri"), "https://turnits.com/login");
      return Response.json({ id_token: identity(undefined, expected), refresh_token: "refresh-secret" });
    }
    assert.ok(url.endsWith("/auth/revoke"));
    revoked = options.body.get("token");
    return new Response(null);
  });
  assert.equal(await verifiedAppleSubject(identity("once"), "once"), "apple-subject");
  await assert.rejects(verifiedAppleSubject(identity("once"), "other"));
  await assert.rejects(verifiedAppleSubject(identity("once", "wrong-app"), "once"));
  await assert.rejects(exchangeAppleCode("one-use-code", "other-subject"));
  const encrypted = await exchangeAppleCode("one-use-code", "apple-subject");
  assert.equal(Buffer.from(encrypted, "base64").includes("refresh-secret"), false);
  await revokeAppleToken(encrypted);
  assert.equal(revoked, "refresh-secret");
  expected = "com.turnits.test.web";
  const web = identity("once", expected);
  await assert.rejects(verifiedAppleSubject(web, "once"));
  assert.equal(await verifiedAppleSubject(web, "once", expected), "apple-subject");
  const stored = await exchangeAppleCode("one-use-code", "apple-subject", expected, "https://turnits.com/login");
  revoked = null;
  await revokeAppleToken(stored);
  assert.equal(revoked, "refresh-secret");
});
