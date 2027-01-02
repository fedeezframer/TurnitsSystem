// Test only, fresh in-memory PostgreSQL/WASM; no external DB connection.
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
const override=process.env.PGLITE_MODULE;
const {PGlite}=await import(override ? pathToFileURL(override).href : "@electric-sql/pglite");
const sql=path=>readFile(new URL(path,import.meta.url),"utf8");
const db=new PGlite();
try {
 await db.exec(await sql("./otturn-synthetic-postgres.sql"));
 console.log("Synthetic schema with exact browse_cupo and consulta_cupo trigger definitions");
 await db.exec(await sql("../supabase/migrations/20270102012000_otturn_strict_write_scope.sql"));
 await db.exec(await sql("./otturn-strict-write-scope.sql"));
 console.log("Migration with preexisting triggers, SQL rollback fixture PASSED");
} finally {
 await db.close();
}
