const {test}=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto");
test("product checkout validates tenant, pickup, buyer, method and provider payment",async()=>{
 const {registerProductOrders}=await import("../api/product-orders.js");
 const customer=crypto.randomUUID(),other=crypto.randomUUID(),productId=crypto.randomUUID(),branchId=crypto.randomUUID();
 const tables={extras:[{id:productId,slug:"shop",owner_equipo_id:null,nombre:"Cera",precio:2500,activo:true,stock:8},{id:crypto.randomUUID(),slug:"other",owner_equipo_id:null,nombre:"Otro",precio:1000,activo:true,stock:10},{id:crypto.randomUUID(),slug:"shop",owner_equipo_id:other,nombre:"Personal",precio:1000,activo:true,stock:10}],consumidores:[{id:customer,email:"buyer@example.test"},{id:other,email:"other@example.test"}],pedidos_productos:[]};
 class Query{
   constructor(t){this.t=t;this.filters=[]}
   select(){return this} order(){return this} limit(){return this}
   eq(k,v){this.filters.push(row=>row[k]===v);return this}
   is(k,v){return this.eq(k,v)}
   in(k,vs){this.filters.push(row=>vs.includes(row[k]));return this}
   lte(k,v){this.filters.push(row=>row[k]<=v);return this}
   gte(k,v){this.filters.push(row=>row[k]>=v);return this}
   not(k,_,v){this.filters.push(row=>row[k]!==v);return this}
   or(){return this}
   insert(v){this.insertValue=v;return this}
   update(v){this.updateValue=v;return this}
   maybeSingle(){this.one=true;return this}
   single(){return this.maybeSingle()}
   then(resolve,reject){
    return Promise.resolve().then(()=>{
      let rows=tables[this.t].filter(row=>this.filters.every(f=>f(row)));
      if(this.insertValue){const row={id:crypto.randomUUID(),estado:"pendiente",payment_id:null,payment_url:null,comprobante_path:null,checkout_vence_at:new Date(Date.now()+1800000).toISOString(),created_at:new Date().toISOString(),...this.insertValue};tables[this.t].push(row);rows=[row]}
      if(this.updateValue)rows.forEach(row=>Object.assign(row,this.updateValue));
      return {data:this.one?(rows[0]?{...rows[0]}:null):rows.map(row=>({...row}))};
    }).then(resolve,reject)
   }
 }
 let settle=0,refunds=0,failStock=false,refundFails=false,notifications=0;
 const db={from:t=>new Query(t),rpc:async(name,params)=>{
  if(name==="stock_disponible_productos")return {data:[{id:productId,stock:6}]};
  assert.equal(name,"confirmar_pedido_producto");settle++;
  const order=tables.pedidos_productos.find(o=>o.id===params.p_id&&o.slug===params.p_slug);
  if(!order)return{error:{code:"PST01"}};
  if(order.payment_id&&order.payment_id!==params.p_payment_id)return{error:{code:"PST02"}};
  if(order.estado==="pagado")return{data:"pagado"};
  if(failStock)return{error:{code:"PST01"}};
  order.estado="pagado";order.payment_id=params.p_payment_id;return{data:"pagado_nuevo"};
 },storage:{from:()=>({upload:async()=>({data:{}}),createSignedUrl:async()=>({data:{signedUrl:"https://files.example.test/signed"}})})}};
 const routes=new Map(),app={get:(p,...f)=>routes.set("GET "+p,f),post:(p,...f)=>routes.set("POST "+p,f),put:(p,...f)=>routes.set("PUT "+p,f)};
 let pref,cardCalls=0,payment;
 const webhookSecret="fixture-secret";
 registerProductOrders({app,supabase:db,consumerId:async req=>req.customer||null,business:async slug=>({user:{slug}}),methods:()=>["mercadopago","tarjeta","efectivo","transferencia"],
  gateway:{publicKey:"pk-fixture",seller:async()=>({id:999}),search:async()=>({results:[]}),preference:async(ctx,body,key)=>{pref={body,key};return{init_point:"https://www.mercadopago.com.ar/checkout/fixture"}},payment:async()=>payment,refund:async()=>{refunds++;if(refundFails)throw Error("temporary error");return{id:1,status:"approved"}},cardMethods:async()=>[{id:"visa",payment_type_id:"credit_card"}],card:async()=>{cardCalls++;return payment}},
  apiUrl:"https://api.example.test",siteUrl:"https://turnits.example.test",limiter:(_q,_r,n)=>n(),requireAuth:(q,r,n)=>q.owner?n():r.status(403).json({success:false}),uploadProof:async()=>{},notify:async()=>{notifications++},
  pickups:async()=>[{id:"principal",nombre:"Local principal",direccion:"Calle 1"},{id:branchId,nombre:"Sucursal",direccion:"Calle 2"}],cleanSlug:x=>String(x),webhookSecret
 });
 const call=async(method,path,req={})=>{
  const handlers=routes.get(method+" "+path),r={code:200,data:null,set(){},status(v){this.code=v;return this},json(d){this.data=d;return this},sendStatus(v){this.code=v;return this}};
  const q={params:{slug:"shop",id:productId,...req.params},body:req.body||{},query:req.query||{},headers:req.headers||{},customer:req.customer,owner:req.owner,empleado:req.empleado,file:req.file};
  const run=async i=>{if(i<handlers.length)await handlers[i](q,r,()=>run(i+1))};
  await run(0);return r;
 };
 const list=await call("GET","/productos/:slug");assert.equal(list.data.productos.length,1);assert.equal(list.data.productos[0].stock,6);
 const checkoutKey=crypto.randomUUID(),body={checkout_key:checkoutKey,nombre:"Ana",apellido:"Pérez",telefono:"5493511234567",cantidad:2,sucursal_id:branchId,metodo:"mercadopago",precio:1};
 assert.equal((await call("POST","/productos/:slug/:id/checkout",{body})).code,401);
 assert.equal((await call("POST","/productos/:slug/:id/checkout",{customer,body:{...body,sucursal_id:other}})).code,409);
 const started=await call("POST","/productos/:slug/:id/checkout",{customer,body});assert.equal(started.code,200);assert.equal(pref.body.items[0].unit_price,2500);assert.equal(pref.body.items[0].quantity,2);assert.equal(pref.body.back_urls.success.includes("/catalogo/shop/productos/"),true);
 const order=tables.pedidos_productos[0];assert.equal(order.importe,5000);assert.equal(order.sucursal_id,branchId);
 await call("POST","/productos/:slug/:id/checkout",{customer,body});assert.equal(tables.pedidos_productos.length,1);
 assert.equal((await call("POST","/productos/:slug/:id/checkout",{customer,body:{...body,metodo:"tarjeta"}})).code,409);
 assert.equal((await call("GET","/productos/:slug/pedido/:order",{customer:other,params:{order:order.id}})).code,404);
 const hook=async(id,signature=true)=>{const ts=Math.floor(Date.now()/1000).toString(),request="req",digest=crypto.createHmac("sha256",webhookSecret).update(`id:${id};request-id:${request};ts:${ts};`).digest("hex");return call("POST","/webhook/productos/:order",{params:{order:order.id},body:{data:{id}},headers:signature?{"x-signature":`ts=${ts},v1=${digest}`,"x-request-id":request}:{}})};
 payment={id:"111",external_reference:order.id,metadata:{tipo:"producto_turnits",pedido_id:order.id},collector_id:111,currency_id:"ARS",transaction_amount:5000,status:"approved",date_approved:new Date().toISOString()};
 assert.equal((await hook("111",false)).code,401);
 assert.equal((await hook("111")).code,409);assert.equal(settle,0);
 payment.collector_id=999;payment.transaction_amount=1;assert.equal((await hook("111")).code,409);assert.equal(settle,0);
 payment.transaction_amount=5000;assert.equal((await hook("111")).code,200);assert.equal(order.estado,"pagado");assert.equal(notifications,1);
 await hook("111");assert.equal(notifications,1);
 payment={...payment,id:"112"};await hook("112");assert.equal(refunds,1);assert.equal(order.estado,"pagado");
 const offline=await call("POST","/productos/:slug/:id/pago-manual/:medio",{customer:other,params:{medio:"efectivo"},body:{...body,checkout_key:crypto.randomUUID(),metodo:"efectivo"}});
 assert.equal(offline.code,200);assert.equal(offline.data.pedido.estado,"pendiente");
 const offlineId=offline.data.pedido.id;
 assert.equal((await call("PUT","/admin/productos/:slug/pedidos/:order",{params:{order:offlineId},body:{accion:"cobrar"}})).code,403);
 assert.equal((await call("PUT","/admin/productos/:slug/pedidos/:order",{owner:true,params:{order:offlineId},body:{accion:"cobrar"}})).code,200);
 assert.equal((await call("PUT","/admin/productos/:slug/pedidos/:order",{owner:true,params:{order:offlineId},body:{accion:"retirar"}})).code,200);
 const manual=tables.pedidos_productos.find(o=>o.id===offlineId);assert.equal(manual.estado,"retirado");
 assert.equal(cardCalls,0);
 const transferBody={...body,checkout_key:crypto.randomUUID(),metodo:"transferencia"};
 assert.equal((await call("POST","/productos/:slug/:id/pago-manual/:medio",{customer:other,params:{medio:"transferencia"},body:transferBody})).code,400);
 const transferred=await call("POST","/productos/:slug/:id/pago-manual/:medio",{customer:other,params:{medio:"transferencia"},body:transferBody,file:{mimetype:"image/jpeg",buffer:Buffer.from([255,216,255,217])}});
 assert.equal(transferred.code,200);
 const transferId=transferred.data.pedido.id;
 assert.ok(tables.pedidos_productos.find(o=>o.id===transferId).comprobante_path);
 assert.equal((await call("GET","/admin/productos/:slug/pedidos/:order/comprobante",{owner:true,params:{order:transferId}})).code,200);
 assert.equal((await call("PUT","/admin/productos/:slug/pedidos/:order",{owner:true,params:{order:transferId},body:{accion:"cobrar"}})).code,200);
 const cardStart=await call("POST","/productos/:slug/:id/checkout",{customer,body:{...body,checkout_key:crypto.randomUUID(),metodo:"tarjeta"}});
 assert.equal(cardStart.code,200);assert.equal(cardStart.data.tarjeta.monto,5000);
 const cardId=cardStart.data.tarjeta.checkout_token;
 payment={id:"333",external_reference:cardId,metadata:{tipo:"producto_turnits",pedido_id:cardId},collector_id:999,currency_id:"ARS",transaction_amount:5000,status:"approved",date_approved:new Date().toISOString()};
 const submitted=await call("POST","/productos/:slug/tarjeta",{customer,body:{checkout_token:cardId,card:{token:"fixture",payment_method_id:"visa",installments:1}}});
 assert.equal(submitted.data.status,"approved");assert.equal(cardCalls,1);
 const late=await call("POST","/productos/:slug/:id/checkout",{customer,body:{...body,checkout_key:crypto.randomUUID()}});
 assert.equal(late.code,200);
 const lateOrder=tables.pedidos_productos.at(-1);
 payment={...payment,id:"444",external_reference:lateOrder.id,metadata:{tipo:"producto_turnits",pedido_id:lateOrder.id}};
 failStock=true;refundFails=true;
 const lateStatus=await call("GET","/productos/:slug/pedido/:order",{customer,params:{order:lateOrder.id},query:{payment_id:"444"}});
 assert.equal(lateStatus.data.pedido.estado,"reintegro_pendiente");
 refundFails=false;
 const retry=await call("GET","/productos/:slug/pedido/:order",{customer,params:{order:lateOrder.id},query:{payment_id:"444"}});
 assert.equal(retry.data.pedido.estado,"reintegrado");
});
