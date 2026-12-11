import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { appConfig } from "../config"
import CreditosCuenta from "../migrated/panel/creditos-cuenta"
import { selectStoredSession, verifyStoredSession } from "../shared/session-startup"
import "./published.css"

export default function PublicCreditPacks() {
  const page = useRef<HTMLElement>(null)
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
  useLayoutEffect(() => {
    const previousTitle = document.title
    document.title = "Turnits | Paquetes de créditos"
    const frame = requestAnimationFrame(() => {
      const target = page.current?.querySelector<HTMLElement>("#creditos")
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      })
    })
    return () => { cancelAnimationFrame(frame); document.title = previousTitle }
  }, [])
  return <main ref={page} className="published-planes turnits-credit-packs-page">
    <div className="turnits-public-plan-catalog">
      <nav className="turnits-credit-packs-nav" aria-label="Planes y créditos">
        {owner && <Link to="/app/cuenta">Volver a Mi cuenta</Link>}
        <Link to="/planes#planes">Ver planes</Link>
      </nav>
      <h1>Paquetes de créditos</h1>
      {eligibility === "expired" && <p>Renová tu plan para comprar paquetes de créditos.</p>}
      {eligibility === "failed" && <p role="alert">No pudimos verificar tu plan. <button type="button" onClick={() => window.location.reload()}>Reintentar</button></p>}
      {owner ? <CreditosCuenta baseUrl={appConfig.apiUrl} slug={owner.slug} token={owner.token} catalogPage purchaseAllowed={eligibility === "active"} />
        : <section className="turnits-credits-access" id="creditos" tabIndex={-1} aria-label="Acceso a los paquetes de créditos">
          <p>Ingresá como titular del negocio para ver y comprar paquetes.</p>
          <Link to="/login?tipo=negocio&volver=%2Fplanes%23creditos">Iniciar sesión</Link>
        </section>}
    </div>
  </main>
}
