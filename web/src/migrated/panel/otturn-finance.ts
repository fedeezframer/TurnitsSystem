import { dateFromText, everydayOtturn } from "./otturn-language.ts"

type Read = (path: string) => Promise<any>
type Review = { path: string; body: object; title: string; done: string }
export type FinanceAction = {
  kind: "expense" | "payment"
  slug: string
  amount?: number
  description?: string
  date?: string
  fixed?: boolean
  review?: Review
}
export type DailyActivity = {fecha:string;facturado:number;minutosReservados:number;sinDuracion:number;turnos:number}
export type FinanceVisual = { title:string; period:string; items:{label:string;value:number;tone:"income"|"expense"|"balance"|"pending"}[]; activity?:DailyActivity[] }
type Response = { reply: string; next?: FinanceAction; visual?:FinanceVisual; advice?:string[] }

export function financeVisual(period:string,s:{ingresosBrutos:number;gastosTotales:number;balance:number;saldoPendiente:number}):FinanceVisual {
  const items:FinanceVisual["items"]=[
    {label:"Cobros brutos",value:s.ingresosBrutos,tone:"income"},
    {label:"Gastos",value:s.gastosTotales,tone:"expense"},
    {label:"Balance estimado",value:s.balance,tone:"balance"},
    {label:"Saldo pendiente",value:s.saldoPendiente,tone:"pending"}
  ]
  return {title:"Resumen financiero",period,items:items.filter(item=>Number.isFinite(item.value))}
}

export function barGeometry(values:number[]) {
  const low=Math.min(0,...values), high=Math.max(0,...values), span=high-low||1
  const zero=low<0?(-low/span)*100:0
  return {zero,bars:values.map(value=>({x:value<0?zero+value/span*100:zero,width:Math.abs(value)/span*100}))}
}

export function financeFocus(q:string):"pending"|"income"|"expense"|"balance"|"ticket"|undefined {
  if(/compar|respecto|versus|\bvs\b|recom|consejo|mejorar|ahorr|sugeri|conviene|resumen|como va|como viene|finanzas/.test(q))return
  const hits=[
    /pendiente|por cobrar|me deben/.test(q)?"pending":undefined,
    /\b(?:ingresos|factur\w*|recaud\w*|cobre|cobrado|cobros brutos)\b/.test(q)?"income":undefined,
    /\b(?:gastos?|gaste|comisiones)\b/.test(q)?"expense":undefined,
    /\b(?:balance|ganancia|ganancias|gan[eó]|margen|rentabilidad)\b/.test(q)?"balance":undefined,
    /\b(?:ticket|promedio)\b/.test(q)?"ticket":undefined
  ].filter(Boolean)
  return hits.length===1?hits[0] as ReturnType<typeof financeFocus>:undefined
}

function focusedReport(q:string,period:string,s:any):Response|undefined {
  const focus=financeFocus(q)
  if(!focus)return
  const fields={
    pending:{title:"Saldo pendiente",value:s.saldoPendiente,tone:"pending"},
    income:{title:"Cobros brutos",value:s.ingresosBrutos,tone:"income"},
    expense:{title:"Gastos totales",value:s.gastosTotales,tone:"expense"},
    balance:{title:"Balance operativo estimado",value:s.balance,tone:"balance"},
    ticket:{title:"Ticket promedio",value:s.ticket,tone:"income"}
  } as const
  const field=fields[focus]
  if(focus==="expense"){
    const category=categories.find(([, , pattern])=>pattern.test(q))
    if(/comisiones/.test(q))return metricResponse("Comisiones",s.comisionesTotales,"expense",period)
    if(category)return metricResponse(category[1],s.categorias?.find((c:any)=>c.categoria===category[0])?.total??0,"expense",period)
  }
  return metricResponse(field.title,field.value,field.tone,period)
}

function metricResponse(title:string,value:number,tone:FinanceVisual["items"][number]["tone"],period:string):Response {
  if(!Number.isFinite(value))return {reply:"No hay datos suficientes para calcular "+title.toLowerCase()+" en "+period+"."}
  return {reply:title+" en "+period+" · "+money(value)+".",
    visual:{title,period,items:[{label:title,value,tone}]}}
}

export function depositPercentRequest(text:string):{value?:number;invalid?:boolean}|undefined {
  const q=everydayOtturn(text)
  if(!/\bsena\b/.test(q))return
  const change=/\b(?:cambia\w*|cambie\w*|pone\w*|ponga\w*|dej\w*|subi\w*|baja\w*|ajust\w*|modific\w*|fij\w*|establec\w*|quiero)\b/.test(q)
  const target=q.match(/\b(?:a|al|en|sea|de)\s+(-?\d+(?:[.,]\d+)?)\s*(%|por ciento|pesos|\$)?/)
  if(!change&&(!target||/[¿?]|\b(?:cuanto|cual|como|que porcentaje)\b/.test(q)))return
  if(!target)return {invalid:true}
  const value=Number(target[1].replace(",","."))
  if(target[2]==="pesos"||target[2]==="$"||!Number.isInteger(value)||value<20||value>100)return {invalid:true}
  return {value}
}

async function depositPercent(q:string,slug:string,read:Read):Promise<Response|undefined> {
  const request=depositPercentRequest(q)
  if(!request)return
  if(request.invalid)return {reply:"Para cambiar el porcentaje de seña, indicame un número entero entre 20 y 100. Por ejemplo, «cambiá la seña a 50%»."}
  const path="/settings/"+encodeURIComponent(slug)+"?vista=cobros"
  const {settings:s}=await read(path)
  if(!s?.planes?.[s.plan])throw Error("No pude verificar la configuración de Cobros.")
  if(s.metodo_pago!=="sena")return {reply:"El negocio no tiene configurado el cobro por seña. Elegí Seña en Cobros antes de cambiar el porcentaje."}
  const value=request.value!
  if(Number(s.porcentaje_sena)===value)return {reply:"La seña ya está configurada en "+value+"%."}
  return {reply:"¿Confirmás cambiar el porcentaje de seña para las próximas reservas?",
   next:{kind:"payment",slug,review:{path,body:{porcentaje_sena:value},title:"Seña · "+(s.porcentaje_sena??"Actual")+"% → "+value+"%",done:"Guardé la seña en "+value+"%."}}}
}

const categories: [string, string, RegExp][] = [
  [
    "productos",
    "Productos e insumos",
    /\b(insumos?|productos?|materiales?|shampoo|tintura|cremas?|guantes|mercaderia)\b/,
  ],
  ["alquiler", "Alquiler", /\b(alquiler|renta)\b/],
  ["servicios", "Servicios", /\b(servicios?|luz|gas|agua|internet|telefono|electricidad)\b/],
  ["personal", "Personal", /\b(personal|sueldos?|salarios?|comisiones?)\b/],
  ["impuestos", "Impuestos", /\b(impuestos?|monotributo|iva)\b/],
  ["marketing", "Marketing", /\b(marketing|publicidad|anuncios?|ads)\b/],
  ["mantenimiento", "Mantenimiento", /\b(mantenimiento|reparacion|arreglo)\b/],
]
const money = (amount: number) => "$" + Number(amount).toLocaleString("es-AR", { maximumFractionDigits: 2 })
const months =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ")
function period(q: string, today: string) {
  const month = months.findIndex((name) => new RegExp("\\b" + name + "\\b").test(q))
  if (month >= 0)
    return (q.match(/\b20\d{2}\b/)?.[0] || today.slice(0, 4)) + "-" + String(month + 1).padStart(2, "0")
  if (/mes (pasado|anterior)/.test(q))
    return new Date(Date.parse(today.slice(0, 7) + "-01") - 86400000).toISOString().slice(0, 7)
  return q.match(/\b20\d\d-(?:0[1-9]|1[012])\b/)?.[0] || today.slice(0, 7)
}

export function businessAdvice(s: { ingresosBrutos:number; gastosTotales:number; balance:number; saldoPendiente:number; turnosAtendidos:number }):string[] {
  const advice:string[] = []
  if (s.saldoPendiente > 0)
    advice.push("Revisá los saldos pendientes (" + money(s.saldoPendiente) + ") y verificá qué turnos ya se atendieron.")
  if (s.balance < 0)
    advice.push("Los gastos registrados superan los cobros por " + money(-s.balance) + ". Revisá los gastos antes de asumir nuevos costos.")
  if (s.turnosAtendidos > 0)
    advice.push("Usá los " + s.turnosAtendidos + " turnos atendidos y sus cobros para evaluar precios y costos por servicio.")
  if (!advice.length)
    advice.push("Registrá cobros y gastos de forma consistente para obtener consejos más útiles.")
  return advice
}

async function report(q: string, slug: string, today: string, read: Read): Promise<Response> {
  const day = /\bayer\b/.test(q)
    ? new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
    : /\bhoy\b/.test(q)
    ? today
    : undefined
  const mes = day?.slice(0, 7) ?? period(q.replace(/(con|vs|versus) (el )?mes (pasado|anterior)/, ""), today)
  const data = await read("/finanzas/" + encodeURIComponent(slug) + "?mes=" + mes)
  if (!data.summary || data.periodo !== mes) throw Error("No pude verificar el período de Finanzas.")
  const s = data.summary
  const focused=focusedReport(q,mes,s)
  if(/compar|respecto|versus|\bvs\b/.test(q)){
    const before=period("mes anterior",mes+"-01")
    const previous=await read("/finanzas/"+encodeURIComponent(slug)+"?mes="+before)
    if(previous.periodo!==before||!previous.summary)throw Error("No pude verificar el mes anterior.")
    const p=previous.summary
    const metrics=[["Cobros",s.ingresosBrutos,p.ingresosBrutos,"income"],["Gastos",s.gastosTotales,p.gastosTotales,"expense"],["Balance",s.balance,p.balance,"balance"]] as const
    const delta=(v:number)=> (v>0?"+":"")+money(v)
    return {reply:"Comparación de "+mes+" con "+before+".\n"+metrics.map(([label,current,prior])=>label+" · "+delta(current-prior)).join("\n"),
      visual:{title:"Comparación mensual",period:before+" → "+mes,items:metrics.flatMap(([label,current,prior,tone])=>[
        {label:label+" · "+before,value:prior,tone},{label:label+" · "+mes,value:current,tone}
      ])},advice:metrics.filter(([,current,prior])=>current!==prior).map(([label,current,prior])=>label+" cambió "+delta(current-prior)+" respecto del mes anterior.")}
  }
  if(focused&&!day)return focused
  const lines = [months[Number(mes.slice(5)) - 1] + " " + mes.slice(0, 4)]
  const requested = categories.find(([, , pattern]) => pattern.test(q))
  if (day && /gasto|gaste/.test(q)) {
    const items = data.gastos.filter(
      (g: any) => g.fecha === day && (!requested || g.categoria === requested[0])
    )
    const total = items.reduce((sum: number, g: any) => sum + Number(g.monto), 0)
    return {
      visual:{title:"Gastos manuales por categoría",period:day,items:
        [...new Set<string>(items.map((g:any)=>String(g.categoria||"Otros")))].map(category=>({
          label:categories.find(([id])=>id===category)?.[1]||category,
          value:items.filter((g:any)=>String(g.categoria||"Otros")===category).reduce((sum:number,g:any)=>sum+Number(g.monto),0),
          tone:"expense" as const
        }))},
      reply: [
        "Gastos manuales del " + day + " · " + money(total),
        ...items.slice(0, 5).map((g: any) => g.descripcion + " · " + money(g.monto)),
      ].join("\n"),
    }
  }
  if(day){
    return {reply:"No pude verificar "+(focused?.visual?.title?.toLowerCase()||"ese indicador")+" específicamente para "+day+". Podés consultar el resumen mensual o la caja de hoy."}
  }
  if (requested && !/comision/.test(q)) {
    const item = s.categorias?.find((c: any) => c.categoria === requested[0])
    lines.push(requested[1] + " · " + money(item?.total ?? 0))
  }
  lines.push(
    "Cobros brutos " + money(s.ingresosBrutos),
    "Gastos " + money(s.gastosTotales) + " (incluyen " + money(s.comisionesTotales) + " de comisiones)",
    "Balance operativo estimado " + money(s.balance)
  )
  if (/pendiente|cobrar/.test(q)) lines.push("Saldo pendiente " + money(s.saldoPendiente))
  if (/ticket|turnos|atendi/.test(q))
    lines.push(
      "Turnos atendidos " +
        s.turnosAtendidos +
        (s.ticket != null ? " · Ticket promedio " + money(s.ticket) : "")
    )
  if (/detalle|ultimos|lista|en que|mostra|desglose/.test(q)) {
    const entries = (data.gastos || [])
      .filter((g: any) => !requested || g.categoria === requested[0])
      .slice(0, 5)
    lines.push(entries.length ? "Últimos gastos registrados" : "Sin gastos manuales para mostrar.")
    for (const g of entries) lines.push(g.fecha + " · " + g.descripcion + " · " + money(g.monto))
  }
  if (/compar|respecto|vs |versus/.test(q)) {
    const before = period("mes anterior", mes + "-01")
    const previous = await read("/finanzas/" + encodeURIComponent(slug) + "?mes=" + before)
    if (previous.periodo !== before || !previous.summary) throw Error("No pude verificar el mes anterior.")
    const delta = (value: number) => (value > 0 ? "+" : "") + money(value)
    lines.push(
      "Diferencia frente a " +
        before +
        " · Cobros " +
        delta(s.ingresosBrutos - previous.summary.ingresosBrutos) +
        " · Gastos " +
        delta(s.gastosTotales - previous.summary.gastosTotales) +
        " · Balance " +
        delta(s.balance - previous.summary.balance)
    )
  }
  if (s.mayorGasto)
    lines.push("Mayor gasto por categoría · " + s.mayorGasto.label + " " + money(s.mayorGasto.total))
  if (/recom|consejo|mejorar|ahorr|sugeri|conviene|reducir|que hago|que tal va el negocio/.test(q)) {
    lines.push("Consejos según los datos registrados", ...businessAdvice(s))
    if (/compar|respecto|vs |versus/.test(q)) {
      const before = period("mes anterior", mes + "-01")
      const previous = await read("/finanzas/" + encodeURIComponent(slug) + "?mes=" + before)
      if (previous.periodo !== before || !previous.summary) throw Error("No pude verificar el mes anterior.")
      const delta = (value: number) => (value > 0 ? "+" : "") + money(value)
      lines.push(
        "Diferencia frente a " +
          before +
          " · Cobros " +
          delta(s.ingresosBrutos - previous.summary.ingresosBrutos) +
          " · Gastos " +
          delta(s.gastosTotales - previous.summary.gastosTotales) +
          " · Balance " +
          delta(s.balance - previous.summary.balance)
      )
    }
    if (s.mayorGasto)
      lines.push(
        "Compará " +
          s.mayorGasto.label +
          " con el mes anterior antes de ajustar precios. Representa el " +
          Number(s.mayorGasto.porcentajeGastos).toFixed(1) +
          " % del gasto."
      )
    else lines.push("Registrá los gastos fijos y los insumos del mes para poder estimar el margen.")
    if (s.balance < 0)
      lines.push(
        "Faltan " + money(-s.balance) + " para cubrir los gastos registrados con los cobros actuales."
      )
  }
  const visual=financeVisual(mes,s)
  if(Array.isArray(s.actividadDiaria))visual.activity=s.actividadDiaria
  return { reply: lines.join("\n"), visual, advice:/como va|como viene|recom|consejo|mejorar|que hago/.test(q)?businessAdvice(s):undefined }
}

async function payments(q: string, slug: string, read: Read, query: boolean): Promise<Response> {
  const path = "/settings/" + encodeURIComponent(slug) + "?vista=cobros"
  const { settings: s } = await read(path)
  if (!s?.planes?.[s.plan]) throw Error("No pude verificar tus medios de pago.")
  const cash = /\befectivo\b/.test(q),
    transfer = /\btransferencias?\b/.test(q)
  const enable = /\b(activ|habilit|prend|permit|acept|reactiv|exig)\w*/.test(q)
  const disable = /\b(desactiv|deshabilit|apag|paus|quita|saca|bloque)\w*/.test(q)
  const available = s.mp_conectado || s.acepta_transferencia || s.acepta_efectivo
  const required = available && !s.agenda_sin_pagos && ["sena", "total"].includes(s.metodo_pago)
  const status = [
    required ? "Se requiere pago previo." : "La agenda permite reservar sin pago previo.",
    s.metodo_pago==="sena" && Number.isFinite(Number(s.porcentaje_sena))
      ? "Seña configurada · "+Number(s.porcentaje_sena)+"%" : "Cobro por "+(s.metodo_pago==="total"?"total":"configurar"),
    "Efectivo " + (s.acepta_efectivo ? "activo" : "inactivo"),
    "Transferencia " + (s.acepta_transferencia ? "activa" : "inactiva"),
    "Mercado Pago " + (s.mp_conectado ? "conectado" : "sin conectar"),
  ].join("\n")
  if (
    query ||
    enable === disable ||
    (cash && transfer) ||
    /mercado pago|\bmp\b|\bsena\b|sin (pago|cobro)/.test(q)
  )
    return {
      reply:
        status +
        "\nPodés pedirme «activá efectivo», «desactivá transferencia» o «habilitá pagos» para exigir pago previo.",
    }
  if (!s.planes[s.plan].mediosOffline)
    return {
      reply:
        "Tu plan requiere Mercado Pago. Los otros medios y la agenda sin cobro están disponibles en Básico y Premium.",
    }
  const field = cash ? "acepta_efectivo" : transfer ? "acepta_transferencia" : "agenda_sin_pagos"
  const value = cash || transfer ? enable : !enable
  if (enable && !cash && !transfer && (!available || !["total", "sena"].includes(s.metodo_pago)))
    return { reply: "Primero configurá un medio de pago y elegí seña o total en Cobros." }
  if (s[field] === value) return { reply: status }
  if (
    disable &&
    (cash || transfer) &&
    required &&
    !s.mp_conectado &&
    !(cash ? s.acepta_transferencia : s.acepta_efectivo)
  )
    return { reply: "Es el último medio disponible. Activá otro o permití reservas sin pago previo primero." }
  if (transfer && enable && !s.cbu_final) return { reply: "Primero completá los datos bancarios en Cobros." }
  const title =
    cash || transfer
      ? (enable ? "Habilitar " : "Deshabilitar ") + (cash ? "efectivo" : "transferencia")
      : enable
      ? "Exigir pago previo para reservar"
      : "Permitir reservas sin pago previo"
  return {
    reply: "¿Confirmás el cambio para las próximas reservas del negocio?",
    next: {
      kind: "payment",
      slug,
      review: { path, body: { [field]: value }, title, done: "Guardé el cambio en Cobros. " + title + "." },
    },
  }
}

function expense(q: string, slug: string, today: string, pending?: FinanceAction): Response {
  const next: FinanceAction = { ...pending, kind: "expense", slug, review: undefined }
  if (/recurrente|mensual|cada mes|todos los meses/.test(q))
    return { reply: "Desde el chat puedo cargar un gasto puntual. Para repetirlo cada mes, usá Finanzas." }
  const date = q.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/)
  if (date) {
    const iso = [date[3] || today.slice(0, 4), date[2].padStart(2, "0"), date[1].padStart(2, "0")].join("-")
    if (!Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso)
      return { reply: "Revisá la fecha y pasamela como día/mes/año.", next }
    next.date = iso
    q = q.replace(date[0], "")
  } else if (/\bayer\b/.test(q)) next.date = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
  else if (/\bhoy\b/.test(q) || !next.date) next.date = today
  if (/\bfijo\b/.test(q)) next.fixed = true
  if (/\bvariable\b/.test(q)) next.fixed = false
  const amounts = q.match(/\d+(?:[.,]\d+)*\s*(?:mil\b|k\b)?/g) || []
  if (amounts.length > 1 || /[-+%]|\b(millon|millones)\b/.test(q))
    return {
      reply: "Pasame un solo gasto con su importe en pesos y, si corresponde, la fecha en día/mes.",
      next,
    }
  if (amounts.length) {
    const raw = amounts[0].trim()
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?\s*(mil|k)?$/.test(raw))
      return { reply: "Usá pesos con coma para los centavos, por ejemplo «1.250,50».", next }
    next.amount =
      Number(raw.replace(/\./g, "").replace(",", ".").replace(/mil|k/, "")) * (/mil|k/.test(raw) ? 1000 : 1)
    q = q.replace(amounts[0], " ")
  }
  const description = q
    .replace(
      /\b(?:quiero|necesito|podes|por favor|carg(?:a|ame|ar|ue)|anota(?:me|r)?|agrega(?:me|r)?|registra(?:me|r)?|suma(?:me|r)?|gastos?|gaste|pague|pesos|ars|hoy|ayer|fijo|variable|mejor|importe|monto)\b/g,
      " "
    )
    .replace(/[$.,:¡!]/g, " ")
    .trim()
    .replace(/^(?:(?:de|en|por|un|una|el|para|la|a)\s+)+/, "")
    .replace(/\s+/g, " ")
    .replace(/ (?:de|por|en|el)$/, "")
  if (description && !/^(un|una|en|a|de|por|el)$/.test(description)) next.description = description
  if (!next.description) return { reply: "¿En qué gastaste? Por ejemplo, insumos o alquiler.", next }
  if (!next.amount || next.amount > 1e11)
    return { reply: "¿Cuánto pagaste por " + next.description + "?", next }
  const [categoria, label] = categories.find(([, , pattern]) => pattern.test(next.description!)) || [
    "otros",
    "Otros gastos",
  ]
  const tipo = next.fixed ? "fijo" : "variable"
  const title = [next.description, money(next.amount), next.date, label, tipo, "una sola vez"].join(" · ")
  next.review = {
    title,
    path: "/finanzas/" + encodeURIComponent(slug) + "/gastos",
    body: {
      descripcion: next.description,
      monto: next.amount,
      categoria,
      tipo,
      fecha: next.date,
      recurrente: false,
    },
    done: "Registré " + money(next.amount) + " en Finanzas por " + next.description + ".",
  }
  return { next, reply: "¿Registro este gasto? Podés corregir el importe o el tipo antes de confirmar." }
}

export async function financeReply(
  text: string,
  slug: string,
  read: Read,
  pending?: FinanceAction,
  now = new Date()
): Promise<Response | undefined> {
  const q = everydayOtturn(text).trim()
  const deposit=await depositPercent(q,slug,read)
  if(deposit)return deposit
  if (/\b(?:como (?:va|anda|viene) (?:el|mi) negocio|que tal va (?:el|mi) negocio|que hago para mejorar)\b/.test(q))
    return report(q + " consejos", slug, dateFromText("hoy", now)!, read)
  const today = dateFromText("hoy", now)!
  const query =
    /[?¿]|\b(?:no|cuanto|cuanta|cuantos|como|que|cual|recom\w*|conviene|compar\w*|resumen|listado|detalle|ultimos|si|mostra\w*|consulta\w*|ver|puedo|deberia|podria|consejo|sugeri\w*|reducir|ahorrar|mejorar)\b/.test(
      q
    )
  if (
    /\bcaja\b|\bhoy\b.*\b(cobre|cobros|ingresos|recaude)\b|\b(cobre|cobros|ingresos|recaude)\b.*\bhoy\b/.test(
      q
    ) &&
    !/\b(activ\w*|desactiv\w*|habilit\w*|deshabilit\w*)\b/.test(q)
  ) {
    const data = await read("/finanzas/" + encodeURIComponent(slug) + "/caja/actividad")
    if (!data.cobros || data.fecha !== today) throw Error("No pude comprobar la caja de hoy.")
    const { efectivo, transferencia, mercadopago, otros } = data.cobros
    const total = efectivo + transferencia + mercadopago + otros
    return {
      visual:{title:"Caja de hoy por medio",period:today,items:[
        {label:"Efectivo",value:efectivo/100,tone:"income"},
        {label:"Transferencias",value:transferencia/100,tone:"balance"},
        {label:"Mercado Pago",value:mercadopago/100,tone:"pending"},
        {label:"Otros",value:otros/100,tone:"expense"}
      ]},
      reply: [
        "Caja de hoy · " + money(total / 100),
        "Efectivo " + money(efectivo / 100),
        "Transferencias " + money(transferencia / 100),
        "Mercado Pago " + money(mercadopago / 100),
        "Otros " + money(otros / 100),
      ].join("\n"),
    }
  }
  const add =
    /\b(?:gaste|pague|gasto (?:de )?\$?\d+|(?:carga\w*|anota\w*|agrega\w*|registra\w*|suma\w*)\b.*\bgastos?)\b/.test(
      q
    )
  if (
    !query &&
    (add || (pending?.kind === "expense" && !/\b(pagos?|cobros?|finanzas|balance|ingresos|gastos?|turno|agendame)\b/.test(q)))
  )
    return expense(q, slug, today, pending)
  if (/\b(pagos?|cobros?|efectivo|transferencias?)\b/.test(q) && /recom|conviene|consejo/.test(q))
    return payments(q, slug, read, true)
  if (
    /\b(finanzas|balance|gastos?|gaste|gano|gane|ahorro|ahorrar|facturacion|recaudacion|facture|ingresos|cobre|cobrado|recaude|comisiones|rentabilidad|ganancias?|ticket|margen|recomend\w*|consejos?|saldo pendiente|pendientes? de cobrar|por cobrar|me deben)\b/.test(
      q
    )
  )
    return report(q, slug, today, read)
  if (
    /\b(pagos?|cobros?|efectivo|transferencias?|mercado pago)\b/.test(q) &&
    !/\b(turno|reserva|agend\w*|cliente)\b/.test(q)
  )
    return payments(q, slug, read, query)
}
