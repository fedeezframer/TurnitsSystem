import { useEffect, useRef, useState } from "react"
import type { CSSProperties } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import { ChatIcon } from "../components/ChatChrome"
import "./turnits-marketing.css"
import "./LandingLab.css"

const times = ["10:30", "11:15", "14:00"]
const agendaUrl = "https://turnits.com/agenda/turnits"
const services = ["Corte de Pelo", "Corte de Pelo + Barba", "Global", "Mechitas"]
const serviceDurations = ["40 min", "1 h", "1 h", "1 h"]
const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie"]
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

const markSlices = [-8, -6, -4, -2, 0, 2, 4, 6, 8]

function BookingMarkScene() {
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(false)
  const scene = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!("IntersectionObserver" in window)) {
      setVisible(true)
      return
    }
    const node = scene.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return <div className="tl-mark-scene" id="demo" ref={scene} data-playing={visible && !paused}>
    <div className="tl-mark-object" aria-hidden="true">
      <div className="tl-mark-rotor" style={{ "--mark-image": `url("${appConfig.loginLogoUrl}")` } as CSSProperties}>
        {markSlices.map(depth => (
          <span key={depth} className="tl-mark-slice" style={{ "--depth": `${depth}px` } as CSSProperties} />
        ))}
        <span className="tl-mark-face tl-mark-front" />
        <span className="tl-mark-face tl-mark-back" />
      </div>
    </div>
    <div className="tl-confirmations">
      <p>Reservas confirmadas <small>Ejemplo</small></p>
      <ol className="tl-confirmation-list">
        {times.map((time, index) => <li key={time}>
          <span className="tl-confirmation-tick" aria-hidden="true" />
          <strong>{services[index]}</strong>
          <time>{time}</time>
        </li>)}
      </ol>
    </div>
    <button className="tl-loop-pause" type="button" onClick={() => setPaused(!paused)}>{paused ? "Reproducir animación" : "Pausar animación"}</button>
  </div>
}

const heroActivity = [
  { area: "Agenda", title: "Reserva confirmada", detail: "Corte de Pelo", time: "10:30" },
  { area: "Equipo", title: "Turno asignado", detail: "Profesional a cargo", time: "10:35" },
  { area: "Finanzas", title: "Cobro registrado", detail: "$ 18.000", time: "11:15" },
]

function HeroActivity({ ready }: { ready: boolean }) {
  const [take, setTake] = useState(0)

  return <figure className="tl-hero-figure" data-ready={ready}>
    <div className="tl-hero-visual">
      <div className="tl-hero-panel">
        <div className="tl-hero-panel-top">
          <img src={appConfig.logoUrl} alt="Turnits" />
          <span>Jornada de ejemplo</span>
        </div>
        <div className="tl-hero-panel-content">
          <h2>Hoy en tu negocio</h2>
          <ol className="tl-hero-activity" key={take}>
            {heroActivity.map(item => <li key={item.area}>
              <span className="tl-activity-dot" aria-hidden="true" />
              <div className="tl-activity-label">
                <span>{item.area}</span>
                <strong>{item.title}</strong>
              </div>
              <div className="tl-activity-detail">
                <time>{item.time}</time>
                <span>{item.detail}</span>
              </div>
            </li>)}
          </ol>
        </div>
      </div>
    </div>
    <figcaption><button type="button" onClick={() => setTake(take + 1)}>Repetir animación</button></figcaption>
  </figure>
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
      node.style.setProperty("--agenda-progress", String(progress))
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
        <h2 id="tl-agenda-title">Los turnos, <span className="brand-accent">en su lugar.</span></h2>
        <p>Cada reserva entra en el calendario de tu negocio.</p>
      </div>
      <div className="tl-agenda-preview" aria-hidden="true">
        <div className="tl-agenda-board">
          <div className="tl-agenda-bar">
            <div className="tl-agenda-brand"><img src={appConfig.loginLogoUrl} alt="" /><span>Mi Agenda</span></div>
            <span className="tl-agenda-counter">{filled} de {schedule.length} turnos</span>
          </div>
          <div className="tl-agenda-meta"><strong>Calendario de turnos</strong><span>Semana del 14 al 18</span></div>
          <div className="tl-agenda-meter" />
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
      <div className="tl-agenda-bottom">
        <small>Ejemplo ilustrativo. Los turnos no corresponden a reservas reales.</small>
        <a className="tl-secondary" href={agendaUrl}>Ver la agenda real</a>
      </div>
    </div>
  </section>
}

export default function LandingLab() {
  const [opening, setOpening] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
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

    <main>
      <section className="tl-hero" aria-labelledby="tl-title" data-ready={!opening}>
        <img className="tl-hero-photo" src="/assets/turnits-jornada-editorial.webp" alt="" fetchPriority="high" width={1600} height={900} />
        <div className="tl-hero-grid tl-wrap">
          <div className="tl-intro">
            <h1 id="tl-title">Tu negocio, <span className="brand-accent">en orden.</span></h1>
            <p className="tl-lead">Organizá tu equipo, tu catálogo y tus clientes. Gestioná reservas, cobros y gastos desde el mismo panel.</p>
            <div className="tl-actions">
              <CreateAccountLink />
              <a className="tl-secondary" href="#como-funciona">Explorar la gestión</a>
            </div>
          </div>
          <HeroActivity ready={!opening} />
        </div>
      </section>

      <section className="tl-story" id="como-funciona" aria-labelledby="tl-story-title">
        <div className="tl-wrap">
          <h2 id="tl-story-title">Todo lo que gestionás <span className="brand-accent">cada día.</span></h2>
          <div className="tl-story-grid">
            {chapters.map(item => <article key={item.name}>
              <h3>{item.name}</h3><p>{item.text}</p>
            </article>)}
          </div>
        </div>
      </section>
      <section className="tl-questions tl-wrap" aria-labelledby="tl-questions-title">
        <h2 id="tl-questions-title">Antes de <span className="brand-accent">empezar.</span></h2>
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
      <section className="tl-booking-feature tl-wrap" aria-labelledby="tl-booking-feature-title">
        <div>
          <h2 id="tl-booking-feature-title">Tu negocio, <span className="brand-accent">abierto a reservas.</span></h2>
          <p>Compartí tu enlace y dejá que tus clientes elijan el servicio y el horario disponible.</p>
          <a className="tl-secondary" href={agendaUrl}>Ver la agenda real</a>
        </div>
        <BookingMarkScene />
      </section>
      <FillingAgenda />
      <section className="tl-close" aria-labelledby="tl-close-title">
        <div className="tl-wrap tl-close-layout">
          <h2 id="tl-close-title">Empezá a gestionar <span className="brand-accent">con Turnits.</span></h2>
          <div className="tl-actions">
            <CreateAccountLink />
            <Link className="tl-secondary" to="/planes">Ver planes</Link>
          </div>
        </div>
      </section>
    </main>
    <footer className="tl-footer tl-wrap">
      <Brand />
      <Link to="/planes">Planes</Link><Link to="/privacidad">Privacidad</Link>
    </footer>
  </div>
}
