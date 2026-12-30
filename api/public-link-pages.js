const site = "https://turnits.com";
const staticIndex = "https://turnits-web.onrender.com/index.html";
const genericImage = site + "/social-preview.jpg";
const escapeHtml = value => String(value).replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
);
const cleanText = value => typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
const limitText = (value, length) => Array.from(value).slice(0, length).join("");
const replacedMeta = /<meta\b[^>]*\b(?:name|property)=["'](?:description|og:(?:title|description|url|image(?::[\w-]+)?)|twitter:(?:title|description|image(?::alt)?))["'][^>]*>/gi;

function httpsImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function renderPublicLink(html, { kind, slug, profile, businessName }) {
  const agenda = kind === "agenda";
  const name = cleanText(profile?.nombre) || cleanText(businessName) || slug;
  const title = limitText(agenda ? "Agenda en " + slug : name + " | Turnits", 120);
  const description = limitText(cleanText(profile?.descripcion) ||
    (agenda ? "Reservá tu turno con " + name + " en Turnits." : "Conocé a " + name + " y reservá en Turnits."), 240);
  const banner = httpsImage(profile?.banner_url);
  const image = banner || genericImage;
  const alt = banner ? "Banner de " + name : "Turnits, agenda online";
  const url = site + (agenda ? "/agenda/" : "/") + encodeURIComponent(slug);
  const meta = (attr, key, value) => '<meta ' + attr + '="' + key + '" content="' + escapeHtml(value) + '" />';
  const tags = [
    "<title>" + escapeHtml(title) + "</title>",
    '<link rel="canonical" href="' + escapeHtml(url) + '" />',
    meta("name", "description", description),
    meta("property", "og:title", title),
    meta("property", "og:description", description),
    meta("property", "og:url", url),
    meta("property", "og:image", image),
    meta("property", "og:image:secure_url", image),
    meta("property", "og:image:alt", alt),
    meta("name", "twitter:title", title),
    meta("name", "twitter:description", description),
    meta("name", "twitter:image", image),
    meta("name", "twitter:image:alt", alt),
  ].join("\n    ");
  return html.replace(replacedMeta, "")
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, "")
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi, "")
    .replace(/<\/head>/i, () => "    " + tags + "\n  </head>");
}

export function publicLinkPages({ loadPublicBusiness, fetchImpl = fetch }) {
  let index;
  let loading;
  async function template() {
    if (index?.until > Date.now()) return index.html;
    if (!loading) {
      loading = (async () => {
        try {
          const response = await fetchImpl(staticIndex, { signal: AbortSignal.timeout(3500) });
          if (!response.ok) throw new Error("Static HTML unavailable");
          const html = await response.text();
          if (!html.includes("</head>") || !html.includes('id="root"')) throw new Error("Invalid static HTML");
          index = { html, until: Date.now() + 30000 };
        } catch (error) {
          if (!index) throw error;
        }
        return index.html;
      })().finally(() => { loading = undefined; });
    }
    return loading;
  }

  return async (req, res) => {
    const { kind, slug } = req.params;
    if (!["agenda", "perfil"].includes(kind) || !/^[a-z0-9][a-z0-9-]{1,59}$/.test(slug)) return res.sendStatus(404);
    const [page, business] = await Promise.allSettled([template(), loadPublicBusiness(slug, kind)]);
    if (page.status === "rejected") return res.status(503).type("text").send("La página no está disponible en este momento.");
    const data = business.status === "fulfilled" ? business.value : null;
    res.set("Cache-Control", "public, max-age=0, must-revalidate");
    return res.type("html").send(data ? renderPublicLink(page.value, { kind, slug, ...data }) : page.value);
  };
}
