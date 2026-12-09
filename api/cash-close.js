const TOTAL_KEYS = ["efectivo", "transferencia", "mercadopago", "otros"];
const INPUTS = ["fondo_centavos", "entradas_centavos", "salidas_centavos", "contado_centavos"];
const MAX_INPUT_CENTS = 100_000_000_000;
const PAGE_SIZE = 1000;

function cajaContext(req, today, cleanSlug) {
  return { slug: cleanSlug(req.params.slug), fecha: today(), alcance: req.sucursalAdmin?.id || "negocio" };
}

async function getCierre(db, { slug, fecha, alcance }) {
  const { data, error } = await db.from("finanzas_cierres_caja").select("*")
    .eq("slug", slug).eq("fecha", fecha).eq("alcance", alcance).maybeSingle();
  if (error) throw error;
  return data;
}

function cierreConBalance(row) {
  const esperado_centavos = row.fondo_centavos + row.cobros.efectivo + row.entradas_centavos - row.salidas_centavos;
  return { ...row, esperado_centavos, diferencia_centavos: row.contado_centavos - esperado_centavos };
}

async function cobrosDelDia(branchPanel, req, { slug, fecha }) {
  // The business day follows the Argentina time zone used by the agenda.
  const desde = new Date(fecha + "T00:00:00-03:00");
  const hasta = new Date(desde.getTime() + 86400000);
  const totals = { efectivo: 0, transferencia: 0, mercadopago: 0, otros: 0, cantidad: 0 };

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos")
      .select("metodo_pago,monto_pagado").eq("slug", slug).eq("pago_estado", "aprobado")
      .gt("monto_pagado", 0).gte("fecha_pago", desde.toISOString()).lt("fecha_pago", hasta.toISOString())
      .order("fecha_pago").order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data) {
      const method = TOTAL_KEYS.includes(row.metodo_pago) ? row.metodo_pago : "otros";
      totals[method] += Math.round(Number(row.monto_pagado) * 100);
      totals.cantidad++;
    }
    if (data.length < PAGE_SIZE) return totals;
  }
}

export function registerCashClose({ app, supabase, branchPanel, requireAuth, cleanSlug, today }) {
  const path = "/finanzas/:slug/caja";
  const route = handler => async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      return await handler(req, res, cajaContext(req, today, cleanSlug));
    } catch (error) {
      console.error("Caja diaria:", error.code || error.name);
      return res.status(500).json({ success: false, error: "No pudimos consultar o guardar el cierre de caja." });
    }
  };

  app.get(path, requireAuth, route(async (req, res, context) => {
    const cierre = await getCierre(supabase, context);
    const cobros = cierre?.cobros ?? await cobrosDelDia(branchPanel, req, context);
    res.json({ success: true, fecha: context.fecha, alcance: req.sucursalAdmin?.nombre || "Todo el negocio",
      cobros, cierre: cierre ? cierreConBalance(cierre) : null });
  }));

  app.post(path, requireAuth, route(async (req, res, context) => {
    const { body } = req;
    if (body?.fecha !== context.fecha) {
      return res.status(409).json({ success: false, error: "Cambió el día de caja. Actualizá el resumen antes de cerrar." });
    }
    if (INPUTS.some(key => !Number.isSafeInteger(body[key]) || body[key] < 0 || body[key] > MAX_INPUT_CENTS)) {
      return res.status(400).json({ success: false, error: "Ingresá importes válidos y completá el efectivo contado." });
    }
    const amounts = Object.fromEntries(INPUTS.map(key => [key, body[key]]));
    const respondWithExisting = cierre => {
      if (INPUTS.every(key => cierre?.[key] === amounts[key])) {
        return res.json({ success: true, cierre: cierreConBalance(cierre) });
      }
      return res.status(409).json({ success: false, error: "La caja de hoy ya está cerrada. Actualizá para ver el cierre guardado." });
    };
    const previous = await getCierre(supabase, context);
    if (previous) return respondWithExisting(previous);

    const cobros = await cobrosDelDia(branchPanel, req, context);
    const { data, error } = await supabase.from("finanzas_cierres_caja")
      .insert({ ...context, ...amounts, cobros }).select("*").single();
    if (error?.code === "23505") return respondWithExisting(await getCierre(supabase, context));
    if (error) throw error;
    res.status(201).json({ success: true, cierre: cierreConBalance(data) });
  }));
}
