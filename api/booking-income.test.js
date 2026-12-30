import test from "node:test";
import assert from "node:assert/strict";
import { ajusteAlCompletar, actualizarCobro, crearCobroTurno, montoDelTurno, saldoDelTurno, ticketPromedioAtendidos } from "./booking-income.js";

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

test("completion collects the balance and attendance changes preserve existing receipts", () => {
  const manual = { ...turno, metodo_pago: "transferencia" };
  const completo = ajusteAlCompletar(manual, movimiento);
  assert.equal(completo.tipo, "total");
  assert.equal(completo.centavos, 1000000);
  assert.equal(completo.pagos.at(-1).centavos, 700000);
  for (const cambio of [{ estado: "cancelado" }, { ausente: true }]) {
    assert.equal(montoDelTurno({ ...manual, ...cambio }), 300000);
    assert.equal(montoDelTurno({ ...manual, monto_pagado: 0, ...cambio }), 0);
    assert.equal(montoDelTurno({ ...manual, ajuste_cobro: completo, ...cambio }), 1000000);
  }
});

test("legacy durations and corrected payments use the same calculation across views", () => {
  const cobro = crearCobroTurno([{ id: "corte", duracion: 45 }], 30, Date.parse("2026-12-12T20:40:00Z"));
  const legado = { ...turno, servicio_id: "corte", duracion_reservada: null, metodo_pago: "transferencia",
    ajuste_cobro: { estado_pago: { tipo: "total", centavos: 1000000 } } };
  assert.equal(cobro(legado).finalizado, false);
  assert.equal(cobro(legado).bruto, 1000000);
  const posterior = crearCobroTurno([{ id: "corte", duracion: 45 }], 30, Date.parse("2026-12-12T20:45:00Z"));
  assert.equal(posterior(legado).finalizado, true);
});

test("ticket promedio averages collected amount per attended booking, not payment movements", () => {
  const deposit = { ...turno, estado: "completado" };
  const paid = { ...deposit, ajuste_cobro: actualizarCobro(deposit, 1000000, "total", movimiento) };
  const zero = { ...deposit, monto_pagado: 0, pago_estado: "sin_pago" };
  assert.equal(ticketPromedioAtendidos([deposit, paid]), 6500);
  assert.equal(ticketPromedioAtendidos([zero]), 0);
  assert.equal(ticketPromedioAtendidos([]), null);
  const corrected = { ...paid, ajuste_cobro: actualizarCobro(paid, 500000, "otro", movimiento) };
  assert.equal(ticketPromedioAtendidos([deposit, corrected]), 4000);
});

test("completed visits display full payment by default without inventing cash", () => {
  const now = Date.parse("2026-12-12T21:00:00Z");
  const resumen = crearCobroTurno([], 30, now);
  assert.equal(resumen(turno).computado_centavos, 1000000);
  assert.equal(resumen(turno).cobrado_centavos, 300000);
  assert.equal(resumen(turno).cobro_estimado, true);
  assert.equal(resumen(turno).bruto, 300000);
  for (const estado of ["cancelado", "no_asistio", "pendiente"]) {
    assert.equal(resumen({...turno, estado}).computado_centavos, 300000);
  }
  assert.equal(resumen({...turno, ausente: true}).computado_centavos, 300000);
  assert.equal(resumen({...turno, ajuste_cobro: { tipo: "otro", centavos: 400000 }}).computado_centavos, 400000);
  assert.equal(crearCobroTurno([], 30, now - 3600000)(turno).computado_centavos, 300000);
});
