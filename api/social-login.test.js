import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import jwt from "jsonwebtoken";

const source = readFileSync(new URL("./server.js", import.meta.url), "utf8");
const part = (a, b) =>
  source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
const routesCode =
  part("function emitirRegistroSocial(", "function leerRegistroSocial(") +
  part("async function datosSesionSocial(", "let googleClientPromise") +
  "registerGoogleRoutes(globalThis);\n" +
  part("const appleChallenges =", 'app.post([appleRoute + "/link"');
for (const provider of ["google", "apple"])
  for (const native of [true, false])
    for (const existing of [true, false]) {
      test(
        provider +
          " " +
          (native ? "iOS" : "web") +
          " " +
          (existing ? "panel" : "registro") +
          " una sola vez",
        async () => {
          const base = "/auth/" + (native ? "ios/" : "") + provider;
          const env = {
            JWT_SECRET: "test-secret",
            APPLE_WEB_CLIENT_ID: "test.web",
            GOOGLE_CLIENT_ID: "google.web",
          };
          const routes = new Map();
          const owner = {
            slug: "turnits-demo",
            id: "123",
            email: "demo@gmail.com",
            activo: true,
          };
          const binding = { usuario_id: owner.id, slug: owner.slug };
          let validations = 0,
            nonce;
          const ctx = {
            env,
            process: { env },
            jwt,
            crypto,
            console,
            JWT_EXPIRY: "1h",
            limiterAuth() {},
            isActivo: Boolean,
            app: {
              post(paths, ...handlers) {
                for (const p of paths) routes.set(p, handlers.slice(1));
              },
            },
            supabase: {
              from(table) {
                const rows = existing
                  ? [table === "usuarios" ? owner : binding]
                  : [];
                return {
                  select() {
                    return this;
                  },
                  eq() {
                    return this;
                  },
                  then(resolve) {
                    resolve({ data: rows });
                  },
                  maybeSingle() {
                    return { data: rows[0] };
                  },
                };
              },
            },
            appleSignInConfigured: () => true,
            async verifiedAppleSubject(token, n, aud) {
              validations++;
              assert.equal(n, nonce);
              assert.equal(aud, native ? undefined : env.APPLE_WEB_CLIENT_ID);
              return "sub";
            },
            async exchangeAppleCode(code, sub, aud, url) {
              assert.equal(
                url,
                native ? undefined : "https://turnits.com/login",
              );
              return "encrypted";
            },
            async verifyGoogle() {
              validations++;
              return {
                nonce,
                sub: "sub",
                email_verified: true,
                email: owner.email,
              };
            },
          };
          vm.runInNewContext(routesCode, ctx);
          async function call(path, body = {}) {
            const req = {
              path,
              body,
              headers: {
                origin: native
                  ? "capacitor://localhost"
                  : "https://turnits.com",
              },
              is: () => true,
            };
            const res = {
              setHeader() {},
              status(n) {
                this.http = n;
                return this;
              },
              json(v) {
                return { ...v, http: this.http || 200 };
              },
            };
            const [guard, run] = routes.get(path);
            return guard(req, res, () => run(req, res));
          }
          nonce = (await call(base + "/challenge")).nonce;
          assert.ok(nonce);
          const login = () =>
            call(base, {
              credential: "id",
              nonce,
              authorizationCode: "code",
              tipo_cuenta: "negocio",
            });
          const [r, duplicate] = await Promise.all([login(), login()]);
          assert.equal(validations, 1);
          assert.equal(duplicate.http, 401);
          if (existing) {
            assert.equal(r.success, true);
            assert.equal(r.slug, owner.slug);
            assert.equal(jwt.verify(r.token, env.JWT_SECRET).rol, "owner");
          } else {
            assert.equal(r.code, provider + "_registration_required");
            assert.equal(
              jwt.verify(r.registro_social, env.JWT_SECRET, {
                audience: "turnits-registro-negocio-social",
              }).provider,
              provider,
            );
          }
        },
      );
    }
