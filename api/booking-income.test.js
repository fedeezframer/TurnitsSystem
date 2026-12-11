import test from "node:test";
import assert from "node:assert/strict";
import { ajustePorEstado, actualizarCobro, crearCobroTurno, montoDelTurno, saldoDelTurno } from "./booking-income.js";

const turno = { estado: "confirmado", fecha: "2026-12-12", hora: "17:00", duracion_reservada: 30,
  precio_cobrado: 10000, monto_pagado: 3000, pago_estado: "aprobado", metodo_pago: "mercadopago" };
const movimiento = { id: "prueba", fecha: "2026-12-12T21:00:00.000Z", medio: "efectivo" };

test("a deposit does not become a full payment when the appointment ends", () => {
  const cobro = crearCobroTurno([], 30, Date.parse("2026-12-12T21:00:00Z"));
  assert.equal(cobro(turno).bruto, 300000);
  assert.equal(saldoDelTurno(turno), 700000);
  assert.equal(cobro({ ...turno, estado: "completado" }).bruto, 300000);
  assert.equal(cobro({ ...turno, estado: "cancelado" }).bruto, 300000);
  assert.equal(saldoDelTurno({ ...turno, ausente: true }), 0);
  assert.equal(cobro({ ...turno, monto_pagado: 0, pago_estado: "sin_pago", metodo_pago: "none" }).bruto, 0);
});

test("explicit payments and corrections keep the original deposit and record only the difference", () => {
  const completo = { ...turno, ajuste_cobro: actualizarCobro(turno, 1000000, "total", movimiento) };
  assert.equal(montoDelTurno(completo), 1000000);
  assert.equal(completo.ajuste_cobro.pagos[0].centavos, 700000);
  const corregido = { ...completo, ajuste_cobro: actualizarCobro(completo, 500000, "otro", { ...movimiento, id: "ajuste" }) };
  assert.equal(montoDelTurno(corregido), 500000);
  assert.equal(corregido.ajuste_cobro.pagos[1].centavos, -500000);
  const legado = { ...turno, ajuste_cobro: { solo_estado: true, estado_pago: { tipo: "otro", centavos: 400000 } } };
  const nuevo = { ...legado, ajuste_cobro: actualizarCobro(legado, 500000, "otro", movimiento) };
  assert.equal(montoDelTurno(nuevo), 500000);
  assert.equal(nuevo.ajuste_cobro.pagos.filter(pago => pago.fecha).length, 1);
});

test("appointment actions calculate their default collection and keep verified payments", () => {
  const manual = { ...turno, metodo_pago: "transferencia", porcentaje_sena: 25 };
  const completo = ajustePorEstado(manual, "completado", movimiento);
  assert.equal(completo.tipo, "total");
  assert.equal(completo.centavos, 1000000);
  assert.equal(completo.pagos.at(-1).centavos, 700000);

  const ausencia = ajustePorEstado(manual, "no_asistio", movimiento);
  assert.equal(ausencia.tipo, "sena");
  assert.equal(ausencia.centavos, 250000);
  assert.equal(ajustePorEstado({ ...manual, porcentaje_sena: null }, "no_asistio", movimiento).centavos, 300000);

  const cancelado = ajustePorEstado(manual, "cancelado", movimiento);
  assert.equal(cancelado.tipo, "sin_cobro");
  assert.equal(cancelado.pagos.at(-1).centavos, -300000);
  assert.equal(montoDelTurno({ ...manual, ajuste_cobro: cancelado }), 0);
  assert.equal(montoDelTurno({ ...turno, ajuste_cobro: ajustePorEstado(turno, "cancelado", movimiento) }), 300000);
  assert.equal(ajustePorEstado({ ...manual, ajuste_cobro: cancelado }, "cancelado", movimiento).pagos.length, 1);
});
