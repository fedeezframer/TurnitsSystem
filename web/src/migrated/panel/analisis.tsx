import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react"
import LoadingRunner from "../../components/LoadingRunner"
import { AgendaPanel_getSlug, AgendaPanel_getToken } from "./common"
import "./analisis.css"

type Franja = { disponible: number; ocupado: number }
type Punto = { mes: string; nuevos: number; recurrentes: number }
type Servicio = { id: string; nombre: string; costo: number | null }
type Asistencia = { id: string; nombre: string; hora: string; servicio: string | null; ausente: boolean }
type Analisis = {
    mes: string
    mesActual: string
    desde: string
    hasta: string
    ocupacion: { hora: number; dias: Franja[] }[]
    clientes: { nuevos: number; recurrentes: number; sinIdentificar: number; evolucion: Punto[] }
    servicios: { ranking: { nombre: string; cantidad: number }[]; mejor: { nombre: string; margen: number } | null }
    catalogo: Servicio[]
    resultados: { completadas: number; canceladas: number; ausentes: number; pendientes: number }
}
type RequestAnalysis = (ruta: string, options?: RequestInit) => Promise<any>

const dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
const colores = { azul: "#4e95f1", verde: "#68c478", naranja: "#f28b57" }
const mesCorto = new Intl.DateTimeFormat("es-AR", { month: "short", timeZone: "UTC" })
const mesLargo = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" })
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 })
const rangoHora = (hora: number) => {
    const inicio = String(hora).padStart(2, "0")
    return inicio + ":00–" + inicio + ":59"
}
const mesLabel = (mes: string) => mesLargo.format(new Date(mes + "-01T12:00:00Z"))
function moverMes(mes: string, cantidad: number) {
    const fecha = new Date(mes + "-01T12:00:00Z")
    fecha.setUTCMonth(fecha.getUTCMonth() + cantidad)
    return fecha.toISOString().slice(0, 7)
}
const porcentaje = (parte: number, total: number) => total ? Math.round(100 * parte / total) : 0

function Tarjeta({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children: ReactNode }) {
    return <section className="analisis-card" aria-label={titulo}>
        <h2>{titulo}</h2>
        <p className="analisis-subtitle">{subtitulo}</p>
        {children}
    </section>
}

function Ocupacion({ franjas, periodo }: { franjas: Analisis["ocupacion"]; periodo: string }) {
    return <Tarjeta titulo="Ocupación de tu agenda" subtitulo={periodo + " · Sede principal"}>
        {franjas.length ? <>
            <table className="analisis-heatmap">
                <thead><tr><th scope="col">Horario</th>{dias.map((dia, indice) =>
                    <th key={dia} scope="col" aria-label={dia}>{["L", "M", "X", "J", "V", "S", "D"][indice]}</th>)}</tr></thead>
                <tbody>{franjas.map(franja => <tr key={franja.hora}>
                    <th scope="row">{rangoHora(franja.hora)}</th>
                    {franja.dias.map((celda, dia) => {
                        const razon = porcentaje(celda.ocupado, celda.disponible)
                        if (!celda.disponible) return <td key={dias[dia]}><span title="Fuera de atención" aria-label="Fuera de atención">—</span></td>
                        const intensidad = razon === 0 ? "libre" : razon <= 35 ? "baja" : razon <= 70 ? "media" : "alta"
                        return <td key={dias[dia]}><span data-intensidad={intensidad}>{razon}%</span></td>
                    })}
                </tr>)}</tbody>
            </table>
            <p className="analisis-note">Porcentaje del horario de atención que estuvo reservado. El guion indica que no hubo atención.</p>
        </> : <p className="analisis-note">Todavía no hay franjas de atención para mostrar en este mes.</p>}
    </Tarjeta>
}

function Leyenda({ items }: { items: { nombre: string; color: string; valor?: number }[] }) {
    return <ul className="analisis-leyenda">{items.map(({ nombre, color, valor }) =>
        <li key={nombre}><i style={{ background: color }} aria-hidden="true" />{nombre}{valor !== undefined && <span>{valor}</span>}</li>)}</ul>
}

function Evolucion({ puntos }: { puntos: Punto[] }) {
    const [indice, setIndice] = useState<number>()
    const ultimo = indice === undefined ? undefined : puntos[indice]
    const maximo = Math.max(4, ...puntos.flatMap(p => [p.nuevos, p.recurrentes]))
    const paso = Math.max(1, Math.ceil(maximo / 4))
    const x = (i: number) => 47 + (i / Math.max(1, puntos.length - 1)) * 624
    const y = (v: number) => 207 - v / (paso * 4) * 184
    const mes = (item: Punto) => mesCorto.format(new Date(item.mes + "-01T12:00:00Z")).replace(".", "")
    const series = [
        { nombre: "Nuevos", color: colores.azul, clave: "nuevos" },
        { nombre: "Recurrentes", color: colores.verde, clave: "recurrentes" },
    ] as const
    return <>
        <h3>Evolución de clientes</h3>
        <p className="analisis-note">Últimos 6 meses · Clientes únicos por mes</p>
        <div className="analisis-grafico">
            <svg viewBox="0 0 692 235" role="group" aria-label="Evolución mensual de clientes">
                {[0, 1, 2, 3, 4].map(i => <g key={i} className="analisis-axis">
                    <line x1="44" x2="676" y1={y(i * paso)} y2={y(i * paso)} />
                    <text x="32" y={y(i * paso) + 4} textAnchor="end">{i * paso}</text>
                </g>)}
                {series.map(serie => <g key={serie.clave} aria-hidden="true">
                    <polyline fill="none" stroke={serie.color} strokeWidth="2" vectorEffect="non-scaling-stroke"
                        points={puntos.map((p, i) => [x(i),y(p[serie.clave])].join(",")).join(" ")} />
                    {puntos.map((p,i) => <circle key={p.mes} cx={x(i)} cy={y(p[serie.clave])} r={indice === i ? 4.5 : 3.5}
                        fill={serie.color} stroke="#f9f9f9" strokeWidth="1.5" />)}
                </g>)}
                {puntos.map((p,i) => <g className="analisis-punto" key={p.mes} tabIndex={0} role="button"
                    aria-label={mes(p) + " · " + p.nuevos + " nuevos y " + p.recurrentes + " recurrentes"}
                    onPointerEnter={() => setIndice(i)} onFocus={() => setIndice(i)} onClick={() => setIndice(i)}
                    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setIndice(i) } }}>
                    <rect x={Math.max(36, x(i) - 42)} y="14" width={i === puntos.length - 1 ? 59 : 84} height="201" fill="transparent" />
                    <text x={x(i)} y="229" textAnchor="middle">{mes(p)}</text>
                </g>)}
            </svg>
            {ultimo && indice !== undefined && <div className="analisis-tooltip" style={{ left: (indice > 3 ? .68 : .10 + indice * .13) * 100 + "%" }}>
                <strong>{mes(ultimo)}</strong><Leyenda items={series.map(serie => ({ ...serie, valor: ultimo[serie.clave] }))} />
            </div>}
        </div>
        <Leyenda items={[...series]} />
    </>
}

function Fidelizacion({ clientes, periodo }: { clientes: Analisis["clientes"]; periodo: string }) {
    const total = clientes.nuevos + clientes.recurrentes
    const recurrentes = porcentaje(clientes.recurrentes, total)
    return <Tarjeta titulo="Fidelización de clientes" subtitulo={periodo}>
        <div className="analisis-metricas">
            <div><strong>{total ? recurrentes + "%" : "—"}</strong><span>Clientes recurrentes</span></div>
            <div><strong>{total ? 100 - recurrentes + "%" : "—"}</strong><span>Clientes nuevos</span></div>
        </div>
        <p className="analisis-note">{total ? "Recurrentes son quienes ya tenían un turno anterior al inicio del período."
            : "Todavía no hay clientes identificados en este período."}
            {!!clientes.sinIdentificar && " Turnos sin cliente identificado: " + clientes.sinIdentificar + "."}</p>
        <Evolucion puntos={clientes.evolucion} />
    </Tarjeta>
}

function Costos({ catalogo, request, actualizar }: { catalogo: Servicio[]; request: RequestAnalysis; actualizar: () => void }) {
    const [id,setId] = useState("")
    const [costo,setCosto] = useState("")
    const [ocupado,setOcupado] = useState(false)
    const [mensaje,setMensaje] = useState("")
    async function guardar(event: FormEvent) {
        event.preventDefault()
        if (!id || ocupado) return
        setOcupado(true)
        setMensaje("")
        try {
            await request("/costos/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify({ costo: costo === "" ? null : Number(costo) }) })
            setMensaje("Costo guardado.")
            actualizar()
        } catch (error) {
            setMensaje(error instanceof Error ? error.message : "No pudimos guardar el costo.")
        } finally { setOcupado(false) }
    }
    if (!catalogo.length) return null
    return <details className="analisis-ajustes">
        <summary>Registrar costos por servicio</summary>
        <form className="analisis-form" onSubmit={guardar}>
            <label>Servicio<select required value={id} disabled={ocupado} onChange={event => {
                const id = event.target.value
                setId(id)
                setMensaje("")
                setCosto(String(catalogo.find(s => s.id === id)?.costo ?? ""))
            }}><option value="">Elegí un servicio</option>{catalogo.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
            <label>Costo por turno ($)<input type="number" min="0" max="9999999999.99" step="0.01" value={costo} disabled={ocupado}
                onChange={event => setCosto(event.target.value)} /></label>
            <button type="submit" disabled={ocupado || !id}>{ocupado ? "Guardando…" : "Guardar costo"}</button>
        </form>
        {mensaje && <p role="status" className="analisis-note">{mensaje}</p>}
    </details>
}

function Servicios({ analisis, request, actualizar }: { analisis: Analisis; request: RequestAnalysis; actualizar: () => void }) {
    const { ranking, mejor } = analisis.servicios
    const mayor = ranking[0]?.cantidad || 1
    return <Tarjeta titulo="Tus servicios más solicitados" subtitulo={mesLabel(analisis.mes)}>
        {ranking.length ? <ol className="analisis-servicios">{ranking.map(servicio => <li key={servicio.nombre}>
            <div><strong>{servicio.nombre}</strong><span>{servicio.cantidad} {servicio.cantidad === 1 ? "reserva" : "reservas"}</span></div>
            <div className="analisis-barra" aria-hidden="true"><span style={{ width: porcentaje(servicio.cantidad, mayor) + "%" }} /></div>
        </li>)}</ol> : <p className="analisis-note">Todavía no hay reservas con servicio en este período.</p>}
        <div className="analisis-rentabilidad"><h3>Servicio más rentable</h3>{mejor && <span className="analisis-badge">{mejor.nombre}</span>}</div>
        <p className="analisis-note">{mejor
            ? "Margen estimado de " + pesos.format(mejor.margen / 100) + " después de comisiones registradas y del costo vigente por turno. Se comparan servicios con costo cargado."
            : "Registrá el costo por turno para estimar el margen de cada servicio."}</p>
        <Costos catalogo={analisis.catalogo} request={request} actualizar={actualizar} />
    </Tarjeta>
}

function Ausencias({ desde, hasta, request, actualizar }: { desde: string; hasta: string; request: RequestAnalysis; actualizar: () => void }) {
    const [fecha,setFecha] = useState("")
    const [turnos,setTurnos] = useState<Asistencia[]>()
    const [guardando,setGuardando] = useState("")
    const [error,setError] = useState("")
    useEffect(() => {
        if (!fecha) return
        const controller = new AbortController()
        request("/asistencia?fecha=" + encodeURIComponent(fecha), { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setTurnos(data.turnos) })
            .catch(() => { if (!controller.signal.aborted) setError("No pudimos cargar los turnos de ese día.") })
        return () => controller.abort()
    }, [fecha, request])
    async function guardar(turno: Asistencia) {
        setGuardando(turno.id)
        setError("")
        try {
            await request("/asistencia/" + encodeURIComponent(turno.id), { method: "PUT", body: JSON.stringify({ ausente: !turno.ausente }) })
            setTurnos(filas => filas?.map(t => t.id === turno.id ? { ...t, ausente: !turno.ausente } : t))
            actualizar()
        } catch { setError("No pudimos registrar la asistencia.") }
        finally { setGuardando("") }
    }
    return <details className="analisis-ajustes">
        <summary>Registrar ausencias</summary>
        <div className="analisis-form"><label>Fecha<input type="date" value={fecha} min={desde} max={hasta} disabled={Boolean(guardando)}
            onChange={event => { setTurnos(undefined); setError(""); setFecha(event.target.value) }} /></label></div>
        {error && <p role="alert">{error}</p>}
        {!error && fecha && !turnos && <p className="analisis-note" role="status">Buscando turnos…</p>}
        {turnos && (turnos.length ? <ul className="analisis-asistencia">{turnos.map(t => <li key={t.id}>
            <span><strong>{t.nombre}</strong> · {t.hora}{t.servicio && " · " + t.servicio}</span>
            <button type="button" disabled={Boolean(guardando)} aria-pressed={t.ausente}
                onClick={() => void guardar(t)}>{t.ausente ? "Quitar ausencia" : "Marcar ausente"}</button>
        </li>)}</ul> : <p className="analisis-note">No hay turnos confirmados para ese día.</p>)}
    </details>
}

function EstadoReservas({ analisis, request, actualizar }: { analisis: Analisis; request: RequestAnalysis; actualizar: () => void }) {
    const { completadas, canceladas, ausentes, pendientes } = analisis.resultados
    const total = completadas + canceladas + ausentes
    const estados = [
        { nombre: "Ausentes", color: colores.naranja, valor: ausentes },
        { nombre: "Canceladas", color: colores.verde, valor: canceladas },
        { nombre: "Completadas", color: colores.azul, valor: completadas },
    ]
    let angulo = 0
    const segmentos = [estados[2], estados[1], estados[0]].filter(e => e.valor).flatMap(estado => {
        const inicio = angulo
        angulo += estado.valor / total * 360
        if (estado.valor === total) return [estado.color + " 0deg 360deg"]
        const fin = Math.max(inicio, angulo - 1.3)
        return [estado.color + " " + inicio + "deg " + fin + "deg", "#f9f9f9 " + fin + "deg " + angulo + "deg"]
    })
    return <Tarjeta titulo="Estado de tus reservas" subtitulo={mesLabel(analisis.mes)}>
        <p className="analisis-note">{total ? "Distribución de " + total + (total === 1 ? " reserva." : " reservas.") : "Todavía no hay reservas con resultado en este período."}</p>
        <div className="analisis-dona" role="img" aria-label={estados.map(e => e.valor + " " + e.nombre.toLowerCase()).join(", ")}
            style={{ background: total ? "conic-gradient(" + segmentos.join(", ") + ")" : "#eeeeee" }} />
        <Leyenda items={estados} />
        <div className="analisis-metricas analisis-tasas">
            <div><strong>{total ? porcentaje(canceladas, total) + "%" : "—"}</strong><span>Cancelaciones</span></div>
            <div><strong>{total ? porcentaje(ausentes, total) + "%" : "—"}</strong><span>Ausencias</span></div>
        </div>
        <p className="analisis-note">Completadas incluye los turnos ya transcurridos que siguen confirmados y no tienen ausencia registrada.
            {!!pendientes && " Pendientes fuera del gráfico: " + pendientes + "."}</p>
        {analisis.hasta >= analisis.desde && <Ausencias desde={analisis.desde} hasta={analisis.hasta} request={request} actualizar={actualizar} />}
    </Tarjeta>
}

export default function AnalisisPanel({ baseUrl }: { baseUrl: string }) {
    const [analisis, setAnalisis] = useState<Analisis>()
    const [error, setError] = useState("")
    const [revision, setRevision] = useState(0)
    const [mes, setMes] = useState("")
    const [cargandoMes, setCargandoMes] = useState(false)
    const actualizar = () => setRevision(numero => numero + 1)
    const request: RequestAnalysis = useCallback(async (ruta, options) => {
        const slug = AgendaPanel_getSlug()
        const token = AgendaPanel_getToken()
        const response = await fetch(baseUrl.replace(/\/+$/, "") + "/admin/analisis/" + encodeURIComponent(slug) + ruta, {
            ...options, cache: "no-store",
            headers: { Authorization: "Bearer " + token, ...(options?.body && { "Content-Type": "application/json" }) },
        })
        const data = await response.json().catch(() => null)
        if (!response.ok || !data) throw Error(data?.error || "No pudimos cargar el análisis.")
        return data
    }, [baseUrl])
    useEffect(() => {
        const controller = new AbortController()
        setError("")
        setCargandoMes(true)
        const parametros = mes ? "?" + new URLSearchParams({ mes }) : ""
        request("/resumen" + parametros, { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) setAnalisis(data)
        }).catch(() => {
            if (!controller.signal.aborted) setError("No pudimos cargar el análisis.")
        }).finally(() => { if (!controller.signal.aborted) setCargandoMes(false) })
        return () => controller.abort()
    }, [request, revision, mes])
    return <div className="turnits-analisis">
        {error && <p role="alert">{error} <button type="button" onClick={actualizar}>Reintentar</button></p>}
        {analisis ? <>
            <div className="analisis-periodo" role="group" aria-label="Mes de análisis" aria-busy={cargandoMes}>
                <button type="button" aria-label="Mes anterior" disabled={cargandoMes || analisis.mes === "0001-01"} onClick={() => setMes(moverMes(analisis.mes, -1))}>‹</button>
                <strong aria-live="polite">{mesLabel(analisis.mes)}</strong>
                <button type="button" aria-label="Mes siguiente" disabled={cargandoMes || analisis.mes >= analisis.mesActual} onClick={() => setMes(moverMes(analisis.mes, 1))}>›</button>
            </div>
            <Ocupacion franjas={analisis.ocupacion} periodo={mesLabel(analisis.mes)} />
            <Fidelizacion clientes={analisis.clientes} periodo={mesLabel(analisis.mes)} />
            <Servicios key={"servicios-" + analisis.mes} analisis={analisis} request={request} actualizar={actualizar} />
            <EstadoReservas key={"estado-" + analisis.mes} analisis={analisis} request={request} actualizar={actualizar} />
        </> : !error && <LoadingRunner card />}
    </div>
}
