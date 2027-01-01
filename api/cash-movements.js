import { centavos } from "./booking-income.js";
const MEDIOS = ["efectivo", "transferencia", "mercadopago", "otros"];
const medio = value => MEDIOS.includes(value) ? value : "otros";
const fechaValida = value => typeof value === "string" && Number.isFinite(Date.parse(value));

// A receipt and its later adjustments have their own effective dates.
// No assumed payment, undated legacy adjustment or service date is cash.
export function cobroBaseRegistrado(turno) {
  if (turno.pago_estado !== "aprobado" || !(Number(turno.monto_pagado) > 0) || !fechaValida(turno.fecha_pago)) return null;
  const importe = turno.ajuste_cobro?.corrige_sena
    ? turno.ajuste_cobro.base_centavos ?? turno.ajuste_cobro.centavos : centavos(turno.monto_pagado);
  if (!Number.isSafeInteger(importe) || importe <= 0) return null;
  return { id: `cobro-${turno.id}`, servicio: turno.servicio_nombre, momento: turno.fecha_pago,
    tipo: turno.tipo_cobro === "sena" || importe < centavos(turno.precio_cobrado) ? "sena" : "cobro",
    medio: medio(turno.metodo_pago), centavos: importe };
}

export function ajustesRegistrados(turno) {
  return (turno.ajuste_cobro?.pagos ?? []).filter(p => fechaValida(p.fecha) && Number.isSafeInteger(p.centavos))
    .map(p => ({ id: p.id, servicio: turno.servicio_nombre, momento: p.fecha,
      tipo: p.centavos < 0 ? "ajuste" : "cobro", medio: medio(p.medio), centavos: p.centavos }));
}

export function movimientosCobrosRegistrados(turno) {
  const base = cobroBaseRegistrado(turno);
  return [...(base ? [base] : []), ...ajustesRegistrados(turno)];
}

// Dashboard comparing to cash: same ledger, local calendar day.
export function importeCobrosRango(porDia, desde, hasta) {
  return Object.entries(porDia).reduce((total, [dia, fila]) =>
    total + (dia >= desde && dia <= hasta ? centavos(fila.volumen) : 0), 0) / 100;
}
