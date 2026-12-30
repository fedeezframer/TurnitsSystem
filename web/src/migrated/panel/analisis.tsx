import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react"
import LoadingRunner from "../../components/LoadingRunner"
import { AgendaPanel_getSlug, AgendaPanel_getToken } from "./common"
import "./analisis.css"

type Franja = { disponible: number; ocupado: number }
type Punto = { fecha: string; nuevos: number; recurrentes: number }
type Analisis = {
    mes: string; mesActual: string; desde: string; hasta: string
    ocupacion: { hora: number; dias: Franja[] }[]
    clientes: { nuevos: number; recurrentes: number; sinIdentificar: number; evolucion: Punto[]; evolucionDiaria?: Punto[] }
    servicios: { ranking: { nombre: string; cantidad: number }[]; mejor: { nombre: string; margen: number } | null; porHora?: { nombre: string; margen: number } | null; conCostos?: number; turnos?: number }
    resultados: { completadas: number; canceladas: number; ausentes: number; pendientes: number }
}
type RequestAnalysis = (ruta: string, options?: RequestInit) => Promise<any>
type Segmento = { nombre: string; color: string; valor: number }

const dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
const colores = { verde: "#536b5a", azul: "#a5b0b3", naranja: "#c2b49b", rojo: "#b29d99" }
const mesLargo = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" })
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 })
const numero = (valor: number) => valor.toLocaleString("es-AR")
const rangoHora = (hora: number) => String(hora).padStart(2, "0") + ":00–" + String(hora).padStart(2, "0") + ":59"
const mesLabel = (mes: string) => mesLargo.format(new Date(mes + "-01T12:00:00Z"))
const fechaCorta = (fecha: string) => fecha.split("-").reverse().join("/")
function moverMes(mes: string, cantidad: number) {
    const fecha = new Date(mes + "-01T12:00:00Z")
    fecha.setUTCMonth(fecha.getUTCMonth() + cantidad)
    return fecha.toISOString().slice(0, 7)
}
const porcentaje = (parte: number, total: number) => total ? Math.round(100 * parte / total) : 0
const fraccion = (parte: number, total: number) => total ? Math.max(0, Math.min(100, 100 * parte / total)) : 0
const minutos = (valor: number) => numero(valor) + " min"

function Chevron({ siguiente = false }: { siguiente?: boolean }) {
    return <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={siguiente ? "m8 5 5 5-5 5" : "m12 5-5 5 5 5"} /></svg>
}
function Icon({ tipo }: { tipo: "agenda" | "clientes" | "servicios" | "reservas" }) {
    const formas = {
        agenda: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2" /></>,
        clientes: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5" /></>,
        servicios: <><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" /></>,
        reservas: <><rect x="5" y="3.5" width="14" height="17" rx="3" /><path d="m9 12 2 2 4-4M9 7h6" /></>,
    }
    return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{formas[tipo]}</svg>
}

function Tarjeta({ titulo, subtitulo, tipo, children, clase = "" }: { titulo: string; subtitulo: string; tipo: "agenda" | "clientes" | "servicios" | "reservas"; children: ReactNode; clase?: string }) {
    return <section className={"analisis-card " + clase} aria-label={titulo}>
        <header className="analisis-card-header"><div><h2>{titulo}</h2><p className="analisis-subtitle">{subtitulo}</p></div><span className="analisis-card-icon"><Icon tipo={tipo} /></span></header>
        {children}
    </section>
}

function Anillo({ segmentos, valor, etiqueta, mini = false }: { segmentos: Segmento[]; valor?: string; etiqueta?: string; mini?: boolean }) {
    const total = segmentos.reduce((s, segmento) => s + Math.max(0, segmento.valor), 0)
    let cursor = 0
    const colores = segmentos.filter(s => s.valor > 0).map(s => {
        const desde = cursor
        cursor += s.valor / total * 360
        return s.color + " " + desde + "deg " + cursor + "deg"
    })
    const style = { "--anillo-fill": total ? "conic-gradient(" + colores.join(",") + ")" : "var(--an-track)" } as CSSProperties
    return <div className={"analisis-anillo" + (mini ? " analisis-anillo-mini" : "")} style={style}
        {...(mini ? { "aria-hidden": true } : { role: "img", "aria-label": segmentos.map(s => numero(s.valor) + " " + s.nombre.toLowerCase()).join(", ") })}>
        <span className="analisis-anillo-centro">{!mini && <><strong>{valor}</strong><small>{etiqueta}</small></>}</span>
    </div>
}
function LecturaDelMes({ datos }: { datos: Analisis }) {
    const { completadas, ausentes, canceladas, pendientes } = datos.resultados
    const { nuevos, recurrentes } = datos.clientes
    const identificados = nuevos + recurrentes, resultados = completadas + ausentes + canceladas
    const { disponible, ocupado } = resumenOcupacion(datos.ocupacion)
    return <section className="lectura-mes" aria-label="Resumen del mes">
        <div className="analisis-kpi analisis-kpi-protagonista"><div className="analisis-kpi-text"><span>Tiempo reservado</span><strong>{disponible ? porcentaje(ocupado, disponible) + "%" : "—"}</strong>
            <small>{disponible ? minutos(ocupado) + " de " + minutos(disponible) + " disponibles" : "Sin horarios disponibles para calcularlo"}</small></div>
            <Anillo mini segmentos={[{ nombre: "Reservado", color: colores.verde, valor: ocupado }, { nombre: "Libre", color: "#e4e8e3", valor: Math.max(0, disponible - ocupado) }]} /></div>
        <div className="analisis-kpi"><div className="analisis-kpi-text"><span>Clientes que volvieron</span><strong>{identificados ? numero(recurrentes) + " de " + numero(identificados) : "—"}</strong>
            <small>{identificados ? porcentaje(recurrentes, identificados) + "% de los clientes identificados" : "Sin clientes identificados"}</small></div>
            <div className="analisis-kpi-barras" aria-hidden="true"><i style={{ height: fraccion(nuevos, Math.max(nuevos, recurrentes)) + "%" }} /><i style={{ height: fraccion(recurrentes, Math.max(nuevos, recurrentes)) + "%" }} /></div></div>
        <div className="analisis-kpi"><div className="analisis-kpi-text"><span>Reservas completadas</span><strong>{resultados ? numero(completadas) + " de " + numero(resultados) : "—"}</strong>
            <small>{resultados ? porcentaje(completadas, resultados) + "% con resultado completado" : "Todavía sin resultados"} · {numero(pendientes)} {pendientes === 1 ? "pendiente de horario transcurrido" : "pendientes de horarios transcurridos"}</small></div>
            <Anillo mini segmentos={[{ nombre: "Completadas", color: colores.verde, valor: completadas }, { nombre: "Canceladas", color: colores.rojo, valor: canceladas }, { nombre: "Ausentes", color: colores.naranja, valor: ausentes }]} /></div>
    </section>
}

function resumenOcupacion(franjas: Analisis["ocupacion"]) {
    return franjas.flatMap(franja => franja.dias).reduce((tot, celda) => ({
        disponible: tot.disponible + (celda.disponible > 0 ? celda.disponible : 0),
        ocupado: tot.ocupado + (celda.disponible > 0 ? celda.ocupado : 0),
    }), { disponible: 0, ocupado: 0 })
}
function Ocupacion({ franjas, periodo }: { franjas: Analisis["ocupacion"]; periodo: string }) {
    const [seleccion, setSeleccion] = useState<string>()
    const celdas = useMemo(() => franjas.flatMap(franja => franja.dias.map((celda, dia) => ({ ...celda, dia, hora: franja.hora, id: franja.hora + "-" + dia })).filter(celda => celda.disponible > 0)), [franjas])
    const mejor = [...celdas].sort((a, b) => b.ocupado / b.disponible - a.ocupado / a.disponible || b.ocupado - a.ocupado)[0]
    const activa = celdas.find(c => c.id === seleccion) ?? mejor
    const tabla = useRef<HTMLTableElement>(null)
    const total = resumenOcupacion(franjas)
    return <Tarjeta titulo="Ocupación de tu agenda" tipo="agenda" subtitulo={periodo} clase="analisis-ocupacion">
        {celdas.length ? <>
            <div className="analisis-ocupacion-resumen">
                <div><span>Capacidad utilizada</span><strong>{porcentaje(total.ocupado, total.disponible)}%</strong><small>{minutos(total.ocupado)} reservados · {minutos(total.disponible)} disponibles</small></div>
                {mejor && mejor.ocupado > 0 && <div className="analisis-destacado"><span>Franja más ocupada</span><strong>{dias[mejor.dia]} · {String(mejor.hora).padStart(2, "0")}:00</strong><small>{porcentaje(mejor.ocupado, mejor.disponible)}% de ocupación</small></div>}
            </div>
            <div className="analisis-heatmap-wrap">
                <table className="analisis-heatmap" ref={tabla}>
                    <thead><tr><th scope="col">Horario</th>{dias.map((dia, indice) => <th key={dia} scope="col" aria-label={dia}>{["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"][indice]}</th>)}</tr></thead>
                    <tbody>{franjas.map(franja => <tr key={franja.hora}><th scope="row">{rangoHora(franja.hora)}</th>
                        {franja.dias.map((celda, dia) => {
                            const razon = porcentaje(celda.ocupado, celda.disponible)
                            if (!celda.disponible) return <td key={dias[dia]}><span className="analisis-fuera" title="Fuera de atención" aria-label="Fuera de atención">—</span></td>
                            const id = franja.hora + "-" + dia
                            const intensidad = razon === 0 ? "libre" : razon <= 35 ? "baja" : razon <= 70 ? "media" : "alta"
                            const label = dias[dia] + " " + rangoHora(franja.hora) + ": " + razon + "%; " + minutos(celda.ocupado) + " de " + minutos(celda.disponible)
                            return <td key={dias[dia]}><button type="button" data-cell={id} data-intensidad={intensidad} aria-label={label}
                                aria-pressed={activa?.id === id} tabIndex={activa?.id === id ? 0 : -1} title={label}
                                onClick={() => setSeleccion(id)} onFocus={() => setSeleccion(id)}
                                onKeyDown={event => {
                                    const movimientos: Record<string, [number, number]> = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }
                                    const delta = movimientos[event.key]
                                    if (!delta) return
                                    event.preventDefault()
                                    let pos = franjas.findIndex(f => f.hora === franja.hora) + delta[0], d = dia + delta[1]
                                    while (pos >= 0 && pos < franjas.length && d >= 0 && d < 7) {
                                        const siguiente = tabla.current?.querySelector<HTMLButtonElement>('[data-cell="' + franjas[pos].hora + '-' + d + '"]')
                                        if (siguiente) { siguiente.focus(); break }
                                        pos += delta[0]; d += delta[1]
                                    }
                                }}>{razon}%</button></td>
                        })}</tr>)}</tbody>
                </table>
            </div>
            {franjas.length > 12 && <p className="analisis-scroll-hint">Deslizá en el mapa para ver todas las franjas.</p>}
            <div className="analisis-heat-legend" aria-label="Escala de ocupación"><span>Menor</span>{["libre", "baja", "media", "alta"].map(n => <i key={n} data-intensidad={n} />)}<span>Mayor</span><span className="analisis-heat-off">— Fuera de atención</span></div>
            {activa && <div className="analisis-cell-detail" aria-live="polite"><div><span>{dias[activa.dia]} · {rangoHora(activa.hora)}</span><strong>{minutos(activa.ocupado)} <small>de {minutos(activa.disponible)}</small></strong></div><b>{porcentaje(activa.ocupado, activa.disponible)}%</b></div>}
            <p className="analisis-note">Por cada día de la semana, minutos reservados sobre los disponibles de las fechas transcurridas, en todas las sedes. Los pendientes y ausentes quedan fuera.</p>
        </> : <Vacio texto="Todavía no hay franjas de atención para mostrar en este mes." />}
    </Tarjeta>
}
function Vacio({ texto }: { texto: string }) {
    return <div className="analisis-vacio"><span aria-hidden="true"><svg viewBox="0 0 64 44" fill="none"><rect x="3" y="24" width="13" height="17" rx="3" /><rect x="25" y="13" width="13" height="28" rx="3" /><rect x="47" y="3" width="13" height="38" rx="3" /></svg></span><p>{texto}</p></div>
}
function Leyenda({ items, total }: { items: Segmento[]; total?: number }) {
    return <ul className="analisis-leyenda">{items.map(({ nombre, color, valor }) =>
        <li key={nombre}><i style={{ background: color }} aria-hidden="true" /><span>{nombre}{total !== undefined && total > 0 && <small>{porcentaje(valor, total)}%</small>}</span><b>{numero(valor)}</b></li>)}</ul>
}

function Evolucion({ puntos, diaria }: { puntos: Punto[]; diaria: boolean }) {
    const [indice, setIndice] = useState<number>()
    const [ancho, setAncho] = useState(550)
    const wrap = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null)
    const id = useId().replace(/:/g, "")
    useEffect(() => {
        const node = wrap.current
        if (!node) return
        const observer = new ResizeObserver(([entry]) => setAncho(Math.max(260, Math.round(entry.contentRect.width))))
        observer.observe(node)
        return () => observer.disconnect()
    }, [])
    const anchoSvg = Math.max(260, ancho), alto = anchoSvg < 450 ? 210 : 242
    const margen = { izquierda: 31, derecha: 14, arriba: 15, abajo: 29 }
    const plotW = anchoSvg - margen.izquierda - margen.derecha, plotH = alto - margen.arriba - margen.abajo
    const fondo = alto - margen.abajo
    const maximo = Math.max(4, ...puntos.flatMap(p => [p.nuevos, p.recurrentes]))
    const paso = Math.max(1, Math.ceil(maximo / 4))
    const x = (i: number) => puntos.length === 1 ? margen.izquierda + plotW / 2 : margen.izquierda + i / (puntos.length - 1) * plotW
    const y = (v: number) => fondo - v / (paso * 4) * plotH
    const dia = (i: number) => Number(puntos[i].fecha.slice(8, 10))
    const etiqueta = (i: number) => diaria ? "Día " + dia(i) : "Semana " + (i + 1)
    const ultimoIndice = puntos.length - 1
    const mostrarMarca = (i: number) => !diaria || i === 0 || i === ultimoIndice || (i % 7 === 0 && ultimoIndice - i >= 3)
    const anchoCelda = plotW / Math.max(1, puntos.length - 1)
    const series = [
        { nombre: "Nuevos", color: "var(--an-series-blue)", clave: "nuevos" },
        { nombre: "Recurrentes", color: "var(--an-series-green)", clave: "recurrentes" },
    ] as const
    const seleccionado = indice === undefined ? undefined : puntos[indice]
    return <div className="analisis-evolucion">
        <div className="analisis-evolucion-header"><div><h3>Evolución de clientes</h3><p>Clientes distintos por {diaria ? "día" : "semana"}</p></div><div className="analisis-series">{series.map(s => <span key={s.clave}><i style={{ background: s.color }} />{s.nombre}</span>)}</div></div>
        <div ref={wrap} className="analisis-grafico">
            <svg ref={svg} viewBox={`0 0 ${anchoSvg} ${alto}`} role="group" aria-label={diaria ? "Evolución diaria de clientes" : "Evolución semanal de clientes"}>
                <defs>{series.map(s => <linearGradient key={s.clave} id={id + s.clave} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={s.color} stopOpacity=".28" /><stop offset="100%" stopColor={s.color} stopOpacity=".015" /></linearGradient>)}</defs>
                {[0, 1, 2, 3, 4].map(i => <g key={i} className="analisis-axis"><line x1={margen.izquierda} x2={anchoSvg - margen.derecha} y1={y(i * paso)} y2={y(i * paso)} /><text x={margen.izquierda - 8} y={y(i * paso) + 3.5} textAnchor="end">{i * paso}</text></g>)}
                {series.map(s => {
                    const linea = puntos.map((p, i) => x(i) + "," + y(p[s.clave])).join(" ")
                    return <g key={s.clave} aria-hidden="true">
                        {puntos.length > 1 && <polygon points={x(0) + "," + fondo + " " + linea + " " + x(ultimoIndice) + "," + fondo} fill={"url(#" + id + s.clave + ")"} />}
                        <polyline points={linea} fill="none" stroke={s.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" className="analisis-linea" />
                        {puntos.map((p, i) => <circle key={p.fecha} cx={x(i)} cy={y(p[s.clave])} r={indice === i ? 5 : diaria ? 2 : 3.3} fill={s.color} stroke="var(--an-card)" strokeWidth="1.6" />)}
                    </g>
                })}
                {seleccionado && indice !== undefined && <line x1={x(indice)} x2={x(indice)} y1={margen.arriba} y2={fondo} className="analisis-guia" />}
                {puntos.map((p, i) => {
                    const left = Math.max(margen.izquierda - 8, x(i) - anchoCelda / 2)
                    return <g className="analisis-punto" key={p.fecha} data-punto={i} tabIndex={(indice ?? 0) === i ? 0 : -1} role="button"
                        aria-label={etiqueta(i) + " · " + p.nuevos + " nuevos y " + p.recurrentes + " recurrentes"}
                        onPointerEnter={event => { if (event.pointerType === "mouse") setIndice(i) }} onFocus={() => setIndice(i)} onClick={() => setIndice(i)}
                        onKeyDown={event => {
                            const next = event.key === "ArrowRight" ? Math.min(ultimoIndice, i + 1) : event.key === "ArrowLeft" ? Math.max(0, i - 1) : event.key === "Home" ? 0 : event.key === "End" ? ultimoIndice : -1
                            if (next >= 0) { event.preventDefault(); setIndice(next); svg.current?.querySelector<SVGGElement>('[data-punto="' + next + '"]')?.focus() }
                            else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setIndice(i) }
                        }}>
                        <rect x={left} y={margen.arriba - 2} width={Math.min(anchoCelda, anchoSvg - 4 - left)} height={plotH + 4} fill="transparent" />
                        {mostrarMarca(i) && <text x={x(i)} y={alto - 9} textAnchor="middle">{diaria ? dia(i) : "Sem " + (i + 1)}</text>}
                    </g>
                })}
            </svg>
        </div>
        <div className="analisis-chart-detail" aria-live="polite">{seleccionado && indice !== undefined ?
            <><strong>{etiqueta(indice)}</strong><span><i style={{ background: "var(--an-series-blue)" }} />{numero(seleccionado.nuevos)} nuevos</span><span><i style={{ background: "var(--an-series-green)" }} />{numero(seleccionado.recurrentes)} recurrentes</span></> :
            <span>Seleccioná un punto del gráfico para ver el detalle.</span>}</div>
    </div>
}
function Fidelizacion({ clientes, periodo }: { clientes: Analisis["clientes"]; periodo: string }) {
    const puntos = clientes.evolucionDiaria ?? clientes.evolucion
    const total = clientes.nuevos + clientes.recurrentes
    const segmentos = [{ nombre: "Recurrentes", color: colores.verde, valor: clientes.recurrentes }, { nombre: "Nuevos", color: colores.azul, valor: clientes.nuevos }]
    return <Tarjeta titulo="Fidelización de clientes" tipo="clientes" subtitulo={periodo} clase="analisis-fidelizacion">
        <div className="analisis-figura"><Anillo segmentos={segmentos} valor={total ? porcentaje(clientes.recurrentes, total) + "%" : "—"} etiqueta="Recurrentes" />
            <div className="analisis-figura-text"><span>Clientes identificados</span><strong>{numero(total)}</strong><Leyenda items={segmentos} total={total} /></div></div>
        {puntos.length > 0 && <Evolucion puntos={puntos} diaria={clientes.evolucionDiaria !== undefined} />}
        <p className="analisis-note">{total ? "Recurrentes son quienes ya tenían un turno anterior al inicio del período." : "Todavía no hay clientes identificados en este período."}{!!clientes.sinIdentificar && " Turnos sin cliente identificado: " + numero(clientes.sinIdentificar) + "."}</p>
    </Tarjeta>
}

function Servicios({ analisis }: { analisis: Analisis }) {
    const { ranking, mejor, porHora, conCostos, turnos } = analisis.servicios
    const mayor = Math.max(1, ...ranking.map(s => s.cantidad))
    const costosIncompletos = !mejor && (conCostos ?? 0) > 0
    return <Tarjeta titulo="Tus servicios más realizados" tipo="servicios" subtitulo={mesLabel(analisis.mes)} clase="analisis-servicios-card">
        {ranking.length ? <ol className="analisis-servicios">{ranking.map((servicio, index) => <li key={servicio.nombre}>
            <span className="analisis-rank">{String(index + 1).padStart(2, "0")}</span><div className="analisis-ranking-body">
            <div><strong>{servicio.nombre}</strong><b>{numero(servicio.cantidad)} <small>{servicio.cantidad === 1 ? "reserva" : "reservas"}</small></b></div>
            <div className="analisis-barra" aria-hidden="true"><span style={{ width: fraccion(servicio.cantidad, mayor) + "%" }} /></div></div>
        </li>)}</ol> : <Vacio texto="Todavía no hay reservas con servicio en este período." />}
        <div className="analisis-rentabilidad"><h3>Rentabilidad de servicios</h3><div className="analisis-margenes">
            <div><span>Mayor margen total</span>{mejor ? <><b>{mejor.nombre}</b><strong className={mejor.margen < 0 ? "analisis-negativo" : ""}>{pesos.format(mejor.margen / 100)}</strong></> : <small>{costosIncompletos ? "Faltan datos de cobro" : "Sin costos cargados"}</small>}</div>
            <div><span>Mayor margen por hora</span>{porHora ? <><b>{porHora.nombre}</b><strong className={porHora.margen < 0 ? "analisis-negativo" : ""}>{pesos.format(porHora.margen / 100)}</strong></> : <small>No disponible</small>}</div>
        </div>
        <p className="analisis-note">{mejor ? "Margen estimado después de comisiones registradas y costo vigente por turno. Se comparan servicios con costo cargado." : costosIncompletos ? "Hay costos cargados, pero faltan datos de comisiones de los turnos para estimar el margen." : "Cargá el costo por turno desde Servicios para ver el margen estimado."}{turnos !== undefined && conCostos !== undefined && conCostos < turnos && " Costos de " + numero(conCostos) + " de " + numero(turnos) + " turnos atendidos."}</p>
        </div>
    </Tarjeta>
}
function EstadoReservas({ analisis }: { analisis: Analisis }) {
    const { completadas, canceladas, ausentes, pendientes } = analisis.resultados
    const total = completadas + canceladas + ausentes
    const estados = [{ nombre: "Completadas", color: colores.verde, valor: completadas }, { nombre: "Canceladas", color: colores.rojo, valor: canceladas }, { nombre: "Ausentes", color: colores.naranja, valor: ausentes }]
    return <Tarjeta titulo="Estado de tus reservas" tipo="reservas" subtitulo={mesLabel(analisis.mes)} clase="analisis-estados">
        <div className="analisis-figura"><Anillo segmentos={estados} valor={total ? porcentaje(completadas, total) + "%" : "—"} etiqueta="Completadas" />
            <div className="analisis-figura-text"><span>Reservas con resultado</span><strong>{numero(total)}</strong><Leyenda items={estados} total={total} /></div></div>
        <div className="analisis-tasas"><div><span>Cancelaciones</span><strong>{total ? porcentaje(canceladas, total) + "%" : "—"}</strong><small>De las reservas con resultado</small></div>
            <div><span>Ausencias</span><strong>{completadas + ausentes ? porcentaje(ausentes, completadas + ausentes) + "%" : "—"}</strong><small>Sin las cancelaciones</small></div></div>
        {pendientes > 0 && <div className="analisis-pendientes"><span>Reservas pendientes de horarios transcurridos, fuera del gráfico</span><b>{numero(pendientes)}</b></div>}
        <p className="analisis-note">{total ? "Los turnos confirmados que ya terminaron cuentan como completados si no se marcó una ausencia." : "Todavía no hay reservas con resultado en este período."} Las cancelaciones se calculan sobre todas las reservas con resultado; las ausencias excluyen las canceladas. Los horarios futuros no cuentan en este resumen.</p>
    </Tarjeta>
}
export default function AnalisisPanel({ baseUrl }: { baseUrl: string }) {
    const [analisis, setAnalisis] = useState<Analisis>()
    const [error, setError] = useState("")
    const [revision, setRevision] = useState(0)
    const [mes, setMes] = useState("")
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
            const mesValido = (value: unknown) => typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
            if (!mesValido(data.mes) || !mesValido(data.mesActual) || !Array.isArray(data.ocupacion) ||
                !Array.isArray(data.clientes?.evolucion) || !Array.isArray(data.servicios?.ranking) ||
                !data.resultados) throw Error("El análisis no está disponible.")
            if (!controller.signal.aborted) setAnalisis(data)
        }).catch(() => {
            if (!controller.signal.aborted) setError("No pudimos actualizar el análisis. Si hay datos visibles, corresponden al último mes cargado.")
        }).finally(() => { if (!controller.signal.aborted) setCargandoMes(false) })
        return () => controller.abort()
    }, [request, revision, mes])
    return <div className="turnits-analisis">
        {error && <div className="analisis-error" role="alert"><span>{error}</span><button type="button" onClick={actualizar}>Reintentar</button></div>}
        {analisis ? <>
            <div className="analisis-toolbar">
                <span>{analisis.desde && analisis.hasta ? "Del " + fechaCorta(analisis.desde) + " al " + fechaCorta(analisis.hasta) : "Período del análisis"}</span>
                <div className="analisis-periodo" role="group" aria-label="Mes de análisis" aria-busy={cargandoMes}>
                    {analisis.mes !== analisis.mesActual && <button className="analisis-mes-actual" type="button" disabled={cargandoMes} onClick={() => setMes(analisis.mesActual)}>Mes actual</button>}
                    <button type="button" aria-label="Mes anterior" disabled={cargandoMes || analisis.mes === "0001-01"} onClick={() => setMes(moverMes(analisis.mes, -1))}><Chevron /></button>
                    <strong aria-live="polite">{mesLabel(analisis.mes)}</strong>
                    <button type="button" aria-label="Mes siguiente" disabled={cargandoMes || analisis.mes >= analisis.mesActual} onClick={() => setMes(moverMes(analisis.mes, 1))}><Chevron siguiente /></button>
                </div>
            </div>
            {cargandoMes && <div role="status" className="analisis-actualizando">Actualizando el período…</div>}
            <div className="analisis-content" aria-busy={cargandoMes}>
                <LecturaDelMes datos={analisis} />
                <div className="analisis-grid analisis-grid-top">
                    <Ocupacion key={"ocupacion-" + analisis.mes} franjas={analisis.ocupacion} periodo={mesLabel(analisis.mes)} />
                    <Fidelizacion key={analisis.mes} clientes={analisis.clientes} periodo={mesLabel(analisis.mes)} />
                </div>
                <div className="analisis-grid analisis-grid-bottom">
                    <Servicios analisis={analisis} />
                    <EstadoReservas analisis={analisis} />
                </div>
            </div>
        </> : !error && <LoadingRunner card label="Cargando análisis…" />}
    </div>
}
