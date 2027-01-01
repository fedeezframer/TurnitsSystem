// Financial totals are in integer cents. A reservation and a receipt are different
// concepts: retained deposits can generate revenue without an attended appointment.
export const esTurnoAtendido = (turno, cobro) =>
  !turno.ausente && (turno.estado === "completado" ||
    (turno.estado === "confirmado" && cobro.finalizado));

export const esTurnoContable = turno => turno.estado !== "pendiente";

export function minutosReservados(turno, duracionServicio, duracionDefault = 30) {
  const duracion = Number(turno.duracion_reservada || duracionServicio || duracionDefault);
  return Number.isFinite(duracion) && duracion > 0 ? duracion : 0;
}

export function porcentajeEmpleado(miembro) {
  return miembro?.puede_recibir_pagos_personales ? 100 :
    Math.min(100, Math.max(0, Number(miembro?.comision_por_servicio) || 0));
}

// Offline fees are incurred when the reservation is made, including pending or
// rejected reservations. An unapproved online payment/commission is not revenue.
export function cobroFinanciero(turno, calcularCobro) {
  const cobro = calcularCobro(turno);
  if (esTurnoContable(turno)) return cobro;
  const turnits = cobro.turnits - cobro.turnitsOnline;
  return { ...cobro, bruto: 0, mp: 0, turnits, turnitsOnline: 0,
    neto: -turnits, faltaComisionMp: false };
}

export const comisionEmpleado = (cobro, porcentaje) =>
  Math.round(Math.max(0, cobro.neto) * porcentaje / 100);

export function resumenFinanciero(turnos, calcularCobro, { porcentaje = 0, duracionPorServicio = new Map(), duracionDefault = 30 } = {}) {
  const resumen = { bruto: 0, neto: 0, mp: 0, turnits: 0, turnitsOnline: 0,
    sinComisionMp: 0, atendidos: 0, brutoAtendido: 0, minutosTrabajados: 0,
    comision: 0, comisionAtendida: 0, conCobro: 0 };
  for (const turno of turnos) {
    const cobro = cobroFinanciero(turno, calcularCobro);
    resumen.bruto += cobro.bruto;
    resumen.neto += cobro.neto;
    resumen.mp += cobro.mp;
    resumen.turnits += cobro.turnits;
    resumen.turnitsOnline += cobro.turnitsOnline;
    resumen.sinComisionMp += Number(cobro.faltaComisionMp);
    const comision = comisionEmpleado(cobro, porcentaje);
    resumen.comision += comision;
    if (cobro.bruto > 0) resumen.conCobro++;
    if (!esTurnoAtendido(turno, cobro)) continue;
    resumen.atendidos++;
    resumen.brutoAtendido += cobro.bruto;
    resumen.comisionAtendida += comision;
    resumen.minutosTrabajados += minutosReservados(turno, duracionPorServicio.get(turno.servicio_id), duracionDefault);
  }
  return { ...resumen,
    ticket: resumen.atendidos ? resumen.brutoAtendido / 100 / resumen.atendidos : null,
    comisionPromedio: resumen.atendidos ? resumen.comisionAtendida / 100 / resumen.atendidos : null,
  };
}
