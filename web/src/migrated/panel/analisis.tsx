import { lazy, Suspense, useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react"
import LoadingRunner from "../../components/LoadingRunner"
import { appConfig } from "../../config"
import { AgendaPanel_getSlug, AgendaPanel_getToken } from "./common"
import { VisualPanels, type VisualSummary } from "./VisualAnalysis"
import type { AssistantSummary } from "./BusinessReview"
import "./analisis.css"

const BusinessReview = lazy(() => import("./BusinessReview"))

type Franja = { disponible: number; ocupado: number }
type Punto = { fecha: string; nuevos: number; recurrentes: number }
type Analisis = VisualSummary & {
    mes: string
    mesActual: string
    desde: string
    hasta: string
    cobrosRegistrados?: number
    ocupacion: { hora: number; dias: Franja[] }[]
    clientes: { nuevos: number; recurrentes: number; sinIdentificar: number; evolucion: Punto[]; evolucionDiaria?: Punto[] }
    servicios: { ranking: { nombre: string; cantidad: number }[]; mejor: { nombre: string; margen: number } | null; porHora?: { nombre: string; margen: number } | null; conCostos?: number; turnos?: number }
    resultados: { completadas: number; canceladas: number; ausentes: number; pendientes: number }
}
type RequestAnalysis = (ruta: string, options?: RequestInit) => Promise<any>

const dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
const colores = { azul: "#4e95f1", verde: "#68c478", naranja: "#f28b57" }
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
    return <Tarjeta titulo="Ocupación de tu agenda" subtitulo={periodo}>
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
            <p className="analisis-note">Por cada día de la semana, minutos reservados sobre los minutos disponibles de las fechas transcurridas del mes, en todas las sedes. Los pendientes y ausentes quedan fuera.</p>
        </> : <p className="analisis-note">Todavía no hay franjas de atención para mostrar en este mes.</p>}
    </Tarjeta>
}

function Leyenda({ items }: { items: { nombre: string; color: string; valor?: number }[] }) {
    return <ul className="analisis-leyenda">{items.map(({ nombre, color, valor }) =>
        <li key={nombre}><i style={{ background: color }} aria-hidden="true" />{nombre}{valor !== undefined && <span>{valor}</span>}</li>)}</ul>
}

function Evolucion({ puntos, diaria }: { puntos: Punto[]; diaria: boolean }) {
    const [indice, setIndice] = useState<number>()
    const ultimo = indice === undefined ? undefined : puntos[indice]
    const maximo = Math.max(4, ...puntos.flatMap(p => [p.nuevos, p.recurrentes]))
    const paso = Math.max(1, Math.ceil(maximo / 4))
    const x = (i: number) => puntos.length === 1 ? 346 : 66 + i / (puntos.length - 1) * 560
    const y = (v: number) => 207 - v / (paso * 4) * 184
    const dia = (i: number) => Number(puntos[i].fecha.slice(8, 10))
    const etiqueta = (i: number) => diaria ? "Día " + dia(i) : "Sem " + (i + 1)
    const ultimoIndice = puntos.length - 1
    const mostrarMarca = (i: number) => !diaria || i === 0 || i === ultimoIndice || (i % 7 === 0 && ultimoIndice - i >= 3)
    const anchoCelda = 560 / Math.max(1, puntos.length - 1)
    const series = [
        { nombre: "Nuevos", color: colores.azul, clave: "nuevos" },
        { nombre: "Recurrentes", color: colores.verde, clave: "recurrentes" },
    ] as const
    return <>
        <h3>Evolución de clientes</h3>
        <div className="analisis-grafico">
            <svg viewBox="0 0 692 235" role="group" aria-label={diaria ? "Evolución diaria de clientes" : "Evolución semanal de clientes"}>
                {[0, 1, 2, 3, 4].map(i => <g key={i} className="analisis-axis">
                    <line x1="44" x2="676" y1={y(i * paso)} y2={y(i * paso)} />
                    <text x="32" y={y(i * paso) + 4} textAnchor="end">{i * paso}</text>
                </g>)}
                {series.map(serie => <g key={serie.clave} aria-hidden="true">
                    <polyline fill="none" stroke={serie.color} strokeWidth="2" vectorEffect="non-scaling-stroke"
                        points={puntos.map((p, i) => [x(i),y(p[serie.clave])].join(",")).join(" ")} />
                    {puntos.map((p,i) => <circle key={p.fecha} cx={x(i)} cy={y(p[serie.clave])} r={indice === i ? 4.5 : diaria ? 2.5 : 3.5}
                        fill={serie.color} stroke="#f9f9f9" strokeWidth="1.5" />)}
                </g>)}
                {puntos.map((p,i) => <g className="analisis-punto" key={p.fecha} tabIndex={0} role="button"
                    aria-label={etiqueta(i) + " · " + p.nuevos + " nuevos y " + p.recurrentes + " recurrentes"}
                    onPointerEnter={() => setIndice(i)} onFocus={() => setIndice(i)} onClick={() => setIndice(i)}
                    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setIndice(i) } }}>
                    <rect x={Math.max(34, x(i) - anchoCelda / 2)} y="14" width={Math.min(anchoCelda, 676 - Math.max(34, x(i) - anchoCelda / 2))} height="201" fill="transparent" />
                    {mostrarMarca(i) && <text x={x(i)} y="229" textAnchor="middle">{diaria ? dia(i) : etiqueta(i)}</text>}
                </g>)}
            </svg>
            {ultimo && indice !== undefined && <div className="analisis-tooltip" style={{ "--analisis-tooltip-anchor": (100 * x(indice) / 692) + "%" } as CSSProperties}>
                <strong>{etiqueta(indice)}</strong><Leyenda items={series.map(serie => ({ ...serie, valor: ultimo[serie.clave] }))} />
            </div>}
        </div>
        <Leyenda items={[...series]} />
    </>
}

function Fidelizacion({ clientes, periodo }: { clientes: Analisis["clientes"]; periodo: string }) {
    const puntos = clientes.evolucionDiaria ?? clientes.evolucion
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
        {puntos.length > 0 && <Evolucion puntos={puntos} diaria={clientes.evolucionDiaria !== undefined} />}
    </Tarjeta>
}

function Servicios({ analisis }: { analisis: Analisis }) {
    const { ranking, mejor, porHora, conCostos, turnos } = analisis.servicios
    const mayor = ranking[0]?.cantidad || 1
    return <Tarjeta titulo="Tus servicios más realizados" subtitulo={mesLabel(analisis.mes)}>
        {ranking.length ? <ol className="analisis-servicios">{ranking.map(servicio => <li key={servicio.nombre}>
            <div><strong>{servicio.nombre}</strong><span>{servicio.cantidad} {servicio.cantidad === 1 ? "reserva" : "reservas"}</span></div>
            <div className="analisis-barra" aria-hidden="true"><span style={{ width: porcentaje(servicio.cantidad, mayor) + "%" }} /></div>
        </li>)}</ol> : <p className="analisis-note">Todavía no hay reservas con servicio en este período.</p>}
        <div className="analisis-rentabilidad"><h3>Mayor margen total</h3>{mejor && <span className="analisis-badge">{mejor.nombre}</span>}</div>
        <p className="analisis-note">{mejor
            ? "Margen estimado de " + pesos.format(mejor.margen / 100) + " después de comisiones registradas y del costo vigente por turno. Se comparan servicios con costo cargado."
            : "Cargá el costo por turno desde Servicios para ver el margen estimado."}</p>
        {porHora && <p className="analisis-note">Mayor margen por hora: <strong>{porHora.nombre} · {pesos.format(porHora.margen / 100)}</strong></p>}
        {turnos !== undefined && conCostos !== undefined && conCostos < turnos && <p className="analisis-note">Margen calculado con costos de {conCostos} de {turnos} turnos atendidos.</p>}
    </Tarjeta>
}

function EstadoReservas({ analisis }: { analisis: Analisis }) {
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
            <div><strong>{completadas + ausentes ? porcentaje(ausentes, completadas + ausentes) + "%" : "—"}</strong><span>Ausencias</span></div>
        </div>
        <p className="analisis-note">Completadas incluye los turnos ya transcurridos que siguen confirmados y no tienen ausencia registrada.
            {!!pendientes && " Pendientes fuera del gráfico: " + pendientes + "."}</p>
    </Tarjeta>
}

export default function AnalisisPanel({ baseUrl }: { baseUrl: string }) {
    const [analisis, setAnalisis] = useState<Analisis>()
    const [error, setError] = useState("")
    const [revision, setRevision] = useState(0)
    const [mes, setMes] = useState("")
    const [resumen, setResumen] = useState<AssistantSummary | null>(null)
    const [cargandoMes, setCargandoMes] = useState(false)
    const actualizar = useCallback(() => setRevision(numero => numero + 1), [])
    useEffect(() => {
        window.addEventListener("turno_actualizado", actualizar)
        return () => window.removeEventListener("turno_actualizado", actualizar)
    }, [actualizar])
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
    useEffect(() => {
        if (!appConfig.staging) return
        const controller = new AbortController()
        const slug = AgendaPanel_getSlug()
        const token = AgendaPanel_getToken()
        if (!slug || !token) return
        fetch(baseUrl.replace(/\/+$/, "") + "/admin-stats/" + encodeURIComponent(slug), {
            headers: { Authorization: "Bearer " + token }, signal: controller.signal, cache: "no-store",
        }).then(async response => {
            if (!response.ok) throw new Error()
            const data = await response.json()
            if (!controller.signal.aborted) setResumen(data.resumenAsistente ?? null)
        }).catch(() => { if (!controller.signal.aborted) setResumen(null) })
        return () => controller.abort()
    }, [baseUrl, revision])
    return <div className="turnits-analisis">
        {error && <p role="alert">{error} <button type="button" onClick={actualizar}>Reintentar</button></p>}
        {analisis ? <>
            <div className="analisis-periodo" role="group" aria-label="Mes de análisis" aria-busy={cargandoMes}>
                <button type="button" aria-label="Mes anterior" disabled={cargandoMes || analisis.mes === "0001-01"} onClick={() => setMes(moverMes(analisis.mes, -1))}>‹</button>
                <strong aria-live="polite">{mesLabel(analisis.mes)}</strong>
                <button type="button" aria-label="Mes siguiente" disabled={cargandoMes || analisis.mes >= analisis.mesActual} onClick={() => setMes(moverMes(analisis.mes, 1))}>›</button>
            </div>
            {appConfig.staging && analisis.ocupacionDiaria ? <>
                {analisis.cobrosRegistrados !== undefined && (
                    <section className="visual-analysis__income" aria-label="Cobros registrados">
                        <h2>Cobros registrados</h2>
                        <strong>{pesos.format(analisis.cobrosRegistrados)}</strong>
                    </section>
                )}
                {analisis.mes === analisis.mesActual && resumen && (
                    <Suspense fallback={null}><BusinessReview summary={resumen} /></Suspense>
                )}
                <VisualPanels key={analisis.mes} summary={analisis} />
                <details className="visual-analysis__details">
                    <summary>Resultados de las reservas</summary>
                    <EstadoReservas analisis={analisis} />
                </details>
            </> : <>
                <Ocupacion franjas={analisis.ocupacion} periodo={mesLabel(analisis.mes)} />
                <Fidelizacion key={analisis.mes} clientes={analisis.clientes} periodo={mesLabel(analisis.mes)} />
                <Servicios analisis={analisis} />
                <EstadoReservas analisis={analisis} />
            </>}
        </> : !error && <LoadingRunner card />}
    </div>
}
