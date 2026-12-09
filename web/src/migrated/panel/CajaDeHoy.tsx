import * as React from "react"
import { confirmAction } from "../../components/confirmDeletion"

type Cobros = { efectivo: number; transferencia: number; mercadopago: number; otros: number; cantidad: number }
type Importes = { fondo_centavos: number; entradas_centavos: number; salidas_centavos: number; contado_centavos: number }
type Cierre = Importes & { esperado_centavos: number; diferencia_centavos: number; cerrado_at: string; cobros: Cobros }
type Caja = { fecha: string; alcance: string; cobros: Cobros; cierre: Cierre | null }

const fields = [
    ["fondo_centavos", "Fondo inicial"],
    ["entradas_centavos", "Otras entradas de efectivo"],
    ["salidas_centavos", "Salidas de efectivo"],
    ["contado_centavos", "Efectivo contado"],
] as const
const empty = { fondo_centavos: "", entradas_centavos: "", salidas_centavos: "", contado_centavos: "" }
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })
const money = (cents: number) => currency.format(cents / 100)
const dateLabel = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" })
const closeTime = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })

function cents(value: string) {
    if (!/^d{1,10}(?:[,.]d{1,2})?$/.test(value.trim())) return NaN
    const [pesos, centavos = ""] = value.trim().split(/[,.]/)
    return Number(pesos) * 100 + Number(centavos.padEnd(2, "0"))
}

export function CajaDeHoy({ api, slug, token }: { api: string; slug: string; token: string }) {
    const [caja, setCaja] = React.useState<Caja | null>(null)
    const [draft, setDraft] = React.useState(empty)
    const [error, setError] = React.useState("")
    const [loading, setLoading] = React.useState(false)
    const [saving, setSaving] = React.useState(false)
    const request = React.useRef<AbortController | null>(null)
    const fechaVista = React.useRef("")
    const url = `${api}/finanzas/${encodeURIComponent(slug)}/caja`
    const recargar = React.useCallback(async () => {
        if (!slug || !token) return
        request.current?.abort()
        const controller = new AbortController()
        request.current = controller
        setLoading(true)
        setError("")
        try {
            const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal })
            const data = await response.json()
            if (!response.ok || !data.success) throw new Error(data.error || "No pudimos cargar la caja.")
            if (controller.signal.aborted) return
            if (fechaVista.current !== data.fecha) setDraft(empty)
            fechaVista.current = data.fecha
            setCaja(data)
        } catch (err) {
            if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "No pudimos cargar la caja.")
        } finally {
            if (!controller.signal.aborted) setLoading(false)
        }
    }, [url, token, slug])

    React.useEffect(() => {
        setCaja(null)
        fechaVista.current = ""
        void recargar()
        return () => request.current?.abort()
    }, [recargar])

    const fondos = cents(draft.fondo_centavos || "0")
    const entradas = cents(draft.entradas_centavos || "0")
    const salidas = cents(draft.salidas_centavos || "0")
    const contado = cents(draft.contado_centavos)
    const esperado = fondos + (caja?.cobros.efectivo ?? 0) + entradas - salidas

    async function guardar(event: React.FormEvent) {
        event.preventDefault()
        if (!caja || caja.cierre || saving || loading) return
        if (![fondos, entradas, salidas, contado].every(value => Number.isSafeInteger(value) && value <= 100_000_000_000)) {
            setError("Revisá los importes e ingresá el efectivo contado.")
            return
        }
        setSaving(true)
        setError("")
        try {
            const confirmed = await confirmAction("Se guardarán los importes del día y la diferencia de efectivo.", "Cerrar caja", "¿Querés cerrar la caja de hoy?")
            if (!confirmed) return
            const response = await fetch(url, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({
                    fecha: caja.fecha, fondo_centavos: fondos, entradas_centavos: entradas,
                    salidas_centavos: salidas, contado_centavos: contado,
                }),
            })
            const data = await response.json()
            if (!response.ok || !data.success) throw new Error(data.error || "No se pudo guardar el cierre.")
            setCaja({ ...caja, cobros: data.cierre.cobros, cierre: data.cierre })
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo guardar el cierre.")
        } finally {
            setSaving(false)
        }
    }

    const cierre = caja?.cierre
    const diferencia = cierre?.diferencia_centavos ?? (contado - esperado)
    return <section className="fin-caja" aria-labelledby="fin-caja-title">
        <header>
            <div>
                <h2 id="fin-caja-title">Caja de hoy</h2>
                {caja && <p>{dateLabel.format(new Date(`${caja.fecha}T12:00:00-03:00`))} · {caja.alcance}</p>}
            </div>
            <button type="button" className="fin-caja-refresh" disabled={loading || saving} onClick={() => void recargar()}>
                {loading ? "Actualizando…" : "Actualizar"}
            </button>
        </header>
        {error && <p className="fin-caja-error" role="alert">{error}</p>}
        {!caja && loading && <p role="status">Cargando cobros de hoy…</p>}
        {caja && <>
            <dl className="fin-caja-totales">
                <div><dt>Efectivo</dt><dd>{money(caja.cobros.efectivo)}</dd></div>
                <div><dt>Transferencia</dt><dd>{money(caja.cobros.transferencia)}</dd></div>
                <div><dt>Mercado Pago</dt><dd>{money(caja.cobros.mercadopago)}</dd></div>
                {caja.cobros.otros > 0 && <div><dt>Otros medios</dt><dd>{money(caja.cobros.otros)}</dd></div>}
            </dl>
            <p>Cobros aprobados registrados en el día, aunque el turno sea para otra fecha.</p>
            {cierre ? <>
                <p className="fin-caja-estado">Caja cerrada a las {closeTime.format(new Date(cierre.cerrado_at))}</p>
                <dl className="fin-caja-totales">
                    {fields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{money(cierre[key])}</dd></div>)}
                </dl>
                <CajaBalance esperado={cierre.esperado_centavos} diferencia={diferencia} />
            </> : <form onSubmit={guardar}>
                <fieldset disabled={saving}>
                    <legend>Cierre de efectivo</legend>
                    <div className="fin-caja-inputs">{fields.map(([key, label]) => <label key={key}>
                        {label}<input inputMode="decimal" placeholder="0,00" maxLength={13}
                            required={key === "contado_centavos"} value={draft[key]}
                            onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
                    </label>)}</div>
                    <p>En entradas y salidas, cargá solo movimientos en efectivo que todavía no estén reflejados en los cobros de arriba.</p>
                    <CajaBalance esperado={esperado} diferencia={diferencia} />
                    <button className="fin-caja-close" type="submit" disabled={loading || saving}>{saving ? "Guardando…" : "Cerrar caja"}</button>
                </fieldset>
            </form>}
        </>}
    </section>
}

function CajaBalance({ esperado, diferencia }: { esperado: number; diferencia: number }) {
    return <dl className="fin-caja-balance">
        <div><dt>Efectivo esperado</dt><dd>{Number.isFinite(esperado) ? money(esperado) : "—"}</dd></div>
        <div data-diferencia={diferencia < 0 ? "faltante" : diferencia > 0 ? "sobrante" : undefined}>
            <dt>{diferencia < 0 ? "Faltante" : diferencia > 0 ? "Sobrante" : "Diferencia"}</dt>
            <dd>{Number.isFinite(diferencia) ? money(Math.abs(diferencia)) : "—"}</dd>
        </div>
    </dl>
}
