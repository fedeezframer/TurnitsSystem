import { MercadoPagoConfig, Preference } from "mercadopago";
import { cardRejectionDetail } from "./card-rejection.js";
import { serializarPorClave } from "./payment-notifications.js";
import { checkoutReturnUrls } from "./platform-checkout.js";

export const PAQUETES_CREDITOS_MANUALES = [
  { creditos: 50, precio_ars: 9200 },
  { creditos: 125, precio_ars: 16700 },
  { creditos: 250, precio_ars: 29300 },
];
const ACTIVE = ["nuevo","procesando","pending","unknown"];
const IN_PROGRESS = ["approved","pending","in_process","authorized","in_mediation"];
const uuid = value => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(String(value||""));
const numericId = value => /^\d{1,32}$/.test(String(value||""));
const read = result => { if(result.error)throw result.error; return result.data; };
const safeLink = value => {
  try {const url=new URL(value);return url.protocol==="https:" && url.hostname==="www.mercadopago.com.ar" && !url.username && !url.password ? url.href : null;}catch{return null;}
};
export const creditPaymentPublicKey = (env=process.env) => env.MP_PLATFORM_PUBLIC_KEY || env.MP_TURNERO_PUBLIC_KEY;
export function creditCardPayload(compra, card) {
  const correo=String(card?.payer?.email || "").trim();
  if(typeof card?.token!=="string" || !/^[a-zA-Z0-9_-]{1,300}$/.test(card.token) ||
      typeof card.payment_method_id!=="string" || !/^[a-z0-9_]{1,50}$/i.test(card.payment_method_id) ||
      Number(card.installments)!==1 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return null;
  return {transaction_amount:Number(compra.importe),token:card.token,payment_method_id:card.payment_method_id,installments:1,
    ...(card.issuer_id ? {issuer_id:String(card.issuer_id).slice(0,40)} : {}),
    payer:{email:correo.toLowerCase(),...(card.payer?.identification?{identification:{type:String(card.payer.identification.type||"").slice(0,20),number:String(card.payer.identification.number||"").slice(0,30)}}:{})},
    external_reference:compra.id,metadata:{tipo:"creditos_manuales",usuario_id:compra.usuario_id},
    description:compra.cantidad+" créditos de reservas manuales · Turnits"};
}
export function creditPaymentMatches(compra,pago) {
  return !!pago && numericId(pago.id) && pago.live_mode===true && pago.external_reference===compra.id &&
    pago.metadata?.tipo==="creditos_manuales" && pago.metadata.usuario_id===compra.usuario_id &&
    pago.currency_id==="ARS" && Number(pago.transaction_amount)===Number(compra.importe);
}

export function registerManualCredits({ app, supabase, requireAuth, limiterBooking, cleanSlug, paymentToken, apiUrl, panelUrl,
  publicKey=creditPaymentPublicKey(), gatewayFetch=globalThis.fetch, createPreference=null }) {
  const compraTable = () => supabase.from("creditos_manuales_compras");
  const serial=serializarPorClave();
  const dueño = (req, res, next) => req.auth.rol === "empleado" || (req.auth.slug !== cleanSlug(req.params.slug) && req.auth.rol !== "superadmin") ? res.sendStatus(403) : next();
  const cuentaPorSlug=async slug=>read(await supabase.from("usuarios").select("id,email").eq("slug",slug).single());
  const buscar=async id=>read(await compraTable().select("*").eq("id",id).maybeSingle());
  const activa=async userId=>read(await compraTable().select("*").eq("usuario_id",userId).in("estado",ACTIVE).maybeSingle());
  const status=c=>c.revocado_at?"refunded":c.acreditado_at?"approved":c.estado || "pending";
  const vista=(c,email)=>c && ({id:c.id,creditos:c.cantidad,monto:c.importe,medio:c.medio||"mercadopago",status:status(c),email,
    public_key:c.medio==="tarjeta"?publicKey:undefined,payment_url:c.medio==="mercadopago"&&Date.parse(c.creado_at)+30*60_000>Date.now()?safeLink(c.payment_url):null});
  async function provider(path,body,method="GET",key) {
    const response=await gatewayFetch("https://api.mercadopago.com"+path,{method,headers:{Authorization:"Bearer "+paymentToken,
      ...(body?{"Content-Type":"application/json"}:{}),...(key?{"X-Idempotency-Key":key}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(25000)});
    const data=await response.json().catch(()=>null);
    if(!response.ok)throw Object.assign(new Error("Mercado Pago no confirmó la solicitud."),{providerStatus:response.status,hasPayment:numericId(data?.id)});
    if(!data)throw Error("Respuesta de pago inválida.");
    return data;
  }
  const crearPreferencia=createPreference || ((body,key)=>new Preference(new MercadoPagoConfig({accessToken:paymentToken})).create({body,requestOptions:{idempotencyKey:key}}));
  const leerPago=async c=>{
    if(c.pago_id)return provider("/v1/payments/"+encodeURIComponent(c.pago_id));
    const data=await provider("/v1/payments/search?external_reference="+encodeURIComponent(c.id)+"&sort=date_created&criteria=desc");
    const pagos=Array.isArray(data.results)?data.results:[];
    return pagos.find(p=>p.status==="approved")||pagos.find(p=>IN_PROGRESS.includes(p.status))||pagos[0]||null;
  };
  async function conciliar(c,pago) {
    if(!pago)return c;
    if(!creditPaymentMatches(c,pago))throw Error("El pago no coincide con la compra de créditos.");
    const pagoId=String(pago.id);
    if(c.pago_id && c.pago_id!==pagoId)throw Error("La compra tiene otro pago asociado. Requiere revisión.");
    const ahora=new Date().toISOString();
    let update;
    if(["refunded","charged_back"].includes(pago.status)){
      update=compraTable().update({pago_id:pagoId,revocado_at:ahora,estado:pago.status}).eq("id",c.id).is("revocado_at",null).or("pago_id.is.null,pago_id.eq."+pagoId);
    }else if(pago.status==="approved"){
      update=compraTable().update({pago_id:pagoId,acreditado_at:ahora,estado:"approved"}).eq("id",c.id).is("acreditado_at",null).is("revocado_at",null).or("pago_id.is.null,pago_id.eq."+pagoId);
    }else if(IN_PROGRESS.includes(pago.status)){
      update=compraTable().update({pago_id:pagoId,estado:"pending"}).eq("id",c.id).is("acreditado_at",null).is("revocado_at",null).or("pago_id.is.null,pago_id.eq."+pagoId);
    }else if(["rejected","cancelled"].includes(pago.status) && c.medio==="tarjeta"){
      update=compraTable().update({pago_id:pagoId,estado:pago.status}).eq("id",c.id).is("acreditado_at",null).is("revocado_at",null).or("pago_id.is.null,pago_id.eq."+pagoId);
    }else if(["rejected","cancelled"].includes(pago.status) && c.medio==="mercadopago" && c.estado!=="cancelled"){
      // Checkout Pro can accept another attempt at the same still-open link.
      update=compraTable().update({pago_id:null,estado:"nuevo"}).eq("id",c.id).in("estado",ACTIVE).is("acreditado_at",null).is("revocado_at",null).or("pago_id.is.null,pago_id.eq."+pagoId);
    }
    if(update)read(await update);
    const actual=await buscar(c.id);
    if(!actual)throw Error("La compra no está disponible.");
    if(pago.status==="approved" && (actual.pago_id!==pagoId || !actual.acreditado_at) && !actual.revocado_at)throw Error("Pago aprobado pendiente de conciliación.");
    return actual;
  }
  const resultado=(c,pago)=>({estado:c.revocado_at?"revocada":c.acreditado_at?"acreditada":"pendiente",status:status(c),creditos:c.cantidad,
    ...(pago?.status==="rejected" && c.medio==="tarjeta"?{message:cardRejectionDetail(pago).message}:{})});
  async function titularCompra(req){
    const cuenta=await cuentaPorSlug(cleanSlug(req.params.slug));
    if(!uuid(req.params.id))return {cuenta,compra:null};
    const compra=read(await compraTable().select("*").eq("id",req.params.id).eq("usuario_id",cuenta.id).maybeSingle());
    return {cuenta,compra};
  }

  app.get("/admin/creditos/:slug", requireAuth, dueño, async (req, res) => {
    try {
      const slug=cleanSlug(req.params.slug);
      const [saldo,cuenta]=await Promise.all([supabase.rpc("saldo_creditos_manuales",{p_slug:slug}),cuentaPorSlug(slug)]);
      if(saldo.error || !saldo.data)throw Error("Saldo no disponible");
      const [ultima,abierta]=await Promise.all([compraTable().select("cantidad").eq("usuario_id",cuenta.id).not("acreditado_at","is",null).is("revocado_at",null)
        .order("acreditado_at",{ascending:false}).order("id",{ascending:false}).limit(1).maybeSingle(),activa(cuenta.id)]);
      res.set("Cache-Control","no-store");
      res.json({saldo:saldo.data,paquetes:PAQUETES_CREDITOS_MANUALES,compra_disponible:Boolean(paymentToken),tarjeta_disponible:Boolean(paymentToken&&publicKey),
        compra_activa:vista(abierta,cuenta.email),ultima_compra:ultima?.data?{creditos:ultima.data.cantidad}:null});
    }catch(error){console.error("Error consultando créditos manuales:",error.code||error.name);res.status(503).json({error:"No pudimos consultar el saldo de créditos."});}
  });

  app.post("/admin/creditos/:slug/compra", requireAuth, dueño, limiterBooking, async (req, res) => {
    const paquete=PAQUETES_CREDITOS_MANUALES.find(item=>item.creditos===req.body?.creditos);
    const medio=req.body?.medio ?? "mercadopago";
    if(!paquete||!["mercadopago","tarjeta"].includes(medio))return res.status(400).json({error:"Elegí un paquete y un medio de pago válidos."});
    if(!paymentToken||(medio==="tarjeta"&&!publicKey))return res.status(503).json({error:"Este medio de pago no está disponible."});
    const slug=cleanSlug(req.params.slug);
    try{
      const cuenta=await cuentaPorSlug(slug);
      return await serial("crear:"+cuenta.id,async()=>{
        const abierta=await activa(cuenta.id);
        if(abierta){
          const c=vista(abierta,cuenta.email);
          if(abierta.cantidad===paquete.creditos && abierta.medio===medio && abierta.estado==="nuevo" && (medio==="tarjeta"||c.payment_url))
            return res.json({compra:c,url:c.payment_url});
          return res.status(409).json({error:"Hay una compra anterior en curso. Consultá su estado antes de continuar.",compra:c});
        }
        const compra=read(await compraTable().insert({usuario_id:cuenta.id,cantidad:paquete.creditos,importe:paquete.precio_ars,medio,estado:"nuevo"}).select("*").single());
        if(medio==="tarjeta")return res.status(201).json({compra:vista(compra,cuenta.email)});
        try{
          const desdeCuenta=req.body?.origen==="cuenta";
          const retorno=desdeCuenta?new URL("/app/cuenta",panelUrl):new URL(panelUrl.replace(/\/+$/,"")+"/"+encodeURIComponent(slug));
          retorno.searchParams.set("seccion",desdeCuenta?"plan":"agenda");
          if(desdeCuenta)retorno.hash="creditos";else retorno.searchParams.set("vista","turnos");
          retorno.searchParams.set("compra_creditos",compra.id);
          const urlEstado=estado=>{const url=new URL(retorno);url.searchParams.set("estado_creditos",estado);return url.href;};
          const preference=await crearPreferencia({items:[{id:"creditos-manuales-"+paquete.creditos,title:paquete.creditos+" créditos de reservas manuales · Turnits",quantity:1,currency_id:"ARS",unit_price:paquete.precio_ars}],
            payer:{email:cuenta.email},external_reference:compra.id,metadata:{tipo:"creditos_manuales",usuario_id:cuenta.id},
            notification_url:apiUrl+"/webhook/creditos-manuales",back_urls:req.body?.origen==="checkout" ? checkoutReturnUrls(panelUrl,compra.id,"creditos",req.body?.origen_checkout) : {success:urlEstado("confirmando"),pending:urlEstado("pendiente"),failure:urlEstado("cancelada")},
            auto_return:"approved",expires:true,expiration_date_from:new Date().toISOString(),expiration_date_to:new Date(Date.now()+30*60_000).toISOString()},compra.id);
          const url=safeLink(preference.init_point);
          if(!url || !preference.id)throw Error("Mercado Pago no devolvió un enlace.");
          read(await compraTable().update({preference_id:preference.id,payment_url:url}).eq("id",compra.id).eq("estado","nuevo"));
          res.status(201).json({url,compra:vista({...compra,preference_id:preference.id,payment_url:url},cuenta.email)});
        }catch(error){
          // No se entregó un enlace al cliente; podrá elegir de nuevo.
          await compraTable().update({estado:"cancelled"}).eq("id",compra.id).eq("estado","nuevo").is("payment_url",null);
          throw error;
        }
      });
    }catch(error){console.error("Error iniciando compra de créditos:",error.code||error.name);res.status(error.code==="23505"?409:502).json({error:error.code==="23505"?"Hay otra compra en curso. Volvé a consultar tus créditos.":"No pudimos preparar el pago. Probá de nuevo."});}
  });

  app.get("/admin/creditos/:slug/compra/:id", requireAuth, dueño, limiterBooking, async(req,res)=>{
    try{
      const {compra}=await titularCompra(req);
      if(!compra)return res.sendStatus(404);
      if(!paymentToken || (compra.medio==="tarjeta" && compra.estado==="nuevo"))return res.json(resultado(compra));
      const pago=await leerPago(compra);
      return res.json(resultado(await conciliar(compra,pago),pago));
    }catch(error){console.error("Error consultando pago de créditos:",error.code||error.name);res.status(503).json({status:"unknown",error:"No pudimos consultar el pago. Revisá su estado antes de volver a pagar."});}
  });

  app.post("/admin/creditos/:slug/compra/:id/pagar",requireAuth,dueño,limiterBooking,async(req,res)=>{
    let compra,attempted=false;
    try{
      ({compra}=await titularCompra(req));
      if(!compra)return res.sendStatus(404);
      if(compra.medio!=="tarjeta" || !paymentToken || !publicKey)return res.status(400).json({error:"Esta compra no admite tarjeta."});
      if(compra.estado!=="nuevo"){
        const pago=await leerPago(compra);
        return res.json(resultado(await conciliar(compra,pago),pago));
      }
      const body=creditCardPayload(compra,req.body?.card);
      if(!body)return res.status(400).json({status:"nuevo",error:"Revisá los datos de la tarjeta. El pago es en una sola cuota."});
      const methods=await provider("/v1/payment_methods");
      if(!Array.isArray(methods)||!methods.some(m=>m.id===body.payment_method_id&&["credit_card","debit_card","prepaid_card"].includes(m.payment_type_id)))
        return res.status(400).json({status:"nuevo",error:"Elegí una tarjeta válida."});
      const claim=read(await compraTable().update({estado:"procesando"}).eq("id",compra.id).eq("estado","nuevo").select("id"));
      if(!claim?.length)return res.status(409).json({status:"unknown",error:"Hay un pago en curso. Consultá su estado."});
      attempted=true;
      const pago=await provider("/v1/payments",{...body,notification_url:apiUrl+"/webhook/creditos-manuales"},"POST",compra.id);
      return res.json(resultado(await conciliar(compra,pago),pago));
    }catch(error){
      if(attempted && compra){
        const definite=error.providerStatus>=400&&error.providerStatus<500&&![408,409,429].includes(error.providerStatus)&&!error.hasPayment;
        await compraTable().update({estado:definite?"rejected":"unknown"}).eq("id",compra.id).eq("estado","procesando").is("acreditado_at",null);
        if(definite)return res.json({status:"rejected",estado:"pendiente",creditos:compra.cantidad,message:"Mercado Pago no aceptó el pago. Revisá los datos o elegí otro medio."});
      }
      console.error("Error cobrando créditos:",error.providerStatus||error.code||error.name);
      return res.status(503).json({status:attempted?"unknown":"nuevo",error:attempted?"No pudimos confirmar el resultado. Consultá el estado antes de volver a pagar.":"No pudimos preparar el pago. No se inició ningún cobro."});
    }
  });

  app.post("/admin/creditos/:slug/compra/:id/cancelar",requireAuth,dueño,limiterBooking,async(req,res)=>{
    try{
      const {compra}=await titularCompra(req);
      if(!compra)return res.sendStatus(404);
      if(compra.medio==="tarjeta"){
        const row=read(await compraTable().update({estado:"cancelled"}).eq("id",compra.id).eq("estado","nuevo").select("id"));
        if(row?.length)return res.json({success:true});
        if(["rejected","cancelled","refunded","charged_back"].includes(compra.estado))return res.json({success:true});
        return res.status(409).json({error:"Consultá el pago anterior antes de iniciar otro."});
      }
      if(!ACTIVE.includes(compra.estado))return res.json({success:true});
      const before=await leerPago(compra);
      if(IN_PROGRESS.includes(before?.status)){await conciliar(compra,before);return res.status(409).json({error:"Ya se inició el pago. Consultá su estado."});}
      if(compra.preference_id)await provider("/checkout/preferences/"+encodeURIComponent(compra.preference_id),{expires:true,expiration_date_from:new Date(Date.now()-86400000).toISOString(),expiration_date_to:new Date(Date.now()-1000).toISOString()},"PUT");
      else if(Date.now()-Date.parse(compra.creado_at)<30*60_000)return res.status(409).json({error:"El enlace todavía está en preparación."});
      const after=await leerPago(compra);
      if(IN_PROGRESS.includes(after?.status)){await conciliar(compra,after);return res.status(409).json({error:"El pago cambió de estado. Consultalo antes de continuar."});}
      const removed=read(await compraTable().update({estado:"cancelled"}).eq("id",compra.id).in("estado",["nuevo","pending","unknown"]).is("acreditado_at",null).select("id"));
      if(!removed?.length)return res.status(409).json({error:"La compra cambió. Consultá su estado."});
      res.json({success:true});
    }catch(error){console.error("Error cancelando compra de créditos:",error.code||error.name);res.status(503).json({error:"No pudimos verificar que no haya un pago en curso."});}
  });

  app.post("/webhook/creditos-manuales",async(req,res)=>{
    if(req.query.topic!=="payment"&&req.body?.type!=="payment")return res.sendStatus(200);
    const pagoId=String(req.body?.data?.id||req.query.id||"");
    if(!paymentToken||!numericId(pagoId))return res.sendStatus(200);
    try{
      const pago=await provider("/v1/payments/"+pagoId);
      if(String(pago.id)!==pagoId||pago.metadata?.tipo!=="creditos_manuales"||!uuid(pago.external_reference)||pago.live_mode!==true)return res.sendStatus(200);
      const compra=await buscar(pago.external_reference);
      if(!compra||!creditPaymentMatches(compra,pago))return res.sendStatus(200);
      await serial("pago:"+compra.id,async()=>conciliar(await buscar(compra.id),pago));
      return res.sendStatus(200);
    }catch(error){console.error("Error conciliando compra de créditos:",error.providerStatus||error.code||error.name);return res.sendStatus(error.providerStatus===404?200:503);}
  });
}
