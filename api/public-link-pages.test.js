import test from "node:test";
import assert from "node:assert/strict";
import { publicLinkPages, renderPublicLink } from "./public-link-pages.js";

const template = '<html><head><meta property="og:image" content="old.jpg"><meta property="og:image:width" content="1200"><meta name="description" content="Original"><title>Turnits</title></head><body><div id="root"></div><script src="/assets/app.js"></script></body></html>';

test("agenda preview uses the public profile and preserves the app HTML", () => {
  const html = renderPublicLink(template, {
    kind: "agenda", slug: "barberia",
    profile: { nombre: 'La "Barbería"', descripcion: "Cortes <clásicos> & barba", banner_url: "https://example.com/banner.png?v=1&w=2" },
  });
  assert.match(html, /<title>Agenda en barberia<\/title>/);
  assert.match(html, /https:\/\/turnits\.com\/agenda\/barberia/);
  assert.match(html, /Cortes &lt;clásicos&gt; &amp; barba/);
  assert.match(html, /https:\/\/example\.com\/banner\.png\?v=1&amp;w=2/);
  assert.doesNotMatch(html, /old\.jpg|og:image:width/);
  assert.ok(html.includes('<script src="/assets/app.js"></script>'));
});

test("profiles have a canonical link and safe default image", () => {
  const html = renderPublicLink(template, {
    kind: "perfil", slug: "barberia", businessName: "La Barbería",
    profile: { banner_url: "javascript:alert(1)" },
  });
  assert.match(html, /<title>La Barbería \| Turnits<\/title>/);
  assert.match(html, /rel="canonical" href="https:\/\/turnits\.com\/barberia"/);
  assert.match(html, /https:\/\/turnits\.com\/social-preview\.jpg/);
  assert.doesNotMatch(html, /javascript:/);
});

test("shares use fresh profile data and keep the default for unavailable profiles", async () => {
  let name = "Antes";
  let fetched = 0;
  const handler = publicLinkPages({
    loadPublicBusiness: async slug => slug === "barberia" ? { profile: { nombre: name } } : null,
    fetchImpl: async () => { fetched++; return { ok: true, text: async () => template }; },
  });
  const request = slug => {
    const response = { set() { return this; }, type() { return this; }, send(html) { return html; } };
    return handler({ params: { kind: "perfil", slug } }, response);
  };
  assert.match(await request("barberia"), /Antes/);
  name = "Después";
  assert.match(await request("barberia"), /Después/);
  assert.equal(await request("oculto"), template);
  assert.equal(fetched, 1);
});
