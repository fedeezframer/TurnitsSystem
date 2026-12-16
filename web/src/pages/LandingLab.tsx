import { useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import "./turnits-marketing.css"
import "./LandingLab.css"

const times = ["10:30", "11:15", "14:00"]
const agendaUrl = "https://turnits.com/agenda/turnits"
const services = ["Corte de Pelo", "Corte de Pelo + Barba", "Global", "Mechitas"]
const bookingSteps = ["Servicio", "Fecha", "Horario", "Confirmar"]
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
  { name: "Enlace", title: "Compartí tu agenda.", text: "Poné tu enlace en Instagram, WhatsApp o donde ya te encuentran tus clientes." },
  { name: "Reserva", title: "Recibí turnos online.", text: "Tus clientes ven tus servicios y eligen entre los horarios que publicaste." },
  { name: "Panel", title: "Organizá tu día.", text: "Revisá las reservas, coordiná a tu equipo y configurá cómo querés cobrar desde el panel." },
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

function BookingLoop() {
  const [step, setStep] = useState(0)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(false)
  const scene = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!scene.current) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(scene.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = window.setTimeout(() => setStep((step + 1) % bookingSteps.length), step === 3 ? 2050 : 1500)
    return () => window.clearTimeout(timer)
  }, [paused, step, visible])

  return <div className="tl-stage" id="demo" ref={scene}>
    <div className="tl-loop-top"><img src={appConfig.loginLogoUrl} alt="" /><strong>Turnits</strong><small>La Nueva | Santa I</small></div>
    <div className="tl-loop-display" aria-hidden="true">
      <ol className="tl-loop-progress">{bookingSteps.map((name, index) => <li key={name} data-current={index === step} data-complete={index < step}>{name}</li>)}</ol>
      <div className="tl-loop-frame" key={step}>
        {step === 0 && <><strong>Elegí un servicio</strong><ul>{services.slice(0, 3).map((name, index) => <li key={name} data-selected={index === 0}>{name}{index === 0 && <span>✓</span>}</li>)}</ul></>}
        {step === 1 && <><strong>Elegí una fecha</strong><div className="tl-loop-options">{weekdays.map((item, index) => <span key={item} data-selected={index === 2}>{item}</span>)}</div></>}
        {step === 2 && <><strong>Elegí un horario</strong><div className="tl-loop-options">{times.map((item, index) => <span key={item} data-selected={index === 1}>{item}</span>)}</div></>}
        {step === 3 && <div className="tl-loop-confirm"><span>✓</span><div><strong>Turno confirmado</strong><p>{services[0]} · {times[1]}</p></div></div>}
      </div>
    </div>
    <div className="tl-stage-footer">
      <span>Vista animada · horarios de ejemplo</span>
      <button className="tl-loop-pause" type="button" onClick={() => setPaused(!paused)}>{paused ? "Reproducir animación" : "Pausar animación"}</button>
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

  return <section className="tl-agenda-track" ref={track} aria-labelledby="tl-agenda-title">
    <div className="tl-agenda-pin">
      <div className="tl-agenda-heading">
        <h2 id="tl-agenda-title">Así se llena <span className="brand-accent">tu agenda.</span></h2>
        <p>Cada reserva entra en el horario que eligió tu cliente.</p>
      </div>
      <div className="tl-agenda-perspective" aria-hidden="true">
        <div className="tl-agenda-board">
          <div className="tl-agenda-bar"><span>Agenda semanal</span><span>{filled} {filled === 1 ? "turno" : "turnos"}</span></div>
          <div className="tl-agenda-grid">
            <span />
            {weekdays.map(day => <strong key={day} className="tl-agenda-day">{day}</strong>)}
            {times.map((time, row) => <div className="tl-agenda-grid-row" key={time}>
              <time>{time}</time>
              {weekdays.map((day, column) => {
                const index = schedule.findIndex(slot => slot.row === row && slot.day === column)
                return <div className="tl-agenda-cell" key={day}>
                  {index !== -1 && <span data-filled={index < filled}>{services[schedule[index].service]}</span>}
                </div>
              })}
            </div>)}
          </div>
        </div>
      </div>
      <div className="tl-agenda-bottom">
        <small>Ejemplo ilustrativo. Los turnos no corresponden a reservas reales.</small>
        <a className="tl-secondary" href={agendaUrl}>Abrir agenda real <span aria-hidden="true">↗</span></a>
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
      <Link className="tl-login" to="/login">Ingresar <span aria-hidden="true">↗</span></Link>
    </header>

    <main>
      <section className="tl-hero tl-wrap" aria-labelledby="tl-title">
        <div className="tl-intro">
          <h1 id="tl-title">Tu agenda, <span className="brand-accent">a un link.</span></h1>
          <p className="tl-lead">Mandá tu enlace por WhatsApp o Instagram. Tus clientes eligen el turno, y vos lo ves en tu agenda.</p>
          <div className="tl-actions">
            <Link className="tl-button" to="/registro">Crear mi agenda <span aria-hidden="true">↗</span></Link>
            <a className="tl-secondary" href={agendaUrl}>Abrir agenda real <span aria-hidden="true">↗</span></a>
          </div>
        </div>

        <BookingLoop />
      </section>

      <section className="tl-story" id="como-funciona" aria-labelledby="tl-story-title">
        <div className="tl-wrap">
          <h2 id="tl-story-title">Del primer clic <span className="brand-accent">al turno.</span></h2>
          <div className="tl-story-grid">
            {chapters.map(item => <article key={item.name}>
              <h3>{item.title}</h3><p>{item.text}</p>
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
            <summary>¿Qué necesito para publicar mi agenda?</summary>
            <p>Creá tu negocio, cargá tus servicios y configurá la disponibilidad que querés ofrecer.</p>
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
          <h2 id="tl-close-title">Tu próximo turno <span className="brand-accent">empieza acá.</span></h2>
          <div className="tl-actions">
            <Link className="tl-button" to="/registro">Crear mi agenda <span aria-hidden="true">↗</span></Link>
            <Link className="tl-secondary" to="/planes">Ver planes <span aria-hidden="true">↗</span></Link>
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
