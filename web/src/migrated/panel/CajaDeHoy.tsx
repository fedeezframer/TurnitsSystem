import * as React from "react"

type Tipo = "automatico" | "sena" | "total" | "sin_cobro"
type Turno = {
    id: string
    hora: string
    servicio: string | null
    cliente: string
    estado: string
    importe: number
    computado_centavos?: number
    saldo_pendiente_centavos?: number
    finalizado: boolean
    ausente?: boolean
    precio: number
    pago_registrado: number
    pago_verificado: number
    sena_sugerida: number
    ajuste: { tipo: Exclude<Tipo, "automatico"> | "otro"; centavos: number; pagos?: unknown[] } | null
}
type Actividad = { fecha: string; alcance: string; actividad: Turno[]; cobros?: Record<"efectivo" | "transferencia" | "mercadopago" | "otros", number> }

const medios = { efectivo: "Efectivo", transferencia: "Transferencia", mercadopago: "Mercado Pago", otros: "Otros" } as const

const opciones: Record<Tipo, string> = {
    automatico: "Usar pago confirmado", sena: "Solo seña (pago parcial)", total: "Cobré el total", sin_cobro: "Todavía no cobré",
}
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })
const money = (cents: number) => currency.format(cents / 100)
const fechaLabel = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" })
const editable = (turno: Turno) => !turno.ausente && ["confirmado", "completado"].includes(turno.estado)

function estado(turno: Turno) {
    if (turno.estado === "cancelado") return "Cancelado"
    if (turno.estado === "pendiente") return "Pendiente de confirmación"
    if (turno.ausente) return "No asistió"
    if (turno.precio > 0 && (turno.computado_centavos ?? turno.importe) >= turno.precio) return "Pago completo"
    if (turno.ajuste?.pagos?.length) return "Cobro registrado en Agenda"
    if (turno.ajuste) return turno.ajuste.tipo === "otro" ? "Pago parcial" : opciones[turno.ajuste.tipo]
    if (turno.estado === "no_asistio") return "No asistió"
    if (turno.finalizado) return "Finalizado"
    if (turno.pago_registrado) return turno.sena_sugerida ? "Seña registrada" : "Pago registrado"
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
    const [tipo, setTipo] = React.useState<Tipo>("automatico")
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
        let actividadAnterior = ""
        const consultar = async () => {
            if (document.hidden || cargando) return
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
                const firma = JSON.stringify([actividad.fecha, actividad.cobros, actividad.actividad.map(turno => [turno.id, turno.estado, turno.importe, turno.computado_centavos])])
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

    function abrir(turno: Turno) {
        if (abierto === turno.id) {
            setAbierto("")
            return
        }
        setAbierto(turno.id)
        setTipo(turno.ajuste?.tipo === "otro" ? "sena" : turno.ajuste?.tipo ?? "automatico")
        setMedio("transferencia")
        const importe = turno.ajuste?.tipo === "sena" || turno.ajuste?.tipo === "otro" ? turno.ajuste.centavos : turno.sena_sugerida
        setSena(importe ? String(importe / 100).replace(".", ",") : "")
        setMensaje("")
        setErrorAjuste("")
    }

    function señaValida(turno: Turno, importe: number) {
        return importe > 0 && importe < turno.precio && importe >= turno.pago_verificado
    }

    const guardadoAutomatico = (turno: Turno) => turno.finalizado || turno.estado === "completado"

    function cambiarTipo(turno: Turno, elegido: Tipo) {
        setTipo(elegido)
        setMensaje("")
        setErrorAjuste("")
        if (guardadoAutomatico(turno) && elegido !== "sena") void guardar(turno, elegido)
    }

    function guardarSeña(turno: Turno, valor: string) {
        const importe = importeCentavos(valor)
        if (!señaValida(turno, importe)) {
            setErrorAjuste("Ingresá una seña válida que cubra el pago confirmado y sea menor que el precio.")
            return
        }
        void guardar(turno, "sena", importe)
    }

    async function guardar(turno: Turno, elegido: Tipo, centavos?: number) {
        if (guardadoEnCurso.current) return
        if (elegido === (turno.ajuste?.tipo ?? "automatico") &&
            (elegido !== "sena" || centavos === turno.ajuste?.centavos)) return
        guardadoEnCurso.current = true
        setGuardando(true)
        setErrorAjuste("")
        setMensaje("")
        try {
            const monto = elegido === "automatico" ? turno.pago_registrado : centavos
            const tipoRegistro = elegido === "automatico"
                ? !monto ? "sin_cobro" : monto === turno.precio ? "total" : "otro"
                : elegido
            const response = await fetch(`${url}/${encodeURIComponent(turno.id)}`, {
                method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ editar_estado: true, tipo: tipoRegistro, centavos: monto, medio }),
            })
            const json = await response.json()
            if (!response.ok || !json.success) throw new Error(json.error || "No pudimos registrar el cobro.")
            revision.current++
            setData(actual => actual && ({
                ...actual, actividad: actual.actividad.map(item => item.id === turno.id ? json.turno : item),
            }))
            setMensaje("Cobro actualizado.")
            window.dispatchEvent(new Event("turno_actualizado"))
            void onChange(true)
        } catch (err) {
            if (guardadoAutomatico(turno) && elegido !== "sena") {
                setTipo(turno.ajuste?.tipo === "otro" ? "sena" : turno.ajuste?.tipo ?? "automatico")
            }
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
            {data.actividad.map(turno => <li key={turno.id}>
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
                                {turno.estado !== "cancelado" && !turno.ausente && <> · Saldo pendiente <strong>{money(turno.saldo_pendiente_centavos ?? Math.max(0, turno.precio - turno.importe))}</strong></>}
                                {turno.pago_verificado > 0 && <> · Mercado Pago confirmó <strong>{money(turno.pago_verificado)}</strong></>}</p>
                            {editable(turno) && <form className="fin-caja-editor" onSubmit={event => {
                                event.preventDefault()
                                if (tipo === "sena") guardarSeña(turno, sena)
                                else if (!guardadoAutomatico(turno)) void guardar(turno, tipo)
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
                                            (value === "sena" && turno.precio <= turno.pago_verificado) ||
                                            (value === "total" && turno.precio < turno.pago_verificado)
                                        }>{opciones[value]}</option>)}
                                    </select>
                                </label>
                                {tipo === "sena" && <label>Importe de la seña
                                    <input type="text" inputMode="decimal" placeholder="0,00" value={sena} maxLength={13}
                                        disabled={guardando || abierto !== turno.id}
                                        onChange={event => { setSena(event.target.value); setErrorAjuste(""); setMensaje("") }}
                                        onBlur={event => {
                                            if (guardadoAutomatico(turno) && !(event.relatedTarget instanceof HTMLSelectElement) && sena.trim()) guardarSeña(turno, sena)
                                        }}
                                        />
                                    <small>{guardadoAutomatico(turno) ? "La seña se guarda al salir del campo." : "Ingresá el total recibido hasta ahora."}</small>
                                </label>}
                                {tipo === "automatico" && <p>Se contabiliza únicamente el pago confirmado.</p>}
                                {!guardadoAutomatico(turno) && <button type="submit" className="svc-create-button" disabled={guardando || abierto !== turno.id}>Guardar cobro</button>}
                                {errorAjuste && abierto === turno.id && <p role="alert" className="fin-caja-error">{errorAjuste}</p>}
                                {guardando && abierto === turno.id && <p role="status">Guardando…</p>}
                            </form>}
                        </div>
                    </div>
                </div>
            </li>)}
        </ul> : <p className="fin-caja-vacio">Todavía no hay turnos para hoy.</p>)}
    </section>
}
