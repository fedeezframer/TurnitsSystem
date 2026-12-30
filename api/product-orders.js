import { verifyQuoteWebhook } from "./quote-payments.js";
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const PAYMENT_ID = /^\d{1,30}$/;
const METHOD = ["mercadopago","tarjeta","transferencia","efectivo"];
const FIELDS = "id,checkout_key,slug,consumidor_id,producto_id,cantidad,nombre,precio_unitario,importe,sucursal_id,sucursal_nombre,sucursal_direccion,cliente_nombre,cliente_apellido,telefono,email,metodo_pago,vendedor_id,canal_online,estado,payment_id,payment_url,comprobante_path,stock_asignado,created_at,checkout_vence_at,pagado_at,retirado_at,revisado_at";
const PUBLIC_PRODUCT = "id,nombre,descripcion,precio,imagen_url,activo,orden,stock";
const STOP = (status,message) => { throw Object.assign(new Error(message),{status}); };
const result = ({data,error}) => { if(error)throw error;return data; };
const phoneValid = value => /^\+?[\d ()-]{7,35}$/.test(value) && /\d{7,15}/.test(value.replace(/\D/g,"")) && value.replace(/\D/g,"").length<=15;
const text = (value,max) => typeof value==="string" ? value.trim().slice(0,max) : "";
const paymentUrl = value => {
  const u=new URL(value);
  if(u.protocol!=="https:"||!/(^|\.)mercadopago\.(com|com\.ar)$/.test(u.hostname))throw Error("Invalid payment destination");
  return u.href;
};
const publicOrder = order => ({
  id:order.id,estado:order.estado,nombre:order.nombre,cantidad:order.cantidad,importe:Number(order.importe),metodo_pago:order.metodo_pago,sucursal_id:order.sucursal_id,sucursal_nombre:order.sucursal_nombre,sucursal_direccion:order.sucursal_direccion,created_at:order.created_at,checkout_vence_at:order.checkout_vence_at
});

export function registerProductOrders({app,supabase,consumerId,business,methods,gateway,apiUrl,siteUrl,limiter,requireAuth,uploadProof,notify,pickups,cleanSlug,webhookSecret="",enabled=true}) {
  const table=()=>supabase.from("pedidos_productos");
  const wrap=handler=>async(req,res)=>{
    res.set("Cache-Control","no-store");
    try{return await handler(req,res)}
    catch(e){
      const stock=e.code==="PST01";
      const status=Number(e.status)||(stock?409:500);
      if(status>=500)console.error("Pedido de producto:",e.code||e.name);
      return res.status(status).json({success:false,error:stock?e.message:status<500?e.message:"No pudimos gestionar el pedido."});
    }
  };
  const identity=async req=>{
    const id=await consumerId(req);
    if(!id)STOP(401,"Iniciá sesión con tu cuenta de cliente.");
    return id;
  };
  const orderUrl=order=>`${siteUrl}/catalogo/${encodeURIComponent(order.slug)}/productos/${order.producto_id}?pedido=${order.id}`;
  const slugOf=req=>cleanSlug(req.params.slug);
  const expire=async slug=>{
    const now=new Date().toISOString();
    result(await table().update({estado:"vencido"}).eq("slug",slug).eq("estado","pendiente").lte("checkout_vence_at",now)
      .or("metodo_pago.eq.mercadopago,metodo_pago.eq.efectivo,and(metodo_pago.eq.transferencia,comprobante_path.is.null)"));
  };
  async function catalog(slug){
    const ctx=await business(slug);
    const [items,branches]=await Promise.all([
      supabase.from("extras").select(PUBLIC_PRODUCT).eq("slug",ctx.user.slug).eq("activo",true).is("owner_equipo_id",null).order("orden").order("nombre"),
      pickups(ctx),
    ]);
    const products=result(items)||[];
    const withStock=products.filter(p=>p.stock!==null);
    if(withStock.length){
      const stocks=result(await supabase.rpc("stock_disponible_productos",{p_ids:withStock.map(p=>p.id)}))||[];
      const available=new Map(stocks.map(s=>[s.id,s.stock]));
      for(const p of withStock)p.stock=available.has(p.id)?available.get(p.id):0;
    }
    return {ctx,products:products.filter(p=>Number(p.precio)>0),branches};
  }
  app.get("/productos/:slug",limiter,wrap(async(req,res)=>{
    const {ctx,products,branches}=await catalog(slugOf(req));
    const available=enabled?methods(ctx):[];
    res.json({success:true,productos:products,retiros:branches,metodos_pago_disponibles:available,compra_habilitada:available.length>0&&branches.length>0});
  }));
  async function prepare(req,customerId,method){
    if(!enabled)STOP(503,"Las compras de productos no están habilitadas.");
    if(!METHOD.includes(method))STOP(400,"Medio de pago inválido.");
    const slug=slugOf(req),productId=req.params.id,body=req.body||{};
    if(!UUID.test(productId)||!UUID.test(String(body.checkout_key||"")))STOP(400,"Producto o sesión inválidos.");
    const qty=Number(body.cantidad);
    if(!Number.isInteger(qty)||qty<1||qty>99)STOP(400,"Elegí una cantidad válida.");
    const name=text(body.nombre,100),surname=text(body.apellido,100),phone=text(body.telefono,35);
    if(!name||!surname||!phoneValid(phone))STOP(400,"Completá los datos de contacto.");
    const ctx=await business(slug);
    if(!methods(ctx).includes(method))STOP(409,"Este medio no está habilitado por el negocio.");
    const branch=(await pickups(ctx)).find(b=>b.id===body.sucursal_id);
    if(!branch)STOP(409,"Elegí un punto de retiro disponible.");
    const customer=result(await supabase.from("consumidores").select("id,email").eq("id",customerId).single());
    if(!customer?.email)STOP(401,"Verificá tu cuenta de cliente.");
    const paymentMethod=method==="tarjeta"?"mercadopago":method;
    let sellerId="manual";
    if(paymentMethod==="mercadopago"){
      try{sellerId=String((await gateway.seller(ctx)).id||"")}catch{STOP(409,"El negocio debe conectar Mercado Pago.")}
      if(!PAYMENT_ID.test(sellerId))STOP(409,"El negocio debe conectar Mercado Pago.");
    }
    await expire(slug);
    const lookup=()=>table().select(FIELDS).eq("consumidor_id",customerId).eq("checkout_key",body.checkout_key).maybeSingle();
    let order=result(await lookup());
    let created=false;
    if(!order){
      const pending=result(await table().select(FIELDS).eq("slug",slug).eq("consumidor_id",customerId).eq("producto_id",productId).eq("estado","pendiente").maybeSingle());
      if(pending){
        if(pending.metodo_pago!==paymentMethod||pending.cantidad!==qty||pending.sucursal_id!==branch.id)STOP(409,"Ya tenés un pedido pendiente de este producto. Consultá su estado antes de volver a comprar.");
        order=pending;
      }else{
        const product=result(await supabase.from("extras").select(PUBLIC_PRODUCT).eq("slug",slug).eq("id",productId).eq("activo",true).is("owner_equipo_id",null).maybeSingle());
        if(!product||Number(product.precio)<=0)STOP(404,"Este producto ya no está disponible.");
        const inserted=await table().insert({
          checkout_key:body.checkout_key,slug,consumidor_id:customerId,producto_id:productId,cantidad:qty,
          nombre:product.nombre,precio_unitario:product.precio,importe:Number(product.precio)*qty,
          sucursal_id:branch.id,sucursal_nombre:branch.nombre,sucursal_direccion:branch.direccion||"",
          cliente_nombre:name,cliente_apellido:surname,telefono:phone,email:customer.email,metodo_pago:paymentMethod,vendedor_id:sellerId,canal_online:paymentMethod==="mercadopago"?method:null,
        }).select(FIELDS).single();
        if(inserted.error?.code==="23505"){
          order=result(await lookup())||result(await table().select(FIELDS).eq("slug",slug).eq("consumidor_id",customerId).eq("producto_id",productId).eq("estado","pendiente").maybeSingle());
          if(!order)STOP(409,"Ya existe una compra en proceso. Verificá el estado.");
        }else{order=result(inserted);created=true}
      }
    }
    if(!order||order.slug!==slug||order.producto_id!==productId||order.cantidad!==qty||order.sucursal_id!==branch.id||order.metodo_pago!==paymentMethod||order.vendedor_id!==sellerId||order.canal_online!==(paymentMethod==="mercadopago"?method:null))STOP(409,"El pedido pendiente tiene otros datos. No vuelvas a pagar.");
    if(!["pendiente","pagado","retirado"].includes(order.estado))STOP(409,"Este pedido ya no está disponible.");
    return {order,ctx,created};
  }
  app.post("/productos/:slug/:id/checkout",limiter,wrap(async(req,res)=>{
    const customerId=await identity(req),method=req.body?.metodo;
    if(!["mercadopago","tarjeta"].includes(method))STOP(400,"Medio de pago inválido.");
    const {order,ctx}=await prepare(req,customerId,method);
    if(order.estado!=="pendiente")return res.json({success:true,pedido:publicOrder(order)});
    if(method==="tarjeta"){
      if(order.payment_url)STOP(409,"Ya hay un enlace de Mercado Pago para este pedido. Continuá con ese enlace.");
      return res.json({success:true,tarjeta:{checkout_token:order.id,public_key:gateway.publicKey,monto:Number(order.importe),email:order.email}});
    }
    if(order.payment_url)return res.json({success:true,payment_url:paymentUrl(order.payment_url)});
    const previous=await findPayment(ctx,order);
    if(previous&&["approved","pending","in_process","authorized"].includes(previous.status)){
      if(previous.status==="approved")await reconcile(order,String(previous.id));
      const current=result(await table().select(FIELDS).eq("id",order.id).single());
      return res.json({success:true,pedido:publicOrder(current)});
    }
    const destination=orderUrl(order);
    const preference=await gateway.preference(ctx,{
      items:[{title:order.nombre,quantity:order.cantidad,unit_price:Number(order.precio_unitario),currency_id:"ARS"}],
      payer:{email:order.email,name:order.cliente_nombre,surname:order.cliente_apellido},
      external_reference:order.id,metadata:{tipo:"producto_turnits",pedido_id:order.id},
      notification_url:`${apiUrl}/webhook/productos/${order.id}`,
      back_urls:{success:destination,pending:destination,failure:destination},auto_return:"approved",expires:true,expiration_date_to:order.checkout_vence_at,
    },`producto-${order.id}`);
    const url=paymentUrl(preference.init_point);
    result(await table().update({payment_url:url}).eq("id",order.id));
    res.json({success:true,payment_url:url});
  }));

  async function findPayment(ctx,order){
    const data=await gateway.search(ctx,order.id);
    return data.results?.find(p=>p.status==="approved")||data.results?.find(p=>["pending","in_process","authorized"].includes(p.status))||data.results?.[0]||null;
  }
  async function refund(ctx,order,paymentId,duplicate=false){
    const refunded=await gateway.refund(ctx,paymentId,`producto-reintegro-${order.id}-${paymentId}`);
    if(!refunded?.id||refunded.status&&refunded.status!=="approved")throw Error("Refund not confirmed");
    if(!duplicate)result(await table().update({estado:"reintegrado"}).eq("id",order.id).eq("payment_id",paymentId).eq("estado","reintegro_pendiente"));
    return duplicate?order.estado:"reintegrado";
  }
  async function reconcile(order,paymentId){
    if(!PAYMENT_ID.test(paymentId))STOP(400,"Pago inválido.");
    const ctx=await business(order.slug,{allowInactive:true});
    const payment=await gateway.payment(ctx,paymentId);
    if(String(payment.id)!==paymentId||payment.external_reference!==order.id||payment.metadata?.tipo!=="producto_turnits"||
      payment.metadata?.pedido_id!==order.id||String(payment.collector_id)!==order.vendedor_id||payment.currency_id!=="ARS"||
      Number(payment.transaction_amount)!==Number(order.importe))STOP(409,"El pago no corresponde a este pedido.");
    if(["refunded","charged_back"].includes(payment.status)&&order.payment_id===paymentId&&order.estado!=="reintegrado"){
      result(await table().update({estado:"reintegrado"}).eq("id",order.id).eq("payment_id",paymentId));return "reintegrado";
    }
    if(payment.status!=="approved")return order.estado;
    if(order.payment_id&&order.payment_id!==paymentId)return refund(ctx,order,paymentId,true);
    if(order.estado==="reintegrado")return order.estado;
    if(order.estado==="reintegro_pendiente")return refund(ctx,order,paymentId);
    const paidAt=new Date(payment.date_approved);
    if(!Number.isFinite(paidAt.getTime()))throw Error("Invalid payment date");
    const paid=await supabase.rpc("confirmar_pedido_producto",{p_id:order.id,p_slug:order.slug,p_payment_id:paymentId,p_paid_at:paidAt.toISOString()});
    if(!paid.error){
      if(paid.data==="pagado_nuevo"){
        await notify({...order,estado:"pagado"}).catch(()=>console.error("Product order notification failed"));
      }
      return paid.data==="pagado_nuevo"?"pagado":paid.data;
    }
    if(!["PST01","PST02","23505"].includes(paid.error.code))throw paid.error;
    const current=result(await table().select(FIELDS).eq("id",order.id).single());
    if(current.payment_id&&current.payment_id!==paymentId)return refund(ctx,current,paymentId,true);
    if(current.estado==="pagado"||current.estado==="retirado"||current.estado==="reintegrado")return current.estado;
    const marked=result(await table().update({estado:"reintegro_pendiente",payment_id:paymentId}).eq("id",order.id).in("estado",["pendiente","vencido","cancelado","reintegro_pendiente"]).select(FIELDS).maybeSingle());
    if(!marked)return current.estado;
    try{return await refund(ctx,marked,paymentId)}catch{await notify({...marked,estado:"reintegro_pendiente"}).catch(()=>{});return "reintegro_pendiente";}
  }
  async function ownOrder(req){
    const customerId=await identity(req),orderId=req.body?.checkout_token;
    if(!UUID.test(String(orderId||"")))STOP(404,"Pedido no disponible.");
    const order=result(await table().select(FIELDS).eq("id",orderId).eq("slug",slugOf(req)).eq("consumidor_id",customerId).eq("metodo_pago","mercadopago").maybeSingle());
    if(!order)STOP(404,"Pedido no disponible.");
    return order;
  }
  const cardRoute="/productos/:slug/tarjeta";
  async function cardResponse(res,order,payment){
    if(order.estado==="pagado"||order.estado==="retirado")return res.json({status:"approved",success_url:orderUrl(order)});
    if(payment?.status==="approved"){
      const state=await reconcile(order,String(payment.id));
      return res.json(state==="pagado"||state==="retirado"?{status:"approved",success_url:orderUrl(order)}:{status:"pending",message:"El pago requiere revisión. Consultá tu pedido.",success_url:orderUrl(order)});
    }
    if(payment?.status==="rejected"||payment?.status==="cancelled"){
      result(await table().update({estado:"vencido"}).eq("id",order.id).eq("estado","pendiente"));
      return res.json({status:"rejected",message:"La tarjeta no aprobó el pago. Volvé al checkout para intentar nuevamente."});
    }
    if(!payment&&Date.parse(order.checkout_vence_at)<=Date.now())return res.json({status:"not_charged",message:"El checkout venció."});
    return res.json({status:payment?"pending":"not_found",message:"Consultá el estado antes de volver a pagar."});
  }
  app.post(cardRoute,limiter,wrap(async(req,res)=>{
    const order=await ownOrder(req);
    if(order.estado==="pagado"||order.estado==="retirado")return cardResponse(res,order);
    const ctx=await business(order.slug);
    if(!enabled||!methods(ctx).includes("tarjeta")||order.canal_online!=="tarjeta"||order.payment_url||order.estado!=="pendiente"||Date.parse(order.checkout_vence_at)<=Date.now())return res.status(409).json({status:"not_charged",error:"El checkout no está disponible."});
    if(String((await gateway.seller(ctx)).id)!==order.vendedor_id)STOP(409,"Cambió la cuenta de cobro.");
    const previous=await findPayment(ctx,order);
    if(previous)return cardResponse(res,order,previous);
    const card=req.body?.card||{},installments=Number(card.installments);
    if(typeof card.token!=="string"||!/^[a-zA-Z0-9_-]{1,300}$/.test(card.token)||typeof card.payment_method_id!=="string"||card.payment_method_id.length>40||
       !Number.isInteger(installments)||installments<1||installments>48)return res.status(400).json({status:"not_charged",error:"Revisá los datos de la tarjeta."});
    const available=await gateway.cardMethods(ctx);
    if(!available.some(m=>m.id===card.payment_method_id&&["credit_card","debit_card","prepaid_card"].includes(m.payment_type_id)))return res.status(400).json({status:"not_charged",error:"Elegí una tarjeta válida."});
    const payment=await gateway.card(ctx,{
      token:card.token,payment_method_id:card.payment_method_id,installments,transaction_amount:Number(order.importe),description:order.nombre,
      external_reference:order.id,metadata:{tipo:"producto_turnits",pedido_id:order.id},notification_url:`${apiUrl}/webhook/productos/${order.id}`,
      payer:{email:order.email,...(card.payer?.identification?{identification:{type:text(card.payer.identification.type,20),number:text(card.payer.identification.number,30)}}:{})},
      ...(card.issuer_id?{issuer_id:String(card.issuer_id).slice(0,40)}:{}),
    },`producto-tarjeta-${order.id}`);
    return cardResponse(res,order,payment);
  }));
  app.post(cardRoute+"/estado",limiter,wrap(async(req,res)=>{
    const order=await ownOrder(req);
    if(order.estado==="pagado"||order.estado==="retirado")return cardResponse(res,order);
    return cardResponse(res,order,await findPayment(await business(order.slug,{allowInactive:true}),order));
  }));
  app.post("/productos/:slug/:id/pago-manual/:medio",limiter,wrap(async(req,res)=>{
    const customerId=await identity(req),method=req.params.medio;
    if(!["transferencia","efectivo"].includes(method))STOP(400,"Medio inválido.");
    if(method==="transferencia"){
      await uploadProof(req,res);
      const file=req.file;
      if(!file)STOP(400,"Adjuntá el comprobante de la transferencia.");
      const b=file.buffer;
      const valid=(file.mimetype==="image/jpeg"&&b.subarray(0,3).equals(Buffer.from([255,216,255])))||(file.mimetype==="image/png"&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))||(file.mimetype==="image/webp"&&b.toString("ascii",0,4)==="RIFF"&&b.toString("ascii",8,12)==="WEBP");
      if(!valid)STOP(400,"Adjuntá una imagen válida JPG, PNG o WebP.");
    }
    const {order,created}=await prepare(req,customerId,method);
    let notifyOwner=created&&method==="efectivo";
    if(method==="transferencia"&&!order.comprobante_path&&order.estado==="pendiente"){
      const extension={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[req.file.mimetype];
      const path=`${order.slug}/pedidos-productos/${order.id}.${extension}`;
      const stored=await supabase.storage.from("comprobantes").upload(path,req.file.buffer,{contentType:req.file.mimetype,upsert:false});
      if(stored.error&&String(stored.error.statusCode)!=="409")throw stored.error;
      const attached=result(await table().update({comprobante_path:path}).eq("id",order.id).eq("estado","pendiente").is("comprobante_path",null).select("id").maybeSingle());
      notifyOwner=!!attached;
    }
    if(notifyOwner)await notify(order).catch(()=>{});
    res.json({success:true,pedido:publicOrder(order)});
  }));
  app.post("/webhook/productos/:order",wrap(async(req,res)=>{
    const paymentId=String(req.query["data.id"]||req.body?.data?.id||req.query.id||"");
    if(!UUID.test(req.params.order)||!PAYMENT_ID.test(paymentId))return res.sendStatus(200);
    if(!verifyQuoteWebhook(req.headers,paymentId,webhookSecret))STOP(401,"Notificación inválida.");
    const order=result(await table().select(FIELDS).eq("id",req.params.order).maybeSingle());
    if(order?.metodo_pago==="mercadopago")await reconcile(order,paymentId);
    res.sendStatus(200);
  }));
  app.get("/productos/:slug/pedido/:order",limiter,wrap(async(req,res)=>{
    const customerId=await identity(req),slug=slugOf(req);
    if(!UUID.test(req.params.order))STOP(404,"Pedido no encontrado.");
    let order=result(await table().select(FIELDS).eq("slug",slug).eq("consumidor_id",customerId).eq("id",req.params.order).maybeSingle());
    if(!order)STOP(404,"Pedido no encontrado.");
    if(order.metodo_pago==="mercadopago"&&["pendiente","vencido","reintegro_pendiente"].includes(order.estado)){
      const providerId=String(req.query.payment_id||order.payment_id||"");
      if(PAYMENT_ID.test(providerId)){
        await reconcile(order,providerId);
      }else{
        const p=await findPayment(await business(slug,{allowInactive:true}),order);
        if(p?.status==="approved")await reconcile(order,String(p.id));
      }
    }
    await expire(slug);
    order=result(await table().select(FIELDS).eq("id",order.id).single());
    res.json({success:true,pedido:publicOrder(order)});
  }));
  const admin="/admin/productos/:slug/pedidos";
  const owner=(req,res,next)=>req.empleado||req.sucursalAdmin?res.status(403).json({success:false,error:"Solo el titular puede gestionar pedidos."}):next();
  app.get(admin,requireAuth,owner,wrap(async(req,res)=>{
    const slug=slugOf(req);await expire(slug);
    const orders=result(await table().select(FIELDS).eq("slug",slug).or("estado.neq.pendiente,metodo_pago.neq.transferencia,comprobante_path.not.is.null").order("created_at",{ascending:false}).limit(100))||[];
    res.json({success:true,pedidos:orders.map(order=>({...publicOrder(order),cliente:`${order.cliente_nombre} ${order.cliente_apellido}`,email:order.email,telefono:order.telefono,comprobante:!!order.comprobante_path}))});
  }));
  app.get(admin+"/:order/comprobante",requireAuth,owner,wrap(async(req,res)=>{
    if(!UUID.test(req.params.order))STOP(404,"Comprobante no disponible.");
    const order=result(await table().select("comprobante_path").eq("id",req.params.order).eq("slug",slugOf(req)).maybeSingle());
    if(!order?.comprobante_path)STOP(404,"Comprobante no disponible.");
    const url=result(await supabase.storage.from("comprobantes").createSignedUrl(order.comprobante_path,300));
    res.json({success:true,url:url.signedUrl});
  }));
  app.put(admin+"/:order",requireAuth,owner,wrap(async(req,res)=>{
    const slug=slugOf(req),action=req.body?.accion;
    if(!UUID.test(req.params.order)||!["cobrar","retirar","cancelar"].includes(action))STOP(400,"Acción inválida.");
    const order=result(await table().select(FIELDS).eq("slug",slug).eq("id",req.params.order).maybeSingle());
    if(!order)STOP(404,"Pedido no encontrado.");
    if(action==="cobrar"){
      if(order.estado!=="pendiente"||order.metodo_pago==="mercadopago"||order.metodo_pago==="transferencia"&&!order.comprobante_path)STOP(409,"Este cobro no está pendiente de confirmación manual.");
      result(await supabase.rpc("confirmar_pedido_producto",{p_id:order.id,p_slug:slug,p_payment_id:null,p_paid_at:null}));
    }else{
      const target=action==="retirar"?"retirado":"cancelado",expected=action==="retirar"?"pagado":"pendiente";
      if(order.estado!==expected||action==="cancelar"&&order.metodo_pago==="mercadopago")STOP(409,"Este pedido no puede cambiar de estado.");
      const updated=result(await table().update({estado:target}).eq("id",order.id).eq("estado",expected).select("id").maybeSingle());
      if(!updated)STOP(409,"El pedido cambió de estado. Actualizá la página.");
    }
    res.json({success:true});
  }));
  // Retry any provider refund whose outcome could not be confirmed on the
  // original webhook. No payment is created by this worker.
  return {async retryRefunds(){
    const orders=result(await table().select(FIELDS).eq("estado","reintegro_pendiente").not("payment_id","is",null).limit(50))||[];
    for(const order of orders)try{await refund(await business(order.slug,{allowInactive:true}),order,order.payment_id)}catch{}
  },async reconcilePending(){
    const now=new Date(), since=new Date(now.getTime()-30*86400_000).toISOString(), cutoff=new Date(now.getTime()-60_000).toISOString();
    const pending=result(await table().select(FIELDS).eq("metodo_pago","mercadopago").in("estado",["pendiente","vencido"])
      .gte("created_at",since).or("revisado_at.is.null,revisado_at.lte."+cutoff).order("revisado_at",{ascending:true,nullsFirst:true}).limit(20))||[];
    for(const order of pending){
      try{
        result(await table().update({revisado_at:now.toISOString()}).eq("id",order.id));
        const ctx=await business(order.slug,{allowInactive:true});
        const payment=await findPayment(ctx,order);
        if(payment?.status==="approved")await reconcile(order,String(payment.id));
        await expire(order.slug);
      }catch{}
    }
  }};
}
