import { useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Link, useLocation, useNavigate } from "react-router"
import { appConfig } from "../config"
import { MenuCuentaPlanesModal } from "../migrated/panel/cuenta"
import { selectStoredSession } from "../shared/session-startup"
import markup from "../published/planes.html?raw"
import "../published/planes.css"
import "./published.css"
import { usePublishedPage } from "./usePublishedPage"

const planHero = /<div class="framer-1ohp7sk" id="planes">[\s\S]*?(?=<div class="framer-ben9o3">)/
const pageMarkup = markup.replace(planHero, `
  <header id="planes" class="turnits-planes-heading" tabindex="-1">
    <h1 id="turnits-planes-title">Planes</h1>
    <p>Compará nuestros planes y elegí el que mejor se adapta a las necesidades de tu negocio.</p>
  </header>
  <div id="turnits-plan-catalog"></div>
`)
const loginPath = "/login?tipo=negocio&volver=%2Fplanes"

export default function PublicPlans() {
  const root = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLElement>(null)
  const [slot, setSlot] = useState<Element | null>(null)
  const navigate = useNavigate()
  const { hash } = useLocation()
  const session = selectStoredSession()
  const owner = session?.slug && (!session.role || session.role === "owner") ? session : null
  usePublishedPage(root, "Turnits | Planes")
  useLayoutEffect(() => { setSlot(root.current?.querySelector("#turnits-plan-catalog") || null) }, [])
  useLayoutEffect(() => {
    if ((hash !== "#planes" && hash !== "#creditos") || !page.current) return
    const container = page.current
    const scrollToSection = () => {
      const target = container.querySelector<HTMLElement>(hash)
      if (!target) return false
      target.focus({ preventScroll: true })
      target.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      })
      return true
    }
    if (scrollToSection()) return
    const observer = new MutationObserver(() => { if (scrollToSection()) observer.disconnect() })
    observer.observe(container, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [hash])
  return <main ref={page} className="published-planes">
    <div ref={root} dangerouslySetInnerHTML={{ __html: pageMarkup }} />
    {slot && createPortal(<section className="turnits-public-plan-catalog" aria-labelledby="turnits-planes-title">
      {session && !owner ? <p className="turnits-plan-owner-note">Ingresá como titular del negocio para cambiar el plan. <Link to={loginPath}>Iniciar sesión</Link></p> : null}
      <MenuCuentaPlanesModal key={owner?.token || "public"} api={appConfig.apiUrl} checkoutLogo={appConfig.logoUrl}
        publicPage sessionCatalog={owner ? { slug: owner.slug, token: owner.token } : undefined}
        onGuestSelect={() => navigate(loginPath)} />
      {!owner && hash === "#creditos" && <section className="turnits-credits-access" id="creditos" tabIndex={-1} aria-labelledby="turnits-credits-access-title">
        <h2 id="turnits-credits-access-title">Paquetes de créditos</h2>
        <p>Ingresá como titular del negocio para ver y comprar paquetes.</p>
        <Link to="/login?tipo=negocio&volver=%2Fplanes%23creditos">Iniciar sesión</Link>
      </section>}
    </section>, slot)}
  </main>
}
