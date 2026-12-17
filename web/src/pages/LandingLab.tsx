import { useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import { MarketingFooter } from "./MarketingFooter"
import { ChatIcon } from "../components/ChatChrome"
import { AgendaCalendar, shiftDay } from "../migrated/panel/AgendaCalendar"
import "./LandingLab.css"

const times = ["10:30", "11:15", "14:00"]
const services = ["Corte de Pelo", "Corte de Pelo + Barba", "Global", "Mechitas"]
const serviceDurations = ["40 min", "1 h", "1 h", "1 h"]
const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie"]
const calendarWeek = [...weekdays, "Sáb", "Dom"]
const calendarDays = Array.from({ length: 31 }, (_, index) => index + 1)
const calendarRanges = [
  { area: "1 / 2 / 2 / 4", shape: "row" },
  { area: "3 / 1 / 5 / 2", shape: "column" },
  { area: "4 / 6 / 5 / 8", shape: "row" },
  { area: "5 / 2 / 6 / 3", shape: "day" },
]
const chapters = [
  { name: "Servicios y productos", text: "Armá tu catálogo y definí precios y duración de los servicios." },
  { name: "Equipo y clientes", text: "Organizá quién atiende y consultá tu listado de clientes desde el panel." },
  { name: "Finanzas", text: "Revisá los ingresos de tus turnos y registrá los gastos del período." },
  { name: "Agenda", text: "Coordiná la disponibilidad y recibí reservas desde tu enlace público." },
]

function BookingOpening({ onDone }: { onDone: () => void }) {
  return <div className="tl-opening" aria-hidden="true" onAnimationEnd={event => { if (event.target === event.currentTarget) onDone() }}>
    <div className="tl-opening-body">
      <img src={appConfig.loginLogoUrl} alt="" />
      <div className="tl-opening-times">
        <span>{times[0]}</span>
        <span className="tl-opening-slot">
          <span>{times[1]}</span>
          <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
            <path d="m7 15 5.4 5.4L23 10" pathLength="1" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span>{times[2]}</span>
      </div>
    </div>
  </div>
}

function Brand() {
  return <Link to="/" className="tl-brand"><img src={appConfig.logoUrl} alt="Turnits" /></Link>
}

function CreateAccountLink() {
  return <Link className="tl-button" to="/registro">Crear mi cuenta <ChatIcon name="send" size={17} /></Link>
}

function HeroCalendar({ opening }: { opening: boolean }) {
  return <div className="tl-hero-calendar" aria-hidden="true" data-opening={opening}>
    <div className="tl-hero-week">
      {calendarWeek.map(day => <span key={day}>{day}</span>)}
    </div>
    <div className="tl-hero-days">
      <div className="tl-hero-ranges">
        {calendarRanges.map(({ area, shape }, index) => <span
          key={area}
          className="tl-hero-range"
          data-shape={shape}
          style={{ gridArea: area, animationDelay: `${180 + index * 610}ms` }}
        />)}
      </div>
      {calendarDays.map(day => <div className="tl-hero-day" key={day}><span>{day}</span></div>)}
    </div>
  </div>
}

function PanelAgendaDemo() {
  const [today] = useState(() => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date()))
  const [selected, selectDay] = useState("")
  const [manual, setManual] = useState(false)
  const preview = useRef<HTMLDivElement>(null)
  const stopDemo = () => setManual(true)
  useEffect(() => {
    const node = preview.current
    if (!node || manual) return
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sequence = [0, 1, 2].map(offset => shiftDay(today, offset))
    let step = 0
    let timer = 0
    let visible = false
    const schedule = () => {
      window.clearTimeout(timer)
      if (motion.matches) {
        selectDay(today)
        step = sequence.length
        return
      }
      if (!visible || document.hidden || step >= sequence.length) return
      timer = window.setTimeout(() => {
        selectDay(sequence[step++])
        schedule()
      }, step ? 1700 : 550)
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.35
      schedule()
    }, { threshold: [0, 0.35] })
    observer.observe(node)
    document.addEventListener("visibilitychange", schedule)
    motion.addEventListener("change", schedule)
    schedule()
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener("visibilitychange", schedule)
      motion.removeEventListener("change", schedule)
    }
  }, [manual, today])
  const dateTrigger = useRef<HTMLButtonElement | null>(null)
  const [days] = useState(() => new Map(Array.from({ length: 31 }, (_, index) => {
    const count = [3, 2, 1, 0, 2, 3, 1][index % 7]
    return [shiftDay(today, index), times.slice(0, count).map((time, i) => ({ time, service: (index + i) % services.length }))]
  })))
  const appointments = days.get(selected) || []
  return <section className="tl-demo" aria-labelledby="tl-agenda-title">
    <div className="tl-agenda-heading">
      <h2 id="tl-agenda-title">Los <span className="brand-accent">turnos</span>, en su lugar.</h2>
      <p>Elegí un día para explorar la agenda con reservas de ejemplo.</p>
    </div>
    <div className="tl-demo-body" ref={preview} onPointerDownCapture={stopDemo} onFocusCapture={stopDemo} onClickCapture={stopDemo}>
      <div className="agenda-calendar-layout" data-day-open={Boolean(selected)}>
      <div className="tl-demo-calendar">
        <AgendaCalendar {...{ today, selected, days, dateTrigger }} selectDay={day => { stopDemo(); selectDay(day) }} />
      </div>
      <div className="tl-demo-detail" aria-live={manual ? "polite" : "off"}>
        {selected && <div key={selected} className="agenda-day-reservations tl-demo-list">
        <div className="tl-demo-head"><h3>{new Date(selected + "T12:00:00Z").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</h3>
          <button type="button" aria-label="Cerrar reservas del día" onClick={() => { selectDay(""); dateTrigger.current?.focus({ preventScroll: true }) }}>×</button></div>
        {appointments.map(({ time, service }) => <p key={time}><time>{time}</time><strong>{services[service]}</strong><small>{serviceDurations[service]}</small></p>)}
        {!appointments.length && <p>Sin reservas para este día.</p>}
        </div>}
      </div>
      </div>
    </div>
  </section>
}

export default function LandingLab({ showOpening }: { showOpening: boolean }) {
  const [opening, setOpening] = useState(() => showOpening && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  return <div className="tl turnits-marketing" onFocusCapture={opening ? () => setOpening(false) : undefined}>
    {opening && <BookingOpening onDone={() => setOpening(false)} />}
    <header className="tl-nav tl-wrap">
      <Brand />
      <nav aria-label="Navegación principal">
        <a href="#como-funciona">Cómo funciona</a>
        <Link to="/planes">Planes</Link>
      </nav>
      <Link className="tl-login" to="/login">Ingresar</Link>
    </header>

    <main tabIndex={-1}>
      <section className="tl-hero" aria-labelledby="tl-title">
        <HeroCalendar opening={opening} />
        <div className="tl-hero-grid tl-wrap">
          <div className="tl-intro">
            <h1 id="tl-title">Tu <span className="brand-accent">negocio</span>, en orden.</h1>
            <p className="tl-lead">Organizá tu equipo, tu catálogo y tus clientes. Gestioná reservas, cobros y gastos desde el mismo panel.</p>
            <div className="tl-actions">
              <CreateAccountLink />
              <a className="tl-secondary" href="#como-funciona">Explorar la gestión</a>
            </div>
          </div>
        </div>
      </section>

      <section className="tl-story" id="como-funciona" aria-labelledby="tl-story-title">
        <div className="tl-wrap">
          <h2 id="tl-story-title">Todo lo que gestionás cada día.</h2>
          <p className="tl-section-intro">Desde que cargás un servicio hasta que revisás los ingresos del día, tené la información del negocio a mano.</p>
          <div className="tl-story-grid">
            {chapters.map(item => <article key={item.name}>
              <h3>{item.name}</h3><p>{item.text}</p>
            </article>)}
          </div>
        </div>
      </section>
      <section className="tl-questions tl-wrap" aria-labelledby="tl-questions-title">
        <div>
          <h2 id="tl-questions-title">Antes de empezar.</h2>
          <p className="tl-section-intro">Resolvé dudas sobre la configuración de tu cuenta, el equipo y cómo reservan tus clientes.</p>
        </div>
        <div>
          <details>
            <summary>¿Mis clientes tienen que instalar una app?</summary>
            <p>Pueden abrir tu página de reservas desde el navegador del celular. Compartí el enlace por WhatsApp, Instagram o donde te contacten.</p>
          </details>
          <details>
            <summary>¿Qué puedo configurar al empezar?</summary>
            <p>Creá tu negocio y cargá tus servicios y productos. Si ofrecés turnos, configurá la disponibilidad que querés publicar.</p>
          </details>
          <details>
            <summary>¿Puedo atender con un equipo?</summary>
            <p>Sí. Cada plan tiene un límite de profesionales y opciones de cobro diferentes. <Link to="/planes">Compará los planes.</Link></p>
          </details>
        </div>
      </section>
      <PanelAgendaDemo />
      <section className="tl-close" aria-labelledby="tl-close-title">
        <div className="tl-wrap tl-close-layout">
          <h2 id="tl-close-title">Empezá a gestionar con Turnits.</h2>
          <p className="tl-section-intro">Creá tu cuenta para cargar tu catálogo, organizar al equipo y configurar cómo cobrás.</p>
          <div className="tl-actions">
            <CreateAccountLink />
            <Link className="tl-secondary" to="/planes">Ver planes</Link>
          </div>
        </div>
      </section>
    </main>
    <MarketingFooter />
  </div>
}
