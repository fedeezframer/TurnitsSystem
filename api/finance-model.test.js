import test from "node:test";
import assert from "node:assert/strict";
import { crearCobroTurno } from "./booking-income.js";
import { resumenFinanciero, cobroFinanciero, porcentajeEmpleado, minutosReservados } from "./finance-model.js";

const cobro = crearCobroTurno([{ id: "s", duracion: 30 }], 30, Date.parse("2027-01-01T18:35:00Z"));
const turno = (id, equipo_id, precio, extra = {}) => ({
  id, equipo_id, servicio_id: "s", fecha: "2027-01-01", hora: "08:00:00",
  duracion_reservada: 45, estado: "completado", ausente: false, precio_cobrado: precio,
  pago_estado: "aprobado", metodo_pago: "transferencia", monto_pagado: precio, ...extra,
});
const filas = [
  turno("a1", "ana", 10000, { metodo_pago: "mercadopago", comision_mp: 500, comision_plataforma: 200,
    turnits_comisiones: [{ importe: 300, estado: "pendiente" }] }),
  turno("a2", "ana", 10000, { estado: "cancelado", monto_pagado: 3000, metodo_pago: "mercadopago",
    comision_mp: 150, comision_plataforma: 100, turnits_comisiones: [{ importe: 100, estado: "pendiente" }] }),
  turno("a3", "ana", 9000, { estado: "pendiente", monto_pagado: 0, pago_estado: "pendiente", comision_plataforma: 70,
    turnits_comisiones: [{ importe: 100, estado: "anulada" }] }),
  turno("a4", "ana", 15000, { estado: "confirmado", fecha: "2027-01-03", monto_pagado: 0, pago_estado: "sin_pago" }),
  turno("b1", "beto", 20000, { estado: "no_asistio", ausente: true, monto_pagado: 5000 }),
  turno("b2", "beto", 20000),
  turno("d1", "dueño", 5000),
];

test("reconciles business, employee and owner: real retained deposits, same actual fees", () => {
  const negocio = resumenFinanciero(filas, cobro);
  const ana = resumenFinanciero(filas.filter(t => t.equipo_id === "ana"), cobro, { porcentaje: 40 });
  const beto = resumenFinanciero(filas.filter(t => t.equipo_id === "beto"), cobro, { porcentaje: 50 });
  const propio = resumenFinanciero(filas.filter(t => t.equipo_id === "dueño"), cobro);
  assert.equal(negocio.bruto / 100, 43000);
  assert.equal(negocio.neto / 100, 41650);
  assert.equal(negocio.bruto, ana.bruto + beto.bruto + propio.bruto);
  assert.equal(negocio.neto, ana.neto + beto.neto + propio.neto);
  assert.equal(ana.bruto / 100, 13000);
  assert.equal(ana.neto / 100, 11650);
  assert.equal(ana.comision / 100, 4660);
  assert.equal(beto.comision / 100, 12500);
  assert.equal(ana.comisionPromedio, 3600);
  assert.equal(negocio.ticket, 35000 / 3);
  assert.equal(ana.minutosTrabajados, 45);
  assert.equal(negocio.atendidos, 3);
});

test("only actual offline charge survives a pending appointment", () => {
  const pendiente = turno("p", "ana", 12000, { estado: "pendiente", pago_estado: "pendiente", monto_pagado: 0,
    metodo_pago: "mercadopago", comision_mp: 700, comision_plataforma: 500,
    turnits_comisiones: [{ importe: 300, estado: "pendiente" }, { importe: 200, estado: "anulada" }] });
  const c = cobroFinanciero(pendiente, cobro);
  assert.deepEqual([c.bruto, c.mp, c.turnits, c.neto], [0,0,30000,-30000]);
  const r = resumenFinanciero([pendiente], cobro, { porcentaje: 50 });
  assert.equal(r.atendidos, 0);
  assert.equal(r.comision, 0);
  assert.equal(r.comisionPromedio, null);
  assert.equal(r.ticket, null);
});

test("payment-independent attendance, reserved duration and configured employee percentage", () => {
  const futuroPagado = turno("f", "ana", 12000, { estado: "confirmado", fecha: "2027-01-04" });
  const atendido = turno("a", "ana", 5000, { estado: "confirmado", duracion_reservada: 60 });
  const r = resumenFinanciero([futuroPagado, atendido], cobro, { porcentaje: porcentajeEmpleado({ puede_recibir_pagos_personales:true, comision_por_servicio: 40 }) });
  assert.equal(r.bruto / 100, 17000);
  assert.equal(r.atendidos, 1);
  assert.equal(r.minutosTrabajados, 60);
  assert.equal(r.ticket, 5000);
  assert.equal(r.comisionPromedio, 5000);
  assert.equal(r.comision / 100, 17000);
  assert.equal(minutosReservados({ duracion_reservada: 45 }, 30), 45);
});
