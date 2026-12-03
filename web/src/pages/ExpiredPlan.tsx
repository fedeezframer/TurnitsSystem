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
      <p>Tu agenda está pausada. Si ya regularizaste tu plan en la web, comprobá el estado para volver al panel.</p>
      <Link className="expired-plan-primary" to="/app" replace>Ya renové, comprobar estado</Link>
    </section>
  </main>
}
