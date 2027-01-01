import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Link, useLocation, useNavigate } from "react-router"
import { appConfig } from "../config"
import { MenuCuentaPlanesModal } from "../migrated/panel/cuenta"
import CreditosCuenta from "../migrated/panel/creditos-cuenta"
import { selectStoredSession, verifyStoredSession } from "../shared/session-startup"
import { beginPurchaseLogin, takePurchaseNotice } from "../shared/purchase-intent.js"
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
  const planCards = useRef<HTMLDivElement>(null)
  const [slot, setSlot] = useState<Element | null>(null)
  const [purchaseNotice, setPurchaseNotice] = useState("")
  useEffect(() => { const notice = takePurchaseNotice(); if (notice) setPurchaseNotice(notice) }, [])
  const navigate = useNavigate()
  const { hash } = useLocation()
  const session = selectStoredSession()
  const owner = session?.slug && (!session.role || session.role === "owner") ? session : null
  const token = owner?.token
  const slug = owner?.slug
  const [eligibility, setEligibility] = useState<"checking" | "active" | "expired" | "failed">("checking")
  useEffect(() => {
    if (!token) return
    let current = true
    void verifyStoredSession(appConfig.apiUrl, token).then(result => {
      if (!current) return
      setEligibility(result.ok && result.data?.active && result.data.slug === slug
        ? result.data.suscripcion?.vencida ? "expired" : "active"
        : "failed")
    }).catch(() => { if (current) setEligibility("failed") })
    return () => { current = false }
  }, [token, slug])
  usePublishedPage(root, "Turnits | Planes")
  useLayoutEffect(() => { setSlot(root.current?.querySelector("#turnits-plan-catalog") || null) }, [])
  useLayoutEffect(() => {
    if (hash !== "#planes" && hash !== "#creditos") return
    const target = page.current?.querySelector<HTMLElement>(hash)
    if (!target) return
    const scroll = () => target.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    })
    target.focus({ preventScroll: true })
    const frame = requestAnimationFrame(scroll)
    const cards = planCards.current
    if (hash !== "#creditos" || !cards) return () => cancelAnimationFrame(frame)
    let height = cards.offsetHeight
    const observer = new ResizeObserver(() => {
      if (cards.offsetHeight === height) return
      height = cards.offsetHeight
      if (document.activeElement === target) scroll()
    })
    observer.observe(cards)
    const stop = () => observer.disconnect()
    window.addEventListener("wheel", stop, { once: true })
    window.addEventListener("touchstart", stop, { once: true })
    return () => {
      cancelAnimationFrame(frame)
      stop()
      window.removeEventListener("wheel", stop)
      window.removeEventListener("touchstart", stop)
    }
  }, [hash, slot])
  return <main ref={page} className="published-planes">
    <div ref={root} dangerouslySetInnerHTML={{ __html: pageMarkup }} />
    {slot && createPortal(<section className="turnits-public-plan-catalog" aria-labelledby="turnits-planes-title">
      {purchaseNotice && <p className="turnits-plan-owner-note" role="status">{purchaseNotice}</p>}
      {session && !owner ? <p className="turnits-plan-owner-note">Ingresá como titular del negocio para cambiar el plan. <Link to={loginPath}>Iniciar sesión</Link></p> : null}
      <div ref={planCards}>
        <MenuCuentaPlanesModal key={owner?.token || "public"} api={appConfig.apiUrl} checkoutLogo={appConfig.logoUrl}
          publicPage sessionCatalog={owner ? { slug: owner.slug, token: owner.token } : undefined}
          onGuestSelect={(plan, periodo) => navigate(beginPurchaseLogin({ tipo: "plan", plan, periodo }))} />
      </div>
      {owner ? <>
        {eligibility === "expired" && <p className="turnits-plan-owner-note">Renová tu plan para comprar paquetes de créditos.</p>}
        {eligibility === "failed" && <p className="turnits-plan-owner-note" role="alert">No pudimos verificar tu plan. <button type="button" onClick={() => window.location.reload()}>Reintentar</button></p>}
        <CreditosCuenta baseUrl={appConfig.apiUrl} slug={owner.slug} token={owner.token} catalogPage purchaseAllowed={eligibility === "active"} />
      </> : <CreditosCuenta baseUrl={appConfig.apiUrl} slug="" token="" catalogPage onGuestSelect={creditos => navigate(beginPurchaseLogin({ tipo: "creditos", creditos }))} />}
    </section>, slot)}
  </main>
}
