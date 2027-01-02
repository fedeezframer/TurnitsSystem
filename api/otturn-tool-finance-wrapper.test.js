import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resumenFinanciero,cobroFinanciero,esTurnoAtendido,comisionEmpleado,porcentajeEmpleado} from "./finance-model.js";
import {financeDailyActivity} from "./finance-daily-activity.js";
import {camposIngreso,camposCobroConComisiones} from "./booking-income.js";
const code=readFileSync(new URL("./server.js",import.meta.url),"utf8");
const handler=code.slice(code.indexOf("async function financeSummaryHandler"),code.indexOf('app.get("/finanzas/:slug", requireAuth, financeSummaryHandler)'));
const wrapper=code.slice(code.indexOf("async function findOtturnFinance"),code.indexOf('app.post("/finanzas/:slug/gastos"'));
test("Otturn monthly finance wrapper uses exact panel computation without automatic booking/cash write",async()=>{
 const rows={turnos:[{id:"t",slug:"qa",estado:"completado",fecha:"2027-01-01",hora:"10:00",precio_cobrado:12000,servicio_nombre:"Corte",ausente:false,duracion_reservada:30}],finanzas_gastos:[{id:"g",slug:"qa",descripcion:"QA",categoria:"otros",monto:2000,fecha:"2027-01-01",tipo:"variable"}],equipo:[]};
 let sync=0;const filtered=[];
 const branchPanel={from(req,table){assert.equal(req.auth.slug,"qa");let data=rows[table].slice();return {select(){return this},eq(k,v){assert.equal(k,"slug");assert.equal(v,"qa");filtered.push(table);data=data.filter(r=>r[k]===v);return this},gte(k,v){data=data.filter(r=>r[k]>=v);return this},lte(k,v){data=data.filter(r=>r[k]<=v);return this},order(){return this},async range(a,b){return {data:data.slice(a,b+1)}}}}};
 const deps={cleanSlug:x=>x,numeroMesDias:(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate(),sincronizarCobroAutomatico:async()=>{sync++},supabase:{},branchPanel,camposIngreso,camposCobroConComisiones,
 cargarCobroTurno:async()=>()=>({bruto:1200000,neto:1000000,mp:100000,turnits:100000,turnitsOnline:100000,finalizado:true,faltaComisionMp:false}),resumenFinanciero,cobroFinanciero,esTurnoAtendido,comisionEmpleado,porcentajeEmpleado,financeDailyActivity};
 const fn=new Function(...Object.keys(deps),handler+"\n"+wrapper+"\nreturn {findOtturnFinance,financeSummaryHandler};")(...Object.values(deps));
 const req={auth:{rol:"owner",slug:"qa",negocioId:"qa"},params:{slug:"qa"},query:{mes:"2027-01"}};
 const r=await fn.findOtturnFinance(req,{mes:"2027-01"});
 assert.equal(sync,0);assert.equal(r.periodo,"2027-01");assert.equal(r.summary.ingresosBrutos,12000);assert.equal(r.summary.gastosTotales,4000);
 let native;await fn.financeSummaryHandler(req,{status(){return this},json(value){native=value;return this}});
 assert.equal(sync,1);assert.deepEqual(r.summary,native.summary);assert.ok(filtered.includes("turnos"));assert.ok(filtered.includes("finanzas_gastos"));
 await assert.rejects(()=>fn.findOtturnFinance({auth:{rol:"empleado",slug:"qa"}},{mes:"2027-01"}));assert.equal(sync,1);
});
