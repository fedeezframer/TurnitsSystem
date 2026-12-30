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

export function actualizarCobro(turno, total, tipo, movimiento) {
  const ajuste = turno.ajuste_cobro;
  const base = ajuste?.base_centavos ?? montoDelTurno({ ...turno, ajuste_cobro: ajuste && { ...ajuste, estado_pago: undefined } });
  const pagos = [...(ajuste?.pagos ?? [])];
  const anterior = montoDelTurno(turno);
  if (ajuste?.estado_pago) {
    const legado = anterior - montoDelTurno({ ...turno, ajuste_cobro: { ...ajuste, estado_pago: undefined } });
    if (legado) pagos.push({ centavos: legado, medio: "otros" });
  }
  if (total !== anterior) pagos.push({ ...movimiento, centavos: total - anterior });
  return {
    tipo, centavos: total, base_centavos: base, pagos,
    ...(ajuste?.corrige_sena ? { corrige_sena: true } : {}),
    ultimo_pago: total !== anterior ? movimiento.fecha : ajuste?.ultimo_pago,
  };
}

export const camposAjusteTurno = "ajuste_cobro,monto_pagado,pago_estado,metodo_pago,precio_cobrado";

// A completed visit defaults to fully paid in the agenda. For older or
// closed cash periods this remains a display default; never backdate cash.
export function resumenCobroTurno(turno, finalizado = finTurno(turno) <= Date.now()) {
  const importe = montoDelTurno(turno);
  const estado = turno.ajuste_cobro?.estado_pago?.tipo ?? turno.ajuste_cobro?.tipo ?? null;
  const precio = centavos(turno.precio_cobrado);
  const estimado = !estado && !turno.ausente && ["confirmado", "completado"].includes(turno.estado)
    && (finalizado || turno.estado === "completado") && precio > importe;
  return {
    cobrado_centavos: importe,
    computado_centavos: estimado ? precio : importe,
    estado_cobro: estado,
    cobro_estimado: estimado,
  };
}

// A no-show or cancellation can retain a deposit, another amount, or none.
// Confirmed Mercado Pago funds are real and cannot be erased here.
export function validarCobroAlAnular(turno, entrada) {
  const { tipo, centavos: monto, medio = "otros" } = entrada || {};
  const precio = centavos(turno.precio_cobrado);
  if (!["sena", "otro", "sin_cobro", "total"].includes(tipo) || !["efectivo", "transferencia", "otros"].includes(medio)
      || !Number.isSafeInteger(monto) || monto < 0 || (tipo === "sin_cobro" ? monto !== 0 : tipo === "total" ? monto !== precio || monto > montoDelTurno(turno) : monto <= 0 || monto >= precio))
    return { error: "Elegí un estado de pago y un importe parcial válido.", status: 400 };
  const verificado = turno.metodo_pago === "mercadopago" ? pagoAprobado(turno) : 0;
  if (monto < verificado)
    return { error: "El importe no puede ser menor que el pago confirmado por Mercado Pago.", status: 409 };
  return { tipo, monto, medio };
}

export function ajusteAlCompletar(turno, movimiento) {
  const precio = centavos(turno.precio_cobrado);
  const verificado = turno.metodo_pago === "mercadopago" ? pagoAprobado(turno) : 0;
  return actualizarCobro(turno, Math.max(verificado, precio), "total", movimiento);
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
    return { bruto, mp, turnits, turnitsOnline, neto: bruto - mp - turnits, faltaComisionMp, finalizado, fin, ...resumenCobroTurno(turno, finalizado) };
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
