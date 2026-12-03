import { Browser } from "@capacitor/browser"
import { useEffect, useRef } from "react"
import { Navigate, useNavigate } from "react-router"
import { appConfig } from "../config"
import { selectStoredSession } from "../shared/session-startup"
import "./ExpiredPlan.css"

export default function ExpiredPlan() {
  const heading = useRef<HTMLHeadingElement>(null)
  const checking = useRef(false)
  const navigate = useNavigate()
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    if (!appConfig.nativeBusinessApp) return
    let active = true
    const check = () => {
      if (!active || !checking.current) return
      checking.current = false
      void navigate("/app", { replace: true })
    }
    const listener = Browser.addListener("browserFinished", check).catch(() => null)
    const visible = () => { if (!document.hidden) check() }
    document.addEventListener("visibilitychange", visible)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", visible)
      void listener.then(handle => handle?.remove()).catch(() => {})
    }
  }, [navigate])
  if (!selectStoredSession()?.slug) return <Navigate to="/login" replace />

  return <main className="expired-plan">
    <section className="expired-plan-content" aria-labelledby="expired-plan-title">
      <div className="expired-plan-art" aria-hidden="true">
        <img src="/assets/account/expired-calendar.png" alt="" width="1412" height="1114" />
      </div>
      <h1 ref={heading} tabIndex={-1} id="expired-plan-title">Tu plan venció</h1>
      <p>Tu agenda se encuentra deshabilitada temporalmente</p>
      <a className="expired-plan-primary" href={new URL("/renovar", appConfig.siteUrl).href}
        onClickCapture={() => { checking.current = true }}>
        Ver planes <img src="/assets/account/expired-plan-arrow.svg" alt="" width="18" height="18" />
      </a>
    </section>
  </main>
}
