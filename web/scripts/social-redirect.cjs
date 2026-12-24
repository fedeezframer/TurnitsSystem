const test = require("node:test"),
  assert = require("node:assert/strict"),
  vm = require("node:vm"),
  fs = require("node:fs"),
  ts = require("typescript");
const read = (f) => fs.readFileSync("src/" + f, "utf8"),
  l = read("migrated/Login.tsx");
const code = ts.transpile(
  read("shared/social-registration.ts").replaceAll("export ", "") +
    "\n" +
    l.slice(l.indexOf("const keys ="), l.indexOf("// Datos ficticios")) +
    "\n" +
    l.slice(
      l.indexOf("async function finishLogin"),
      l.indexOf("googleCallback.current = (credential"),
    ),
  { target: ts.ScriptTarget.ES2022 },
);
for (const provider of ["apple", "google"])
  for (const existing of [true, false])
    test(provider + " web " + (existing ? "panel" : "registro"), async () => {
      const urls = [],
        store = new Map(),
        noop = () => {},
        storage = {
          getItem: (k) => store.get(k),
          setItem: (k, v) => store.set(k, v),
          removeItem: (k) => store.delete(k),
        };
      const location = {
        origin: "https://turnits.com",
        search: "",
        assign: (u) => urls.push(u),
        replace: (u) => urls.push(u),
      };
      let calls = 0;
      const mock = async () => {
        calls++;
        return existing
          ? {
              success: true,
              token: "test",
              slug: "demo",
              email: "demo@example.org",
            }
          : {
              code: provider + "_registration_required",
              registro_social: "ticket",
            };
      };
      const ctx = {
        URL,
        URLSearchParams,
        AbortController,
        crypto,
        window: { location, setTimeout, clearTimeout },
        localStorage: storage,
        sessionStorage: storage,
        appConfig: {},
        apiUrl: "https://api.example.org",
        accountType: "negocio",
        registrationHref: "/registro?tipo=negocio",
        busy: {},
        request: {},
        leaving: {},
        setPassword: noop,
        setSuccess: noop,
        setMessage: noop,
        setLoading: noop,
        setAppleAttempt: noop,
        setGoogleAttempt: noop,
        safeMessagesReturn: noop,
        accesoNativo: false,
        appleLogin: mock,
        fetch: async () => ({ ok: existing, json: mock }),
      };
      vm.runInNewContext(code, ctx);
      const run = () =>
        provider === "apple"
          ? ctx.authenticateApple()
          : ctx.authenticateGoogle("token", "nonce");
      await Promise.all([run(), run()]);
      await run();
      assert.equal(calls, 1);
      assert.equal(urls.length, 1);
      const url = new URL(urls[0]);
      assert.equal(url.pathname, existing ? "/panel/demo" : "/registro");
      if (existing) assert.equal(store.get("access_token"), "test");
      else {
        location.search = url.search;
        assert.equal(ctx.readSocialRegistration().ticket, "ticket");
        assert.equal(ctx.readSocialRegistration().provider, provider);
        assert.ok(!url.href.includes("ticket"));
      }
    });
