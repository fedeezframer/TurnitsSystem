// Run exclusively on a brand-new synthetic cluster listening on loopback port 55474.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
if(process.env.OTTURN_LOCAL_PG_CONFIRMED!=="true"||!process.env.OTTURN_LOCAL_PG_MODULE)throw Error("Fresh local fixture required");
const {default:pg}=await import(pathToFileURL(process.env.OTTURN_LOCAL_PG_MODULE).href);
const connect=()=>new pg.Client({host:"127.0.0.1",port:55474,user:"qa",database:"postgres",password:""});
const main=connect(),pool=Array.from({length:20},connect);
const account="a".repeat(64),biz=n=>n.toString(16).padStart(64,"0"),id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const reserve=async(c,b,n)=>(await c.query("select public.otturn_free_reserve_v2($1,$2,$3,733,8000,1600) as ok",[account,biz(b),id(n)])).rows[0].ok;
const settle=async(c,b,n)=>(await c.query("select public.otturn_free_settle_v2($1,$2,$3,191) as ok",[account,biz(b),id(n)])).rows[0].ok;
const global=async()=>(await main.query("select neurons::int n from public.otturn_free_daily where account_hash=$1",[account])).rows[0].n;
const local=async(b)=>(await main.query("select neurons::int n from public.otturn_free_business_daily where account_hash=$1 and business_hash=$2",[account,biz(b)])).rows[0]?.n;
try {
 await main.connect();
 assert.equal((await main.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n,0);
 await main.query("create role anon; create role authenticated; create role service_role bypassrls;");
 for(const f of ["20270102023900_otturn_free_daily_budget.sql","20270102024800_otturn_free_business_budget.sql"])await main.query(await readFile(new URL("../supabase/migrations/"+f,import.meta.url),"utf8"));
 await Promise.all(pool.map(c=>c.connect()));
 const initial=await Promise.all(pool.map((c,i)=>reserve(c,1,i+1)));
 assert.equal(initial.filter(Boolean).length,2);assert.equal(await global(),1466);assert.equal(await local(1),1466);
 const settleId=initial.findIndex(Boolean)+1;
 const receipts=await Promise.all(pool.map(c=>settle(c,1,settleId)));
 assert.equal(receipts.filter(Boolean).length,1);assert.equal(await local(1),924);assert.equal(await global(),924);
 const other=await Promise.all(pool.map((c,i)=>reserve(c,2+i%10,21+i)));
 assert.equal(other.filter(Boolean).length,9);assert.equal(await global(),7521);
 const totals=(await main.query("select max(neurons)::int max_neurons from public.otturn_free_business_daily")).rows[0];
 assert.ok(totals.max_neurons<=1600);
 console.log("PASS real Postgres 20 sessions: business=2/20, settlement=1/20, shared account=9/20");
}finally{await Promise.allSettled(pool.map(c=>c.end()));await main.end()}
