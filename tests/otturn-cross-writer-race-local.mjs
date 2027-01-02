/** Real PostgreSQL, fresh synthetic cluster only. Uses two sessions per race.
 * Baseline (--baseline): demonstrates legacy overbooking hole. Candidate:
 * provide --migration=path/to/global/migration.sql, optional fixture extension
 * paths to apply BEFORE the stage1 migration with --fixture=path. Never run
 * against Supabase or a shared cluster. Use a fresh disposable cluster every run.
 */
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const {default:pg}=await import(process.env.OTTURN_PG_MODULE||'pg')
const args=process.argv.slice(2),baseline=args.includes('--baseline')
const root=fileURLToPath(new URL('..',import.meta.url))
const localPort=Number(process.env.OTTURN_QA_PG_PORT||55474)
if(process.env.OTTURN_LOCAL_PG_ONLY!=='1'||localPort===5432||!Number.isInteger(localPort)||localPort<1024||localPort>65535)throw Error('Use a NEW disposable loopback cluster, port != 5432, OTTURN_LOCAL_PG_ONLY=1')
const sqlFiles=(flag)=>args.filter(x=>x.startsWith(flag+'=')).map(x=>resolve(x.slice(flag.length+1)))
if(!baseline&&!sqlFiles('--migration').length)throw Error('Provide candidate --migration file (or --baseline)')
const database='otturn_qa_'+randomUUID().replaceAll('-','')
const config={host:'127.0.0.1',port:localPort,user:'qa',database}
const connections=[]
async function connect(db=database){const c=new pg.Client({...config,database:db});await c.connect();connections.push(c);return c}
const admin=await connect('postgres')
await admin.query('CREATE DATABASE '+database+" ENCODING 'UTF8' TEMPLATE template0")
await admin.end()
const db=await connect()
try{
 await db.query(readFileSync(resolve(root,'tests/otturn-synthetic-postgres.sql'),'utf8'))
 for(const path of sqlFiles('--fixture'))await db.query(readFileSync(path,'utf8'))
 await db.query(readFileSync(resolve(root,'supabase/migrations/20270102012000_otturn_strict_write_scope.sql'),'utf8'))
 for(const path of sqlFiles('--migration'))await db.query(readFileSync(path,'utf8'))
 await db.query(readFileSync(resolve(root,'tests/otturn-strict-write-scope.sql'),'utf8'))
 console.log('Strict flow SQL fixture: PASS')
 const day=(await db.query('select (current_date+10)::text d,(current_date+11)::text tomorrow')).rows[0]
 const mk=async(label,capacity=1)=>{
   const slug='qa-'+label+'-'+randomUUID()
   const user=(await db.query('insert into public.usuarios(slug,email,password,business_name,plan,capacidad_por_turno) values($1,$2,$3,$4,$5,$6) returning id',[slug,'fixture@example.invalid','synthetic-only','QA','premium',capacity])).rows[0].id
   const a=(await db.query('insert into public.equipo(slug,nombre,"es_dueño") values($1,$2,true) returning id',[slug,'QA Dueño'])).rows[0].id
   const b=(await db.query('insert into public.equipo(slug,nombre,"es_dueño") values($1,$2,false) returning id',[slug,'QA Empleado'])).rows[0].id
   return{slug,user,a,b}
 }
 const data=(ctx,hora,opts={})=>({slug:ctx.slug,equipo_id:ctx.a,sucursal_id:null,nombre:'QA',telefono:'',fecha:day.d,hora,duracion_reservada:45,precio_cobrado:0,monto_pagado:0,estado:'confirmado',metodo_pago:'none',pago_estado:'sin_pago',_solicitud_huella:'a'.repeat(64),...opts})
 const strict=async(c,row,id=randomUUID(),force=false,capacity=1)=>(await c.query('select public.crear_turno_con_credito_v2($1::jsonb,null,$2,$3,$4,30) as r',[row,id,force,capacity])).rows[0].r
 const direct=async(c,row)=>(await c.query('insert into public.turnos(slug,equipo_id,fecha,hora,duracion_reservada,estado,nombre,pago_estado,metodo_pago,precio_cobrado,monto_pagado) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id',[row.slug,row.equipo_id,row.fecha,row.hora,row.duracion_reservada,row.estado,row.nombre,row.pago_estado,row.metodo_pago,row.precio_cobrado,row.monto_pagado])).rows[0]
 const count=async(ctx)=>(await db.query('select count(*)::int n from public.turnos where slug=$1',[ctx.slug])).rows[0].n
 const credits=async(ctx)=>(await db.query('select count(*)::int n from public.creditos_manuales_consumos where usuario_id=$1',[ctx.user])).rows[0].n
 const one=await connect(),two=await connect()
 await one.query('set role service_role');await two.query('set role service_role')
 const pid=(await two.query('select pg_backend_pid() pid')).rows[0].pid
 async function race(name,first,second,check){
   await one.query('begin');await two.query('begin')
   let pending
   try{
     const r1=await first(one); assert.ok(r1?.id,name+' first booking')
     let done=false
     pending=Promise.resolve().then(()=>second(two)).then(r=>({ok:true,r}),e=>({ok:false,code:e.code,message:e.message})).finally(()=>{done=true})
     let waiting=false
     for(let i=0;i<40&&!done;i++){await new Promise(r=>setTimeout(r,25));const event=(await db.query('select wait_event_type from pg_stat_activity where pid=$1',[pid])).rows[0]?.wait_event_type;if(event==='Lock'){waiting=true;break}}
     assert.equal(waiting,true,name+' second writer must wait on real PG lock')
     await one.query('commit')
     const r2=await pending
     if(r2.ok)await two.query('commit');else await two.query('rollback')
     await check(r2,r1)
     console.log(name+': PASS')
   }finally{
      await one.query('rollback').catch(()=>{})
      if(pending)await pending.catch(()=>{})
      await two.query('rollback').catch(()=>{})
   }
 }
 function blocked(result){assert.ok(result.ok?result.r?.error==='conflicto':/cupo|disponible|reservad|horario/i.test(result.message),'Expected typed capacity conflict, got '+JSON.stringify(result))}
 let ctx=await mk('strict-online')
 await race('strict Otturn -> direct online overlap',c=>strict(c,data(ctx,'10:00')),c=>direct(c,data(ctx,'10:30')),async r=>{if(baseline){assert.equal(r.ok,true);assert.equal(await count(ctx),2)}else{blocked(r);assert.equal(await count(ctx),1)}assert.equal(await credits(ctx),1)})
 ctx=await mk('online-strict')
 await race('direct online -> strict Otturn overlap',c=>direct(c,data(ctx,'10:00')),c=>strict(c,data(ctx,'10:30')),async r=>{blocked(r);assert.equal(await count(ctx),1);assert.equal(await credits(ctx),0)})
 ctx=await mk('online-online')
 await race('direct online -> direct MP approval overlap',c=>direct(c,data(ctx,'14:00')),c=>direct(c,data(ctx,'14:30',{pago_estado:'aprobado',metodo_pago:'mercadopago',monto_pagado:3000,precio_cobrado:3000})),async r=>{if(baseline){assert.equal(r.ok,true);assert.equal(await count(ctx),2)}else{blocked(r);assert.equal(await count(ctx),1)}})
 ctx=await mk('same-request')
 const request=randomUUID()
 await race('strict same UUID retries',c=>strict(c,data(ctx,'12:00'),request),c=>strict(c,data(ctx,'12:00'),request),async(r,first)=>{assert.equal(r.ok,true);assert.equal(r.r.id,first.id);assert.equal(r.r.repetido,true);assert.equal(await count(ctx),1);assert.equal(await credits(ctx),1)})
 if(!baseline){
    ctx=await mk('alias')
    await race('owner UUID vs legacy owner null',c=>direct(c,data(ctx,'09:00')),c=>direct(c,data(ctx,'09:30',{equipo_id:null})),async r=>{blocked(r);assert.equal(await count(ctx),1)})
    ctx=await mk('midnight')
    await race('cross-midnight ordinary booking',c=>direct(c,data(ctx,'23:50')),c=>direct(c,data(ctx,'00:05',{fecha:day.tomorrow})),async r=>{blocked(r);assert.equal(await count(ctx),1)})
    ctx=await mk('force')
    await direct(one,data(ctx,'10:00'))
    const forced=await strict(one,data(ctx,'10:15'),randomUUID(),true)
    assert.ok(forced.id,'Explicit manual force must still be possible')
    assert.equal(await count(ctx),2);assert.equal(await credits(ctx),1)
    console.log('Explicit forced manual reservation preserved: PASS')
    ctx=await mk('status')
    const visit=await direct(one,data(ctx,'10:00',{estado:'pendiente'}))
    await one.query("update public.turnos set estado='confirmado',pago_estado='aprobado' where id=$1",[visit.id])
    assert.equal(await count(ctx),1)
    await one.query("update public.turnos set estado='cancelado' where id=$1",[visit.id])
    await direct(two,data(ctx,'10:00'));assert.equal(await count(ctx),2)
    console.log('Pending confirmation does not re-count self; cancellation releases capacity: PASS')
    ctx=await mk('staff')
    await direct(one,data(ctx,'10:00'))
    await direct(two,data(ctx,'10:00',{equipo_id:ctx.b}));assert.equal(await count(ctx),2)
    console.log('Two different professionals can book same time: PASS')
    ctx=await mk('capacity',2)
    await direct(one,data(ctx,'10:00'))
    await direct(two,data(ctx,'10:10'))
    await assert.rejects(direct(one,data(ctx,'10:20')),/cupo|disponible|reservad|horario/i)
    assert.equal(await count(ctx),2)
    console.log('Configured capacity 2 accepts two and rejects third: PASS')
 }
 console.log(baseline?'Baseline gap demonstrated (ordinary/direct writers permit overlap)':'Cross-writer concurrency suite completed')
}finally{for(const c of connections)await c.end().catch(()=>{})}
