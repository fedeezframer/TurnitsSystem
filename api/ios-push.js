import { connect } from "node:http2";
import { createPrivateKey } from "node:crypto";
import jwt from "jsonwebtoken";

const bundleId = "com.turnits.business";
const tokenLifetime = 45 * 60 * 1000;
let providerToken;
let providerTokenExpiresAt = 0;

export function apnsConfigured() {
  return Boolean(process.env.APNS_TEAM_ID && process.env.APNS_KEY_ID && process.env.APNS_KEY_P8_BASE64);
}

function authorization() {
  if (providerToken && Date.now() < providerTokenExpiresAt) return providerToken;
  const key = createPrivateKey(Buffer.from(process.env.APNS_KEY_P8_BASE64, "base64"));
  providerToken = jwt.sign({}, key, {
    algorithm: "ES256",
    issuer: process.env.APNS_TEAM_ID,
    keyid: process.env.APNS_KEY_ID,
  });
  providerTokenExpiresAt = Date.now() + tokenLifetime;
  return providerToken;
}

export async function sendIosPush(tokens, alert) {
  if (!tokens.length || !apnsConfigured()) return [];
  const bearer = authorization();
  const client = connect("https://api.push.apple.com", { settings: { enablePush: false } });
  const payload = JSON.stringify({ aps: { alert, sound: "default" } });
  client.on("error", error => console.error("APNs connection:", error.code || error.name));
  const timeout = setTimeout(() => client.destroy(new Error("APNs connection timed out")), 8000);
  try {
    return await Promise.all(tokens.map(token => new Promise(resolve => {
      const request = client.request({
        ":method": "POST",
        ":path": "/3/device/" + token,
        authorization: "bearer " + bearer,
        "apns-topic": bundleId,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "content-type": "application/json",
      });
      let status;
      let response = "";
      request.setEncoding("utf8");
      request.on("response", headers => { status = headers[":status"]; });
      request.on("data", chunk => { response += chunk; });
      request.on("end", () => {
        if (status === 410) resolve(token);
        else {
          if (status !== 200) console.error("APNs rejected notification:", status, response);
          resolve(null);
        }
      });
      request.on("error", error => {
        console.error("APNs stream:", error.code || error.name);
        resolve(null);
      });
      request.end(payload);
    }))).then(results => results.filter(Boolean));
  } finally {
    clearTimeout(timeout);
    client.close();
  }
}
