import {
  bookingChoice,
  containsName,
  dateFromText,
  matchOtturnServices,
  normalizeOtturn,
  everydayOtturn,
  otturnNonCommandReason,
  otturnMixedCommands,
  otturnAmbiguousDate,
  otturnAmbiguousTime,
  timeFromText,
} from "./otturn-language.ts"
import { canAnnulVisit, requiresAnnulmentPayment, annulmentExpected, OTTURN_PROPOSAL_TTL, type OtturnVisit, type OtturnActionReview } from "./otturn-confirmations.ts"

type Visit = OtturnVisit
type Service = { id: string; nombre: string; precio: number }
type Kind = "absence" | "cancel" | "hours" | "price"
export type Action = {
  kind: Kind
  date?: string
  range?: [string, string]
  amount?: number
  service?: Service
  services?: Service[]
  visits?: Visit[]
  name?: string
  time?: string
  last?: string
  review?: OtturnActionReview
}
type Request = (path: string, body?: object, method?: string) => Promise<any>

export function quickReply(text: string) {
  const q = normalizeOtturn(text)
    .replace(/[¡!¿?.,]/g, " ")
    .replace(/\bq\b/g, "que")
    .trim()
    .replace(/\s+/g, " ")
  const checkIn = "(?:como andas|como estas|como va|que tal|que onda|todo bien|que contas)"
  if (new RegExp("^(?:(?:h+o+l+a+|ola+|buenas(?: tardes| noches)?|buen(?:os)? dias?)(?: otturn)?(?: " + checkIn + ")?|" + checkIn + ")$").test(q))
    return "¡Todo bien! ¿En qué te ayudo?"
  if (/^(?:muchas )?(?:gracias+|gracias che|grax|grasias)$/.test(q)) return "¡De nada! Si necesitás algo más, decime."
  if (/^(ayuda|que podes hacer|que haces|help)$/.test(q))
    return "Puedo ayudarte con turnos, servicios y consultas del panel. ¿Qué querés hacer?"
}

const cannotAttend = /\bno\s+(?:va\s+a\s+(?:poder\s+)?|(?:puede|podra|pueden)\s+)(?:venir|venr|asistir|llegar|ir)\b/

export function actionKind(text: string): Kind | undefined {
  if (otturnNonCommandReason(text) || otturnMixedCommands(text)) return
  const q = everydayOtturn(text)
  if (
    /\b(no quiero|no cancel|no cambi|no trabaj|no atiendo|no laburo|no me cancel|no se ausent|no falto|no voy a trabajar)/.test(
      q
    )
  )
    return
  if (
    /\b(no (?:vino|bino|asistio|se presento|aparecio|llego)|falto|ausent[eo]|ausencia|inasistencia|me planto)\b/.test(
      q
    )
  )
    return "absence"
  if (
    !/\b(promo|promocion|suscripcion|plan|membresia)\b/.test(q) &&
    (/\b(cancelo|canselo|canclelo|cancelar|cancela|cancelame|anula|anulame|dio de baja)\b/.test(q) ||
      (cannotAttend.test(q) && !/\b(?:yo|no se si|quizas|tal vez)\b/.test(q)))
  )
    return "cancel"
  if (/\b(?:turno|reservar|agendar|agendame|reserva|reprogramar)\b/.test(q)) return
  if (hours(q) && dateFromText(q) && /\b(de|desde) \d/.test(q)) return "hours"
  if (
    /\b(trabaj[ao]r?|trabajamos|trabjo|labur[ao]r?|atiendo|atender|abro|abrir|abrimos|jornada|mi horario|horario de trabajo)\b/.test(
      q
    )
  )
    return "hours"
  if (
    /\b(cambi\w*|modific\w*|actualiz\w*|subi\w*|baja\w*|pone\w*|deja\w*|cobra\w*|pasa a costar)\b/.test(q) &&
    (/\b(precio|presio|preico|precioo|valor)\b/.test(q) || /\d{4}|\$|\d\s*(mil|k)\b|\d\.\d{3}/.test(q))
  )
    return "price"
}

function hours(q: string): [string, string] | undefined {
  const pattern =
    /\b(\d{1,2})(?::(\d{2}))?\s*(?:hs?)?\s*(?:a|hasta|-)\s*(?:las?\s*)?(\d{1,2})(?::(\d{2}))?\b/g
  const ranges = [...q.matchAll(pattern)]
  if (ranges.length !== 1) return
  const [, h, m = "00", end, min = "00"] = ranges[0]
  if (+h > 23 || +end > 23 || +m > 59 || +min > 59) return
  const start = h.padStart(2, "0") + ":" + m
  const finish = end.padStart(2, "0") + ":" + min
  if (start < finish) return [start, finish]
}

function amountOf(text: string) {
  const amounts = text.match(/\d+(?:[.,]\d+)*\s*(?:mil\b|k\b)?/g)
  if (amounts?.length !== 1 || /%|[-+]|\b(?:mas|menos|en un)\b/.test(text)) return
  const value = amounts[0].trim()
  if (/^\d+\s*(?:mil|k)$/.test(value)) return parseInt(value, 10) * 1000
  if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(value)) return Number(value.replaceAll(".", ""))
}

function describe(visit: Visit) {
  return [
    visit.nombre + " " + (visit.apellido || ""),
    visit.fecha.split("-").reverse().join("/"),
    visit.hora,
    visit.servicio,
    visit.equipo_nombre,
  ]
    .filter(Boolean)
    .join(" · ")
}

export async function prepareAction(
  action: Action,
  text: string,
  slug: string,
  request: Request,
  now = new Date()
) {
  const q = everydayOtturn(text).trim()
  const next = { ...action }
  delete next.review
  const ask = (question: string, example: string) => {
    next.last = action.last === question ? example : question
    return { next, reply: next.last }
  }
  const reason = otturnNonCommandReason(text)
  if (reason || otturnMixedCommands(text)) {
    delete next.visits; delete next.services; delete next.service; delete next.amount
    delete next.date; delete next.time; delete next.name; delete next.range
    return ask(reason ? "No preparé ningún cambio. Decime qué querés hacer expresamente." : "Hay dos cambios distintos. Pedime uno por vez.", "Indicame un único cambio para revisar.")
  }
  const isOptionChoice = !!action.visits && bookingChoice(q) !== undefined
  if (next.kind !== "price" && !isOptionChoice && otturnAmbiguousDate(text)) {
    delete next.date; delete next.visits
    return ask("¿Qué día exacto? No quiero modificar el turno equivocado.", "Indicame la fecha, por ejemplo 24/12.")
  }
  if (["absence","cancel"].includes(next.kind) && !isOptionChoice && otturnAmbiguousTime(text)) {
    delete next.time; delete next.visits
    return ask("¿Te referís a la mañana o a la tarde?", "Indicame la hora exacta en formato de 24 horas, por ejemplo 05:00 o 17:00.")
  }
  const business = encodeURIComponent(slug)
  if (next.kind === "price") {
    const services: Service[] =
      next.services ?? (await request("/otturn/mensaje", { mensaje: "lista de servicios" })).services
    if (!services?.length) throw Error("No encontré servicios del negocio para editar.")
    const index = next.services && !/mil|k|\$/.test(q) ? bookingChoice(q) : undefined
    const matches =
      index !== undefined && services[index] ? [services[index]] : matchOtturnServices(q, services)
    if (matches.length === 1) next.service = matches[0]
    if (matches.length > 1) delete next.service
    const amount = amountOf(next.service ? q.replace(normalizeOtturn(next.service.nombre), "") : q)
    if (amount !== undefined && index === undefined) next.amount = amount
    else if (/\d/.test(q) && index === undefined) delete next.amount
    if (!next.service) {
      next.services = matches.length ? matches : services
      const list = next.services
        .slice(0, 8)
        .map((s, i) => i + 1 + ". " + s.nombre)
        .join("\n")
      return ask(
        "¿A qué servicio le cambiamos el precio?\n" + list,
        "Elegí el número o escribí el nombre del servicio.\n" + list
      )
    }
    delete next.services
    const name = next.service.nombre
    if (!next.amount || next.amount < 2500 || next.amount > 1e9)
      return ask(
        name +
          " está a $" +
          Number(next.service.precio).toLocaleString("es-AR") +
          ". ¿Cuál sería el precio final?",
        "Escribí el importe en pesos, por ejemplo «12 mil». El mínimo es $2.500."
      )
    const data = await request("/otturn/mensaje", {
      mensaje: "Cambiar precio",
      precioServicio: { id: next.service.id, value: next.amount },
    })
    if (
      data.kind !== "proposal" ||
      data.name !== name ||
      data.value !== next.amount ||
      data.field !== "precio"
    )
      throw Error("Revisá el servicio y su precio en el panel antes de volver a intentar.")
    const price = "$" + data.value.toLocaleString("es-AR")
    next.review = {
      title: name + " · $" + Number(data.previous).toLocaleString("es-AR") + " → " + price,
      path: "/otturn/confirmar",
      body: { token: data.token },
      done: name + " quedó a " + price + ".",
    }
    return { next, reply: "¿Actualizo el precio?" }
  }

  const today = dateFromText("hoy", now)!
  const monthNames =
    "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ")
  const dated = q.replace(/\b(\d{1,2}) (?:de )?([a-z]+)(?: (?:de )?(\d{4}))?\b/g, (raw, d, m, y) => {
    const month = monthNames.indexOf(m) + 1
    return month ? d + "/" + month + (y ? "/" + y : "") : raw
  })
  const dateText = dated.replace(/\bel (\d{1,2}) (?=de \d|trabajo|atiendo|laburo)/, "el día $1 ")
  const day = /\bayer\b/.test(q)
    ? new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
    : dateFromText(dateText, now)
  if (day && !(action.visits && bookingChoice(q) !== undefined)) next.date = day
  else if (/\d[/-]\d|\bdia \d/.test(dateText)) delete next.date
  if (next.kind === "hours") {
    if (day && day < today) delete next.date
    if (
      /\b(cada|todos|siempre|ayer|los|lunes a viernes)\b/.test(q) ||
      (q.match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/g)?.length ?? 0) > 1
    ) {
      delete next.date
      return ask(
        "Puedo cambiar una sola fecha. ¿Qué día puntual querés ajustar?",
        "Pasame la fecha, por ejemplo «el 23/12»."
      )
    }
    const range = hours(dated.replace(/\b\d{4}-\d\d-\d\d\b/g, ""))
    if (range) next.range = range
    else if (next.range && /^(?:mejor )?hasta (?:las? )?\d{1,2}(?::\d{2})?$/.test(q)) {
      next.range = hours(next.range[0] + " a " + q.split(" ").at(-1))
    } else if ((/\d/.test(q) && !day) || /\d\s*(?:a|hasta)\s*\d/.test(q)) delete next.range
    if (!next.date)
      return ask("¿Para qué fecha es ese horario?", "Decime el día, por ejemplo «mañana» o «el viernes».")
    if (!next.range)
      return ask(
        "¿A qué hora empezás y a qué hora terminás?",
        "Pasame un solo tramo en formato de 24 horas, por ejemplo «9:30 a 17»."
      )
    const [inicio, fin] = next.range
    const { settings } = await request("/settings/" + business)
    if (!Array.isArray(settings?.excepciones)) throw Error("No pude consultar tus horarios especiales.")
    const fecha = next.date
    const anterior = settings.excepciones.filter(
      (item: any) => (typeof item === "string" ? item : item.fecha) === fecha
    )
    const title = fecha.split("-").reverse().join("/") + " · " + inicio + " a " + fin
    next.review = {
      title,
      path: "/otturn/jornada",
      body: { fecha, inicio, fin, anterior },
      done: "Guardé el horario del negocio para el " + title + ".",
    }
    return {
      next,
      reply:
        (anterior.length ? "Esto reemplaza la excepción que ya tenías. " : "") +
        "¿Cambio el horario del negocio solo para ese día? Los turnos ya agendados se mantienen.",
    }
  }

  const absent = next.kind === "absence"
  const choice = action.visits && bookingChoice(q)
  const selected = choice !== undefined ? action.visits?.[choice] : undefined
  const time = timeFromText(q.replace(/\b(?:de |a )?las? /, "a las "))
  if (time) next.time = time
  if (!selected && choice === undefined) {
    const nameText = cannotAttend.test(dated)
      ? dated.replace(cannotAttend, " ").replace(/^\s*y\s+|\b(?:me (?:dijo|aviso)|dijo|aviso)\s+(?:que|q)\b|\bal final\b/g, " ")
      : dated
    const name = nameText
      .replace(
        /\b(no (?:se presento|vino|bino|asistio|aparecio|llego|va a venir)|dio de baja|me planto|cancel\w*|canselo|canclelo|anula\w*|ausent\w*|inasistencia|falto|marc\w*|registr\w*|quiero|cliente|clienta|turno|llamo|tengo|tuve|avisaron|aviso|dijo|muchas|gracias|podes|podrias|puedo|necesito|hacer|poner|pone|poneme|dejame|estuvo|vino|hora|horas|reserva|tenia|estaba|era|es|llama|llamaba|nombre|mi|que|hace|hola|al|su|con|otturn|se|me|un|una|el|la|las|los|de|del|a|para|por|favor|hoy|ayer|manana|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo|dia|hs?|como)\b/g,
        " "
      )
      .replace(/[^a-z ]/g, " ")
      .trim()
      .replace(/\s+/g, " ")
    if (name) {
      next.name = name
      delete next.visits
    }
  }
  if (!next.name && !next.time && !selected)
    return ask(
      "¿A nombre de quién estaba el turno?",
      "También podés ubicarlo por día y hora, por ejemplo «hoy a las 15»."
    )
  const params = new URLSearchParams({ vista: "turnos", estados: "1" })
  if (next.date) params.set("fecha", next.date)
  const agenda = await request("/agenda/" + business + "?" + params)
  const visits: Visit[] = agenda.dias.flatMap((d: any) =>
    d.turnos.map((t: Visit) => ({ ...t, fecha: d.fecha }))
  )
  const matches = visits.filter((v) => {
    if (selected && (v.id !== selected.id || v.fecha !== selected.fecha || v.hora !== selected.hora))
      return false
    if (next.date && next.date !== v.fecha) return false
    if (next.time && next.time !== v.hora) {
      // “A las 5” puede ser 05:00 o 17:00. Mostrar ambas si existen.
      const hour = Number(next.time.slice(0,2))
      const afternoon = (hour+12)+next.time.slice(2)
      if (hour === 0 || hour >= 12 || v.hora !== afternoon || /\b0\d[: ]|de la manana/.test(q)) return false
    }
    if (
      next.name &&
      !next.name.split(" ").every((word) => containsName(v.nombre + " " + (v.apellido || ""), word))
    )
      return false
    return canAnnulVisit(v, absent, now.getTime())
  })
  if (!matches.length) {
    delete next.visits
    if (selected) throw Error("Ese turno cambió. Volvé a buscarlo en la agenda.")
    return ask(
      "No encontré un turno que pueda " +
        (absent ? "marcar como ausente" : "cancelar") +
        " con esos datos. ¿Me precisás el nombre o la fecha?",
      "Probá con el nombre tal como figura en Agenda y la hora del turno."
    )
  }
  if (matches.length > 1) {
    next.visits = matches.slice(0, 8)
    const options = matches
      .slice(0, 8)
      .map((v, i) => i + 1 + ". " + describe(v))
      .join("\n")
    return ask(
      "¿Cuál de estos turnos es?\n" + options,
      "Decime el número de la opción o la hora.\n" + options
    )
  }
  const visit = matches[0]
  next.name = normalizeOtturn([visit.nombre, visit.apellido].filter(Boolean).join(" "))
  const id = encodeURIComponent(visit.id)
  const turnoEsperado = annulmentExpected(visit)
  const requiresPayment = requiresAnnulmentPayment(visit, absent)
  next.review = {
    title: describe(visit),
    path: absent ? "/admin/turnos/" + business + "/" + id + "/asistencia" : "/turnos/" + id,
    body: absent
      ? { ausente: true, completado: false, turnoEsperado }
      : { estado: "cancelado", slug, turnoEsperado },
    done: (absent ? "Registré la ausencia de " : "Cancelé el turno de ") + describe(visit) + ".",
    annulment: { visit, business: slug, absent, requiresPayment, expiresAt: now.getTime() + OTTURN_PROPOSAL_TTL },
  }
  return { next, reply: requiresPayment ? "Revisá el turno. Para confirmar, primero elegí qué importe quedó cobrado." : "¿Cancelo este turno pendiente?" }
}
