import test from "node:test";
import assert from "node:assert/strict";
import { registerManualCredits, creditCardPayload, creditPaymentMatches } from "./manual-credits.js";

const userId="10000000-0000-4000-8000-000000000001";
function fixture(){
  const rows=[];const calls=[];const routes=new Map();let next=1;
  const user={id:userId,email:"qa@example.invalid"};
  let desired="approved";let paymentMethodType="prepaid_card";let providerPayment=null;
  class Q{
    constructor(table){this.table=table;this.filters=[];}
    select(){return this;} eq(k,v){this.filters.push(r=>r[k]===v);return this;}
    in(k,v){this.filters.push(r=>v.includes(r[k]));return this;}
    is(k,v){this.filters.push(r=>r[k]==null&&v==null);return this;}
    not(k,op,v){this.filters.push(r=>r[k]!=null);return this;}
    order(){return this;} limit(){return this;}
    or(s){const parts=s.split(",");this.filters.push(r=>parts.some(p=>p==="pago_id.is.null"?r.pago_id==null:p.startsWith("pago_id.eq.")&&r.pago_id===p.slice(11)));return this;}
    insert(body){this.i=body;return this;}
    update(body){this.u=body;return this;}
    run(){if(this.table==="usuarios")return [user];if(this.i){const row={...this.i,id:"20000000-0000-4000-8000-"+String(next++).padStart(12,"0"),creado_at:new Date().toISOString(),pago_id:null,acreditado_at:null,revocado_at:null,preference_id:null,payment_url:null};rows.push(row);return [row];}const data=rows.filter(r=>this.filters.every(f=>f(r)));if(this.u)data.forEach(r=>Object.assign(r,this.u));return structuredClone(data);}
    then(ok,bad){return Promise.resolve({data:this.run(),error:null}).then(ok,bad);}
    async maybeSingle(){const r=this.run();return {data:r[0]||null,error:null};}
    async single(){return this.maybeSingle();}
  }
  const db={from:t=>new Q(t),rpc:async()=>({data:{incluidos:50,adicionales:rows.filter(r=>r.acreditado_at&&!r.revocado_at).reduce((s,r)=>s+r.cantidad,0)},error:null})};
  const app={get:(p,...f)=>routes.set("GET "+p,f),post:(p,...f)=>routes.set("POST "+p,f)};
  const gatewayFetch=async(url,opts)=>{
    calls.push({url,method:opts.method,headers:opts.headers,body:opts.body?JSON.parse(opts.body):null});
    const result=data=>({ok:true,status:200,json:async()=>data});
    if(url.endsWith("/v1/payment_methods"))return result([{id:"master",payment_type_id:paymentMethodType}]);
    if(url.endsWith("/v1/payments")&&opts.method==="POST"){
      const b=JSON.parse(opts.body);providerPayment={id:12345,live_mode:true,external_reference:b.external_reference,metadata:b.metadata,currency_id:"ARS",transaction_amount:b.transaction_amount,status:desired,status_detail:desired==="rejected"?"cc_rejected_insufficient_amount":"accredited"};return result(providerPayment);
    }
    if(url.includes("/v1/payments/search"))return result({results:providerPayment?[providerPayment]:[]});
    if(url.includes("/v1/payments/"))return result(providerPayment);
    if(url.includes("/checkout/preferences/"))return result({id:"pref"});
    throw Error("unexpected provider URL");
  };
  const createPreference=async(body,key)=>{calls.push({preference:body,key});return {id:"pref",init_point:"https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref"};};
  registerManualCredits({app,supabase:db,requireAuth:(r,s,n)=>n(),limiterBooking:(r,s,n)=>n(),cleanSlug:x=>x,paymentToken:"PLATFORM_FIXTURE",publicKey:"PUBLIC_FIXTURE",apiUrl:"https://api.example.invalid",panelUrl:"https://turnits.example.invalid/panel",gatewayFetch,createPreference});
  const request=async(method,path,{body={},id,auth={rol:"owner",slug:"qa"},query={}}={})=>{
    const req={params:{slug:"qa",id},auth,body,query};let status=200,data;
    const res={set:()=>res,status:n=>{status=n;return res;},json:v=>{data=v;return res;},sendStatus:n=>{status=n;return res;}};
    const handlers=routes.get(method+" "+path);
    async function run(i){if(i<handlers.length)await handlers[i](req,res,()=>run(i+1));} await run(0);
    return {status,data};
  };
  return {rows,calls,request,setDesired:v=>{desired=v},setMethod:v=>{paymentMethodType=v},setPayment:p=>{providerPayment=p},getPayment:()=>providerPayment};
}
const path="/admin/creditos/:slug";
const card={token:"token-fixture",payment_method_id:"master",installments:1,payer:{email:"qa@example.invalid",identification:{type:"DNI",number:"00000000"}}};
test("all three packages use platform checkout, server price, and no marketplace split",async()=>{
  for(const [creditos,monto] of [[50,9200],[125,16700],[250,29300]]){
    const f=fixture(),p=await f.request("POST",path+"/compra",{body:{creditos,medio:"mercadopago",monto:1}});
    assert.equal(p.status,201);assert.equal(p.data.compra.monto,monto);
    const pref=f.calls.find(x=>x.preference).preference;
    assert.equal(pref.items[0].unit_price,monto);assert.equal(pref.external_reference,p.data.compra.id);
    assert.equal(pref.marketplace_fee,undefined);
  }
});
test("card payment for every package and card type credits once, uses platform bearer and server price",async()=>{
  for(const type of ["credit_card","debit_card","prepaid_card"])for(const [creditos,monto] of [[50,9200],[125,16700],[250,29300]]){
    const f=fixture();f.setMethod(type);const p=await f.request("POST",path+"/compra",{body:{creditos,medio:"tarjeta",monto:1}});
    assert.equal(p.status,201);assert.equal(p.data.compra.public_key,"PUBLIC_FIXTURE");
    const id=p.data.compra.id;const r=await f.request("POST",path+"/compra/:id/pagar",{id,body:{card:{...card,transaction_amount:1}}});
    assert.equal(r.data.status,"approved");assert.equal(f.rows[0].cantidad,creditos);assert.ok(f.rows[0].acreditado_at);
    const post=f.calls.find(x=>x.url?.endsWith("/v1/payments")&&x.method==="POST");
    assert.equal(post.body.transaction_amount,monto);assert.equal(post.headers.Authorization,"Bearer PLATFORM_FIXTURE");assert.equal(post.headers["X-Idempotency-Key"],id);assert.equal(post.body.application_fee,undefined);
    const timestamp=f.rows[0].acreditado_at;
    await f.request("POST","/webhook/creditos-manuales",{body:{type:"payment",data:{id:12345}}});
    await f.request("POST",path+"/compra/:id/pagar",{id,body:{card}});
    assert.equal(f.rows[0].acreditado_at,timestamp);assert.equal(f.calls.filter(x=>x.url?.endsWith("/v1/payments")&&x.method==="POST").length,1);
  }
});
test("pending blocks another method, rejected never credits, mismatched payment never credits",async()=>{
  const f=fixture();f.setDesired("pending");
  const p=await f.request("POST",path+"/compra",{body:{creditos:50,medio:"tarjeta"}});
  const id=p.data.compra.id;
  const r=await f.request("POST",path+"/compra/:id/pagar",{id,body:{card}});
  assert.equal(r.data.status,"pending");assert.equal(f.rows[0].acreditado_at,null);
  const second=await f.request("POST",path+"/compra",{body:{creditos:125,medio:"mercadopago"}});
  assert.equal(second.status,409);assert.equal(f.rows.length,1);
  f.setPayment({...f.getPayment(),status:"approved",transaction_amount:1});
  await f.request("POST","/webhook/creditos-manuales",{body:{type:"payment",data:{id:12345}}});
  assert.equal(f.rows[0].acreditado_at,null);
  f.setPayment({...f.getPayment(),status:"rejected",transaction_amount:9200,status_detail:"cc_rejected_insufficient_amount"});
  await f.request("POST","/webhook/creditos-manuales",{body:{type:"payment",data:{id:12345}}});
  assert.equal(f.rows[0].estado,"rejected");assert.equal(f.rows[0].acreditado_at,null);
});
test("verify purchase identity, live mode, owned scope, and only one installment",async()=>{
  const compra={id:"ref",usuario_id:userId,importe:9200,cantidad:50};
  const valid={id:123,external_reference:"ref",metadata:{tipo:"creditos_manuales",usuario_id:userId},currency_id:"ARS",transaction_amount:9200,live_mode:true};
  assert.ok(creditPaymentMatches(compra,valid));
  assert.equal(creditPaymentMatches(compra,{...valid,live_mode:false}),false);assert.equal(creditPaymentMatches(compra,{...valid,currency_id:"USD"}),false);
  assert.equal(creditPaymentMatches(compra,{...valid,metadata:{tipo:"creditos_manuales",usuario_id:"otro"}}),false);
  assert.equal(creditCardPayload(compra,{...card,installments:2}),null);
  const f=fixture();const denied=await f.request("POST",path+"/compra",{body:{creditos:50,medio:"tarjeta"},auth:{rol:"owner",slug:"otro"}});assert.equal(denied.status,403);assert.equal(f.rows.length,0);
});

test("Checkout Pro webhook credits exactly once and verified refund removes the credits",async()=>{
  const f=fixture();const r=await f.request("POST",path+"/compra",{body:{creditos:125,medio:"mercadopago"}});
  const p={id:54321,live_mode:true,external_reference:r.data.compra.id,metadata:{tipo:"creditos_manuales",usuario_id:userId},currency_id:"ARS",transaction_amount:16700,status:"approved"};
  f.setPayment(p);await f.request("POST","/webhook/creditos-manuales",{body:{type:"payment",data:{id:54321}}});
  const at=f.rows[0].acreditado_at;assert.ok(at);assert.equal(f.rows[0].estado,"approved");
  await f.request("POST","/webhook/creditos-manuales",{body:{type:"payment",data:{id:54321}}});assert.equal(f.rows[0].acreditado_at,at);
  f.setPayment({...p,status:"refunded"});await f.request("POST","/webhook/creditos-manuales",{body:{type:"payment",data:{id:54321}}});assert.ok(f.rows[0].revocado_at);assert.equal(f.rows[0].estado,"refunded");
});
