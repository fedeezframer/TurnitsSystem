import test from "node:test";
import assert from "node:assert/strict";
import { validarCobroAlAnular, montoDelTurno, resumenCobroTurno } from "./booking-income.js";
import { ajusteDeCajaAlAnular } from "./cash-close.js";
const turno = { estado: "confirmado", fecha: "2026-12-12", hora: "12:00", precio_cobrado: 10000, monto_pagado: 3000, pago_estado: "aprobado", metodo_pago: "efectivo" };
const contexto = {slug:"ejemplo",fecha:"2026-12-12",ahora:new Date("2026-12-12T21:00:00Z")};
function db(cierre) { const query = { select:()=>query, eq:()=>query, maybeSingle:async()=>({data:cierre,error:null}) }; return {from:()=>query}; }
test("cancellation and absence save only the actual amount, including a zero or custom amount",async()=>{
  for(const [tipo,centavos] of [["sena",300000],["otro",450000],["sin_cobro",0]]) {
    const result = await ajusteDeCajaAlAnular(db(null),turno,{tipo,centavos,medio:"efectivo"},contexto);
    assert.ok(result.ajuste);
    for(const estado of ["cancelado","no_asistio"]) {
      const cambiado = {...turno,estado,ajuste_cobro:result.ajuste};
      assert.equal(montoDelTurno(cambiado),centavos);
      assert.equal(resumenCobroTurno(cambiado,true).computado_centavos,centavos);
      assert.equal(resumenCobroTurno(cambiado,true).estado_cobro,tipo);
    }
  }
});
test("verified MP funds and closed cash are protected",async()=>{
  const mp = {...turno,metodo_pago:"mercadopago"};
  assert.equal(validarCobroAlAnular(mp,{tipo:"sin_cobro",centavos:0}).status,409);
  assert.equal(validarCobroAlAnular(mp,{tipo:"otro",centavos:100000}).status,409);
  assert.equal(validarCobroAlAnular(mp,{tipo:"otro",centavos:1000001}).status,400);
  assert.equal(validarCobroAlAnular(mp,{tipo:"total",centavos:1000000}).status,400);
  assert.equal((await ajusteDeCajaAlAnular(db({id:"cerrado"}),turno,{tipo:"sin_cobro",centavos:0},contexto)).status,409);
  assert.ok((await ajusteDeCajaAlAnular(db({id:"cerrado"}),turno,{tipo:"sena",centavos:300000},contexto)).ajuste);
});
