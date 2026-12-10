import { MercadoPagoConfig, Preference } from "mercadopago";

export const PAQUETES_CREDITOS_MANUALES = [
  { creditos: 50, precio_ars: 9200 },
  { creditos: 125, precio_ars: 16700 },
  { creditos: 250, precio_ars: 29300 },
];

export function registerManualCredits({ app, supabase, requireAuth, limiterBooking, cleanSlug, paymentToken, apiUrl, panelUrl }) {
  const compraTable = () => supabase.from("creditos_manuales_compras");
  const dueño = (req, res, next) => req.auth.rol === "empleado" ? res.sendStatus(403) : next();

  app.get("/admin/creditos/:slug", requireAuth, dueño, async (req, res) => {
    const slug = cleanSlug(req.params.slug);
    const [{ data, error }, cuenta] = await Promise.all([
      supabase.rpc("saldo_creditos_manuales", { p_slug: slug }),
      supabase.from("usuarios").select("id").eq("slug", slug).maybeSingle(),
    ]);
    if (error || !data) return res.status(503).json({ error: "No pudimos consultar el saldo de créditos." });
    const ultima = cuenta.data ? await compraTable().select("cantidad")
      .eq("usuario_id", cuenta.data.id).not("acreditado_at", "is", null).is("revocado_at", null)
      .order("acreditado_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle() : null;
    if (cuenta.error || ultima?.error) console.error("No se pudo consultar la última compra de créditos:", cuenta.error?.code || ultima?.error?.code);
    res.set("Cache-Control", "no-store");
    res.json({ saldo: data, paquetes: PAQUETES_CREDITOS_MANUALES, compra_disponible: Boolean(paymentToken),
      ultima_compra: ultima?.data ? { creditos: ultima.data.cantidad } : null });
  });

  app.post("/admin/creditos/:slug/compra", requireAuth, dueño, limiterBooking, async (req, res) => {
    const paquete = PAQUETES_CREDITOS_MANUALES.find(item => item.creditos === req.body?.creditos);
    if (!paquete) return res.status(400).json({ error: "Elegí un paquete de créditos válido." });
    if (!paymentToken) return res.status(503).json({ error: "La compra de créditos no está disponible." });

    const slug = cleanSlug(req.params.slug);
    try {
      const { data: cuenta, error: cuentaError } = await supabase.from("usuarios").select("id,email").eq("slug", slug).single();
      if (cuentaError) throw cuentaError;
      const { data: compra, error } = await compraTable().insert({
        usuario_id: cuenta.id, cantidad: paquete.creditos, importe: paquete.precio_ars,
      }).select("id").single();
      if (error) throw error;
      const desdeCuenta = req.body?.origen === "cuenta";
      const retorno = desdeCuenta ? new URL("/app/cuenta", panelUrl)
        : new URL(panelUrl.replace(/\/+$/, "") + "/" + encodeURIComponent(slug));
      retorno.searchParams.set("seccion", desdeCuenta ? "plan" : "agenda");
      if (desdeCuenta) retorno.hash = "creditos";
      else retorno.searchParams.set("vista", "turnos");
      retorno.searchParams.set("compra_creditos", compra.id);
      const urlEstado = estado => {
        const url = new URL(retorno);
        url.searchParams.set("estado_creditos", estado);
        return url.href;
      };
      const preference = await new Preference(new MercadoPagoConfig({ accessToken: paymentToken })).create({
        body: {
          items: [{
            id: "creditos-manuales-" + paquete.creditos,
            title: paquete.creditos + " créditos de reservas manuales · Turnits",
            quantity: 1,
            currency_id: "ARS",
            unit_price: paquete.precio_ars,
          }],
          payer: { email: cuenta.email },
          external_reference: compra.id,
          metadata: { tipo: "creditos_manuales", usuario_id: cuenta.id },
          notification_url: apiUrl + "/webhook/creditos-manuales",
          back_urls: { success: urlEstado("confirmando"), pending: urlEstado("pendiente"), failure: urlEstado("cancelada") },
          auto_return: "approved",
          expires: true,
          expiration_date_to: new Date(Date.now() + 30 * 60_000).toISOString(),
        },
        requestOptions: { idempotencyKey: compra.id },
      });
      if (!preference.init_point) throw Error("Mercado Pago no devolvió un enlace.");
      res.status(201).json({ url: preference.init_point });
    } catch (error) {
      console.error("Error iniciando compra de créditos manuales:", error.code || error.name);
      res.status(502).json({ error: "No pudimos abrir Mercado Pago. Probá de nuevo." });
    }
  });

  app.get("/admin/creditos/:slug/compra/:id", requireAuth, dueño, async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.sendStatus(404);
    const { data: cuenta, error: cuentaError } = await supabase.from("usuarios").select("id")
      .eq("slug", cleanSlug(req.params.slug)).single();
    if (cuentaError) return res.sendStatus(503);
    const { data: compra, error } = await compraTable().select("acreditado_at,revocado_at,cantidad")
      .eq("id", req.params.id).eq("usuario_id", cuenta.id).maybeSingle();
    if (error) return res.sendStatus(503);
    if (!compra) return res.sendStatus(404);
    res.json({ estado: compra.revocado_at ? "revocada" : compra.acreditado_at ? "acreditada" : "pendiente", creditos: compra.cantidad });
  });

  app.post("/webhook/creditos-manuales", async (req, res) => {
    if (req.query.topic !== "payment" && req.body?.type !== "payment") return res.sendStatus(200);
    const pagoId = String(req.body?.data?.id || req.query.id || "");
    if (!paymentToken || !/^\d{1,32}$/.test(pagoId)) return res.sendStatus(200);
    try {
      const response = await fetch("https://api.mercadopago.com/v1/payments/" + pagoId, {
        headers: { Authorization: "Bearer " + paymentToken },
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 404) return res.sendStatus(200);
      if (!response.ok) return res.sendStatus(502);
      const pago = await response.json();
      const id = pago.external_reference || "";
      if (String(pago.id) !== pagoId || pago.live_mode !== true || pago.metadata?.tipo !== "creditos_manuales"
        || pago.currency_id !== "ARS" || !/^[0-9a-f-]{36}$/i.test(id)) return res.sendStatus(200);

      const { data: compra, error } = await compraTable().select("usuario_id,importe")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      if (!compra || compra.usuario_id !== pago.metadata.usuario_id || compra.importe !== Number(pago.transaction_amount)) {
        return res.sendStatus(200);
      }

      const ahora = new Date().toISOString();
      const revocado = ["refunded", "charged_back"].includes(pago.status);
      const aprobado = pago.status === "approved";
      if (revocado || aprobado) {
        const update = compraTable().update(revocado ? { pago_id: pagoId, revocado_at: ahora } : {
          pago_id: pagoId, acreditado_at: ahora,
        }).eq("id", id).is("revocado_at", null);
        const { error: updateError } = await (revocado
          ? update.or("pago_id.is.null,pago_id.eq." + pagoId)
          : update.is("pago_id", null));
        if (updateError) throw updateError;
      }
      res.sendStatus(200);
    } catch (error) {
      console.error("Error conciliando compra de créditos manuales:", error.code || error.name);
      res.sendStatus(502);
    }
  });
}
