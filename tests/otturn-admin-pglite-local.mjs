// Isolated, disposable in-memory synthetic PostgreSQL/WASM. Never connects to a real project.
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
const {PGlite}=await import(process.env.PGLITE_MODULE?pathToFileURL(process.env.PGLITE_MODULE).href:"@electric-sql/pglite");
const sql=p=>readFile(new URL(p,import.meta.url),"utf8");
const db=new PGlite();
try{
 await db.exec(await sql("./otturn-admin-synthetic.sql"));
 await db.exec(await sql("../supabase/migrations/20270102022200_otturn_admin_confirmed_ops.sql"));
 await db.exec(await sql("./otturn-admin-rollback.sql"));
 console.log("PASS confirmed admin operations, quota, exact CAS, source contact and durable replay");
}finally{await db.close()}
