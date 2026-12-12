import { createCipheriv, createDecipheriv, createPublicKey, hkdfSync, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

const issuer = "https://appleid.apple.com";
const clientId = "com.turnits.business";


export function appleSignInConfigured(env = process.env) {
  return Boolean(env.APPLE_SIGN_IN_PRIVATE_KEY_BASE64 && env.APPLE_SIGN_IN_KEY_ID && env.APPLE_SIGN_IN_TEAM_ID && env.JWT_SECRET);
}

let keys = [];
let expiresAt = 0;
let requestKeys;
async function getKeys() {
  if (Date.now() < expiresAt) return keys;
  requestKeys ??= (async () => {
    try {
      const res = await fetch(issuer + "/auth/keys", { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error("Apple keys unavailable");
      const body = await res.json();
      if (!Array.isArray(body.keys)) throw new Error("Invalid Apple keys");
      keys = body.keys;
      expiresAt = Date.now() + 5 * 60 * 1000;
      return keys;
    } finally {
      requestKeys = undefined;
    }
  })();
  return requestKeys;
}

export async function verifiedAppleSubject(token, nonce, audience = clientId) {
  const decoded = jwt.decode(token, { complete: true });
  if (decoded?.header?.alg !== "RS256" || typeof decoded.header.kid !== "string") throw new Error("Invalid Apple header");
  const jwk = (await getKeys()).find(key => key.kid === decoded.header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("Unknown Apple signing key");
  const claims = jwt.verify(token, createPublicKey({ key: jwk, format: "jwk" }), {
    audience, issuer, algorithms: ["RS256"],
  });
  if ((nonce !== undefined && claims.nonce !== nonce) || typeof claims.exp !== "number" || typeof claims.sub !== "string" || !claims.sub) {
    throw new Error("Invalid Apple claims");
  }
  return claims.sub;
}

function makeClientSecret(audience, env = process.env) {
  return jwt.sign({}, Buffer.from(env.APPLE_SIGN_IN_PRIVATE_KEY_BASE64, "base64"), {
    algorithm: "ES256", keyid: env.APPLE_SIGN_IN_KEY_ID, issuer: env.APPLE_SIGN_IN_TEAM_ID,
    audience: issuer, subject: audience, expiresIn: "5m",
  });
}

async function applePost(path, fields, audience = clientId) {
  const body = new URLSearchParams({ ...fields, client_id: audience, client_secret: makeClientSecret(audience) });
  return fetch(issuer + path, { method: "POST", body, signal: AbortSignal.timeout(10000) });
}

function tokenKey() {
  return Buffer.from(hkdfSync("sha256", process.env.JWT_SECRET, "turnits-apple-login", "apple-refresh-token", 32));
}

export async function exchangeAppleCode(code, subject, audience = clientId, redirectURI) {
  const res = await applePost("/auth/token", { grant_type: "authorization_code", code, ...(redirectURI ? {redirect_uri:redirectURI} : {}) }, audience);
  if (!res.ok) throw new Error("Apple code exchange failed");
  const result = await res.json();
  if (typeof result.refresh_token !== "string" || typeof result.id_token !== "string" ||
      await verifiedAppleSubject(result.id_token, undefined, audience) !== subject) throw new Error("Apple code did not match identity");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify({ token: result.refresh_token, audience }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export async function revokeAppleToken(value) {
  const data = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", tokenKey(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  const raw = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  // Previously stored native tokens contain only the raw refresh token.
  const { token, audience } = raw.startsWith("{") ? JSON.parse(raw) : { token: raw, audience: clientId };
  const response = await applePost("/auth/revoke", { token, token_type_hint: "refresh_token" }, audience);
  if (!response.ok) throw new Error("Apple token revocation failed");
}
