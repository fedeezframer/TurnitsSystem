// Real disposable Postgres WASM, no remote connection, no credentials.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
const db=new PGlite(),account="a".repeat(64),alternate="b".repeat(64),id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const reserve=async(a,i,n,l=8000)=>(await db.query("select public.otturn_free_reserve($1,$2,$3,$4) as ok",[a,id(i),n,l])).rows[0].ok;
const settle=async(a,i,n)=>(await db.query("select public.otturn_free_settle($1,$2,$3) as ok",[a,id(i),n])).rows[0].ok;
const total=async(a)=>(await db.query("select neurons::int as n from public.otturn_free_daily where account_hash=$1 and day=(statement_timestamp() at time zone 'UTC')::date",[a])).rows[0]?.n;
try{
 await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
 await db.exec(await readFile(new URL("../supabase/migrations/20270102023900_otturn_free_daily_budget.sql",import.meta.url),"utf8"));
 await db.exec("set role service_role");
 assert.equal(await reserve(account,1,733),true);
 assert.equal(await reserve(account,1,733),false);
 assert.equal(await total(account),733);
 assert.equal(await settle(account,1,191),true);
 assert.equal(await total(account),191);
 assert.equal(await settle(account,1,20),false);
 assert.equal(await settle(alternate,1,20),false);
 assert.equal(await reserve(account,2,7809),true);
 assert.equal(await total(account),8000);
 assert.equal(await reserve(account,3,1),false);
 assert.equal(await reserve(account,3,1,9000),false);
 assert.equal(await settle(account,2,1000),true);
 assert.equal(await total(account),1191);
 // Simulate usage above estimate: debit real usage and deny next reservation.
 assert.equal(await reserve(account,4,733),true);
 assert.equal(await settle(account,4,7000),true);
 assert.equal(await total(account),8191);
 assert.equal(await reserve(account,5,1),false);
 assert.equal(await reserve(alternate,5,8000),true);
 assert.equal(await total(alternate),8000);
 await db.exec("reset role; set role anon");
 await assert.rejects(reserve(account,6,1),/permission denied/);
 await assert.rejects(db.query("select * from public.otturn_free_daily"),/permission denied/);
 await db.exec("reset role; set role authenticated");
 await assert.rejects(settle(account,1,1),/permission denied/);
 await db.exec("reset role");
 // Yesterday is neither counted nor released against today's quota.
 await db.query("insert into public.otturn_free_daily(account_hash,day,neurons) values($1,(statement_timestamp() at time zone 'UTC')::date-1,8000)",["c".repeat(64)]);
 assert.equal(await reserve("c".repeat(64),7,733),true);assert.equal(await total("c".repeat(64)),733);
 console.log("PASS local PostgreSQL: quota, settlement, replay, UTC reset, account scope, forbidden roles");
}finally{await db.close()}
