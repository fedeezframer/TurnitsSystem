const idValido=value=>/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(String(value||""));
const tipos=new Set(["plan","creditos"]);
const origenes=new Set(["planes","cuenta","agenda","panel"]);
export function checkoutReturnUrls(siteUrl,id,tipo,origen) {
  if(!idValido(id)||!tipos.has(tipo))throw Error("Compra inválida.");
  const base=new URL("/checkout/"+encodeURIComponent(id),siteUrl);
  base.searchParams.set("tipo",tipo);
  if(origenes.has(origen))base.searchParams.set("origen",origen);
  const link=estado=>{const url=new URL(base);url.searchParams.set("retorno",estado);return url.href;};
  return {success:link("aprobado"),pending:link("pendiente"),failure:link("cancelado")};
}
const read=result=>{if(result.error)throw result.error;return result.data;};
const safePaymentUrl=value=>{
  try{const url=new URL(value);return url.protocol==="https:"&&url.hostname==="www.mercadopago.com.ar"&&!url.username&&!url.password?url.href:null;}catch{return null;}
};
export function creditCheckoutView(row,email,publicKey,now=Date.now()) {
  const status=row.revocado_at?"refunded":row.acreditado_at?"approved":row.estado||"pending";
  return {id:row.id,creditos:row.cantidad,monto:row.importe,medio:row.medio||"mercadopago",status,email,
    public_key:row.medio==="tarjeta"?publicKey:undefined,
    payment_url:row.medio==="mercadopago"&&Date.parse(row.creado_at)+30*60_000>now?safePaymentUrl(row.payment_url):null};
}
export function registerPlatformCheckout({app,db,requireAuth,userBySlug,planView,publicKey,paymentToken,planVencido}) {
  app.get("/checkout/:id",requireAuth,async(req,res)=>{
    res.set("Cache-Control","no-store");
    if(!req.auth?.slug||req.auth.rol&&req.auth.rol!=="owner")return res.status(403).json({success:false,error:"El checkout está disponible para el titular del negocio."});
    const id=req.params.id,tipo=req.query?.tipo;
    if(!idValido(id)||(tipo&&!tipos.has(tipo)))return res.status(404).json({success:false,error:"Compra no encontrada."});
    try{
      const user=await userBySlug(req.auth.slug);
      const lookup=table=>db.from(table).select("*").eq("id",id).eq("usuario_id",user.id).maybeSingle();
      let row, kind;
      if(!tipo||tipo==="plan"){row=read(await lookup("compras_planes"));if(row)kind="plan";}
      if(!row&&(!tipo||tipo==="creditos")){row=read(await lookup("creditos_manuales_compras"));if(row)kind="creditos";}
      if(!row)return res.status(404).json({success:false,error:"Compra no encontrada."});
      if(kind==="plan"&&(!["basico","premium"].includes(row.plan)||!["mensual","anual"].includes(row.periodo)))throw Error("Plan inválido.");
      if(kind==="creditos"&&![50,125,250].includes(row.cantidad))throw Error("Paquete inválido.");
      const compra=kind==="plan"?planView(row,user.email):creditCheckoutView(row,user.email,publicKey);
      // Only the purchase owner's checkout, with public-key & price data already established by the server.
      res.json({success:true,tipo:kind,compra:{...compra,payment_url:safePaymentUrl(compra.payment_url)},comprador:[user.nombre_persona,user.apellido].filter(Boolean).join(" ")||"Titular",slug:user.slug,
        tarjeta_disponible:Boolean(publicKey&&paymentToken),mercadopago_disponible:Boolean(paymentToken),
        puede_pagar:kind==="plan"||!planVencido(user),fecha_vencimiento:kind==="plan"?user.fecha_vencimiento:undefined});
    }catch(error){console.error("Error consultando checkout de Turnits:",error.code||error.name);res.status(503).json({success:false,error:"No pudimos cargar esta compra."});}
  });
}
