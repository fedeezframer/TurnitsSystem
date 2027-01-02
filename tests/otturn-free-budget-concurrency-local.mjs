// Run ONLY with the new disposable local cluster created for this test.
// Explicit loopback port & synthetic qa role; no production environment vars.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
if(process.env.OTTURN_LOCAL_PG_CONFIRMED!=="true"||!process.env.OTTURN_LOCAL_PG_MODULE)throw Error("Requires explicit fresh local fixture");
const {default:pg}=await import(pathToFileURL(process.env.OTTURN_LOCAL_PG_MODULE).href);
const client=()=>new pg.Client({host:"127.0.0.1",port:55474,user:"qa",database:"postgres",password:""});
const main=client(),pool=Array.from({length:20},client);
const account="a".repeat(64),id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const reserve=async(c,n,acct=account)=>(await c.query("select public.otturn_free_reserve($1,$2,733,8000) as ok",[acct,id(n)])).rows[0].ok;
const settle=async(c,n)=>(await c.query("select public.otturn_free_settle($1,$2,191) as ok",[account,id(n)])).rows[0].ok;
const total=async(acct)=>(await main.query("select neurons::int as n from public.otturn_free_daily where account_hash=$1",[acct])).rows[0].n;
try{
 await main.connect();
 // Refuse if anything besides the disposable cluster's built-in schema exists.
 const tables=(await main.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n;
 assert.equal(tables,0);
 await main.query("create role anon; create role authenticated; create role service_role bypassrls;");
 await main.query(await readFile(new URL("../supabase/migrations/20270102023900_otturn_free_daily_budget.sql",import.meta.url),"utf8"));
 await Promise.all(pool.map(c=>c.connect()));
 const results=await Promise.all(pool.map((c,i)=>reserve(c,i+1)));
 assert.equal(results.filter(Boolean).length,10);assert.equal(await total(account),7330);
 const successful=results.findIndex(Boolean)+1;
 const settled=await Promise.all(pool.map(c=>settle(c,successful)));
 assert.equal(settled.filter(Boolean).length,1);assert.equal(await total(account),6788);
 const duplicate=await Promise.all(pool.map(c=>reserve(c,99,"b".repeat(64))));
 assert.equal(duplicate.filter(Boolean).length,1);assert.equal(await total("b".repeat(64)),733);
 console.log("PASS real PostgreSQL 20 sessions: no overspend, exactly-once settlement and duplicate request");
}finally{await Promise.allSettled(pool.map(c=>c.end()));await main.end()}
