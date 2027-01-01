import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { empleadoLimitado, permisoGestionTurnosPropios, rutaGestionTurnoPropio, limitarTurnoPropio, preservarSucursalTurnoPropio, accionTurnoPropioPermitida } from "./employee-turn-management.js";
import { registerCashClose } from "./cash-close.js";

const id = "11111111-1111-4111-8111-111111111111";
const own = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const employee = (allowed=true) => ({auth:{slug:"demo",rol:"empleado",equipoId:own},
  empleado:{slug:"demo",id:own,puede_registrar_turnos_manuales:allowed}});
const owner = {auth:{slug:"demo",rol:"owner"}};
const branch = {...employee(false),sucursalAdmin:{id:"a"}};
const turno = (extra={}) => ({id,slug:"demo",equipo_id:own,sucursal_id:null,estado:"confirmado",metodo_pago:"transferencia",...extra});

test("existing credit permission grants only two exact mutation routes",()=>{
  for (const path of ["/admin/turnos/:slug/:id/asistencia","/finanzas/:slug/caja/:id"]) {
    const req={...employee(),method:"PUT",route:{path},body:{editar_estado:true}};
    assert.equal(rutaGestionTurnoPropio(req),true);
    assert.equal(rutaGestionTurnoPropio({...req,...employee(false)}),false);
    assert.equal(rutaGestionTurnoPropio({...req,method:"POST"}),false);
    assert.equal(rutaGestionTurnoPropio({...req,empleado:{...req.empleado,id:other}}),false);
  }
  for (const path of ["/finanzas/:slug/caja","/finanzas/:slug/caja/actividad","/finanzas/:slug/caja/:id/cobros","/finanzas/:slug","/admin/equipo/:slug"]) {
    assert.equal(rutaGestionTurnoPropio({...employee(),method:"PUT",route:{path},body:{editar_estado:true}}),false);
  }
  assert.equal(rutaGestionTurnoPropio({...employee(),method:"PUT",route:{path:"/finanzas/:slug/caja/:id"},body:{editar_estado:false}}),false);
  assert.equal(permisoGestionTurnosPropios(owner),false);
  assert.equal(empleadoLimitado(branch),false);
});

test("legacy offline pending approval and scoped authorized cancellation; no reassignment or foreign rows",()=>{
  const pending=turno({estado:"pendiente"});
  for(const estado of ["confirmado","cancelado"]) {
    assert.equal(accionTurnoPropioPermitida(employee(false),pending,{estado}),true);
    assert.equal(accionTurnoPropioPermitida(employee(),{...pending,metodo_pago:"mercadopago"},{estado}),false);
    assert.equal(accionTurnoPropioPermitida(employee(),pending,{estado,cobro_final:{tipo:"total"}}),false);
  }
  for(const estado of ["confirmado","completado","no_asistio"]) {
    const cambios={estado:"cancelado",cobro_final:{tipo:"sena",centavos:300000,medio:"efectivo"}};
    assert.equal(accionTurnoPropioPermitida(employee(),turno({estado}),cambios),true);
    assert.equal(accionTurnoPropioPermitida(employee(false),turno({estado}),cambios),false);
    assert.equal(accionTurnoPropioPermitida(employee(),turno({estado,equipo_id:other}),cambios),false);
    assert.equal(accionTurnoPropioPermitida(employee(),turno({estado,slug:"victim"}),cambios),false);
    assert.equal(accionTurnoPropioPermitida(employee(),turno({estado}),{...cambios,equipo_id:other}),false);
    assert.equal(accionTurnoPropioPermitida(employee(),turno({estado}),{...cambios,notas:"change"}),false);
  }
  assert.equal(accionTurnoPropioPermitida(employee(),turno({estado:"cancelado"}),{estado:"confirmado"}),false);
  assert.equal(accionTurnoPropioPermitida(employee(),turno(),{estado:"completado"}),false);
});

test("employee read and write filter remains on assigned professional and observed branch",()=>{
  const filters=[];
  const query={eq(k,v){filters.push(["eq",k,v]);return this;},is(k,v){filters.push(["is",k,v]);return this;}};
  preservarSucursalTurnoPropio(limitarTurnoPropio(query,employee()),employee(),turno());
  assert.deepEqual(filters,[["eq","equipo_id",own],["is","sucursal_id",null]]);
  filters.length=0;
  preservarSucursalTurnoPropio(limitarTurnoPropio(query,branch),branch,turno());
  assert.deepEqual(filters,[]);
  assert.throws(()=>limitarTurnoPropio(query,{...employee(),empleado:{id:other,slug:"demo"}}));
});

test("cash-state mutation checks the current permission and scopes lookups before reading any booking",async()=>{
  const handlers=new Map(),filters=[];
  const app={get(){},post(){},put(path,_auth,handler){handlers.set(path,handler);}};
  const branchPanel={from(_req,table){assert.equal(table,"turnos");const q={select(){return q},eq(k,v){filters.push([k,v]);return q},async maybeSingle(){return {data:null,error:null}}};return q;}};
  registerCashClose({app,supabase:{},branchPanel,requireAuth(){},cleanSlug:s=>s,today:()=>"2027-01-01"});
  const handler=handlers.get("/finanzas/:slug/caja/:id");
  async function invoke(req, body={editar_estado:true,tipo:"sena",centavos:300000,medio:"efectivo"}) {
    let status=200;const res={set(){},status(n){status=n;return this},json(){return this}};
    await handler({...req,params:{slug:"demo",id},body},res);return status;
  }
  assert.equal(await invoke(employee(false)),403);
  assert.equal(await invoke(employee(),{editar_estado:false,tipo:"sena",centavos:300000,medio:"efectivo"}),403);
  assert.deepEqual(filters,[]);
  assert.equal(await invoke(employee()),404);
  assert.deepEqual(filters,[["slug","demo"],["id",id],["equipo_id",own]]);
});

test("attendance and state routes use own-row reads and atomic scoped writes",()=>{
  const server=readFileSync(new URL("./server.js",import.meta.url),"utf8");
  const attendance=server.slice(server.indexOf('app.put("/admin/turnos/:slug/:id/asistencia"'),server.indexOf('app.put("/turnos/:id"'));
  assert.match(attendance,/empleadoLimitado\(req\) && !permisoGestionTurnosPropios\(req\)/);
  assert.match(attendance,/const consultaTurno = limitarTurnoPropio\(/);
  assert.match(attendance,/preservarSucursalTurnoPropio\(limitarTurnoPropio\(/);
  assert.match(attendance,/ajusteAnularTurno\(turno, slug, cobro_final/);
  assert.match(attendance,/invalidateCache\(slug\)/);
  assert.match(server,/!rutaGestionTurnoPropio\(req\)/);
});
