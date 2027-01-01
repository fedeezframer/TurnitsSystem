import test from "node:test";
import assert from "node:assert/strict";
import { verificarDestinatariosMP } from "./platform-payment-recipient.js";
test("recipient check is GET-only, masks identity and never logs credentials",async()=>{
 const calls=[];const r=await verificarDestinatariosMP({platformToken:"PRIVATE_FIXTURE",subscriptionsToken:"OTHER_FIXTURE",fetchImpl:async(url,options)=>{calls.push([url,options]);return {ok:true,json:async()=>({id:1234567890,email:"private@example.invalid",access_token:"SECRET"})}}});
 assert.equal(calls.length,2);assert.ok(calls.every(c=>c[0]==="https://api.mercadopago.com/users/me"&&!c[1].body&&(!c[1].method||c[1].method==="GET")));
 assert.deepEqual(r,{platform:{status:"verified",account_suffix:"567890"},subscriptions:{status:"verified",account_suffix:"567890"},same_account:true});
 assert.doesNotMatch(JSON.stringify(r),/SECRET|PRIVATE|example/);
});
test("identifies distinct account or missing credential without processing payment",async()=>{
 const r=await verificarDestinatariosMP({platformToken:"A",subscriptionsToken:"B",fetchImpl:async(url,options)=>({ok:true,json:async()=>({id:options.headers.Authorization==="Bearer A"?12345678:87654321})})});
 assert.equal(r.same_account,false);
 const missing=await verificarDestinatariosMP({platformToken:"A",fetchImpl:async()=>({ok:false,status:401})});assert.equal(missing.platform.status,"http_401");assert.equal(missing.subscriptions.status,"not_configured");
});
