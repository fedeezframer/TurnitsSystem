import { useState } from "react"
import { Link, useSearchParams } from "react-router"
import { appConfig } from "../config"
import { NavGlyph } from "../migrated/panel/navigation"
import { business, clients, dateLabel, demoBookings, formatMoney, getPeriod, services, team, type DemoBooking } from "./PanelLab.data"
import "./PanelLab.css"

const panelPath = "/panel-lab/turnits"
const sections = [
  { id: "inicio", label: "Inicio", title: "Vista general" },
  { id: "agenda", label: "Agenda", title: "Agenda" },
  { id: "servicios", label: "Servicios", title: "Servicios" },
  { id: "clientes", label: "Clientes", title: "Clientes" },
  { id: "equipo", label: "Equipo", title: "Equipo" },
  { id: "finanzas", label: "Finanzas", title: "Finanzas" },
] as const

function sectionPath(id: typeof sections[number]["id"]) {
  return id === "inicio" ? panelPath : `${panelPath}?vista=${id}`
}

function PeriodFilter({ days, onChange }: { days: number; onChange: (days: number) => void }) {
  return <div className="dl-period" role="group" aria-label="Período de estadísticas">
    {[[1, "Hoy"], [7, "7 días"], [30, "30 días"]].map(([value, label]) => (
      <button type="button" key={value} aria-pressed={days === value} onClick={() => onChange(Number(value))}>{label}</button>
    ))}
  </div>
}

function Income({ report }: { report: ReturnType<typeof getPeriod> }) {
  const max = Math.max(...report.bars.map(bar => bar.income))
  return <section className="dl-card dl-income" aria-labelledby="dl-income-title">
    <div className="dl-card-heading"><h2 id="dl-income-title">Ingresos estimados</h2><span>ARS</span></div>
    <p className="dl-income-total">{formatMoney(report.income)}</p>
    <ol className="dl-chart" aria-label="Ingresos estimados por fecha">
      {report.bars.map(bar => <li key={bar.label}>
        <div className="dl-bar-track" title={formatMoney(bar.income)}><span style={{ height: `${bar.income / max * 100}%` }} /><span className="dl-sr-only">{formatMoney(bar.income)}</span></div>
        <span>{bar.label}</span>
      </li>)}
    </ol>
  </section>
}

function BookingList({ bookings, onConfirm }: { bookings: DemoBooking[]; onConfirm?: (id: number) => void }) {
  if (!bookings.length) return <p className="dl-empty">No hay turnos de ejemplo para este día.</p>
  return <ul className="dl-bookings">
    {bookings.map(booking => <li key={booking.id}>
      <time>{booking.time}</time>
      <div><strong>{clients[booking.client].name}</strong><span>{services[booking.service].name}{onConfirm && ` · ${team[booking.member].name}`}</span></div>
      <span className="dl-status" data-status={booking.status}>{booking.status}</span>
      {onConfirm && booking.status === "Pendiente" && <button type="button" className="dl-inline-button" onClick={() => onConfirm(booking.id)}>Confirmar</button>}
    </li>)}
  </ul>
}

function Overview({ report, bookings }: { report: ReturnType<typeof getPeriod>; bookings: DemoBooking[] }) {
  return <>
    <dl className="dl-metrics">
      <div><dt>Turnos</dt><dd>{report.bookings}</dd></div>
      <div><dt>Promedio por turno</dt><dd>{formatMoney(report.income / report.bookings)}</dd></div>
      <div><dt>Ocupación</dt><dd>{report.occupancy}<span> %</span></dd></div>
    </dl>
    <div className="dl-overview">
      <Income report={report} />
      <section className="dl-card" aria-labelledby="dl-today-title">
        <div className="dl-card-heading"><h2 id="dl-today-title">Agenda de hoy</h2><Link to={sectionPath("agenda")}>Ver agenda</Link></div>
        <BookingList bookings={bookings.filter(booking => booking.day === 0 && booking.status !== "Atendido")} />
      </section>
    </div>
  </>
}

function Agenda({ bookings, onConfirm }: { bookings: DemoBooking[]; onConfirm: (id: number) => void }) {
  const [day, setDay] = useState(0)
  return <section className="dl-card" aria-labelledby="dl-agenda-title">
    <div className="dl-card-heading"><h2 id="dl-agenda-title">Turnos de la semana</h2></div>
    <div className="dl-days" role="group" aria-label="Día de agenda">
      {[-2, -1, 0, 1, 2].map(offset => <button key={offset} type="button" aria-pressed={day === offset} onClick={() => setDay(offset)}>{dateLabel(offset, true)}</button>)}
    </div>
    <BookingList bookings={bookings.filter(booking => booking.day === day)} onConfirm={onConfirm} />
  </section>
}

function Directory({ kind }: { kind: "servicios" | "clientes" | "equipo" }) {
  const [query, setQuery] = useState("")
  const rows = {
    servicios: services.map(item => [item.name, item.duration, formatMoney(item.price)]),
    clientes: clients.map(item => [item.name, `${item.visits} visitas`, item.lastVisit]),
    equipo: team.map(item => [item.name, item.role, item.shifts]),
  }[kind]
  const columns = { servicios: ["Servicio", "Duración", "Precio de ejemplo"], clientes: ["Cliente", "Visitas", "Última visita"], equipo: ["Integrante", "Rol", "Horario"] }[kind]
  const matches = rows.filter(row => row[0].toLocaleLowerCase("es-AR").includes(query.trim().toLocaleLowerCase("es-AR")))
  return <section className="dl-card" aria-label={`Listado de ${kind}`}>
    <div className="dl-card-heading"><h2>Listado de {kind}</h2><input type="search" aria-label={`Buscar en ${kind}`} placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)} /></div>
    {matches.length ? <table className="dl-table">
      <thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{matches.map(([name, detail, value]) => <tr key={name}><th scope="row">{name}</th><td>{detail}</td><td>{value}</td></tr>)}</tbody>
    </table> : <p className="dl-empty">No encontramos resultados.</p>}
  </section>
}

export default function PanelLab() {
  const [params] = useSearchParams()
  const section = sections.find(item => item.id === params.get("vista")) ?? sections[0]
  const [days, setDays] = useState(7)
  const [bookings, setBookings] = useState(demoBookings)
  const [announcement, setAnnouncement] = useState("")
  const report = getPeriod(days)
  const showPeriod = section.id === "inicio" || section.id === "finanzas"

  function confirmBooking(id: number) {
    setBookings(current => current.map(booking => booking.id === id ? { ...booking, status: "Confirmado" } : booking))
    setAnnouncement("Turno confirmado en la simulación.")
  }

  return <div className="dl">
    <aside className="dl-sidebar">
      <Link to={panelPath} className="dl-brand"><img src={appConfig.logoUrl} alt="Turnits" /></Link>
      <nav aria-label="Panel de prueba">
        {sections.map(item => <Link to={sectionPath(item.id)} key={item.id} className="dl-nav-link" aria-current={section.id === item.id ? "page" : undefined}>
          <NavGlyph id={item.id} size={17} /><span>{item.label}</span>
        </Link>)}
      </nav>
      <a className="dl-production" href={business.productionPanel}>Panel de producción</a>
    </aside>
    <main className="dl-main">
      <header className="dl-top"><strong>{business.name}</strong><span>Simulación · Datos de ejemplo</span></header>
      <div className="dl-content">
        <div className="dl-page-heading">
          <div><h1>{section.title}</h1>{section.id === "inicio" && <p>Miércoles 16 de diciembre de 2026</p>}</div>
          {showPeriod && <PeriodFilter days={days} onChange={setDays} />}
        </div>
        <div role="status" className="dl-sr-only">{announcement}</div>
        {section.id === "inicio" && <Overview report={report} bookings={bookings} />}
        {section.id === "agenda" && <Agenda bookings={bookings} onConfirm={confirmBooking} />}
        {section.id === "finanzas" && <Income report={report} />}
        {(section.id === "servicios" || section.id === "clientes" || section.id === "equipo") && <Directory key={section.id} kind={section.id} />}
      </div>
    </main>
  </div>
}
