import { useEffect, useState } from "react"
import LoadingRunner from "../../components/LoadingRunner"
import { AgendaPanel_getSlug, AgendaPanel_getToken } from "./common"
import "./analisis.css"

type Franja = { disponible: number; ocupado: number }
type Analisis = {
    dias: { fecha: string; franjas: Franja[] }[]
    retorno: { elegibles: number; volvieron: number; sinIdentificar: number }
}

const diaCorto = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric" })
const porcentaje = (franja: Franja) => Math.round(100 * franja.ocupado / franja.disponible)
const horaLabel = (hora: number) => String(hora).padStart(2, "0") + ":00"

export default function AnalisisPanel({ baseUrl }: { baseUrl: string }) {
    const [analisis, setAnalisis] = useState<Analisis>()
    const [error, setError] = useState("")
    const [seleccion, setSeleccion] = useState<{ dia: number; hora: number }>()
    useEffect(() => {
        const controller = new AbortController()
        const slug = AgendaPanel_getSlug()
        const token = AgendaPanel_getToken()
        setError("")
        setAnalisis(undefined)
        setSeleccion(undefined)
        fetch(baseUrl.replace(/\/+$/, "") + "/admin/analisis/" + encodeURIComponent(slug), {
            headers: { Authorization: "Bearer " + token },
            signal: controller.signal,
            cache: "no-store",
        }).then(async response => {
            if (!response.ok) throw Error()
            const data = await response.json()
            if (!controller.signal.aborted) setAnalisis(data)
        }).catch(() => {
            if (!controller.signal.aborted) setError("No pudimos cargar el análisis. Volvé a abrir esta sección para reintentar.")
        })
        return () => controller.abort()
    }, [baseUrl])

    if (error) return <p role="alert">{error}</p>
    if (!analisis) return <LoadingRunner card />

    const horas = Array.from({ length: 24 }, (_, hora) => hora)
        .filter(hora => analisis.dias.some(dia => dia.franjas[hora].disponible))
    const detalle = seleccion && analisis.dias[seleccion.dia]?.franjas[seleccion.hora]
    const { elegibles, volvieron, sinIdentificar } = analisis.retorno

    return <div className="turnits-analisis">
        <section>
            <h2>Mapa de ocupación</h2>
            <p>Sede principal · Próximos 7 días. Porcentaje de cada franja en el que hay al menos un turno confirmado o pendiente.</p>
            {horas.length ? <div className="turnits-analisis-grid">
                <table>
                    <thead><tr><th scope="col">Hora</th>{analisis.dias.map(dia =>
                        <th key={dia.fecha} scope="col">{diaCorto.format(new Date(dia.fecha + "T12:00:00"))}</th>)}</tr></thead>
                    <tbody>{horas.map(hora => <tr key={hora}>
                        <th scope="row">{horaLabel(hora)}</th>
                        {analisis.dias.map((dia, indice) => {
                            const franja = dia.franjas[hora]
                            return <td key={dia.fecha}>{franja.disponible ? <button type="button"
                                style={{ backgroundColor: "rgba(27, 107, 26, " + (0.08 + porcentaje(franja) / 450) + ")" }}
                                aria-pressed={seleccion?.dia === indice && seleccion?.hora === hora}
                                onClick={() => setSeleccion({ dia: indice, hora })}>{porcentaje(franja)}%</button> :
                                <span aria-label="Fuera de atención">—</span>}</td>
                        })}
                    </tr>)}</tbody>
                </table>
            </div> : <p>Configurá tus horarios de atención para ver la ocupación.</p>}
            <p aria-live="polite">{detalle && seleccion ? horaLabel(seleccion.hora) + " · " + detalle.ocupado +
                " de " + detalle.disponible + " minutos ocupados." : "Tocá una franja para ver el detalle."}</p>
        </section>
        <section>
            <h2>Retorno de clientes</h2>
            <p>Últimos 90 días. Cuenta turnos confirmados de días anteriores, agrupados por correo, teléfono o cuenta.</p>
            {elegibles ? <p><strong>{Math.round(100 * volvieron / elegibles)}%</strong> volvió dentro de 30 días
                ({volvieron} de {elegibles} clientes con 30 días de seguimiento).</p> :
                <p>Todavía no hay clientes identificados con 30 días de seguimiento en este período.</p>}
            {!!sinIdentificar && <p>Turnos sin contacto o cuenta asociada: {sinIdentificar}.</p>}
        </section>
    </div>
}
