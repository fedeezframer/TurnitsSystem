import test from "node:test";
import assert from "node:assert/strict";
import { validarCobroAlAnular, montoDelTurno, resumenCobroTurno } from "./booking-income.js";
import { ajusteDeCajaAlAnular } from "./cash-close.js";
const turno = { estado: "confirmado", fecha: "2027-01-01", hora: "12:00", precio_cobrado: 10000, monto_pagado: 3000, pago_estado: "aprobado", metodo_pago: "efectivo" };
const contexto = {slug:"ejemplo",fecha:"2027-01-01",ahora:new Date("2027-01-01T21:00:00Z")};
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
  assert.equal(validarCobroAlAnular(mp,{tipo:"total",centavos:1000000}).monto,1000000);
  assert.equal(validarCobroAlAnular(mp,{tipo:"total",centavos:999999}).status,400);
  assert.equal((await ajusteDeCajaAlAnular(db({id:"cerrado"}),turno,{tipo:"sin_cobro",centavos:0},contexto)).status,409);
  assert.ok((await ajusteDeCajaAlAnular(db({id:"cerrado"}),turno,{tipo:"sena",centavos:300000},contexto)).ajuste);
});

import { completarCobrosPorDefecto } from "./cash-close.js";
test("open-day completed turns auto-register only the remaining balance as transfer, once", async () => {
  const base = { ...turno, duracion_reservada: 30, ajuste_cobro:null, ausente:false, sucursal_id:null };
  const rows = [
    {...base,id:"finished"},
    {...base,id:"already",estado:"completado"},
    {...base,id:"future",hora:"23:00"},
    {...base,id:"absent",ausente:true},
    {...base,id:"cancelled",estado:"cancelado"},
    {...base,id:"adjusted",ajuste_cobro:{tipo:"sena",centavos:300000}},
    {...base,id:"closed-history",fecha:"2026-12-29"},
    {...base,id:"paid",monto_pagado:10000,metodo_pago:"mercadopago"},
    {...base,id:"branch",sucursal_id:"closed-branch"},
  ];
  const query = (table) => {
    let filtered=rows, change=null;
    let check=() => true;
    const q={
      select:()=>q, order:()=>q, update:value=>{change=value;return q},
      eq:(key,val)=>{if(table==="turnos") filtered=filtered.filter(r=>key==="slug"||(typeof r[key]==="object" && r[key]!=null ? JSON.stringify(r[key])===val : r[key]===val)); else if(key==="alcance") check=()=>val==="closed-branch";return q},
      in:(key,vals)=>{filtered=filtered.filter(r=>vals.includes(r[key]));return q},
      or:(value)=>{assert.equal(value,"estado.eq.confirmado,ajuste_cobro.is.null,ajuste_cobro->>tipo.neq.total"); filtered=filtered.filter(r=>r.estado==="confirmado"||r.ajuste_cobro==null||r.ajuste_cobro?.tipo!=="total");return q},
      is:(key,val)=>{filtered=filtered.filter(r=>r[key]==null);return q},
      gte:(key,val)=>{filtered=filtered.filter(r=>r[key]>=val);return q},
      lte:(key,val)=>{filtered=filtered.filter(r=>r[key]<=val);return q},
      range:async(a,b)=>({data:table==="servicios"?[]:filtered.slice(a,b+1),error:null}),
      maybeSingle:async()=>{
        if(table==="finanzas_cierres_caja")return {data:check()?{id:"closed"}:null,error:null};
        if(table==="usuarios")return {data:{duracion_turno:30},error:null};
        if(change && filtered[0])Object.assign(filtered[0],change);
        return {data:filtered[0]||null,error:null};
      }
    };return q;
  };
  const supabase={from:query},branchPanel={from:(_,table)=>query(table)},req={auth:{rol:"owner"}};
  const args={supabase,branchPanel,req,slug:"test",fecha:"2027-01-01",ahora:new Date("2027-01-01T21:00:00Z")};
  assert.equal(await completarCobrosPorDefecto(args),5); // two balances and three status-only updates
  for(const id of ["finished","already"]){
    const row = rows.find(r=>r.id===id);
    assert.equal(row.estado,"completado");
    assert.equal(montoDelTurno(row),1000000);
    assert.deepEqual(row.ajuste_cobro.pagos.map(({centavos,medio,fecha})=>({centavos,medio,fecha})),[{centavos:700000,medio:"transferencia",fecha:"2027-01-01T15:30:00.000Z"}]);
  }
  assert.equal(await completarCobrosPorDefecto(args),0);
  assert.equal(rows.find(r=>r.id==="branch").ajuste_cobro,null);
  assert.equal(rows.find(r=>r.id==="closed-history").ajuste_cobro,null);
  assert.equal(rows.find(r=>r.id==="absent").ajuste_cobro,null);
  assert.equal(rows.find(r=>r.id==="adjusted").ajuste_cobro.tipo,"sena");
});
