import { useEffect, useRef } from "react"
import { Link, Navigate } from "react-router"
import { selectStoredSession } from "../shared/session-startup"
import "./ExpiredPlan.css"

export default function ExpiredPlan() {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
  if (!selectStoredSession()?.slug) return <Navigate to="/login" replace />

  return <main className="expired-plan">
    <section className="expired-plan-content" aria-labelledby="expired-plan-title">
      <div className="expired-plan-art" aria-hidden="true">
        <img src="/assets/account/expired-calendar.png" alt="" width="1412" height="1114" />
      </div>
      <h1 ref={heading} tabIndex={-1} id="expired-plan-title">Tu plan venció</h1>
      <p>Tu agenda se encuentra deshabilitada temporalmente</p>
      <Link className="expired-plan-primary" to="/renovar">
        Ver planes <img src="/assets/account/expired-plan-arrow.svg" alt="" width="18" height="18" />
      </Link>
    </section>
  </main>
}
