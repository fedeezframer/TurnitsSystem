import { useEffect, useRef, useState } from "react"
import { Navigate, useNavigate } from "react-router"
import { appConfig } from "../config"
import { clearStoredBusinessSession, isVerifiedBusinessPlanState, selectStoredSession, verifyStoredSession } from "../shared/session-startup"
import "./ExpiredPlan.css"

export default function ExpiredPlan() {
  const heading = useRef<HTMLHeadingElement>(null)
  const navigate = useNavigate()
  const session = selectStoredSession()
  const token = session?.token
  const slug = session?.slug
  const role = session?.role
  const [confirmedToken, setConfirmedToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const confirmed = Boolean(token && confirmedToken === token)
  const changeAccount = () => {
    clearStoredBusinessSession()
    void navigate("/login", { replace: true })
  }
  useEffect(() => {
    if (!token || !slug) return
    let active = true
    setFailed(false)
    verifyStoredSession(appConfig.apiUrl, token).then(response => {
      if (!active || selectStoredSession()?.token !== token) return
      if (response.status === 401 || response.status === 403 ||
          (response.ok && (response.data?.active !== true || response.data.slug !== slug))) {
        clearStoredBusinessSession()
        void navigate("/login", { replace: true })
        return
      }
      if (!response.ok) throw new Error("Session verification failed")
      if (isVerifiedBusinessPlanState(session, response, true)) setConfirmedToken(token)
      else void navigate("/app", { replace: true })
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [token, slug, role, navigate, attempt])
  useEffect(() => { if (confirmed) heading.current?.focus({ preventScroll: true }) }, [confirmed])
  if (!slug) return <Navigate to="/login" replace />
  if (!confirmed) return <main className="expired-plan">
    <section className="expired-plan-content">
      {failed ? <><p role="alert">No pudimos comprobar el estado de tu cuenta.</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></> : <p role="status">Comprobando tu cuenta…</p>}
      <button type="button" className="expired-plan-switch" onClick={changeAccount}>Cambiar de cuenta</button>
    </section>
  </main>

  return <main className="expired-plan">
    <section className="expired-plan-content" aria-labelledby="expired-plan-title">
      <div className="expired-plan-art" aria-hidden="true">
        <img src="/assets/account/expired-calendar.png" alt="" width="1412" height="1114" />
      </div>
      <h1 ref={heading} tabIndex={-1} id="expired-plan-title">Tu plan venció</h1>
      <p>Tu agenda se encuentra deshabilitada temporalmente</p>
      <button type="button" className="expired-plan-primary" onClick={() => void navigate("/app", { replace: true })}>
        Actualizar estado
      </button>
      <button type="button" className="expired-plan-switch" onClick={changeAccount}>Cambiar de cuenta</button>
    </section>
  </main>
}
