import * as React from "react"

type Medio = "efectivo" | "transferencia" | "mercadopago" | "otros"
type Movimiento = {
    id: string
    servicio: string | null
    momento: string
    centavos: number
} & ({ tipo: "servicio" } | { tipo: "sena" | "cobro"; medio: Medio })
type Caja = {
    fecha: string
    alcance: string
    cobros: Record<Medio, number>
    contabilizado_centavos: number
    movimientos: Movimiento[]
}

const medios: Record<Medio, string> = {
    efectivo: "Efectivo", transferencia: "Transferencia", mercadopago: "Mercado Pago", otros: "Otros medios",
}
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })
const money = (cents: number) => currency.format(cents / 100)
const timeZone = "America/Argentina/Buenos_Aires"
const dateLabel = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone })
const timeLabel = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", timeZone })

function detalle(movimiento: Movimiento) {
    if (movimiento.tipo === "servicio") return movimiento.centavos ? "Saldo contabilizado" : "Servicio finalizado"
    return `${movimiento.tipo === "sena" ? "Seña" : "Cobro"} · ${medios[movimiento.medio]}`
}

export function CajaDeHoy({ api, slug, token }: { api: string; slug: string; token: string }) {
    const [caja, setCaja] = React.useState<Caja | null>(null)
    const [error, setError] = React.useState("")
    const [soloSenas, setSoloSenas] = React.useState(false)

    React.useEffect(() => {
        setCaja(null)
        setError("")
        if (!slug || !token) return
        const controller = new AbortController()
        let cargando = false
        const consultar = async () => {
            if (document.hidden || cargando) return
            cargando = true
            try {
                const response = await fetch(`${api}/finanzas/${encodeURIComponent(slug)}/caja`, {
                    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal,
                })
                const data = await response.json()
                if (!response.ok || !data.success || !Array.isArray(data.movimientos)) {
                    throw new Error(data.error || "No pudimos cargar los movimientos.")
                }
                if (controller.signal.aborted) return
                setCaja(data)
                setError("")
            } catch (err) {
                if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "No pudimos cargar los movimientos.")
            } finally {
                cargando = false
            }
        }

        void consultar()
        const interval = window.setInterval(consultar, 30_000)
        document.addEventListener("visibilitychange", consultar)
        window.addEventListener("focus", consultar)
        return () => {
            controller.abort()
            window.clearInterval(interval)
            document.removeEventListener("visibilitychange", consultar)
            window.removeEventListener("focus", consultar)
        }
    }, [api, slug, token])

    const movimientos = caja?.movimientos.filter(movimiento => !soloSenas || movimiento.tipo === "sena") ?? []
    const total = movimientos.reduce((suma, movimiento) => suma + movimiento.centavos, 0)

    return <section className="fin-caja" aria-labelledby="fin-caja-title">
        <header>
            <div>
                <h2 id="fin-caja-title">Movimientos de hoy</h2>
                {caja && <p>{dateLabel.format(new Date(`${caja.fecha}T12:00:00-03:00`))} · {caja.alcance}</p>}
            </div>
            <button type="button" className="fin-caja-filtro" aria-pressed={soloSenas} onClick={() => setSoloSenas(value => !value)}>
                Solo señas
            </button>
        </header>
        {error && <p className="fin-caja-error" role="status">{error}</p>}
        {!caja && !error && slug && token && <p role="status">Cargando movimientos de hoy…</p>}
        {caja && <>
            <dl className="fin-caja-totales">
                {soloSenas ? <div><dt>Señas cobradas</dt><dd>{money(total)}</dd></div> : <>
                    {Object.entries(caja.cobros).filter(([medio, importe]) => medio !== "otros" || importe > 0).map(([medio, importe]) =>
                        <div key={medio}><dt>{medios[medio as Medio]}</dt><dd>{money(importe)}</dd></div>,
                    )}
                    <div><dt>Saldo contabilizado</dt><dd>{money(caja.contabilizado_centavos)}</dd></div>
                    <div><dt>Total de movimientos</dt><dd>{money(total)}</dd></div>
                </>}
            </dl>
            {!soloSenas && <p>Al terminar un turno, su saldo se suma automáticamente. Los cobros confirmados figuran por medio de pago.</p>}
            {movimientos.length ? <ul className="fin-caja-movimientos">
                {movimientos.map(movimiento => <li key={movimiento.id}>
                    <div><strong>{movimiento.servicio || "Servicio"}</strong><p>{detalle(movimiento)}</p></div>
                    <div><strong>{money(movimiento.centavos)}</strong><p>{timeLabel.format(new Date(movimiento.momento))}</p></div>
                </li>)}
            </ul> : <p>{soloSenas ? "Todavía no hay señas cobradas hoy." : "Todavía no hay movimientos hoy."}</p>}
        </>}
    </section>
}
