import { InlineLoading } from "./LoadingRunner"
import { useNativeDialogExit } from "./useNativeDialogExit"
import BackButton from "./BackButton"
import BookingAccountMenu from "./BookingAccountMenu"
import React from "react"

const storageKey = "turnits_booking_consumer_token"
let currentToken = ""

export function readBookingToken() {
    if (currentToken) return currentToken
    try {
        return localStorage.getItem(storageKey) || ""
    } catch {
        return ""
    }
}

export function saveBookingToken(token: string) {
    currentToken = token
    try {
        if (token) localStorage.setItem(storageKey, token)
        else localStorage.removeItem(storageKey)
    } catch {}
}

function displayAccountName(profile: { nombre_persona?: string; apellido?: string; email?: string }) {
    const name = [profile.nombre_persona, profile.apellido].filter(Boolean).join(" ").trim()
    if (name) return name
    const alias = profile.email?.split("@")[0]?.split("+")[0]?.replace(/[._-]+/g, " ").trim()
    return alias?.replace(/(^|\s)\p{L}/gu, letter => letter.toLocaleUpperCase("es")) || "Mi cuenta"
}

async function requestBookingCode(api: string, email: string, registro: boolean, challenge = "", codigo = "", signal?: AbortSignal) {
    const action = challenge ? "verificar-codigo" : "enviar-codigo"
    const response = await fetch(`${api}/consumidores/agenda/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, challenge, codigo, registro }),
        signal,
    })
    return { response, data: await response.json().catch(() => null) }
}

export default function BookingLogin({ api, onSession, accent, loginRequest, slug, onProfileChange, iconOnly = false }: {
    api: string
    onSession?: (token: string) => void
    accent?: string
    loginRequest?: number
    slug?: string
    onProfileChange?: () => void
    iconOnly?: boolean
}) {
    const [open, setOpen] = React.useState(false)
    const [accountName, setAccountName] = React.useState("")
    const [signedIn, setSignedIn] = React.useState(false)
    const [accountOpen, setAccountOpen] = React.useState(false)
    const accountButton = React.useRef<HTMLButtonElement>(null)
    const [signup, setSignup] = React.useState(false)
    const [registrationRetry, setRegistrationRetry] = React.useState(false)
    const dialog = React.useRef<HTMLDialogElement>(null)
    const titleId = React.useId()
    const googleHost = React.useRef<HTMLDivElement>(null)
    const [googleReady, setGoogleReady] = React.useState(false)
    const [googleError, setGoogleError] = React.useState("")
    const [email, setEmail] = React.useState("")
    const [challenge, setChallenge] = React.useState("")
    const [code, setCode] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState("")
    const pending = React.useRef(false)
    const afterExit = React.useRef<(() => void) | null>(null)
    const onDialogClosed = useNativeDialogExit(() => {
        resetForm()
        const completeSession = afterExit.current
        afterExit.current = null
        completeSession?.()
    })

    React.useEffect(() => {
        if (loginRequest) {
            if (!readBookingToken()) setSignedIn(false)
            openLogin()
        }
    }, [loginRequest])

    React.useEffect(() => {
        const token = readBookingToken()
        if (!token) return
        const request = new AbortController()
        fetch(`${api}/browse/identidad`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: request.signal,
        }).then(async response => {
            if (request.signal.aborted) return
            if (!response.ok) {
                if ([401, 403].includes(response.status) && readBookingToken() === token) saveBookingToken("")
                return
            }
            const result = await response.json()
            if (!request.signal.aborted && readBookingToken() === token && result.success && result.perfil) {
                setAccountName(displayAccountName(result.perfil))
                setSignedIn(true)
            }
        }).catch(() => {})
        return () => request.abort()
    }, [api])

    React.useEffect(() => {
        const panel = dialog.current
        if (open && !panel?.open) panel?.showModal()
        if (!open && panel?.open) panel.close()
    }, [open])

    React.useEffect(() => {
        if (!open || signup || challenge) return
        const request = new AbortController()
        let observer: ResizeObserver | undefined
        const referrer = document.querySelector<HTMLMetaElement>('meta[name="referrer"]')
        const previousReferrer = referrer?.content
        // Google validates the embedding site from the iframe's Referer header.
        if (referrer) referrer.content = "strict-origin"
        setGoogleError("")
        setGoogleReady(false)
        const started = Date.now()
        const readiness = window.setInterval(() => {
            const frame = googleHost.current?.querySelector("iframe")
            if (frame && frame.getBoundingClientRect().height > 0) {
                setGoogleReady(true)
                window.clearInterval(readiness)
            } else if (Date.now() - started > 8000) {
                setGoogleError("Google no está disponible en este momento.")
            }
        }, 500)
        async function setup() {
            const [google, response] = await Promise.all([
                import("../migrated/Login"),
                fetch(`${api}/auth/google/challenge`, {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: "{}", signal: request.signal,
                }),
            ])
            const result = await response.json()
            if (!response.ok || !result.nonce) throw new Error("Google no está disponible en este momento.")
            await google.loadGoogleScript()
            const identity = google.googleIdentity()
            const host = googleHost.current
            if (!identity || !host || request.signal.aborted) return
            identity.initialize({
                client_id: google.GOOGLE_CLIENT_ID, nonce: result.nonce, auto_select: false,
                callback: async ({ credential }) => {
                    if (!credential || request.signal.aborted || pending.current) return
                    pending.current = true
                    setBusy(true)
                    try {
                        const response = await fetch(`${api}/auth/google`, {
                            method: "POST", headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ credential, nonce: result.nonce, tipo_cuenta: "usuario" }),
                            signal: request.signal,
                        })
                        const data = await response.json()
                        if (request.signal.aborted) return
                        if (response.status === 404 && data.code === "google_registration_required") {
                            const address = typeof data.email === "string" ? data.email.trim().toLowerCase() : ""
                            if (!address) {
                                setSignup(true)
                                return
                            }
                            setEmail(address)
                            try {
                                const registration = await requestBookingCode(api, address, true, "", "", request.signal)
                                if (request.signal.aborted) return
                                if (!registration.response.ok || !registration.data?.success || typeof registration.data.challenge !== "string") {
                                    throw new Error(registration.data?.error || "No pudimos enviar el código. Volvé a intentar.")
                                }
                                setSignup(true)
                                setChallenge(registration.data.challenge)
                            } catch (error) {
                                if (request.signal.aborted) return
                                setSignup(true)
                                setRegistrationRetry(true)
                                setError(error instanceof Error ? error.message : "No pudimos enviar el código. Volvé a intentar.")
                            }
                            return
                        }
                        if (!response.ok || data.rol !== "consumidor" || !data.token) throw new Error(data.error || "No pudimos iniciar sesión con Google.")
                        finish(data.token, data)
                    } catch (error) {
                        if (!request.signal.aborted) setGoogleError(error instanceof Error ? error.message : "No pudimos iniciar sesión con Google.")
                    } finally {
                        pending.current = false
                        setBusy(false)
                    }
                },
            })
            let renderedWidth = 0
            observer = new ResizeObserver(() => {
                const width = Math.min(360, Math.floor(host.clientWidth))
                if (request.signal.aborted || width < 200 || width === renderedWidth) return
                renderedWidth = width
                host.replaceChildren()
                identity.renderButton(host, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "rectangular", logo_alignment: "left", width, locale: "es" })
            })
            observer.observe(host)
        }
        setup().catch(() => {
            if (!request.signal.aborted) setGoogleError("Google no está disponible en este momento.")
        })
        return () => {
            request.abort()
            observer?.disconnect()
            window.clearInterval(readiness)
            if (referrer && previousReferrer !== undefined) referrer.content = previousReferrer
        }
    }, [api, open, signup, challenge])

    function openLogin() {
        if (open || afterExit.current) return
        resetForm()
        setOpen(true)
    }

    function close() {
        setOpen(false)
    }

    function resetForm() {
        setSignup(false)
        setRegistrationRetry(false)
        setEmail("")
        setChallenge("")
        setCode("")
        setError("")
    }

    function finish(token: string, profile: Parameters<typeof displayAccountName>[0]) {
        const name = displayAccountName({ ...profile, email: profile.email || email })
        const completeSession = () => {
            setAccountName(name)
            saveBookingToken(token)
            onSession?.(token)
            setSignedIn(true)
        }
        if (!dialog.current?.open) {
            completeSession()
            return
        }
        afterExit.current = completeSession
        close()
    }

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (pending.current) return
        pending.current = true
        setBusy(true)
        setError("")
        let register = signup
        try {
            const address = email.trim().toLowerCase()
            let { response, data } = await requestBookingCode(api, address, register, challenge, code)
            if (!challenge && !register && response.status === 404 && data?.code === "consumer_registration_required") {
                register = true
                const registration = await requestBookingCode(api, address, register)
                response = registration.response
                data = registration.data
            }
            if (!response.ok || !data?.success) {
                throw new Error(data?.error || (response.status === 429 ? "Esperá unos minutos antes de volver a intentar." : "No pudimos continuar. Probá de nuevo."))
            }
            if (challenge && typeof data.token === "string" && data.token) finish(data.token, data)
            else if (!challenge && typeof data.challenge === "string" && data.challenge) {
                setSignup(register)
                setRegistrationRetry(false)
                setChallenge(data.challenge)
            } else throw new Error("No pudimos continuar. Probá de nuevo.")
        } catch (failure) {
            setSignup(register)
            if (register && !signup) setRegistrationRetry(true)
            setError(failure instanceof Error ? failure.message : "No pudimos continuar. Probá de nuevo.")
        } finally {
            pending.current = false
            setBusy(false)
        }
    }

    const control: React.CSSProperties = { font: "inherit", border: "1px solid currentColor", borderRadius: 10, padding: "10px 12px", minHeight: 44, color: "inherit", background: "transparent", boxSizing: "border-box", minWidth: 0 }
    const button: React.CSSProperties = { ...control, cursor: "pointer" }

    const primaryButton: React.CSSProperties = accent ? {
        ...button,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        border: 0,
        borderRadius: 999,
        background: accent,
        color: "#fff",
        fontSize: 13,
        fontWeight: 750,
        padding: "10px clamp(12px, 3vw, 17px)",
    } : button

    const actionColor = accent || "#1b6b1a"

    if (signedIn) return (
        <>
            <button ref={accountButton} type="button" aria-label={iconOnly ? "Mi cuenta" : undefined} aria-haspopup="dialog" aria-expanded={accountOpen}
                onClick={() => setAccountOpen(true)}
                style={{ display: "flex", alignItems: "center", gap: 7, minHeight: 44, maxWidth: "min(68vw, 280px)", padding: "0 4px", border: 0,
                    background: "transparent", color: "#171a17", font: "inherit", cursor: "pointer" }}>
                <span aria-hidden="true" style={{ display: "grid", placeItems: "center", flex: "0 0 25px", height: 25, borderRadius: "50%", background: actionColor, color: "white", fontSize: 13, fontWeight: 700 }}>{Array.from(accountName)[0]?.toLocaleUpperCase("es")}</span>
                {!iconOnly && <><strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 14 }}>{accountName}</strong>
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}><path d="m3 5 3 3 3-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></>}
            </button>
            {accountOpen && <BookingAccountMenu api={api} slug={slug} token={readBookingToken()} name={accountName} accent={accent ? "#196b1f" : actionColor}
                onClose={() => { setAccountOpen(false); requestAnimationFrame(() => accountButton.current?.focus()) }}
                onProfileChange={profile => { setAccountName(displayAccountName(profile)); onProfileChange?.() }}
                onLogout={() => {
                    saveBookingToken("")
                    onSession?.("")
                    setAccountOpen(false)
                    setSignedIn(false)
                    setAccountName("")
                }} />}
        </>
    )

    const [mailName, mailDomain] = email.trim().split("@")
    const maskedEmail = `${mailName.slice(0, 2)}••••${mailDomain ? `@${mailDomain}` : ""}`

    return (
        <>
        <button
            type="button"
            aria-label={iconOnly ? "Ingresar a mi cuenta" : undefined}
            style={accent ? {
                display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44,
                border: 0, background: "transparent", color: accent,
                padding: "0 4px", font: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer",
            } : button}
            onClick={openLogin}
        >
            {accent && (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
                    <circle cx="12" cy="8" r="3.5" />
                    <path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1" />
                </svg>
            )}
            {!iconOnly && (accent ? "Iniciar sesión" : "Ingresar con mi correo")}
        </button>
            <style>{`@keyframes booking-login-step-in{from{opacity:0}to{opacity:1}}@media(prefers-reduced-motion:no-preference){.booking-login-step{animation:booking-login-step-in .22s ease-out both}}@keyframes booking-login-spin{to{transform:rotate(360deg)}}.booking-login-spinner{animation:booking-login-spin .8s linear infinite}@media(prefers-reduced-motion:reduce){.booking-login-spinner{animation:none}}html:has(dialog.turnits-booking-login[open]){overflow:hidden;overscroll-behavior:none;scrollbar-gutter:stable}dialog.turnits-booking-login{overscroll-behavior:contain}dialog.turnits-booking-login::backdrop{background:rgba(12,16,13,.42)}.turnits-booking-login input:focus-visible{outline:2px solid ${actionColor};outline-offset:2px}.turnits-booking-login .booking-code:focus-within{outline:2px solid ${actionColor};outline-offset:4px;border-radius:5px}`}</style>
            <dialog ref={dialog} className="turnits-booking-login" aria-labelledby={titleId}
                onCancel={event => { event.preventDefault(); if (!busy) close() }}
                onClose={onDialogClosed}
                style={{ width: "min(calc(100% - 32px), 400px)", maxWidth: "none", maxHeight: "calc(100% - 24px)", boxSizing: "border-box", border: 0, borderRadius: 20, padding: "28px clamp(16px, 5vw, 28px)", color: "#171a17", background: "#fff", boxShadow: "0 24px 90px #1115" }}>
                <BackButton floating aria-label={challenge || signup ? "Volver" : "Cerrar"} disabled={busy}
                    onClick={() => {
                        setError("")
                        if (challenge) { setChallenge(""); setCode("") }
                        else if (signup) { setSignup(false); setRegistrationRetry(false) }
                        else close()
                    }} />
                <img src="/favicon-light.png" alt="" width={96} height={96} style={{ display: "block", margin: "0 auto 10px" }} />
                <form key={challenge ? "code" : registrationRetry ? "retry" : signup ? "signup" : "login"} className="booking-login-step" onSubmit={submit} style={{ display: "grid", gap: 15 }}>
                    <h2 id={titleId} style={{ margin: 0, fontSize: 19, lineHeight: 1.25 }}>
                        {challenge ? "Ingresá el código de verificación" : registrationRetry ? "Reintentá el envío del código" : "Ingresá tu correo electrónico"}
                    </h2>
                    {challenge ? <>
                        <p style={{ margin: 0, color: "#555", overflowWrap: "anywhere" }}>Te enviamos un código a <strong>{maskedEmail}</strong>{signup ? " para crear tu cuenta." : "."}</p>
                        <div className="booking-code" style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: "clamp(4px, 2vw, 9px)", position: "relative", marginTop: 8 }}>
                            {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true" style={{ display: "grid", placeItems: "center", height: 44, border: "1px solid #818781", borderRadius: 6, fontSize: 20, fontVariantNumeric: "tabular-nums" }}>{code[i]}</span>)}
                            <input key="code" autoFocus aria-label="Código de verificación" inputMode="numeric" autoComplete="one-time-code"
                                pattern="[0-9]{6}" required value={code} readOnly={busy}
                                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", boxSizing: "border-box", opacity: 0, fontSize: 16 }}
                                onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
                        </div>
                        {signup && <p style={{ margin: 0, fontSize: 13, color: "#555" }}>
                            Al crear tu cuenta, aceptás los <a href="/terminos" target="_blank" rel="noopener noreferrer" style={{ color: actionColor }}>Términos y Condiciones</a> y la <a href="/privacidad" target="_blank" rel="noopener noreferrer" style={{ color: actionColor }}>Política de Privacidad</a>.
                        </p>}
                        <button type="submit" disabled={busy} style={{ ...primaryButton, background: actionColor, color: "white", border: 0, borderRadius: 999 }}>{busy ? "Verificando…" : signup ? "Verificar y crear cuenta" : "Verificar código"}</button>
                    </> : registrationRetry ? <>
                        <p style={{ margin: 0, color: "#555", overflowWrap: "anywhere" }}>Correo para crear tu cuenta <strong>{maskedEmail}</strong></p>
                        <button type="submit" disabled={busy} style={{ ...primaryButton, background: actionColor, color: "white", border: 0, borderRadius: 999 }}>
                            {busy ? "Enviando…" : "Reintentar envío"}
                        </button>
                    </> : <>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <input key="email" autoFocus aria-label="Correo electrónico" required type="email" autoComplete="email"
                                maxLength={254} value={email} readOnly={busy} onChange={event => setEmail(event.target.value)}
                                style={{ ...control, flex: 1, width: 0, borderRadius: 999, fontSize: 16 }} />
                            <button type="submit" disabled={busy} aria-label="Enviar código"
                                style={{ ...button, display: "grid", placeItems: "center", borderRadius: "50%", width: 44, flex: "0 0 44px", padding: 0, border: 0, background: actionColor, color: "white", fontSize: 22 }}>
                                {busy ? <img className="booking-login-spinner" src="/assets/mingcute_loading-line.svg" alt="" width={24} height={24} style={{ filter: "invert(1)" }} /> : (
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                                        <path d="M20 12L4 12M13 5L20 12L13 19" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" stroke="white" />
                                    </svg>
                                )}
                            </button>
                        </div>
                        {signup ? <>
                            <p style={{ margin: "8px 0 0", color: "#555" }}>Con tu cuenta de Turnits podés acceder a una experiencia personalizada según tus gustos.</p>
                            <p style={{ margin: 0, color: "#555" }}>Al continuar, aceptás los <a href="/terminos" target="_blank" rel="noopener noreferrer" style={{ color: actionColor }}>Términos y Condiciones</a> y la <a href="/privacidad" target="_blank" rel="noopener noreferrer" style={{ color: actionColor }}>Política de Privacidad</a>.</p>
                        </> : <>
                            {open && <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", rowGap: 12, margin: "6px 0 4px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 12, color: "#666c66", fontSize: 12 }}>
                                    <span aria-hidden="true" style={{ flex: 1, height: 1, background: "#d6d9d6" }} />
                                    <span>o</span>
                                    <span aria-hidden="true" style={{ flex: 1, height: 1, background: "#d6d9d6" }} />
                                </div>
                                <div ref={googleHost} style={{ gridArea: "2 / 1", minHeight: 40, opacity: googleReady ? 1 : 0 }} aria-hidden={!googleReady} />
                                {!googleReady && <button type="button" disabled style={{ ...button, gridArea: "2 / 1", minHeight: 40, padding: "6px 12px", cursor: "default", borderRadius: 4, borderColor: "#dadce0", background: "#fff", zIndex: 1 }}>
                                    {googleError ? "Google no disponible" : <InlineLoading label="Cargando Google…" size="small" />}
                                </button>}
                            </div>}
                            {googleReady && googleError && <p role="status" style={{ margin: 0, color: "#555", fontSize: 13 }}>{googleError}</p>}
                            <div style={{ borderTop: "1px solid #d6d9d6", paddingTop: 12, textAlign: "center", color: "#555" }}>
                                <div>¿No tenés cuenta?</div>
                                <button type="button" disabled={busy} onClick={() => { setSignup(true); setError("") }}
                                    style={{ ...button, border: 0, padding: 0, fontWeight: 700, color: actionColor }}>Registrarse</button>
                            </div>
                        </>}
                    </>}
                    {error && <span role="alert" style={{ color: "#a02424" }}>{error}</span>}
                </form>
            </dialog>
        </>
    )
}
