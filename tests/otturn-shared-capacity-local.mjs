// Disposable in-memory PGlite only, matching current TIME hora schema and
// loading exact preexisting group/ticket/browse/consulta definitions.
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
const {PGlite}=await import(process.env.PGLITE_MODULE?pathToFileURL(process.env.PGLITE_MODULE).href:"@electric-sql/pglite");
const sql=p=>readFile(new URL(p,import.meta.url),"utf8");
const db=new PGlite();
try{
 await db.exec(await sql("./otturn-shared-capacity-synthetic.sql"));
 await db.exec(await sql("../supabase/migrations/20261201184942_corregir_hora_en_canje_de_tickets.sql"));
 const membresia=await sql("../supabase/migrations/20261126155316_membresia_periodos.sql");
 await db.exec(membresia.slice(0,membresia.indexOf("create function public.confirmar_periodo_membresia")));
 await db.exec(await sql("../supabase/migrations/20261208224512_canje_multiple_de_turnos.sql"));
 await db.exec(await sql("../supabase/migrations/20270102012000_otturn_strict_write_scope.sql"));
 await db.exec(await sql("../supabase/migrations/20270102014100_turnos_cupo_compartido_revision_pago.sql"));
 await db.exec(await sql("./otturn-shared-capacity-rollback.sql"));
 console.log("PASS: shared capacity, force, payment/group/Offer/reprogram, ticket rollback and replay");
}finally{await db.close()}
