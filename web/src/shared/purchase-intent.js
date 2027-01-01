// A purchase intent is only created by choosing a product on the catalog.
// The nonce binds the return URL to this tab, not to an arbitrary URL/price.
const KEY = "turnits-platform-purchase-intent-v1";
const NOTICE_KEY = "turnits-platform-purchase-notice-v1";
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const TTL = 45 * 60 * 1000;
const PLANS = new Set(["basico", "premium"]);
const PERIODS = new Set(["mensual", "anual"]);
const PACKS = new Set([50, 125, 250]);

export function validPurchaseSelection(value) {
    if (value?.tipo === "plan" && PLANS.has(value.plan) && PERIODS.has(value.periodo)) {
        return { tipo: "plan", plan: value.plan, periodo: value.periodo };
    }
    if (value?.tipo === "creditos" && PACKS.has(value.creditos)) {
        return { tipo: "creditos", creditos: value.creditos };
    }
    return null;
}

export function purchaseCatalogPath(selection) {
    return selection?.tipo === "creditos" ? "/planes#creditos" : "/planes";
}

export function beginPurchaseLogin(selection, options = {}) {
    const selected = validPurchaseSelection(selection);
    const params = new URLSearchParams({ tipo: "negocio", volver: purchaseCatalogPath(selection) });
    if (selected) {
        try {
            const storage = options.storage ?? sessionStorage;
            const nonce = options.nonce ?? crypto.randomUUID();
            const now = options.now ?? Date.now();
            if (!UUID.test(nonce)) throw Error("Identificador inválido");
            storage.setItem(KEY, JSON.stringify({ nonce, expires: now + TTL, selection: selected }));
            params.set("intencion", nonce);
        } catch { /* Catalog remains the safe fallback when storage is unavailable. */ }
    }
    return "/login?" + params;
}

export function readPurchaseLogin(search, options = {}) {
    try {
        const nonce = new URLSearchParams(search).get("intencion");
        if (!nonce || !UUID.test(nonce)) return null;
        const storage = options.storage ?? sessionStorage;
        const data = JSON.parse(storage.getItem(KEY) || "null");
        const now = options.now ?? Date.now();
        const selection = validPurchaseSelection(data?.selection);
        if (!selection || data.nonce !== nonce || !Number.isFinite(data.expires) || data.expires <= now || data.expires > now + TTL) return null;
        return { nonce, selection };
    } catch { return null; }
}

export function clearPurchaseLogin(intent, options = {}) {
    try {
        const storage = options.storage ?? sessionStorage;
        const current = JSON.parse(storage.getItem(KEY) || "null");
        if (current?.nonce === intent?.nonce) storage.removeItem(KEY);
    } catch {}
}

export function rememberPurchaseNotice(notice, options = {}) {
    if (!notice) return;
    try {
        const storage = options.storage ?? sessionStorage;
        storage.setItem(NOTICE_KEY, JSON.stringify({ notice, expires: (options.now ?? Date.now()) + 10 * 60 * 1000 }));
    } catch {}
}

export function takePurchaseNotice(options = {}) {
    try {
        const storage = options.storage ?? sessionStorage;
        const data = JSON.parse(storage.getItem(NOTICE_KEY) || "null");
        storage.removeItem(NOTICE_KEY);
        return typeof data?.notice === "string" && data.expires > (options.now ?? Date.now()) ? data.notice : "";
    } catch { return ""; }
}

// Successful authentication supplies the real owner slug/token. The server,
// not the intent/browser, determines price, availability and the purchase UUID.
export async function preparePurchaseAfterLogin({ selection, api, slug, token, checkoutPath, request = fetch }) {
    const chosen = validPurchaseSelection(selection);
    const fallback = purchaseCatalogPath(chosen);
    const review = notice => ({ path: fallback, notice });
    if (!chosen || !slug || !token) return review("Ingresá como titular de un negocio para continuar la compra.");
    const base = String(api).replace(/\/+$/, "");
    const authenticated = async (path, body) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await request(base + path, {
                method: body === undefined ? "GET" : "POST",
                cache: "no-store",
                headers: { Authorization: "Bearer " + token, ...(body === undefined ? {} : {"Content-Type": "application/json"}) },
                signal: controller.signal,
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data || data.success === false) throw Error("Compra no disponible");
            return data;
        } finally { clearTimeout(timer); }
    };
    const path = chosen.tipo === "plan" ? "/suscripcion/" + encodeURIComponent(slug) : "/admin/creditos/" + encodeURIComponent(slug);
    const finish = purchase => {
        if (!UUID.test(String(purchase?.id || ""))) throw Error("La compra no devolvió un identificador válido");
        return { path: checkoutPath(purchase.id, chosen.tipo, "planes"), notice: "" };
    };
    try {
        const account = await authenticated(path);
        // Resume the existing order instead of issuing another purchase.
        const activePurchase = chosen.tipo === "plan" ? account.compra : account.compra_activa;
        if (activePurchase?.id) return finish(activePurchase);
        if (chosen.tipo === "plan") {
            const billing = await authenticated(path + "/automatica");
            const order = { gratis: 0, basico: 1, premium: 2 };
            if (!Object.hasOwn(order, account.plan)) return review("Revisá tu plan actual antes de continuar.");
            if (billing.suscripcion || account.cambio_programado || account.cancelacion_programada ||
                order[chosen.plan] < order[account.plan] || account.reducciones?.[chosen.plan]?.miembros_a_eliminar?.length) {
                return review("Revisá tu suscripción o el cambio de plan antes de continuar con la compra.");
            }
        } else {
            if (!account.compra_disponible) return review("La compra de créditos no está disponible para tu cuenta. Revisá tu plan.");
            const planAccount = await authenticated("/suscripcion/" + encodeURIComponent(slug));
            if (planAccount.vencida === true) return review("Renová tu plan para comprar créditos.");
        }
        const offer = chosen.tipo === "plan" ? { plan: chosen.plan, periodo: chosen.periodo } : { creditos: chosen.creditos };
        const payload = { ...offer, medio: account.tarjeta_disponible === true ? "tarjeta" : "mercadopago", origen: "checkout", origen_checkout: "planes" };
        try {
            const created = await authenticated(path + "/compra", payload);
            return finish(created.compra);
        } catch {
            // A concurrent request or lost response may have created the purchase.
            // Read it back rather than issuing a second POST.
            try {
                const latest = await authenticated(path);
                const purchase = chosen.tipo === "plan" ? latest.compra : latest.compra_activa;
                if (purchase?.id) return finish(purchase);
            } catch {}
            return review("No pudimos preparar tu compra. Volvé a seleccionar el producto para continuar.");
        }
    } catch {
        return review(chosen.tipo === "creditos" ? "No pudimos preparar tus créditos. Revisá que tu plan esté vigente e intentá de nuevo." : "No pudimos preparar tu plan. Volvé a seleccionarlo para continuar.");
    }
}

export async function resumePurchaseLogin({ search, owner, api, slug, token, checkoutPath, request = fetch }) {
    const intent = readPurchaseLogin(search);
    if (!intent) return "";
    const result = owner
        ? await preparePurchaseAfterLogin({ selection: intent.selection, api, slug, token, checkoutPath, request })
        : { path: purchaseCatalogPath(intent.selection), notice: "Ingresá como titular del negocio para continuar la compra." };
    clearPurchaseLogin(intent);
    rememberPurchaseNotice(result.notice);
    return result.path;
}
