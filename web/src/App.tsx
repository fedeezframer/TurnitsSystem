import React, { lazy, Suspense } from "react"
import { Link, Navigate, Route, Routes, useParams, useLocation } from "react-router"
import { appConfig } from "./config"
import Receipt from "./pages/Receipt"
import ResetPassword from "./pages/ResetPassword"
import BrandPreloader, { PublicBookingLoaderContext, StartupRouteReady } from "./components/BrandPreloader"
import { PaymentSpinner } from "./components/PaymentSpinner"
import AppGateway from "./pages/AppGateway"
import { loadBrowse, loadPanel } from "./shared/session-routes"
import { isBusinessSession, storedSessionToken } from "./shared/consultation-session.js"
import { applyAccountAppearance, defaultPreferences, fetchAccountPreferences } from "./shared/account-preferences"
import { selectStoredSession } from "./shared/session-startup"

const Login = lazy(() => import("./migrated/Login"))
const Register = lazy(() => import("./migrated/Register"))
const Browse = lazy(loadBrowse)
const Booking = lazy(() => import("./migrated/Booking"))
const Panel = lazy(loadPanel)
const Home = lazy(() => import("./pages/Home"))
const Legal = lazy(() => import("./pages/Legal"))
const PublicPlans = lazy(() => import("./pages/PublicPlans"))
const Store = lazy(() => import("./pages/Store"))
const Internal = lazy(() => import("./migrated/public/AdminStats"))
const Reschedule = lazy(() => import("./pages/Reschedule"))
const AnimationTest = lazy(() => import("./pages/AnimationTest"))
const BusinessLanding = lazy(() => import("./pages/BusinessLanding"))
const MembershipPage = lazy(() => import("./pages/MembershipPage"))
const MembershipCheckout = lazy(() => import("./pages/MembershipCheckout"))
const QuoteAvailability = lazy(() => import("./pages/QuoteAvailability"))
const BusinessAccount = lazy(() => import("./pages/BusinessAccount"))

function LegacyRenewalRedirect() {
  const { search } = useLocation()
  const status = new URLSearchParams(search).get("status")
  const query = new URLSearchParams({ seccion: "plan" })
  if (status?.startsWith("renovacion_")) query.set("status", status)
  return <Navigate to={`/app/cuenta?${query}`} replace />
}

function PublicBookingLoading({ children }: { children: React.ReactNode }) {
  return <PublicBookingLoaderContext.Provider value={true}>
    <Suspense fallback={<BrandPreloader />}>{children}</Suspense>
  </PublicBookingLoaderContext.Provider>
}

function PanelRoute() {
  return <Panel {...appConfig.panel} baseUrl={appConfig.apiUrl} accentColor={appConfig.accentColor} logoImage={appConfig.logoUrl} mpClientId={appConfig.mpClientId} logoutUrl="/login" style={{ width: "100%", minHeight: "100dvh" }} />
}
function LegacyConsultationsRoute() {
  const location = useLocation()
  if (!appConfig.consumerAccountsEnabled && !isBusinessSession()) return <Navigate to="/" replace />
  if (!appConfig.quoteBookingEnabled) return <Navigate to="/browse" replace />
  const business = isBusinessSession()
  if (!storedSessionToken()) {
    const login = new URLSearchParams({ tipo: business ? "negocio" : "usuario", volver: `/consultas${location.search}` })
    return <Navigate to={`/login?${login}`} replace />
  }
  const destination = new URLSearchParams(location.search)
  if (business) {
    destination.delete("vista")
    destination.set("seccion", "consultas")
    let slug = ""
    try { slug = localStorage.getItem("user_slug") || "" } catch {}
    return <Navigate to={`/panel${slug ? `/${encodeURIComponent(slug)}` : ""}?${destination}`} replace />
  }
  destination.delete("seccion")
  destination.set("vista", "mensajes")
  return <Navigate to={`/browse?${destination}`} replace />
}
function LegacyProfileRedirect({ publications = false }: { publications?: boolean }) {
  const { slug } = useParams()
  const location = useLocation()
  const anchor = publications || /publica|gallery/.test(location.hash) ? "#bl-works" : location.hash === "#perfil-reviews" ? "#bl-reviews" : ""
  return <Navigate to={`/${encodeURIComponent(slug || "")}${anchor}`} replace />
}
function BookingRoute() {
  const { slug: pathSlug } = useParams()
  const location = useLocation()
  let slug = pathSlug || new URLSearchParams(location.search).get("u") || ""
  if (!slug) { try { slug = localStorage.getItem("user_slug") || "" } catch {} }
  slug = slug.trim().toLowerCase()
  const [loadedBusiness, setLoadedBusiness] = React.useState<{ slug: string; data: any } | null>(null)
  const business = loadedBusiness?.slug === slug ? loadedBusiness.data : null
  const [error, setError] = React.useState(false)
  const [retry, setRetry] = React.useState(0)
  React.useEffect(() => {
    if (!slug) return
    const controller = new AbortController(); setLoadedBusiness(null); setError(false)
    fetch(`${appConfig.apiUrl}/negocio/${encodeURIComponent(slug)}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw Error("Negocio no disponible")
      const data = await response.json()
      if (!response.ok || !data.success || !data.negocio) throw Error("Negocio no disponible")
      if (!controller.signal.aborted) setLoadedBusiness({ slug, data: { ...data.negocio, suspendido: !!data.suspendido } })
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [slug, retry])
  if (slug) {
    if (error) return <main className="app-page"><section className="app-card"><h1>No pudimos abrir la agenda</h1><button onClick={() => setRetry(value => value + 1)}>Reintentar</button></section></main>
    if (!business) return <BrandPreloader />
    if (business.suspendido) return <main className="app-page"><section className="app-card"><h1>Esta agenda no se encuentra disponible por ahora</h1><p>Volvé a intentarlo más tarde.</p></section></main>
    if (new URLSearchParams(location.search).has("suscripcion")) return <MembershipCheckout key={slug} slug={slug} business={business} />
    if (business.modo_agenda === "presupuesto") {
      if (appConfig.quoteBookingEnabled) return <QuoteAvailability slug={slug} business={business} />
      return <main className="app-page"><section className="app-card"><h1>Agenda no disponible por ahora</h1><p>Este tipo de agenda está pausado temporalmente.</p><Link className="app-button" to="/browse">Volver a Browse</Link></section></main>
    }
  }
  return <Booking {...appConfig.booking} baseUrl={appConfig.apiUrl} manualSlug={slug || ""} initialBusiness={business} useNegocioTheme={true} />
}
function MissingPage() {
  return <div className="app-page"><section className="app-card"><img className="app-brand" src={appConfig.logoUrl} alt="Turnits" /><h1>Página no encontrada</h1><p>Revisá el enlace o volvé a iniciar sesión.</p><Link className="app-button" to="/login">Ir al login</Link></section></div>
}
function CustomerExperiencePaused() {
  return <main className="app-page"><section className="app-card" aria-labelledby="customer-experience-title"><img className="app-brand" src={appConfig.logoUrl} alt="Turnits" /><p style={{ margin: "0 0 8px", color: "#1b6b1a", fontSize: 12, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase" }}>Turnits para clientes</p><h1 id="customer-experience-title">Estamos sumando negocios</h1><p>Primero estamos armando una buena oferta de agendas. Muy pronto vas a poder descubrir negocios y gestionar tus turnos desde acá.</p><Link className="app-button" to="/registro/negocio">Sumá tu negocio a Turnits</Link><p style={{ marginTop: 16 }}><Link to="/">Volver al inicio</Link></p></section></main>
}
function RegisterPage({ accountType = "usuario" }: { accountType?: "usuario" | "negocio" }) {
  const location = useLocation()
  if (accountType === "usuario" && !appConfig.consumerAccountsEnabled) return <Navigate to={`/registro/negocio${location.search}`} replace />
  if (accountType === "usuario" && new URLSearchParams(location.search).get("tipo") === "negocio") return <Navigate to={`/registro/negocio${location.search}`} replace />
  return <Register {...appConfig.register} baseUrl={appConfig.apiUrl} logoUrl={appConfig.registerLogoUrl} termsUrl="/terminos" privacyUrl="/privacidad" accountType={accountType} />
}
function BusinessRegisterRedirect() {
  const location = useLocation()
  const query = new URLSearchParams(location.search)
  query.delete("tipo")
  return <Navigate to={`/registro/negocio${query.size ? `?${query}` : ""}`} replace />
}
export default function App() {
  const location = useLocation()
  const loginType = new URLSearchParams(location.search).get("tipo")
  React.useEffect(() => {
    const view = location.pathname.startsWith("/panel") ? "panel" : location.pathname === "/app/cuenta" ? "account" : ""
    const session = view ? selectStoredSession() : null
    if (!session?.slug || (session.role && session.role !== "owner")) { applyAccountAppearance(defaultPreferences.appearance, view); return }
    const controller = new AbortController()
    fetchAccountPreferences(appConfig.apiUrl, session, controller.signal)
      .then(data => { if (!controller.signal.aborted) applyAccountAppearance(data.appearance, view) })
      .catch(() => { if (!controller.signal.aborted) applyAccountAppearance(defaultPreferences.appearance, view) })
    return () => controller.abort()
  }, [location.pathname])
  return <Suspense fallback={<BrandPreloader />}><style>{`
    html[data-turnits-ui-font=sans] #root,html[data-turnits-ui-font=sans] #root *{font-family:Arial,Helvetica,sans-serif!important}
    html[data-turnits-ui-font=serif] #root,html[data-turnits-ui-font=serif] #root *{font-family:Georgia,serif!important}
    html[data-turnits-ui-large-text=true] #root{zoom:1.08}
    html[data-turnits-ui-high-contrast=true] #root{filter:contrast(1.24)}
    html[data-turnits-ui-page=panel][data-turnits-ui-theme=dark] #root{filter:invert(1) hue-rotate(180deg)}
    html[data-turnits-ui-page=panel][data-turnits-ui-theme=dark][data-turnits-ui-high-contrast=true] #root{filter:invert(1) hue-rotate(180deg) contrast(1.24)}
    html[data-turnits-ui-page=panel][data-turnits-ui-theme=dark] img,html[data-turnits-ui-page=panel][data-turnits-ui-theme=dark] video,html[data-turnits-ui-page=panel][data-turnits-ui-theme=dark] canvas{filter:invert(1) hue-rotate(180deg)}
    html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-page,html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-sidebar{background:#222!important;color:#f7f7f7!important}
    html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-page [data-account-row]{border-bottom-color:#666!important}
    html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-page img:not([src*="mercado-pago"]){filter:invert(1)}
    html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-page button[aria-current=page] img{filter:invert(45%) sepia(48%) saturate(711%) hue-rotate(79deg)!important}
    html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] body{background:#222}
    html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-page p:not([role=alert]){color:#bdbdbd!important}
    html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-page input,html[data-turnits-ui-page=account][data-turnits-ui-theme=dark] .turnits-account-page select{background:#292929!important;color:#fff!important;border-color:#999!important}
  `}</style>{appConfig.staging && location.pathname !== "/consultas" && <div role="status" style={{position:"relative",zIndex:10000,padding:"8px 16px",textAlign:"center",background:"#fff0b3",color:"#604700",font:"600 13px Arial,sans-serif"}}>TURNITS TEST · Datos de prueba · Sin cobros reales · Funciones en desarrollo</div>}<Routes>
    <Route path="/" element={<Home />} />
    <Route path="/login" element={!appConfig.consumerAccountsEnabled && loginType === "usuario" ? <Navigate to="/" replace /> : <Login {...appConfig.login} apiUrl={appConfig.apiUrl} registerUrl="/registro" logoUrl={appConfig.loginLogoUrl} accentColor={appConfig.accentColor} />} />
    <Route path="/registro" element={<BusinessRegisterRedirect />} />
    <Route path="/registro/negocio" element={<RegisterPage accountType="negocio" />} />
    <Route path="/registro/negocios" element={<Navigate to={`/registro/negocio${window.location.search}`} replace />} />
    <Route path="/register" element={<Navigate to={`/registro/negocio${window.location.search}`} replace />} />
    <Route path="/browse" element={appConfig.customerExperienceEnabled && appConfig.consumerAccountsEnabled ? <Browse /> : <Navigate to="/" replace />} />
    <Route path="/consultas" element={<LegacyConsultationsRoute />} />
    <Route path="/panel" element={<PanelRoute />} />
    <Route path="/panel/:slug" element={<PanelRoute />} />
    <Route path="/app/cuenta" element={<Suspense fallback={<main className="app-page"><PaymentSpinner label="Cargando tu cuenta…" /></main>}><BusinessAccount /></Suspense>} />
    <Route path="/renovar" element={<LegacyRenewalRedirect />} />
    <Route path="/agenda" element={<PublicBookingLoading><BookingRoute /></PublicBookingLoading>} />
    <Route path="/agenda/:slug" element={<PublicBookingLoading><BookingRoute /></PublicBookingLoading>} />
    <Route path="/suscripciones/:slug" element={<PublicBookingLoading><MembershipPage /></PublicBookingLoading>} />
    <Route path="/planes" element={<PublicPlans />} />
    <Route path="/perfil/:slug" element={<LegacyProfileRedirect />} />
    <Route path="/perfil/:slug/publicaciones" element={<LegacyProfileRedirect publications />} />
    <Route path="/store-login" element={<Store />} />
    <Route path="/app" element={<AppGateway />} />
    <Route path="/internal" element={<Internal loginPath="/login" refreshSeconds={60} />} />
    <Route path="/reprogramar" element={<Reschedule />} />
    <Route path="/login-test" element={<Navigate to={`/login${window.location.search}`} replace />} />
    <Route path="/register-test" element={<Navigate to={`/registro/negocio${window.location.search}`} replace />} />
    <Route path="/panel-test/:slug?" element={<PanelRoute />} />
    <Route path="/agenda-test/:slug?" element={<PublicBookingLoading><BookingRoute /></PublicBookingLoading>} />
    <Route path="/test" element={<AnimationTest />} />
    <Route path="/success" element={<Receipt />} />
    <Route path="/sucess" element={<Receipt />} />
    <Route path="/pendiente" element={<Receipt />} />
    <Route path="/error" element={<Receipt failed />} />
    <Route path="/alert" element={<Receipt failed />} />
    <Route path="/terminos" element={<Legal document="terms" />} />
    <Route path="/terminos-y-condiciones" element={<Legal document="terms" />} />
    <Route path="/privacidad" element={<Legal document="privacy" />} />
    <Route path="/politica-de-privacidad" element={<Legal document="privacy" />} />
    <Route path="/cambiar-contraseña" element={<ResetPassword />} />
    <Route path="/cambiar-contrasena" element={<ResetPassword />} />
    {/* turnits.com/{slug}: las rutas fijas de arriba tienen prioridad sobre este comodín. */}
    <Route path="/:slug" element={<PublicBookingLoading><BusinessLanding /></PublicBookingLoading>} />
    <Route path="*" element={<MissingPage />} />
  </Routes><StartupRouteReady /></Suspense>
}
