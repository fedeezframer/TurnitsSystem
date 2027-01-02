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
 if(!baseline && args.includes('--legacy')){
    const browse=readFileSync(resolve(root,'supabase/migrations/20261114231924_turnits_offer_30_minute_window.sql'),'utf8')
    const quote=readFileSync(resolve(root,'supabase/migrations/20261021195814_quote_booking_foundation.sql'),'utf8').match(/CREATE FUNCTION public\.consulta_reservar_manual[\s\S]*?END \$\$;/)?.[0]
    if(!quote)throw Error('Exact quote RPC missing')
    await db.query(browse);await db.query(quote)
    await db.query('grant execute on function public.browse_reservar(uuid,text,uuid,uuid,date,time,uuid,uuid,numeric,timestamptz),public.consulta_reservar_manual(text,uuid) to service_role')
 }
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
     const r1=await first(one); assert.ok(r1?.id||r1?.ids?.length,name+' first booking')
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
    // Actual production SQL RPC entry points with fabricated verified amounts.
    const paidId=()=> 'synthetic-payment-'+randomUUID()
    const paidRow=(c,h,payment,opts={})=>data(c,h,{payment_id:payment,estado:'confirmado',pago_estado:'aprobado',metodo_pago:'mercadopago',moneda:'ARS',monto_pagado:500,precio_cobrado:500,fecha_pago:new Date().toISOString(),...opts})
    const paid=async(c,row,pending=null)=>(await c.query('select public.confirmar_pago_turno_seguro($1::jsonb,$2) r',[row,pending])).rows[0].r
    const review=async(id)=>(await db.query('select payment_id,slug,importe,origen,motivo,estado_pago from public.pagos_reserva_revision where payment_id=$1',[id])).rows
    ctx=await mk('late-payment')
    let payment=paidId()
    await race('ordinary booking -> approved payment conflict is persisted',c=>direct(c,data(ctx,'10:00')),c=>paid(c,paidRow(ctx,'10:30',payment)),async r=>{
      assert.equal(r.ok,true);assert.equal(r.r.status,'review');assert.equal(await count(ctx),1)
      const rows=await review(payment);assert.equal(rows.length,1);assert.equal(Number(rows[0].importe),500);assert.equal(rows[0].origen,'turno')
    })
    assert.equal((await paid(one,paidRow(ctx,'10:30',payment))).status,'review');assert.equal((await review(payment)).length,1)
    console.log('Repeated approved conflict preserves one review and no fabricated booking: PASS')
    ctx=await mk('same-payment')
    payment=paidId()
    await race('same approved payment from two processes',c=>paid(c,paidRow(ctx,'11:00',payment)),c=>paid(c,paidRow(ctx,'11:00',payment)),async(r,first)=>{
      assert.equal(first.status,'inserted');assert.equal(r.ok,true);assert.equal(r.r.status,'duplicate');assert.equal(r.r.id,first.id);assert.equal(await count(ctx),1);assert.equal((await review(payment)).length,0)
    })
    ctx=await mk('different-payments')
    const payment1=paidId(),payment2=paidId()
    await race('different approved payments same capacity',c=>paid(c,paidRow(ctx,'11:00',payment1)),c=>paid(c,paidRow(ctx,'11:30',payment2)),async(r,first)=>{
      assert.equal(first.status,'inserted');assert.equal(r.ok,true);assert.equal(r.r.status,'review');assert.equal(await count(ctx),1);assert.equal((await review(payment1)).length,0);assert.equal((await review(payment2)).length,1)
    })
    // One checkout may see two distinct approved provider transactions. Capacity
    // alone cannot prevent a duplicate booking when the business permits two.
    if(args.includes('--checkout-replay')){
      ctx=await mk('same-checkout',2)
      const checkout=(await db.query("insert into public.pagos_pendientes(slug,monto,metodo_pago) values($1,500,'total') returning id",[ctx.slug])).rows[0].id
      const idA=paidId(),idB=paidId()
      await race('same checkout with distinct approved payment IDs creates one booking',c=>paid(c,paidRow(ctx,'10:00',idA,{stock_pago_id:checkout}),checkout),c=>paid(c,paidRow(ctx,'10:00',idB,{stock_pago_id:checkout}),checkout),async(r,first)=>{
        assert.equal(first.status,'inserted');assert.equal(r.ok,true);assert.equal(r.r.status,'review');assert.equal(await count(ctx),1);assert.equal((await review(idB)).length,1);const purchase=(await db.query('select estado,payment_id from public.pagos_pendientes where id=$1',[checkout])).rows[0];assert.equal(purchase.estado,'aprobado');assert.equal(purchase.payment_id,idA)
      })
    }
    const groupSetup=async(ctx,hours)=>{
      const service=(await db.query('insert into public.servicios(slug,duracion,capacidad,activo) values($1,30,1,true) returning id',[ctx.slug])).rows[0].id
      await db.query('insert into public.servicio_equipo values($1,$2)',[service,ctx.a])
      const items=hours.map(hora=>({fecha:day.d,hora,servicio_id:service,servicio_nombre:'QA servicio',equipo_id:ctx.a,equipo_nombre:'QA',duracion:30,capacidad:1,precio:500,es_dueno:true,extras:[],monto_extras:0}))
      return (await db.query('insert into public.pagos_pendientes(slug,nombre,monto,metodo_pago,reserva_items) values($1,$2,$3,$4,$5) returning id',[ctx.slug,'QA',500*hours.length,'total',JSON.stringify(items)])).rows[0].id
    }
    const group=async(c,ctx,pending,payment,total=1000)=>(await c.query('select public.confirmar_reserva_grupo_pago_seguro($1,$2,$3,$4,$5) r',[pending,ctx.slug,payment,total,'ARS'])).rows[0].r
    ctx=await mk('group-conflict')
    let pendingGroup=await groupSetup(ctx,['10:00','11:00'])
    payment=paidId()
    await race('online booking -> group approval rolls back all children',c=>direct(c,data(ctx,'11:00')),c=>group(c,ctx,pendingGroup,payment),async r=>{
      assert.equal(r.ok,true);assert.equal(r.r.status,'review');assert.equal(await count(ctx),1);const rows=await review(payment);assert.equal(rows.length,1);assert.equal(rows[0].origen,'grupo');assert.equal(Number(rows[0].importe),1000)
    })
    ctx=await mk('group-retry')
    pendingGroup=await groupSetup(ctx,['10:00','11:00'])
    payment=paidId()
    await race('duplicate group callback commits two bookings once',c=>group(c,ctx,pendingGroup,payment),c=>group(c,ctx,pendingGroup,payment),async(r,first)=>{
      assert.equal(first.status,'inserted');assert.equal(first.ids.length,2);assert.equal(r.ok,true);assert.equal(r.r.status,'duplicate');assert.equal(await count(ctx),2);assert.equal((await review(payment)).length,0)
    })
    ctx=await mk('offer')
    const consumer=randomUUID()
    let offerId=(await db.query("insert into public.turnos(slug,equipo_id,fecha,hora,duracion_reservada,estado,browse_tipo,consumidor_id,precio_cobrado,monto_pagado) values($1,$2,$3,'12:00',30,'pendiente','offer',$4,500,0) returning id",[ctx.slug,ctx.a,day.d,consumer])).rows[0].id
    const offer=async(c,ctx,id,consumer,payment)=>(await c.query('select public.confirmar_pago_offer_seguro($1,$2,$3,null,$4,500,$5,null,null) r',[ctx.slug,id,consumer,payment,'ARS'])).rows[0].r
    payment=paidId()
    await race('same Offer payment callback uses existing pending hold exactly once',c=>offer(c,ctx,offerId,consumer,payment),c=>offer(c,ctx,offerId,consumer,payment),async(r,first)=>{
      assert.equal(first.status,'inserted');assert.equal(r.ok,true);assert.equal(r.r.status,'duplicate');assert.equal(r.r.id,offerId);assert.equal(await count(ctx),1)
    })
    ctx=await mk('offer-expired')
    offerId=(await db.query("insert into public.turnos(slug,equipo_id,fecha,hora,duracion_reservada,estado,browse_tipo,consumidor_id,precio_cobrado,monto_pagado) values($1,$2,$3,'12:00',30,'cancelado','offer',$4,500,0) returning id",[ctx.slug,ctx.a,day.d,consumer])).rows[0].id
    payment=paidId()
    assert.equal((await offer(one,ctx,offerId,consumer,payment)).status,'review')
    assert.equal((await offer(two,ctx,offerId,consumer,payment)).status,'review')
    assert.equal((await review(payment)).length,1);assert.equal(await count(ctx),1)
    assert.equal((await db.query('select estado from public.turnos where id=$1',[offerId])).rows[0].estado,'cancelado')
    console.log('Late approval of canceled Offer records payment, does not resurrect hold: PASS')
    ctx=await mk('legacy-move')
    const original=await direct(one,data(ctx,'09:00'))
    const reprogram=(await db.query("insert into public.reprogramaciones(slug,turno_id,fecha_actual,hora_actual,fecha_propuesta,hora_propuesta) values($1,$2,$3,'09:00',$3,'13:00') returning id",[ctx.slug,original.id,day.d])).rows[0].id
    const legacyMove=async(c)=>(await c.query('select public.resolver_reprogramacion_segura($1,$2,$3,$4,null,$5,null,45) r',[ctx.slug,reprogram,'aprobar',ctx.a,'confirmado'])).rows[0].r
    await race('online write -> legacy move overlapping target does not partially apply',c=>direct(c,data(ctx,'13:15')),legacyMove,async r=>{
      blocked(r);assert.equal(await count(ctx),2)
      assert.equal((await db.query('select hora from public.turnos where id=$1',[original.id])).rows[0].hora.slice(0,5),'09:00')
      assert.equal((await db.query('select estado from public.reprogramaciones where id=$1',[reprogram])).rows[0].estado,'pendiente')
    })
    if(args.includes('--legacy')){
      const legacySetup=async(ctx)=>{
        const service=(await db.query("insert into public.servicios(slug,nombre,duracion,capacidad,precio) values($1,'QA',30,1,1000) returning id",[ctx.slug])).rows[0].id
        await db.query('insert into public.servicio_equipo(servicio_id,equipo_id) values($1,$2)',[service,ctx.a])
        const consumer=(await db.query("insert into public.consumidores(nombre_persona,email) values('QA','fixture@example.invalid') returning id")).rows[0].id
        return {service,consumer}
      }
      const legacyOfferSetup=async(ctx)=>{
        const {service,consumer}=await legacySetup(ctx)
        const id=(await db.query('insert into public.turnits_offers(slug,servicio_id,equipo_id,activo,precio_minimo) values($1,$2,$3,true,500) returning id',[ctx.slug,service,ctx.a])).rows[0].id
        return {service,consumer,id}
      }
      const legacyOffer=async(c,ctx,o,hora='10:00')=>(await c.query("select (public.browse_reservar($1,$2,$3,$4,$5,$6,null,$7,500,now()+interval '10 minutes')).id id",[o.consumer,ctx.slug,o.service,ctx.a,day.d,hora,o.id])).rows[0]
      const quoteSetup=async(ctx)=>{
        const {service,consumer}=await legacySetup(ctx)
        await db.query("update public.usuarios set modo_agenda='presupuesto' where slug=$1",[ctx.slug])
        const consulta=(await db.query('insert into public.consultas(consumidor_id,slug,servicio_id) values($1,$2,$3) returning id',[consumer,ctx.slug,service])).rows[0].id
        return (await db.query("insert into public.consulta_presupuestos(consulta_id,vence_at,fecha,hora,duracion,total,equipo_id) values($1,now()+interval '1 day',$2,'10:00',45,500,$3) returning id",[consulta,day.d,ctx.a])).rows[0].id
      }
      const quoteBook=async(c,ctx,id)=>(await c.query('select (public.consulta_reservar_manual($1,$2)).id id',[ctx.slug,id])).rows[0]
      ctx=await mk('legacy-browse')
      const o=await legacyOfferSetup(ctx)
      await race('actual Browse RPC -> ordinary reservation',c=>legacyOffer(c,ctx,o),c=>direct(c,data(ctx,'10:00')),async r=>{blocked(r);assert.equal(await count(ctx),1)})
      ctx=await mk('legacy-quote')
      const quote=await quoteSetup(ctx)
      await race('actual quote RPC -> ordinary reservation',c=>quoteBook(c,ctx,quote),c=>direct(c,data(ctx,'10:15')),async r=>{blocked(r);assert.equal(await count(ctx),1)})
      ctx=await mk('ordinary-quote')
      const quote2=await quoteSetup(ctx)
      await race('ordinary reservation -> actual quote RPC',c=>direct(c,data(ctx,'10:00')),c=>quoteBook(c,ctx,quote2),async r=>{blocked(r);assert.equal(await count(ctx),1);assert.equal((await db.query('select estado from public.consulta_presupuestos where id=$1',[quote2])).rows[0].estado,'aceptado')})
      if(args.includes('--tickets')){
        const ticketSetup=async(ctx)=>{
          const {service,consumer}=await legacySetup(ctx)
          const period=(await db.query("insert into public.membresia_periodos(slug,consumidor_id,importe,nombre,servicios,productos,profesional_ids,vendedor_id,estado,payment_id,pagado_at,empieza_at,vence_at) values($1,$2,500,'QA',$3,'{}',$4,'qa','activo',$5,now(),now()-interval '1 day',now()+interval '30 days') returning id",[ctx.slug,consumer,JSON.stringify({[service]:5}),[ctx.a],paidId()])).rows[0].id
          const items=['10:00','11:00'].map(hora=>({fecha:day.d,hora,servicio_id:service,servicio_nombre:'QA',equipo_id:ctx.a,equipo_nombre:'QA',duracion:30,capacidad:1,precio:0,es_dueno:true,extras:[],monto_extras:0}))
          const parent=(await db.query("insert into public.pagos_pendientes(slug,nombre,monto,metodo_pago,reserva_items,consumidor_id) values($1,'QA',0,'total',$2,$3) returning id",[ctx.slug,JSON.stringify(items),consumer])).rows[0].id
          return{period,parent}
        }
        const ticketBook=async(c,t)=>({ids:(await c.query('select public.confirmar_grupo_con_tickets($1,$2::uuid[]) ids',[t.parent,[t.period,t.period]])).rows[0].ids})
        const ticketCount=async(t)=>(await db.query('select count(*)::int n from public.membresia_canje where periodo_id=$1',[t.period])).rows[0].n
        ctx=await mk('ticket-conflict')
        let tickets=await ticketSetup(ctx)
        await race('ordinary booking -> membership group rollback preserves tickets',c=>direct(c,data(ctx,'11:00')),c=>ticketBook(c,tickets),async r=>{
          blocked(r);assert.equal(await count(ctx),1);assert.equal(await ticketCount(tickets),0)
          assert.equal((await db.query('select estado from public.pagos_pendientes where id=$1',[tickets.parent])).rows[0].estado,'pendiente')
        })
        ctx=await mk('ticket-retry')
        tickets=await ticketSetup(ctx)
        await race('same group redemption from two processes uses only two tickets',c=>ticketBook(c,tickets),c=>ticketBook(c,tickets),async(r,first)=>{
          assert.equal(r.ok,true);assert.deepEqual(r.r.ids,first.ids);assert.equal(await count(ctx),2);assert.equal(await ticketCount(tickets),2)
        })
      }

    }


 }
 console.log(baseline?'Baseline gap demonstrated (ordinary/direct writers permit overlap)':'Cross-writer concurrency suite completed')
}finally{for(const c of connections)await c.end().catch(()=>{})}
