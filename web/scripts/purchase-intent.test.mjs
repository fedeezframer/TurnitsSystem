import test from "node:test";
import assert from "node:assert/strict";
import { beginPurchaseLogin, readPurchaseLogin, clearPurchaseLogin, validPurchaseSelection, preparePurchaseAfterLogin, resumePurchaseLogin } from "../src/shared/purchase-intent.js";

const nonce = "12345678-1234-1234-1234-123456789012";
const id = "98765432-1234-1234-1234-123456789012";
const storage = () => { const entries = new Map(); return { getItem: k => entries.get(k) ?? null, setItem: (k,v) => entries.set(k,v), removeItem: k => entries.delete(k) }; };
const pathFor = (id,tipo,origen) => "/checkout/"+id+"?tipo="+tipo+"&origen="+origen;
const owner = { api:"https://example.invalid", slug:"owner-demo", token:"fake-token", checkoutPath:pathFor };
const reply = (data,ok=true) => ({ok,json:async()=>data});
const fake = entries => {
    const calls = [];
    const request = async (url, opts) => {
         calls.push({url,opts});
         const next = entries.shift();
         if (!next) throw Error("Unexpected request");
         assert.equal(url, owner.api+next.path);
         assert.equal(opts.method, next.method || "GET");
         assert.equal(opts.headers.Authorization, "Bearer "+owner.token);
         return reply(next.data,next.ok ?? true);
    };
    return { calls, request };
};
test("guest intent is exact, same-tab, expiring, and never stores a price or token", () => {
    const tab=storage();
    const url=beginPurchaseLogin({tipo:"plan",plan:"premium",periodo:"anual",monto:1},{storage:tab,nonce,now:10});
    assert.match(url,/^\/login\?/);
    const search=url.slice(url.indexOf("?"));
    const data=readPurchaseLogin(search,{storage:tab,now:11});
    assert.deepEqual(data,{nonce,selection:{tipo:"plan",plan:"premium",periodo:"anual"}});
    assert.equal(readPurchaseLogin(search,{storage:storage(),now:11}),null);
    assert.equal(readPurchaseLogin(search.replace(nonce,id),{storage:tab,now:11}),null);
    assert.equal(readPurchaseLogin(search,{storage:tab,now:10+45*60*1000}),null);
    assert.equal(readPurchaseLogin("?volver=%2Fplanes",{storage:tab,now:11}),null);
    clearPurchaseLogin(data,{storage:tab});
    assert.equal(readPurchaseLogin(search,{storage:tab,now:11}),null);
    assert.equal(validPurchaseSelection({tipo:"plan",plan:"gratis",periodo:"mensual"}),null);
    assert.equal(validPurchaseSelection({tipo:"creditos",creditos:999}),null);
});
test("all four plan offers become an actual authenticated server purchase and redirect directly to checkout; no price in request",async()=>{
    for(const plan of ["basico","premium"])for(const periodo of ["mensual","anual"]){
        const route="/suscripcion/"+owner.slug;
        const {request,calls}=fake([
            {path:route,data:{success:true,plan:"gratis",tarjeta_disponible:true,compra:null}},
            {path:route+"/automatica",data:{success:true,suscripcion:null}},
            {path:route+"/compra",method:"POST",data:{success:true,compra:{id}}},
        ]);
        const result=await preparePurchaseAfterLogin({...owner,request,selection:{tipo:"plan",plan,periodo,monto:1}});
        assert.equal(result.path,pathFor(id,"plan","planes"));
        assert.equal(calls.filter(c=>c.opts.method==="POST").length,1);
        assert.deepEqual(JSON.parse(calls[2].opts.body),{plan,periodo,medio:"tarjeta",origen:"checkout",origen_checkout:"planes"});
    }
});
test("all three credit packages go to checkout with real purchase id and server-priced package; no card fallback",async()=>{
    for(const creditos of [50,125,250]){
        const route="/admin/creditos/"+owner.slug;
        const {request,calls}=fake([
            {path:route,data:{compra_disponible:true,tarjeta_disponible:false}},
            {path:"/suscripcion/"+owner.slug,data:{success:true,vencida:false}},
            {path:route+"/compra",method:"POST",data:{compra:{id}}},
        ]);
        assert.equal((await preparePurchaseAfterLogin({...owner,request,selection:{tipo:"creditos",creditos}})).path,pathFor(id,"creditos","planes"));
        assert.deepEqual(JSON.parse(calls[2].opts.body),{creditos,medio:"mercadopago",origen:"checkout",origen_checkout:"planes"});
    }
});
test("existing checkout is resumed and an uncertain create result is recovered by GET, never a second POST",async()=>{
    const route="/suscripcion/"+owner.slug;
    let mock=fake([{path:route,data:{compra:{id}}}]);
    assert.equal((await preparePurchaseAfterLogin({...owner,request:mock.request,selection:{tipo:"plan",plan:"basico",periodo:"mensual"}})).path,pathFor(id,"plan","planes"));
    assert.equal(mock.calls.length,1);
    mock=fake([
        {path:route,data:{plan:"gratis",tarjeta_disponible:true}},
        {path:route+"/automatica",data:{suscripcion:null}},
        {path:route+"/compra",method:"POST",ok:false,data:{error:"unknown"}},
        {path:route,data:{compra:{id}}},
    ]);
    assert.equal((await preparePurchaseAfterLogin({...owner,request:mock.request,selection:{tipo:"plan",plan:"basico",periodo:"mensual"}})).path,pathFor(id,"plan","planes"));
    assert.equal(mock.calls.filter(c=>c.opts.method==="POST").length,1);
});
test("pending or active automatic subscription, reduction or scheduled change require normal catalog review",async()=>{
    const route="/suscripcion/"+owner.slug;
    for(const [account,billing] of [
        [{plan:"premium"},{suscripcion:null}],
        [{plan:"gratis"},{suscripcion:{estado:"pending"}}],
        [{plan:"gratis"},{suscripcion:{estado:"authorized"}}],
        [{plan:"gratis",cancelacion_programada:{fecha:"2027-01-01"}},{suscripcion:null}],
        [{plan:"gratis",cambio_programado:{plan:"premium"}},{suscripcion:null}],
        [{plan:"gratis",reducciones:{basico:{miembros_a_eliminar:[{}]}}},{suscripcion:null}],
    ]){
        const mock=fake([{path:route,data:account},{path:route+"/automatica",data:billing}]);
        const result=await preparePurchaseAfterLogin({...owner,request:mock.request,selection:{tipo:"plan",plan:"basico",periodo:"mensual"}});
        assert.equal(result.path,"/planes");
        assert.ok(result.notice);
        assert.equal(mock.calls.filter(c=>c.opts.method==="POST").length,0);
    }
});
test("expired credits fall back safely; normal and non-owner login never create payments",async()=>{
    const route="/admin/creditos/"+owner.slug;
    let mock=fake([{path:route,data:{compra_disponible:true}},{path:"/suscripcion/"+owner.slug,data:{vencida:true}}]);
    assert.equal((await preparePurchaseAfterLogin({...owner,request:mock.request,selection:{tipo:"creditos",creditos:50}})).path,"/planes#creditos");
    assert.equal(mock.calls.filter(c=>c.opts.method==="POST").length,0);
    const previous=Object.getOwnPropertyDescriptor(globalThis,"sessionStorage");
    Object.defineProperty(globalThis,"sessionStorage",{value:storage(),configurable:true});
    try {
      const forbidden=async()=>{throw Error("A normal or non-owner login must not make purchase requests")};
      assert.equal(await resumePurchaseLogin({...owner,request:forbidden,search:"",owner:true}),"");
      const login=beginPurchaseLogin({tipo:"creditos",creditos:50},{nonce});
      const search=login.slice(login.indexOf("?"));
      assert.equal(await resumePurchaseLogin({...owner,request:forbidden,search,owner:false}),"/planes#creditos");
      assert.equal(readPurchaseLogin(search),null);
    } finally {
      if(previous)Object.defineProperty(globalThis,"sessionStorage",previous);else delete globalThis.sessionStorage;
    }
});
