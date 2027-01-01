import { useOverlayScrollLock } from "../../components/useOverlayScrollLock"
import { OverlayFade } from "../../components/OverlayFade"
import { BackButton } from "../../components/BackButton"
import { fetchPanelRead } from "../../shared/panel-requests"
import { PaymentSpinner } from "../../components/PaymentSpinner"
import { loadBookingMpSdk } from "../../shared/booking-mp-sdk.js"
import { appConfig } from "../../config"
import { platformCheckoutPath } from "../../shared/platform-checkout-path"
import { precargarCreditos } from "./creditos-saldo"
import * as React from "react"
import {
    useState,
    useEffect,
    useRef,
    useCallback,
    useLayoutEffect,
} from "react"
import { motion, AnimatePresence, useReducedMotion } from "framer-motion"
import { createPortal } from "react-dom"
import { useNavigate } from "react-router"
import { MenuCuenta_FONT, MenuFooter_getSlug, MenuFooter_getToken, MenuFooter_cerrarSesion, MenuCuenta_Z, MenuCuentaGraciasImagen, MenuCuentaReduccionImagen, MenuCuentaGraciasPreviewCSS, safeLocalStorage, MenuCuenta_FLY_W, MenuCuenta_TERMINOS_URL, MenuCuenta_PRIVACIDAD_URL, MenuCuenta_SHADOW, MenuUserAvatar, MenuFooter_useLogoNegocio, MenuFooter_useSoporte, OnboardingNube_FONT_DISPLAY, OnboardingNube_ACCENT, OnboardingNube_HAIRLINE, OnboardingNube_FONT_BODY, OnboardingNube_INK, OnboardingNube_MUTED } from "./common"
import { TurnitsPlanIcon } from "./shared"
import { UserGreeting, PlanEstado, BotonNotificaciones, NotificacionesPanel } from "./inicio"

const CreditosCuenta = React.lazy(() => import("./creditos-cuenta"))
const MenuFooterCreditos = React.lazy(() => import("./creditos-resumen"))

function MenuFooterIconButton({
    icon,
    defaultIcon,
    onClick,
    ariaLabel,
    size = 34,
}: {
    icon?: string
    defaultIcon: React.ReactElement
    onClick: () => void
    ariaLabel: string
    size?: number
}) {
    const [hover, setHover] = React.useState(false)
    return (
        <motion.button
            onClick={onClick}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            whileTap={{ scale: 0.92 }}
            aria-label={ariaLabel}
            title={ariaLabel}
            style={{
                width: size,
                height: size,
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 9,
                border: `1px solid ${hover ? "#cbd5e1" : "#e5e9f0"}`,
                background: hover ? "#f8fafc" : "#ffffff",
                color: "#475569",
                cursor: "pointer",
                transition: "background 0.15s ease, border-color 0.15s ease",
            }}
        >
            {icon ? (
                <img
                    src={icon}
                    alt={ariaLabel}
                    style={{ width: 17, height: 17, objectFit: "contain" }}
                />
            ) : (
                defaultIcon
            )}
        </motion.button>
    )
}

const MenuFooterSoporteIcon = (
    <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
    >
        <path d="M4 13v-1a8 8 0 0 1 16 0v1" />
        <rect x="2.5" y="13" width="5" height="6.5" rx="2" />
        <rect x="16.5" y="13" width="5" height="6.5" rx="2" />
        <path d="M20 19.5a4 4 0 0 1-4 4h-2.5" />
    </svg>
)

const MenuFooterLogoutIcon = (
    <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
    >
        <path d="M15 4h2.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H15" />
        <path d="M10 8l-4 4 4 4" />
        <path d="M6 12h12" />
    </svg>
)

function MenuCuentaSvg({
    children,
    size = 17,
    style,
}: {
    children: React.ReactNode
    size?: number
    style?: React.CSSProperties
}) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{ flexShrink: 0, ...style }}
        >
            {children}
        </svg>
    )
}

const MenuCuentaIconPlanes = (
    <MenuCuentaSvg>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 16V8" />
        <path d="M8.5 11.5L12 8l3.5 3.5" />
    </MenuCuentaSvg>
)

const MenuCuentaIconInfo = (
    <MenuCuentaSvg>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5" />
        <path d="M12 8h.01" />
    </MenuCuentaSvg>
)

const MenuCuentaIconTrash = (
    <MenuCuentaSvg>
        <path d="M4 7h16" />
        <path d="M9 7V4.5h6V7" />
        <path d="M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
        <path d="M10 11v6" />
        <path d="M14 11v6" />
    </MenuCuentaSvg>
)

const MenuCuentaIconExterno = (
    <MenuCuentaSvg size={15}>
        <path d="M14 4h6v6" />
        <path d="M20 4l-9 9" />
        <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </MenuCuentaSvg>
)

function MenuCuentaItem({
    icon,
    label,
    onClick,
    right,
    danger,
    active,
    innerRef,
}: {
    icon?: React.ReactNode
    label: string
    onClick: () => void
    right?: React.ReactNode
    danger?: boolean
    active?: boolean
    innerRef?: React.Ref<HTMLButtonElement>
}) {
    const [hover, setHover] = React.useState(false)
    return (
        <button
            ref={innerRef}
            type="button"
            role="menuitem"
            onClick={onClick}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                width: "100%",
                height: 38,
                padding: "0 10px",
                border: "none",
                borderRadius: 9,
                background:
                    hover || active
                        ? danger
                            ? "#fef2f2"
                            : "#f1f5f9"
                        : "transparent",
                color: danger ? "#dc2626" : "#0f172a",
                fontSize: 13.5,
                fontWeight: 500,
                fontFamily: MenuCuenta_FONT,
                textAlign: "left",
                cursor: "pointer",
                transition: "background 0.12s ease",
            }}
        >
            {icon && (
                <span
                    style={{
                        display: "flex",
                        flexShrink: 0,
                        color: danger ? "#dc2626" : "#475569",
                    }}
                >
                    {icon}
                </span>
            )}
            <span
                style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                }}
            >
                {label}
            </span>
            {right && (
                <span
                    style={{
                        display: "flex",
                        flexShrink: 0,
                        color: "#94a3b8",
                    }}
                >
                    {right}
                </span>
            )}
        </button>
    )
}

const MenuCuentaDivider = (
    <div style={{ height: 1, background: "#eef1f6", margin: "6px 4px" }} />
)

function MenuCuentaEliminarModal({
    api,
    email,
    plan,
    logoutUrl,
    onClose,
    session,
}: {
    api: string
    email: string
    plan: string
    logoutUrl: string
    onClose: () => void
    session?: { slug: string; token: string }
}) {
    const [password, setPassword] = React.useState("")
    const [cargando, setCargando] = React.useState(false)
    const [error, setError] = React.useState("")
    const inputRef = React.useRef<HTMLInputElement>(null)

    React.useEffect(() => {
        const t = setTimeout(() => inputRef.current?.focus(), 60)
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !cargando) onClose()
        }
        document.addEventListener("keydown", onKey)
        return () => {
            clearTimeout(t)
            document.removeEventListener("keydown", onKey)
        }
    }, [cargando, onClose])

    const eliminar = async () => {
        if (cargando) return
        if (!password) {
            setError("Ingresá tu contraseña para confirmar.")
            return
        }
        const slug = session?.slug || MenuFooter_getSlug()
        const token = session?.token || MenuFooter_getToken()
        if (!slug || !token) {
            setError("Tu sesión expiró. Volvé a iniciar sesión.")
            return
        }
        setCargando(true)
        setError("")
        try {
            const res = await fetch(`${api}/cuenta/eliminar/${encodeURIComponent(slug)}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ password }),
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok && data?.success) {
                // Cuenta borrada: limpia la sesión (y lo guardado por slug)
                // y vuelve al login.
                MenuFooter_cerrarSesion(logoutUrl, true)
                return
            }
            setError(
                data?.error || "No se pudo eliminar la cuenta. Probá de nuevo."
            )
        } catch {
            setError("No se pudo conectar con el servidor. Probá de nuevo.")
        }
        setCargando(false)
    }

    return (
        <OverlayFade
            onMouseDown={(e) => {
                if (e.target === e.currentTarget && !cargando) onClose()
            }}
            style={{
                position: "fixed",
                inset: 0,
                zIndex: MenuCuenta_Z + 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 16,
                boxSizing: "border-box",
                background: "rgba(15,23,42,0.45)",
                fontFamily: MenuCuenta_FONT,
            }}
        >
            <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Eliminar cuenta"
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                style={{
                    width: "100%",
                    maxWidth: 420,
                    boxSizing: "border-box",
                    padding: 22,
                    background: "#ffffff",
                    borderRadius: 18,
                    boxShadow: "0 24px 60px rgba(15,23,42,0.28)",
                }}
            >
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        marginBottom: 12,
                    }}
                >
                    <div
                        style={{
                            width: 38,
                            height: 38,
                            borderRadius: 12,
                            background: "#fef2f2",
                            color: "#dc2626",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                        }}
                    >
                        {MenuCuentaIconTrash}
                    </div>
                    <div
                        style={{
                            fontSize: 17,
                            fontWeight: 700,
                            color: "#0f172a",
                        }}
                    >
                        Eliminar cuenta
                    </div>
                </div>

                <p
                    style={{
                        margin: "0 0 10px",
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        color: "#475569",
                    }}
                >
                    Vas a borrar tu negocio y todo lo que tiene adentro: turnos,
                    servicios, equipo, extras y configuración. Esta acción es
                    permanente y no se puede deshacer.
                    {plan === "basico" &&
                        " Tu plan Básico también se pierde."}
                </p>

                {email && (
                    <p
                        style={{
                            margin: "0 0 14px",
                            fontSize: 12.5,
                            color: "#64748b",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                        }}
                    >
                        Cuenta:{" "}
                        <strong style={{ color: "#0f172a" }}>{email}</strong>
                    </p>
                )}

                <label
                    style={{
                        display: "block",
                        marginBottom: 6,
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: "#0f172a",
                    }}
                >
                    Para confirmar, ingresá tu contraseña
                </label>
                <input
                    ref={inputRef}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    disabled={cargando}
                    onChange={(e) => {
                        setPassword(e.target.value)
                        if (error) setError("")
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") eliminar()
                    }}
                    placeholder="Contraseña"
                    style={{
                        width: "100%",
                        height: 42,
                        boxSizing: "border-box",
                        padding: "0 12px",
                        borderRadius: 10,
                        border: `1px solid ${error ? "#dc2626" : "#e2e8f0"}`,
                        outline: "none",
                        fontSize: 16, // 16px evita el zoom automático en iOS
                        fontFamily: MenuCuenta_FONT,
                        color: "#0f172a",
                        background: cargando ? "#f8fafc" : "#ffffff",
                    }}
                />
                {error && (
                    <div
                        style={{
                            marginTop: 8,
                            fontSize: 12.5,
                            color: "#dc2626",
                        }}
                    >
                        {error}
                    </div>
                )}

                <div
                    style={{
                        display: "flex",
                        gap: 10,
                        marginTop: 18,
                        justifyContent: "flex-end",
                    }}
                >
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={cargando}
                        style={{
                            height: 40,
                            padding: "0 16px",
                            borderRadius: 10,
                            border: "1px solid #e2e8f0",
                            background: "#ffffff",
                            color: "#0f172a",
                            fontSize: 13.5,
                            fontWeight: 600,
                            fontFamily: MenuCuenta_FONT,
                            cursor: cargando ? "default" : "pointer",
                            opacity: cargando ? 0.6 : 1,
                        }}
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={eliminar}
                        disabled={cargando || !password}
                        style={{
                            height: 40,
                            padding: "0 16px",
                            borderRadius: 10,
                            border: "none",
                            background: "#dc2626",
                            color: "#ffffff",
                            fontSize: 13.5,
                            fontWeight: 700,
                            fontFamily: MenuCuenta_FONT,
                            cursor:
                                cargando || !password ? "default" : "pointer",
                            opacity: cargando || !password ? 0.55 : 1,
                        }}
                    >
                        {cargando ? "Eliminando…" : "Eliminar cuenta"}
                    </button>
                </div>
            </motion.div>
        </OverlayFade>
    )
}

function MenuCuentaCheckoutLock() {
    return <svg width="15" height="17" viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="4" y="10" width="12" height="11" rx="2" /><path d="M6.5 10V6.5a3.5 3.5 0 0 1 7 0V10M10 14v3" /></svg>
}

function MenuCuentaCheckoutBrand({ logo }: { logo?: string }) {
    return <div className="tn-checkout-brand" aria-label="Turnits">
        {logo ? <img src={logo} alt="turnits" /> : <><svg width="39" height="39" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="24" cy="21" r="13" /><path d="m18 19 5 4 8-9M12 25C-1 39 19 40 35 29S48 11 35 16M11 32c9 3 22-3 29-12" /></svg><span>turnits</span></>}
    </div>
}

type CheckoutAutomatic = {
    disponible: boolean
    suscripcion: { checkout_id: string; plan: string; estado: string; enlace: string | null } | null
}

function MenuCuentaPlanTarjeta({ compra, busy, onSubmit, onError }: any) {
    const container = React.useRef("turnits-plan-card-" + Math.random().toString(36).slice(2))
    const callbacks = React.useRef({ onSubmit, onError })
    callbacks.current = { onSubmit, onError }
    const [ready, setReady] = React.useState(false)
    const [slow, setSlow] = React.useState(false)
    const [loadError, setLoadError] = React.useState("")
    const [retry, setRetry] = React.useState(0)
    const sending = React.useRef(false)
    React.useEffect(() => {
        if (!compra?.id || !compra.public_key || compra.status !== "nuevo") return
        let cancelled = false, controller: any = null, formReady = false, timedOut = false
        setReady(false); setSlow(false); setLoadError("")
        const slowTimer = window.setTimeout(() => { if (!cancelled && !formReady) setSlow(true) }, 8000)
        const stopTimers = () => { window.clearTimeout(slowTimer); window.clearTimeout(deadline) }
        const deadline = window.setTimeout(() => {
            if (!cancelled && !formReady) {
                timedOut = true
                setLoadError("El formulario está tardando demasiado. Reintentá o volvé para elegir Mercado Pago.")
            }
        }, 25000)
        loadBookingMpSdk().then(async () => {
            if (cancelled || timedOut) return
            const mp = new (window as any).MercadoPago(compra.public_key, { locale: "es-AR" })
            const instance = await mp.bricks().create("cardPayment", container.current, {
                initialization: { amount: Number(compra.monto), payer: { email: compra.email } },
                customization: {
                    paymentMethods: { minInstallments: 1, maxInstallments: 1 },
                    visual: { hideFormTitle: true, style: { theme: "default", customVariables: { baseColor: "#196b1f", borderRadiusMedium: "12px" } } },
                },
                callbacks: {
                    onReady: () => {
                        if (cancelled || timedOut) return
                        formReady = true; stopTimers(); setReady(true); setSlow(false); setLoadError("")
                    },
                    onError: () => {
                        if (cancelled || timedOut) return
                        if (!formReady) { stopTimers(); setLoadError("No se pudo cargar el formulario seguro. Reintentá o elegí Mercado Pago.") }
                        else callbacks.current.onError("Revisá los datos de la tarjeta y del titular.")
                    },
                    onSubmit: async (card: any) => {
                        if (cancelled || timedOut || sending.current) throw new Error("Hay un pago en curso.")
                        if (!card?.token || !card.payment_method_id || Number(card.installments) !== 1) {
                            callbacks.current.onError("Revisá la tarjeta. Esta compra se realiza en un solo pago.")
                            throw new Error("Datos de tarjeta inválidos.")
                        }
                        sending.current = true
                        try { await callbacks.current.onSubmit(card) }
                        finally { sending.current = false }
                    },
                },
            })
            if (cancelled || timedOut) instance.unmount(); else controller = instance
        }).catch(() => {
            if (!cancelled && !timedOut) { stopTimers(); setLoadError("No se pudo cargar el formulario seguro. Reintentá o elegí Mercado Pago.") }
        })
        return () => { cancelled = true; stopTimers(); if (controller) Promise.resolve(controller.unmount()).catch(() => {}) }
    }, [compra?.id, compra?.public_key, compra?.monto, compra?.email, retry])
    return <div className="tn-checkout-card-form" aria-busy={busy || (!ready && !loadError)} style={{ display: compra?.status === "nuevo" ? "block" : "none" }}>
        {!ready && !loadError && <div role="status" style={{ marginBottom: 14 }}><PaymentSpinner label={slow ? "Mercado Pago está cargando el formulario..." : "Preparando pago seguro…"} /></div>}
        {loadError && <div role="alert" className="tn-checkout-message error">{loadError}<button type="button" disabled={busy} onClick={() => setRetry(n => n + 1)} className="tn-checkout-pay" style={{ marginTop: 12, width: "fit-content" }}>Reintentar</button></div>}
        <div id={container.current} style={{ minWidth: 0, display: loadError ? "none" : undefined }} />
    </div>
}

function MenuCuentaGraciasCalendario() {
    return <div className="tn-thanks-art"><img className="tn-thanks-illustration" src={MenuCuentaGraciasImagen} alt="Calendario celebrando" /></div>
}

function MenuCuentaGraciasPlanes({ logo, nombre, fecha }: { logo?: string; nombre: string; fecha: string }) {
    return <div className="tn-thanks-content">
        <div className="tn-thanks-brand"><MenuCuentaCheckoutBrand logo={logo} /></div>
        <div className="tn-thanks-copy"><h2 id="tn-planes-title">¡Gracias por renovar con Turnits!</h2><p>Tu pago se realizó correctamente. Tienes vigencia en el Plan {nombre}<br />hasta el {new Date(fecha).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}</p></div>
        <MenuCuentaGraciasCalendario />
    </div>
}

type InlinePlanCatalog = {
    slug: string
    token: string
    account: { plan: string; estado: string; fecha_vencimiento: string | null; compra?: { id: string } | null }
}

const planOrder = { gratis: 0, basico: 1, premium: 2 }
const mobilePlanOrder = { basico: 1, premium: 2, gratis: 3 }
const compactPlanLayout = "(max-width: 760px)"

function MenuCuentaPlanesModal({ api, checkoutLogo, planInicial, onClose, inlineCatalog, sessionCatalog, initialManage = false, onAutomaticChange, publicPage = false, onGuestSelect }: {
    api: string; checkoutLogo?: string; planInicial?: string; onClose?: () => void; inlineCatalog?: InlinePlanCatalog; sessionCatalog?: Pick<InlinePlanCatalog, "slug" | "token">; initialManage?: boolean; onAutomaticChange?: () => void; publicPage?: boolean; onGuestSelect?: (plan: string, periodo: string) => void
}) {
    const inline = Boolean(inlineCatalog) || publicPage
    const guest = publicPage && !sessionCatalog
    const checkoutOrigin = publicPage ? "planes" : inline ? "cuenta" : "panel"
    const inlineAccount = inlineCatalog?.account
    const [compact, setCompact] = React.useState(() =>
        inline && typeof window !== "undefined" && window.matchMedia(compactPlanLayout).matches
    )
    React.useEffect(() => {
        if (!inline) return
        const viewport = window.matchMedia(compactPlanLayout)
        const sync = () => setCompact(viewport.matches)
        sync()
        viewport.addEventListener("change", sync)
        return () => viewport.removeEventListener("change", sync)
    }, [inline])
    const [catalogo, setCatalogo] = React.useState<any[]>([])
    const [cuenta, setCuenta] = React.useState<any>(null)
    const [periodo, setPeriodo] = React.useState("mensual")
    const [avisoPlan, setAvisoPlan] = React.useState<any>(null)
    const [compra, setCompra] = React.useState<any>(null)
    const [ofertaElegida, setOfertaElegida] = React.useState<any>(null)
    const ofertaBilling = React.useRef<CheckoutAutomatic | null>(null)
    const [loading, setLoading] = React.useState(true)
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState("")
    const [mensaje, setMensaje] = React.useState("")
    const [planEnCurso, setPlanEnCurso] = React.useState("")
    const [automatica, setAutomatica] = React.useState<CheckoutAutomatic | null>(null)
    const [gestionRenovacion, setGestionRenovacion] = React.useState(initialManage)
    const busyRef = React.useRef(false)
    const billingInFlight = React.useRef<Promise<CheckoutAutomatic> | null>(null)
    const dialog = React.useRef<HTMLDivElement>(null)
    const reductionOverlay = inline && Boolean(avisoPlan)
    function closeReduction() { setAvisoPlan(null); setError("") }
    const mounted = React.useRef(true)
    const closeRef = React.useRef(onClose)
    closeRef.current = () => { if (compra?.status === "approved") { const url = new URL(window.location.href); url.searchParams.delete("status"); window.history.replaceState(window.history.state, "", url.toString()); window.location.reload() } else if (reductionOverlay) closeReduction(); else onClose?.() }
    const slug = inlineCatalog?.slug ?? sessionCatalog?.slug ?? MenuFooter_getSlug()
    const automaticPath = `/suscripcion/${encodeURIComponent(slug)}/automatica`
    const money = (n: number) => "$" + Number(n).toLocaleString("es-AR", { maximumFractionDigits: 2 })
    async function request(path: string, body?: any) {
        const token = inlineCatalog?.token ?? sessionCatalog?.token ?? MenuFooter_getToken()
        if (path !== "/planes" && (!slug || !token)) throw new Error("Tu sesión expiró. Volvé a iniciar sesión.")
        const response = await fetch(api + path, { method: body === undefined ? "GET" : "POST", cache: "no-store",
            headers: { ...(path !== "/planes" ? { Authorization: "Bearer " + token } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !data.success) {
            if (!publicPage && data.compra && mounted.current) { setCompra(data.compra) }
            const e: any = new Error(data.error || "No se pudo completar la operación.")
            e.status = data.status
            e.httpStatus = response.status
            throw e
        }
        return data
    }
    React.useEffect(() => {
        if (inline && !reductionOverlay) return
        const previous = document.activeElement as HTMLElement
        const overflow = document.body.style.overflow
        document.body.style.overflow = "hidden"
        dialog.current?.focus()
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !busyRef.current) closeRef.current()
            if (e.key !== "Tab") return
            const nodes = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), iframe, [tabindex="0"]') || []).filter(el => el.getClientRects().length)
            const first = nodes[0], last = nodes[nodes.length - 1]
            if (!first) { e.preventDefault(); dialog.current?.focus(); return }
            if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { e.preventDefault(); last.focus() }
            else if (!e.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { e.preventDefault(); first.focus() }
        }
        document.addEventListener("keydown", onKey)
        return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", onKey); if (previous?.isConnected) previous.focus() }
    }, [inline, reductionOverlay])
    React.useEffect(() => {
        mounted.current = true
        let active = true
        const retorno = new URLSearchParams(window.location.search).get("status")?.startsWith("renovacion_")
        const accountRequest = guest ? null : inlineAccount ?? request("/suscripcion/" + encodeURIComponent(slug) + (retorno ? "?retorno=1" : ""))
        const billingRequest = guest ? Promise.resolve(null) : request(automaticPath)
        billingInFlight.current = billingRequest
        const initialBilling = billingRequest.then(billing => {
            if (active) setAutomatica(billing)
            return billing
        }, () => null).finally(() => {
            if (billingInFlight.current === billingRequest) billingInFlight.current = null
        })
        const catalogRequest = request("/planes")
        if (publicPage) {
            catalogRequest.then(planes => {
                if (active) setCatalogo(planes.planes)
            }).catch(error => {
                if (active) setError(error.message)
            }).finally(() => {
                if (active) setLoading(false)
            })
            Promise.resolve(accountRequest).then(account => {
                if (active) { setCuenta(current => current ?? account); if (account?.compra) { setCompra(account.compra); setPeriodo(account.compra.periodo || "mensual") } }
            }).catch(error => {
                if (active && !busyRef.current) setError(error.message)
            })
            return () => { active = false; mounted.current = false }
        }
        Promise.all([catalogRequest, accountRequest, inline || planInicial === "gratis" ? initialBilling : null]).then(([planes, account, billing]) => {
            if (!active) return
            setCatalogo(planes.planes); setCuenta(account); setCompra(account?.compra)
            if (account?.compra?.periodo) setPeriodo(account.compra.periodo)
            if (planInicial === "gratis" && account && !account.compra && account.plan !== "gratis" && !billing?.suscripcion) {
                setAvisoPlan(planes.planes.find((plan: any) => plan.id === "gratis"))
            }
        }).catch(e => { if (active) setError(e.message) }).finally(() => { if (active) setLoading(false) })
        return () => { active = false; mounted.current = false }
    }, [api, slug, planInicial, inline, inlineAccount, guest, publicPage])
    async function action(fn: () => Promise<void>) {
        if (busyRef.current) return
        busyRef.current = true; setBusy(true); setError("")
        try { await fn() } catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : "Error de conexión.") }
        finally { busyRef.current = false; if (mounted.current) setBusy(false) }
    }
    function showResult(data: any) {
        if (!mounted.current) return
        setCompra((prev: any) => ({ ...prev, status: data.status, programada: data.programada, fecha_inicio: data.fecha_inicio }))
        setMensaje(data.status === "approved" || data.status === "nuevo" ? "" : data.message || (["rejected", "cancelled", "refunded", "charged_back"].includes(data.status) ? "El pago no se aprobó." : "Consultá el estado antes de volver a pagar."))
        if (data.status === "approved" && !data.programada) setCuenta((prev: any) => ({ ...prev, plan: data.plan, estado: "activo", fecha_vencimiento: data.fecha_vencimiento }))
    }
    React.useEffect(() => {
        if (!compra?.id || compra.status === "approved" || ["rejected", "cancelled", "refunded", "charged_back"].includes(compra.status) || (compra.medio === "tarjeta" && compra.status === "nuevo")) return
        let stopped = false, checking = false
        const check = async () => {
            if (stopped || checking || busyRef.current) return
            checking = true
            try { const data = await request(`/suscripcion/${encodeURIComponent(slug)}/compra/${compra.id}/estado`); if (!stopped) showResult(data) } catch {} finally { checking = false }
        }
        check()
        const timer = window.setInterval(check, 5000)
        window.addEventListener("focus", check)
        document.addEventListener("visibilitychange", check)
        return () => { stopped = true; clearInterval(timer); window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check) }
    }, [api, slug, compra?.id, compra?.status])
    const subscriptionPath = `/suscripcion/${encodeURIComponent(slug)}`
    function cancelarRenovacion() {
        void action(async () => {
            const data = await request(automaticPath + "/cancelar", { checkout_id: automatica?.suscripcion?.checkout_id })
            if (!mounted.current) return
            setAutomatica(prev => prev && { ...prev, suscripcion: data.suscripcion })
            setGestionRenovacion(false)
            onAutomaticChange?.()
        })
    }
    async function reemplazarCheckout(billing: CheckoutAutomatic | null) {
        const checkout = billing?.suscripcion
        if (!checkout) return
        if (checkout.estado !== "pending" || !checkout.checkout_id) throw new Error("Mercado Pago está preparando el checkout. Volvé a intentar en unos segundos.")
        await request(automaticPath + "/cancelar", { checkout_id: checkout.checkout_id, solo_pendiente: true })
        if (mounted.current) setAutomatica(prev => prev && { ...prev, suscripcion: null })
    }
    async function abrirPlan(plan: any, billing: CheckoutAutomatic | null, _confirmed = false, tarjetaDisponible = cuenta?.tarjeta_disponible === true) {
        if (!appConfig.nativeBusinessApp) {
            await reemplazarCheckout(billing)
            if (!mounted.current) return
            const data = await request(subscriptionPath + "/compra", {plan:plan.id,periodo,medio:tarjetaDisponible?"tarjeta":"mercadopago",origen:"checkout",origen_checkout:checkoutOrigin})
            if (!data.compra?.id) throw new Error("No pudimos preparar la compra.")
            if (mounted.current) window.location.assign(platformCheckoutPath(data.compra.id,"plan",checkoutOrigin))
            return
        }
        ofertaBilling.current = billing
        setAvisoPlan(null); setOfertaElegida(plan); setCompra(null); setMensaje("")
        if (cuenta?.tarjeta_disponible !== false) void loadBookingMpSdk().catch(() => {})
    }
    function seleccionarMedio(medio: "mercadopago" | "tarjeta") {
        if (!ofertaElegida || busyRef.current) return
        if (medio === "tarjeta") void loadBookingMpSdk().catch(() => {})
        void action(async () => {
            await reemplazarCheckout(ofertaBilling.current)
            ofertaBilling.current = null
            if (!mounted.current) return
            const data = await request(subscriptionPath + "/compra", { plan: ofertaElegida.id, periodo, medio })
            if (!data.compra?.id) throw new Error("No se pudo preparar el pago.")
            if (!mounted.current) return
            setCompra(data.compra); setOfertaElegida(null)
            if (medio === "mercadopago") {
                if (!data.compra.payment_url) throw new Error("No se pudo abrir Mercado Pago.")
                window.location.assign(data.compra.payment_url)
            }
        })
    }
    function revisarOferta(plan: any) {
        if (guest) { onGuestSelect?.(plan.id, periodo); return }
        if (busyRef.current) return
        setPlanEnCurso(plan.id)
        void action(async () => {
            const billingRequest = (billingInFlight.current ?? request(automaticPath)).catch(e => {
                if (inline && e.httpStatus === 404) return { disponible: false, suscripcion: null }
                throw e
            })
            const [account, billing] = await Promise.all([request(subscriptionPath), billingRequest])
            if (!mounted.current) return
            setCuenta(account); setAutomatica(billing)
            if (account.compra) {
                if (!appConfig.nativeBusinessApp && account.compra.id) { window.location.assign(platformCheckoutPath(account.compra.id,"plan",checkoutOrigin)); return }
                setOfertaElegida(null); setCompra(account.compra); setPeriodo(account.compra.periodo || "mensual")
                return
            }
            const checkout = billing.suscripcion
            if (checkout?.estado === "authorized" || checkout?.estado === "paused") {
                if (periodo === "mensual" && checkout.plan === plan.id && checkout.estado === "authorized" && !account.vencida) {
                    throw new Error("Ya tenés este plan mensual activo en Mercado Pago.")
                }
                setGestionRenovacion(true)
                return
            }
            if (!["gratis", "basico", "premium"].includes(account.plan)) throw new Error("No se pudo confirmar tu plan actual.")
            if (plan.id === "gratis" || account.cancelacion_programada || planOrder[plan.id] < planOrder[account.plan] || account.reducciones?.[plan.id]?.miembros_a_eliminar?.length) {
                if (plan.id !== account.plan || account.cancelacion_programada) setAvisoPlan(plan)
                return
            }
            await abrirPlan(plan, billing, false, account.tarjeta_disponible === true)
        }).finally(() => { if (mounted.current) setPlanEnCurso("") })
    }
    function aceptarReduccion() {
        if (busyRef.current || !avisoPlan) return
        if (avisoPlan.id === "gratis") void action(aplicarPlanGratis)
        else void action(() => abrirPlan(avisoPlan, automatica, true))
    }
    async function aplicarPlanGratis() {
        const account = await request(`/suscripcion/${encodeURIComponent(slug)}`)
        if (!mounted.current) return
        setCuenta(account)
        if (account.plan === "gratis") {
            setAvisoPlan(null); setError(""); setMensaje("")
            return
        }
        if (!["basico", "premium"].includes(account.plan)) throw new Error("No se pudo confirmar tu plan actual.")
        if (publicPage && account.compra) {
            await request(subscriptionPath + "/compra/" + encodeURIComponent(account.compra.id) + "/cancelar", {})
        }
        await reemplazarCheckout(automatica)
        if (!mounted.current) return
        await request(`/renovacion/downgrade/${encodeURIComponent(slug)}`, {})
        if (inline) {
            window.location.replace(`/panel/${encodeURIComponent(slug)}`)
            return
        }
        const url = new URL(window.location.href)
        url.searchParams.delete("planes"); url.searchParams.delete("status")
        window.history.replaceState(window.history.state, "", url.toString())
        window.location.reload()
    }
    async function pagarTarjeta(card: any) {
        if (busyRef.current || compra.status !== "nuevo") throw new Error("Hay un pago en curso.")
        busyRef.current = true; setBusy(true); setError(""); setCompra((prev: any) => ({ ...prev, status: "procesando" }))
        try { showResult(await request(`/suscripcion/${encodeURIComponent(slug)}/compra/${compra.id}/pagar`, { card })) }
        catch (e: any) {
            if (mounted.current) { setCompra((prev: any) => ({ ...prev, status: e.status || "unknown" })); setError(e.message || "Consultá el estado antes de volver a pagar.") }
            throw e
        } finally { busyRef.current = false; if (mounted.current) setBusy(false) }
    }
    const volver = () => action(async () => {
        
        if (compra && !terminal) await request(`/suscripcion/${encodeURIComponent(slug)}/compra/${compra.id}/cancelar`, {})
        if (mounted.current) { setCompra(null); setOfertaElegida(null); ofertaBilling.current = null; setMensaje("") }
    })
    const features = (id: string) => id === "gratis" ? ["Agenda y recordatorios con Mercado Pago conectado", "Hasta 5 servicios y 5 productos", "Hasta 3 promociones y 1 suscripción de servicios", "Sólo el titular", "Hasta 10 clientes visibles", "Estadísticas básicas y finanzas", "Mercado Pago: tarjetas y saldo", "$300 hasta $15.000 inclusive. Por encima, 2% del total"] : id === "basico" ? ["Todo lo de Gratis", "Hasta 10 servicios y 10 productos", "Hasta 10 promociones y 5 suscripciones de servicios", "Titular + 2 miembros de equipo", "Hasta 50 clientes visibles", "Temas y estadísticas completas", "Acceso y rendimiento del equipo", "Transferencia, efectivo y reservas sin cobro previo", "Sin comisión de Turnits"] : ["Todo lo de Básico", "Servicios, productos, promociones y suscripciones sin límite", "Profesionales y clientes ilimitados", "Sucursales y encargados por sede", "Soporte prioritario", "Sin comisión de Turnits"]
    const button: React.CSSProperties = { border: 0, borderRadius: 11, padding: "13px 18px", background: "#181b18", color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 650, cursor: busy ? "wait" : "pointer", opacity: busy ? .6 : 1 }
    const oferta = compra ? catalogo.find(p => p.id === compra.plan) : ofertaElegida
    const anual = (compra?.periodo ?? periodo) === "anual"
    const terminal = compra && ["rejected", "cancelled", "refunded", "charged_back"].includes(compra.status)
    const metodoActual = compra?.medio
    const isSuccess = compra?.status === "approved"
    const isCheckout = !!oferta && oferta.id !== "gratis" && compra?.status !== "approved" && (appConfig.nativeBusinessApp || !compra?.id)
    const miembrosReducidos = cuenta?.reducciones?.[avisoPlan?.id]?.miembros_a_eliminar || []
    const mobileRank = (id: string) => id === cuenta?.plan ? 0 : mobilePlanOrder[id] ?? 4
    const planesVisibles = inline && compact ? [...catalogo].sort((a, b) => mobileRank(a.id) - mobileRank(b.id)) : catalogo
    const renovacion = automatica?.suscripcion
    const tieneSuscripcion = renovacion?.estado === "authorized" || renovacion?.estado === "paused"
    function volverDeRenovacion() {
        setGestionRenovacion(false)
        setError("")
    }
    React.useLayoutEffect(() => {
        if (gestionRenovacion) {
            const heading = dialog.current?.querySelector<HTMLElement>("#tn-planes-title")
            heading?.focus({ preventScroll: true })
            if (inline) heading?.scrollIntoView({ block: "center" })
            else if (dialog.current) dialog.current.scrollTop = 0
            return
        }
        if (!inline || reductionOverlay) {
            if (dialog.current) dialog.current.scrollTop = 0
            return
        }
        if (isCheckout || avisoPlan || isSuccess) {
            const heading = dialog.current?.querySelector<HTMLElement>("#tn-planes-title, h2")
            heading?.setAttribute("tabindex", "-1")
            heading?.focus({ preventScroll: true })
            heading?.scrollIntoView({ block: "start" })
        }
    }, [inline, reductionOverlay, isCheckout, isSuccess, metodoActual, avisoPlan, gestionRenovacion])
    const premio = cuenta?.premio_basico
    async function canjearPremio() {
        const equipo = cuenta?.reducciones?.basico?.miembros_a_eliminar || []
        const aviso = equipo.length ? " Se eliminarán del equipo " + equipo.map((m: { nombre: string }) => m.nombre).join(", ") + "." : ""
        if (!window.confirm("Vas a activar " + premio.dias + " días de Básico sin cargo desde hoy. Se cancelará la renovación automática si está activa y se aplicarán los límites de Básico." + aviso + " Al terminar el regalo pasarás a Gratis. ¿Confirmás el canje?")) return
        await request(subscriptionPath + "/canjear-basico", { confirmar: true })
        window.location.replace("/panel/" + encodeURIComponent(slug))
    }
    const planCards = <>
                {!guest && premio && (cuenta.vencida || cuenta.plan === "gratis") && <section style={{ background: "#edf8ed", color: "#16451d", borderRadius: 16, padding: 20, marginBottom: 24, textAlign: "center" }}>
                    <strong>Ganaste {premio.dias} días de Básico por referidos</strong>
                    <p style={{ margin: "10px 0 16px" }}>{cuenta.vencida ? "Podés renovar tu plan abajo y guardar el regalo o usarlo hoy sin pagar." : "Usá tu regalo hoy sin pagar."}</p>
                    <button type="button" disabled={busy} style={{ ...button, background: "#196b1f", color: "#fff" }} onClick={() => action(canjearPremio)}>Canjear Básico gratis</button>
                </section>}
                <div style={{ display: "flex", justifyContent: "center" }}><div role="group" aria-label="Período del plan" style={{ display: "inline-flex", gap: 4, background: "#f1f5f9", borderRadius: 12, padding: 4 }}>
                    {["mensual", "anual"].map(v => <button key={v} type="button" aria-pressed={periodo === v} onClick={() => setPeriodo(v)} style={{ border: 0, borderRadius: 9, padding: "10px 15px", fontFamily: "inherit", background: periodo === v ? "#fff" : "transparent", boxShadow: periodo === v ? "0 2px 5px #0f172a0c" : "none", color: periodo === v ? "#196b1f" : "#64748b", fontWeight: 650, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>{v === "anual" ? "Anual" : "Mensual"}{v === "anual" && <span style={{ fontSize: 10, background: "#e8f4e9", padding: "3px 6px", borderRadius: 5 }}>33% OFF</span>}</button>)}
                </div></div>
                <div className="tn-planes-grid">{planesVisibles.map(p => {
                    const gratis = p.id === "gratis", featured = p.id === "basico", monto = periodo === "anual" && !gratis ? p.precio_anual : p.precio_mensual
                    const actual = cuenta?.plan === p.id && (inline || gratis || (cuenta?.estado === "activo" && (!cuenta.fecha_vencimiento || new Date(cuenta.fecha_vencimiento) > new Date())))
                    const deferred = Boolean(cuenta?.cancelacion_programada) || (cuenta?.estado === "activo" && cuenta?.fecha_vencimiento && new Date(cuenta.fecha_vencimiento) > new Date() && planOrder[p.id] < planOrder[cuenta.plan])
                    const current = inline && actual
                    const planColor = current ? "#263b52" : featured ? "#196b1f" : "#111827"
                    const label = guest ? "Elegir plan" : gratis ? actual ? "Plan actual" : cuenta?.cancelacion_programada ? "Baja programada" : "Pasar a Gratis"
                        : publicPage && actual ? "Renovar" : publicPage && cuenta && planOrder[p.id] < planOrder[cuenta.plan] ? "Cambiar a " + p.nombre : "Comprar"
                    return <div key={p.id} className={"tn-planes-card" + (featured ? " featured" : "") + (current ? " current" : "")}>
                        {(current || featured) && <span className={current ? "tn-plan-badge current" : "tn-plan-badge"}>
                            {current && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>}
                            {current ? "Tu plan" : "Más elegido"}
                        </span>}
                        <div style={{ textAlign: "center" }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, fontSize: 15, color: planColor }}>{!gratis && <TurnitsPlanIcon plan={p.id} size={20} />}Plan {p.nombre}</div>
                            <div style={{ fontSize: 31, fontWeight: 800, marginTop: 12, color: planColor, letterSpacing: "-.7px" }}>{gratis ? "GRATIS" : money(monto)}</div>
                            <div style={{ minHeight: 39, marginTop: 7, fontSize: 12, color: "#64748b", lineHeight: 1.6 }}>{gratis ? "Sin suscripción" : periodo === "anual" ? <><s>{money(p.precio_mensual * 12)}</s> / año<br />Equivale a {money(monto / 12)} / mes</> : "Pago único por 30 días"}</div>
                        </div>
                        <div style={{ height: 1, background: "#e2e8f0" }} />
                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{features(p.id).map(f => <div key={f} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, lineHeight: 1.5 }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#196b1f" strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg><span>{f}</span></div>)}</div>
                        <button type="button" disabled={busy || Boolean(avisoPlan) || gestionRenovacion || (gratis && (actual || cuenta?.cancelacion_programada))} onClick={() => revisarOferta(p)} style={{ ...button, marginTop: "auto", width: "100%", background: gratis ? "#f1f5f9" : current || featured ? planColor : "#181b18", color: gratis ? "#475569" : "#fff", opacity: gratis && (actual || cuenta?.cancelacion_programada) ? .6 : 1 }}>{busy && planEnCurso === p.id ? <PaymentSpinner label={gratis ? "Revisando tu plan…" : "Preparando pago…"} size={18} /> : label}</button>
                    </div>
                })}</div>
                {periodo === "anual" && <p style={{ margin: "20px 0 0", fontSize: 12, lineHeight: 1.6, color: "#64748b", textAlign: "center" }}>Pago único por 365 días, con 33% de descuento sobre 12 mensualidades.</p>}
                {inline && tieneSuscripcion && <div className="tn-renewal-links">
                    <button className="tn-renewal-link" type="button" disabled={busy} onClick={() => { setError(""); setGestionRenovacion(true) }}>
                        Gestionar suscripción
                    </button>
                </div>}
    </>;
    const content = <>
        <style>{`
          .tn-planes-overlay{position:fixed;inset:0;z-index:100020;background:rgba(15,23,42,.46);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;overflow:auto}
          .tn-planes-dialog{width:100%;max-width:1040px;max-height:calc(100dvh - 48px);overflow:auto;padding:30px;border-radius:24px;background:#fff;box-shadow:0 24px 80px #0f172a26;box-sizing:border-box;color:#111827;font-family:${MenuCuenta_FONT};outline:none}
          .tn-planes-inline .tn-planes-dialog{max-width:none;max-height:none;overflow:visible;box-shadow:none}
          .tn-planes-inline .tn-planes-dialog:not(.tn-checkout-dialog,.tn-reduction-dialog,.tn-thanks-dialog){padding:0}
          .tn-planes-inline .tn-planes-grid{grid-auto-rows:1fr;align-items:stretch}
          .tn-planes-inline .tn-planes-card.current{border-color:#8b9cb1;background:linear-gradient(180deg,#f0f4f9,#fff 48%);box-shadow:none}
          .tn-planes-dialog.tn-renewal-dialog{max-width:570px;position:relative;padding:52px 32px 32px;margin-inline:auto}
          .tn-renewal-dialog .tn-checkout-controls{top:14px;right:14px}
          .tn-renewal-links{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 16px;margin-top:12px}
          .tn-renewal-link{padding:6px 0;background:transparent;border:0;font:inherit;font-size:13px;color:#196b1f;text-decoration:underline;cursor:pointer;text-align:center}
          .tn-planes-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:32px}
          .tn-planes-card{position:relative;border:1px solid #e2e8f0;border-radius:18px;padding:28px 23px;display:flex;flex-direction:column;min-width:0;gap:18px}
          .tn-planes-card.featured{border:1.5px solid #196b1f;background:linear-gradient(180deg,#196b1f0d,#fff 48%);box-shadow:0 8px 28px #196b1f15}
          .tn-plan-badge{position:absolute;top:-14px;left:50%;transform:translateX(-50%);display:inline-flex;align-items:center;gap:6px;white-space:nowrap;padding:6px 13px;border-radius:99px;background:#196b1f;color:#fff;font-size:12px;font-weight:700}
          .tn-planes-inline .tn-plan-badge.current{background:#e8eef6;color:#263b52;box-shadow:inset 0 0 0 1px #8b9cb1}
          @media(prefers-reduced-motion:no-preference){
            .tn-planes-inline .tn-planes-card{transition:border-color 180ms ease,box-shadow 180ms ease}
            .tn-planes-inline .tn-plan-badge.current{animation:tn-current-plan-in 180ms ease-out both}
            @keyframes tn-current-plan-in{from{opacity:0}to{opacity:1}}
          }
          .tn-planes-dialog button:focus-visible,.tn-planes-dialog a:focus-visible{outline:2px solid #196b1f;outline-offset:3px}
          .tn-planes-dialog button:not(:disabled):hover{filter:brightness(.96)}
          @media ${compactPlanLayout}{.tn-planes-overlay{padding:12px}.tn-planes-dialog{padding:24px 18px;max-height:calc(100dvh - 24px);border-radius:20px}.tn-planes-grid{grid-template-columns:1fr;gap:26px}.tn-planes-card{padding:26px 22px}}
          .tn-planes-dialog.tn-checkout-dialog{position:relative;min-height:min(716px,calc(100dvh - 48px))}
          .tn-checkout-controls{position:absolute;right:30px;top:30px;display:flex;gap:16px;z-index:2}
          .tn-checkout-control{width:34px;height:34px;border:0;border-radius:11px;background:#f1f5f9;color:#64748b;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
          .tn-checkout-control:disabled{opacity:.45;cursor:default}
          .tn-checkout-layout{display:grid;grid-template-columns:248px minmax(0,1fr);gap:44px;width:calc(100% - 118px);margin-left:82px;min-height:656px}
          .tn-checkout-left{padding-top:58px;min-width:0}
          .tn-checkout-brand{margin-left:26px;width:184px;height:64px;display:flex;align-items:center;gap:9px;color:#000}
          .tn-checkout-brand img{width:100%;height:100%;object-fit:contain}
          .tn-checkout-brand span{font-size:36px;font-weight:750;letter-spacing:-1.8px}
          .tn-checkout-methods h3{font-size:16px;line-height:20px;margin:34px 0 20px;font-weight:700;color:#000}
          .tn-checkout-options{display:grid;gap:22px}
          .tn-checkout-option{height:122px;width:100%;padding:16px;display:grid;grid-template-columns:32px minmax(0,1fr);gap:16px;align-items:center;box-sizing:border-box;border:1px solid #111;border-radius:20px;background:white;color:#000;text-align:left;font-family:inherit;cursor:pointer}
          .tn-checkout-option:disabled{cursor:default}
          .tn-checkout-option:not(:disabled):hover{filter:none!important}
          .tn-checkout-option:disabled:not([aria-checked="true"]){opacity:.72}
          .tn-checkout-radio{width:32px;height:32px;box-sizing:border-box;border:5px solid #f0f0f0;border-radius:50%;background:#b5b5b5}
          .tn-checkout-radio.selected{border:5px solid #000;background:#fff}
          .tn-checkout-option-copy{display:flex;flex-direction:column;gap:5px;min-width:0}
          .tn-checkout-option-copy strong{font-size:20px;line-height:24px;font-weight:700;letter-spacing:-.25px}
          .tn-checkout-option-copy>span{font-size:16px;line-height:19px;font-weight:400}
          .tn-checkout-card-brands{display:flex;align-items:center;gap:7px;white-space:nowrap}
          .tn-checkout-card-brands svg{flex-shrink:0}
          .tn-checkout-right{min-width:0;padding-top:6px;align-self:start}
          .tn-checkout-plan-title{font-size:26px;line-height:32px;font-weight:700;color:#090e1a;margin:0;letter-spacing:-.6px}
          .tn-checkout-summary{height:76px;padding:20px;box-sizing:border-box;border-radius:16px;background:#f8f9fb;margin-top:22px;display:flex;align-items:center;justify-content:space-between;gap:18px}
          .tn-checkout-summary>div{display:flex;flex-direction:column;gap:5px;min-width:0}
          .tn-checkout-summary strong{font-size:12px;line-height:16px;font-weight:650;color:#111827}
          .tn-checkout-summary span{font-size:12px;line-height:16px;color:#64748b}
          .tn-checkout-summary b{font-size:26px;line-height:32px;font-weight:750;letter-spacing:-.7px;color:#080d19;white-space:nowrap}
          .tn-checkout-layout.is-card .tn-checkout-summary{margin-left:-12px;width:100%}
          .tn-checkout-card-form{margin-top:24px;width:calc(100% - 32px)}
          .tn-checkout-field{min-width:0}
          .tn-checkout-field label{display:block;font-size:14px;line-height:16px;margin:0 0 4px;color:#000}
          .tn-checkout-card-form>.tn-checkout-field+.tn-checkout-field,.tn-checkout-field-pair{margin-top:20px}
          .tn-checkout-field-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
          .tn-checkout-field-pair+.tn-checkout-field{margin-top:20px}
          .tn-checkout-card-form>.tn-checkout-field:nth-child(4){margin-top:16px}
          .tn-checkout-secure,.tn-checkout-field>input,.tn-checkout-document{width:100%;height:40px;border:1px solid #bfbfbf;border-radius:12px;box-sizing:border-box;background:#fff;overflow:hidden}
          .tn-checkout-secure{position:relative}
          .tn-checkout-secure iframe{display:block;width:100%;height:100%;border:0}
          .tn-checkout-field>input{padding:0 12px;font-family:inherit;font-size:16px;color:#111;outline:none}
          .tn-checkout-field input::placeholder{color:#929292;opacity:1}
          .tn-checkout-field>input:focus,.tn-checkout-document:focus-within,.tn-checkout-secure:focus-within{border-color:#777}
          .tn-checkout-document{display:grid;grid-template-columns:82px minmax(0,1fr);align-items:center}
          .tn-checkout-document select{height:28px;width:100%;padding:0 9px;border:0;border-right:1px solid #bfbfbf;border-radius:0;background:transparent;font-family:inherit;font-size:16px;color:#111;outline:none}
          .tn-checkout-document input{height:38px;width:100%;min-width:0;padding:0 11px;border:0;background:transparent;font-family:inherit;font-size:16px;color:#111;outline:none}
          .tn-checkout-cvv-wrap{position:relative}
          .tn-checkout-cvv-icon{position:absolute;right:8px;top:5px;pointer-events:none}
          .tn-checkout-pay{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:159px;height:48px;padding:0 16px;box-sizing:border-box;border:0;border-radius:12px;background:#196b1f;color:#fff;font-family:inherit;font-size:15px;font-weight:600;cursor:pointer;text-decoration:none;white-space:nowrap}
          .tn-checkout-card-form>.tn-checkout-pay{margin-top:36px}
          .tn-checkout-pay:disabled{opacity:.55;cursor:default}
          .tn-checkout-layout.is-mp .tn-checkout-right{align-self:center;padding-top:8px}
          .tn-checkout-layout.is-mp .tn-checkout-plan-title{padding-left:12px}
          .tn-checkout-mp-action{margin-top:38px;padding-left:12px}
          .tn-checkout-message{font-size:13px;line-height:1.6;margin:16px 0 0;color:#64748b}
          .tn-checkout-message.error{color:#b91c1c}
          .tn-checkout-result{margin-top:18px;color:#64748b;font-size:13px;line-height:1.6}
          .tn-checkout-check{border:0;background:#f1f5f9;padding:10px 14px;border-radius:10px;color:#475569;font-family:inherit;font-size:12px;cursor:pointer}
          .tn-checkout-retry{margin-top:24px}
          @media(min-width:761px) and (max-width:1090px){.tn-checkout-layout{width:100%;margin-left:0;grid-template-columns:230px minmax(0,1fr);gap:32px}.tn-checkout-option{padding:14px;gap:12px}.tn-checkout-option-copy strong{font-size:18px}.tn-checkout-option-copy>span{font-size:14px}.tn-checkout-card-brands{gap:5px}.tn-checkout-card-form{width:100%}.tn-checkout-layout.is-card .tn-checkout-summary{margin-left:0}}
          @media(max-width:760px){.tn-planes-dialog.tn-checkout-dialog{min-height:0;padding:68px 22px 30px}.tn-checkout-controls{top:20px;right:20px;gap:12px}.tn-checkout-layout{grid-template-columns:1fr;width:100%;margin-left:0;gap:24px;min-height:0}.tn-checkout-left,.tn-checkout-right{display:contents}.tn-checkout-layout>.tn-checkout-left>.tn-checkout-brand{order:1}.tn-checkout-details{order:2;min-width:0}.tn-checkout-methods{order:3;min-width:0}.tn-checkout-payment{order:4;min-width:0}.tn-checkout-brand{margin:0 auto;width:168px;height:50px}.tn-checkout-brand span{font-size:32px}.tn-checkout-methods h3{margin:0 0 14px;font-size:15px}.tn-checkout-options{gap:12px}.tn-checkout-option{height:100px;border-radius:17px;grid-template-columns:28px minmax(0,1fr);gap:14px;padding:16px}.tn-checkout-radio{height:28px;width:28px;border-width:4px}.tn-checkout-radio.selected{border-width:4px}.tn-checkout-option-copy strong{font-size:18px;line-height:21px}.tn-checkout-option-copy>span{font-size:14px;line-height:18px}.tn-checkout-right{padding-top:0}.tn-checkout-plan-title{font-size:23px;line-height:28px}.tn-checkout-summary{margin-top:16px;padding:16px;gap:8px}.tn-checkout-summary b{font-size:23px}.tn-checkout-layout.is-card .tn-checkout-summary{margin-left:0}.tn-checkout-card-form{width:100%;margin-top:0}.tn-checkout-field-pair{gap:12px}.tn-checkout-field label{font-size:12px;line-height:16px}.tn-checkout-document{grid-template-columns:70px minmax(0,1fr)}.tn-checkout-layout.is-mp .tn-checkout-plan-title{padding-left:0}.tn-checkout-mp-action{margin-top:0;padding-left:0}}

          .tn-thanks-dialog{position:relative;min-height:min(716px,calc(100dvh - 48px))}.tn-thanks-brand .tn-checkout-brand{margin:0 auto;height:44px}.tn-thanks-copy{width:min(620px,100%);margin:70px auto 0;padding-left:44px;box-sizing:border-box}.tn-thanks-copy h2{margin:0;font-size:34px;line-height:42px;letter-spacing:-1px;font-weight:700;color:#000;white-space:nowrap}.tn-thanks-copy p{font-size:16px;line-height:20px;color:#111;margin:8px 0 0}.tn-thanks-art{position:relative;overflow:hidden;width:300px;height:280px;max-width:100%;margin:64px auto 0}.tn-thanks-illustration{display:block;position:absolute;left:50%;top:50%;width:630px;height:auto;max-width:none;transform:translate(-50%,-50%)}@media(max-width:760px){.tn-thanks-dialog{min-height:0;padding:64px 24px 40px}.tn-thanks-copy{margin-top:38px;padding-left:0;text-align:center}.tn-thanks-copy h2{font-size:26px;line-height:32px;white-space:normal}.tn-thanks-copy p{font-size:14px;line-height:21px}.tn-thanks-art{margin-top:34px;width:260px;height:250px}.tn-thanks-illustration{width:550px}}
          @media(prefers-reduced-motion:reduce){.tn-planes-dialog *{transition:none!important}}
          .tn-reduction-dialog{position:relative;max-width:760px;padding:64px 34px 32px;text-align:center}
          .tn-reduction-title{margin:0;color:#000;font-size:34px;line-height:42px;font-weight:700;letter-spacing:-.6px}
          .tn-reduction-description{max-width:570px;margin:8px auto 0;font-size:16px;line-height:20px;color:#111}
          .tn-reduction-art{position:relative;overflow:hidden;width:330px;aspect-ratio:330/295;max-width:100%;margin:20px auto 0}
          .tn-reduction-art img{display:block;width:100%;height:100%}
          .tn-reduction-details{margin:8px auto 0;max-width:600px;font-size:13px;line-height:20px;color:#475569}
          .tn-reduction-details p{margin:8px 0}
          .tn-reduction-actions{display:flex;justify-content:center;flex-wrap:wrap;gap:12px;margin-top:22px}
          @media(max-width:760px){.tn-reduction-dialog{padding:64px 22px 28px}.tn-reduction-title{font-size:27px;line-height:34px}.tn-reduction-description{font-size:14px;line-height:20px}.tn-reduction-art{margin-top:16px}.tn-reduction-details{font-size:12px;line-height:18px}}
        `}</style>
        <div ref={dialog} tabIndex={inline && !reductionOverlay ? undefined : -1} role={inline && !reductionOverlay ? undefined : "dialog"} aria-modal={inline && !reductionOverlay ? undefined : true} aria-labelledby={inline && !reductionOverlay ? undefined : "tn-planes-title"} className={"tn-planes-dialog" + (gestionRenovacion ? " tn-renewal-dialog" : avisoPlan ? " tn-reduction-dialog" : isCheckout ? " tn-checkout-dialog" : isSuccess ? " tn-thanks-dialog" : "")}>
            {gestionRenovacion ? <>
                <div className="tn-checkout-controls"><BackButton disabled={busy} onClick={volverDeRenovacion} aria-label="Volver a los planes" /></div>
                <h2 id="tn-planes-title" tabIndex={-1} style={{ margin: 0, fontSize: 24 }}>Suscripción de Mercado Pago</h2>
                <p style={{ fontSize: 14, lineHeight: 1.5 }}>Podés cancelar los próximos cobros antes de elegir otro plan o período.</p>
                {tieneSuscripcion && <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button type="button" style={{ ...button, background: "#f1f5f9", color: "#475569" }} onClick={cancelarRenovacion} disabled={busy}>
                        {busy ? <PaymentSpinner label="Cancelando…" size={18} /> : "Cancelar suscripción"}
                    </button>
                </div>}
                {error && <p role="alert" className="tn-checkout-message error">{error}</p>}
            </> : <>
            {avisoPlan ? <div className="tn-checkout-controls"><BackButton disabled={busy} onClick={inline ? closeReduction : onClose} aria-label="Cerrar aviso" /></div> : <>
            {isSuccess ? <div className="tn-checkout-controls"><BackButton onClick={() => closeRef.current()} aria-label="Cerrar confirmación" /></div> : isCheckout ? <div className="tn-checkout-controls"><BackButton disabled={busy} onClick={volver} aria-label={terminal ? "Volver a los planes" : "Cancelar pago y volver a los planes"} /></div> : !inline && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                <h2 id="tn-planes-title" style={{ margin: 0, fontSize: 25, fontWeight: 650 }}>{oferta ? `Plan ${oferta.nombre}` : "Un plan para cada etapa"}</h2>
                <BackButton disabled={busy} onClick={onClose} aria-label="Cerrar planes" />
            </div>}
            {!inline && !oferta && <p style={{ margin: "9px 0 20px", color: "#64748b", fontSize: 13, lineHeight: 1.6 }}>Elegí las herramientas que necesita tu negocio.{cuenta && <> Tu plan actual: <strong>{catalogo.find(p => p.id === cuenta.plan)?.nombre || cuenta.plan}</strong>{cuenta.estado === "trial" ? " · en prueba" : ""}.</>}</p>}
            </>}
            {error && !isCheckout && <p role="alert" style={{ fontSize: 13, color: "#b91c1c", padding: 12, background: "#fef2f2", borderRadius: 10 }}>{error}</p>}
            {loading ? <div style={{ display: "grid", placeItems: "center", minHeight: 100 }}><PaymentSpinner label="Cargando planes…" /></div> : avisoPlan ? <>
                <h2 id="tn-planes-title" className="tn-reduction-title">{cuenta?.cancelacion_programada && avisoPlan.id !== "gratis" ? "Cambiar el plan al vencimiento" : "Aviso de reducción"}</h2>
                <p className="tn-reduction-description">{cuenta?.cancelacion_programada && avisoPlan.id !== "gratis" ? "Ya tenés una baja programada. Si pagás este plan y el pago se aprueba, reemplazará la baja y comenzará cuando termine la vigencia actual." : "Estás por pasar tu cuenta a un plan con menos funcionalidades, por lo que perderás acceso y configuraciones."}</p>
                {(!cuenta?.cancelacion_programada || planOrder[avisoPlan.id] < planOrder[cuenta.plan]) && <div className="tn-reduction-art"><img src={MenuCuentaReduccionImagen} width="330" height="295" alt="Calendario con una señal de advertencia" /></div>}
                <div className="tn-reduction-details">
                    {miembrosReducidos.length > 0 && <p>Cuando comience el Plan {avisoPlan.nombre}, se eliminarán los últimos {miembrosReducidos.length} empleados agregados que excedan el límite y su catálogo propio. Actualmente: <strong>{miembrosReducidos.map((m: any) => m.nombre).join(", ")}</strong>. Esta eliminación es permanente.</p>}
                    {(avisoPlan.id === "gratis" || planOrder[avisoPlan.id] < planOrder[cuenta?.plan]) && <p>{avisoPlan.id === "gratis" ? "Quedará sólo el titular; para recibir reservas tendrás que tener Mercado Pago conectado. Se restablecerá el tema y se deshabilitarán transferencia, efectivo y reservas sin cobro. Podrás crear hasta 5 servicios, 5 productos, 3 promociones y 1 suscripción de servicios." : "Quedarán el titular y hasta 2 empleados. Conservás todos los medios de pago. Podrás crear hasta 10 servicios, 10 productos, 10 promociones y 5 suscripciones de servicios."} Lo que ya hayas creado seguirá disponible; el listado mostrará hasta {avisoPlan.id === "gratis" ? "10" : "50"} clientes.</p>}
                    {avisoPlan.id !== "gratis" && <p>Si tu plan actual sigue vigente, el nuevo plan comenzará al vencimiento. Hasta ese día conservarás las funciones actuales. Este pago cubre {periodo === "mensual" ? "30 días" : "365 días"} y no programa cobros posteriores.</p>}
                </div>
                <div className="tn-reduction-actions"><button type="button" disabled={busy} style={{...button,background:"#f1f5f9",color:"#475569"}} onClick={() => {setAvisoPlan(null);setError("")}}>Volver</button><button type="button" disabled={busy} style={{...button,background:"#196b1f"}} onClick={aceptarReduccion}>{busy ? <PaymentSpinner label="Preparando…" size={18} /> : `Continuar con Plan ${avisoPlan.nombre}`}</button></div>
            </> : !oferta && !compra ? planCards : isSuccess ? compra?.programada ? <div style={{ padding: "60px 24px", textAlign: "center" }}><h2 id="tn-planes-title">Cambio de plan programado</h2><p>Tu pago fue aprobado. El Plan {catalogo.find(p => p.id === compra.plan)?.nombre || compra.plan} empezará el {new Date(compra.fecha_inicio + "T12:00:00-03:00").toLocaleDateString("es-AR")}. Hasta entonces conservás tu plan actual.</p></div> : <MenuCuentaGraciasPlanes logo={checkoutLogo} nombre={catalogo.find(p => p.id === (compra?.plan || cuenta?.plan))?.nombre || "Premium"} fecha={cuenta.fecha_vencimiento} /> : !appConfig.nativeBusinessApp && compra?.id ? <><section style={{padding:"18px 20px",border:"1px solid #e2e8f0",borderRadius:14,marginBottom:24,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:12}}><div><strong>Tenés una compra en curso</strong><p style={{margin:"4px 0 0",fontSize:13,color:"#64748b"}}>Continuá en el checkout de Turnits para consultar o completar el pago.</p></div><a className="tn-checkout-pay" style={{width:"fit-content",textDecoration:"none"}} href={platformCheckoutPath(compra.id,"plan",checkoutOrigin)}>Continuar compra</a></section>{planCards}</> : oferta && <div className={"tn-checkout-layout " + (metodoActual === "tarjeta" ? "is-card" : "is-mp")}>
                <div className="tn-checkout-left">
                    <MenuCuentaCheckoutBrand logo={checkoutLogo} />
                </div>
                <div className="tn-checkout-right">
                    <div className="tn-checkout-details">
                    <h2 id="tn-planes-title" className="tn-checkout-plan-title">Plan {oferta.nombre}</h2>
                    <div className="tn-checkout-summary"><div><strong>{anual ? "Plan anual" : "Plan mensual"}</strong><span>Pago único</span></div><b>{money(compra?.monto ?? (anual ? oferta.precio_anual : oferta.precio_mensual))}</b></div>
                    </div>
                    <div className="tn-checkout-payment">
                    {!compra && <div className="tn-checkout-methods">
                        <h3>Elegí cómo pagar</h3>
                        <div className="tn-checkout-options">
                            <button type="button" className="tn-checkout-option" disabled={busy} onClick={() => seleccionarMedio("mercadopago")}><span className="tn-checkout-radio" aria-hidden="true" /><span className="tn-checkout-option-copy"><strong>Mercado Pago</strong><span>Pagá desde tu cuenta de Mercado Pago.</span></span></button>
                            {cuenta?.tarjeta_disponible === true && <button type="button" className="tn-checkout-option" disabled={busy} onClick={() => seleccionarMedio("tarjeta")}><span className="tn-checkout-radio" aria-hidden="true" /><span className="tn-checkout-option-copy"><strong>Tarjeta de crédito o débito</strong><span>Completá el pago seguro dentro de Turnits.</span></span></button>}
                        </div>{busy && <PaymentSpinner label="Preparando pago…" size={18} />}
                    </div>}
                    {metodoActual === "tarjeta" && ["nuevo", "procesando"].includes(compra?.status) && <MenuCuentaPlanTarjeta compra={compra} busy={busy} onSubmit={pagarTarjeta} onError={setError} />}
                    {metodoActual === "mercadopago" && compra?.payment_url && compra.status === "nuevo" && !terminal && <div className="tn-checkout-mp-action">
                        <a className="tn-checkout-pay" style={{ width: "fit-content" }} href={compra.payment_url}><MenuCuentaCheckoutLock />Continuar en Mercado Pago</a>
                    </div>}
                    {error && <p role="alert" className="tn-checkout-message error">{error}</p>}
                    {mensaje && <p role="status" className="tn-checkout-message">{mensaje}</p>}
                    {terminal && <button type="button" disabled={busy} className="tn-checkout-pay tn-checkout-retry" onClick={volver}>Volver a los planes</button>}
                    </div>
                </div>
            </div>}
            </>}
        </div>
        {publicPage && !loading && gestionRenovacion && <div className="tn-planes-dialog">{planCards}</div>}
    </>
    if (reductionOverlay) return <div className="tn-planes-inline">
        <div className="tn-planes-dialog">{planCards}</div>
        {createPortal(<OverlayFade className="tn-planes-overlay" onMouseDown={event => {
            if (event.target === event.currentTarget && !busyRef.current) closeReduction()
        }}>{content}</OverlayFade>, document.body)}
    </div>
    return inline ? <div className="tn-planes-inline">{content}</div>
        : <OverlayFade className="tn-planes-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busyRef.current) closeRef.current() }}>{content}</OverlayFade>
}

function MenuCuentaGraciasDemo({ api, logo, onClose }: { api: string; logo?: string; onClose: () => void }) {
    const [cuenta, setCuenta] = React.useState<any>(null)
    const dialog = React.useRef<HTMLDivElement>(null)
    React.useEffect(() => {
        let active = true
        const previous = document.activeElement as HTMLElement
        const overflow = document.body.style.overflow
        document.body.style.overflow = "hidden"
        dialog.current?.focus()
        const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "Tab") { e.preventDefault(); dialog.current?.querySelector<HTMLButtonElement>("button")?.focus() } }
        document.addEventListener("keydown", key)
        const slug = MenuFooter_getSlug(), token = MenuFooter_getToken()
        if (slug && token) fetch(String(api).replace(/\/+$/, "") + "/suscripcion/" + encodeURIComponent(slug), { headers: { Authorization: "Bearer " + token }, cache: "no-store" }).then(r => r.json()).then(data => { if (active && data.success) setCuenta(data) }).catch(() => {})
        return () => { active = false; document.body.style.overflow = overflow; document.removeEventListener("keydown", key); if (previous?.isConnected) previous.focus() }
    }, [api])
    const nombre = cuenta?.plan === "premium" ? "Premium" : "Básico"
    const fecha = cuenta?.fecha_vencimiento || new Date(Date.now() + 30 * 86400000).toISOString()
    return <OverlayFade className="tn-planes-overlay" data-preview="gracias-pagarplan" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><style>{MenuCuentaGraciasPreviewCSS}</style><div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="tn-planes-title" className="tn-planes-dialog tn-thanks-dialog"><div className="tn-checkout-controls"><BackButton aria-label="Cerrar vista previa" onClick={onClose} /></div><MenuCuentaGraciasPlanes logo={logo} nombre={nombre} fecha={fecha} /><span style={{position:"absolute",bottom:22,left:0,right:0,textAlign:"center",fontSize:11,color:"#94a3b8"}}>Vista previa · no confirma ni realiza un pago</span></div></OverlayFade>
}

function MenuCuentaPagoRetorno({ api, logo }: { api: string; logo?: string }) {
    const [visible, setVisible] = React.useState(false)
    const [planInicial, setPlanInicial] = React.useState<string | undefined>(undefined)
    const [graciasDemo, setGraciasDemo] = React.useState(false)
    React.useEffect(() => {
        if (new URLSearchParams(window.location.search).get("status")?.startsWith("renovacion_")) setVisible(true)
        if (new URLSearchParams(window.location.search).get("gracias") === "pagarplan") { setGraciasDemo(true); setVisible(true) }
        if (new URLSearchParams(window.location.search).get("planes") === "gratis") { setPlanInicial("gratis"); setVisible(true) }
        if (new URLSearchParams(window.location.search).get("planes") === "actual") { setPlanInicial("actual"); setVisible(true) }
        if (new URLSearchParams(window.location.search).get("planes") === "opciones") setVisible(true)
        const abrir = (event: Event) => {
            setPlanInicial((event as CustomEvent).detail?.plan || "actual")
            setVisible(true)
        }
        window.addEventListener("turnits:abrir-checkout-plan", abrir)
        return () => window.removeEventListener("turnits:abrir-checkout-plan", abrir)
    }, [])
    if (typeof document === "undefined") return null
    return createPortal(<AnimatePresence>{visible && (graciasDemo ? <MenuCuentaGraciasDemo key="thank-you" api={api} logo={logo} onClose={() => { const url = new URL(window.location.href); url.searchParams.delete("gracias"); url.searchParams.delete("status"); window.history.replaceState(window.history.state, "", url.toString()); setVisible(false); setGraciasDemo(false) }} /> : <MenuCuentaPlanesModal key="checkout" api={String(api).replace(/\/+$/, "")} checkoutLogo={logo} planInicial={planInicial} onClose={() => { const url = new URL(window.location.href); url.searchParams.delete("status"); url.searchParams.delete("planes"); window.history.replaceState(window.history.state, "", url.toString()); setVisible(false); setPlanInicial(undefined) }} />)}</AnimatePresence>, document.body)
}

export function MenuCuentaCreditosRetorno({ api }: { api: string }) {
    const [visible, setVisible] = useState(() => new URLSearchParams(window.location.search).has("compra_creditos"))
    if (!visible) return null
    return <React.Suspense fallback={null}><CreditosCuenta baseUrl={api} slug={MenuFooter_getSlug()} token={MenuFooter_getToken()} onClose={() => {
        const url = new URL(window.location.href)
        url.searchParams.delete("compra_creditos")
        url.searchParams.delete("estado_creditos")
        window.history.replaceState(window.history.state, "", url)
        setVisible(false)
    }} /></React.Suspense>
}

function MenuCuenta({
    baseUrl,
    logoutUrl,
    logoImage,
    onAvatarReady,
    onNameReady,
}: {
    baseUrl: string
    logoutUrl: string
    logoImage: string | null
    checkoutLogo?: string
    onAvatarReady?: (ready: boolean) => void
    onNameReady?: (ready: boolean) => void
}) {
    const api = String(baseUrl).replace(/\/+$/, "")
    const navigate = useNavigate()
    const isCanvas = false

    const [abierto, setAbierto] = React.useState(false)
    const [hoverTrigger, setHoverTrigger] = React.useState(false)
    const [subAbierto, setSubAbierto] = React.useState(false)
    const [fly, setFly] = React.useState<{ top: number; left: number } | null>(
        null
    )
    const [pos, setPos] = React.useState<{
        left: number
        width: number
        bottom: number
    } | null>(null)
    const [email, setEmail] = React.useState("")
    const [plan, setPlan] = React.useState("")
    const [borrarAbierto, setBorrarAbierto] = React.useState(false)

    const triggerRef = React.useRef<HTMLButtonElement>(null)
    const menuRef = React.useRef<HTMLDivElement>(null)
    const flyRef = React.useRef<HTMLDivElement>(null)
    useOverlayScrollLock(abierto && Boolean(pos), menuRef, flyRef)
    const subRowRef = React.useRef<HTMLButtonElement>(null)

    const cargarDatos = React.useCallback(async () => {
        if (isCanvas) {
            setEmail("tu@email.com")
            return
        }
        const guardado = safeLocalStorage("user_email")
        if (guardado) setEmail((prev) => prev || guardado)
        try {
            const slug = MenuFooter_getSlug()
            const token = MenuFooter_getToken()
            if (!slug || !token) return
            const res = await fetchPanelRead(`${api}/settings/${slug}`, {
                headers: { Authorization: `Bearer ${token}` },
                cache: "no-cache",
            })
            const data = await res.json()
            if (data?.success) {
                if (data.settings?.email) setEmail(data.settings.email)
                setPlan(data.settings?.plan || "")
            }
        } catch {}
    }, [api, isCanvas])

    const cerrar = React.useCallback(() => {
        setAbierto(false)
        setSubAbierto(false)
        setFly(null)
    }, [])

    const alternar = () => {
        if (abierto) {
            cerrar()
            return
        }
        const btn = triggerRef.current
        const fila = btn?.parentElement
        if (btn && fila) {
            const t = btn.getBoundingClientRect()
            const f = fila.getBoundingClientRect()
            setPos({
                left: f.left,
                width: f.width,
                bottom: window.innerHeight - t.top + 8,
            })
        }
        setAbierto(true)
        cargarDatos()
    }

    const alternarSub = () => {
        if (subAbierto) {
            setSubAbierto(false)
            return
        }
        const m = menuRef.current?.getBoundingClientRect()
        const fila = subRowRef.current?.getBoundingClientRect()
        if (m && fila && window.innerWidth - m.right >= MenuCuenta_FLY_W + 12) {
            // Hay lugar a la derecha (PC): submenú al costado.
            setFly({
                left: m.right + 6,
                top: Math.max(
                    8,
                    Math.min(fila.top - 6, window.innerHeight - 110)
                ),
            })
        } else {
            // Mobile: se despliega dentro del mismo menú.
            setFly(null)
        }
        setSubAbierto(true)
    }

    // Cierra al tocar afuera, con Escape, al redimensionar o al scrollear.
    React.useEffect(() => {
        if (!abierto) return
        const onDown = (e: Event) => {
            const t = e.target as Node
            if (
                menuRef.current?.contains(t) ||
                flyRef.current?.contains(t) ||
                triggerRef.current?.contains(t)
            )
                return
            cerrar()
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") cerrar()
        }
        const onScroll = (e: Event) => {
            const t = e.target as any
            const btn = triggerRef.current
            if (btn && t && typeof t.contains === "function" && t.contains(btn))
                cerrar()
        }
        document.addEventListener("mousedown", onDown)
        document.addEventListener("touchstart", onDown, { passive: true })
        document.addEventListener("keydown", onKey)
        window.addEventListener("resize", cerrar)
        window.addEventListener("scroll", onScroll, true)
        return () => {
            document.removeEventListener("mousedown", onDown)
            document.removeEventListener("touchstart", onDown)
            document.removeEventListener("keydown", onKey)
            window.removeEventListener("resize", cerrar)
            window.removeEventListener("scroll", onScroll, true)
        }
    }, [abierto, cerrar])

    const abrirUrl = (url: string) => {
        cerrar()
        window.open(url, "_blank", "noopener,noreferrer")
    }

    const itemsInfo = (
        <>
            <MenuCuentaItem
                label="Términos y condiciones"
                right={MenuCuentaIconExterno}
                onClick={() => abrirUrl(MenuCuenta_TERMINOS_URL)}
            />
            <MenuCuentaItem
                label="Política de privacidad"
                right={MenuCuentaIconExterno}
                onClick={() => abrirUrl(MenuCuenta_PRIVACIDAD_URL)}
            />
        </>
    )

    const cardStyle: React.CSSProperties = {
        position: "fixed",
        zIndex: MenuCuenta_Z,
        boxSizing: "border-box",
        padding: 6,
        background: "#ffffff",
        border: "1px solid #e5e9f0",
        borderRadius: 14,
        boxShadow: MenuCuenta_SHADOW,
        fontFamily: MenuCuenta_FONT,
    }

    return (
        <>
            <style>{`.tn-cuenta-name > div { overflow: hidden; text-overflow: ellipsis; }`}</style>
            <button
                ref={triggerRef}
                type="button"
                onClick={alternar}
                onMouseEnter={() => setHoverTrigger(true)}
                onMouseLeave={() => setHoverTrigger(false)}
                aria-haspopup="menu"
                aria-expanded={abierto}
                aria-label="Menú de la cuenta"
                title="Cuenta"
                style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    minWidth: 0,
                    padding: "3px 8px 3px 3px",
                    margin: "-3px 0 -3px -3px",
                    border: "none",
                    borderRadius: 999,
                    background:
                        abierto || hoverTrigger ? "#eef1f6" : "transparent",
                    cursor: "pointer",
                    fontFamily: MenuCuenta_FONT,
                    textAlign: "left",
                    transition: "background 0.15s ease",
                }}
            >
                <MenuUserAvatar key={onAvatarReady ? logoImage : undefined} logoImage={logoImage} size={38} onReady={onAvatarReady} />
                <div
                    className="tn-cuenta-name"
                    style={{ minWidth: 0, overflow: "hidden" }}
                >
                    <UserGreeting
                        baseUrl={baseUrl}
                        onReady={onNameReady}
                        fontSize={16}
                        color="#0f172a"
                    />
                </div>
                <MenuCuentaSvg
                    size={15}
                    style={{
                        color: "#94a3b8",
                        transform: abierto ? "rotate(180deg)" : "none",
                        transition: "transform 0.18s ease",
                    }}
                >
                    <path d="M6 9l6 6 6-6" />
                </MenuCuentaSvg>
            </button>

            {typeof document !== "undefined" &&
                createPortal(
                    <>
                        <AnimatePresence>
                            {abierto && pos && (
                                <motion.div
                                    key="menu-cuenta"
                                    ref={menuRef}
                                    role="menu"
                                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                                    transition={{
                                        duration: 0.14,
                                        ease: "easeOut",
                                    }}
                                    style={{
                                        ...cardStyle,
                                        left: pos.left,
                                        bottom: pos.bottom,
                                        width: pos.width,
                                        transformOrigin: "bottom left",
                                    }}
                                >
                                    <div
                                        title={email}
                                        style={{
                                            padding: "8px 10px 6px",
                                            fontSize: 12,
                                            color: "#64748b",
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                            whiteSpace: "nowrap",
                                        }}
                                    >
                                        {email || "Tu cuenta"}
                                    </div>
                                    {MenuCuentaDivider}

                                    <MenuCuentaItem
                                        icon={<img src="/assets/panel-nav/andrsrxn_book-user.svg" width={18} height={18} alt="" />}
                                        label="Mi cuenta"
                                        onClick={() => {
                                            cerrar()
                                            if (appConfig.nativeBusinessApp) {
                                                const url = new URL("/app/cuenta?origen=ios-universal", appConfig.siteUrl).href
                                                void import("@capacitor/inappbrowser").then(({ InAppBrowser }) =>
                                                    InAppBrowser.openInExternalBrowser({ url }),
                                                ).catch(() => window.open(url, "_blank", "noopener,noreferrer"))
                                                return
                                            }
                                            navigate("/app/cuenta")
                                        }}
                                    />
                                    <MenuCuentaItem
                                        innerRef={subRowRef}
                                        icon={MenuCuentaIconInfo}
                                        label="Más información"
                                        active={subAbierto}
                                        onClick={alternarSub}
                                        right={
                                            <MenuCuentaSvg
                                                size={15}
                                                style={{
                                                    transform:
                                                        subAbierto && !fly
                                                            ? "rotate(90deg)"
                                                            : "none",
                                                    transition:
                                                        "transform 0.15s ease",
                                                }}
                                            >
                                                <path d="M9 6l6 6-6 6" />
                                            </MenuCuentaSvg>
                                        }
                                    />
                                    {subAbierto && !fly && (
                                        <div
                                            style={{
                                                padding: "2px 0 4px 18px",
                                            }}
                                        >
                                            {itemsInfo}
                                        </div>
                                    )}

                                    {!appConfig.nativeBusinessApp && <><MenuCuentaItem
                                        icon={<img src="/assets/account/akar-icons_ticket.svg" width={18} height={18} alt="" />}
                                        label="Comprar créditos"
                                        onClick={() => {
                                            cerrar()
                                            const slug = MenuFooter_getSlug()
                                            const token = MenuFooter_getToken()
                                            if (slug && token) precargarCreditos(api, slug, token)
                                            navigate("/planes#creditos")
                                        }}
                                    />
                                    <MenuCuentaItem
                                        icon={MenuCuentaIconPlanes}
                                        label="Planes"
                                        onClick={() => {
                                            cerrar()
                                            navigate("/planes#planes")
                                        }}
                                    /></>}
                                    {MenuCuentaDivider}
                                    <MenuCuentaItem
                                        danger
                                        icon={MenuCuentaIconTrash}
                                        label="Eliminar cuenta"
                                        onClick={() => {
                                            cerrar()
                                            setBorrarAbierto(true)
                                        }}
                                    />
                                </motion.div>
                            )}

                            {abierto && subAbierto && fly && (
                                <motion.div
                                    key="menu-cuenta-info"
                                    ref={flyRef}
                                    role="menu"
                                    initial={{ opacity: 0, x: -6 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -6 }}
                                    transition={{
                                        duration: 0.12,
                                        ease: "easeOut",
                                    }}
                                    style={{
                                        ...cardStyle,
                                        left: fly.left,
                                        top: fly.top,
                                        width: MenuCuenta_FLY_W,
                                    }}
                                >
                                    {itemsInfo}
                                </motion.div>
                            )}
                        </AnimatePresence>

                        <AnimatePresence>
                        {borrarAbierto && (
                            <MenuCuentaEliminarModal
                                key="eliminar"
                                api={api}
                                email={email}
                                plan={plan}
                                logoutUrl={logoutUrl}
                                onClose={() => setBorrarAbierto(false)}
                            />
                        )}
                        </AnimatePresence>
                    </>,
                    document.body
                )}
        </>
    )
}

function MenuFooterReferidosBanner({
    accentColor = "#22c55e",
    onOpenPanel,
    backgroundImage,
    colorDesde,
    colorHasta,
    icono,
}: {
    accentColor?: string
    onOpenPanel?: (panel: "basico" | "crecer" | null) => void
    backgroundImage?: string
    colorDesde?: string
    colorHasta?: string
    icono?: string
}) {
    const tieneImagen = !!backgroundImage
    // El degradé es personalizable desde Framer (colorDesde / colorHasta).
    // Si no se cargan, se mantiene el verde de siempre (colorHasta cae al
    // accentColor del panel). Si además se carga una imagen de fondo, la
    // imagen manda y el degradé queda como respaldo debajo.
    const desde = colorDesde || "#0f5c20"
    const hasta = colorHasta || accentColor
    return (
        <button
            type="button"
            onClick={() => onOpenPanel?.("crecer")}
            style={{
                position: "relative",
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                gap: 9,
                width: "100%",
                padding: "9px 10px",
                borderRadius: 12,
                border: "none",
                cursor: "pointer",
                textAlign: "left",
                color: "#fff",
                background: `linear-gradient(135deg, ${desde} 0%, ${hasta} 100%)`,
                ...(tieneImagen
                    ? {
                          backgroundImage: `url("${backgroundImage}")`,
                          backgroundSize: "cover",
                          backgroundPosition: "center",
                          backgroundRepeat: "no-repeat",
                      }
                    : {}),
                fontFamily: "'Inter Display', -apple-system, sans-serif",
                transition: "filter 0.15s ease, transform 0.15s ease",
            }}
            onMouseEnter={(e) => {
                e.currentTarget.style.filter = "brightness(0.97)"
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.filter = "none"
            }}
        >
            {/* Overlay para que el texto siempre se lea sobre la imagen */}
            {tieneImagen && (
                <div
                    aria-hidden
                    style={{
                        position: "absolute",
                        inset: 0,
                        background:
                            "linear-gradient(90deg, rgba(0,0,0,.45) 0%, rgba(0,0,0,.15) 100%)",
                        pointerEvents: "none",
                    }}
                />
            )}
            <span
                aria-hidden="true"
                style={{
                    position: "relative",
                    flexShrink: 0,
                    width: 26,
                    height: 26,
                    borderRadius: 8,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: icono ? "transparent" : "rgba(255,255,255,.22)",
                    fontSize: 13,
                    lineHeight: 1,
                    overflow: "hidden",
                }}
            >
                {icono ? (
                    <img
                        src={icono}
                        alt=""
                        style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                        }}
                    />
                ) : (
                    "🎁"
                )}
            </span>
            <span
                style={{
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    gap: 1,
                    minWidth: 0,
                }}
            >
                <span
                    style={{
                        fontSize: 11.5,
                        fontWeight: 750,
                        color: "#fff",
                        lineHeight: 1.25,
                    }}
                >
                    Ganá 1 mes de Básico gratis
                </span>
                <span
                    style={{
                        fontSize: 10,
                        fontWeight: 650,
                        color: "rgba(255,255,255,.9)",
                        lineHeight: 1.2,
                    }}
                >
                    Invitá a otros negocios
                </span>
            </span>
        </button>
    )
}

function MenuFooterMiembro({ nombre, fotoUrl, color, iconos = {}, soporteUrl, onLogout, mobile = false }: {
    nombre: string
    fotoUrl?: string
    color: string
    iconos?: Record<string, string>
    soporteUrl: string
    onLogout: () => void
    mobile?: boolean
}) {
    return (
        <div role="group" aria-label="Perfil de la cuenta"
            style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: mobile ? "14px 4px 0" : "12px 4px",
                borderTop: "0",
                marginTop: mobile ? 16 : 12,
            }}
        >
            {fotoUrl ? (
                <img
                    src={fotoUrl}
                    alt=""
                    style={{
                        width: 36,
                        height: 36,
                        borderRadius: "50%",
                        objectFit: "cover",
                        flexShrink: 0,
                    }}
                />
            ) : (
                <div
                    style={{
                        width: 36,
                        height: 36,
                        borderRadius: "50%",
                        display: "grid",
                        placeItems: "center",
                        background: color,
                        color: "white",
                        fontWeight: 800,
                        flexShrink: 0,
                    }}
                >
                    {nombre.slice(0, 1) || "E"}
                </div>
            )}
            <div
                style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 12,
                    fontWeight: 650,
                    color: "#334155",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                }}
            >
                {nombre}
            </div>
            <MenuFooterIconButton
                icon={iconos.logout}
                defaultIcon={MenuFooterLogoutIcon}
                ariaLabel="Cerrar sesión"
                onClick={onLogout}
            />
            <MenuFooterIconButton
                icon={iconos.soporte}
                defaultIcon={MenuFooterSoporteIcon}
                ariaLabel="Contacto y soporte"
                onClick={() =>
                    window.open(soporteUrl, "_blank", "noopener,noreferrer")
                }
            />
        </div>
    )
}

function MenuFooter({
    baseUrl,
    checkoutLogo,
    logoutUrl,
    soporteUrl,
    iconos,
    accentColor,
    onOpenPanel,
    referidosCardBg,
    referidosCardBgDesde,
    referidosCardBgHasta,
    referidosCardIcono,
    mobile = false,
}: {
    baseUrl: string
    checkoutLogo?: string
    logoutUrl: string
    soporteUrl: string
    iconos?: Record<string, string>
    accentColor?: string
    onOpenPanel?: (panel: "basico" | "crecer" | null) => void
    referidosCardBg?: string
    referidosCardBgDesde?: string
    referidosCardBgHasta?: string
    referidosCardIcono?: string
    mobile?: boolean
}) {
    const { logoUrl: logoNegocio, logoLoaded } = MenuFooter_useLogoNegocio(baseUrl)
    const [avatarReady, setAvatarReady] = React.useState(false)
    const [nameReady, setNameReady] = React.useState(false)
    const [planReady, setPlanReady] = React.useState(false)
    const reducedMotion = useReducedMotion()
    const ready = !mobile || (avatarReady && nameReady && planReady)
    const soporte = MenuFooter_useSoporte(baseUrl, soporteUrl)

    return (
        <motion.div
            initial={mobile && !reducedMotion ? { y: 14 } : false}
            animate={mobile && !reducedMotion ? { y: ready ? 0 : 14 } : undefined}
            transition={{ duration: 0.22, ease: "easeOut" }}
            style={{
                visibility: ready ? undefined : "hidden",
                position: "relative",
                display: "flex",
                flexDirection: "column",
                gap: 16,
                paddingTop: 10,
                borderTop: "0",
            }}
        >
            <React.Suspense fallback={null}><MenuFooterCreditos baseUrl={baseUrl} /></React.Suspense>
            {/* Plan: gratis → "Mejorar"; premium → días restantes (26d) y,
                con 3 días o menos, botón "Renovar". */}
            <PlanEstado baseUrl={baseUrl} accentColor={accentColor} textColor="#176b24" menuStyle onReady={mobile ? setPlanReady : undefined} />
            <div
                style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingTop: 0,
                }}
            >
                {/* Avatar + nombre + flechita: abre el menú de la cuenta
                    (email, Planes, Más información, Eliminar cuenta). */}
                <MenuCuenta
                    baseUrl={baseUrl}
                    logoutUrl={logoutUrl}
                    logoImage={logoNegocio}
                    checkoutLogo={checkoutLogo}
                    onAvatarReady={mobile && logoLoaded ? setAvatarReady : undefined}
                    onNameReady={mobile ? setNameReady : undefined}
                />
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexShrink: 0,
                    }}
                >
                    <MenuFooterIconButton
                        icon={iconos?.logout}
                        defaultIcon={MenuFooterLogoutIcon}
                        ariaLabel="Cerrar sesión"
                        size={40}
                        onClick={() => MenuFooter_cerrarSesion(logoutUrl)}
                    />
                    <MenuFooterIconButton
                        icon={iconos?.soporte}
                        defaultIcon={MenuFooterSoporteIcon}
                        ariaLabel={soporte.prioritario ? "Soporte prioritario" : "Soporte: lista de espera"}
                        size={40}
                        onClick={() => window.open(soporte.url, "_blank", "noopener,noreferrer")}
                    />
                </div>
            </div>
        </motion.div>
    )
}

function NotificacionesFlotantes({
    baseUrl,
    accentColor,
    isMobile,
    abierto,
    onToggle,
    onClose,
    iconosNotif,
    employeeMode = false,
    onNavigate,
    qrSlot,
    messageSlot,
}: {
    qrSlot?: React.ReactNode
    messageSlot?: React.ReactNode
    baseUrl: string
    accentColor: string
    isMobile: boolean
    abierto: boolean
    onToggle: () => void
    onClose: () => void
    iconosNotif?: Record<string, string>
    employeeMode?: boolean
    onNavigate?: (seccion: string, notification?: any) => void
}) {
    return (
        <>
            <div
                style={{
                    position: "fixed",
                    top: isMobile ? 14 : 22,
                    right: isMobile ? 14 : 22,
                    zIndex: 70,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                }}
            >
                {messageSlot}
                {qrSlot}
                <BotonNotificaciones
                    apiBaseUrl={baseUrl}
                    modo="compacto"
                    employeeMode={employeeMode}
                    colorContador={accentColor}
                    onClick={onToggle}
                    icono={
                        iconosNotif?.botonAbrir
                            ? { src: iconosNotif.botonAbrir }
                            : undefined
                    }
                    style={{
                        border: "1px solid #eef1f6",
                        boxShadow:
                            "0 8px 20px rgba(15,23,42,0.14), 0 2px 8px rgba(15,23,42,0.08)",
                    }}
                />
            </div>
            <AnimatePresence>
                {abierto && (
                    <OverlayFade transition={undefined}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        style={{
                            position: "fixed",
                            inset: 0,
                            zIndex: 90,
                            background: "rgba(15,23,42,0.55)",
                            backdropFilter: "blur(3px)",
                            WebkitBackdropFilter: "blur(3px)",
                            display: "flex",
                            alignItems: isMobile ? "flex-end" : "center",
                            justifyContent: "center",
                            padding: isMobile ? 0 : 24,
                            boxSizing: "border-box",
                        }}
                    >
                        <motion.div
                            initial={
                                isMobile
                                    ? { y: "100%" }
                                    : { opacity: 0, scale: 0.94, y: 14 }
                            }
                            animate={
                                isMobile
                                    ? { y: 0 }
                                    : { opacity: 1, scale: 1, y: 0 }
                            }
                            exit={
                                isMobile
                                    ? { y: "100%" }
                                    : { opacity: 0, scale: 0.94, y: 14 }
                            }
                            transition={{
                                type: "spring",
                                stiffness: 340,
                                damping: 32,
                            }}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                                width: isMobile
                                    ? "100%"
                                    : "clamp(420px, 60vw, 820px)",
                                height: isMobile
                                    ? undefined
                                    : "clamp(440px, 60vh, 760px)",
                                // PC: vh fijo (andaba bien). Mobile: svh, no
                                // se recalcula durante el scroll como dvh.
                                maxHeight: isMobile ? "84svh" : "88vh",
                                display: "flex",
                                flexDirection: "column",
                                overflow: "hidden",
                                background:
                                    "linear-gradient(180deg, #ffffff 0%, #fbfcfe 100%)",
                                borderTopLeftRadius: 26,
                                borderTopRightRadius: 26,
                                borderBottomLeftRadius: isMobile ? 0 : 26,
                                borderBottomRightRadius: isMobile ? 0 : 26,
                                boxShadow:
                                    "0 30px 70px rgba(15,23,42,0.35), 0 10px 26px rgba(15,23,42,0.16)",
                                boxSizing: "border-box",
                            }}
                        >
                            {isMobile && (
                                <div
                                    style={{
                                        width: 40,
                                        height: 4,
                                        borderRadius: 2,
                                        background: "#e2e8f0",
                                        margin: "10px auto 0",
                                        flexShrink: 0,
                                    }}
                                />
                            )}

                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 10,
                                    padding: isMobile
                                        ? "14px 18px 12px"
                                        : "20px 22px 14px",
                                    borderBottom: "1px solid #f1f5f9",
                                    flexShrink: 0,
                                }}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 9,
                                    }}
                                >
                                    <div
                                        style={{
                                            width: 30,
                                            height: 30,
                                            borderRadius: 9,
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            background: `${accentColor}18`,
                                            color: accentColor,
                                            flexShrink: 0,
                                        }}
                                    >
                                        <svg
                                            width="16"
                                            height="16"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="1.9"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        >
                                            <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                                            <path d="M13.7 21a2 2 0 0 1-3.4 0" />
                                        </svg>
                                    </div>
                                    <span
                                        style={{
                                            fontSize: 17,
                                            fontWeight: 700,
                                            color: "#0f172a",
                                            letterSpacing: "-0.3px",
                                            fontFamily:
                                                "'Inter Display', -apple-system, sans-serif",
                                        }}
                                    >
                                        Notificaciones
                                    </span>
                                </div>
                                <BackButton onClick={onClose} aria-label="Cerrar" />
                            </div>

                            <div
                                style={{
                                    flex: 1,
                                    minHeight: 0,
                                    overflowY: "auto",
                                }}
                            >
                                <NotificacionesPanel
                                    apiBaseUrl={baseUrl}
                                    employeeMode={employeeMode}
                                    accentColor={accentColor}
                                    mostrarBotonPush
                                    iconoTurnoNuevo={
                                        iconosNotif?.turnoNuevo
                                            ? { src: iconosNotif.turnoNuevo }
                                            : undefined
                                    }
                                    iconoTurnoCancelado={
                                        iconosNotif?.turnoCancelado
                                            ? {
                                                  src: iconosNotif.turnoCancelado,
                                              }
                                            : undefined
                                    }
                                    iconoTurnoPendiente={
                                        iconosNotif?.turnoPendiente
                                            ? {
                                                  src: iconosNotif.turnoPendiente,
                                              }
                                            : undefined
                                    }
                                    iconoPagoAprobado={
                                        iconosNotif?.pagoAprobado
                                            ? { src: iconosNotif.pagoAprobado }
                                            : undefined
                                    }
                                    iconoListaEspera={
                                        iconosNotif?.listaEspera
                                            ? { src: iconosNotif.listaEspera }
                                            : undefined
                                    }
                                    iconoVencimiento={
                                        iconosNotif?.vencimiento
                                            ? { src: iconosNotif.vencimiento }
                                            : undefined
                                    }
                                    iconoRecordatorio={
                                        iconosNotif?.recordatorio
                                            ? { src: iconosNotif.recordatorio }
                                            : undefined
                                    }
                                    iconoReprogramacion={
                                        iconosNotif?.reprogramacion
                                            ? {
                                                  src: iconosNotif.reprogramacion,
                                              }
                                            : undefined
                                    }
                                    iconoTip={
                                        iconosNotif?.tip
                                            ? { src: iconosNotif.tip }
                                            : undefined
                                    }
                                    iconoSistema={
                                        iconosNotif?.sistema
                                            ? { src: iconosNotif.sistema }
                                            : undefined
                                    }
                                    onNavigate={(seccion, notification) => {
                                        onNavigate?.(seccion, notification)
                                        onClose()
                                    }}
                                />
                            </div>
                        </motion.div>
                    </OverlayFade>
                )}
            </AnimatePresence>
        </>
    )
}

function OnboardingNube_Fondo() {
    const blobs = [
        { size: 520, top: "-18%", left: "-12%", dur: 26, delay: 0 },
        { size: 420, top: "55%", left: "-14%", dur: 30, delay: 2 },
        { size: 480, top: "-10%", left: "55%", dur: 28, delay: 1 },
        { size: 380, top: "62%", left: "60%", dur: 24, delay: 3 },
        { size: 300, top: "30%", left: "30%", dur: 32, delay: 1.5 },
    ]

    const tonos = [
        "rgba(27,107,26,0.30)",
        "rgba(74,157,72,0.30)",
        "rgba(27,107,26,0.22)",
        "rgba(163,201,140,0.34)",
        "rgba(74,157,72,0.24)",
    ]

    return (
        <div
            style={{
                position: "fixed",
                inset: 0,
                zIndex: 0,
                overflow: "hidden",
                background:
                    "linear-gradient(180deg, #FBF9F5 0%, #F3F6EF 45%, #FBF9F5 100%)",
            }}
        >
            {blobs.map((b, i) => (
                <motion.div
                    key={i}
                    style={{
                        position: "absolute",
                        width: b.size,
                        height: b.size,
                        top: b.top,
                        left: b.left,
                        borderRadius: "50%",
                        filter: "blur(70px)",
                        background: `radial-gradient(circle, ${
                            tonos[i % tonos.length]
                        } 0%, transparent 72%)`,
                    }}
                    animate={{
                        x: [0, 40, -30, 0],
                        y: [0, -30, 20, 0],
                        scale: [1, 1.12, 0.96, 1],
                        opacity: [0.55, 0.85, 0.6, 0.55],
                    }}
                    transition={{
                        duration: b.dur,
                        delay: b.delay,
                        repeat: Infinity,
                        ease: "easeInOut",
                    }}
                />
            ))}

            <div
                style={{
                    position: "absolute",
                    inset: 0,
                    backdropFilter: "blur(2px)",
                    WebkitBackdropFilter: "blur(2px)",
                    background:
                        "radial-gradient(circle at 50% 40%, rgba(255,255,255,0.35), rgba(255,255,255,0.08) 60%)",
                }}
            />
        </div>
    )
}

function OnboardingNube_Folio({
    total,
    current,
}: {
    total: number
    current: number
}) {
    return (
        <div
            style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                marginBottom: 4,
            }}
        >
            <div
                style={{
                    fontFamily: OnboardingNube_FONT_DISPLAY,
                    fontSize: 40,
                    fontWeight: 700,
                    lineHeight: 1,
                    color: OnboardingNube_ACCENT,
                    letterSpacing: "-0.02em",
                }}
            >
                {String(current + 1).padStart(2, "0")}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {Array.from({ length: total }).map((_, i) => (
                    <motion.div
                        key={i}
                        animate={{
                            width: i === current ? 30 : 16,
                            backgroundColor:
                                i <= current
                                    ? OnboardingNube_ACCENT
                                    : OnboardingNube_HAIRLINE,
                        }}
                        transition={{ duration: 0.25, ease: "easeOut" }}
                        style={{ height: 3, borderRadius: 2 }}
                    />
                ))}
            </div>
        </div>
    )
}

function OnboardingNube_Glass({ children }: { children: React.ReactNode }) {
    return (
        <motion.div
            className="tn-onb-glass"
            animate={{
                borderRadius: [
                    "42px 46px 44px 48px / 46px 42px 48px 44px",
                    "48px 42px 46px 44px / 42px 48px 44px 46px",
                    "42px 46px 44px 48px / 46px 42px 48px 44px",
                ],
            }}
            transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
            style={{
                position: "relative",
                zIndex: 1,
                width: "min(100%, 460px)",
                background: "rgba(255,255,255,0.72)",
                backdropFilter: "blur(22px) saturate(160%)",
                WebkitBackdropFilter: "blur(22px) saturate(160%)",
                border: "1px solid rgba(255,255,255,0.8)",
                boxShadow:
                    "0 30px 70px rgba(18,19,26,0.14), 0 8px 24px rgba(18,19,26,0.06)",
                padding: "34px 30px",
                boxSizing: "border-box",
                fontFamily: OnboardingNube_FONT_BODY,
            }}
        >
            {children}
        </motion.div>
    )
}

function OnboardingNube_Input({
    label,
    optional,
    prefix,
    ...rest
}: {
    label: string
    optional?: boolean
    prefix?: string
} & React.InputHTMLAttributes<HTMLInputElement>) {
    return (
        <label
            style={{
                display: "block",
                width: "100%",
                minWidth: 0,
                flex: "1 1 0%",
            }}
        >
            <span
                style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    color: OnboardingNube_INK,
                    marginBottom: 6,
                }}
            >
                {label}
                {optional && (
                    <span
                        style={{
                            fontSize: 10.5,
                            fontWeight: 500,
                            color: OnboardingNube_MUTED,
                        }}
                    >
                        opcional
                    </span>
                )}
            </span>

            <div style={{ position: "relative", minWidth: 0 }}>
                {prefix && (
                    <span
                        style={{
                            position: "absolute",
                            left: 13,
                            top: "50%",
                            transform: "translateY(-50%)",
                            fontSize: 14.5,
                            fontWeight: 700,
                            color: OnboardingNube_MUTED,
                            pointerEvents: "none",
                        }}
                    >
                        {prefix}
                    </span>
                )}
                <input
                    {...rest}
                    style={{
                        width: "100%",
                        minWidth: 0,
                        padding: prefix ? "11px 13px 11px 26px" : "11px 13px",
                        borderRadius: 10,
                        border: `1.5px solid ${OnboardingNube_HAIRLINE}`,
                        background: "rgba(255,255,255,0.9)",
                        fontSize: 14.5,
                        fontFamily: OnboardingNube_FONT_BODY,
                        color: OnboardingNube_INK,
                        outline: "none",
                        boxSizing: "border-box",
                    }}
                />
            </div>
        </label>
    )
}

export { MenuFooterMiembro, MenuFooterIconButton, MenuFooterSoporteIcon, MenuFooterLogoutIcon, MenuCuentaSvg, MenuCuentaIconPlanes, MenuCuentaIconInfo, MenuCuentaIconTrash, MenuCuentaIconExterno, MenuCuentaItem, MenuCuentaDivider, MenuCuentaEliminarModal, MenuCuentaCheckoutLock, MenuCuentaCheckoutBrand, MenuCuentaPlanTarjeta, MenuCuentaGraciasCalendario, MenuCuentaGraciasPlanes, MenuCuentaPlanesModal, MenuCuentaGraciasDemo, MenuCuentaPagoRetorno, MenuCuenta, MenuFooterReferidosBanner, MenuFooter, NotificacionesFlotantes, OnboardingNube_Fondo, OnboardingNube_Folio, OnboardingNube_Glass, OnboardingNube_Input }
