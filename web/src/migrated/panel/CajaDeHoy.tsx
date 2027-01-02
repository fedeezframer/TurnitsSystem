import * as React from "react"
import { medioCobroEtiqueta, medioCobroVisible, medioLocalPreferido, pagoPresentacion } from "./finance-display"

type Tipo = "sena" | "otro" | "total" | "sin_cobro"
type Turno = {
    id: string
    hora: string
    servicio: string | null
    cliente: string
    estado: string
    importe: number
    cobrado_centavos?: number
    medio_cobro?: string | null
    metodo_pago?: string | null
    computado_centavos?: number
    cobro_estimado?: boolean
    estado_cobro?: Tipo | null
    saldo_pendiente_centavos?: number
    finalizado: boolean
    ausente?: boolean
    precio: number
    pago_registrado: number
    pago_verificado: number
    sena_sugerida: number
    ajuste: { tipo: Tipo; centavos: number; pagos?: unknown[] } | null
}
type Actividad = { fecha: string; alcance: string; actividad: Turno[]; cobros?: Record<"efectivo" | "transferencia" | "mercadopago" | "otros", number> }

const medios = { efectivo: "Efectivo", transferencia: "Transferencia", mercadopago: "Mercado Pago", otros: "Otros" } as const

const opciones: Record<Tipo, string> = {
    total: "Pago completo", sena: "Seña", otro: "Otro importe", sin_cobro: "Sin pago",
}
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })
const money = (cents: number) => currency.format(cents / 100)
const fechaLabel = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" })
const editable = (turno: Turno) => !turno.ausente && ["confirmado", "completado"].includes(turno.estado)

function cobroDeTurno(turno: Turno) {
    return pagoPresentacion({ total: turno.precio, recibido: turno.importe, computado: turno.computado_centavos,
        estado: turno.estado_cobro ?? turno.ajuste?.tipo, estimado: turno.cobro_estimado,
        finalizado: turno.finalizado && ["confirmado", "completado"].includes(turno.estado),
        anulado: turno.ausente || ["cancelado", "no_asistio"].includes(turno.estado) })
}

function estado(turno: Turno) {
    if (turno.estado === "pendiente") return "Pendiente de confirmación"
    const pago = cobroDeTurno(turno)
    if (turno.estado === "cancelado") return "Cancelado · " + pago.etiqueta
    if (turno.ausente || turno.estado === "no_asistio") return "No asistió · " + pago.etiqueta
    if (turno.importe > 0 || turno.ajuste || turno.estado_cobro || turno.finalizado || pago.porDefecto) return pago.etiqueta
    return "Confirmado"
}

function importeCentavos(valor: string) {
    if (!/^\d{1,10}([,.]\d{1,2})?$/.test(valor.trim())) return NaN
    const [entero, decimales = ""] = valor.trim().split(/[,.]/)
    return Number(entero) * 100 + Number(decimales.padEnd(2, "0"))
}

export function CajaDeHoy({ api, slug, token, onChange }: {
    api: string; slug: string; token: string; onChange: (silencioso?: boolean) => Promise<void>
}) {
    const [data, setData] = React.useState<Actividad | null>(null)
    const [error, setError] = React.useState("")
    const [abierto, setAbierto] = React.useState("")
    const [tipo, setTipo] = React.useState<Tipo>("sin_cobro")
    const [sena, setSena] = React.useState("")
    const [medio, setMedio] = React.useState("transferencia")
    const [guardando, setGuardando] = React.useState(false)
    const [mensaje, setMensaje] = React.useState("")
    const [errorAjuste, setErrorAjuste] = React.useState("")
    const revision = React.useRef(0)
    const guardadoEnCurso = React.useRef(false)
    const actualizarResumen = React.useRef(onChange)
    actualizarResumen.current = onChange
    const url = `${api}/finanzas/${encodeURIComponent(slug)}/caja`

    React.useEffect(() => {
        setData(null)
        setError("")
        setAbierto("")
        setMensaje("")
        if (!slug || !token) return
        const controller = new AbortController()
        let cargando = false
        let pendiente = false
        let actividadAnterior = ""
        const consultar = async () => {
            if (document.hidden || controller.signal.aborted) return
            if (cargando) { pendiente = true; return }
            cargando = true
            const version = revision.current
            try {
                const response = await fetch(url + "/actividad", {
                    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal,
                })
                const json = await response.json()
                if (!response.ok || !json.success || !Array.isArray(json.actividad)) {
                    throw new Error(json.error || "No pudimos cargar la actividad.")
                }
                if (controller.signal.aborted || version !== revision.current) return
                const actividad = json as Actividad
                const firma = JSON.stringify([actividad.fecha, actividad.cobros, actividad.actividad.map(turno => [turno.id, turno.estado, turno.importe, turno.computado_centavos, turno.estado_cobro, turno.cobro_estimado, turno.medio_cobro])])
                if (actividadAnterior && firma !== actividadAnterior) void actualizarResumen.current(true)
                actividadAnterior = firma
                setData(actividad)
                setError("")
            } catch (err) {
                if (!controller.signal.aborted && version === revision.current) {
                    setError(err instanceof Error ? err.message : "No pudimos cargar la actividad.")
                }
            } finally {
                cargando = false
                if (pendiente && !controller.signal.aborted) { pendiente = false; void consultar() }
            }
        }
        void consultar()
        const interval = window.setInterval(consultar, 30_000)
        document.addEventListener("visibilitychange", consultar)
        window.addEventListener("focus", consultar)
        window.addEventListener("turno_actualizado", consultar)
        return () => {
            controller.abort()
            window.clearInterval(interval)
            document.removeEventListener("visibilitychange", consultar)
            window.removeEventListener("focus", consultar)
            window.removeEventListener("turno_actualizado", consultar)
        }
    }, [url, slug, token])

    const turnoAbierto = data?.actividad.find(turno => turno.id === abierto)
    const pagoAbierto = turnoAbierto ? cobroDeTurno(turnoAbierto) : null
    React.useEffect(() => {
        if (!pagoAbierto || guardadoEnCurso.current) return
        setTipo(pagoAbierto.tipo as Tipo)
        if (pagoAbierto.tipo === "sena" || pagoAbierto.tipo === "otro") setSena(String(pagoAbierto.importe / 100).replace(".", ","))
    }, [abierto, pagoAbierto?.tipo, pagoAbierto?.importe])

    function abrir(turno: Turno) {
        if (abierto === turno.id) {
            setAbierto("")
            return
        }
        setAbierto(turno.id)
        const pago = cobroDeTurno(turno)
        setTipo(pago.tipo as Tipo)
        setMedio(medioLocalPreferido(turno))
        const importe = pago.tipo === "sena" || pago.tipo === "otro" ? pago.importe : turno.sena_sugerida
        setSena(importe ? String(importe / 100).replace(".", ",") : "")
        setMensaje("")
        setErrorAjuste("")
    }

    function señaValida(turno: Turno, importe: number) {
        return importe > 0 && importe < turno.precio && importe >= turno.pago_verificado
    }

    function cambiarTipo(turno: Turno, elegido: Tipo) {
        setTipo(elegido)
        setMensaje("")
        setErrorAjuste("")
        if (elegido === "sena" || elegido === "otro") {
            const importe = turno.importe > 0 && turno.importe < turno.precio ? turno.importe : elegido === "sena" ? turno.sena_sugerida : 0
            setSena(importe ? String(importe / 100).replace(".", ",") : "")
        } else void guardar(turno, elegido)
    }

    function guardarParcial(turno: Turno, valor: string) {
        const importe = importeCentavos(valor)
        if (!señaValida(turno, importe)) {
            setErrorAjuste("Ingresá un importe válido que cubra el pago confirmado y sea menor que el precio.")
            return
        }
        void guardar(turno, tipo === "otro" ? "otro" : "sena", importe)
    }

    async function guardar(turno: Turno, elegido: Tipo, centavos?: number) {
        if (guardadoEnCurso.current) return
        const estadoGuardado = turno.estado_cobro ?? turno.ajuste?.tipo
        if (!turno.cobro_estimado && elegido === estadoGuardado &&
            (!["sena", "otro"].includes(elegido) || centavos === turno.importe)) return
        guardadoEnCurso.current = true
        setGuardando(true)
        setErrorAjuste("")
        setMensaje("")
        try {
            const monto = elegido === "total" ? turno.precio : elegido === "sin_cobro" ? 0 : centavos
            const response = await fetch(`${url}/${encodeURIComponent(turno.id)}`, {
                method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ editar_estado: true, tipo: elegido, centavos: monto, medio }),
            })
            const json = await response.json()
            if (!response.ok || !json.success) throw new Error(json.error || "No pudimos registrar el cobro.")
            revision.current++
            setData(actual => actual && ({
                ...actual, actividad: actual.actividad.map(item => item.id === turno.id ? json.turno : item),
            }))
            setMensaje("Cobro actualizado.")
            window.dispatchEvent(new Event("turno_actualizado"))
        } catch (err) {
            if (elegido !== "sena" && elegido !== "otro") setTipo(cobroDeTurno(turno).tipo as Tipo)
            setErrorAjuste(err instanceof Error ? err.message : "No pudimos registrar el cobro.")
        } finally {
            guardadoEnCurso.current = false
            setGuardando(false)
        }
    }

    return <section className="fin-caja" aria-labelledby="fin-caja-title">
        <header>
            <div>
                <h2 id="fin-caja-title">Actividad de hoy</h2>
                {data && <p>{fechaLabel.format(new Date(`${data.fecha}T12:00:00-03:00`))} · {data.alcance}</p>}
            </div>
            {data && <div className="fin-caja-total"><p>Cobros de hoy</p><strong>{money(data.cobros ? Object.keys(medios).reduce((total, medio) => total + data.cobros![medio as keyof typeof medios], 0) : data.actividad.reduce((total, turno) => total + turno.importe, 0))}</strong></div>}
        </header>
        {data?.cobros && <dl className="fin-caja-medios">{Object.entries(medios).map(([medio, nombre]) =>
            <div key={medio}><dt>{nombre}</dt><dd>{money(data.cobros![medio as keyof typeof medios])}</dd></div>)}</dl>}
        {error && <p className="fin-caja-error" role="status">{error}</p>}
        {mensaje && <p role="status">{mensaje}</p>}
        {!data && !error && slug && token && <p role="status">Cargando actividad…</p>}
        {data && (data.actividad.length ? <ul className="fin-caja-turnos" aria-label="Turnos de hoy">
            {data.actividad.map(turno => { const pago = cobroDeTurno(turno); return <li key={turno.id}>
                <button type="button" className="fin-caja-turno" aria-expanded={abierto === turno.id}
                    disabled={guardando} onClick={() => abrir(turno)}>
                    <span className="fin-caja-hora">{turno.hora?.slice(0, 5) || "—"}</span>
                    <span className="fin-caja-turno-info"><strong>{turno.servicio || "Turno"}</strong>
                        <small>{[turno.cliente, estado(turno)].filter(Boolean).join(" · ")}</small></span>
                    {turno.importe > 0 && <strong className="fin-caja-importe">{money(turno.importe)}</strong>}
                    <span className="fin-caja-chevron" aria-hidden="true" />
                </button>
                <div className="fin-caja-desplegable" aria-hidden={abierto !== turno.id} data-abierto={abierto === turno.id}>
                    <div className="fin-caja-recorte">
                        <div className="fin-caja-detalle">
                            <p>Total <strong>{money(turno.precio)}</strong> · Recibido <strong>{money(turno.importe)}</strong>
                                {turno.estado !== "cancelado" && !turno.ausente && !pago.porDefecto && <> · Saldo pendiente <strong>{money(pago.saldo)}</strong></>}
                                {turno.pago_verificado > 0 && <> · Mercado Pago confirmó <strong>{money(turno.pago_verificado)}</strong></>}</p>
                            {medioCobroVisible(turno) && <p>{pago.porDefecto ? "Medio de pago estimado" : "Medio de pago"}: <strong>{medioCobroEtiqueta(turno)}</strong></p>}
                            {pago.porDefecto && <small>Pago completo por defecto. El importe estimado todavía no figura contabilizado en Caja.</small>}
                            {editable(turno) && <form className="fin-caja-editor" onSubmit={event => {
                                event.preventDefault()
                                if (tipo === "sena" || tipo === "otro") guardarParcial(turno, sena)
                            }}>
                                <label>Medio del cobro o ajuste
                                    <select value={medio} onChange={event => setMedio(event.target.value)} disabled={guardando || abierto !== turno.id}>
                                        <option value="otros">Sin especificar</option>
                                        <option value="efectivo">Efectivo</option>
                                        <option value="transferencia">Transferencia</option>
                                    </select>
                                </label>
                                <label>Cobro registrado
                                    <select value={tipo} disabled={guardando || abierto !== turno.id} onChange={event => cambiarTipo(turno, event.target.value as Tipo)}>
                                        {(Object.keys(opciones) as Tipo[]).map(value => <option key={value} value={value} disabled={
                                            (value === "sin_cobro" && turno.pago_verificado > 0) ||
                                            ((value === "sena" || value === "otro") && turno.precio <= turno.pago_verificado) ||
                                            (value === "total" && turno.precio < turno.pago_verificado)
                                        }>{value === "total" && pago.porDefecto ? pago.etiqueta : value === "sin_cobro" && turno.finalizado ? "Sin pago (fiado)" : opciones[value]}</option>)}
                                    </select>
                                </label>
                                {(tipo === "sena" || tipo === "otro") && <label>{tipo === "sena" ? "Importe de la seña" : "Importe recibido"}
                                    <input type="text" inputMode="decimal" placeholder="0,00" value={sena} maxLength={13}
                                        disabled={guardando || abierto !== turno.id}
                                        onChange={event => { setSena(event.target.value); setErrorAjuste(""); setMensaje("") }}
                                        onBlur={event => {
                                            if (!(event.relatedTarget instanceof HTMLSelectElement) && sena.trim()) guardarParcial(turno, sena)
                                        }}
                                        />
                                    <small>El importe se guarda al salir del campo.</small>
                                </label>}
                                {errorAjuste && abierto === turno.id && <p role="alert" className="fin-caja-error">{errorAjuste}</p>}
                            </form>}
                        </div>
                    </div>
                </div>
            </li>})}
        </ul> : <p className="fin-caja-vacio">Todavía no hay turnos para hoy.</p>)}
    </section>
}
