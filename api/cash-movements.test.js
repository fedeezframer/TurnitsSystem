import test from "node:test";
import assert from "node:assert/strict";
import { movimientosCobrosRegistrados, cobroBaseRegistrado, ajustesRegistrados, importeCobrosRango } from "./cash-movements.js";
const turno={ id:"qa",fecha:"2027-01-04",fecha_pago:"2027-01-01T21:07:34.537Z",pago_estado:"aprobado",monto_pagado:"500",precio_cobrado:"2500",tipo_cobro:"sena",metodo_pago:"mercadopago" };
test("future service advance is cash on actual payment date, not service date", () => {
  const [pago]=movimientosCobrosRegistrados(turno);
  assert.equal(pago.momento,turno.fecha_pago);
  assert.equal(pago.centavos,50000);
  assert.equal(pago.tipo,"sena");
  assert.equal(pago.medio,"mercadopago");
  assert.equal(cobroBaseRegistrado({...turno,estado:"cancelado"}).centavos,50000);
});
test("pending or undated assumptions do not create cash", () => {
  assert.deepEqual(movimientosCobrosRegistrados({...turno,pago_estado:"pendiente"}),[]);
  assert.deepEqual(movimientosCobrosRegistrados({...turno,fecha_pago:null}),[]);
});
test("recorded adjustment credits and reversals keep their own date", () => {
  const ajuste_cobro={pagos:[{id:"auto",fecha:"2027-01-04T17:00:00Z",centavos:200000,medio:"transferencia"},{id:"reversal",fecha:"2027-01-05T10:00:00Z",centavos:-200000,medio:"transferencia"},{id:"legacy",centavos:5000}]};
  const pagos=movimientosCobrosRegistrados({...turno,ajuste_cobro});
  assert.equal(pagos.length,3);
  assert.equal(pagos.reduce((sum,p)=>sum+p.centavos,0),50000);
  assert.equal(ajustesRegistrados({ajuste_cobro})[1].tipo,"ajuste");
  assert.equal(cobroBaseRegistrado({...turno,ajuste_cobro:{corrige_sena:true,base_centavos:30000}}).centavos,30000);
});
test("range compares receipts, includes reversals and excludes future dates", () => {
  const dias={"2026-12-31":{volumen:300},"2027-01-01":{volumen:500},"2027-01-04":{volumen:2000},"2027-01-05":{volumen:-2000}};
  assert.equal(importeCobrosRango(dias,"2027-01-01","2027-01-01"),500);
  assert.equal(importeCobrosRango(dias,"2027-01-01","2027-01-31"),500);
  assert.equal(importeCobrosRango(dias,"2026-12-31","2027-01-05"),800);
});
