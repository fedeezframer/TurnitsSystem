import test from "node:test";
import assert from "node:assert/strict";
import { completarCobrosPorDefecto, prepararPagoManual, ajusteDeCajaAlAnular, registerCashClose, ajusteDeCajaAlCompletar } from "./cash-close.js";
import { montoDelTurno, resumenCobroTurno } from "./booking-income.js";

const now = new Date("2027-01-01T18:00:00.000Z");
const fecha = "2027-01-01";
const base = { slug:"qa", id:"turno", estado:"confirmado", fecha, hora:"10:00:00",
  duracion_reservada:30, precio_cobrado:10000, monto_pagado:0, pago_estado:"sin_pago",
  metodo_pago:"none", ajuste_cobro:null, ausente:false, equipo_id:"a", sucursal_id:null, servicio_id:"corte", servicio_nombre:"Corte" };
function fixture(turnos=[], cierres=[]) {
  const tables = {
    turnos: turnos.map((t,i)=>({...base,id:String(i),...t})),
    finanzas_cierres_caja: cierres.map(c=>({slug:"qa", ...c})),
    servicios:[{id:"corte",slug:"qa",duracion:30}],
    usuarios:[{slug:"qa",duracion_turno:30}],
  };
  class Query {
    constructor(tabla) { this.tabla=tabla; this.filtros=[]; this.columnas="*"; }
    select(columnas="*") { this.columnas=columnas; return this; }
    update(data) { this.cambios=data; return this; }
    insert(data) { this.nuevo=data; return this; }
    value(row,key) { const [k,prop]=key.split("->>"); return prop ? row[k]?.[prop] : row[k]; }
    eq(key,val) { this.filtros.push(r=>typeof this.value(r,key)==="object" && this.value(r,key)!=null ? JSON.stringify(this.value(r,key))===val : this.value(r,key)===val); return this; }
    is(key,val) { this.filtros.push(r=>this.value(r,key)==null && val==null); return this; }
    in(key,vals) { this.filtros.push(r=>vals.includes(this.value(r,key))); return this; }
    or(value) {
      assert.equal(value,"estado.eq.confirmado,ajuste_cobro.is.null,ajuste_cobro->>tipo.neq.total");
      this.filtros.push(r=>r.estado==="confirmado"||r.ajuste_cobro==null||(r.ajuste_cobro?.tipo!=null&&r.ajuste_cobro.tipo!=="total"));return this;
    }
    gte(k,v) { this.filtros.push(r=>this.value(r,k)!=null && this.value(r,k)>=v); return this; }
    lte(k,v) { this.filtros.push(r=>this.value(r,k)!=null && this.value(r,k)<=v); return this; }
    lt(k,v) { this.filtros.push(r=>this.value(r,k)!=null && this.value(r,k)<v); return this; }
    gt(k,v) { this.filtros.push(r=>this.value(r,k)!=null && this.value(r,k)>v); return this; }
    order() { return this; }
    range(a,b) { this.ventana=[a,b]; return this; }
    run() {
      if(this.nuevo) tables[this.tabla].push(structuredClone(this.nuevo));
      let rows=this.nuevo ? [this.nuevo] : tables[this.tabla].filter(r=>this.filtros.every(f=>f(r)));
      if(this.ventana) rows=rows.slice(this.ventana[0],this.ventana[1]+1);
      if(this.cambios) rows.forEach(r=>Object.assign(r,structuredClone(this.cambios)));
      return structuredClone(rows.map(r=>this.columnas==="*"?r:Object.fromEntries(this.columnas.split(",").map(k=>k.trim()).filter(k=>k in r).map(k=>[k,r[k]]))));
    }
    then(resolve,reject) { return Promise.resolve().then(()=>({data:this.run(),error:null})).then(resolve,reject); }
    async maybeSingle() { return {data:this.run()[0]??null,error:null}; }
    async single() { return this.maybeSingle(); }
  }
  const supabase={from:table=>new Query(table)};
  const branchPanel={from:(req,table)=>{
    const q=supabase.from(table);
    if(req.sucursalAdmin && table==="turnos"){
      if(req.sucursalAdmin.id==="principal") q.is("sucursal_id",null);
      else q.eq("sucursal_id",req.sucursalAdmin.id);
    }
    return q;
  }};
  const req={auth:{slug:"qa",rol:"dueño"},params:{slug:"qa"},query:{}};
  const ejecutar=(r=req)=>completarCobrosPorDefecto({supabase,branchPanel,req:r,slug:"qa",fecha,ahora:now});
  const routes={};
  const app={get:(p,...handlers)=>routes["GET "+p]=handlers.at(-1),post:(p,...handlers)=>routes["POST "+p]=handlers.at(-1),put:()=>{}};
  registerCashClose({app,supabase,branchPanel,requireAuth:()=>{},cleanSlug:s=>s,today:()=>fecha,now:()=>now.getTime()});
  const request=async (path,r=req,method="GET")=>{
    let status=200,body;
    const res={set:()=>res,status:code=>{status=code;return res;},json:data=>{body=data;return res;}};
    await routes[method+" "+path](r,res);
    return {status,body};
  };
  return {tables,supabase,branchPanel,req,ejecutar,request};
}

test("el GET de caja liquida balances, recupera el día abierto y no duplica", async()=>{
  const f=fixture([
    {fecha:"2026-12-31",hora:"10:00:00"},
    {fecha:"2026-12-31",hora:"23:50:00",precio_cobrado:2000},
    {monto_pagado:3000,pago_estado:"aprobado",metodo_pago:"mercadopago",fecha_pago:"2027-01-01T12:00:00.000Z"},
    {hora:"22:00:00"},
    {estado:"pendiente"},{estado:"cancelado"},{estado:"no_asistio",ausente:true},
    {fecha:"2026-12-29",hora:"10:00:00"},
  ]);
  const r=await f.request("/finanzas/:slug/caja");
  assert.equal(r.status,200);
  assert.equal(r.body.cobros.transferencia,900000); // $2k midnight + $7k local
  assert.equal(r.body.cobros.mercadopago,300000);
  const t=f.tables.turnos;
  assert.equal(t[0].estado,"completado");
  assert.equal(t[0].ajuste_cobro.pagos[0].fecha,"2026-12-31T13:30:00.000Z");
  assert.equal(t[1].ajuste_cobro.pagos[0].fecha,"2027-01-01T03:20:00.000Z");
  assert.equal(t[2].ajuste_cobro.pagos[0].centavos,700000);
  assert.equal(montoDelTurno(t[2]),1000000);
  for(const row of t.slice(3)) assert.equal(row.ajuste_cobro,null);
  const again=await f.request("/finanzas/:slug/caja");
  assert.deepEqual(again.body.cobros,r.body.cobros);
  assert.equal(await f.ejecutar(),0);
});

test("dos lecturas simultáneas registran el mismo saldo una sola vez",async()=>{
  const f=fixture([{}]);
  const resultados=await Promise.all([f.ejecutar(), f.ejecutar()]);
  assert.equal(resultados.reduce((a,b)=>a+b,0),1);
  assert.equal(f.tables.turnos[0].ajuste_cobro.pagos.length,1);
});

test("no modifica caja cerrada global ni principal/sucursal; mantiene pagado estimado",async()=>{
  const f=fixture([
    {fecha:"2026-12-31"},
    {sucursal_id:null},
    {sucursal_id:"branch-a"},
    {sucursal_id:"branch-b"},
  ],[
    {fecha:"2026-12-31",alcance:"negocio",cobros:{transferencia:0}},
    {fecha,alcance:"principal",cobros:{transferencia:0}},
    {fecha,alcance:"branch-a",cobros:{transferencia:0}},
  ]);
  const cierres=structuredClone(f.tables.finanzas_cierres_caja);
  await f.ejecutar();
  for(const row of f.tables.turnos.slice(0,3)) {
    assert.equal(row.estado,"completado");
    assert.equal(row.ajuste_cobro,null);
    assert.equal(resumenCobroTurno(row,true).estado_cobro,"total");
    assert.equal(resumenCobroTurno(row,true).cobrado_centavos,0);
    assert.equal(resumenCobroTurno(row,true).cobro_estimado,true);
  }
  assert.equal(montoDelTurno(f.tables.turnos[3]),1000000);
  assert.deepEqual(f.tables.finanzas_cierres_caja,cierres);
});

test("el anticipo se completa; fiado y parcial explícitos quedan intactos",async()=>{
  const f=fixture([
    {monto_pagado:3000,pago_estado:"aprobado",metodo_pago:"transferencia",ajuste_cobro:{tipo:"sena",centavos:300000,origen:"pago_registrado"}},
    {ajuste_cobro:{tipo:"sin_cobro",centavos:0,origen:"estado_manual"}},
    {monto_pagado:3000,pago_estado:"aprobado",metodo_pago:"efectivo",ajuste_cobro:{tipo:"otro",centavos:300000,origen:"estado_manual"}},
  ]);
  await f.ejecutar();
  const [anticipo,fiado,parcial]=f.tables.turnos;
  assert.equal(montoDelTurno(anticipo),1000000);
  assert.equal(anticipo.ajuste_cobro.pagos.at(-1).centavos,700000);
  assert.equal(montoDelTurno(fiado),0);
  assert.equal(montoDelTurno(parcial),300000);
  assert.equal(resumenCobroTurno(fiado,true).cobro_estimado,false);
  assert.equal(resumenCobroTurno(parcial,true).estado_cobro,"otro");
  assert.equal(await ajusteDeCajaAlCompletar(f.supabase,parcial,{slug:"qa",fecha,ahora:now}),undefined);
});

test("anular corrige transferencia estimada sin tocar MP y acepta pago completo explícito",async()=>{
  const f=fixture([{monto_pagado:3000,pago_estado:"aprobado",metodo_pago:"mercadopago"}]);
  await f.ejecutar();
  const turno=f.tables.turnos[0];
  const c=await ajusteDeCajaAlAnular(f.supabase,turno,{tipo:"otro",centavos:500000,medio:"efectivo"},{slug:"qa",fecha,ahora:now});
  assert.equal(montoDelTurno({...turno,ajuste_cobro:c.ajuste}),500000);
  assert.deepEqual(c.ajuste.pagos.map(p=>[p.medio,p.centavos]),[["transferencia",700000],["transferencia",-700000],["efectivo",200000]]);
  const prohibido=await ajusteDeCajaAlAnular(f.supabase,turno,{tipo:"sin_cobro",centavos:0,medio:"otros"},{slug:"qa",fecha,ahora:now});
  assert.equal(prohibido.status,409);
  const total=await ajusteDeCajaAlAnular(f.supabase,base,{tipo:"total",centavos:1000000,medio:"efectivo"},{slug:"qa",fecha,ahora:now});
  assert.equal(total.ajuste.centavos,1000000);
});

test("empleado sólo sincroniza sus propios turnos",async()=>{
  const f=fixture([{equipo_id:"a"},{equipo_id:"b"}]);
  assert.equal(await f.ejecutar({...f.req,auth:{slug:"qa",rol:"empleado"},empleado:{slug:"qa",id:"a"}}),1);
  assert.equal(f.tables.turnos[0].estado,"completado");
  assert.equal(f.tables.turnos[1].estado,"confirmado");
  assert.equal(f.tables.turnos[1].ajuste_cobro,null);
});

test("carga manual automática futura, finalizada, fiado y compatibilidad con apps previas",async()=>{
  const f=fixture();
  const context={slug:"qa",ahora:now};
  const futuro=await prepararPagoManual(f.supabase,{...base,hora:"22:00:00"},{tipo_pago_manual:"automatico"},context);
  assert.equal(futuro.campos.monto_pagado,0);
  assert.equal(futuro.campos.ajuste_cobro,null);
  const pasado=await prepararPagoManual(f.supabase,base,{tipo_pago_manual:"automatico"},context);
  assert.equal(pasado.campos.estado,"completado");
  assert.equal(pasado.campos.ajuste_cobro.pagos[0].medio,"transferencia");
  assert.equal(pasado.campos.ajuste_cobro.centavos,1000000);
  const fiado=await prepararPagoManual(f.supabase,base,{tipo_pago_manual:"sin_cobro",medio_cobro:"none"},context);
  assert.equal(fiado.campos.ajuste_cobro.origen,"estado_manual");
  assert.equal(fiado.campos.monto_pagado,0);
  const anterior=await prepararPagoManual(f.supabase,base,{medio_cobro:"efectivo"},context);
  assert.equal(anterior.campos.monto_pagado,10000);
  const sena=await prepararPagoManual(f.supabase,{...base,hora:"22:00:00"},{tipo_pago_manual:"sena",medio_cobro:"efectivo",sena_centavos:200000},context);
  assert.equal(sena.campos.ajuste_cobro.origen,"pago_registrado");
  assert.equal(sena.campos.monto_pagado,2000);
});

test("el cierre y sincronización concurrentes serializan sin bloqueo ni cobro duplicado",async()=>{
  const f=fixture([{}]);
  const [close] = await Promise.all([
    f.request("/finanzas/:slug/caja",{...f.req,body:{fecha,fondo_centavos:0,entradas_centavos:0,salidas_centavos:0,contado_centavos:0}},"POST"),
    f.request("/finanzas/:slug/caja"),
  ]);
  assert.equal(close.status,201);
  assert.equal(close.body.cierre.cobros.transferencia,1000000);
  assert.equal(f.tables.turnos[0].ajuste_cobro.pagos.length,1);
  assert.equal(f.tables.finanzas_cierres_caja.length,1);
  assert.equal(await f.ejecutar(),0);
});
