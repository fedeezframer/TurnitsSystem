import { planRecoveryPath, selectStoredSession, verifyStoredSession } from "../../shared/session-startup"
import { registerNativePush } from "../../shared/native-push"
import { useNavigate } from "react-router"
import * as React from "react"
import BrandPreloader from "../../components/BrandPreloader"
import {
    useState,
    useEffect,
    useRef,
    useCallback,
    useLayoutEffect,
} from "react"
import { motion, AnimatePresence } from "framer-motion"
import { createPortal } from "react-dom"
import { GuardaSesion_leerJwt } from "./common"
import { TurnitsPanel_Inner } from "./layout"
import { TurnitsPanel_GuardaSesion } from "./sesion"
import { PanelErrorBoundary } from "./shared"
import { appConfig } from "../../config"
import { setPanelScope, type BranchPanelScope } from "../../shared/panel-scope"
import { BranchAdminContext } from "../../components/BranchAdmin"

const loadEmployeePanel = () => import("./empleado").then(m => ({ default: m.TurnitsEmpleadoPanel }))
const TurnitsEmpleadoPanel = React.lazy(loadEmployeePanel)

function TurnitsPanel_SessionRouter(props: any) {
    const navigate = useNavigate()
    const [sesion, setSesion] = React.useState<{
        rol: string
        slug: string
        sucursal?: BranchPanelScope
    } | null>(null)
    const [error, setError] = React.useState("")
    const [intento, setIntento] = React.useState(0)
    React.useEffect(() => {
        if (!sesion || !appConfig.nativeBusinessApp) return
        let pending = false
        const register = () => {
            if (pending || document.hidden) return
            pending = true
            void registerNativePush()
                .catch(() => console.warn("No se pudo activar el registro de notificaciones de iOS."))
                .finally(() => { pending = false })
        }
        register()
        document.addEventListener("visibilitychange", register)
        return () => document.removeEventListener("visibilitychange", register)
    }, [sesion])
    React.useEffect(() => {
        let alive = true
        let checking = false
        let verified = false
        let deadline: number | null = null
        let timer: number | undefined
        setError("")
        const session = selectStoredSession()
        if (!session) { window.location.replace("/login"); return }
        const token = session.token
        // Legacy components read different aliases. Keep them on the selected session.
        try {
            for (const key of ["access_token","user_token","token","auth_token","turnits_token"]) {
                if (key === "access_token") localStorage.setItem(key,token)
                else if (localStorage.getItem(key) && localStorage.getItem(key) !== token) localStorage.removeItem(key)
            }
        } catch {}
        const claims = token ? GuardaSesion_leerJwt(token) : null
        if (claims?.rol === "consumidor") {
            setPanelScope(null)
            window.location.replace("/browse")
            return
        }
        const slug =
            claims?.slug ||
            (() => {
                try {
                    return localStorage.getItem("user_slug") || ""
                } catch {
                    return ""
                }
            })()
        if (claims?.rol !== "empleado") {
            setPanelScope(null)
            const api = (props.baseUrl || appConfig.apiUrl).replace(/\/+$/, "")
            const check = async () => {
                if (!alive || checking) return
                checking = true
                window.clearTimeout(timer)
                if (deadline !== null && deadline <= Date.now()) setSesion(null)
                try {
                    const response = await verifyStoredSession(api, token)
                    if (!alive) return
                    if (response.status >= 500 || !response.data) throw new Error()
                    if (!response.ok || response.data.active !== true) {
                        window.location.replace("/login")
                        return
                    }
                    if (response.data.suscripcion?.vencida) {
                        if (response.data.slug) {
                            try { localStorage.setItem("user_slug", response.data.slug) } catch {}
                        }
                        void navigate(planRecoveryPath(window.location.search, appConfig.nativeBusinessApp), { replace: true })
                        return
                    }
                    deadline = response.data.suscripcion?.vencimiento_en ?? null
                    verified = true
                    setError("")
                    setSesion(current => current || { rol: claims?.rol || "owner", slug })
                } catch {
                    if (!alive) return
                    if (!verified || (deadline !== null && deadline <= Date.now())) setError("No pudimos verificar el acceso al panel.")
                } finally {
                    checking = false
                }
                if (alive) timer = window.setTimeout(check, deadline && deadline > Date.now() ? Math.min(60_000, deadline - Date.now()) : 60_000)
            }
            const visible = () => { if (!document.hidden) void check() }
            void check()
            window.addEventListener("focus", visible)
            document.addEventListener("visibilitychange", visible)
            return () => {
                alive = false
                window.clearTimeout(timer)
                window.removeEventListener("focus", visible)
                document.removeEventListener("visibilitychange", visible)
            }
        } else {
            void loadEmployeePanel().catch(() => {})
            const api = (props.baseUrl || appConfig.apiUrl).replace(/\/+$/, "")
            let scopeKey: string | undefined
            const check = async () => {
                if (!alive || checking) return
                checking = true
                window.clearTimeout(timer)
                try {
                    const response = await fetch(`${api}/sesion/panel/${encodeURIComponent(slug)}`, {
                        headers: { Authorization: `Bearer ${token}` }, cache: "no-store"
                    })
                    const data = await response.json().catch(() => null)
                    if (!alive) return
                    if ([401, 403].includes(response.status)) {
                        setPanelScope(null)
                        setSesion(null)
                        setError(data?.error || "Tu acceso al panel ya no está disponible.")
                        return
                    }
                    if (!response.ok || !data?.success) throw Error(data?.error || "No se pudo verificar tu acceso.")
                    const branch = data.tipo === "admin_sucursal" ? data.sucursal : null
                    const nextKey = branch ? `${branch.registro_id}:${branch.equipo_id}` : "empleado"
                    // A role/scope change must remount all cached sections instead of
                    // allowing an old branch's data to survive the authorization change.
                    if (verified && scopeKey !== nextKey) {
                        setPanelScope(null)
                        window.location.reload()
                        return
                    }
                    if (!verified) {
                        setPanelScope(branch)
                        setSesion({ rol: branch ? "admin_sucursal" : "empleado", slug, sucursal: branch })
                    }
                    scopeKey = nextKey
                    verified = true
                    setError("")
                } catch (e: any) {
                    if (alive && !verified) setError(e.message || "No se pudo verificar tu acceso.")
                } finally {
                    checking = false
                }
                if (alive) timer = window.setTimeout(check, 60_000)
            }
            const visible = () => { if (!document.hidden) void check() }
            void check()
            window.addEventListener("focus", visible)
            document.addEventListener("visibilitychange", visible)
            return () => {
                alive = false
                window.clearTimeout(timer)
                window.removeEventListener("focus", visible)
                document.removeEventListener("visibilitychange", visible)
            }
        }
    }, [props.baseUrl, navigate, intento])
    React.useEffect(() => {
        const session = selectStoredSession()
        if (!session?.exp) return
        let timer: number
        const check = () => {
            window.clearTimeout(timer)
            const current = selectStoredSession()
            if (!current) { window.location.replace("/login"); return }
            if (current.token !== session.token) { window.location.replace("/app"); return }
            timer = window.setTimeout(check, Math.min(2_147_000_000, Math.max(1000,current.exp * 1000 - Date.now())))
        }
        const visible = () => { if (!document.hidden) check() }
        check()
        document.addEventListener("visibilitychange",visible)
        return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange",visible) }
    },[])
    if (error) return <div className="app-page"><section className="app-card"><p role="alert">{error}</p><button type="button" className="app-button" onClick={() => setIntento(value => value + 1)}>Reintentar</button><p><a href="/login">Volver a iniciar sesión</a></p></section></div>
    if (false)
        return <TurnitsPanel_Inner {...props} />
    if (!sesion) return <BrandPreloader />
    if (sesion.rol === "empleado")
        return <React.Suspense fallback={<BrandPreloader />}><TurnitsEmpleadoPanel props={props} slug={sesion.slug} /></React.Suspense>
    return (
        <TurnitsPanel_GuardaSesion
            logoutUrl={props.logoutUrl || "/login"}
        >
            <BranchAdminContext.Provider value={sesion.sucursal || null}>
                <TurnitsPanel_Inner {...props} branchAdmin={sesion.sucursal} />
            </BranchAdminContext.Provider>
        </TurnitsPanel_GuardaSesion>
    )
}

function TurnitsPanel(props: any) {
    return (
        <PanelErrorBoundary>
            <TurnitsPanel_SessionRouter {...props} />
        </PanelErrorBoundary>
    )
}

export { TurnitsPanel_SessionRouter, TurnitsPanel }
