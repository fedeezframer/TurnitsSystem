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
  const movimientos = [];
  const totals = { efectivo: 0, transferencia: 0, mercadopago: 0, otros: 0, cantidad: 0 };

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos")
      .select("id,servicio_nombre,metodo_pago,monto_pagado,fecha_pago,tipo_cobro").eq("slug", slug).eq("pago_estado", "aprobado")
      .gt("monto_pagado", 0).gte("fecha_pago", desde.toISOString()).lt("fecha_pago", hasta.toISOString())
      .order("fecha_pago").order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data) {
      const method = TOTAL_KEYS.includes(row.metodo_pago) ? row.metodo_pago : "otros";
      const centavos = toCents(row.monto_pagado);
      totals[method] += centavos;
      movimientos.push({
        id: `cobro-${row.id}`, servicio: row.servicio_nombre, momento: row.fecha_pago,
        tipo: row.tipo_cobro === "sena" ? "sena" : "cobro", medio: method, centavos,
      });
      totals.cantidad++;
    }
    if (data.length < PAGE_SIZE) return { totals, movimientos };
  }
}

const DAY_MS = 86400000;
const toCents = value => Math.round((Number(value) || 0) * 100);

async function serviciosDelDia(supabase, branchPanel, req, { slug, fecha }, now, cobrosHoy) {
  const desde = Date.parse(fecha + "T00:00:00-03:00");
  const hasta = desde + DAY_MS;
  const ayer = new Date(desde - DAY_MS).toISOString().slice(0, 10);
  const turnos = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos")
      .select("id,servicio_id,servicio_nombre,fecha,hora,duracion_reservada,precio_cobrado,pago_estado,monto_pagado")
      .eq("slug", slug).in("estado", ["confirmado", "completado"]).gte("fecha", ayer).lte("fecha", fecha)
      .order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    turnos.push(...data);
    if (data.length < PAGE_SIZE) break;
  }

  const sinDuracion = turnos.filter(turno => !turno.duracion_reservada);
  const ids = [...new Set(sinDuracion.map(turno => turno.servicio_id).filter(Boolean))];
  const duraciones = new Map();
  const buscarDuraciones = async () => {
    for (let offset = 0; offset < ids.length; offset += 100) {
      const { data, error } = await supabase.from("servicios").select("id,duracion")
        .eq("slug", slug).in("id", ids.slice(offset, offset + 100));
      if (error) throw error;
      for (const servicio of data) duraciones.set(servicio.id, servicio.duracion);
    }
  };
  const [config] = await Promise.all([
    sinDuracion.length ? supabase.from("usuarios").select("duracion_turno").eq("slug", slug).maybeSingle() : null,
    buscarDuraciones(),
  ]);
  if (config?.error) throw config.error;

  const cobradosHoy = new Set(cobrosHoy.map(cobro => cobro.id));
  return turnos.flatMap(turno => {
    const minutos = Number(turno.duracion_reservada || duraciones.get(turno.servicio_id) || config?.data?.duracion_turno || 30);
    const fin = Date.parse(`${turno.fecha}T${turno.hora}-03:00`) + minutos * 60000;
    if (!Number.isFinite(fin) || fin < desde || fin >= hasta || fin > now) return [];
    const pagado = turno.pago_estado === "aprobado" ? toCents(turno.monto_pagado) : 0;
    const centavos = Math.max(0, toCents(turno.precio_cobrado) - pagado);
    if (centavos === 0 && cobradosHoy.has(`cobro-${turno.id}`)) return [];
    return [{
      id: `servicio-${turno.id}`, servicio: turno.servicio_nombre, momento: new Date(fin).toISOString(),
      tipo: "servicio", centavos,
    }];
  });
}
export function registerCashClose({ app, supabase, branchPanel, requireAuth, cleanSlug, today, now = Date.now }) {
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
    const [cierre, { totals: cobros, movimientos }] = await Promise.all([
      getCierre(supabase, context),
      cobrosDelDia(branchPanel, req, context),
    ]);
    const servicios = await serviciosDelDia(supabase, branchPanel, req, context, now(), movimientos);
    const contabilizado_centavos = servicios.reduce((total, servicio) => total + servicio.centavos, 0);
    movimientos.push(...servicios);
    movimientos.sort((a, b) => Date.parse(b.momento) - Date.parse(a.momento));
    res.json({ success: true, fecha: context.fecha, alcance: req.sucursalAdmin?.nombre || "Todo el negocio",
      cobros, contabilizado_centavos, movimientos, cierre: cierre ? cierreConBalance(cierre) : null });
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

    const { totals: cobros } = await cobrosDelDia(branchPanel, req, context);
    const { data, error } = await supabase.from("finanzas_cierres_caja")
      .insert({ ...context, ...amounts, cobros }).select("*").single();
    if (error?.code === "23505") return respondWithExisting(await getCierre(supabase, context));
    if (error) throw error;
    res.status(201).json({ success: true, cierre: cierreConBalance(data) });
  }));
}
