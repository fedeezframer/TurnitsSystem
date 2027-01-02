import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
const db=new PGlite(),account="a".repeat(64),b=n=>n.toString(16).padStart(64,"0"),id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const reserve=async(business,i,n=733,g=8000,l=1600)=>(await db.query("select public.otturn_free_reserve_v2($1,$2,$3,$4,$5,$6) as ok",[account,business,id(i),n,g,l])).rows[0].ok;
const settle=async(business,i,n)=>(await db.query("select public.otturn_free_settle_v2($1,$2,$3,$4) as ok",[account,business,id(i),n])).rows[0].ok;
const global=async()=>(await db.query("select neurons::int n from public.otturn_free_daily where account_hash=$1",[account])).rows[0]?.n;
const local=async(business)=>(await db.query("select neurons::int n from public.otturn_free_business_daily where account_hash=$1 and business_hash=$2",[account,business])).rows[0]?.n;
try{
 await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
 for(const migration of ["20270102023900_otturn_free_daily_budget.sql","20270102024800_otturn_free_business_budget.sql"])await db.exec(await readFile(new URL("../supabase/migrations/"+migration,import.meta.url),"utf8"));
 await db.exec("set role service_role");
 // No legacy bypass of the business cap.
 await assert.rejects(db.query("select public.otturn_free_reserve($1,$2,1,8000)",[account,id(100)]),/permission denied/);
 assert.equal(await reserve(b(1),1),true);
 assert.equal(await reserve(b(1),2),true);
 assert.equal(await reserve(b(1),3),false);
 assert.equal(await global(),1466);assert.equal(await local(b(1)),1466);
 assert.equal(await settle(b(2),1,191),false);
 assert.equal(await settle(b(1),1,191),true);
 assert.equal(await settle(b(1),1,100),false);
 assert.equal(await local(b(1)),924);assert.equal(await global(),924);
 assert.equal(await reserve(b(1),3),false); // 924+733 > 1600
 assert.equal(await reserve(b(1),3,600),true);
 assert.equal(await reserve(b(2),3,100),false); // duplicate ID across businesses
 assert.equal(await local(b(1)),1524);
 assert.equal(await reserve(b(2),4,1600,8000,1600),true);
 assert.equal(await reserve(b(3),5,1600),true);
 assert.equal(await reserve(b(4),6,1600),true);
 assert.equal(await reserve(b(5),7,1600),true);
 assert.equal(await global(),7924);
 assert.equal(await reserve(b(6),8,100),false);
 assert.equal(await reserve(b(6),8,76),true);assert.equal(await global(),8000);
 assert.equal(await reserve(b(7),9,1),false);
 assert.equal(await reserve(b(7),9,1,8000,1601),false);
 // A reported overage debits BOTH ledgers and blocks the business even after global headroom.
 assert.equal(await settle(b(1),3,1000),true);assert.equal(await global(),8400);assert.equal(await local(b(1)),1924);
 await db.exec("reset role; set role anon");
 await assert.rejects(reserve(b(8),10,1),/permission denied/);
 await assert.rejects(db.query("select * from public.otturn_free_business_daily"),/permission denied/);
 await db.exec("reset role; set role authenticated");
 await assert.rejects(settle(b(1),1,1),/permission denied/);
 console.log("PASS per-business and global quota, settlement, no legacy bypass, plan-independent scope");
}finally{await db.close()}
