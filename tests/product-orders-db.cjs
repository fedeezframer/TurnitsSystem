const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {randomUUID}=require("node:crypto");
const {PGlite}=require("@electric-sql/pglite");
const migration=path=>fs.readFileSync("supabase/migrations/"+path,"utf8");
test("pickup orders share booking inventory, snapshot price, settle once, and isolate data",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role anon;create role authenticated;create role service_role bypassrls;
   create table public.usuarios(slug text primary key,plan text);
   create table public.consumidores(id uuid primary key);
   create table public.sucursales(id uuid primary key,slug text,nombre text,direccion text,activo boolean,es_principal boolean);
   create table public.extras(id uuid primary key,slug text,nombre text,precio numeric(12,2),activo boolean,owner_equipo_id uuid);
   create table public.consultas(id uuid primary key,slug text);
   create table public.consulta_presupuestos(id uuid primary key,consulta_id uuid,detalle text,vence_at timestamptz);
   create table public.consulta_checkouts(id uuid primary key,presupuesto_id uuid);
   create table public.pagos_pendientes(id uuid primary key,slug text,estado text,monto decimal,extras jsonb,reserva_items jsonb,fecha date,hora text);
   create table public.turnos(id uuid primary key,slug text,estado text,extras jsonb,grupo_reserva_id uuid,presupuesto_id uuid,monto_extras numeric,fecha date,hora time);
  `);
  await db.exec(migration("20261209030900_stock_productos.sql"));
  await db.exec(migration("20261209032300_corregir_asignacion_stock_presupuestos.sql"));
  await db.exec(migration("20261229174133_pedidos_productos_retiro_local.sql"));
  const product=randomUUID(),otherBusiness=randomUUID(),customer=randomUUID(),customer2=randomUUID(),location=randomUUID();
  await db.exec("insert into usuarios values ('shop','premium'),('other','gratis')");
  await db.query("insert into consumidores values ($1),($2)",[customer,customer2]);
  await db.query("insert into extras(id,slug,nombre,precio,activo,stock) values ($1,'shop','Cera',1250,true,5),($2,'other','Otra',900,true,3)",[product,otherBusiness]);
  await db.query("insert into sucursales values ($1,'shop','Centro','Av. Centro 2',true,false)",[location]);
  const insert=(id,qty=2,method="mercadopago",pid=product,branch=location,client=customer,key=randomUUID())=>db.query(`insert into pedidos_productos(id,checkout_key,slug,consumidor_id,producto_id,cantidad,nombre,precio_unitario,importe,sucursal_id,sucursal_nombre,cliente_nombre,cliente_apellido,telefono,email,metodo_pago,vendedor_id,canal_online)
      values ($1,$2,'shop',$3,$4,$5::integer,'Manipulado',1,$5::integer,$6,'Manipulado','N','A','123456789','a@b.test',$7,'123',$8) returning *`,[id,key,client,pid,qty,branch,method,method==="mercadopago"?"mercadopago":null]);
  const available=async()=>Number((await db.query("select stock from stock_disponible_productos(array[$1]::uuid[])",[product])).rows[0].stock);
  const physical=async()=>Number((await db.query("select stock from extras where id=$1",[product])).rows[0].stock);
  const pay=(id,pid)=>db.query("select confirmar_pedido_producto($1,'shop',$2,now()) as state",[id,pid]);
  const id=randomUUID(),id2=randomUUID();
  const one=(await insert(id)).rows[0];
  assert.equal(Number(one.importe),2500);
  assert.equal(one.nombre,"Cera");
  assert.equal(one.sucursal_nombre,"Centro");
  assert.equal(await available(),3);assert.equal(await physical(),5);
  await assert.rejects(insert(id2,4,"efectivo",product,location,customer2),/stock suficiente/);
  await assert.rejects(insert(randomUUID(),1,"efectivo",otherBusiness,location,customer2),/no está disponible/);
  await assert.rejects(insert(randomUUID(),1,"efectivo",product,randomUUID(),customer2),/punto de retiro/);
  // Existing booking checkout holds see product order holds.
  await assert.rejects(db.query("insert into pagos_pendientes values($1,'shop','pendiente',4000,$2::jsonb,null,current_date+1,'12:00',null)",[randomUUID(),JSON.stringify([{id:product,cantidad:4}])]),/stock suficiente/);
  await db.exec("set role service_role");
  assert.equal((await pay(id,"1111")).rows[0].state,"pagado_nuevo");
  assert.equal((await pay(id,"1111")).rows[0].state,"pagado");
  await assert.rejects(pay(id,"2222"),/otro pago/);
  await db.exec("reset role");
  assert.equal(await physical(),3);assert.equal(await available(),3);
  await db.query("update pedidos_productos set estado='retirado' where id=$1",[id]);
  const two=(await insert(id2,3,"efectivo",product,location,customer2)).rows[0];
  assert.equal(two.estado,"pendiente");
  assert.equal(await available(),0);
  await db.query("update pedidos_productos set estado='cancelado' where id=$1",[id2]);
  assert.equal(await available(),3);assert.equal(await physical(),3);
  const offline=randomUUID();
  await insert(offline,2,"transferencia",product,location,customer2);
  await assert.rejects(pay(offline,null),/comprobante/);
  await db.query("update pedidos_productos set comprobante_path='shop/pedidos/file.jpg' where id=$1",[offline]);
  assert.equal((await pay(offline,null)).rows[0].state,"pagado_nuevo");
  assert.equal(await physical(),1);
  await db.query("update pedidos_productos set estado='reintegrado' where id=$1",[offline]);
  assert.equal(await physical(),3);
  await db.exec("set role anon");
  await assert.rejects(db.query("select * from pedidos_productos"),/permission denied/);
  await assert.rejects(pay(id,"1111"),/permission denied/);
 }finally{await db.close()}
});
