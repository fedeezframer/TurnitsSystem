import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crearCobroTurno } from "./booking-income.js";
import { resumenClientes, clienteEmpleado, clavesCliente } from "./customer-model.js";

const cobro = crearCobroTurno([{id:"s",duracion:45}],30,Date.parse("2027-01-01T18:35:00Z"));
const turno = (id, extra={}) => ({id, fecha:"2027-01-01",hora:"09:00:00",estado:"completado",ausente:false,
  nombre:"Cliente A",servicio_nombre:"Barba",servicio_id:"s",precio_cobrado:10000,
  pago_estado:"aprobado",metodo_pago:"transferencia",monto_pagado:10000,...extra});

test("employee clients share normalized aliases across months without truncating history",()=>{
  const filas=[
    turno("old",{fecha:"2026-12-01",telefono:"+54 9 351 1234567",email:"old@example.test",consumidor_id:"a"}),
    turno("latest",{telefono:"3511234567",email:" NEW@example.test ",consumidor_id:"a"}),
    turno("cancel",{estado:"cancelado",telefono:"3511234567",monto_pagado:3000}),
    turno("running",{estado:"confirmado",hora:"15:20:00",telefono:"3515555555",monto_pagado:0,pago_estado:"sin_pago"}),
    turno("future",{estado:"confirmado",fecha:"2027-01-04",telefono:"3519999999",monto_pagado:0,pago_estado:"sin_pago"}),
    turno("absent",{estado:"no_asistio",ausente:true,telefono:"3517777777",monto_pagado:0}),
    ...Array.from({length:160},(_,i)=>turno("h"+i,{fecha:"2026-12-15",telefono:"3515432109"})),
  ];
  const clientes=resumenClientes(filas,cobro);
  const ana=clientes.find(c=>c.identificador==="id:a");
  assert.equal(ana.cobrado,2300000);
  assert.equal(ana.visitas.length,2);
  assert.equal(clienteEmpleado(ana).servicio,"Barba");
  assert.equal(clientes.find(c=>c.identificador==="tel:3515432109").visitas.length,160);
  assert.equal(clientes.filter(c=>c.ultimaAtencion).length,2);
  for(const id of ["tel:3515555555","tel:3519999999","tel:3517777777"]) assert.equal(clientes.find(c=>c.identificador===id).visitas.length,0);
  assert.deepEqual(clavesCliente({nombre:"Juan"}),[]);
});

test("client offer booking id uses real co-occurring telephone and email",()=>{
  const filas=[turno("complete",{fecha:"2026-12-01",email:"a@example.test",telefono:"3511234567"}),
    turno("latest",{telefono:"3511234567",email:null})];
  const [c]=resumenClientes(filas,cobro);
  assert.equal(c.ultimoContacto.id,"latest");
  assert.equal(c.contactoCompleto.id,"complete");
  assert.equal(c.cobrado,2000000);
});

const server=readFileSync(new URL("./server.js",import.meta.url),"utf8");
const extract=(start,end)=>server.slice(server.indexOf(start),server.indexOf(end,server.indexOf(start)+start.length));

test("auth rejects mismatched path/body/query tenant before any database access",async()=>{
  const auth=extract("async function requireAuth(", "// COMISIONES TURNITS");
  const execute=new Function("req","res","next","jwt","process","cleanSlug","supabase",auth+"\nreturn requireAuth(req,res,next)");
  let status=0,called=false;
  const res={status(n){status=n;return this},json(){return this}};
  for(const supplied of [{body:{slug:"victim"}},{query:{slug:"victim"}}]){
    await execute({headers:{authorization:"Bearer fake"},params:{slug:"demo"},...supplied},res,()=>{called=true},
      {verify:()=>({slug:"demo",rol:"empleado",equipoId:"mine"})},{env:{JWT_SECRET:"fake"}},String,
      {from(){throw Error("unexpected database call")}});
    assert.equal(status,403);
    assert.equal(called,false);
  }
});

test("employee mutation is atomically assigned and catalog deletion checks permission",()=>{
  const update=extract('app.put("/turnos/:id"', 'registerManualCredits({');
  assert.match(update,/preservarSucursalTurnoPropio\(limitarTurnoPropio\(actualizar, req\), req, turnoExistente\)\s*\.eq\("estado", turnoExistente\.estado\)\.eq\("fecha", turnoExistente\.fecha\)\.eq\("hora", turnoExistente\.hora\)/);
  assert.match(server,/app\.delete\("\/empleado\/:slug\/servicios\/:id", requireAuth, requireEmployeeCatalog,/);
  const create=extract('app.post("/empleado/:slug/extras"', 'app.put("/empleado/:slug/extras/:id"');
  assert.match(create,/const slugClean = req\.empleado\.slug/);
});

test("own service name-only edits succeed and invalid override cannot mutate it",async()=>{
  const route=extract('app.put("/empleado/:slug/servicios/:id"', 'app.delete("/empleado/:slug/servicios/:id"');
  let writes=[];
  const servicio={id:"s",slug:"demo",owner_equipo_id:"mine",nombre:"Corte",precio:10000,duracion:30,activo:"true",orden:0};
  const link={servicio_id:"s",precio_override:null,imagen_url_override:null,orden_override:null};
  const supabase={from(table){let change=null;const q={select(){return q},eq(){return q},update(fields){change=fields;return q},async maybeSingle(){if(change)writes.push([table,change]);return {data:{...(table==="servicios"?servicio:link),...change},error:null}}};return q}};
  let handler;
  new Function("app","requireAuth","supabase","cleanSlug","validarServicioBody","esAgendaPresupuesto","largoDescripcionServicio","invalidateCache","isActivo",route)(
    {put(_p,_auth,h){handler=h}},()=>{},supabase,String,()=>null,async()=>false,s=>String(s||"").length,()=>{},v=>v===true||v==="true");
  async function run(body){let status=200,out;await handler({params:{slug:"demo",id:"s"},empleado:{id:"mine",slug:"demo",puede_crear_servicios:true},body},
    {status(n){status=n;return this},json(r){out=r;return this}});return {status,out}}
  assert.equal((await run({nombre:"Nuevo",imagen_url:"http://no-https.test"})).status,400);
  assert.equal(writes.length,0);
  assert.equal((await run({nombre:"Nuevo"})).status,200);
  assert.deepEqual(writes,[["servicios",{nombre:"Nuevo"}]]);
});
