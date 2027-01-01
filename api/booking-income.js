export const camposIngreso = "fecha,hora,servicio_id,duracion_reservada,precio_cobrado,ajuste_cobro,ausente";
export const camposCobroTurno = "metodo_pago,pago_estado,monto_pagado,comision_mp,comision_plataforma";
export const camposCobroConComisiones = camposCobroTurno + ",turnits_comisiones(importe,estado)";
export const centavos = value => Math.round((Number(value) || 0) * 100);

export const pagoAprobado = turno => turno.pago_estado === "aprobado" ? centavos(turno.monto_pagado) : 0;

export function finTurno(turno, duraciones = new Map(), duracionDefault = 30) {
  const minutos = Number(turno.duracion_reservada || duraciones.get(turno.servicio_id) || duracionDefault);
  return Date.parse(`${turno.fecha}T${turno.hora}-03:00`) + minutos * 60000;
}

export function montoDelTurno(turno) {
  const pagado = pagoAprobado(turno);
  const ajuste = turno.ajuste_cobro;
  const verificado = turno.metodo_pago === "mercadopago" ? pagado : 0;
  if (Number.isSafeInteger(ajuste?.estado_pago?.centavos)) {
    return Math.max(verificado, ajuste.estado_pago.centavos);
  }
  if (ajuste?.pagos?.length) {
    const base = Math.max(ajuste.base_centavos ?? pagado, verificado);
    return Math.max(verificado, base + ajuste.pagos.reduce((total, pago) => total + pago.centavos, 0));
  }
  return ajuste && !ajuste.solo_estado ? Math.max(verificado, ajuste.centavos) : pagado;
}

// Importe realmente cobrado por turno atendido; los anticipos y ajustes
// no cuentan como tickets adicionales. Sin atenciones no hay promedio.
export function ticketPromedioAtendidos(atendidos) {
  return atendidos.length
    ? atendidos.reduce((total, turno) => total + montoDelTurno(turno), 0) / 100 / atendidos.length
    : null;
}

export function saldoDelTurno(turno) {
  if (turno.ausente || !["confirmado", "completado"].includes(turno.estado)) return 0;
  return Math.max(0, centavos(turno.precio_cobrado) - montoDelTurno(turno));
}

// A negative correction reduces already registered receipts, never an arbitrary
// selected channel. Honor the selected local channel when it has money,
// then unwind other local receipts most-recent-first. Mercado Pago is verified
// separately and never reversed by a local bookkeeping adjustment.
const mediosLocales = ["efectivo", "transferencia", "otros"];
const medioLocal = medio => mediosLocales.includes(medio) ? medio : "otros";

function movimientosDeReduccion(turno, base, pagos, monto, movimiento, crearId) {
  const saldos = Object.fromEntries(mediosLocales.map(medio => [medio, 0]));
  const aprobado = pagoAprobado(turno);
  if (turno.metodo_pago !== "mercadopago" && aprobado > 0)
    saldos[medioLocal(turno.metodo_pago)] += Math.min(Math.max(0, base), aprobado);
  // Legacy unclassified balance is not assumed to be cash or transfer.
  const legado = base - aprobado;
  if (legado > 0) saldos.otros += legado;
  for (const pago of pagos) {
    if (pago.medio !== "mercadopago" && Number.isSafeInteger(pago.centavos))
      saldos[medioLocal(pago.medio)] += pago.centavos;
  }
  const preferido = medioLocal(movimiento.medio);
  const orden = [...new Set([preferido, ...pagos.slice().reverse().filter(p => p.centavos > 0 && p.medio !== "mercadopago").map(p => medioLocal(p.medio)), medioLocal(turno.metodo_pago), ...mediosLocales])];
  const reducciones = [];
  let restante = monto;
  for (const medio of orden) {
    const descontar = Math.min(restante, Math.max(0, saldos[medio]));
    if (!descontar) continue;
    reducciones.push({ ...movimiento, id: reducciones.length ? crearId() : movimiento.id, medio, centavos: -descontar });
    restante -= descontar;
    if (!restante) break;
  }
  // A legacy discrepancy may have no classified original receipt. Isolate its
  // correction rather than falsely taking money out of cash or transfer.
  if (restante) reducciones.push({ ...movimiento, id: reducciones.length ? crearId() : movimiento.id, medio: "otros", centavos: -restante });
  return reducciones;
}

export function actualizarCobro(turno, total, tipo, movimiento, crearId = (() => { let indice = 0; return () => movimiento.id + "-ajuste-" + ++indice; })()) {
  const ajuste = turno.ajuste_cobro;
  const base = ajuste?.base_centavos ?? montoDelTurno({ ...turno, ajuste_cobro: ajuste && { ...ajuste, estado_pago: undefined } });
  const pagos = [...(ajuste?.pagos ?? [])];
  const anterior = montoDelTurno(turno);
  if (ajuste?.estado_pago) {
    const legado = anterior - montoDelTurno({ ...turno, ajuste_cobro: { ...ajuste, estado_pago: undefined } });
    if (legado) pagos.push({ centavos: legado, medio: "otros" });
  }
  if (total < anterior) pagos.push(...movimientosDeReduccion(turno, base, pagos, anterior - total, movimiento, crearId));
  else if (total > anterior) pagos.push({ ...movimiento, centavos: total - anterior });
  return {
    tipo, centavos: total, base_centavos: base, pagos,
    ...(ajuste?.corrige_sena ? { corrige_sena: true } : {}),
    ultimo_pago: total !== anterior ? movimiento.fecha : ajuste?.ultimo_pago,
  };
}

// If an assumed transfer is later corrected, undo that movement in the
// original method, then register the actual remainder in the chosen method.
// Never erase the original receipt or confirmed Mercado Pago advance.
export function ajusteCobroExplicito(turno, total, tipo, movimiento, crearId = (() => { let indice = 0; return () => movimiento.id + "-ajuste-" + ++indice; })()) {
  const anterior = montoDelTurno(turno);
  const ajuste = turno.ajuste_cobro;
  const auto = ajuste?.origen === "finalizacion_automatica" ? ajuste.pagos?.at(-1) : null;
  if (!auto || !(auto.centavos > 0) || (total === anterior && movimiento.medio === auto.medio)) {
    return actualizarCobro(turno, total, tipo, movimiento, crearId);
  }
  const previo = anterior - auto.centavos;
  const diferencia = total - previo;
  const pagos = [...ajuste.pagos, { ...movimiento, medio: auto.medio, centavos: -auto.centavos }];
  if (diferencia < 0) pagos.push(...movimientosDeReduccion(turno, ajuste.base_centavos ?? pagoAprobado(turno), pagos, -diferencia, { ...movimiento, id: crearId() }, crearId));
  else if (diferencia > 0) pagos.push({ ...movimiento, id: crearId(), centavos: diferencia });
  return { ...ajuste, tipo, centavos: total, pagos, ultimo_pago: movimiento.fecha };
}

export const camposAjusteTurno = "ajuste_cobro,monto_pagado,pago_estado,metodo_pago,precio_cobrado";

// A receipt before the service is an advance, not a decision to leave a
// debt after it ends. Explicit payment-state edits (including fiado) override
// the default. Legacy edits without an origin are treated conservatively.
export function excepcionCobroTurno(turno, fin = finTurno(turno)) {
  const ajuste = turno.ajuste_cobro;
  if (!ajuste || ajuste.tipo === "automatico") return false;
  const tipo = ajuste.estado_pago?.tipo ?? ajuste.tipo;
  if (tipo === "total") return false;
  if (["estado_manual", "anulacion"].includes(ajuste.origen)) return true;
  if (ajuste.origen === "pago_registrado" || ajuste.corrige_sena) return false;
  if (ajuste.estado_pago || ajuste.solo_estado || ["sin_cobro", "otro"].includes(tipo)) return true;
  if (tipo === "sena") {
    // An old explicit adjustment without dated movements is intentional.
    const fechas = (ajuste.pagos || []).map(pago => Date.parse(pago.fecha)).filter(Number.isFinite);
    return !fechas.length || !Number.isFinite(fin) || fechas.some(fecha => fecha >= fin);
  }
  return true;
}

// Completed manual visits default to full payment. For periods that cannot be
// reconciled automatically (legacy history or closed cash), expose the
// assumed state separately from the actually recorded amount.
export function resumenCobroTurno(turno, finalizado = finTurno(turno) <= Date.now(), fin = finTurno(turno)) {
  const importe = montoDelTurno(turno);
  const estado = turno.ajuste_cobro?.estado_pago?.tipo ?? turno.ajuste_cobro?.tipo ?? null;
  const precio = centavos(turno.precio_cobrado);
  const estimado = !excepcionCobroTurno(turno, fin) && !turno.ausente && ["confirmado", "completado"].includes(turno.estado)
    && (finalizado || turno.estado === "completado") && precio > importe;
  const movimiento = turno.ajuste_cobro?.pagos?.filter(pago => pago.medio).at(-1);
  return {
    cobrado_centavos: importe,
    computado_centavos: estimado ? precio : importe,
    estado_cobro: estimado || (!estado && importe >= precio && precio > 0) ? "total" : estado,
    cobro_estimado: estimado,
    medio_cobro: estimado ? "transferencia" : movimiento?.medio ?? turno.ajuste_cobro?.medio ?? turno.metodo_pago ?? null,
  };
}

// A no-show or cancellation can retain a deposit, another amount, or none.
// Confirmed Mercado Pago funds are real and cannot be erased here.
export function validarCobroAlAnular(turno, entrada) {
  const { tipo, centavos: monto, medio = "otros" } = entrada || {};
  const precio = centavos(turno.precio_cobrado);
  if (!["sena", "otro", "sin_cobro", "total"].includes(tipo) || !["efectivo", "transferencia", "otros"].includes(medio)
      || !Number.isSafeInteger(monto) || monto < 0 || (tipo === "sin_cobro" ? monto !== 0 : tipo === "total" ? monto !== precio : monto <= 0 || monto >= precio))
    return { error: "Elegí un estado de pago y un importe parcial válido.", status: 400 };
  const verificado = turno.metodo_pago === "mercadopago" ? pagoAprobado(turno) : 0;
  if (monto < verificado)
    return { error: "El importe no puede ser menor que el pago confirmado por Mercado Pago.", status: 409 };
  return { tipo, monto, medio };
}

export function ajusteAlCompletar(turno, movimiento) {
  const precio = centavos(turno.precio_cobrado);
  const verificado = turno.metodo_pago === "mercadopago" ? pagoAprobado(turno) : 0;
  const anterior = montoDelTurno(turno);
  const total = Math.max(verificado, precio, anterior);
  return { ...actualizarCobro(turno, total, "total", movimiento),
    origen: total > anterior ? "finalizacion_automatica" : turno.ajuste_cobro?.origen || "pago_registrado",
    medio: total > anterior ? movimiento.medio : turno.ajuste_cobro?.medio ?? turno.metodo_pago };
}

export function compararCobroOriginal(query, turno) {
  for (const campo of camposAjusteTurno.split(",")) {
    if (turno[campo] == null) query.is(campo, null);
    else query.eq(campo, campo === "ajuste_cobro" ? JSON.stringify(turno[campo]) : turno[campo]);
  }
}

export function crearCobroTurno(servicios, duracionDefault, ahora = Date.now()) {
  const duraciones = new Map(servicios.map(s => [s.id, s.duracion]));
  return turno => {
    const fin = finTurno(turno, duraciones, duracionDefault);
    const finalizado = fin <= ahora;
    const bruto = montoDelTurno(turno);
    const cobradoPorMp = turno.metodo_pago === "mercadopago" && pagoAprobado(turno) > 0;
    const mp = cobradoPorMp ? centavos(turno.comision_mp) : 0;
    const turnitsOnline = cobradoPorMp ? centavos(turno.comision_plataforma) : 0;
    const cargos = turno.turnits_comisiones;
    const filas = Array.isArray(cargos) ? cargos : cargos ? [cargos] : [];
    const turnits = turnitsOnline +
      filas.reduce((total, cargo) => total + (cargo.estado === "anulada" ? 0 : centavos(cargo.importe)), 0);
    const faltaComisionMp = cobradoPorMp && turno.comision_mp == null;
    return { bruto, mp, turnits, turnitsOnline, neto: bruto - mp - turnits, faltaComisionMp, finalizado, fin, ...resumenCobroTurno(turno, finalizado, fin) };
  };
}

export async function cargarCobroTurno(supabase, slug, ahora) {
  const servicios = [];
  const cargarServicios = async () => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("servicios").select("id,duracion")
        .eq("slug", slug).order("id").range(offset, offset + 999);
      if (error) throw error;
      servicios.push(...data);
      if (data.length < 1000) break;
    }
  };
  const [config] = await Promise.all([
    supabase.from("usuarios").select("duracion_turno").eq("slug", slug).maybeSingle(),
    cargarServicios(),
  ]);
  if (config.error) throw config.error;
  return crearCobroTurno(servicios, config.data?.duracion_turno || 30, ahora);
}
