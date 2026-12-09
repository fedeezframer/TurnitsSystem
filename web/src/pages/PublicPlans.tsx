import { useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Link, useNavigate } from "react-router"
import { appConfig } from "../config"
import { MenuCuentaPlanesModal } from "../migrated/panel/cuenta"
import { selectStoredSession } from "../shared/session-startup"
import markup from "../published/planes.html?raw"
import "../published/planes.css"
import "./published.css"
import { usePublishedPage } from "./usePublishedPage"

const comparison = '<div class="framer-ben9o3">'
const pageMarkup = markup.replace(comparison, '<div id="turnits-plan-catalog"></div>' + comparison)
const loginPath = "/login?tipo=negocio&volver=%2Fplanes"

export default function PublicPlans() {
  const root = useRef<HTMLDivElement>(null)
  const [slot, setSlot] = useState<Element | null>(null)
  const navigate = useNavigate()
  const session = selectStoredSession()
  const owner = session?.slug && (!session.role || session.role === "owner") ? session : null
  usePublishedPage(root, "Turnits | Planes y precios")
  useLayoutEffect(() => { setSlot(root.current?.querySelector("#turnits-plan-catalog") || null) }, [])
  return <main className="published-planes">
    <div ref={root} dangerouslySetInnerHTML={{ __html: pageMarkup }} />
    {slot && createPortal(<section className="turnits-public-plan-catalog" aria-label="Elegí tu plan">
      {session && !owner ? <p className="turnits-plan-owner-note">Ingresá como titular del negocio para cambiar el plan. <Link to={loginPath}>Iniciar sesión</Link></p> : null}
      <MenuCuentaPlanesModal key={owner?.token || "public"} api={appConfig.apiUrl} checkoutLogo={appConfig.logoUrl}
        publicPage sessionCatalog={owner ? { slug: owner.slug, token: owner.token } : undefined}
        onGuestSelect={() => navigate(loginPath)} />
    </section>, slot)}
  </main>
}
