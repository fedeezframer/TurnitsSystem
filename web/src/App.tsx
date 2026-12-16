import React, { lazy, Suspense } from "react"
import { Link, Navigate, Route, Routes, useParams, useLocation } from "react-router"
import { appConfig } from "./config"
import Receipt from "./pages/Receipt"
import ResetPassword from "./pages/ResetPassword"
import BrandPreloader, { StartupRouteReady } from "./components/BrandPreloader"
import AppGateway from "./pages/AppGateway"
import { loadBrowse, loadPanel } from "./shared/session-routes"

const Login = lazy(() => import("./migrated/Login"))
const Register = lazy(() => import("./migrated/Register"))
const Browse = lazy(loadBrowse)
const Booking = lazy(() => import("./migrated/Booking"))
const Panel = lazy(loadPanel)
const Home = lazy(() => import("./pages/Home"))
const MarketingLab = lazy(() => import("./pages/MarketingLab"))
const Legal = lazy(() => import("./pages/Legal"))
const PublicPlans = lazy(() => import("./pages/PublicPlans"))
const Store = lazy(() => import("./pages/Store"))
const Internal = lazy(() => import("./migrated/public/AdminStats"))
const Reschedule = lazy(() => import("./pages/Reschedule"))
const AnimationTest = lazy(() => import("./pages/AnimationTest"))
const BusinessProfile = lazy(() => import("./pages/BusinessProfile"))
const Consultations = lazy(() => import("./pages/Consultations"))
const QuoteAvailability = lazy(() => import("./pages/QuoteAvailability"))

function PanelRoute() {
  return <Panel {...appConfig.panel} baseUrl={appConfig.apiUrl} accentColor={appConfig.accentColor} logoImage={appConfig.logoUrl} mpClientId={appConfig.mpClientId} logoutUrl="/login" style={{ width: "100%", minHeight: "100dvh" }} />
}
function RenewRoute() {
  const query = new URLSearchParams(window.location.search)
  const slug = query.get("u") || query.get("slug") || localStorage.getItem("user_slug") || ""
  if (!slug) return <Navigate to="/login" replace />
  query.set("planes", "actual")
  return <Navigate to={`/panel/${encodeURIComponent(slug)}?${query}`} replace />
}
function BookingRoute() {
  const { slug: pathSlug } = useParams()
  const location = useLocation()
  let slug = pathSlug || new URLSearchParams(location.search).get("u") || ""
  if (!slug) { try { slug = localStorage.getItem("user_slug") || "" } catch {} }
  slug = slug.trim().toLowerCase()
  const [business, setBusiness] = React.useState<any>(null)
  const [error, setError] = React.useState(false)
  const [retry, setRetry] = React.useState(0)
  React.useEffect(() => {
    if (!appConfig.quoteBookingEnabled || !slug) return
    const controller = new AbortController(); setBusiness(null); setError(false)
    fetch(`${appConfig.apiUrl}/negocio/${encodeURIComponent(slug)}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw Error("Negocio no disponible")
      const data = await response.json()
      if (!response.ok || !data.success || !data.negocio) throw Error("Negocio no disponible")
      if (!controller.signal.aborted) setBusiness({ ...data.negocio, suspendido: data.suspendido })
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [slug, retry])
  if (appConfig.quoteBookingEnabled && slug) {
    if (error) return <main className="app-page"><section className="app-card"><h1>No pudimos abrir la agenda</h1><button onClick={() => setRetry(value => value + 1)}>Reintentar</button></section></main>
    if (!business) return <BrandPreloader />
    if (!business.suspendido && business.modo_agenda === "presupuesto") return <QuoteAvailability slug={slug} business={business} />
  }
  return <Booking {...appConfig.booking} baseUrl={appConfig.apiUrl} manualSlug={slug || ""} useNegocioTheme={true} />
}
function MissingPage() {
  return <div className="app-page"><section className="app-card"><img className="app-brand" src={appConfig.logoUrl} alt="Turnits" /><h1>Página no encontrada</h1><p>Revisá el enlace o volvé a iniciar sesión.</p><Link className="app-button" to="/login">Ir al login</Link></section></div>
}
export default function App() {
  const location = useLocation()
  return <Suspense fallback={<BrandPreloader />}>{appConfig.staging && location.pathname !== "/consultas" && <div role="status" style={{position:"relative",zIndex:10000,padding:"8px 16px",textAlign:"center",background:"#fff0b3",color:"#604700",font:"600 13px Arial,sans-serif"}}>TURNITS TEST · Datos de prueba · Sin cobros reales · Funciones en desarrollo</div>}<Routes>
    <Route path="/" element={<Home />} />
    {appConfig.staging && <Route path="/landing-lab" element={<MarketingLab landing />} />}
    {appConfig.staging && <Route path="/panel-lab/turnits" element={<Navigate to={`/panel/turnits${location.search}${location.hash}`} replace />} />}
    <Route path="/login" element={<Login {...appConfig.login} apiUrl={appConfig.apiUrl} registerUrl="/registro" logoUrl={appConfig.loginLogoUrl} accentColor={appConfig.accentColor} />} />
    <Route path="/registro" element={<Register {...appConfig.register} baseUrl={appConfig.apiUrl} logoUrl={appConfig.registerLogoUrl} termsUrl="/terminos" privacyUrl="/privacidad" />} />
    <Route path="/register" element={<Navigate to={`/registro${window.location.search}`} replace />} />
    <Route path="/browse" element={<Browse />} />
    <Route path="/consultas" element={<Consultations />} />
    <Route path="/panel" element={<PanelRoute />} />
    <Route path="/panel/:slug" element={<PanelRoute />} />
    <Route path="/renovar" element={<RenewRoute />} />
    <Route path="/agenda" element={<BookingRoute />} />
    <Route path="/agenda/:slug" element={<BookingRoute />} />
    <Route path="/planes" element={appConfig.staging ? <MarketingLab /> : <PublicPlans />} />
    <Route path="/perfil/:slug" element={<BusinessProfile />} />
    <Route path="/perfil/:slug/publicaciones" element={<BusinessProfile publications />} />
    <Route path="/store-login" element={<Store />} />
    <Route path="/app" element={<AppGateway />} />
    <Route path="/internal" element={<Internal loginPath="/login" refreshSeconds={60} />} />
    <Route path="/reprogramar" element={<Reschedule />} />
    <Route path="/login-test" element={<Navigate to={`/login${window.location.search}`} replace />} />
    <Route path="/register-test" element={<Navigate to={`/registro${window.location.search}`} replace />} />
    <Route path="/panel-test/:slug?" element={<PanelRoute />} />
    <Route path="/agenda-test/:slug?" element={<BookingRoute />} />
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
    <Route path="*" element={<MissingPage />} />
  </Routes><StartupRouteReady /></Suspense>
}
