import { randomUUID } from "node:crypto";
import { cobroBaseRegistrado, ajustesRegistrados } from "./cash-movements.js";
import { empleadoLimitado, permisoGestionTurnosPropios, limitarTurnoPropio, preservarSucursalTurnoPropio } from "./employee-turn-management.js";
import { ajusteAlCompletar, ajusteCobroExplicito, actualizarCobro, cargarCobroTurno, camposIngreso, camposCobroTurno, compararCobroOriginal, centavos, excepcionCobroTurno, finTurno, montoDelTurno, pagoAprobado, saldoDelTurno, validarCobroAlAnular } from "./booking-income.js";

const TOTAL_KEYS = ["efectivo", "transferencia", "mercadopago", "otros"];
const INPUTS = ["fondo_centavos", "entradas_centavos", "salidas_centavos", "contado_centavos"];
const MAX_INPUT_CENTS = 100_000_000_000;
const PAGE_SIZE = 1000;
// Política vigente desde la publicación original del cobro por defecto.
// No convertir historial anterior en ingresos automáticamente.
export const DESDE_COBRO_AUTOMATICO = "2026-12-30";
const diaArgentina = instante => new Date(instante - 3 * 3600000).toISOString().slice(0, 10);
// Serialize the default settlement and closing snapshot for the same business
// in this API process. The existing optimistic DB comparisons protect retries
// across processes; closed rows are treated as immutable.
const bloqueosCaja = new Map();
export async function conBloqueoCaja(slug, tarea) {
  const anterior = bloqueosCaja.get(slug) || Promise.resolve();
  let liberar;
  const bloqueo = new Promise(resolve => { liberar = resolve; });
  bloqueosCaja.set(slug, bloqueo);
  await anterior;
  try { return await tarea(); }
  finally {
    liberar();
    if (bloqueosCaja.get(slug) === bloqueo) bloqueosCaja.delete(slug);
  }
}

function cajaContext(req, today, cleanSlug) {
  return { slug: cleanSlug(req.params.slug), fecha: today(), alcance: req.sucursalAdmin?.id || "negocio" };
}

async function getCierre(db, { slug, fecha, alcance }) {
  const { data, error } = await db.from("finanzas_cierres_caja").select("*")
    .eq("slug", slug).eq("fecha", fecha).eq("alcance", alcance).maybeSingle();
  if (error) throw error;
  return data;
}

// The global closing and the appointment's actual branch closing both
// matter, including a turn without branch id (principal).
export async function cajaAdmiteCobro(db, { slug, fecha, alcance, turno, cierres }) {
  const sede = alcance && alcance !== "negocio" ? alcance : turno?.sucursal_id || "principal";
  const cerrada = async (ambito) => {
    const key = fecha + ":" + ambito;
    if (cierres?.has(key)) return cierres.get(key);
    const existe = Boolean(await getCierre(db, { slug, fecha, alcance: ambito }));
    cierres?.set(key, existe);
    return existe;
  };
  return !await cerrada("negocio") && !await cerrada(sede);
}

export async function ajusteDeCajaAlCompletar(db, turno, { slug, fecha, alcance, ahora }) {
  if (!turno.ausente && turno.estado !== "no_asistio" && excepcionCobroTurno(turno)) return undefined;
  const medio = "transferencia";
  const ajuste = ajusteAlCompletar(turno, { id: randomUUID(), medio, fecha: ahora.toISOString() });
  if (ajuste.centavos !== montoDelTurno(turno) && !await cajaAdmiteCobro(db, { slug, fecha, alcance, turno })) return undefined;
  return ajuste;
}

export async function ajusteDeCajaAlAnular(db, turno, entrada, { slug, fecha, alcance, ahora }) {
  const validado = validarCobroAlAnular(turno, entrada);
  if (validado.error) return validado;
  const ajuste = ajusteCobroExplicito(turno, validado.monto, validado.tipo, { id: randomUUID(), medio: validado.medio, fecha: ahora.toISOString() }, randomUUID);
  if ((ajuste.pagos?.length || 0) > (turno.ajuste_cobro?.pagos?.length || 0) && !await cajaAdmiteCobro(db, { slug, fecha, alcance, turno }))
    return { error: "La caja correspondiente al ajuste está cerrada.", status: 409 };
  return { ajuste: { ...ajuste, origen: "anulacion", medio: validado.medio } };
}

// Creation never treats a future reservation as cash unless the user actually
// selected an amount received. Old clients' explicit payment choices remain
// valid. The default policy applies automatically once the service ends.
export async function prepararPagoManual(db, turno, entrada, { slug, alcance, ahora = new Date() }) {
  const precio = centavos(turno.precio_cobrado);
  const fin = finTurno(turno);
  const finalizado = Number.isFinite(fin) && fin <= ahora.getTime();
  const parcial = entrada.sena_centavos;
  const medio = entrada.medio_cobro ?? (entrada.tipo_pago_manual == null && parcial != null ? "efectivo" : undefined);
  let tipo = entrada.tipo_pago_manual;
  if (tipo == null) tipo = parcial != null ? "sena" : medio && medio !== "none" ? "total" : medio === "none" && finalizado ? "sin_cobro" : "automatico";
  if (!["automatico", "total", "sena", "otro", "sin_cobro"].includes(tipo) ||
      (medio != null && !["efectivo", "transferencia", "none"].includes(medio)) ||
      (["total", "sena", "otro"].includes(tipo) && !["efectivo", "transferencia"].includes(medio)) ||
      (["sena", "otro"].includes(tipo) ? (!Number.isSafeInteger(parcial) || parcial < 1 || parcial >= precio) : parcial != null))
    return { error: "Revisá el estado de pago, importe y medio.", status: 400 };
  const estado = finalizado ? "completado" : "confirmado";
  const base = { estado, monto_pagado: 0, pago_estado: "sin_pago", metodo_pago: "none", ajuste_cobro: null };
  if (tipo === "automatico") {
    if (finalizado && precio > 0 && diaArgentina(fin) >= DESDE_COBRO_AUTOMATICO &&
        await cajaAdmiteCobro(db, { slug, fecha: diaArgentina(fin), alcance, turno })) {
      base.ajuste_cobro = ajusteAlCompletar({ ...turno, ...base }, { id: randomUUID(), medio: "transferencia", fecha: new Date(fin).toISOString() });
    }
    return { campos: base };
  }
  const monto = tipo === "total" ? precio : ["sena", "otro"].includes(tipo) ? parcial : 0;
  if (monto > 0 && !await cajaAdmiteCobro(db, { slug, fecha: diaArgentina(ahora.getTime()), alcance, turno }))
    return { error: "La caja de hoy está cerrada. No se puede registrar un cobro nuevo.", status: 409 };
  const origen = tipo === "sin_cobro" || finalizado ? "estado_manual" : "pago_registrado";
  return { campos: {
    ...base,
    monto_pagado: monto / 100,
    pago_estado: monto > 0 ? "aprobado" : "sin_pago",
    metodo_pago: monto > 0 ? medio : "none",
    ...(monto > 0 ? { fecha_pago: ahora.toISOString() } : {}),
    ajuste_cobro: { tipo, centavos: monto, origen, medio: monto > 0 ? medio : "none" },
    ...(tipo === "sena" ? { tipo_cobro: "sena", porcentaje_sena: precio > 0 ? Math.round(monto / precio * 100) : 0 } : {}),
  } };
}


// date this accounting policy was introduced. Reading a new day can recover
// a prior open day; never post the missing balance into a closed cash period.
// Verified receipts and intentional exceptions are preserved. Optimistic
// comparisons make this operation safe to retry and prevent duplicate writes.
export function completarCobrosPorDefecto(contexto) {
  return conBloqueoCaja(contexto.slug, () => completarCobrosPorDefectoSinBloqueo(contexto));
}

async function completarCobrosPorDefectoSinBloqueo({ supabase, branchPanel, req, slug, fecha, ahora = new Date(), desdePolitica = DESDE_COBRO_AUTOMATICO }) {
  const empleado = req.auth?.rol === "empleado" && !req.sucursalAdmin ? req.empleado : null;
  if (req.auth?.rol === "empleado" && !req.sucursalAdmin && (!empleado?.id || empleado.slug !== slug)) return 0;
  const hoy = Date.parse(fecha + "T00:00:00-03:00");
  const inicio = Date.parse(desdePolitica + "T00:00:00-03:00");
  if (!Number.isFinite(hoy) || !Number.isFinite(inicio) || ahora.getTime() < hoy || ahora.getTime() >= hoy + DAY_MS || hoy < inicio) return 0;
  const desde = diaArgentina(inicio - DAY_MS); // includes visits crossing midnight into the policy period
  const hasta = hoy + DAY_MS;
  const turnos = [];
  const consultaTurnos = () => branchPanel.from(req, "turnos");
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let consulta = consultaTurnos().select("id,estado,sucursal_id,equipo_id," + camposIngreso + "," + camposCobroTurno)
      .eq("slug", slug).in("estado", ["confirmado", "completado"]).gte("fecha", desde).lte("fecha", fecha)
      // Finished visits already adjusted to total need no further evaluation.
      .or("estado.eq.confirmado,ajuste_cobro.is.null,ajuste_cobro->>tipo.neq.total");
    if (empleado) consulta = consulta.eq("equipo_id", empleado.id);
    const { data, error } = await consulta.order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    turnos.push(...(data || []).filter(t => !t.ausente && (t.estado === "confirmado" || centavos(t.precio_cobrado) > montoDelTurno(t))));
    if (!data || data.length < PAGE_SIZE) break;
  }
  if (!turnos.length) return 0;
  const evaluar = await cargarCobroTurno(supabase, slug, ahora.getTime());
  const cierres = new Map();
  let cambios = 0;
  for (const turno of turnos) {
    const cobro = evaluar(turno);
    if (!cobro.finalizado || cobro.fin < inicio || cobro.fin >= hasta) continue;
    const cambiosTurno = {};
    if (turno.estado === "confirmado") cambiosTurno.estado = "completado";
    if (centavos(turno.precio_cobrado) > cobro.bruto && !excepcionCobroTurno(turno, cobro.fin) &&
        await cajaAdmiteCobro(supabase, { slug, fecha: diaArgentina(cobro.fin), alcance: req.sucursalAdmin?.id, turno, cierres })) {
      cambiosTurno.ajuste_cobro = ajusteAlCompletar(turno, { id: randomUUID(), medio: "transferencia", fecha: new Date(cobro.fin).toISOString() });
    }
    if (!Object.keys(cambiosTurno).length) continue;
    let query = consultaTurnos().update(cambiosTurno)
      .eq("slug", slug).eq("id", turno.id).eq("estado", turno.estado).eq("fecha", turno.fecha).eq("hora", turno.hora);
    if (empleado) query = query.eq("equipo_id", empleado.id);
    for (const campo of ["ausente", "equipo_id", "sucursal_id", "duracion_reservada", "servicio_id"]) {
      if (turno[campo] == null) query.is(campo, null);
      else query.eq(campo, turno[campo]);
    }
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
      .select("id,servicio_nombre,metodo_pago,pago_estado,monto_pagado,fecha_pago,tipo_cobro,precio_cobrado,ajuste_cobro").eq("slug", slug).eq("pago_estado", "aprobado")
      .gt("monto_pagado", 0).gte("fecha_pago", desde.toISOString()).lt("fecha_pago", hasta.toISOString())
      .order("fecha_pago").order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of data) {
      const movimiento = cobroBaseRegistrado(row);
      if (!movimiento) continue;
      totals[movimiento.medio] += movimiento.centavos;
      movimientos.push(movimiento);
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
      for (const movimiento of ajustesRegistrados(turno)) {
        const momento = Date.parse(movimiento.momento);
        if (momento < desde.getTime() || momento >= hasta.getTime()) continue;
        totals[movimiento.medio] += movimiento.centavos;
        totals.cantidad++;
        movimientos.push(movimiento);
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
const camposActividad = "id,estado,equipo_id,sucursal_id,servicio_nombre,nombre,apellido,tipo_cobro,porcentaje_sena," + camposIngreso + "," + camposCobroTurno;

function vistaTurno(turno, cobroTurno) {
  const cobro = cobroTurno(turno);
  return {
    id: turno.id, hora: turno.hora, servicio: turno.servicio_nombre,
    cliente: [turno.nombre, turno.apellido].filter(Boolean).join(" "), estado: turno.estado,
    importe: montoDelTurno(turno), cobrado_centavos: cobro.cobrado_centavos, computado_centavos: cobro.computado_centavos, cobro_estimado: cobro.cobro_estimado, estado_cobro: cobro.estado_cobro, medio_cobro: cobro.medio_cobro, finalizado: cobro.finalizado || turno.estado === "completado", precio: centavos(turno.precio_cobrado),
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

  const aplicarPredeterminados = async (req, context, bloqueoTomado = false) => {
    const aplicar = bloqueoTomado ? completarCobrosPorDefectoSinBloqueo : completarCobrosPorDefecto;
    if (await aplicar({ supabase, branchPanel, req, slug: context.slug, fecha: context.fecha, ahora: new Date(now()) })) invalidateCache(context.slug);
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

  app.post(path + "/:id/cobros", requireAuth, route((req, res, context) => conBloqueoCaja(context.slug, async () => {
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
    if (!await cajaAdmiteCobro(supabase, { ...context, turno })) {
      return res.status(409).json({ error: "La caja de hoy ya está cerrada." });
    }
    const precio = centavos(turno.precio_cobrado);
    const cobrado = montoDelTurno(turno) + importe;
    if (cobrado > precio) return res.status(409).json({ error: "El importe supera el saldo pendiente." });
    const fecha = new Date(now()).toISOString();
    const actualizado = { ...actualizarCobro(turno, cobrado, cobrado === precio ? "total" : "sena", { id: operacion, medio, fecha }), origen: excepcionCobroTurno(turno) ? "estado_manual" : "pago_registrado", medio };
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
  })));

  app.put(path + "/:id", requireAuth, route((req, res, context) => conBloqueoCaja(context.slug, async () => {
    const { slug } = context;
    const id = req.params.id;
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
      return res.status(400).json({ success: false, error: "Turno inválido." });
    }
    const { tipo, centavos: importe, medio = "otros" } = req.body || {};
    const cambioEstado = req.body?.editar_estado === true;
    if (empleadoLimitado(req) && (!cambioEstado || !permisoGestionTurnosPropios(req))) {
      return res.status(403).json({ success: false, error: "No tenés permiso para cambiar el cobro de este turno." });
    }
    const tipos = cambioEstado ? ["total", "sena", "otro", "sin_cobro"] : ["automatico", "sena", "total", "sin_cobro"];
    if (!tipos.includes(tipo) ||
        (cambioEstado && !["efectivo", "transferencia", "otros"].includes(medio)) ||
        (["sena", "otro"].includes(tipo) && (!Number.isSafeInteger(importe) || importe < 1 || importe > MAX_INPUT_CENTS))) {
      return res.status(400).json({ success: false, error: "Revisá el importe de la seña." });
    }
    const desdeTurnos = cambioEstado || (req.body?.desde_turnos === true && tipo === "sena");
    const consulta = limitarTurnoPropio(branchPanel.from(req, "turnos").select(camposActividad).eq("slug", slug).eq("id", id), req);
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
      const caja = context; // Corrections are booked on the actual adjustment date, never an old closed service day.
      if (!await cajaAdmiteCobro(supabase, { ...caja, turno })) {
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
    if (!desdeTurnos && !await cajaAdmiteCobro(supabase, { ...context, turno }))
      return res.status(409).json({ error: "La caja correspondiente al ajuste está cerrada." });
    // Legacy clients also create a dated adjustment, without rewriting the
    // original receipt amount or introducing undated effective balances.
    const ajuste_cobro = tipo === "automatico" ? null
      : { ...ajusteCobroExplicito(turno, monto, tipo, { id: randomUUID(), medio, fecha: new Date(now()).toISOString() }, randomUUID),
          origen: cambioEstado || !desdeTurnos ? "estado_manual" : "pago_registrado", medio };
    const actualizacion = preservarSucursalTurnoPropio(limitarTurnoPropio(branchPanel.from(req, "turnos")
      .update({ ajuste_cobro }).eq("slug", slug).eq("id", id).eq("fecha", turno.fecha).eq("estado", turno.estado).eq("hora", turno.hora), req), req, turno);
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
  })));

  app.post(path, requireAuth, route((req, res, context) => conBloqueoCaja(context.slug, async () => {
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

    await aplicarPredeterminados(req, context, true);
    const { totals: cobros } = await cobrosDelDia(branchPanel, req, context);
    const { data, error } = await supabase.from("finanzas_cierres_caja")
      .insert({ ...context, ...amounts, cobros }).select("*").single();
    if (error?.code === "23505") return respondWithExisting(await getCierre(supabase, context));
    if (error) throw error;
    res.status(201).json({ success: true, cierre: cierreConBalance(data) });
  })));
}
