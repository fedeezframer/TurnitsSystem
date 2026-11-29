export const notificationDefaults = Object.freeze({ enabled: true, bookings: true, recommendations: true, system: true });
export const appearanceDefaults = Object.freeze({ theme: "light", large_text: false, font: "system", high_contrast: false });

export function notificationCategory(type) {
  if (type === "tip") return "recommendations";
  if (["sistema", "vencimiento", "pago_aprobado", "presupuesto_reintegrado"].includes(type)) return "system";
  return "bookings";
}

function normalized(row) {
  return {
    notifications: { ...notificationDefaults, ...(row?.notifications || {}) },
    appearance: { ...appearanceDefaults, ...(row?.appearance || {}) },
  };
}

export function registerAccountPreferences({ app, db, requireAuth, whatsappConfigured = false }) {
  async function userId(slug) {
    const { data, error } = await db.from("usuarios").select("id").eq("slug", slug).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return data.id;
  }
  async function current(id) {
    const { data, error } = await db.from("account_preferences").select("notifications,appearance").eq("usuario_id", id).maybeSingle();
    if (error) throw error;
    return normalized(data);
  }
  const owner = (req, res, next) => {
    if (req.auth?.rol && req.auth.rol !== "owner") return res.status(403).json({ success: false, error: "Solo el titular puede cambiar estas preferencias." });
    next();
  };
  app.get("/cuenta/:slug/preferencias", requireAuth, owner, async (req, res) => {
    try {
      const id = await userId(req.params.slug);
      if (!id) return res.status(404).json({ success: false, error: "Cuenta no encontrada." });
      res.set("Cache-Control", "no-store");
      res.json({ success: true, ...await current(id) });
    } catch (error) {
      console.error("Error leyendo preferencias de Cuenta:", error.message);
      res.status(503).json({ success: false, error: "No pudimos cargar tus preferencias." });
    }
  });
  app.put("/cuenta/:slug/preferencias", requireAuth, owner, async (req, res) => {
    const section = req.body?.section;
    const values = req.body?.values;
    const defaults = section === "notifications" ? notificationDefaults : section === "appearance" ? appearanceDefaults : null;
    if (!defaults || !values || typeof values !== "object" || Array.isArray(values) || Object.keys(values).length !== 1) return res.status(400).json({ success: false, error: "Preferencia inválida." });
    const [key] = Object.keys(values);
    const value = values[key];
    if (!(key in defaults) || (section === "notifications" && typeof value !== "boolean") ||
        (section === "appearance" && !(key === "theme" ? ["light", "dark"].includes(value) : key === "font" ? ["system", "sans", "serif"].includes(value) : typeof value === "boolean"))) {
      return res.status(400).json({ success: false, error: "Preferencia inválida." });
    }
    try {
      const id = await userId(req.params.slug);
      if (!id) return res.status(404).json({ success: false, error: "Cuenta no encontrada." });
      const previous = await current(id);
      const updated = { ...previous[section], [key]: value };
      const { error } = await db.from("account_preferences").upsert({ usuario_id: id, notifications: section === "notifications" ? updated : previous.notifications, appearance: section === "appearance" ? updated : previous.appearance, updated_at: new Date().toISOString() }, { onConflict: "usuario_id" });
      if (error) throw error;
      res.set("Cache-Control", "no-store");
      res.json({ success: true, ...await current(id) });
    } catch (error) {
      console.error("Error guardando preferencias de Cuenta:", error.message);
      res.status(503).json({ success: false, error: "No pudimos guardar la preferencia." });
    }
  });
  app.get("/cuenta/:slug/conexiones", requireAuth, owner, async (req, res) => {
    try {
      const id = await userId(req.params.slug);
      if (!id) return res.status(404).json({ success: false, error: "Cuenta no encontrada." });
      const [business, google] = await Promise.all([
        db.from("usuarios").select("mp_access_token").eq("id", id).single(),
        db.from("google_login_accounts").select("google_sub").eq("usuario_id", id).maybeSingle(),
      ]);
      if (business.error || google.error) throw business.error || google.error;
      res.set("Cache-Control", "no-store");
      res.json({ success: true, mercadopago: Boolean(business.data?.mp_access_token), google: Boolean(google.data), whatsapp: whatsappConfigured ? "turnits" : "unavailable" });
    } catch (error) {
      console.error("Error leyendo conexiones de Cuenta:", error.message);
      res.status(503).json({ success: false, error: "No pudimos consultar las conexiones." });
    }
  });
  app.get("/cuenta/:slug/facturacion", requireAuth, owner, async (req, res) => {
    const month = String(req.query.mes || "");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ success: false, error: "Mes inválido." });
    try {
      const id = await userId(req.params.slug);
      if (!id) return res.status(404).json({ success: false, error: "Cuenta no encontrada." });
      const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
      const from = month + "-01", to = month + "-" + String(end).padStart(2, "0");
      const totals = { mercadopago: 0, transferencia: 0, efectivo: 0 };
      for (let page = 0; page < 50; page++) {
        const { data, error } = await db.from("turnos").select("metodo_pago,precio_cobrado")
          .eq("slug", req.params.slug).gte("fecha", from).lte("fecha", to)
          .not("estado", "in", "(cancelado,pendiente)")
          .order("id", { ascending: true }).range(page * 1000, page * 1000 + 999);
        if (error) throw error;
        for (const row of data || []) if (Object.hasOwn(totals, row.metodo_pago)) totals[row.metodo_pago] += Number(row.precio_cobrado || 0);
        if (!data || data.length < 1000) break;
      }
      res.set("Cache-Control", "no-store");
      res.json({ success: true, periodo: month, servicios: totals });
    } catch (error) {
      console.error("Error leyendo facturación de Cuenta:", error.message);
      res.status(503).json({ success: false, error: "No pudimos consultar la facturación." });
    }
  });
  return async function allowsPush(slug, type) {
    const id = await userId(slug);
    if (!id) return false;
    const { notifications } = await current(id);
    return notifications.enabled && notifications[notificationCategory(type)] !== false;
  };
}
