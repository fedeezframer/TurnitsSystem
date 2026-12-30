import { randomUUID } from "node:crypto";
import { ajusteAlCompletar, actualizarCobro, cargarCobroTurno, camposIngreso, camposCobroTurno, compararCobroOriginal, centavos, montoDelTurno, pagoAprobado, saldoDelTurno, validarCobroAlAnular } from "./booking-income.js";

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

export async function ajusteDeCajaAlCompletar(db, turno, { slug, fecha, alcance, ahora }) {
  const medio = "transferencia";
  const ajuste = ajusteAlCompletar(turno, { id: randomUUID(), medio, fecha: ahora.toISOString() });
  if (ajuste.centavos !== montoDelTurno(turno)) {
    const cierre = await getCierre(db, { slug, fecha, alcance: "negocio" });
    const cierreSucursal = (alcance || turno.sucursal_id) && await getCierre(db, {
      slug, fecha, alcance: alcance || turno.sucursal_id,
    });
    if (cierre || cierreSucursal) return undefined;
  }
  return ajuste;
}

export async function ajusteDeCajaAlAnular(db, turno, entrada, { slug, fecha, alcance, ahora }) {
  const validado = validarCobroAlAnular(turno, entrada);
  if (validado.error) return validado;
  if (validado.monto !== montoDelTurno(turno)) {
    const cierre = await getCierre(db, { slug, fecha, alcance: "negocio" });
    const cierreSucursal = (alcance || turno.sucursal_id) && await getCierre(db, { slug, fecha, alcance: alcance || turno.sucursal_id });
    if (cierre || cierreSucursal) return { error: "La caja correspondiente al ajuste está cerrada.", status: 409 };
  }
  return { ajuste: actualizarCobro(turno, validado.monto, validado.tipo, { id: randomUUID(), medio: validado.medio, fecha: ahora.toISOString() }) };
}

// Default a completed appointment to a transfer of the unpaid balance.
// Only settle into its still-open cash day. Existing receipts and explicit
// payment edits are immutable inputs, and concurrent reads cannot double it.
export async function completarCobrosPorDefecto({ supabase, branchPanel, req, slug, fecha, ahora = new Date() }) {
  if (req.auth?.rol === "empleado" && !req.sucursalAdmin) return 0;
  const desde = Date.parse(fecha + "T00:00:00-03:00");
  const hasta = desde + DAY_MS;
  if (!Number.isFinite(desde) || ahora.getTime() < desde || ahora.getTime() >= hasta) return 0;
  const ayer = new Date(desde - DAY_MS).toISOString().slice(0, 10);
  if (await getCierre(supabase, { slug, fecha, alcance: "negocio" })) return 0;
  const alcance = req.sucursalAdmin?.id;
  const cerradas = new Map();
  const turnos = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos")
      .select("id,estado,sucursal_id," + camposIngreso + "," + camposCobroTurno)
      .eq("slug", slug).in("estado", ["confirmado", "completado"]).is("ajuste_cobro", null)
      .gte("fecha", ayer).lte("fecha", fecha).order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    turnos.push(...data.filter(t => !t.ausente && centavos(t.precio_cobrado) > montoDelTurno(t)));
    if (data.length < PAGE_SIZE) break;
  }
  if (!turnos.length) return 0;
  const evaluar = await cargarCobroTurno(supabase, slug, ahora.getTime());
  let cambios = 0;
  for (const turno of turnos) {
    const cobro = evaluar(turno);
    if (!cobro.finalizado || cobro.fin < desde || cobro.fin >= hasta) continue;
    const sede = alcance || turno.sucursal_id;
    if (sede) {
      if (!cerradas.has(sede)) cerradas.set(sede, Boolean(await getCierre(supabase, { slug, fecha, alcance: sede })));
      if (cerradas.get(sede)) continue;
    }
    const ajuste = ajusteAlCompletar(turno, { id: randomUUID(), medio: "transferencia", fecha: new Date(cobro.fin).toISOString() });
    const query = branchPanel.from(req, "turnos").update({ estado: "completado", ajuste_cobro: ajuste })
      .eq("slug", slug).eq("id", turno.id).eq("estado", turno.estado).eq("fecha", turno.fecha).eq("hora", turno.hora);
    if (turno.ausente == null) query.is("ausente", null); else query.eq("ausente", turno.ausente);
    compararCobroOriginal(query, turno);
    const { data, error } = await query.select("id").maybeSingle();
    if (error) throw error;
    if (data) cambios++;
  }
  return cambios;
}

function cierreConBalance(row) {
  const esperado_centavos = row.fondo_centavos + row.cobros.efectivo + row.entradas_centavos - row.salidas_centavos;
  return { ...row, esperado_centavos, diferencia_centavos: row.contado_centavos - esperado_centavos };
}

export async function cobrosDelPeriodo(branchPanel, req, { slug, desde, hasta }) {
  const movimientos = [];
  const totals = { efectivo: 0, transferencia: 0, mercadopago: 0, otros: 0, cantidad: 0 };

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos")
      .select("id,servicio_nombre,metodo_pago,monto_pagado,fecha_pago,tipo_cobro,precio_cobrado,ajuste_cobro").eq("slug", slug).eq("pago_estado", "aprobado")
      .gt("monto_pagado", 0).gte("fecha_pago", desde.toISOString()).lt("fecha_pago", hasta.toISOString())
      .order("fecha_pago").order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data) {
      const method = TOTAL_KEYS.includes(row.metodo_pago) ? row.metodo_pago : "otros";
      const centavos = row.ajuste_cobro?.corrige_sena ? (row.ajuste_cobro.base_centavos ?? row.ajuste_cobro.centavos) : toCents(row.monto_pagado);
      totals[method] += centavos;
      movimientos.push({
        id: `cobro-${row.id}`, servicio: row.servicio_nombre, momento: row.fecha_pago,
        tipo: row.tipo_cobro === "sena" || centavos < toCents(row.precio_cobrado) ? "sena" : "cobro", medio: method, centavos,
      });
      totals.cantidad++;
    }
    if (data.length < PAGE_SIZE) break;
  }
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos").select("id,servicio_nombre,ajuste_cobro")
      .eq("slug", slug).gte("ajuste_cobro->>ultimo_pago", desde.toISOString())
      .order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    for (const turno of data) {
      for (const pago of turno.ajuste_cobro.pagos ?? []) {
        if (!pago.fecha || pago.fecha < desde.toISOString() || pago.fecha >= hasta.toISOString()) continue;
        totals[pago.medio] += pago.centavos;
        totals.cantidad++;
        movimientos.push({ id: pago.id, servicio: turno.servicio_nombre, momento: pago.fecha,
          tipo: pago.centavos < 0 ? "ajuste" : "cobro", medio: pago.medio, centavos: pago.centavos });
      }
    }
    if (data.length < PAGE_SIZE) break;
  }
  return { totals, movimientos };
}

const DAY_MS = 86400000;
const toCents = value => Math.round((Number(value) || 0) * 100);

function cobrosDelDia(branchPanel, req, { slug, fecha }) {
  const desde = new Date(fecha + "T00:00:00-03:00");
  return cobrosDelPeriodo(branchPanel, req, { slug, desde, hasta: new Date(desde.getTime() + DAY_MS) });
}

async function serviciosDelDia(supabase, branchPanel, req, { slug, fecha }, now, cobrosHoy) {
  const desde = Date.parse(fecha + "T00:00:00-03:00");
  const hasta = desde + DAY_MS;
  const ayer = new Date(desde - DAY_MS).toISOString().slice(0, 10);
  const turnos = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos")
      .select("id,servicio_id,servicio_nombre,fecha,hora,duracion_reservada,precio_cobrado,pago_estado,monto_pagado,ausente,ajuste_cobro,metodo_pago")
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
    if (turno.ausente) return [];
    const minutos = Number(turno.duracion_reservada || duraciones.get(turno.servicio_id) || config?.data?.duracion_turno || 30);
    const fin = Date.parse(`${turno.fecha}T${turno.hora}-03:00`) + minutos * 60000;
    if (!Number.isFinite(fin) || fin < desde || fin >= hasta || fin > now) return [];
    const centavos = Math.max(0, toCents(turno.precio_cobrado) - montoDelTurno(turno));
    if (centavos === 0 && cobradosHoy.has(`cobro-${turno.id}`)) return [];
    return [{
      id: `servicio-${turno.id}`, servicio: turno.servicio_nombre, momento: new Date(fin).toISOString(),
      tipo: "servicio", centavos,
    }];
  });
}
const camposActividad = "id,estado,servicio_nombre,nombre,apellido,tipo_cobro,porcentaje_sena," + camposIngreso + "," + camposCobroTurno;

function vistaTurno(turno, cobroTurno) {
  const cobro = cobroTurno(turno);
  return {
    id: turno.id, hora: turno.hora, servicio: turno.servicio_nombre,
    cliente: [turno.nombre, turno.apellido].filter(Boolean).join(" "), estado: turno.estado,
    importe: montoDelTurno(turno), computado_centavos: cobro.computado_centavos, cobro_estimado: cobro.cobro_estimado, finalizado: cobro.finalizado || turno.estado === "completado", precio: centavos(turno.precio_cobrado),
    saldo_pendiente_centavos: saldoDelTurno(turno),
    pago_registrado: pagoAprobado(turno), pago_verificado: turno.metodo_pago === "mercadopago" ? pagoAprobado(turno) : 0,
    sena_sugerida: turno.tipo_cobro === "sena" ? pagoAprobado(turno) || Math.round(centavos(turno.precio_cobrado) * Number(turno.porcentaje_sena || 0) / 100) : 0,
    ajuste: turno.ajuste_cobro?.solo_estado ? null : turno.ajuste_cobro,
    ausente: Boolean(turno.ausente || turno.estado === "no_asistio"),
  };
}

async function actividadDelDia(branchPanel, req, { slug, fecha }, cobroTurno) {
  const turnos = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await branchPanel.from(req, "turnos").select(camposActividad)
      .eq("slug", slug).eq("fecha", fecha).order("hora").order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    turnos.push(...data.map(turno => vistaTurno(turno, cobroTurno)));
    if (data.length < PAGE_SIZE) return turnos;
  }
}

export function registerCashClose({ app, supabase, branchPanel, requireAuth, cleanSlug, today, invalidateCache = () => {}, now = Date.now }) {
  const path = "/finanzas/:slug/caja";
  const route = handler => async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      return await handler(req, res, cajaContext(req, today, cleanSlug));
    } catch (error) {
      console.error("Caja diaria:", error.code || error.name);
      return res.status(500).json({ success: false, error: "No pudimos consultar o guardar la actividad de Finanzas." });
    }
  };

  const aplicarPredeterminados = async (req, context) => {
    if (await completarCobrosPorDefecto({ supabase, branchPanel, req, slug: context.slug, fecha: context.fecha, ahora: new Date(now()) })) invalidateCache(context.slug);
  };

  app.get(path, requireAuth, route(async (req, res, context) => {
    await aplicarPredeterminados(req, context);
    const [cierre, { totals: cobros, movimientos }] = await Promise.all([
      getCierre(supabase, context),
      cobrosDelDia(branchPanel, req, context),
    ]);
    const servicios = await serviciosDelDia(supabase, branchPanel, req, context, now(), movimientos);
    const contabilizado_centavos = TOTAL_KEYS.reduce((total, medio) => total + cobros[medio], 0);
    movimientos.push(...servicios);
    movimientos.sort((a, b) => Date.parse(b.momento) - Date.parse(a.momento));
    res.json({ success: true, fecha: context.fecha, alcance: req.sucursalAdmin?.nombre || "Todo el negocio",
      cobros, contabilizado_centavos, movimientos, cierre: cierre ? cierreConBalance(cierre) : null });
  }));

  app.get(path + "/actividad", requireAuth, route(async (req, res, context) => {
    await aplicarPredeterminados(req, context);
    const cobroTurno = await cargarCobroTurno(supabase, context.slug, now());
    const [actividad, { totals: cobros }] = await Promise.all([
      actividadDelDia(branchPanel, req, context, cobroTurno), cobrosDelDia(branchPanel, req, context),
    ]);
    res.json({ success: true, fecha: context.fecha, alcance: req.sucursalAdmin?.nombre || "Todo el negocio", actividad, cobros });
  }));

  app.post(path + "/:id/cobros", requireAuth, route(async (req, res, context) => {
    const { id } = req.params;
    const { centavos: importe, medio, operacion } = req.body || {};
    const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    if (!uuid.test(id) || !uuid.test(operacion) || !["efectivo", "transferencia", "otros"].includes(medio) ||
        !Number.isSafeInteger(importe) || importe < 1 || importe > MAX_INPUT_CENTS) {
      return res.status(400).json({ error: "Revisá el importe y el medio de pago." });
    }
    const { slug } = context;
    const { data: turno, error } = await branchPanel.from(req, "turnos").select(camposActividad)
      .eq("slug", slug).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!turno) return res.status(404).json({ error: "No encontramos ese turno." });
    const ajuste = turno.ajuste_cobro;
    const pagos = ajuste?.pagos || [];
    const anterior = pagos.find(pago => pago.id === operacion);
    if (anterior) {
      if (anterior.centavos === importe && anterior.medio === medio) return res.json({ cobrado_centavos: montoDelTurno(turno) });
      return res.status(409).json({ error: "Esta operación ya se registró con otro importe o medio." });
    }
    if (!["confirmado", "completado"].includes(turno.estado) || turno.ausente) {
      return res.status(409).json({ error: "El estado del turno no permite registrar un cobro." });
    }
    if (await getCierre(supabase, context) || (context.alcance !== "negocio" && await getCierre(supabase, { ...context, alcance: "negocio" }))) {
      return res.status(409).json({ error: "La caja de hoy ya está cerrada." });
    }
    const precio = centavos(turno.precio_cobrado);
    const cobrado = montoDelTurno(turno) + importe;
    if (cobrado > precio) return res.status(409).json({ error: "El importe supera el saldo pendiente." });
    const fecha = new Date(now()).toISOString();
    const actualizado = actualizarCobro(turno, cobrado, cobrado === precio ? "total" : "sena", { id: operacion, medio, fecha });
    const query = branchPanel.from(req, "turnos").update({ ajuste_cobro: actualizado })
      .eq("slug", slug).eq("id", id).eq("estado", turno.estado).eq("precio_cobrado", turno.precio_cobrado);
    for (const campo of ["ajuste_cobro", "monto_pagado", "pago_estado", "ausente", "metodo_pago"]) {
      if (turno[campo] == null) query.is(campo, null);
      else query.eq(campo, campo === "ajuste_cobro" ? JSON.stringify(ajuste) : turno[campo]);
    }
    const { data, error: errorUpdate } = await query.select("id").maybeSingle();
    if (errorUpdate) throw errorUpdate;
    if (!data) return res.status(409).json({ error: "El turno cambió. Actualizalo antes de intentar de nuevo." });
    invalidateCache(slug);
    res.json({ cobrado_centavos: cobrado });
  }));

  app.put(path + "/:id", requireAuth, route(async (req, res, context) => {
    const { slug } = context;
    const id = req.params.id;
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
      return res.status(400).json({ success: false, error: "Turno inválido." });
    }
    const { tipo, centavos: importe, medio = "otros" } = req.body || {};
    const cambioEstado = req.body?.editar_estado === true;
    const tipos = cambioEstado ? ["total", "sena", "otro", "sin_cobro"] : ["automatico", "sena", "total", "sin_cobro"];
    if (!tipos.includes(tipo) ||
        (cambioEstado && !["efectivo", "transferencia", "otros"].includes(medio)) ||
        (["sena", "otro"].includes(tipo) && (!Number.isSafeInteger(importe) || importe < 1 || importe > MAX_INPUT_CENTS))) {
      return res.status(400).json({ success: false, error: "Revisá el importe de la seña." });
    }
    const desdeTurnos = cambioEstado || (req.body?.desde_turnos === true && tipo === "sena");
    const consulta = branchPanel.from(req, "turnos").select(camposActividad).eq("slug", slug).eq("id", id);
    if (!desdeTurnos) consulta.eq("fecha", context.fecha);
    const { data: turno, error } = await consulta.maybeSingle();
    if (error) throw error;
    if (!turno) return res.status(404).json({ success: false, error: "Este turno ya no figura en la actividad de hoy." });
    if (!["confirmado", "completado", "no_asistio", ...(cambioEstado ? ["cancelado"] : [])].includes(turno.estado)) {
      return res.status(409).json({ success: false, error: "El estado del turno no permite registrar un cobro." });
    }

    if (!cambioEstado && turno.ajuste_cobro?.pagos?.length) {
      if (desdeTurnos && montoDelTurno(turno) === importe && importe < centavos(turno.precio_cobrado)) {
        return res.json({ success: true, turno: { importe } });
      }
      return res.status(409).json({ error: "El turno tiene cobros registrados desde Agenda." });
    }
    if (desdeTurnos) {
      const caja = cambioEstado ? context : { ...context, fecha: turno.fecha };
      if (await getCierre(supabase, caja) || (caja.alcance !== "negocio" && await getCierre(supabase, { ...caja, alcance: "negocio" }))) {
        return res.status(409).json({ error: "La caja correspondiente al ajuste está cerrada." });
      }
    }
    const cobroTurno = await cargarCobroTurno(supabase, slug, now());
    const vista = vistaTurno(turno, cobroTurno);
    const monto = ["sena", "otro"].includes(tipo) ? importe : tipo === "total" ? vista.precio : 0;
    if ((["sena", "otro"].includes(tipo) && importe >= vista.precio) || (cambioEstado && vista.precio <= 0)) {
      return res.status(400).json({ success: false, error: "El importe parcial tiene que ser menor que el precio del servicio." });
    }
    if (tipo !== "automatico" && monto < vista.pago_verificado) {
      return res.status(409).json({ success: false, error: "El importe es menor que el pago confirmado por Mercado Pago." });
    }
    if (desdeTurnos && !cambioEstado && monto > pagoAprobado(turno)) {
      return res.status(409).json({ success: false, error: "El importe supera el pago registrado. Usá Registrar otro pago para cargar la diferencia." });
    }
    const ajuste_cobro = cambioEstado
      ? actualizarCobro(turno, monto, tipo, { id: randomUUID(), medio, fecha: new Date(now()).toISOString() })
      : tipo === "automatico" ? null : { tipo, centavos: monto, ...(desdeTurnos ? { corrige_sena: true } : {}) };
    const actualizacion = branchPanel.from(req, "turnos")
      .update({ ajuste_cobro }).eq("slug", slug).eq("id", id).eq("fecha", turno.fecha).eq("estado", turno.estado).eq("hora", turno.hora);
    if (turno.ajuste_cobro == null) actualizacion.is("ajuste_cobro", null);
    else actualizacion.eq("ajuste_cobro", JSON.stringify(turno.ajuste_cobro));
    for (const campo of ["monto_pagado", "pago_estado", "metodo_pago", "ausente"]) {
      if (turno[campo] == null) actualizacion.is(campo, null);
      else actualizacion.eq(campo, turno[campo]);
    }
    if (turno.precio_cobrado == null) actualizacion.is("precio_cobrado", null);
    else actualizacion.eq("precio_cobrado", turno.precio_cobrado);
    const { data: actualizado, error: updateError } = await actualizacion.select(camposActividad).maybeSingle();
    if (updateError) throw updateError;
    if (!actualizado) return res.status(409).json({ success: false, error: "El turno cambió. Volvé a abrirlo e intentá de nuevo." });
    invalidateCache(slug);
    res.json({ success: true, turno: vistaTurno(actualizado, cobroTurno) });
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

    await aplicarPredeterminados(req, context);
    const { totals: cobros } = await cobrosDelDia(branchPanel, req, context);
    const { data, error } = await supabase.from("finanzas_cierres_caja")
      .insert({ ...context, ...amounts, cobros }).select("*").single();
    if (error?.code === "23505") return respondWithExisting(await getCierre(supabase, context));
    if (error) throw error;
    res.status(201).json({ success: true, cierre: cierreConBalance(data) });
  }));
}
