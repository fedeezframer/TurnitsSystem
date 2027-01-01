import test from "node:test";
import assert from "node:assert/strict";
import { serializarPorClave, verificarCupoPago, tituloNotificacionLimpio, idAlertaSobreventa } from "./payment-notifications.js";
test("three concurrent notifications for the same payment create one turn and zero conflicts", async () => {
  let turno=null, inserts=0, conflicts=0;
  const serial=serializarPorClave();
  const handle=()=>serial("198599106002",async()=>{
    if(turno)return "duplicado";
    const estado=await verificarCupoPago({leerCupo:async()=>turno?1:0,buscarPago:async()=>turno,capacidad:1});
    if(estado==="lleno"){conflicts++;return estado;}
    if(estado==="duplicado")return estado;
    await new Promise(resolve=>setTimeout(resolve,5));
    turno={id:"turno"}; inserts++; return "confirmado";
  });
  assert.deepEqual(await Promise.all([handle(),handle(),handle()]),["confirmado","duplicado","duplicado"]);
  assert.equal(inserts,1); assert.equal(conflicts,0);
});
test("cross-process race rechecks same payment instead of alarming", async ()=>{
  assert.equal(await verificarCupoPago({leerCupo:async()=>1,buscarPago:async()=>({id:"same-payment"}),capacidad:1}),"duplicado");
  assert.equal(await verificarCupoPago({leerCupo:async()=>1,buscarPago:async()=>null,capacidad:1}),"lleno");
  assert.equal(await verificarCupoPago({leerCupo:async()=>0,buscarPago:async()=>null,capacidad:1}),"disponible");
  await assert.rejects(verificarCupoPago({leerCupo:async()=>null,buscarPago:async()=>null,capacidad:1}));
});
test("queue releases after an error and unrelated payments do not wait", async ()=>{
  const serial=serializarPorClave();
  const failed=serial("a",async()=>{throw new Error("failed")});
  const next=serial("a",async()=>42);
  assert.equal(await serial("b",async()=>23),23);
  await assert.rejects(failed);assert.equal(await next,42);
});
test("clean notification titles and stable separate conflict IDs",()=>{
  assert.equal(tituloNotificacionLimpio("⚠️ Conflicto de sobreventa"),"Conflicto de sobreventa");
  assert.equal(tituloNotificacionLimpio("✅ Turno pagado 🎉"),"Turno pagado");
  assert.equal(tituloNotificacionLimpio("Plan Básico (50%)"),"Plan Básico (50%)");
  const id=idAlertaSobreventa("negocio","123");
  assert.match(id,/^[\da-f]{8}-[\da-f]{4}-5[\da-f]{3}-8[\da-f]{3}-[\da-f]{12}$/);
  assert.equal(id,idAlertaSobreventa("negocio",123));
  assert.notEqual(id,idAlertaSobreventa("otro",123));
  assert.notEqual(id,idAlertaSobreventa("negocio",456));
});
