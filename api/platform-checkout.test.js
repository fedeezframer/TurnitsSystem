import test from "node:test";
import assert from "node:assert/strict";
import { checkoutReturnUrls,creditCheckoutView,registerPlatformCheckout } from "./platform-checkout.js";
const uuid="10000000-0000-4000-8000-000000000001";
test("return URLs stay on Turnits checkout and preserve order & type",()=>{
  const urls=checkoutReturnUrls("https://turnits.com",uuid,"plan","cuenta");
  for(const target of Object.values(urls)){const u=new URL(target);assert.equal(u.origin,"https://turnits.com");assert.equal(u.pathname,"/checkout/"+uuid);assert.equal(u.searchParams.get("tipo"),"plan");assert.equal(u.searchParams.get("origen"),"cuenta");}
  const bad=checkoutReturnUrls("https://turnits.com",uuid,"creditos","https://bad.example");assert.equal(new URL(bad.success).searchParams.has("origen"),false);
  assert.throws(()=>checkoutReturnUrls("https://turnits.com","wrong","plan","cuenta"));
});
test("credits link expires; returns authoritative stored amount and only public card key",()=>{
  const t={id:uuid,cantidad:50,importe:9200,medio:"mercadopago",estado:"nuevo",creado_at:"2027-01-01T00:00:00Z",payment_url:"https://www.mercadopago.com.ar/checkout/v1/redirect"};
  assert.equal(creditCheckoutView(t,"qa@example.invalid","PUBLIC",Date.parse("2027-01-01T00:10:00Z")).monto,9200);
  assert.equal(creditCheckoutView(t,"qa@example.invalid","PUBLIC",Date.parse("2027-01-01T00:31:00Z")).payment_url,null);
  assert.equal(creditCheckoutView({...t,medio:"tarjeta"},"qa@example.invalid","PUBLIC").public_key,"PUBLIC");
});
test("checkout lookup is scoped to the authenticated business and rejects employees",async()=>{
 const rows={compras_planes:[{id:uuid,usuario_id:"owner",plan:"basico",periodo:"mensual",importe:19900,medio:"tarjeta",estado:"nuevo"}],creditos_manuales_compras:[]};
 const db={from:table=>({select(){return this;},eq(k,v){this.rows=(this.rows??rows[table]).filter(r=>r[k]===v);return this;},maybeSingle(){return {data:this.rows[0]||null,error:null};}})};
 let handler;const app={get:(p,...h)=>{assert.equal(p,"/checkout/:id");handler=h.at(-1);}};
 registerPlatformCheckout({app,db,requireAuth:()=>{},userBySlug:async slug=>({id:slug,slug,nombre_persona:"QA",email:"qa@example.invalid"}),planView:row=>({id:row.id,monto:row.importe,medio:row.medio,status:row.estado}),publicKey:"PUBLIC",paymentToken:"PRIVATE",planVencido:()=>false});
 async function run(slug,rol,tipo="plan"){let status=200,data;const res={set(){return this;},status(n){status=n;return this;},json(v){data=v;return this;}};await handler({params:{id:uuid},query:{tipo},auth:{slug,rol}},res);return {status,data};}
 assert.equal((await run("owner","owner")).data.compra.monto,19900);
 assert.equal((await run("other","owner")).status,404);
 assert.equal((await run("owner","empleado")).status,403);
 assert.equal((await run("owner","owner","incorrecto")).status,404);
});
