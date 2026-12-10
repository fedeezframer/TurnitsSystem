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
  if (ajuste?.pagos?.length) {
    const base = Math.max(ajuste.base_centavos, turno.metodo_pago === "mercadopago" ? pagado : 0);
    return base + ajuste.pagos.reduce((total, pago) => total + pago.centavos, 0);
  }
  return ajuste && !ajuste.solo_estado ? Math.max(turno.metodo_pago === "mercadopago" ? pagado : 0, ajuste.centavos) : pagado;
}

export function ingresoDelTurno(turno, finalizado) {
  const recibido = montoDelTurno(turno);
  const ajuste = turno.ajuste_cobro;
  const ajusteDeCaja = ajuste && !ajuste.solo_estado && !ajuste.pagos?.length && !ajuste.corrige_sena;
  const completado = turno.estado === "completado" || (turno.estado === "confirmado" && finalizado);
  const estado = ajuste?.estado_pago;
  if (estado && !turno.ausente && ["confirmado", "completado"].includes(turno.estado) && (!completado || estado.finalizado)) {
    return estado.tipo === "total" ? centavos(turno.precio_cobrado) : estado.centavos;
  }
  if (completado && !turno.ausente && !ajusteDeCaja) {
    return Math.max(recibido, centavos(turno.precio_cobrado));
  }
  return recibido;
}

export function crearCobroTurno(servicios, duracionDefault, ahora = Date.now()) {
  const duraciones = new Map(servicios.map(s => [s.id, s.duracion]));
  return turno => {
    const finalizado = finTurno(turno, duraciones, duracionDefault) <= ahora;
    const bruto = ingresoDelTurno(turno, finalizado);
    const cobradoPorMp = turno.metodo_pago === "mercadopago" && pagoAprobado(turno) > 0;
    const mp = cobradoPorMp ? centavos(turno.comision_mp) : 0;
    const turnitsOnline = cobradoPorMp ? centavos(turno.comision_plataforma) : 0;
    const cargos = turno.turnits_comisiones;
    const filas = Array.isArray(cargos) ? cargos : cargos ? [cargos] : [];
    const turnits = turnitsOnline +
      filas.reduce((total, cargo) => total + (cargo.estado === "anulada" ? 0 : centavos(cargo.importe)), 0);
    const faltaComisionMp = cobradoPorMp && turno.comision_mp == null;
    return { bruto, mp, turnits, turnitsOnline, neto: bruto - mp - turnits, faltaComisionMp, finalizado };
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
