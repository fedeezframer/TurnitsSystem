import { useEffect, useRef } from "react"
import { Link, Navigate } from "react-router"
import { appConfig } from "../config"
import { selectStoredSession } from "../shared/session-startup"
import "./ExpiredPlan.css"

export default function ExpiredPlan() {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  if (!selectStoredSession()?.slug) return <Navigate to="/login" replace />

  return <main className="expired-plan">
    <section className="expired-plan-card" aria-labelledby="expired-plan-title">
      <img src={appConfig.logoUrl} alt="Turnits" />
      <h1 ref={heading} tabIndex={-1} id="expired-plan-title">Tu plan venció</h1>
      <p>Tu agenda está pausada. Elegí un plan en la web de Turnits para volver a activarla.</p>
      <a className="expired-plan-primary" href={new URL("/renovar", appConfig.siteUrl).href}>Ver planes</a>
      <Link className="expired-plan-secondary" to="/app" replace>Ya renové, comprobar estado</Link>
    </section>
  </main>
}
