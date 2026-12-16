import { useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import { MarketingFooter } from "./MarketingFooter"
import { ChatIcon } from "../components/ChatChrome"
import "./LandingLab.css"

const times = ["10:30", "11:15", "14:00"]
const services = ["Corte de Pelo", "Corte de Pelo + Barba", "Global", "Mechitas"]
const serviceDurations = ["40 min", "1 h", "1 h", "1 h"]
const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie"]
const calendarWeek = [...weekdays, "Sáb", "Dom"]
const calendarDays = Array.from({ length: 31 }, (_, index) => index + 1)
const markedDays = [
  { day: 2, variant: "stacked" },
  { day: 15, variant: "held" },
  { day: 6, variant: "confirmed", time: times[1] },
  { day: 21, variant: "held" },
  { day: 30, variant: "confirmed", time: times[2] },
  { day: 27, variant: "stacked" },
]
const schedule = [
  { day: 0, row: 0, service: 0 },
  { day: 2, row: 1, service: 1 },
  { day: 4, row: 0, service: 2 },
  { day: 1, row: 2, service: 3 },
  { day: 3, row: 2, service: 0 },
  { day: 4, row: 2, service: 1 },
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
  return <Link to="/landing-lab" className="tl-brand"><img src={appConfig.logoUrl} alt="Turnits" /></Link>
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
      {calendarDays.map(day => {
        const order = markedDays.findIndex(booking => booking.day === day)
        const booking = markedDays[order]
        return <div key={day} className="tl-hero-day">
          <span>{day}</span>
          {booking && <span
            className="tl-hero-booking"
            data-variant={booking.variant}
            style={{ animationDelay: `${150 + order * 560}ms` }}
          >{booking.time}</span>}
        </div>
      })}
    </div>
  </div>
}

function FillingAgenda() {
  const track = useRef<HTMLElement>(null)
  const [filled, setFilled] = useState(0)

  useEffect(() => {
    const node = track.current
    if (!node) return
    let frame = 0
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    function update() {
      frame = 0
      if (!node) return
      const rect = node.getBoundingClientRect()
      const span = Math.max(1, rect.height - window.innerHeight)
      const progress = Math.max(0, Math.min(1, -rect.top / span))
      setFilled(motion.matches ? schedule.length : Math.min(schedule.length, Math.floor(progress * 7)))
    }
    function requestUpdate() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", requestUpdate, { passive: true })
    window.addEventListener("resize", requestUpdate)
    motion.addEventListener("change", requestUpdate)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", requestUpdate)
      window.removeEventListener("resize", requestUpdate)
      motion.removeEventListener("change", requestUpdate)
    }
  }, [])

  const latest = filled ? schedule[filled - 1] : null

  return <section className="tl-agenda-track" ref={track} aria-labelledby="tl-agenda-title">
    <div className="tl-agenda-pin">
      <div className="tl-agenda-heading">
        <h2 id="tl-agenda-title">Los <span className="brand-accent">turnos</span>, en su lugar.</h2>
        <p>Cada reserva entra en el calendario de tu negocio.</p>
      </div>
      <div className="tl-agenda-preview" aria-hidden="true">
        <div className="tl-agenda-board">
          <strong className="tl-agenda-caption">Calendario de turnos</strong>
          <div className="tl-agenda-grid">
            <span />
            {weekdays.map((day, index) => <div key={day} className="tl-agenda-day" data-highlight={index === 2}><span>{day}</span><strong>{14 + index}</strong></div>)}
            {times.map((time, row) => <div className="tl-agenda-grid-row" key={time}>
              <time>{time}</time>
              {weekdays.map((day, column) => {
                const index = schedule.findIndex(slot => slot.row === row && slot.day === column)
                return <div className="tl-agenda-cell" key={day}>
                  {index !== -1 && <span className="tl-agenda-slot" data-filled={index < filled}><strong>{services[schedule[index].service]}</strong><small>{serviceDurations[schedule[index].service]}</small></span>}
                </div>
              })}
            </div>)}
          </div>
          <div className="tl-agenda-latest">
            <span>Último turno recibido</span>
            {latest ? <strong key={filled}>{services[latest.service]} · {weekdays[latest.day]} {14 + latest.day}, {times[latest.row]}</strong> : <strong>Esperando reservas</strong>}
          </div>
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
      <FillingAgenda />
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
