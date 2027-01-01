import test from "node:test";
import assert from "node:assert/strict";
import { ajusteCobroExplicito, ajusteAlCompletar, actualizarCobro, montoDelTurno, validarCobroAlAnular } from "./booking-income.js";
import { movimientosCobrosRegistrados } from "./cash-movements.js";
import { conBloqueoCaja, cajaAdmiteCobro, registerCashClose } from "./cash-close.js";

const at = "2027-01-01T15:00:00.000Z";
const turno = (extra={}) => ({id:"11111111-1111-4111-8111-111111111111",slug:"qa",equipo_id:"22222222-2222-4222-8222-222222222222",sucursal_id:null,
  estado:"completado",precio_cobrado:12000,monto_pagado:12000,metodo_pago:"efectivo",pago_estado:"aprobado",fecha_pago:"2027-01-01T12:00:00.000Z",...extra});
function totals(row){return movimientosCobrosRegistrados(row).reduce((o,p)=>(o[p.medio]=(o[p.medio]||0)+p.centavos,o),{efectivo:0,transferencia:0,mercadopago:0,otros:0})}
const movimiento = (id,medio) => ({id,medio,fecha:at});

test("reducing a known cash receipt cannot subtract money from transfers",()=>{
 const raw=turno();
 const ajuste=ajusteCobroExplicito(raw,300000,"sena",movimiento("corr","transferencia"));
 const row={...raw,ajuste_cobro:ajuste};
 assert.equal(montoDelTurno(row),300000);
 assert.deepEqual(totals(row),{efectivo:300000,transferencia:0,mercadopago:0,otros:0});
 assert.equal(ajuste.pagos[0].medio,"efectivo");
});

test("reductions across mixed payment methods never produce negative method balances",()=>{
 const raw=turno({precio_cobrado:10000,monto_pagado:4000});
 const added=actualizarCobro(raw,1000000,"total",movimiento("added","transferencia"));
 const prev={...raw,ajuste_cobro:added};
 const ajuste=ajusteCobroExplicito(prev,200000,"otro",movimiento("reduce","efectivo"));
 const row={...prev,ajuste_cobro:ajuste};
 assert.equal(montoDelTurno(row),200000);
 assert.deepEqual(totals(row),{efectivo:0,transferencia:200000,mercadopago:0,otros:0});
 assert.equal(new Set(ajuste.pagos.map(p=>p.id)).size,ajuste.pagos.length);
});

test("automatic default can be reversed, then real cash deposit reduced",()=>{
 const raw=turno({precio_cobrado:10000,monto_pagado:3000,tipo_cobro:"sena"});
 const auto=ajusteAlCompletar(raw,movimiento("auto","transferencia"));
 const prev={...raw,ajuste_cobro:auto};
 const ajuste=ajusteCobroExplicito(prev,200000,"otro",movimiento("correct","transferencia"));
 assert.deepEqual(totals({...prev,ajuste_cobro:ajuste}),{efectivo:200000,transferencia:0,mercadopago:0,otros:0});
 assert.equal(montoDelTurno({...prev,ajuste_cobro:ajuste}),200000);
});

test("local correction cannot reduce confirmed Mercado Pago money",()=>{
 const raw=turno({precio_cobrado:10000,monto_pagado:5000,metodo_pago:"mercadopago"});
 const prev={...raw,ajuste_cobro:actualizarCobro(raw,1000000,"total",movimiento("local","transferencia"))};
 const ajuste=ajusteCobroExplicito(prev,600000,"otro",movimiento("correct","efectivo"));
 assert.deepEqual(totals({...prev,ajuste_cobro:ajuste}),{efectivo:0,transferencia:100000,mercadopago:500000,otros:0});
 assert.equal(validarCobroAlAnular(raw,{tipo:"sena",centavos:300000,medio:"efectivo"}).status,409);
});

test("closing and adjustments wait on the same business lock without blocking another business",async()=>{
 const events=[];
 let release,entered;
 const entry=new Promise(r=>entered=r);
 const first=conBloqueoCaja("qa-cierre",async()=>{events.push("close:start");entered();await new Promise(r=>release=r);events.push("close:end")});
 await entry;
 const second=conBloqueoCaja("qa-cierre",async()=>{events.push("adjust")});
 await conBloqueoCaja("qa-other",async()=>events.push("other"));
 assert.deepEqual(events,["close:start","other"]);
 release();
 await Promise.all([first,second]);
 assert.deepEqual(events,["close:start","other","close:end","adjust"]);
});

test("global or actual branch closure prevents collection for both owner and authorized member", async()=>{
 const closed=new Set(["negocio"]);
 const db={from(table){assert.equal(table,"finanzas_cierres_caja");let alcance;const q={select(){return q},eq(k,v){if(k==="alcance") alcance=v;return q},async maybeSingle(){return {data:closed.has(alcance)?{id:"closed"}:null,error:null}}};return q}};
 const context={slug:"qa",fecha:"2027-01-01",turno:{sucursal_id:"branch"}};
 assert.equal(await cajaAdmiteCobro(db,context),false);
 closed.clear();closed.add("branch");
 assert.equal(await cajaAdmiteCobro(db,context),false);
 closed.clear();
 const handlers=new Map(),writes=[];
 const app={get(){},post(){},put(path,auth,h){handlers.set(path,h)}};
 const row=turno({sucursal_id:"branch",fecha:"2027-01-01",hora:"10:00:00"});
 const branchPanel={from(_req,table){const q={select(){return q},eq(){return q},update(v){writes.push(v);return q},async maybeSingle(){return {data:row,error:null}}};return q}};
 registerCashClose({app,supabase:db,branchPanel,requireAuth(){},cleanSlug:s=>s,today:()=>context.fecha,now:()=>Date.parse(at)});
 const handler=handlers.get("/finanzas/:slug/caja/:id");
 closed.add("branch");
 for(const actor of [{auth:{slug:"qa",rol:"owner"}},{auth:{slug:"qa",rol:"empleado",equipoId:row.equipo_id},empleado:{slug:"qa",id:row.equipo_id,puede_registrar_turnos_manuales:true}}]){
  let status=200;const res={set(){},status(n){status=n;return this},json(){return this}};
  await handler({...actor,params:{slug:"qa",id:row.id},body:{editar_estado:true,tipo:"sena",centavos:300000,medio:"efectivo"}},res);
  assert.equal(status,409);
 }
 assert.deepEqual(writes,[]);
});
