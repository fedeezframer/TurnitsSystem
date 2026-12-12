import { verifyQuoteWebhook } from "./quote-payments.js";

const states = new Set(["pending", "authorized", "paused", "cancelled"]);
const terminalError = new Set([400, 401, 403, 422]);
const safeId = (value) => /^[a-z0-9]{1,80}$/i.test(String(value ?? ""));
const localId = (value) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(String(value ?? ""));
const read = ({ data, error }) => { if (error) throw error; return data; };
const conflict = (message) => Object.assign(new Error(message), { publicMessage: message, status: 409 });
const subscriptionReason = plan => `Turnits — Plan ${plan === "basico" ? "Básico" : "Premium"} mensual`;
const PENDING_CHECKOUT_MS = 10 * 60 * 1000;

function checkoutLink(value) {
  try {
    const url = new URL(value);
    return url.origin === "https://www.mercadopago.com.ar" && url.pathname === "/subscriptions/checkout"
      ? url.href : null;
  } catch { return null; }
}

export function registerPlanRenewals({
  app, db, fetch, requireAuth, limiter, userBySlug, planPrice,
  panelUrl, invalidateCache, notify, env = process.env, clock = Date.now,
}) {
  const token = env.MP_SUBSCRIPTIONS_ACCESS_TOKEN;
  const secret = env.MP_SUBSCRIPTIONS_WEBHOOK_SECRET;
  const configured = Boolean(token && secret);
  const enabled = configured && env.MP_SUBSCRIPTIONS_ENABLED === "true";
  const table = () => db.from("renovaciones_automaticas");
  const current = async (userId) => read(await table().select("*").eq("usuario_id", userId).neq("estado", "cancelled").maybeSingle());
  const lookup = async (id) => read(await table().select("*").eq("id", id).maybeSingle());
  const localForProvider = async (remote) => {
    if (!localId(remote.external_reference)) return null;
    return lookup(remote.external_reference);
  };
  const panelData = (row) => row && ({
    checkout_id: row.id,
    plan: row.plan, importe: row.importe, estado: row.estado,
    siguiente_cobro: row.siguiente_cobro, ultimo_estado_pago: row.ultimo_estado_pago,
    enlace: row.estado === "pending" ? checkoutLink(row.enlace) : null,
  });
  const expiredCheckout = row => row?.estado === "pending" &&
    Number.isFinite(Date.parse(row.creada_at)) && clock() - Date.parse(row.creada_at) >= PENDING_CHECKOUT_MS;

  async function provider(path, body, method = "POST") {
    const response = await fetch("https://api.mercadopago.com" + path, {
      method: body ? method : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.timeout(10000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const message = typeof data?.message === "string" ? data.message : "";
      const providerIssue = /\bstatus\b/i.test(message) ? "status" : /\breason\b/i.test(message) ? "reason" : "other";
      throw Object.assign(new Error("Mercado Pago rechazó la operación."), {
        providerStatus: response.status,
        providerMethod: body ? method : "GET",
        providerIssue,
      });
    }
    return response.json();
  }

  async function sync(row, remote) {
    if (!safeId(remote.id) || remote.external_reference !== row.id
        || (row.proveedor_id && row.proveedor_id !== remote.id)) throw new Error("Referencia de suscripción inválida");
    const estado = remote.status === "canceled" ? "cancelled" : remote.status;
    const recurring = remote.auto_recurring;
    if (!states.has(estado) || !recurring || recurring.currency_id !== "ARS"
        || Number(recurring.frequency) !== 1 || recurring.frequency_type !== "months"
        || Number(recurring.transaction_amount) !== Number(row.importe)) throw new Error("Condiciones de suscripción inválidas");
    const next = remote.next_payment_date;
    const values = {
      proveedor_id: remote.id, estado, enlace: checkoutLink(remote.init_point) || row.enlace,
      siguiente_cobro: estado === "cancelled" ? null : Number.isFinite(Date.parse(next)) ? next : row.siguiente_cobro,
    };
    const updated = read(await table().update(values).eq("id", row.id).neq("estado", "cancelled").select("*").maybeSingle());
    return updated || await lookup(row.id);
  }

  async function applyInvoice(invoice) {
    if (!safeId(invoice.preapproval_id) || !safeId(invoice.id)) return;
    let row = read(await table().select("*").eq("proveedor_id", invoice.preapproval_id).maybeSingle());
    if (!row) {
      const remote = await provider("/preapproval/" + invoice.preapproval_id);
      const local = await localForProvider(remote);
      if (!local) return;
      row = await sync(local, remote);
    }
    if (invoice.currency_id !== "ARS" || Number(invoice.transaction_amount) !== Number(row.importe)
        || !Number.isFinite(Date.parse(invoice.debit_date))) throw new Error("Datos de cuota inválidos");
    const payment = invoice.payment;
    if (payment?.status === "approved" && safeId(payment.id)) {
      const applied = read(await db.rpc("acreditar_cuota_plan_automatico", {
        p_suscripcion: row.id, p_factura: String(invoice.id), p_payment: String(payment.id),
        p_importe: row.importe, p_debito: invoice.debit_date,
      }));
      if (applied) {
        const user = read(await db.from("usuarios").select("slug").eq("id", row.usuario_id).single());
        invalidateCache(user.slug);
      }
    } else if (payment?.status === "rejected") {
      const rejected = read(await table().update({ ultimo_estado_pago: "rejected", ultimo_debito: invoice.debit_date })
        .eq("id", row.id).or(`ultimo_debito.is.null,ultimo_debito.lt.${new Date(invoice.debit_date).toISOString()}`)
        .select("id").maybeSingle());
      if (rejected) {
        const user = read(await db.from("usuarios").select("slug").eq("id", row.usuario_id).single());
        await notify(user.slug);
      }
    }
  }

  const respond = (handler) => async (req, res) => {
    res.set("Cache-Control", "no-store");
    try { res.json({ success: true, ...await handler(req) }); }
    catch (error) {
      console.error("Turnits / renovación automática:", error.code || error.providerStatus || error.name, error.providerMethod || "", error.providerIssue || "");
      const message = error.publicMessage || (error.code === "P0001" ? error.message : "No pudimos completar la operación con Mercado Pago. Volvé a intentar.");
      res.status(error.status || (error.code === "P0001" ? 409 : 503)).json({ success: false, error: message });
    }
  };

  app.get("/suscripcion/:slug/automatica", requireAuth, respond(async (req) => {
    if (!configured) return { disponible: false, suscripcion: null };
    const user = await userBySlug(req.params.slug);
    let row = await current(user.id);
    if (row?.proveedor_id) {
      try { row = await sync(row, await provider("/preapproval/" + row.proveedor_id)); }
      catch { /* Keep the last verified status if Mercado Pago is temporarily unavailable. */ }
    }
    row = await expireCheckout(user, row);
    return {
      disponible: enabled, suscripcion: row?.estado === "cancelled" ? null : panelData(row),
      precios: enabled ? { basico: planPrice("basico"), premium: planPrice("premium") } : undefined,
    };
  }));

  app.post("/suscripcion/:slug/automatica", limiter, requireAuth, respond(async (req) => {
    if (!enabled) throw conflict("La renovación automática todavía no está habilitada.");
    const user = await userBySlug(req.params.slug);
    const plan = req.body?.plan;
    if (!["basico", "premium"].includes(plan) || req.body?.autorizacion !== true) throw conflict("Elegí un plan y confirmá el cobro mensual.");
    await expireCheckout(user, await current(user.id));
    const { fila, creada } = read(await db.rpc("preparar_renovacion_automatica", {
      p_usuario: user.id, p_plan: plan, p_importe: planPrice(plan),
      p_acepta_reduccion: req.body?.acepta_reduccion === true,
    }));
    if (!creada) return { suscripcion: panelData(fila) };
    const start = Date.parse(fila.siguiente_cobro);
    try {
      const remote = await provider("/preapproval", {
        reason: subscriptionReason(plan),
        external_reference: fila.id, payer_email: user.email,
        auto_recurring: {
          frequency: 1, frequency_type: "months", transaction_amount: Number(fila.importe), currency_id: "ARS",
          ...(start > clock() ? { start_date: new Date(start).toISOString() } : {}),
        },
        back_url: `${panelUrl.replace(/\/+$/, "")}/${encodeURIComponent(user.slug)}`, status: "pending",
      });
      return { suscripcion: panelData(await sync(fila, remote)) };
    } catch (error) {
      if (terminalError.has(error.providerStatus)) {
        read(await table().update({ estado: "cancelled" }).eq("id", fila.id).eq("estado", "creating").is("proveedor_id", null));
      }
      // A timeout can mean the authorization exists. Keep the reservation until its signed webhook arrives.
      throw error;
    }
  }));

  async function cancelAutomatic(user, checkoutId, onlyPending) {
    if (!configured) throw conflict("La renovación automática no está disponible.");
    if ((onlyPending || checkoutId !== undefined) && !localId(checkoutId)) throw conflict("Volvé a elegir el plan para actualizar el checkout.");
    const row = await current(user.id);
    if (!row) return { suscripcion: null };
    if (checkoutId && checkoutId !== row.id) throw conflict("El checkout cambió. Volvé a elegir el plan.");
    if (!row.proveedor_id) throw conflict("Mercado Pago está preparando el checkout. Volvé a intentar en unos segundos.");
    const path = "/preapproval/" + row.proveedor_id;
    const hasPayments = remote => Boolean(remote?.summarized?.last_charged_date) || Number(remote?.summarized?.charged_quantity) > 0;
    const activeMessage = "Ya hay una suscripción activa en Mercado Pago. Revisá tu plan antes de cambiar.";
    const verifyBeforeCancel = async () => {
      const remote = await provider(path);
      const verified = await sync(row, remote);
      if (onlyPending && (verified.ultimo_estado_pago || hasPayments(remote) ||
          !["pending", "cancelled"].includes(verified.estado))) throw conflict(activeMessage);
      return { remote, cancelled: verified.estado === "cancelled" };
    };
    if (onlyPending && (row.estado !== "pending" || row.ultimo_estado_pago)) throw conflict(activeMessage);
    const previous = await verifyBeforeCancel();
    if (previous.cancelled) return { suscripcion: null };
    const reason = previous.remote.reason || subscriptionReason(row.plan);
    let remote;
    try {
      remote = await provider(path, { status: "cancelled", reason }, "PUT");
    } catch (error) {
      if (error.providerStatus !== 400 && error.providerStatus !== 422) throw error;
      // Recheck the subscription before retrying with the alternate status spelling.
      const latest = await verifyBeforeCancel();
      if (latest.cancelled) return { suscripcion: null };
      remote = await provider(path, { status: "canceled", reason: latest.remote.reason || reason }, "PUT");
    }
    const chargeDuringCancel = hasPayments(remote);
    if (!remote?.auto_recurring || !remote.external_reference) remote = await provider(path);
    const updated = await sync(row, remote);
    if (updated.estado !== "cancelled") throw new Error("Cancelación no confirmada");
    if (onlyPending && (updated.ultimo_estado_pago || chargeDuringCancel || hasPayments(remote))) throw conflict("Mercado Pago registró un cobro. Revisá tu plan antes de volver a pagar.");
    return { suscripcion: null };
  }

  async function expireCheckout(user, row) {
    if (!expiredCheckout(row)) return row;
    if (!row.proveedor_id) throw new Error("No pudimos verificar el enlace anterior. Volvé a intentar.");
    try { await cancelAutomatic(user, row.id, true); }
    catch (error) {
      const latest = await current(user.id);
      if (latest?.estado !== "pending") return latest;
      throw error;
    }
    return null;
  }

  if (enabled) {
    const expireOldLinks = async () => {
      const stale = read(await table().select("*").eq("estado", "pending")
        .lt("creada_at", new Date(clock() - PENDING_CHECKOUT_MS).toISOString()).limit(100));
      for (const row of stale || []) {
        try {
          const user = read(await db.from("usuarios").select("id,slug").eq("id", row.usuario_id).single());
          await expireCheckout(user, row);
        } catch (error) { console.error("Turnits / enlace de suscripción vencido:", error.code || error.providerStatus || error.name); }
      }
    };
    setInterval(() => { void expireOldLinks().catch(error => console.error("Turnits / limpieza de suscripciones:", error.code || error.name)); }, 60_000).unref();
    void expireOldLinks().catch(error => console.error("Turnits / limpieza de suscripciones:", error.code || error.name));
  }

  app.post("/suscripcion/:slug/automatica/cancelar", limiter, requireAuth, respond(async (req) => {
    return cancelAutomatic(await userBySlug(req.params.slug), req.body?.checkout_id, req.body?.solo_pendiente === true);
  }));

  app.post("/suscripcion/:slug/canjear-basico", limiter, requireAuth, respond(async (req) => {
    if (req.auth?.rol !== "owner" || req.auth.slug !== req.params.slug)
      throw conflict("Solo el titular puede canjear el premio.");
    if (req.body?.confirmar !== true) throw conflict("Confirmá el cambio a Básico.");
    const user = await userBySlug(req.params.slug);
    const redeem = async verify => read(await db.rpc("canjear_basico_referido", {
      p_usuario_id: user.id, p_verificar: verify,
    }));
    await redeem(true);
    const subscription = await current(user.id);
    if (subscription) await cancelAutomatic(user, subscription.id);
    const fecha_vencimiento = await redeem(false);
    invalidateCache(user.slug);
    return { plan: "basico", fecha_vencimiento };
  }));

  app.post("/suscripcion/:slug/cancelar-al-vencimiento", limiter, requireAuth, respond(async (req) => {
    if (req.auth?.rol && req.auth.rol !== "owner") throw conflict("Solo el titular puede cancelar la suscripción.");
    const user = await userBySlug(req.params.slug);
    if (!["basico", "premium"].includes(user.plan) || !/^\d{4}-\d{2}-\d{2}$/.test(String(user.fecha_vencimiento || ""))) throw conflict("No hay un período pago vigente para cancelar.");
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(clock()));
    if (user.fecha_vencimiento < today) throw conflict("El período ya terminó. Volvé a entrar al panel para elegir un plan.");
    const scheduled = read(await db.from("plan_cancelaciones_programadas").select("plan,fecha_fin").eq("usuario_id", user.id).maybeSingle());
    if (scheduled) return { cancelacion_programada: { plan: scheduled.plan, fecha_fin: scheduled.fecha_fin } };
    const pending = read(await db.from("compras_planes").select("id").eq("usuario_id", user.id).in("estado", ["nuevo", "procesando", "pending", "unknown"]).limit(1));
    if (pending?.length) throw conflict("Hay un pago en curso. Terminá o cancelá ese pago antes de solicitar la baja.");
    if (await current(user.id)) await cancelAutomatic(user);
    const { error } = await db.from("plan_cancelaciones_programadas").upsert({ usuario_id: user.id, plan: user.plan, fecha_fin: user.fecha_vencimiento }, { onConflict: "usuario_id" });
    if (error) throw error;
    return { cancelacion_programada: { plan: user.plan, fecha_fin: user.fecha_vencimiento } };
  }));

  app.post("/webhook/suscripciones-turnits", async (req, res) => {
    if (!configured) return res.sendStatus(503);
    const id = req.query["data.id"];
    if (!verifyQuoteWebhook(req.headers, id, secret, clock()) || String(req.body?.data?.id) !== id) return res.sendStatus(401);
    try {
      if (req.body.type === "subscription_preapproval") {
        const remote = await provider("/preapproval/" + id);
        const row = await localForProvider(remote);
        if (row) await sync(row, remote);
      } else if (req.body.type === "subscription_authorized_payment") {
        await applyInvoice(await provider("/authorized_payments/" + id));
      } else if (req.body.type === "payment") {
        // Some issuers send the final status via the Payments event.
        const invoices = await provider("/authorized_payments/search?" + new URLSearchParams({ payment_id: id }));
        for (const invoice of invoices.results || []) if (String(invoice.payment?.id) === id) await applyInvoice(invoice);
      }
      return res.sendStatus(200);
    } catch (error) {
      console.error("Turnits / aviso de renovación automática:", error.code || error.providerStatus || error.name);
      return res.sendStatus(503);
    }
  });

  return async (userId) => configured && Boolean(await current(userId));
}
