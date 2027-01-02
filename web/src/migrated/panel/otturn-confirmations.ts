// Confirmation plumbing shared by the real Otturn entry point and mock tests.
// Never treat an assistant response as proof that a write succeeded.
import type { OtturnPayment } from "./otturn-language.ts"
import type { Turno } from "./agenda-dias"
import type { CobroAlAnular } from "./ConfirmarCobroAnulado"

export const OTTURN_PROPOSAL_TTL = 5 * 60_000
export type OtturnVisit = Turno & { fecha: string; estado: string }
export type AnnulmentReview = { visit: OtturnVisit; business: string; absent: boolean; requiresPayment: boolean; expiresAt: number }
export type OtturnActionReview = { title: string; path: string; body: object; done: string; annulment?: AnnulmentReview }
type Request = (path:string, body?:object, method?:string) => Promise<any>

export function requiresAnnulmentPayment(visit: Pick<OtturnVisit,"estado">, absent:boolean) {
    return absent || ["confirmado","completado","no_asistio"].includes(visit.estado)
}
export function canAnnulVisit(visit: OtturnVisit, absent:boolean, now=Date.now()) {
    const age=now-Date.parse(visit.fecha+"T"+String(visit.hora).slice(0,5)+":00-03:00")
    return Number.isFinite(age) && age<86400000 && (absent
        ? age>=0 && !visit.ausente && ["confirmado","completado"].includes(visit.estado)
        : ["confirmado","pendiente","completado","no_asistio"].includes(visit.estado))
}
export function annulmentExpected(visit: OtturnVisit) {
    return { fecha:visit.fecha, hora:visit.hora.slice(0,5), estado:visit.estado, ausente:Boolean(visit.ausente),
        equipo_id:visit.equipo_id??null, sucursal_id:visit.sucursal_id??null,
        precio_cobrado:visit.precio_cobrado, monto_pagado:visit.monto_pagado,
        pago_estado:visit.pago_estado, metodo_pago:visit.metodo_pago,
        fecha_pago:visit.fecha_pago??null, cobrado_centavos:visit.cobrado_centavos }
}
export function paymentSnapshot(visit: OtturnVisit) {
    return JSON.stringify([visit.id, visit.fecha, visit.hora.slice(0,5), visit.estado, !!visit.ausente,
        visit.equipo_id??null, visit.sucursal_id??null, visit.precio_cobrado, visit.monto_pagado,
        visit.pago_estado??null, visit.metodo_pago??null, visit.fecha_pago??null, visit.tipo_cobro??null, visit.porcentaje_sena??null,
        visit.cobrado_centavos??null, visit.computado_centavos??null, visit.estado_cobro??null, visit.medio_cobro??null])
}
export function validAnnulmentAmount(visit:OtturnVisit, payment:CobroAlAnular) {
    const total=Math.round(Number(visit.precio_cobrado)*100)
    const amount=payment?.centavos
    const verified=visit.metodo_pago==="mercadopago" && visit.pago_estado==="aprobado" ? Math.round(Number(visit.monto_pagado)*100):0
    if (!Number.isSafeInteger(total)||total<0||!Number.isSafeInteger(verified)||verified<0||
        !payment||!["sena","otro","sin_cobro","total"].includes(payment.tipo)||!["efectivo","transferencia","otros"].includes(payment.medio)||
        !Number.isSafeInteger(amount)||amount<0||
        (payment.tipo==="sin_cobro"?amount!==0:payment.tipo==="total"?amount!==total:amount<=0||amount>=total)) {
        throw Error("Elegí un estado de pago y un importe válido.")
    }
    if (amount<verified) throw Error("No podés registrar menos de lo que confirmó Mercado Pago.")
}
async function readAnnulmentVisit(review:AnnulmentReview,request:Request):Promise<OtturnVisit> {
    const params=new URLSearchParams({vista:"turnos",estados:"1",fecha:review.visit.fecha,turno_id:review.visit.id})
    const data=await request("/agenda/"+encodeURIComponent(review.business)+"?"+params.toString())
    if (!Array.isArray(data?.dias)) throw Error("No pude verificar el turno en Agenda.")
    const rows=data.dias.flatMap((day:any)=>Array.isArray(day.turnos)?day.turnos.map((visit:any)=>({...visit,fecha:day.fecha})):[])
    const visit=rows.find((row:OtturnVisit)=>row.id===review.visit.id)
    if (!visit || paymentSnapshot(visit)!==paymentSnapshot(review.visit))
        throw Error("El turno o su cobro cambió. Volvé a buscarlo antes de confirmar.")
    return visit
}

// The first card is only a proposal. For a financial annulment, the real
// shared Agenda dialog acquires explicit payment choice; dismissing sends no PUT.
export async function executeOtturnAnnulment(review:OtturnActionReview,request:Request,
    choosePayment:(visit:OtturnVisit, action:"ausente"|"cancelar", percentage:number)=>Promise<CobroAlAnular|null>,
    currentBusiness:()=>string, now:()=>number=Date.now) {
    const info=review.annulment
    if(!info)throw Error("No hay una anulación preparada.")
    function validProposal() {
        if (currentBusiness()!==info!.business) throw Error("Cambió el negocio. Volvé a preparar el cambio.")
        if (now()>=info!.expiresAt) throw Error("La propuesta venció. Volvé a buscar el turno.")
    }
    validProposal()
    const latest=await readAnnulmentVisit(info,request)
    if (!canAnnulVisit(latest,info.absent,now())) throw Error("Ese turno ya no permite este cambio. Revisá Agenda.")
    const requiresPayment=requiresAnnulmentPayment(latest,info.absent)
    if(requiresPayment!==info.requiresPayment)throw Error("El turno cambió. Volvé a preparar la propuesta.")
    const expectedPath=info.absent?"/admin/turnos/"+encodeURIComponent(info.business)+"/"+encodeURIComponent(latest.id)+"/asistencia":"/turnos/"+encodeURIComponent(latest.id)
    if(review.path!==expectedPath)throw Error("No pude verificar el destino del cambio.")
    let cobro:CobroAlAnular|undefined
    if(requiresPayment) {
        // An incomplete response is not permission to assume zero or erase a payment.
        if (!Number.isFinite(Number(latest.precio_cobrado))||latest.precio_cobrado==null||
            !Number.isFinite(Number(latest.monto_pagado))||latest.monto_pagado==null)
            throw Error("No pude verificar el importe del turno. Revisá Agenda.")
        let porcentaje=Number(latest.porcentaje_sena)
        if (!(porcentaje>0&&porcentaje<=100)) {
            const config=await request("/settings/"+encodeURIComponent(info.business)+"?vista=cobros")
            porcentaje=Number(config?.settings?.porcentaje_sena)||30
        }
        const selected=await choosePayment(latest,info.absent?"ausente":"cancelar",porcentaje)
        if(!selected)return {applied:false} as const
        validAnnulmentAmount(latest,selected)
        cobro=selected
    }
    validProposal()
    // The explicit choice only applies to the exact, freshly reviewed data.
    const current=await readAnnulmentVisit(info,request)
    if (!canAnnulVisit(current,info.absent,now())) throw Error("Ese turno ya no permite este cambio. Revisá Agenda.")
    if(cobro)validAnnulmentAmount(current,cobro)
    const body={...(info.absent?{ausente:true,completado:false}:{estado:"cancelado",slug:info.business}),
        turnoEsperado:annulmentExpected(current),...(cobro?{cobro_final:cobro}:{})}
    const result=await request(expectedPath,body,"PUT")
    if(result?.success!==true)throw Error("No pude verificar si el cambio se guardó. Revisá Agenda.")
    return {applied:true} as const
}

type ManualDraft = {
    client?:{nombre:string;apellido?:string;telefono?:string;email?:string};
    service?:{id:string;precio:number};date?:string;time?:string;
    options?:{hora:string;equipo_id:string|null}[];payment?:OtturnPayment;
    proposal?:ManualBookingProposal;
}
export type ManualBookingProposal = { business:string; solicitudId:string; key:string; expiresAt:number; body:Record<string,unknown> }
export function manualBookingBody(draft:ManualDraft, business:string) {
    const {client,service,date,time,payment}=draft
    if (!business||!client?.nombre||!service?.id||!date||!time) return
    const total=Math.round(Number(service.precio)*100)
    if (!Number.isSafeInteger(total)||total<0||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return
    let pago:Record<string,unknown>={tipo_pago_manual:"automatico"}
    if(payment?.method==="none")pago={tipo_pago_manual:"sin_cobro",medio_cobro:"none"}
    else if(payment){
        if(!payment.method||!["efectivo","transferencia"].includes(payment.method)||!payment.kind||!["total","sena","otro"].includes(payment.kind))return
        if(payment.kind!=="total"&&(!Number.isSafeInteger(payment.cents)||Number(payment.cents)<=0||Number(payment.cents)>=total))return
        pago={tipo_pago_manual:payment.kind,medio_cobro:payment.method,...(payment.kind!=="total"?{sena_centavos:payment.cents}:{})}
    }
    const choice=draft.options?.find(s=>s.hora===time)
    return {slug:business,nombre:client.nombre,apellido:client.apellido||undefined,telefono:client.telefono||"",email:client.email||"",
        fecha:date,hora:time,servicio_id:service.id,equipo_id:choice?.equipo_id||null,forzar:false,precio_esperado:total/100,...pago}
}
export function bookingProposal(previous:ManualBookingProposal|undefined,draft:ManualDraft,business:string,now:number,
    newId:string, retryId:(key:string)=>string|undefined=()=>undefined):ManualBookingProposal|undefined {
    const body=manualBookingBody(draft,business)
    if(!body)return undefined
    // Any change to the exact submitted fields defines a new proposal. A price
    // change also requires re-review, even if the same service ID was selected.
    const key=JSON.stringify([body,Number(draft.service!.precio)])
    if(previous?.key===key&&previous.business===business)return previous
    return {business,key,solicitudId:retryId(key)||newId,expiresAt:now+OTTURN_PROPOSAL_TTL,body}
}
export async function executeManualBooking(proposal:ManualBookingProposal,request:Request,currentBusiness:()=>string,now:()=>number=Date.now) {
    if(currentBusiness()!==proposal.business)throw Error("Cambió el negocio. Volvé a preparar el turno.")
    if(now()>=proposal.expiresAt)throw Error("La propuesta venció. Volvé a preparar el turno.")
    const result=await request("/admin/turnos/manual",{...proposal.body,solicitud_id:proposal.solicitudId},"POST")
    if(result?.success!==true||typeof result.turno_id!=="string"||!result.turno_id.trim())
        throw Error("No pude verificar que el turno se haya creado. Revisá Agenda antes de volver a intentar.")
    return result
}
