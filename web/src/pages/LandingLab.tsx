import { useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import "./turnits-marketing.css"
import "./LandingLab.css"

const times = ["10:30", "11:15", "14:00"]
const services = ["Corte clásico", "Corte y barba"]
const chapters = [
  { name: "Enlace", title: "Compartí tu agenda.", text: "Poné tu enlace en Instagram, WhatsApp o donde ya te encuentran tus clientes." },
  { name: "Reserva", title: "Recibí turnos online.", text: "Tus clientes ven tus servicios y eligen entre los horarios que publicaste." },
  { name: "Panel", title: "Organizá tu día.", text: "Revisá las reservas, coordiná a tu equipo y configurá cómo querés cobrar desde el panel." },
]

function BookingOpening() {
  return <div className="tl-opening" aria-hidden="true">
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

function WorkflowPreview({ step, bookingTime, bookingService }: { step: number; bookingTime: string; bookingService: string }) {
  return <div className="tl-workflow-preview" aria-hidden="true">
    {step === 0 && <>
      <div className="tl-preview-shop"><span>Barbería Norte</span></div>
      <strong>Tu agenda pública</strong>
      <div className="tl-story-line">turnits.com/agenda/barberia-norte <span>↗</span></div>
    </>}
    {step === 1 && <>
      <div className="tl-preview-shop"><span>Barbería Norte</span></div>
      <strong>Elegí un horario</strong>
      <div className="tl-story-times">{times.map(item => <span key={item} data-selected={item === (bookingTime || times[0])}>{item}</span>)}</div>
    </>}
    {step === 2 && <>
      <div className="tl-preview-shop"><span>Agenda</span></div>
      <strong>Próximo turno</strong>
      <div className="tl-story-line">{bookingTime || times[0]} · {bookingService} <span>✓</span></div>
    </>}
  </div>
}

export default function LandingLab() {
  const [service, setService] = useState(services[0])
  const [time, setTime] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [chapter, setChapter] = useState(0)
  const [playOpening] = useState(() => !window.location.hash)
  const story = useRef<HTMLDivElement>(null)
  const confirmation = useRef<HTMLHeadingElement>(null)
  const firstService = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const node = story.current
    if (!node || !("IntersectionObserver" in window)) return
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) setChapter(Number((entry.target as HTMLElement).dataset.chapter))
      }
    }, { rootMargin: "-33% 0px -44% 0px" })
    node.querySelectorAll("[data-chapter]").forEach(block => observer.observe(block))
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (confirmed) confirmation.current?.focus()
  }, [confirmed])

  function resetDemo() {
    setService(services[0])
    setTime("")
    setConfirmed(false)
    requestAnimationFrame(() => firstService.current?.focus())
  }

  return <div className="tl turnits-marketing">
    {playOpening && <BookingOpening />}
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
            <a className="tl-secondary" href="#demo">Probar una reserva <span aria-hidden="true">↓</span></a>
          </div>
        </div>

        <div className="tl-stage" id="demo">
          <div className="tl-scene">
            <div className="tl-desk" aria-hidden="true">
              <span className="tl-desk-kicker">Barbería Norte</span>
              <strong>Agenda de hoy</strong>
              <div className="tl-desk-days"><span>Lun</span><span>Mar</span><b>Mié</b><span>Jue</span><span>Vie</span></div>
              <div className="tl-desk-row"><time>09:00</time><span>Corte clásico</span></div>
              <div className="tl-desk-row" data-confirmed={confirmed}><time>{time || "10:30"}</time><span>{confirmed ? service : "Disponible"}</span></div>
              <div className="tl-desk-row"><time>16:00</time><span>Corte y barba</span></div>
            </div>
            <div className="tl-booking">
              <div className="tl-shop"><div><strong>Barbería Norte</strong><small>Elegí tu turno</small></div></div>
              {confirmed ? <div className="tl-confirm">
                <span aria-hidden="true">✓</span>
                <h2 ref={confirmation} tabIndex={-1}>Turno confirmado</h2>
                <p>{service} · {time}</p>
                <button className="tl-next" type="button" onClick={resetDemo}>Volver a probar</button>
              </div> : <>
                <fieldset><legend>Elegí un servicio</legend><div className="tl-options">
                  {services.map((item, index) => <button ref={index === 0 ? firstService : undefined} key={item} type="button" aria-pressed={service === item} onClick={() => setService(item)}>{item}</button>)}
                </div></fieldset>
                <fieldset><legend>Horarios de ejemplo</legend><div className="tl-options">
                  {times.map(item => <button key={item} type="button" aria-pressed={time === item} onClick={() => setTime(item)}>{item}</button>)}
                </div></fieldset>
                <button className="tl-next" type="button" disabled={!time} onClick={() => setConfirmed(true)}>Confirmar turno <span aria-hidden="true">↗</span></button>
              </>}
            </div>
          </div>
          <div className="tl-stage-footer">Así reserva tu cliente. Los turnos de esta demo son ficticios.</div>
        </div>
      </section>

      <section className="tl-story" id="como-funciona" aria-labelledby="tl-story-title">
        <div className="tl-wrap">
          <h2 id="tl-story-title">Del primer clic <span className="brand-accent">al turno.</span></h2>
          <div className="tl-story-grid" ref={story}>
            <div className="tl-chapters">
              {chapters.map((item, index) => <article key={item.title} data-chapter={index} className={chapter === index ? "tl-current" : ""}>
                <h3>{item.title}</h3><p>{item.text}</p>
                <div className="tl-mobile-preview" data-scene={index}>
                  <WorkflowPreview step={index} bookingTime={confirmed ? time : ""} bookingService={confirmed ? service : services[0]} />
                </div>
              </article>)}
            </div>
            <div className="tl-story-visual" data-scene={chapter}>
              <div className="tl-story-controls" role="group" aria-label="Recorrido de ejemplo">
                {chapters.map((item, index) => <button key={item.name} type="button" aria-pressed={chapter === index} onClick={() => setChapter(index)}>{item.name}</button>)}
              </div>
              <WorkflowPreview key={chapter} step={chapter} bookingTime={confirmed ? time : ""} bookingService={confirmed ? service : services[0]} />
            </div>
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
