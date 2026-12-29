import "./booking-transfer.css"
import "./booking-redesign.css"
import "../shared/store-fonts.css"
import { CartDatePicker, CartTimePicker } from "../components/BookingCartPickers"
import { InlineLoading } from "../components/LoadingRunner"
import { OverlayFade } from "../components/OverlayFade"
import promosArrow from "../components/boxicons_arrow-down-right-stroke-filled.svg"
import PublicOverlay from "../components/PublicOverlay"
import { PublicHeaderLogo } from "../components/PublicHeaderLogo"
import BackButton from "../components/BackButton"
import TicketIcon from "../components/TicketIcon"
import { allocateServiceTickets, fetchMembershipTickets, type MembershipTickets } from "../shared/membership-tickets"
import BookingLogin, { readBookingToken, saveBookingToken } from "../components/BookingLogin"
import { appConfig } from "../config"
import { validNationalPhone, phoneLimit, parsePhoneInput, phoneHint, validInternationalPhone } from "../shared/phone-policy.js"
import { SoftRouteLoading, useStartupLoading } from "../components/BrandPreloader"
import { consumerHeaders } from "../shared/consumer-session"
import { bookingSteps, firstSlotAfterBasket, onlyBookableBranch, resolveBookingStep } from "../shared/booking-flow"
import * as React from "react"
import { cardRadius, iconRadius, DEFAULT_BOOKING_THEME, storeTheme, type BusinessAppearance } from "../shared/appearance.js"
import { promoAppliesOn, promoAppliesAt, promoDaysLabel } from "../shared/promotions.js"
import type {MapBranch} from "../components/BranchMap"
const BranchSelection=React.lazy(()=>import("../components/BranchMap").then(m=>({default:m.BranchSelection})))

import { motion, AnimatePresence } from "framer-motion"

const SUCCESS_URL = `${appConfig.siteUrl}/success`
const PENDIENTE_URL = `${appConfig.siteUrl}/pendiente`
const ALERT_URL = `${appConfig.siteUrl}/alert`
const ERROR_URL = `${appConfig.siteUrl}/error`

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const TIPOS_ACEPTADOS = ["image/jpeg", "image/png", "image/webp"]
const MAX_BYTES = 3 * 1024 * 1024 // 3MB
const GRID_GAP = 10
const CUALQUIER_PROFESIONAL = "cualquiera"

export const DEFAULT_TEMA = DEFAULT_BOOKING_THEME

// Máximo de días que se muestran en el paso de elegir día (2 filas de 4)
const MAX_DIAS_VISIBLES = 8
// Con "Ver más días" se suman 2 filas más de 4
const MAX_DIAS_EXPANDIDO = 16

const DIAS = [
    "domingo",
    "lunes",
    "martes",
    "miercoles",
    "jueves",
    "viernes",
    "sabado",
]

const PAISES = [
    { code: "AR", flag: "🇦🇷", dial: "+54", name: "Argentina" },
    { code: "UY", flag: "🇺🇾", dial: "+598", name: "Uruguay" },
    { code: "CL", flag: "🇨🇱", dial: "+56", name: "Chile" },
    { code: "PY", flag: "🇵🇾", dial: "+595", name: "Paraguay" },
    { code: "BO", flag: "🇧🇴", dial: "+591", name: "Bolivia" },
    { code: "BR", flag: "🇧🇷", dial: "+55", name: "Brasil" },
    { code: "PE", flag: "🇵🇪", dial: "+51", name: "Perú" },
    { code: "CO", flag: "🇨🇴", dial: "+57", name: "Colombia" },
    { code: "MX", flag: "🇲🇽", dial: "+52", name: "México" },
    { code: "US", flag: "🇺🇸", dial: "+1", name: "Estados Unidos" },
    { code: "ES", flag: "🇪🇸", dial: "+34", name: "España" },
]

interface Tema extends BusinessAppearance {
    primario: string
    secundario: string
    fondo: string
    texto: string
    acento: string
}
interface DatosBancarios {
    banco?: string
    titular?: string
    cbu?: string
    alias?: string
}
interface Negocio {
    business_name: string
    logo_url: string | null
    tema: Tema
    horarios: Record<string, { activo: boolean }>
    excepciones: any[]
    suspendido?: boolean
    plan: "gratis" | "basico" | "premium"
    tiene_mp: boolean
    metodos_pago_disponibles: string[]
    metodo_pago: "none" | "sena" | "total"
    agenda_sin_pagos?: boolean
    porcentaje_sena: number
    datos_bancarios: DatosBancarios | null
}
interface BookingPromo {
 dias_semana?: number[] | null;
 hora_desde?: string | null;hora_hasta?: string | null;
 imagenes?:{id:string;tipo:string;url:string}[];
 id:string;nombre:string;tipo:"combo"|"descuento";servicio_id:string;precio_original:number;precio_final:number;duracion:number;fecha_inicio:string;fecha_fin:string;items:{id:string;tipo:string;nombre:string;cantidad:number}[]
}
interface Servicio {
    categoria?: { id: string; titulo: string; descripcion: string } | null
    precio_original?: number
    promo_id?: string
    id: string
    nombre: string
    descripcion: string
    imagen: string
    duracion: number
    precio: number
    capacidad: number
}
interface BasketItem {
    sucursal_id?: string
    id: string
    servicio_id: string
    servicio_nombre: string
    imagen?: string
    equipo_id: string | null
    equipo_nombre: string | null
    fecha: string
    hora: string
    precio: number
    duracion: number
    promocion_id: string | null
}
interface Profesional {
    id: string
    nombre: string
    apellido: string | null
    color: string
    foto_url: string | null
}
interface Slot {
    hora: string
    lleno: boolean
    disponibles: number
    equipo_id?: string | null
}
interface Extra {
    id: string
    nombre: string
    descripcion?: string | null
    precio: number
    stock?: number | null
    imagen_url?: string | null
}
interface ExtraSeleccionado {
    cantidad: number
    id: string
    nombre: string
    precio: number
    imagen_url?: string | null
}
type MetodoKey = "mercadopago" | "tarjeta" | "transferencia" | "efectivo"
type CheckoutMethod = MetodoKey | "tickets" | "sin_pago"
type FranjaId = "todos" | "manana" | "tarde" | "noche"

interface ExcepcionInfo {
    type: "block" | "custom"
    slots?: [string, string][]
}
type ExcepcionesMap = Record<string, ExcepcionInfo>

function normalizarExcepciones(raw: any): ExcepcionesMap {
    const map: ExcepcionesMap = {}
    if (!Array.isArray(raw)) return map
    for (const exc of raw) {
        if (typeof exc === "string") {
            map[exc] = { type: "block" }
        } else if (exc && typeof exc === "object" && exc.fecha) {
            map[exc.fecha] = {
                type: exc.type === "custom" ? "custom" : "block",
                slots: Array.isArray(exc.slots) ? exc.slots : undefined,
            }
        }
    }
    return map
}

/* getSlugFromUrl: lee el slug del negocio desde la URL de la agenda
   pública. Soporta las dos formas de link:
     - Nueva (URL amigable):  https://turnits.com/agenda/maria
     - Anterior (querystring): https://turnits.com/agenda?u=maria
   Se prioriza el path (/agenda/maria) y, si no matchea, se cae al
   querystring (?u=maria) para no romper enlaces viejos ya compartidos
   (WhatsApp, Instagram bio, Google, etc.). Si ninguno de los dos está
   presente, se usa manualSlug (el de prueba en Framer) o el último
   slug guardado en localStorage. */
function getSlugFromUrl(manualSlug: string): string {
    if (typeof window === "undefined") return manualSlug || ""

    let fromUrl = ""
    try {
        const path = window.location.pathname || ""
        const match = path.match(/\/agenda(?:-test)?\/([^\/?#]+)/i)
        if (match && match[1]) fromUrl = decodeURIComponent(match[1])
    } catch {}

    if (!fromUrl) {
        try {
            fromUrl = new URLSearchParams(window.location.search).get("u") || ""
        } catch {}
    }

    if (fromUrl) {
        const clean = fromUrl.toLowerCase().trim()
        try {
            localStorage.setItem("user_slug", clean)
        } catch {}
        return clean
    }

    try {
        return manualSlug?.trim() || localStorage.getItem("user_slug") || ""
    } catch {
        return manualSlug?.trim() || ""
    }
}

const padZ = (n: number) => String(n).padStart(2, "0")
const toISO = (y: number, m: number, d: number) =>
    `${y}-${padZ(m + 1)}-${padZ(d)}`

function getHoyBA(): Date {
    const d = new Date(
        new Date().toLocaleString("en-US", {
            timeZone: "America/Argentina/Buenos_Aires",
        })
    )
    d.setHours(0, 0, 0, 0)
    return d
}
function getHoyBAISO(): string {
    return new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Argentina/Buenos_Aires",
    })
}
function getMinutosAhoraBA(): number {
    const str = new Date().toLocaleString("en-US", {
        timeZone: "America/Argentina/Buenos_Aires",
        hour: "numeric",
        minute: "numeric",
        hour12: false,
    })
    const [h, m] = str.split(":").map(Number)
    return h * 60 + m
}

function formatearFecha(fechaISO: string): string {
    if (!fechaISO) return ""
    try {
        const [y, m, d] = fechaISO.split("-").map(Number)
        const date = new Date(y, m - 1, d, 12)
        const texto = date.toLocaleDateString("es-AR", {
            weekday: "long",
            day: "numeric",
            month: "long",
        })
        return texto.charAt(0).toUpperCase() + texto.slice(1)
    } catch {
        return fechaISO
    }
}
function formatearMoneda(valor: number): string {
    try {
        return valor.toLocaleString("es-AR", {
            style: "currency",
            currency: "ARS",
            maximumFractionDigits: 0,
        })
    } catch {
        return `$${valor}`
    }
}
function parseDesc(raw: string): { imagen: string; descripcion: string } {
    const match = (raw || "").match(/^\[img:(.*?)\](.*)$/s)
    if (match) return { imagen: match[1].trim(), descripcion: match[2].trim() }
    return { imagen: "", descripcion: raw || "" }
}
function flagUrl(code: string): string {
    return `https://flagcdn.com/${code.toLowerCase()}.svg`
}

function minutosDeHora(hora: string): number {
    const [h, m] = hora.split(":").map(Number)
    return h * 60 + (m || 0)
}
function getFranjaDeSlot(
    hora: string,
    corteManana: number,
    corteTarde: number
): Exclude<FranjaId, "todos"> {
    const mins = minutosDeHora(hora)
    if (mins < corteManana * 60) return "manana"
    if (mins < corteTarde * 60) return "tarde"
    return "noche"
}
// ────────────────────────────────────────────────────────────
// Helpers de color de tema. El componente puede vivir sobre
// cualquier fondo de página (el fondo de la página NO es el
// mismo que negocio.tema.fondo), así que en vez de usar grises
// fijos ("#111827", "#6B7280", "#94a3b8", etc.) en cada estilo
// inline, generamos variables CSS a partir del tema del negocio
// y las aplicamos en el contenedor raíz. Todo lo demás referencia
// esas variables (var(--bf-text), var(--bf-text-muted), etc.) en
// vez de un color fijo, así el contraste siempre es correcto sin
// importar qué "tema.fondo" y "tema.texto" haya elegido el
// negocio, ni qué color de fondo tenga la página que lo rodea.
// ────────────────────────────────────────────────────────────
function withAlpha(hex: string, alphaHex: string): string {
    if (!hex || hex[0] !== "#") return hex
    // ya trae alpha (8 dígitos) → lo reemplazamos
    const base = hex.length === 9 ? hex.slice(0, 7) : hex
    return `${base}${alphaHex}`
}

function buildTemaVars(tema: Tema): React.CSSProperties {
    const cardShape = tema.forma_tarjetas && tema.forma_tarjetas !== "original" ? cardRadius(tema.forma_tarjetas) : undefined
    return {
        "--bf-bg": tema.fondo,
        "--bf-service-radius": cardShape,
        "--bf-row-radius": cardShape,
        "--bf-card-radius": cardShape,
        "--bf-text": tema.texto,
        "--bf-text-muted": withAlpha(tema.texto, "99"), // ~60%
        "--bf-text-faint": withAlpha(tema.texto, "66"), // ~40%
        "--bf-border": withAlpha(tema.texto, "1f"), // ~12%
        "--bf-border-strong": withAlpha(tema.texto, "40"), // ~25%
        "--bf-card-bg": `color-mix(in srgb, ${tema.fondo} 97%, ${tema.texto} 3%)`,
        "--bf-panel-bg": `color-mix(in srgb, ${tema.fondo} 94%, ${tema.texto} 6%)`,
        "--bf-input-bg": `color-mix(in srgb, ${tema.fondo} 100%, white 0%)`,
    } as React.CSSProperties
}

const bookingStyles = `
.bf-extras-row::-webkit-scrollbar { display: none; }

* { box-sizing: border-box; }

.bf-flag-emoji {
    display: inline-block;
    width: 20px;
    height: 14px;
    border-radius: 2px;
    object-fit: cover;
    flex-shrink: 0;
    box-shadow: 0 0 0 1px rgba(0,0,0,0.08);
}
.bf-flag-code {
    display: inline;
    font-weight: 700;
    letter-spacing: 0.02em;
}

/* FIX-SCROLL: listas que pueden crecer sin límite (muchos
   servicios, muchos profesionales, muchos horarios) reciben un
   alto máximo + scroll vertical propio, en vez de empujar el
   layout hacia abajo indefinidamente. Scrollbar finita y con los
   colores del tema del negocio (no gris fijo), visible solo si
   hace falta. */
.bf-scroll-list {
    scrollbar-width: thin;
    scrollbar-color: var(--bf-border-strong) transparent;
}
.bf-scroll-list::-webkit-scrollbar {
    width: 6px;
}
.bf-scroll-list::-webkit-scrollbar-track {
    background: transparent;
}
.bf-scroll-list::-webkit-scrollbar-thumb {
    background-color: var(--bf-border-strong);
    border-radius: 999px;
}


@media (min-width: 861px) {
    .bf-catalog-shell {max-width:800px!important;padding:0 32px!important}
    .bf-professionals-grid {display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px!important;max-height:none!important;overflow:visible!important;padding-right:0!important;margin-right:0!important}
    .bf-services-grid {grid-template-columns:repeat(3,minmax(0,1fr))!important;column-gap:22px!important;row-gap:26px!important}
    .bf-days-block {max-width:720px!important}
    .bf-days-grid {grid-template-columns:repeat(5,minmax(0,1fr))!important}
    .bf-days-grid > button {min-height:80px;padding:14px 16px!important}
    .bf-days-grid > button > span:first-child {font-size:20px!important}
    .bf-times-grid {grid-template-columns:repeat(4,minmax(0,1fr))!important}
    .bf-extras-desktop-wrap {max-width:100%!important;overflow:visible!important;mask-image:none!important;-webkit-mask-image:none!important}
    .bf-extras-desktop-wrap .bf-extras-row {flex-wrap:wrap;gap:12px!important;justify-content:flex-start!important;width:100%!important;transform:none!important}
}

.bf-checkout-shell {
    width: 100%;
    max-width: 100%;
    min-height: 100vh;
    display: flex;
    align-items: stretch;
    overflow-x: hidden;
}
.bf-checkout-left {
    flex: 0 0 50%;
    width: 50%;
    display: flex;
    justify-content: center;
    padding: 56px 40px;
    box-sizing: border-box;
    min-width: 0;
    max-width: 50%;
}
.bf-checkout-left-inner {
    width: 100%;
    max-width: 460px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 20px;
}
.bf-checkout-right {
    flex: 0 0 33%;
    max-width: 420px;
    min-width: 320px;
    background: transparent;
    padding: 56px 40px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 20px;
    position: sticky;
    top: 0;
    align-self: flex-start;
}
@media (max-width: 860px) {
    .bf-checkout-shell {
        flex-direction: column;
        min-height: 0;
        width: 100%;
        max-width: 100vw;
        overflow-x: hidden;
    }
    .bf-checkout-left,
    .bf-checkout-right {
        flex-basis: auto;
        width: 100%;
        max-width: 100%;
        min-width: 0;
        position: static;
        padding: 24px 16px;
    }
    .bf-checkout-left-inner {
        max-width: 100%;
    }
}

.bf-row-2 {
    display: flex;
    gap: 10px;
    width: 100%;
    min-width: 0;
}
.bf-row-2 > * {
    flex: 1 1 0%;
    min-width: 0;
}
`

function BookingLoading({ h = 52, label = "Cargando agenda…" }: { h?: number; label?: string }) {
    return <div style={{ display: "grid", placeItems: "center", minHeight: h, width: "100%" }}><InlineLoading label={label} /></div>
}

function Reveal({
    visible,
    children,
}: {
    visible: boolean
    children: React.ReactNode
}) {
    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                    style={{ width: "100%" }}
                >
                    {children}
                </motion.div>
            )}
        </AnimatePresence>
    )
}

function SectionLabel({ text, accent }: { text: string; accent: string }) {
    return (
        <div
            style={{
                fontSize: 11,
                fontWeight: 700,
                color: "var(--bf-text-faint)",
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                marginBottom: 10,
                marginTop: 4,
            }}
        >
            {text}
        </div>
    )
}

function ProgressBar({
    steps,
    stepIndex,
    labels,
    accent,
    onJump,
}: {
    steps: string[]
    stepIndex: number
    labels: Record<string, string>
    accent: string
    onJump: (id: string) => void
}) {
    if (steps.length <= 1) return null
    return (
        <div style={{ width: "100%", minWidth: 0 }}>
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    marginBottom: 8,
                    gap: 8,
                }}
            >
                <span
                    style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--bf-text)",
                        flexShrink: 0,
                    }}
                >
                    Paso {stepIndex + 1} de {steps.length}
                </span>
                <span
                    style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: accent,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                    }}
                >
                    {labels[steps[stepIndex]]}
                </span>
            </div>
            <div style={{ display: "flex", gap: 5, width: "100%" }}>
                {steps.map((id, i) => {
                    const done = i < stepIndex
                    const activo = i === stepIndex
                    return (
                        <div
                            key={id}
                            onClick={() => done && onJump(id)}
                            title={labels[id]}
                            style={{
                                flex: 1,
                                minWidth: 0,
                                height: 5,
                                borderRadius: 999,
                                background:
                                    done || activo
                                        ? accent
                                        : "var(--bf-border-strong)",
                                opacity: activo ? 1 : done ? 0.55 : 1,
                                cursor: done ? "pointer" : "default",
                                transition: "background 0.25s ease",
                            }}
                        />
                    )
                })}
            </div>
        </div>
    )
}

export function BookingBackButton({ onClick, label = "Volver" }: { onClick: () => void; label?: string }) {
    return <div style={{ display: "flex", justifyContent: "flex-end", width: "100%", marginBottom: 2 }}>
        <BackButton aria-label={label} onClick={onClick} />
    </div>
}

export function bookingPaymentLabel(method: MetodoKey | "", fallback: string) {
    if (method === "mercadopago") return "Pagar con Mercado Pago"
    if (method === "tarjeta") return "Pagar con tarjeta"
    if (method === "transferencia") return "Enviar comprobante"
    if (method === "efectivo") return "Pagar en el local"
    return fallback
}

// ────────────────────────────────────────────────────────────
// FillButton — botón con relleno animado (sube desde abajo en
// hover), ripple de click desde el punto exacto tocado, y leve
// scale al presionar. variant="solid" (fondo negro, texto blanco
// en reposo) o "outline" (fondo blanco, borde negro, texto negro
// en reposo — pasa a blanco apenas arranca el relleno).
// ────────────────────────────────────────────────────────────
export function FillButton({
    onClick,
    disabled,
    fill,
    children,
    style,
    variant = "solid",
}: {
    onClick?: () => void
    disabled?: boolean
    fill: string
    children: React.ReactNode
    style?: React.CSSProperties
    variant?: "solid" | "outline"
}) {
    const [pressed, setPressed] = React.useState(false)
    const [hovered, setHovered] = React.useState(false)
    const [ripples, setRipples] = React.useState<
        { id: number; x: number; y: number }[]
    >([])
    const filled = !disabled && (hovered || pressed)
    const isOutline = variant === "outline"
    // outline: texto principal sobre fondo del botón en reposo,
    // blanco apenas el relleno de acento empieza a subir (mismo
    // trigger que la capa de relleno, así el texto nunca queda
    // ilegible contra el fondo de acento)
    const textColor = isOutline ? (filled ? "#fff" : "var(--bf-text)") : "#fff"

    function spawnRipple(clientX: number, clientY: number, rect: DOMRect) {
        const id = Date.now() + Math.random()
        const x = clientX - rect.left
        const y = clientY - rect.top
        setRipples((r) => [...r, { id, x, y }])
        // se auto-elimina cuando termina la animación (600ms) para no
        // acumular nodos si el usuario clickea repetido
        window.setTimeout(() => {
            setRipples((r) => r.filter((rp) => rp.id !== id))
        }, 620)
    }

    return (
        <button
            type="button"
            className="rf-fillbtn"
            onClick={onClick}
            disabled={disabled}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => {
                setHovered(false)
                setPressed(false)
            }}
            onMouseDown={(e) => {
                if (disabled) return
                setPressed(true)
                spawnRipple(
                    e.clientX,
                    e.clientY,
                    e.currentTarget.getBoundingClientRect()
                )
            }}
            onMouseUp={() => setPressed(false)}
            onTouchStart={(e) => {
                if (disabled) return
                setPressed(true)
                const t = e.touches[0]
                if (t)
                    spawnRipple(
                        t.clientX,
                        t.clientY,
                        e.currentTarget.getBoundingClientRect()
                    )
            }}
            onTouchEnd={() => setPressed(false)}
            style={{
                position: "relative",
                overflow: "hidden",
                isolation: "isolate",
                boxSizing: "border-box",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                minWidth: 140,
                maxWidth: "100%",
                padding: "10px 5px",
                borderRadius: 5,
                border: isOutline ? "1.5px solid var(--bf-text)" : "none",
                background: isOutline ? "var(--bf-input-bg, #fff)" : "#000",
                fontFamily: "inherit",
                fontWeight: 400,
                fontSize: 15,
                cursor: disabled ? "not-allowed" : "pointer",
                opacity: disabled ? 0.5 : 1,
                WebkitTapHighlightColor: "transparent",
                transform: pressed
                    ? "scale(0.97)"
                    : hovered
                      ? "translateY(-1px)"
                      : "translateY(0)",
                boxShadow:
                    hovered && !pressed
                        ? "0 8px 18px rgba(0,0,0,0.22)"
                        : "0 1px 2px rgba(0,0,0,0.08)",
                transition:
                    "transform 0.18s cubic-bezier(0.4,0,0.2,1), box-shadow 0.18s ease",
                ...style,
            }}
        >
            {/* Capa 1: relleno de acento — el "frame" que sube desde
                abajo y cubre todo el fondo del botón en hover */}
            <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ scaleY: filled ? 1 : 0 }}
                transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                style={{
                    position: "absolute",
                    inset: 0,
                    background: fill,
                    transformOrigin: "bottom",
                    zIndex: 0,
                }}
            />

            {/* Capa 2: ripples de click — nacen del punto exacto tocado */}
            {ripples.map((r) => (
                <motion.span
                    key={r.id}
                    aria-hidden="true"
                    initial={{
                        width: 0,
                        height: 0,
                        opacity: 0.4,
                        x: r.x,
                        y: r.y,
                    }}
                    animate={{
                        width: 240,
                        height: 240,
                        opacity: 0,
                        x: r.x - 120,
                        y: r.y - 120,
                    }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        borderRadius: "50%",
                        background: "rgba(255,255,255,0.35)",
                        zIndex: 1,
                        pointerEvents: "none",
                    }}
                />
            ))}

            {/* Capa 3: contenido, siempre arriba de todo */}
            <motion.span
                animate={{ scale: pressed ? 0.97 : 1 }}
                transition={{ duration: 0.12 }}
                style={{
                    position: "relative",
                    zIndex: 2,
                    color: textColor,
                    transition: "color 0.15s ease",
                    whiteSpace: "normal",
                    textAlign: "center",
                }}
            >
                {children}
            </motion.span>
        </button>
    )
}

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight auto
 */
export default function BookingFlow(props: any) {
    const {
        baseUrl = appConfig.apiUrl,
        manualSlug = "",
        initialBusiness,
        useNegocioTheme: usarTemaProp,
        accentColor = "#000000",
        placeholderImage,
        placeholderAvatar,
        iconoCualquiera,
        iconoVerCombo,
        habilitarListaEspera = true,
        habilitarFiltroFranja = true,
        franjaCorteManana = 13,
        franjaCorteTarde = 19,
        logoTarjeta,
        logoMercadoPago,
        logoTransferencia,
        logoEfectivo,
        iconoSinPago,
        imagenNoDisponible,
        iconoAdjuntar,
        notaMaxCaracteres = 300,
        notaPlaceholder = "Ej: preferencia de color, alergias, algo que debamos saber antes del turno...",
        habilitarExtras = true,
        tituloExtras = "Sumá algo más a tu turno",
    } = props

    const api = baseUrl.replace(/\/+$/, "")
    const bookingQuery = React.useMemo(() => new URLSearchParams(window.location.search), [slugFromQueryKey()])
    function slugFromQueryKey(){ return window.location.pathname + window.location.search }
    const browseOfferId = bookingQuery.has("oferta_cliente") ? "" : bookingQuery.get("browse_offer_id") || ""
    const personalKey=bookingQuery.get("oferta_cliente") || ""
    const buscarProximoTurno = !browseOfferId && !personalKey
    const [personal,setPersonal]=React.useState<(Pick<BookingPromo,"items"> & {precio:number;original:number;fecha:string|null;hora:string|null;vence:string})|null>(null)
    const [personalError,setPersonalError]=React.useState("")
    const primaryPersonal=personal?.items.find(i=>i.tipo==="servicio")
    const repetirReserva = bookingQuery.get("repetir") === "1"
    const bookingServiceId = personalKey ? primaryPersonal?.id || "" : bookingQuery.get("servicio_id") || ""
    const requestedCategoryId = !bookingServiceId && !browseOfferId && !personalKey ? bookingQuery.get("categoria_id") || "" : ""
    const categoryFirst = !!requestedCategoryId
    const requestedPromoId = bookingQuery.get("promo_id") || ""
    const linkHorario = bookingQuery.get("horario_liberado") === "1" && !browseOfferId && !personalKey
    const horarioLinkAplicado = React.useRef(false)
    const [offerQuote, setOfferQuote] = React.useState<any>(null)
    const [offerLoading, setOfferLoading] = React.useState(!!browseOfferId)
    const [offerError, setOfferError] = React.useState("")
    const [recoveryUrl, setRecoveryUrl] = React.useState("")
    const isCanvas = false
    const slug = getSlugFromUrl(manualSlug)

    React.useEffect(()=>{
        if(!personalKey)return
        const ctrl=new AbortController()
        setPersonal(null);setPersonalError("")
        fetch(api+"/ofertas-cliente/"+encodeURIComponent(slug)+"/"+encodeURIComponent(personalKey),{signal:ctrl.signal,cache:"no-store"})
            .then(async res=>{const data=await res.json();if(!res.ok)throw new Error(data.error);if(!ctrl.signal.aborted)setPersonal(data.oferta)})
            .catch(e=>{if(!ctrl.signal.aborted)setPersonalError(e.message || "Oferta no disponible.")})
        return ()=>ctrl.abort()
    },[personalKey,api,slug])
    const businessFromRoute: Negocio | null = initialBusiness?.slug === slug ? initialBusiness : null
    const [negocio, setNegocio] = React.useState<Negocio | null>(businessFromRoute)
    const [loadingNegocio, setLoadingNegocio] = React.useState(!businessFromRoute)
    const [errorNegocio, setErrorNegocio] = React.useState("")

    const [profesionales, setProfesionales] = React.useState<Profesional[]>([])
    const [sucursales,setSucursales]=React.useState<MapBranch[]>([])
    const [sucursalId,setSucursalId]=React.useState('')
    const [loadingProf, setLoadingProf] = React.useState(true)
    useStartupLoading(loadingNegocio || loadingProf)
    const [errorSedes,setErrorSedes]=React.useState("")
    const [equipoId, setEquipoId] = React.useState<string | null>(null)
    const [equipoIdReservado, setEquipoIdReservado] = React.useState<
        string | null
    >(null)

    const [servicios, setServicios] = React.useState<Servicio[]>([])
    const [promociones,setPromociones] = React.useState<BookingPromo[]>([])
    const [promocionId,setPromocionId] = React.useState<string|null>(null)
    const [errorPromos,setErrorPromos] = React.useState("")
    const [loadingPromos,setLoadingPromos] = React.useState(false)
    const catalogPromo = promociones.find(p=>p.id===promocionId) || null
    const descuentoServicio = (id:string) => promociones.filter(p=>p.tipo === "descuento" && p.servicio_id===id && p.precio_final < Number(servicios.find(s=>s.id===id)?.precio || 0)).sort((a,b)=>a.precio_final-b.precio_final)[0]

    const [loadingServicios, setLoadingServicios] = React.useState(false)
    const [errorServicios, setErrorServicios] = React.useState("")
    const [servicioId, setServicioId] = React.useState<string | null>(null)
    const [categoryCatalog, setCategoryCatalog] = React.useState<{ services: Servicio[]; loading: boolean; error: string }>({ services: [], loading: true, error: "" })
    const serviceScopeId = categoryFirst ? servicioId : bookingServiceId

    React.useEffect(() => {
        if (!requestedCategoryId || !slug) return
        const controller = new AbortController()
        const { signal } = controller
        const load = async (path: string) => {
            const res = await fetch(api + path, { signal })
            const data = await res.json()
            if (!res.ok || !data.success) throw new Error("No pudimos cargar los servicios de esta categoría.")
            return data
        }
        const encoded = encodeURIComponent(slug)
        setCategoryCatalog({ services: [], loading: true, error: "" })
        Promise.all([load("/servicios/" + encoded), load("/equipo/" + encoded)]).then(async ([general, team]) => {
            const lists = await Promise.all((team.equipo as Profesional[]).map(person =>
                load("/servicios/" + encoded + "?equipo_id=" + encodeURIComponent(person.id))))
            if (signal.aborted) return
            const catalog = new Map<string, Servicio>()
            for (const entry of [...general.servicios, ...lists.flatMap(list => list.servicios)]) {
                if (entry.categoria?.id !== requestedCategoryId || catalog.has(entry.id)) continue
                const { imagen, descripcion } = parseDesc(entry.descripcion || "")
                catalog.set(entry.id, { ...entry, imagen: entry.imagen_url || imagen, descripcion })
            }
            setCategoryCatalog({ services: [...catalog.values()], loading: false, error: "" })
        }).catch(error => {
            if (!signal.aborted) setCategoryCatalog({ services: [], loading: false, error: error.message || "No pudimos cargar la categoría." })
        })
        return () => controller.abort()
    }, [api, requestedCategoryId, slug])

    const hoyBA = React.useMemo(() => getHoyBA(), [])
    const [verMasDias, setVerMasDias] = React.useState(false)
    const [fecha, setFecha] = React.useState<string>("")
    const [hora, setHora] = React.useState<string>("")
    const [basket, setBasket] = React.useState<BasketItem[]>([])
    const [groupMode, setGroupMode] = React.useState(false)
    const [basketOpen, setBasketOpen] = React.useState(false)
    const activeBasketId = React.useRef<string | null>(null)
    React.useEffect(()=>{
        if(!basketOpen)return
        const previous=document.body.style.overflow
        document.body.style.overflow="hidden"
        const close=(event:KeyboardEvent)=>{if(event.key==="Escape")setBasketOpen(false)}
        window.addEventListener("keydown",close)
        return ()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",close)}
    },[basketOpen])
    const selectedService = servicios.find(s=>s.id===servicioId)
    const personalPromo:BookingPromo|null = React.useMemo(()=>{
        if(!personal || !selectedService)return null
        const base=primaryPersonal?0:Number(selectedService.precio)
        return {id:"co_"+personalKey,nombre:primaryPersonal?"Promoción personal":selectedService.nombre,tipo:"combo",servicio_id:selectedService.id,
            items:personal.items,precio_original:personal.original+base,precio_final:personal.precio+base,duracion:selectedService.duracion,
            fecha_inicio:personal.fecha || getHoyBAISO(),fecha_fin:personal.fecha || personal.vence}
    },[personal,personalKey,selectedService,primaryPersonal])
    const promoElegida = personalKey ? personalPromo : catalogPromo
    const promoParaFecha = (dia:string, slot?:string) => promoElegida?.tipo === "combo" ? (promoAppliesOn(promoElegida,dia) ? promoElegida : null) : promociones.filter(p=>p.tipo === "descuento" && p.servicio_id===servicioId && (slot ? promoAppliesAt(p,dia,slot,p.duracion) : promoAppliesOn(p,dia)) && p.precio_final<Number(servicios.find(s=>s.id===servicioId)?.precio || 0)).sort((a,b)=>a.precio_final-b.precio_final)[0] || null
    const promoAplicada = personalKey ? personalPromo : browseOfferId ? null : fecha ? (promoElegida?.tipo === "combo" ? promoParaFecha(fecha) : hora ? promoParaFecha(fecha,hora) : null) : promoElegida
    const [diasLlenos, setDiasLlenos] = React.useState<string[]>([])
    const [diasSinDisponibilidad, setDiasSinDisponibilidad] = React.useState<
        string[]
    >([])
    const [diasCargando, setDiasCargando] = React.useState<string[]>([])

    const [slots, setSlots] = React.useState<Slot[]>([])
    const primerTurnoSolicitado = React.useRef("")
    const [eligiendoPrimerTurno, setEligiendoPrimerTurno] = React.useState(false)
    const [slotsRevision, setSlotsRevision] = React.useState(0)
    const [loadingSlots, setLoadingSlots] = React.useState(false)
    const [errorSlots, setErrorSlots] = React.useState("")
    const [puedeAnotarseEspera, setPuedeAnotarseEspera] = React.useState(false)

    const [esperaNombre, setEsperaNombre] = React.useState("")
    const [esperaEmail, setEsperaEmail] = React.useState("")
    const [esperaSubmitting, setEsperaSubmitting] = React.useState(false)
    const [esperaError, setEsperaError] = React.useState<string | null>(null)
    const [esperaSuccess, setEsperaSuccess] = React.useState(false)

    const [nombre, setNombre] = React.useState("")
    const [apellido, setApellido] = React.useState("")
    const [email, setEmail] = React.useState("")
    const [telefono, setTelefono] = React.useState("")
    const [pais, setPais] = React.useState(PAISES[0])
    const [paisDropdownOpen, setPaisDropdownOpen] = React.useState(false)
    const [emailError, setEmailError] = React.useState("")
    const [telError, setTelError] = React.useState("")
    const [bookingToken, setBookingToken] = React.useState(readBookingToken)
    const bookingAuthorization = bookingToken ? `Bearer ${bookingToken}` : consumerHeaders().Authorization
    const bookingHeaders = () => bookingAuthorization ? { Authorization: bookingAuthorization } : {}
    const [ticketPlans, setTicketPlans] = React.useState<MembershipTickets[]>([])
    const [usarTickets, setUsarTickets] = React.useState(true)
    const [ticketRevision, setTicketRevision] = React.useState(0)
    React.useEffect(() => {
        setTicketPlans([])
        if (!bookingAuthorization || !slug) return
        const controller = new AbortController()
        fetchMembershipTickets(api, slug, bookingAuthorization, controller.signal)
            .then(result => { if (!controller.signal.aborted) setTicketPlans(result) }).catch(() => {})
        return () => controller.abort()
    }, [api, slug, bookingAuthorization, ticketRevision])
    const [accountRevision, setAccountRevision] = React.useState(0)
    const [loadingCuenta, setLoadingCuenta] = React.useState(()=>!!bookingAuthorization)
    const [cuentaConDatosCompletos, setCuentaConDatosCompletos] = React.useState(false)
    const [correoCuentaSinTelefono, setCorreoCuentaSinTelefono] = React.useState("")
    React.useEffect(()=>{
        setCorreoCuentaSinTelefono("")
        if (!bookingAuthorization) {
            setLoadingCuenta(false)
            setCuentaConDatosCompletos(false)
            return
        }
        const controller = new AbortController()
        setLoadingCuenta(true)
        setCuentaConDatosCompletos(false)
        fetch(`${api}/browse/identidad`, {
            headers: { Authorization: bookingAuthorization },
            signal: controller.signal,
            cache: "no-store",
        }).then(response => {
            if (!controller.signal.aborted && bookingToken && [401, 403].includes(response.status)) {
                if (readBookingToken() === bookingToken) saveBookingToken("")
                setBookingToken("")
            }
            return response.ok ? response.json() : null
        }).then(data => {
            if (!data?.success || !data.perfil || controller.signal.aborted) return
            const profile = data.perfil
            if (profile.telefono == null) setCorreoCuentaSinTelefono(String(profile.email || "").trim().toLowerCase())
            setNombre(value => bookingToken ? profile.nombre_persona || "" : value || profile.nombre_persona || "")
            setApellido(value => bookingToken ? profile.apellido || "" : value || profile.apellido || "")
            setEmail(value => bookingToken ? profile.email || "" : value || profile.email || "")
            const digits = String(profile.telefono || "").replace(/\D/g, "")
            const country = [...PAISES].sort((a, b) => b.dial.length - a.dial.length)
                .find(option => digits.startsWith(option.dial.slice(1)))
            if (country) setPais(country)
            else if (digits) setPais({ code: "OTHER", flag: "🌐", dial: "+", name: "Internacional" })
            const localDigits = country ? digits.slice(country.dial.length - 1) : digits
            setTelefono(value => bookingToken ? localDigits : value || localDigits)
            setCuentaConDatosCompletos(String(profile.nombre_persona || "").trim().length >= 2
                && EMAIL_REGEX.test(String(profile.email || "").trim()) && validInternationalPhone(digits))
        }).catch(() => {}).finally(() => {
            if (!controller.signal.aborted) setLoadingCuenta(false)
        })
        return () => controller.abort()
    }, [api, bookingAuthorization, bookingToken, accountRevision]);
    const browsePreselect=React.useRef(false)
    React.useEffect(()=>{
        if (browsePreselect.current || !servicios.length || !bookingServiceId) return
        if(servicios.some(s=>s.id===bookingServiceId)){
            setServicioId(bookingServiceId);browsePreselect.current=true
            const requestedDate=bookingQuery.get("fecha") || ""
            if(!browseOfferId && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && requestedDate>=getHoyBAISO() && Number.isFinite(Date.parse(requestedDate+"T12:00:00")))setFecha(requestedDate)
        }
    },[servicios,bookingServiceId,bookingQuery,browseOfferId])
    React.useEffect(()=>{
        if(!browseOfferId)return
        const controller=new AbortController()
        setOfferLoading(true);setOfferError("")
        const params=new URLSearchParams({slug,servicio_id:bookingServiceId,equipo_id:bookingQuery.get("equipo_id")||"",fecha:bookingQuery.get("fecha")||"",hora:bookingQuery.get("hora")||""})
        fetch(api+"/browse/ofertas/"+encodeURIComponent(browseOfferId)+"/cotizacion?"+params,{signal:controller.signal,cache:"no-store",headers:bookingHeaders()})
          .then(async r=>{const data=await r.json();if(!r.ok||!data.success)throw Object.assign(new Error(data.error||"Esta oferta ya no está disponible."), {status:r.status});return data.oferta})
          .then(quote=>{if(controller.signal.aborted)return;setOfferQuote(quote);setEquipoId(quote.equipo_id);setFecha(quote.fecha);setHora(quote.hora)})
          .catch(error=>{
              if(controller.signal.aborted)return;
              if(bookingQuery.get("oferta_compartida") === "1" && error.status === 409) {
                  const fallback = new URL(window.location.href)
                  fallback.searchParams.delete("browse_offer_id")
                  fallback.searchParams.delete("oferta_compartida")
                  window.location.replace(fallback.href)
                  return
              }
              setOfferError(error.message)
          })
          .finally(()=>{if(!controller.signal.aborted)setOfferLoading(false)})
        return()=>controller.abort()
    },[api,slug,browseOfferId,bookingServiceId,bookingQuery,bookingAuthorization])
    const paisBtnRef = React.useRef<HTMLButtonElement>(null)

    const [nota, setNota] = React.useState("")
    const [notaAbierta, setNotaAbierta] = React.useState(false)
    const [notaBorrador, setNotaBorrador] = React.useState("")

    const [extras, setExtras] = React.useState<Extra[]>([])
    const [loadingExtras, setLoadingExtras] = React.useState(false)
    const [extrasConCantidades,setExtrasConCantidades]=React.useState(false)
    const [extrasSeleccionados, setExtrasSeleccionados] = React.useState<
        ExtraSeleccionado[]
    >([])

    const [tarjetaDisponible,setTarjetaDisponible]=React.useState(false)
    const [cardSession,setCardSession]=React.useState<any>(null)
    React.useEffect(()=>{let active=true;fetch(api+"/api/card-config").then(r=>r.ok?r.json():{enabled:false}).then(d=>{if(active)setTarjetaDisponible(d.enabled===true)}).catch(()=>{});return()=>{active=false}},[api])
    const [metodo, setMetodo] = React.useState<MetodoKey | "">("")
    const [comprobante, setComprobante] = React.useState<File | null>(null)
    const [errorArchivo, setErrorArchivo] = React.useState("")

    const [submitEstado, setSubmitEstado] = React.useState<
        "idle" | "loading" | "error"
    >("idle")
    const [submitError, setSubmitError] = React.useState("")
    const [modalSinPago, setModalSinPago] = React.useState(false)

    const usarTema = usarTemaProp !== false
    const tema: Tema = { ...DEFAULT_TEMA, ...(negocio?.tema || {}) }
    const storefrontAppearance = storeTheme(tema)
    const accent = usarTema ? tema.primario : accentColor
    const waitlistColor = "#F59E0B"
    const temaVars = React.useMemo(() => buildTemaVars(tema), [tema])

    const excepcionesMap = React.useMemo(
        () => normalizarExcepciones(negocio?.excepciones),
        [negocio]
    )

    React.useEffect(() => {
        if (isCanvas) {
            setLoadingNegocio(false)
            return
        }
        if (businessFromRoute) {
            setNegocio(businessFromRoute)
            setLoadingNegocio(false)
            return
        }
        if (!slug) {
            setErrorNegocio("No se encontró el negocio.")
            setLoadingNegocio(false)
            return
        }
        let alive = true
        fetch(`${api}/negocio/${slug}`, { cache: "no-store" })
            .then((r) => r.json())
            .then((data) => {
                if (!alive) return
                if (!data.success || !data.negocio) {
                    setErrorNegocio("Negocio no encontrado.")
                    return
                }
                // El backend manda `suspendido` a nivel raíz, no dentro de
                // `negocio`: hay que copiarlo o la pantalla nunca aparece.
                setNegocio({ ...data.negocio, suspendido: !!data.suspendido })
            })
            .catch(
                () =>
                    alive &&
                    setErrorNegocio("Error al conectar con el servidor.")
            )
            .finally(() => alive && setLoadingNegocio(false))
        return () => {
            alive = false
        }
    }, [api, slug, isCanvas, businessFromRoute])

    // Al elegir un profesional se carga su configuración individual. En modo
    // "cualquiera" se usa la unión de sus días laborales para armar el calendario.
    React.useEffect(() => {
        if (isCanvas || !slug || !equipoId || loadingNegocio) return
        let alive = true
        fetch(
            `${api}/negocio/${slug}?equipo_id=${encodeURIComponent(equipoId)}`,
            { cache: "no-store" }
        )
            .then((r) => r.json())
            .then((data) => {
                if (alive && data?.success && data.negocio)
                    setNegocio({
                        ...data.negocio,
                        suspendido: !!data.suspendido,
                    })
            })
            .catch(() => {})
        return () => {
            alive = false
        }
    }, [api, slug, equipoId, isCanvas, loadingNegocio])

    React.useEffect(() => {
        if (isCanvas) return
        function onFocus() {
            if (!slug) return
            const equipoEfectivo =
                equipoId === CUALQUIER_PROFESIONAL
                    ? equipoIdReservado || CUALQUIER_PROFESIONAL
                    : equipoId || equipoIdReservado
            const filtroEquipo = equipoEfectivo
                ? `?equipo_id=${encodeURIComponent(equipoEfectivo)}`
                : ""
            fetch(`${api}/negocio/${slug}${filtroEquipo}`, {
                cache: "no-store",
            })
                .then((r) => r.json())
                .then((data) => {
                    if (data?.success && data.negocio)
                        setNegocio({
                            ...data.negocio,
                            suspendido: !!data.suspendido,
                        })
                })
                .catch(() => {})
        }
        window.addEventListener("focus", onFocus)
        const onVisible=()=>{if(document.visibilityState==="visible")onFocus()}
        document.addEventListener("visibilitychange",onVisible)
        return () => {window.removeEventListener("focus", onFocus);document.removeEventListener("visibilitychange",onVisible)}
    }, [api, slug, isCanvas, equipoId, equipoIdReservado])

    React.useEffect(() => {
        if (isCanvas || !slug) {
            setLoadingProf(false)
            return
        }
        if (categoryFirst && !serviceScopeId) {
            setProfesionales([])
            setSucursales([])
            setSucursalId("")
            setEquipoId(null)
            setErrorSedes("")
            setLoadingProf(false)
            return
        }
        let alive = true
        Promise.all([
            fetch(`${api}/equipo/${slug}${serviceScopeId ? "?servicio_id="+encodeURIComponent(serviceScopeId) : ""}`).then(async r=>{const d=await r.json();if(!r.ok || !d.success || !Array.isArray(d.equipo))throw new Error('equipo');return d}),
            fetch(`${api}/sucursales/${slug}`).then(async r=>{const d=await r.json();if(!r.ok || !d.success || !Array.isArray(d.sucursales))throw new Error('sucursales');return d}),
        ]).then(([data,sedes]) => {
                if (!alive) return
                const lista = data?.success ? data.equipo || [] : []
                const availableBranches=(sedes.sucursales || []).filter((s:MapBranch)=>!serviceScopeId || !lista.length || s.equipo_ids?.some(id=>lista.some((p:Profesional)=>p.id===id)))
                const branches=availableBranches.map((s:MapBranch)=>({...s,sin_equipo:s.id==='principal' && lista.length===0}))
                const requestedBranch=branches.find((s:MapBranch)=>s.id===bookingQuery.get("sucursal_id") && (s.equipo_ids?.length||s.sin_equipo))
                const requestedMember=!browseOfferId && lista.find((p:Profesional)=>p.id===bookingQuery.get("equipo_id") && (!requestedBranch || requestedBranch.equipo_ids?.includes(p.id)))
                const opciones = requestedMember
                    ? branches.filter((s: MapBranch) => s.equipo_ids?.includes(requestedMember.id))
                    : branches
                const branch = categoryFirst && !serviceScopeId ? undefined : requestedBranch || onlyBookableBranch(opciones)
                setSucursales(opciones)
                setSucursalId(branch?.id || '')
                setProfesionales(lista)
                if(requestedMember)setEquipoId(requestedMember.id)
            })
            .catch(() => {if(alive){setProfesionales([]);setErrorSedes('No pudimos cargar las sedes y profesionales. Volvé a intentarlo.')}})
            .finally(() => alive && setLoadingProf(false))
        return () => {
            alive = false
        }
    }, [api, slug, isCanvas, serviceScopeId, bookingQuery, browseOfferId, categoryFirst])

    const branchPreselected=React.useRef(false)
    React.useEffect(()=>{
        if(loadingProf||branchPreselected.current)return
        const requested=bookingQuery.get("sucursal_id")
        const memberId=offerQuote?.equipo_id
        const branch = memberId ? sucursales.find(b => b.id === offerQuote.sucursal_id && b.equipo_ids?.includes(memberId)) : sucursales.find(b => b.id === requested && (b.equipo_ids?.length || b.sin_equipo))
        if(branch){setSucursalId(branch.id);branchPreselected.current=true}
    },[loadingProf,sucursales,bookingQuery,offerQuote])
    const profesionalesVisibles=sucursales.length?profesionales.filter(p=>sucursales.find(s=>s.id===sucursalId)?.equipo_ids?.includes(p.id)):profesionales
    const pinnedProfessional = !browseOfferId && equipoId===bookingQuery.get("equipo_id") && profesionalesVisibles.some(p=>p.id===equipoId)
    const onlyBranch = onlyBookableBranch(sucursales)
    const pinnedBranch = pinnedProfessional || (!!onlyBranch && onlyBranch.id === sucursalId) || sucursales.some(b=>b.id===bookingQuery.get("sucursal_id") && b.id===sucursalId && (b.equipo_ids?.length||b.sin_equipo))
    const requiereProfesional = profesionalesVisibles.length > 1
    const listoParaServicios =
        (!categoryFirst || !!servicioId) && !loadingProf && !errorSedes &&
        (!profesionalesVisibles.length || !!equipoId) && (!sucursales.length || !!sucursalId)
    React.useEffect(()=>{
        if(!loadingProf && !browseOfferId && profesionalesVisibles.length===1 && equipoId!==profesionalesVisibles[0].id)setEquipoId(profesionalesVisibles[0].id)
    },[loadingProf,browseOfferId,profesionalesVisibles,equipoId])

    React.useEffect(()=>{
        if(isCanvas || !slug || personalKey)return
        let alive=true;setLoadingPromos(true);setPromociones([]);setPromocionId(null);setErrorPromos("")
        const equipoFiltro=equipoId && equipoId!==CUALQUIER_PROFESIONAL ? "?equipo_id="+encodeURIComponent(equipoId) : ""
        fetch(api+"/promociones/"+slug+equipoFiltro,{cache:"no-store"}).then(r=>r.json()).then(async data=>{
            if(!data.success)throw new Error(data.error || "No se pudieron cargar las promos.")
            if(!alive)return
            const consultas=new Map<string,Promise<any[]>>()
            const parsed=await Promise.all((data.promociones || []).map(async(p:any)=>{
                const imagenes=[...(p.imagenes || [])]
                const productos=(p.items || []).filter((item:any)=>item.tipo === "producto" && !imagenes.some((image:any)=>image.tipo === "producto" && image.id===item.id && image.url))
                if(productos.length && p.servicio_id){
                    if(!consultas.has(p.servicio_id))consultas.set(p.servicio_id,fetch(api+"/extras/"+encodeURIComponent(p.servicio_id)+equipoFiltro,{cache:"no-store"}).then(r=>r.json()).then(result=>result.success ? result.extras || [] : []).catch(()=>[]))
                    const catalogo=await consultas.get(p.servicio_id)!
                    for(const item of productos){const producto=catalogo.find((extra:any)=>extra.id===item.id);if(producto?.imagen_url)imagenes.push({id:item.id,tipo:"producto",url:producto.imagen_url})}
                }
                return {...p,imagenes,precio_original:Number(p.precio_original),precio_final:Number(p.precio_final)}
            }))
            if(alive){setPromociones(parsed);if(requestedPromoId && parsed.some((promo:any)=>promo.id===requestedPromoId))setPromocionId(requestedPromoId)}
        }).catch(e=>{if(alive)setErrorPromos(e.message)}).finally(()=>{if(alive)setLoadingPromos(false)})
        return()=>{alive=false}
    },[api,slug,equipoId,isCanvas,requestedPromoId])

    React.useEffect(() => {
        if (isCanvas || !listoParaServicios || !slug) return
        let alive = true
        setLoadingServicios(true)
        setErrorServicios("")
        const filtro =
            equipoId && equipoId !== CUALQUIER_PROFESIONAL
                ? `?equipo_id=${encodeURIComponent(equipoId)}`
                : requiereProfesional && equipoId === CUALQUIER_PROFESIONAL
                  ? `?equipo_id=${CUALQUIER_PROFESIONAL}`
                  : ""
        fetch(`${api}/servicios/${slug}${filtro}`)
            .then((r) => r.json())
            .then((data) => {
                if (!alive) return
                if (!data.success) throw new Error()
                const parsed: Servicio[] = (data.servicios || []).map(
                    (s: any) => {
                        const { imagen, descripcion } = parseDesc(
                            s.descripcion || ""
                        )
                        return {
                            ...s,
                            imagen: s.imagen_url || imagen,
                            descripcion,
                        }
                    }
                )
                setServicios(parsed)
                if(bookingServiceId && !browseOfferId && !parsed.some(s=>s.id===bookingServiceId))setStepId("servicio")
            })
            .catch(
                () =>
                    alive &&
                    setErrorServicios("No se pudieron cargar los servicios.")
            )
            .finally(() => alive && setLoadingServicios(false))
        return () => {
            alive = false
        }
    }, [api, slug, listoParaServicios, equipoId, requiereProfesional, isCanvas])

    const tieneCombos = promociones.some(p=>p.tipo==="combo" && servicios.some(s=>s.id===p.servicio_id))
    React.useEffect(()=>{
        if(categoryFirst || !listoParaServicios || loadingServicios || loadingPromos || servicioId || browseOfferId || tieneCombos)return
        if(servicios.length===1)setServicioId(servicios[0].id)
    },[categoryFirst,listoParaServicios,loadingServicios,loadingPromos,servicioId,browseOfferId,tieneCombos,servicios])

    React.useEffect(() => {
        if (isCanvas || browseOfferId || !habilitarExtras || !servicioId) {
            setExtras([])
            return
        }
        let alive = true
        setLoadingExtras(true)
        fetch(`${api}/extras/${servicioId}${equipoId ? `?equipo_id=${encodeURIComponent(equipoId)}` : ""}`)
            .then((r) => r.json())
            .then((data) => {
                if (!alive) return
                setExtras(data?.success ? data.extras || [] : [])
                setExtrasConCantidades(data?.success && data.cantidades_disponibles === true)
            })
            .catch(() => alive && setExtras([]))
            .finally(() => alive && setLoadingExtras(false))
        return () => {
            alive = false
        }
    }, [api, servicioId, equipoId, habilitarExtras, isCanvas, browseOfferId])

    // ────────────────────────────────────────────────────────────
    // Días a mostrar en el paso "Elegí el día": los próximos
    // MAX_DIAS_VISIBLES días reservables (desde hoy), salteando
    // los no laborables y los bloqueados por excepción. Se busca
    // hasta 90 días hacia adelante para cruzar de mes sin problema.
    // ────────────────────────────────────────────────────────────
    const diasTodos = React.useMemo(() => {
        if (!negocio) return [] as string[]
        const lista: string[] = []
        for (let i = 0; i < 90 && lista.length < MAX_DIAS_EXPANDIDO; i++) {
            const dateObj = new Date(
                hoyBA.getFullYear(),
                hoyBA.getMonth(),
                hoyBA.getDate() + i
            )
            dateObj.setHours(0, 0, 0, 0)
            const iso = toISO(
                dateObj.getFullYear(),
                dateObj.getMonth(),
                dateObj.getDate()
            )
            const excInfo = excepcionesMap[iso]
            if (excInfo?.type === "block") continue
            const esCustomConSlots =
                excInfo?.type === "custom" && (excInfo.slots?.length ?? 0) > 0
            const diaNombre = DIAS[dateObj.getDay()]
            if (!esCustomConSlots && !negocio.horarios?.[diaNombre]?.activo)
                continue
            // Filter before the display limit so weekly combos can reach later weeks.
            if (promoElegida?.tipo === "combo" && !promoAppliesOn(promoElegida,iso)) continue
            lista.push(iso)
        }
        return lista
    }, [negocio, excepcionesMap, hoyBA, promoElegida])

    const diasParaSeleccion = React.useMemo(() => diasTodos.filter(f => promoElegida?.tipo !== "combo" || promoAppliesOn(promoElegida,f)), [diasTodos,promoElegida])
    React.useEffect(()=>{if(servicioId && personal?.fecha)setFecha(personal.fecha)},[personal,servicioId,equipoId,fecha])
    const hayMasDias = diasParaSeleccion.slice(MAX_DIAS_VISIBLES).some(f => !diasSinDisponibilidad.includes(f))
    const diasCandidatos = React.useMemo(
        () => (verMasDias ? diasParaSeleccion : diasParaSeleccion.slice(0, MAX_DIAS_VISIBLES)),
        [diasParaSeleccion, verMasDias]
    )
    // Oculta únicamente las fechas ya consultadas que no tengan horarios
    // reservables. Las fechas completas siguen visibles si admiten lista de espera.
    const diasDisponibles = React.useMemo(
        () => diasCandidatos.filter((f) => !diasSinDisponibilidad.includes(f)),
        [diasCandidatos, diasSinDisponibilidad, promoElegida]
    )

    // Cada fecha se consulta en paralelo y se marca "llena" apenas responde
    // su propio fetch. Al tocar "Ver más días" solo se consultan las fechas
    // nuevas (las que ya se consultaron no se vuelven a pedir ni parpadean).
    const [horariosLibresPorDia, setHorariosLibresPorDia] = React.useState<Record<string, Slot[]>>({})
    const consultadosRef = React.useRef<{ clave: string; fechas: Set<string> }>(
        { clave: "", fechas: new Set() }
    )

    React.useEffect(() => {
        if (browseOfferId || isCanvas || !negocio || !slug || !servicioId || (categoryFirst && !listoParaServicios)) return

        const clave = `${slug}|${servicioId}|${equipoId || "negocio"}|${promocionId || ""}|${sucursalId}`
        if (consultadosRef.current.clave !== clave) {
            consultadosRef.current = { clave, fechas: new Set() }
            setDiasLlenos([])
            setDiasSinDisponibilidad([])
            setDiasCargando([])
            setHorariosLibresPorDia({})
        }
        const vigente = () => consultadosRef.current.clave === clave

        const nuevos = diasCandidatos.filter(
            (f) => !consultadosRef.current.fechas.has(f)
        )
        if (nuevos.length === 0) return
        nuevos.forEach((f) => consultadosRef.current.fechas.add(f))
        setDiasCargando((prev) => [
            ...prev,
            ...nuevos.filter((f) => !prev.includes(f)),
        ])

        nuevos.forEach((f) => {
            ;(async () => {
                try {
                    const equipoFiltro = equipoId
                        ? `&equipo_id=${encodeURIComponent(equipoId)}`
                        : ""
                    const promoDia=promoElegida?.tipo === "combo" ? promoParaFecha(f) : null
                    const url = `${api}/slots-disponibles/${slug}?fecha=${f}&servicio_id=${servicioId}${equipoFiltro}${sucursalId ? "&sucursal_id="+encodeURIComponent(sucursalId) : ""}${promoDia ? "&promocion_id="+encodeURIComponent(promoDia.id) : ""}`
                    const res = await fetch(url)
                    const data = await res.json()
                    if (!vigente()) return
                    if (data.success) {
                        const disponibles: Slot[] = (data.slots || []).filter(
                            (slot: Slot) => !slot.lleno && slot.disponibles > 0
                        )
                        const hay = disponibles.length > 0
                        if (buscarProximoTurno) {
                            setHorariosLibresPorDia(previous => ({ ...previous, [f]: disponibles }))
                        }
                        // Si la fecha es hoy, sólo vale la pena marcarla como
                        // "llena, anotate en lista de espera" cuando todavía
                        // queda algún horario programado más tarde (aunque
                        // esté ocupado). Si ya no queda ninguno, es porque
                        // el local ya cerró por hoy: no tiene sentido ofrecer
                        // lista de espera para horarios que no van a existir.
                        const esHoyF = f === getHoyBAISO()
                        const minutosAhoraF = esHoyF ? getMinutosAhoraBA() : -1
                        const hayRestanteF =
                            !esHoyF ||
                            (data.slots || []).some((s: any) => {
                                const [h, m] = s.hora.split(":").map(Number)
                                return h * 60 + m > minutosAhoraF
                            })
                        if (
                            !hay &&
                            habilitarListaEspera &&
                            data.puede_anotarse_espera &&
                            hayRestanteF
                        ) {
                            setDiasLlenos((prev) =>
                                prev.includes(f) ? prev : [...prev, f]
                            )
                            setDiasSinDisponibilidad((prev) =>
                                prev.filter((d) => d !== f)
                            )
                        } else if (!hay) {
                            setDiasSinDisponibilidad((prev) =>
                                prev.includes(f) ? prev : [...prev, f]
                            )
                            setDiasLlenos((prev) => prev.filter((d) => d !== f))
                        } else {
                            setDiasSinDisponibilidad((prev) =>
                                prev.filter((d) => d !== f)
                            )
                            setDiasLlenos((prev) => prev.filter((d) => d !== f))
                        }
                    }
                } catch {
                    // silencioso: si falla un día puntual, no bloquea al resto
                } finally {
                    if (vigente()) {
                        setDiasCargando((prev) => prev.filter((d) => d !== f))
                    }
                }
            })()
        })
    }, [
        diasCandidatos,
        negocio,
        slug,
        servicioId,
        equipoId,
        api,
        isCanvas,
        habilitarListaEspera,
        promocionId,
        sucursalId,
        buscarProximoTurno,
        categoryFirst,
        listoParaServicios,
    ])

    React.useEffect(() => {
        if (browseOfferId) return
        if (!fecha || !slug) {
            setSlots([])
            setPuedeAnotarseEspera(false)
            return
        }
        let alive = true
        setLoadingSlots(true)
        setErrorSlots("")
        setHora("")
        setEsperaSuccess(false)
        setEsperaError(null)

        let url = `${api}/slots-disponibles/${slug}?fecha=${fecha}`
        if (servicioId) url += `&servicio_id=${servicioId}`
        if (promoAplicada?.tipo === "combo") url += `&promocion_id=${encodeURIComponent(promoAplicada.id)}`
        if (equipoId) url += `&equipo_id=${encodeURIComponent(equipoId)}`
        if (sucursalId) url += `&sucursal_id=${encodeURIComponent(sucursalId)}`

        fetch(url, { cache: "no-store" })
            .then((r) => r.json())
            .then((data) => {
                if (!alive) return
                if (data?.success) {
                    const available=personal?.hora ? (data.slots || []).filter((s:Slot)=>s.hora===personal.hora) : data.slots || []
                    setSlots(available)
                    if (linkHorario && !horarioLinkAplicado.current && servicioId === bookingServiceId &&
                        equipoId === bookingQuery.get("equipo_id") && fecha === bookingQuery.get("fecha")) {
                        horarioLinkAplicado.current = true
                        const slot = available.find((s: Slot) => s.hora === bookingQuery.get("hora") && !s.lleno && s.disponibles > 0)
                        if (slot) {
                            setHora(slot.hora)
                            setEquipoIdReservado(slot.equipo_id || equipoId)
                            setStepId("checkout")
                        } else {
                            setErrorSlots("Este horario ya no está disponible. Podés elegir otro.")
                            setStepId("hora")
                        }
                    }
                    if (primerTurnoSolicitado.current === fecha) {
                        primerTurnoSolicitado.current = ""
                        const minimo = fecha === getHoyBAISO() ? getMinutosAhoraBA() : -1
                        const first = firstSlotAfterBasket(fecha, available as Slot[], basket, activeBasketId.current, minimo)
                        if (first) return elegirHora(first.hora, first.equipo_id, true)
                        setErrorSlots("Ese día ya no tiene horarios disponibles después de los turnos del carrito. Volvé a elegir un día.")
                    }
                    if(personal?.hora && available.some((s:Slot)=>!s.lleno && s.disponibles>0)){
                        const slot=available.find((s:Slot)=>!s.lleno && s.disponibles>0)
                        setHora(slot.hora);setEquipoIdReservado(slot.equipo_id || equipoId)
                    }
                    setPuedeAnotarseEspera(
                        habilitarListaEspera &&
                            data.puede_anotarse_espera === true
                    )
                } else {
                    setErrorSlots(
                        data?.error || "No se pudieron cargar los horarios."
                    )
                    setSlots([])
                }
            })
            .catch(
                () =>
                    alive && setErrorSlots("Error al conectar con el servidor.")
            )
            .finally(() => {
                if (!alive) return
                if (primerTurnoSolicitado.current === fecha) primerTurnoSolicitado.current = ""
                setEligiendoPrimerTurno(false)
                setLoadingSlots(false)
            })

        return () => {
            alive = false
        }
    }, [fecha, servicioId, slug, api, equipoId, habilitarListaEspera, promocionId, promoAplicada?.tipo === "combo" ? promoAplicada.id : null, slotsRevision, sucursalId])

    const slotsDisponibles = React.useMemo(() => {
        const hoy = getHoyBAISO()
        const esHoy = fecha === hoy
        const minutosAhora = esHoy ? getMinutosAhoraBA() : -1
        return slots.filter((s) => {
            if (s.lleno) return false
            if (!esHoy) return true
            const [h, m] = s.hora.split(":").map(Number)
            return h * 60 + m > minutosAhora
        })
    }, [slots, fecha])

    // Si es hoy, sólo tiene sentido ofrecer lista de espera cuando todavía
    // quedan horarios programados más tarde (aunque estén llenos). Si el
    // local ya cerró por hoy (no queda ningún slot con hora futura), no
    // corresponde anotarse en lista de espera para el día de hoy.
    const hayHorarioRestanteHoy = React.useMemo(() => {
        const hoy = getHoyBAISO()
        if (fecha !== hoy) return true
        const minutosAhora = getMinutosAhoraBA()
        return slots.some((s) => {
            const [h, m] = s.hora.split(":").map(Number)
            return h * 60 + m > minutosAhora
        })
    }, [slots, fecha])

    // Horarios agrupados por franja (Mañana / Tarde / Noche). Solo se
    // incluyen las franjas que tienen al menos un turno libre.
    const franjaGrupos = React.useMemo(() => {
        const porFranja: Record<string, Slot[]> = {
            manana: [],
            tarde: [],
            noche: [],
        }
        for (const s of slotsDisponibles) {
            porFranja[
                getFranjaDeSlot(s.hora, franjaCorteManana, franjaCorteTarde)
            ].push(s)
        }
        return (["manana", "tarde", "noche"] as const)
            .filter((id) => porFranja[id].length > 0)
            .map((id) => ({ id, slots: porFranja[id] }))
    }, [slotsDisponibles, franjaCorteManana, franjaCorteTarde])

    const servicioBase = servicios.find((s) => s.id === servicioId) || null
    const servicioElegido = servicioBase && offerQuote ? {...servicioBase,precio_original:offerQuote.precio_original,precio:offerQuote.precio} : servicioBase && promoAplicada ? {...servicioBase,nombre:promoAplicada.tipo === "combo" ? promoAplicada.nombre : servicioBase.nombre,precio:promoAplicada.precio_final,duracion:promoAplicada.duracion} : servicioBase
    const esCualquierProfesional = equipoId === CUALQUIER_PROFESIONAL
    const profesionalElegido = esCualquierProfesional
        ? null
        : profesionales.find((p) => p.id === equipoId) || null
    // Si el cliente eligió "cualquiera", no mandamos equipo_id al backend:
    // el turno queda sin profesional asignado (igual que un negocio sin equipo).
    const equipoIdParaEnviar = esCualquierProfesional
        ? equipoIdReservado || undefined
        : equipoId || undefined

    function toggleExtra(extra: Extra) {
        setExtrasSeleccionados((prev) => {
            const yaEsta = prev.some((s) => s.id === extra.id)
            if (yaEsta) return prev.filter((s) => s.id !== extra.id)
            if (extra.stock === 0) return prev
            return [
                ...prev,
                {
                    id: extra.id,
                    cantidad: 1,
                    nombre: extra.nombre,
                    precio: Number(extra.precio) || 0,
                    imagen_url: extra.imagen_url || null,
                },
            ]
        })
    }
    function cambiarCantidadExtra(extra: Extra, cambio: number) {
        setExtrasSeleccionados(prev => prev.flatMap(item => {
            if(item.id !== extra.id)return [item]
            const limite = Math.min(99, extra.stock ?? 99)
            if (cambio > 0 && item.cantidad >= limite) return [item]
            const cantidad = Math.max(0, item.cantidad + cambio)
            return cantidad ? [{...item,cantidad}] : []
        }))
    }
    const totalExtras = React.useMemo(
        () => extrasSeleccionados.reduce((acc, e) => acc + e.precio * e.cantidad, 0),
        [extrasSeleccionados]
    )

    const ticketsCompatibles = ticketPlans.filter(plan => {
        const turno = fecha && hora ? Date.parse(`${fecha}T${hora.slice(0, 5)}:00-03:00`) : NaN
        return (!Number.isFinite(turno) || turno < Date.parse(plan.vence_at)) &&
            (!plan.profesional_ids.length || (equipoIdParaEnviar ? plan.profesional_ids.includes(equipoIdParaEnviar) : !fecha || !hora))
    })
    const eligibleForRedemption = !groupMode && !browseOfferId && !promoAplicada && !personalKey
    const candidate = eligibleForRedemption && (ticketsCompatibles.find(plan => plan.servicios[servicioId] > 0) ||
        ticketsCompatibles.find(plan => extrasSeleccionados.some(extra => plan.productos[extra.id] > 0)))
    const activeTicketPlan = usarTickets && candidate ? candidate : null
    const serviceTicket = Boolean(activeTicketPlan && activeTicketPlan.servicios[servicioId] > 0)
    const productTickets = Object.fromEntries(extrasSeleccionados.flatMap(extra => {
        const amount = Math.min(extra.cantidad, activeTicketPlan?.productos[extra.id] ?? 0)
        return amount > 0 ? [[extra.id, amount]] : []
    })) as Record<string, number>
    const ticketTotal = Number(serviceTicket) + Object.values(productTickets).reduce((sum, count) => sum + count, 0)
    const ticketLabel = `${ticketTotal} ${ticketTotal === 1 ? "ticket" : "tickets"}`
    const ticketCharge = Math.round(((serviceTicket ? 0 : (servicioElegido?.precio ?? 0)) +
        extrasSeleccionados.reduce((sum, extra) => sum + (extra.cantidad - (productTickets[extra.id] ?? 0)) * extra.precio, 0)) * 100) / 100
    const periodosCarrito = React.useMemo(() => groupMode ? allocateServiceTickets(ticketPlans, basket) : null, [groupMode, ticketPlans, basket])
    const canjeCarrito = Boolean(periodosCarrito && usarTickets)
    const reservaGrupoSinPago = !!negocio?.agenda_sin_pagos || negocio?.metodo_pago === "none"
    const pagoGrupoOnline = !!negocio?.metodos_pago_disponibles?.includes("mercadopago")
    const ticketsParaCarrito = ticketPlans.some(plan => Object.values(plan.servicios).some(cantidad => cantidad > 0))
    const limiteCarrito = 100
    const metodoPagoRequerido = React.useMemo(() => {
        if (ticketTotal || canjeCarrito || (groupMode && reservaGrupoSinPago)) return false
        if (browseOfferId) return true
        if (!negocio) return false
        if (negocio.agenda_sin_pagos) return false
        if (negocio.plan === "gratis" && !negocio.tiene_mp) return false
        return (negocio.metodos_pago_disponibles || []).length > 0
    }, [negocio,browseOfferId,ticketTotal,canjeCarrito,groupMode,reservaGrupoSinPago])

    const metodosDisponibles = React.useMemo(() => {
        if (negocio?.agenda_sin_pagos) return []
        if (browseOfferId) return [{key:"mercadopago" as MetodoKey,emoji:"💳",label:"Mercado Pago",detalle:"Dinero en cuenta y tarjetas aceptadas por Mercado Pago"}]
        if (!negocio) return []
        const disp = negocio.metodos_pago_disponibles || []
        const out: {
            key: MetodoKey
            emoji: string
            label: string
            detalle: string
        }[] = []
        if (disp.includes("mercadopago")) {
            if(tarjetaDisponible && !groupMode)out.push({key:"tarjeta",emoji:"💳",label:"Tarjeta de crédito o débito",detalle:"Pagá con tu tarjeta bancaria o de una billetera digital"})
            out.push({
                key: "mercadopago",
                emoji: "💳",
                label: "Mercado Pago",
                detalle: "Dinero en cuenta y tarjetas aceptadas por Mercado Pago",
            })
        }
        if (!groupMode && negocio.plan !== "gratis" && disp.includes("transferencia")) {
            out.push({
                key: "transferencia",
                emoji: "🏦",
                label: "Transferencia bancaria",
                detalle: "Adjuntás el comprobante para reservar",
            })
        }
        if (!groupMode && negocio.plan !== "gratis" && disp.includes("efectivo")) {
            out.push({
                key: "efectivo",
                emoji: "💵",
                label: "Efectivo",
                detalle: "Pagás en el local al momento del turno",
            })
        }
        return out
    }, [negocio, tarjetaDisponible, browseOfferId, groupMode])
    const checkoutMethods = candidate || periodosCarrito ? [
        { key: "tickets", icon: <TicketIcon />, label: "Tickets", detalle: "Usa los tickets de tu suscripción" },
        ...metodosDisponibles,
        ...(!metodosDisponibles.length && (!groupMode || reservaGrupoSinPago) ? [{ key: "sin_pago", emoji: "💵", label: "Pagar en el local", detalle: "Confirmá la reserva y pagá en el local" }] : []),
    ] : metodosDisponibles
    const checkoutMethod = activeTicketPlan || canjeCarrito ? "tickets" : (candidate || (groupMode && reservaGrupoSinPago)) && !metodosDisponibles.length ? "sin_pago" : metodo
    const pagoGrupoDisponible = reservaGrupoSinPago || pagoGrupoOnline || ticketsParaCarrito

    React.useEffect(() => {
        if (!negocio) return
        if (metodosDisponibles.length === 1) {
            setMetodo(metodosDisponibles[0].key)
            return
        }
        if (metodo && !metodosDisponibles.some((m) => m.key === metodo)) {
            setMetodo("")
            setComprobante(null)
        }
    }, [metodosDisponibles, negocio])

    const telefonoDigits = telefono.replace(/[^0-9]/g, "")
    const offerPhone = pais.dial + telefonoDigits
    const offerEmail = email.trim().toLowerCase()
    const contactKey = JSON.stringify([slug,personalKey,offerPhone,offerEmail])
    const [matchedContact,setMatchedContact] = React.useState("")
    React.useEffect(()=>{
        setMatchedContact("")
        if(!personalKey || !EMAIL_REGEX.test(offerEmail) || !validNationalPhone(telefonoDigits,pais.code))return
        const controller=new AbortController()
        const timer=window.setTimeout(async ()=>{
            try {
                const response=await fetch(api+"/ofertas-cliente/"+encodeURIComponent(slug)+"/"+encodeURIComponent(personalKey)+"/contacto",{
                    method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
                    body:JSON.stringify({phone:offerPhone,email:offerEmail})
                })
                if(response.ok && (await response.json()).coincide===true && !controller.signal.aborted)setMatchedContact(contactKey)
            } catch { /* Una consulta interrumpida no habilita el canje. */ }
        },350)
        return ()=>{clearTimeout(timer);controller.abort()}
    },[api,slug,personalKey,offerEmail,offerPhone,telefonoDigits,pais.code,contactKey])
    const offerReady = !personalKey || (!!personalPromo && matchedContact===contactKey)
    const datosPersonalesOk =
        nombre.trim().length >= 2 &&
        apellido.trim().length >= 2 &&
        EMAIL_REGEX.test(email.trim()) &&
        validNationalPhone(telefonoDigits, pais.code) &&
        !emailError &&
        !telError

    const datosPersonalesOkParaBoton =
        nombre.trim().length >= 2 &&
        EMAIL_REGEX.test(email.trim()) &&
        validNationalPhone(telefonoDigits, pais.code) &&
        !emailError &&
        !telError

    const metodoPagoValido = React.useMemo(() => {
        if (!metodoPagoRequerido) return true
        if (!metodo) return false
        if (metodo === "transferencia" && !comprobante) return false
        return true
    }, [metodoPagoRequerido, metodo, comprobante])

    const puedeConfirmar =
        offerReady && (groupMode ? basket.length>0 && basket.every(item=>!!item.fecha && !!item.hora) && (canjeCarrito || reservaGrupoSinPago || metodo === "mercadopago") : !!fecha && !!hora) && !loadingCuenta && datosPersonalesOkParaBoton && metodoPagoValido

    const STEP_LABELS: Record<string, string> = {
        sucursal: "Sucursal",
        profesional: "Profesional",
        servicio: "Servicio",
        fecha: "Fecha",
        hora: "Horario",
        checkout: "Confirmar",
    }

    const servicioResuelto = !!servicioId && servicios.some(s=>s.id===servicioId) && (servicioId===bookingServiceId || (servicios.length===1 && !tieneCombos))
    const steps = bookingSteps({offer:!!offerQuote,branchCount:sucursales.length,branchPinned:!!pinnedBranch,professionalCount:profesionalesVisibles.length,professionalPinned:!!pinnedProfessional,serviceResolved:!categoryFirst && servicioResuelto,serviceFirst:categoryFirst}).filter(step=>!(personal?.fecha && step==="fecha") && !(personal?.hora && hora===personal.hora && step==="hora"))
    const [stepId, setStepId] = React.useState("")
    React.useEffect(()=>{
        if(loadingProf || (browseOfferId && offerLoading))return
        if(!steps.includes(stepId))setStepId(resolveBookingStep(stepId,steps,categoryFirst))
    },[steps,stepId,loadingProf,browseOfferId,offerLoading,categoryFirst])
    const stepIndex = Math.max(0, steps.indexOf(stepId))
    const enCheckoutStep = stepId === "checkout"
    const proximoDia = buscarProximoTurno
        ? [...diasCandidatos].sort().find(dia => !diasCargando.some(pendiente => pendiente <= dia) &&
            firstSlotAfterBasket(dia, horariosLibresPorDia[dia] || [], basket, activeBasketId.current,
                dia === getHoyBAISO() ? getMinutosAhoraBA() : -1))
        : undefined

    React.useEffect(() => {
        if (stepId !== "checkout" || !servicioElegido || !fecha || !hora || browseOfferId || personalKey) return
        const id = activeBasketId.current || crypto.randomUUID()
        activeBasketId.current = id
        const item: BasketItem = {
            id, servicio_id: servicioElegido.id, servicio_nombre: servicioElegido.nombre,
            imagen: servicioElegido.imagen || undefined,
            equipo_id: equipoIdParaEnviar || null,
            sucursal_id: sucursalId || undefined,
            equipo_nombre: profesionalElegido ? `${profesionalElegido.nombre}${profesionalElegido.apellido ? ` ${profesionalElegido.apellido}` : ""}` : null,
            fecha, hora, precio: servicioElegido.precio, duracion: servicioElegido.duracion,
            promocion_id: promoAplicada?.id || null,
        }
        setBasket(previous => {
            const index = previous.findIndex(entry => entry.id === id)
            if (index < 0) return [...previous, item]
            if (JSON.stringify(previous[index]) === JSON.stringify(item)) return previous
            return previous.map(entry => entry.id === id ? item : entry)
        })
    }, [stepId, servicioElegido?.id, servicioElegido?.nombre, servicioElegido?.precio, fecha, hora, equipoIdParaEnviar, profesionalElegido?.id, promoAplicada?.id, sucursalId])

    function addOtherService() {
        if (basket.length >= limiteCarrito || !pagoGrupoDisponible) return
        returnToServices(true)
    }

    function removeBasketItem(id: string) {
        setBasket(items => items.filter(item => item.id !== id))
        if (basket.length === 1) returnToServices(false)
    }

    function returnToServices(keepBasket: boolean) {
        setGroupMode(keepBasket)
        activeBasketId.current = null
        setServicioId(null)
        setPromocionId(null)
        setFecha("")
        setHora("")
        setExtrasSeleccionados([])
        setBasketOpen(false)
        setStepId("servicio")
    }


    // Al pasar a un paso nuevo (adelante o atrás) la vista vuelve arriba de
    // todo, así en los pasos largos el usuario no queda abajo ni se pierde.
    // No se dispara con la carga inicial (stepId pasa de "" al primer paso).
    const rootRef = React.useRef<HTMLDivElement>(null)
    const stepPrevRef = React.useRef("")
    React.useEffect(() => {
        const prev = stepPrevRef.current
        stepPrevRef.current = stepId
        if (!prev || !stepId || prev === stepId) return
        if (isCanvas || typeof window === "undefined") return
        // Contenedores con scroll propio (p. ej. un frame de Framer con overflow)
        let node = rootRef.current?.parentElement || null
        while (
            node &&
            node !== document.body &&
            node !== document.documentElement
        ) {
            const overflowY = window.getComputedStyle(node).overflowY
            if (
                (overflowY === "auto" || overflowY === "scroll") &&
                node.scrollHeight > node.clientHeight
            ) {
                node.scrollTop = 0
            }
            node = node.parentElement
        }
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: "instant" as ScrollBehavior,
        })
    }, [stepId])

    function irAPaso(id: string) {
        setStepId(id)
    }
    function irSiguientePaso() {
        const next = steps[stepIndex + 1]
        if (next) setStepId(next)
    }
    function volverPaso() {
        const prev = steps[stepIndex - 1]
        if (prev) setStepId(prev)
    }

    function elegirSucursal(id:string, avanzar=false) {
        const sede = sucursales.find(s=>s.id===id)
        if (!sede || (!sede.equipo_ids?.length && !sede.sin_equipo)) return
        const profesionalDelLink = !browseOfferId ? bookingQuery.get("equipo_id") : null
        const elegido = profesionalDelLink && sede.equipo_ids?.includes(profesionalDelLink) ? profesionalDelLink : null
        if (id!==sucursalId) {
            setSucursalId(id);setEquipoId(elegido);setEquipoIdReservado(null);setPromocionId(null);setExtrasSeleccionados([]);setFecha('');setHora('');setServicios([]);browsePreselect.current=false
            if (!categoryFirst) setServicioId(null)
        }
        if (avanzar && stepId==='sucursal') {
            const chooseStaff = !elegido && profesionales.filter(p=>sede.equipo_ids?.includes(p.id)).length > 1
            setStepId(chooseStaff ? "profesional" : categoryFirst ? "fecha" : "servicio")
        }
    }
    function elegirProfesional(p: Profesional) {
        if (categoryFirst && equipoId === p.id) { irSiguientePaso(); return }
        setEquipoId(p.id)
        setEquipoIdReservado(null)
        setPromocionId(null)
        setServicios([]);browsePreselect.current=false
        if (!categoryFirst) setServicioId(null)
        setFecha("")
        setHora("")
        setExtrasSeleccionados([])
        irSiguientePaso()
    }
    async function elegirCualquierProfesional() {
        if (!profesionalesVisibles.length) return
        // "Cualquiera" es una asignación aleatoria inmediata. Así el cliente
        // ve desde los servicios el precio y los horarios del mismo profesional
        // que quedará asignado al turno.
        const elegido =
            profesionalesVisibles[Math.floor(Math.random() * profesionalesVisibles.length)]
        elegirProfesional(elegido)
    }
    function cambiarProfesional() {
        setEquipoId(null)
        setEquipoIdReservado(null)
        setPromocionId(null)
        if (!categoryFirst) setServicioId(null)
        setFecha("")
        setHora("")
        setServicios([])
        setExtrasSeleccionados([])
        irAPaso("profesional")
    }
    function elegirPromo(p:BookingPromo) {
        setPromocionId(p.id);setServicioId(p.servicio_id);setExtrasSeleccionados([]);setFecha("");setHora("");setEquipoIdReservado(null);irAPaso("fecha")
    }
    function elegirServicio(svc: Servicio) {
        if (categoryFirst) {
            if (servicioId === svc.id) { irSiguientePaso(); return }
            setLoadingProf(true)
            setErrorSedes("")
            setServicioId(svc.id)
            setSucursalId("")
            setEquipoId(null)
            setEquipoIdReservado(null)
            setServicios([])
            setPromocionId(null)
            setExtrasSeleccionados([])
            setFecha("")
            setHora("")
            setStepId("sucursal")
            return
        }
        if(loadingPromos)return
        const nuevo = servicioId === svc.id && promoElegida?.tipo !== "combo" ? null : svc.id
        if (nuevo !== servicioId) setExtrasSeleccionados([])
        const promoSolicitada = nuevo && requestedPromoId ? promociones.find(p => p.id === requestedPromoId && p.servicio_id === nuevo) : null
        setPromocionId(nuevo ? promoSolicitada?.id || descuentoServicio(nuevo)?.id || null : null)
        setServicioId(nuevo)
        setFecha("")
        setHora("")
        setEquipoIdReservado(null)
        if (nuevo) irSiguientePaso()
    }
    function elegirFecha(iso: string) {
        setFecha(iso)
        setHora("")
        setEquipoIdReservado(null)
        irSiguientePaso()
    }
    async function elegirHora(h: string, staffId?: string | null, directoAConfirmar = false) {
        setHora(h)
        const slotSeleccionado = slots.find((slot) => slot.hora === h)
        const equipoAsignado = esCualquierProfesional
            ? staffId || (!directoAConfirmar && slotSeleccionado?.equipo_id) || null
            : equipoId
        setEquipoIdReservado(equipoAsignado)
        if (equipoAsignado) {
            const [negocioData, serviciosData] = await Promise.all([
                fetch(
                    `${api}/negocio/${slug}?equipo_id=${encodeURIComponent(equipoAsignado)}`,
                    { cache: "no-store" }
                )
                    .then((r) => r.json())
                    .catch(() => null),
                fetch(
                    `${api}/servicios/${slug}?equipo_id=${encodeURIComponent(equipoAsignado)}`,
                    { cache: "no-store" }
                )
                    .then((r) => r.json())
                    .catch(() => null),
            ])
            if (negocioData?.success && negocioData.negocio)
                setNegocio({
                    ...negocioData.negocio,
                    suspendido: !!negocioData.suspendido,
                })
            if (serviciosData?.success && servicioId) {
                const variante = (serviciosData.servicios || []).find(
                    (s: any) => s.id === servicioId
                )
                if (variante)
                    setServicios((prev) =>
                        prev.map((s) =>
                            s.id === servicioId
                                ? {
                                      ...s,
                                      precio: Number(
                                          variante.precio ?? s.precio
                                      ),
                                      imagen: variante.imagen_url || s.imagen,
                                  }
                                : s
                        )
                    )
            }
        }
        if (directoAConfirmar) irAPaso("checkout")
        else irSiguientePaso()
    }

    function elegirPrimerTurno() {
        if (!proximoDia || primerTurnoSolicitado.current || eligiendoPrimerTurno) return
        primerTurnoSolicitado.current = proximoDia
        setEligiendoPrimerTurno(true)
        setFecha(proximoDia)
        setHora("")
        setEquipoIdReservado(null)
        setSlotsRevision(revision => revision + 1)
        irAPaso("hora")
    }

    async function enviarListaEspera() {
        setEsperaError(null)
        const n = esperaNombre.trim()
        if (!n) return setEsperaError("Ingresá tu nombre.")
        if (!EMAIL_REGEX.test(esperaEmail.trim()))
            return setEsperaError("Ingresá un email válido.")

        setEsperaSubmitting(true)
        try {
            const res = await fetch(`${api}/turnos/lista-espera`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    slug,
                    fecha,
                    servicio_id: servicioId || undefined,
                    nombre: n,
                    email: esperaEmail.trim(),
                    canal_aviso: "email",
                }),
            })
            const data = await res.json()
            if (data.success) setEsperaSuccess(true)
            else
                setEsperaError(
                    data.error || "No se pudo completar la inscripción."
                )
        } catch {
            setEsperaError("Error al conectar con el servidor.")
        } finally {
            setEsperaSubmitting(false)
        }
    }

    function onBlurEmail() {
        if (!email) return
        if (!email.includes("@")) {
            setEmailError("El email debe contener un @.")
            return
        }
        setEmailError("")
    }
    function onBlurTelefono() {
        if (!telefono) return
        if (!validNationalPhone(telefonoDigits, pais.code)) {
            setTelError(
                phoneHint(pais.code)
            )
            return
        }
        setTelError("")
    }

    function manejarArchivo(file: File | null) {
        if (!file) return
        if (!TIPOS_ACEPTADOS.includes(file.type)) {
            setErrorArchivo("Formato no permitido. Usá JPG, PNG o WEBP.")
            return
        }
        if (file.size > MAX_BYTES) {
            setErrorArchivo("El archivo pesa más de 3MB.")
            return
        }
        setErrorArchivo("")
        setComprobante(file)
    }

    async function confirmarReserva(sinPagoRevalidado = false) {
        if (submitEstado === "loading" || loadingCuenta || !offerReady) return
        const sinPago = sinPagoRevalidado || negocio?.agenda_sin_pagos === true
        setSubmitError("")

        if (!groupMode && !fecha) return setSubmitError("Seleccioná una fecha.")
        if (!groupMode && !hora) return setSubmitError("Seleccioná un horario.")
        if (!nombre.trim() || nombre.trim().length < 2)
            return setSubmitError("El nombre es requerido (mín. 2 caracteres).")
        if (!validNationalPhone(telefonoDigits, pais.code))
            return setSubmitError(
                phoneHint(pais.code)
            )
        if (email && !EMAIL_REGEX.test(email.trim()))
            return setSubmitError("El email ingresado no es válido.")
        if (metodoPagoRequerido && !sinPago && !metodo)
            return setSubmitError("Elegí un método de pago para continuar.")
        if (!ticketTotal && !sinPago && metodo === "transferencia" && !comprobante)
            return setSubmitError("Adjuntá el comprobante de la transferencia.")
        if (!slug)
            return setSubmitError(
                "No se detectó el negocio (falta el slug en la URL /agenda/slug o el slug manual)."
            )

        setSubmitEstado("loading")

        if (bookingAuthorization && correoCuentaSinTelefono && email.trim().toLowerCase() === correoCuentaSinTelefono) {
            try {
                const response = await fetch(`${api}/browse/perfil`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json", ...bookingHeaders() },
                    body: JSON.stringify({ telefono: `${pais.dial}${telefonoDigits}`, completar_telefono: true }),
                })
                const data = await response.json().catch(() => null)
                if (!response.ok || !data?.success) throw new Error("No pudimos guardar tu teléfono. Volvé a intentar.")
                setCorreoCuentaSinTelefono("")
            } catch {
                setSubmitEstado("error")
                setSubmitError("No pudimos guardar tu teléfono. Volvé a intentar.")
                return
            }
        }

        if (groupMode && basket.length) {
            if (!canjeCarrito && !reservaGrupoSinPago && metodo !== "mercadopago") {
                setSubmitEstado("error")
                setSubmitError("Para varios turnos, elegí un método que confirme sin aprobación manual.")
                return
            }
            if (basket.some(item => !item.fecha || !item.hora)) {
                setSubmitEstado("error")
                setSubmitError("Elegí día y hora para cada turno del carrito.")
                setBasketOpen(true)
                return
            }
            if (extrasSeleccionados.length || browseOfferId || personalKey) {
                setSubmitEstado("error")
                setSubmitError("Para reservar varios turnos, quitá los adicionales de esta selección.")
                return
            }
            try {
                const paid = !canjeCarrito && !reservaGrupoSinPago
                const endpoint = canjeCarrito ? `/membresias/${encodeURIComponent(slug)}/canjear-grupo`
                    : paid ? "/api/create-group-preference" : "/turnos/reservar-grupo"
                const response = await fetch(api + endpoint, {
                    method: "POST",
                    headers: {"Content-Type":"application/json", ...bookingHeaders()},
                    body: JSON.stringify({slug,nombre:nombre.trim(),apellido:apellido.trim(),
                        telefono:`${pais.dial}${telefonoDigits}`,email:email.trim(),
                        reservas:basket.map((item, index) => ({servicio_id:item.servicio_id,equipo_id:item.equipo_id,
                            fecha:item.fecha,hora:item.hora,promocion_id:item.promocion_id,sucursal_id:item.sucursal_id,
                            ...(canjeCarrito ? { periodo_id: periodosCarrito?.[index] } : {})}))}),
                })
                const result = await response.json()
                if (!response.ok) throw new Error(result.error || "No se pudieron confirmar los turnos.")
                const destination = paid ? result.payment_url : result.comprobante_url
                if (!destination) throw new Error("No recibimos la confirmación del grupo.")
                window.location.assign(destination)
            } catch (error: any) {
                setSubmitEstado("error")
                setSubmitError(error?.message || "No se pudo procesar el carrito.")
                if (canjeCarrito) setTicketRevision(value => value + 1)
            }
            return
        }

        if(extrasSeleccionados.some(e=>e.cantidad>1) && !extrasConCantidades){
            setSubmitEstado("error")
            setSubmitError("Las compras de varias unidades todavía no están disponibles. Intentá nuevamente más tarde.")
            return
        }
        const extraIds = extrasSeleccionados.map((e) => e.id)
        const extraCantidades = Object.fromEntries(extrasSeleccionados.map(e=>[e.id,e.cantidad]))
        const telefonoCompleto = `${pais.dial}${telefonoDigits}`
        const nombreTrim = nombre.trim()
        const apellidoTrim = apellido.trim() || null
        const emailTrim = email.trim() || null

        if (activeTicketPlan && ticketTotal) {
            try {
                const res = await fetch(`${api}/membresias/${encodeURIComponent(slug)}/canjear`, {
                    method: "POST", headers: { "Content-Type": "application/json", ...bookingHeaders() },
                    body: JSON.stringify({
                        periodo_id: activeTicketPlan.id, servicio_id: servicioId, equipo_id: equipoIdParaEnviar, fecha, hora, sucursal_id: sucursalId || undefined,
                        nombre: nombreTrim, apellido: apellidoTrim, telefono: telefonoCompleto,
                        extra_ids: extraIds, extra_cantidades: extraCantidades,
                        tickets_servicio: serviceTicket, tickets_productos: productTickets,
                    }),
                })
                const result = await res.json()
                const destination = result.comprobante_url || result.payment_url
                if (!res.ok || !destination) throw new Error(result.error || "No pudimos confirmar el canje.")
                window.location.assign(destination)
            } catch (error) {
                setSubmitEstado("error")
                setSubmitError(error instanceof Error ? error.message : "No pudimos confirmar el canje.")
                setTicketRevision(value => value + 1)
            }
            return
        }

        try {
            if (browseOfferId) {
                if (!offerQuote) throw new Error("La oferta ya no está disponible.")
                const res=await fetch(api+"/browse/ofertas/"+encodeURIComponent(browseOfferId)+"/checkout",{method:"POST",headers:{"Content-Type":"application/json",...bookingHeaders()},body:JSON.stringify({slug,servicio_id:servicioId,equipo_id:equipoIdParaEnviar,fecha,hora,sucursal_id:sucursalId || undefined,precio:offerQuote.precio,nombre:nombreTrim,apellido:apellidoTrim,telefono:telefonoCompleto,email:emailTrim})})
                const data=await res.json()
                if(!res.ok){if(data.redirect_url==="/error"){window.location.assign(ERROR_URL);return}if(data.oferta)setOfferQuote(data.oferta);if(typeof data.agenda_url==="string" && data.agenda_url.startsWith("/agenda/"))setRecoveryUrl(data.agenda_url);throw new Error(data.error||"No pudimos iniciar el pago.")}
                if(data.payment_url){window.location.assign(data.payment_url);return}
                throw new Error("No recibimos el enlace de pago. Volvé a intentar.")
            }
            if (!metodo || sinPago) {
                if (negocio?.suspendido) {
                    throw new Error(
                        "Este servicio está pausado temporalmente. Contactá al negocio."
                    )
                }
                if (negocio?.plan === "gratis" && !negocio?.tiene_mp) {
                    setSubmitEstado("idle")
                    setModalSinPago(true)
                    return
                }
                const res = await fetch(`${api}/turnos/reservar`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", ...bookingHeaders() },
                    body: JSON.stringify({
                        name: nombreTrim,
                        apellido: apellidoTrim,
                        phone: telefonoCompleto,
                        email: emailTrim,
                        fecha,
                        hora,
                        slug,
                        servicio_id: servicioId || undefined,
                        promocion_id: promoAplicada?.id,
                        promocion_precio: promoAplicada?.precio_final,
                        extra_ids: extraIds,
                        extra_cantidades: extraCantidades,
                        equipo_id: equipoIdParaEnviar,
                        sucursal_id: sucursalId || undefined,
                        browse_offer_id: browseOfferId || undefined,
                    }),
                })
                const data = await res.json().catch(() => ({}))
                if (res.ok && data.success) {
                    window.location.href =
                        data.comprobante_url ||
                        `${SUCCESS_URL}?slug=${slug}&turno_id=${data.turno_id}`
                    return
                }
                if (data.error === "free_no_payment_method") {
                    setSubmitEstado("idle")
                    setModalSinPago(true)
                    return
                }
                throw new Error(
                    data.error ||
                        `Error al crear el turno (status ${res.status}).`
                )
            }

            if (metodo === "mercadopago" || metodo === "tarjeta") {
                const res = await fetch(`${api}/api/create-preference`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", ...bookingHeaders() },
                    body: JSON.stringify({
                        card_checkout: metodo === "tarjeta",
                        nombre: nombreTrim,
                        apellido: apellidoTrim,
                        telefono: telefonoCompleto,
                        email: emailTrim,
                        fecha,
                        hora,
                        slug,
                        servicio_id: servicioId || undefined,
                        promocion_id: promoAplicada?.id,
                        promocion_precio: promoAplicada?.precio_final,
                        extra_ids: extraIds,
                        extra_cantidades: extraCantidades,
                        equipo_id: equipoIdParaEnviar,
                        sucursal_id: sucursalId || undefined,
                        browse_offer_id: browseOfferId || undefined,
                    }),
                })
                const data = await res.json().catch(() => ({}))
                if (!res.ok)
                    throw new Error(
                        data.error ||
                            `No se pudo generar el enlace de pago (status ${res.status}).`
                    )
                if(data.card_checkout && metodo === "tarjeta") {
                    setCardSession({...data,email:emailTrim || ""})
                    setSubmitEstado("idle")
                    return
                }
                if (data.payment_url) {
                    window.location.href = data.payment_url
                    return
                }
                if (data.isFree) {
                    setMetodo("")
                    setComprobante(null)
                    if(data.agenda_sin_pagos)setNegocio(current=>current?{...current,agenda_sin_pagos:true,metodo_pago:"none",metodos_pago_disponibles:[]}:current)
                    await confirmarReserva(true)
                    return
                }
                throw new Error("No se recibió el enlace de pago.")
            }

            const form = new FormData()
            form.append("name", nombreTrim)
            form.append("apellido", apellidoTrim || "")
            form.append("phone", telefonoCompleto)
            if (emailTrim) form.append("email", emailTrim)
            if (browseOfferId) form.append("browse_offer_id", browseOfferId)
            form.append("fecha", fecha)
            form.append("hora", hora)
            form.append("slug", slug)
            if(promoAplicada){form.append("promocion_id",promoAplicada.id);form.append("promocion_precio",String(promoAplicada.precio_final))}
            form.append("metodo_pago", metodo)
            if (servicioId) form.append("servicio_id", servicioId)
            if (equipoIdParaEnviar) form.append("equipo_id", equipoIdParaEnviar)
            if (sucursalId) form.append("sucursal_id", sucursalId)
            if (nota.trim()) form.append("nota", nota.trim())
            if (extraIds.length)
                form.append("extra_ids", JSON.stringify(extraIds))
            form.append("extra_cantidades", JSON.stringify(extraCantidades))
            if (metodo === "transferencia") {
                if (!comprobante)
                    throw new Error(
                        "Adjuntá el comprobante de la transferencia."
                    )
                form.append("comprobante", comprobante)
            }
            const res = await fetch(`${api}/turnos/reservar-manual`, {
                method: "POST",
                headers: bookingHeaders(),
                body: form,
            })
            const data = await res.json().catch(() => ({}))
            if(res.ok && data.isFree){setMetodo("");setComprobante(null);if(data.agenda_sin_pagos)setNegocio(current=>current?{...current,agenda_sin_pagos:true,metodo_pago:"none",metodos_pago_disponibles:[]}:current);await confirmarReserva(true);return}
            if (!res.ok || !data.success)
                throw new Error(
                    data.error ||
                        `No se pudo crear la reserva (status ${res.status}).`
                )
            window.location.href = data.comprobante_url || `${PENDIENTE_URL}?slug=${slug}&turno_id=${data.turno_id}&pendiente=true`
        } catch (err: any) {
            console.error("❌ Error en reserva:", err?.message, {
                slug,
                api,
                metodo,
                nombreTrim,
                telefonoCompleto,
            })
            setSubmitEstado("error")
            setSubmitError(
                err?.message ||
                    "Ocurrió un error de red o de conexión con el servidor."
            )
        }
    }

    const esSena = !canjeCarrito &&
        !ticketTotal && !browseOfferId && !negocio?.agenda_sin_pagos && negocio?.metodo_pago === "sena" &&
        (!!servicioElegido || (groupMode && basket.length>0)) &&
        metodo !== "efectivo"
    const totalServicioYExtras = canjeCarrito ? 0 : ticketTotal ? ticketCharge : groupMode && basket.length
        ? basket.reduce((sum,item)=>sum+item.precio,0)
        : (servicioElegido?.precio ?? 0) + totalExtras || null
    const montoASenar =
        esSena && totalServicioYExtras != null
            ? Math.round(
                  ((totalServicioYExtras!)*
                      (negocio!.porcentaje_sena || 30)) /
                      100
              )
            : null
    const totalAPagarAhora = esSena
        ? (montoASenar ?? 0)
        : (totalServicioYExtras ?? 0)
    const totalAMostrar = servicioElegido || (groupMode && basket.length) ? totalAPagarAhora : null
    const totalPendiente =
        esSena && totalServicioYExtras != null
            ? Math.max(totalServicioYExtras - totalAPagarAhora, 0)
            : null

    // Sin extras cargados (o el toggle está apagado): centramos
    // verticalmente la columna de datos personales para que no
    // quede pegada arriba con espacio vacío debajo.
    const sinExtras =
        !!browseOfferId || !habilitarExtras || (!loadingExtras && extras.length === 0)

    function nombreProfesionalTexto(p: Profesional) {
        return `${p.nombre}${p.apellido ? " " + p.apellido : ""}`
    }

    if (isCanvas) {
        return (
            <div style={{ ...wrapperStyle, ...temaVars, padding: 24 }}>
                <div
                    style={{
                        textAlign: "center",
                        fontWeight: 700,
                        fontSize: 20,
                        marginBottom: 16,
                        color: "var(--bf-text)",
                    }}
                >
                    Reservar turno
                </div>
                <BookingLoading h={200} />
            </div>
        )
    }

    if (personalKey && !personal && !personalError) return <SoftRouteLoading label="Cargando tu promoción…" />
    if (personalKey && (personalError || (primaryPersonal && listoParaServicios && !loadingServicios && servicios.length && !servicios.some(s => s.id === primaryPersonal.id)))) {
        return <div role="status" style={statusStyle}>{personalError || "El servicio de la oferta no está disponible para esta selección."}</div>
    }
    if (loadingNegocio || (browseOfferId && (offerLoading || (!offerError && !negocio?.agenda_sin_pagos && !errorServicios && (loadingProf || loadingServicios || !servicioBase))))) {
        return <SoftRouteLoading label="Cargando agenda…" />
    }
    if(browseOfferId && (offerError || errorServicios || negocio?.agenda_sin_pagos))return <div style={{...wrapperStyle,...temaVars,minHeight:"65dvh",justifyContent:"center",alignItems:"center",textAlign:"center"}}><p role="alert">{offerError || errorServicios || "El negocio desactivó los cobros. Esta oferta ya no está disponible."}</p><a href={"/agenda/"+encodeURIComponent(slug)} style={{color:accent}}>Ver otros horarios</a></div>
    if (errorNegocio || !negocio) {
        return (
            <div style={statusStyle}>
                {errorNegocio || "No se encontró el negocio."}
            </div>
        )
    }
    if(errorSedes)return <div style={{...wrapperStyle,...temaVars,gap:16}}><p role="alert">{errorSedes}</p><button type="button" onClick={()=>window.location.reload()} style={{background:accent,color:'#fff',border:0,borderRadius:10,padding:'12px 18px',cursor:'pointer',fontFamily:'inherit'}}>Volver a cargar</button></div>
    // Plan vencido o deuda de comisiones: el backend responde suspendido:true
    // (sin distinguir el motivo hacia el cliente final).
    if (negocio.suspendido) {
        return (
            <div
                style={{
                    ...wrapperStyle,
                    ...temaVars,
                    maxWidth: 720,
                    minHeight: "70vh",
                    alignItems: "center",
                    justifyContent: "flex-start",
                    textAlign: "center",
                    gap: 12,
                    padding: "72px 24px 48px",
                }}
            >
                <h1
                    style={{
                        margin: 0,
                        fontFamily: "'Inter Display', 'Inter', sans-serif",
                        fontSize: "clamp(30px, 6vw, 44px)",
                        fontWeight: 500,
                        letterSpacing: "-0.03em",
                        lineHeight: 1.1,
                        color: "var(--bf-text, #111827)",
                    }}
                >
                    Esta agenda no se encuentra disponible por ahora
                </h1>
                <p
                    style={{
                        margin: 0,
                        fontFamily: "'Inter Display', 'Inter', sans-serif",
                        fontSize: 16,
                        letterSpacing: "-0.01em",
                        lineHeight: 1.4,
                        color: "var(--bf-text-muted, #6B7280)",
                    }}
                >
                    Volvé a intentarlo más tarde.
                </p>
                {imagenNoDisponible && (
                    <img
                        src={imagenNoDisponible}
                        alt=""
                        style={{
                            width: "100%",
                            maxWidth: 480,
                            height: "auto",
                            objectFit: "contain",
                            marginTop: 36,
                        }}
                    />
                )}
            </div>
        )
    }

    const nombreProfesionalActual = esCualquierProfesional
        ? "Cualquier profesional"
        : profesionalElegido
          ? nombreProfesionalTexto(profesionalElegido)
          : ""

    const mostrarListaEspera =
        !loadingSlots &&
        !errorSlots &&
        slotsDisponibles.length === 0 &&
        puedeAnotarseEspera &&
        hayHorarioRestanteHoy
    const mostrarFiltroFranja =
        habilitarFiltroFranja &&
        !loadingSlots &&
        !errorSlots &&
        !mostrarListaEspera &&
        franjaGrupos.length > 1

    const headerBlock = <header className="bf-public-header">
        <PublicHeaderLogo src={storefrontAppearance.contenido_tienda.logo_encabezado} name={negocio?.business_name || slug}
            fallback={<span className="bf-public-wordmark">{negocio?.business_name || slug}</span>} />
        <BookingLogin api={api} slug={slug} accent={accent} iconOnly
            onSession={token => { setBookingToken(token); setAccountRevision(value => value + 1) }}
            onProfileChange={() => setAccountRevision(value => value + 1)} />
    </header>

    return (
        <div className={`bf-booking-redesign store-font-${storefrontAppearance.fuente_tienda}`} style={{width:"100%",minHeight:"100dvh",margin:0,paddingBottom:basket.length || servicioElegido ? 72 : 0,boxSizing:"border-box",display:"flex",flexDirection:"column",...temaVars}}>
            {headerBlock}
            {personal && stepId==="servicio" && !primaryPersonal && <p style={{margin:"12px auto",padding:"0 16px"}}>Elegí un servicio para reservar tu turno. La oferta de {personal.items.map(item=>item.nombre).join(" + ")} se suma por {formatearMoneda(personal.precio)}.</p>}
            {!personalKey && !categoryFirst && (stepId === "servicio" || stepId === "fecha") && listoParaServicios && !loadingPromos &&
                <BookingPromos promociones={promociones.filter(promo => servicios.some(service => service.id === promo.servicio_id))}
                    servicios={servicios} accent={accent} icono={iconoVerCombo} onSelect={elegirPromo} />}
        <div style={{display:"flex",flex:1,width:"100%",alignItems:enCheckoutStep ? "flex-start" : "center",justifyContent:"center",padding:enCheckoutStep ? 0 : "20px 0",boxSizing:"border-box"}}>
        <div
            ref={rootRef}
            className={enCheckoutStep ? "bf-full-viewport" : "bf-full-viewport bf-catalog-shell"}
            style={
                enCheckoutStep
                    ? {
                          width: "100%",
                          maxWidth: 1100,
                          minHeight: "100dvh",
                          margin: "0 auto",
                          boxSizing: "border-box",
                          overflowX: "hidden",
                          background: "transparent",
                          ...temaVars,
                      }
                    : {
                          ...wrapperStyle,
                          background: "transparent",
                          ...temaVars,
                      }
            }
        >
            <style>{bookingStyles}</style>



            <div
                className={enCheckoutStep ? "bf-checkout-shell" : undefined}
                style={
                    enCheckoutStep
                        ? undefined
                        : {
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 32,
                              alignItems: "flex-start",
                              width: "100%",
                          }
                }
            >
                <div
                    className={enCheckoutStep ? "bf-checkout-left" : undefined}
                    style={
                        enCheckoutStep
                            ? sinExtras
                                ? { alignItems: "center" }
                                : undefined
                            : {
                                  flex: "1 1 340px",
                                  minWidth: 280,
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 16,
                              }
                    }
                >
                    <div
                        className={
                            enCheckoutStep
                                ? "bf-checkout-left-inner"
                                : undefined
                        }
                        style={
                            enCheckoutStep
                                ? undefined
                                : {
                                      display: "contents",
                                  }
                        }
                    >
                        {sucursalId && stepId!=='sucursal' && (!categoryFirst || stepId!=="servicio") && <p className="bf-branch-name" style={{fontSize:12,fontWeight:500,margin:'0 0 12px',color:'var(--bf-text)'}}>{sucursales.find(s=>s.id===sucursalId)?.nombre}</p>}
                        {stepId && stepId !== "sucursal" && (
                            <ProgressBar
                                steps={steps}
                                stepIndex={stepIndex}
                                labels={STEP_LABELS}
                                accent={accent}
                                onJump={eligiendoPrimerTurno ? () => {} : irAPaso}
                            />
                        )}

                        {stepId === "fecha" && (proximoDia || eligiendoPrimerTurno) && (
                            <button type="button" onClick={elegirPrimerTurno} disabled={eligiendoPrimerTurno}
                                style={{ position: "fixed", right: "max(16px, env(safe-area-inset-right))",
                                    bottom: "calc(76px + env(safe-area-inset-bottom, 0px))", zIndex: 3100, padding: "9px 12px", fontSize: 12,
                                    border: 0, borderRadius: 999, background: accent, color: "#fff", fontFamily: "inherit",
                                    fontWeight: 700, boxShadow: "0 5px 18px #14281f38", cursor: "pointer" }}>
                                {eligiendoPrimerTurno ? "Buscando primer turno…" : "Primer turno disponible"}
                            </button>
                        )}

                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                                key={stepId}
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -12 }}
                                transition={{
                                    duration: 0.24,
                                    ease: [0.4, 0, 0.2, 1],
                                }}
                                style={{
                                    width: "100%",
                                    minWidth: 0,
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 14,
                                }}
                            >
                                {stepId === "sucursal" && <div className="bf-branch-step">
                                    {categoryFirst && <BookingBackButton onClick={volverPaso} />}
                                    <StepTitle title="Elegí una sucursal" bottomGap={12}/>
                                    {loadingProf ? <BookingLoading/> : <React.Suspense fallback={<BookingLoading/>}><BranchSelection branches={sucursales} members={profesionales} selected={sucursalId} accent={accent} onSelect={elegirSucursal} onChoose={id=>elegirSucursal(id,true)}/></React.Suspense>}
                                </div>}
                                {stepId === "profesional" && (
                                    <div>
                                        {stepIndex>0 && <div style={{marginBottom:14}}><BookingBackButton onClick={volverPaso}/></div>}
                                        <StepTitle
                                            title="Elegí profesional"
                                            hint={sucursales.length?`Elegí con quién querés el turno en ${sucursales.find(s=>s.id===sucursalId)?.nombre || 'esta sede'}.`:'Elegí con quién querés el turno.'}
                                        />


                                        <div
                                            className="bf-scroll-list bf-professionals-grid"
                                            style={{
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: 10,
                                                height: "auto",
                                                overflow: "visible",
                                                minWidth: 0,
                                            }}
                                        >
                                            {loadingProf ? (
                                                <BookingLoading />
                                            ) : (
                                                <>
                                                    {profesionalesVisibles.map((p) => (
                                                        <ProfesionalCard
                                                            key={p.id}
                                                            prof={p}
                                                            accentColor={accent}
                                                            placeholderAvatar={
                                                                placeholderAvatar
                                                            }
                                                            onSelect={() =>
                                                                elegirProfesional(
                                                                    p
                                                                )
                                                            }
                                                        />
                                                    ))}
                                                    {profesionales.length >
                                                        1 && !sucursales.length && (
                                                        <CualquierProfesionalCard
                                                            accentColor={accent}
                                                            iconoCualquiera={
                                                                iconoCualquiera
                                                            }
                                                            onSelect={
                                                                elegirCualquierProfesional
                                                            }
                                                        />
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {stepId === "servicio" &&
                                    (categoryFirst || listoParaServicios) && (
                                        <div>
                                            {stepIndex > 0 && (
                                                <BookingBackButton
                                                    onClick={volverPaso}
                                                />
                                            )}
                                            <StepTitle title={categoryCatalog.services[0]?.categoria?.titulo || "Elegí un servicio"}
                                                hint={categoryFirst ? categoryCatalog.services[0]?.categoria?.descripcion : undefined} />
                                            {errorPromos && <p role="status" style={{fontSize:12,color:"var(--bf-text-muted)"}}>{errorPromos}</p>}
                                            <div className="bf-services-grid"
                                                style={{
                                                    display: "grid",
                                                    gridTemplateColumns:
                                                        "repeat(2, minmax(0, 1fr))",
                                                    columnGap: 18,
                                                    rowGap: 26,
                                                }}
                                            >
                                                {(categoryFirst ? categoryCatalog.loading : loadingServicios || loadingPromos) ? (
                                                    <div style={{ gridColumn: "1 / -1" }}>
                                                        <BookingLoading h={220} />
                                                    </div>
                                                ) : (categoryFirst ? categoryCatalog.error : errorServicios) ? (
                                                    <div
                                                        style={{
                                                            ...statusStyle,
                                                            gridColumn:
                                                                "1 / -1",
                                                        }}
                                                    >
                                                        {categoryFirst ? categoryCatalog.error : errorServicios}
                                                    </div>
                                                ) : (categoryFirst ? categoryCatalog.services : servicios).length === 0 ? (
                                                    <div
                                                        style={{
                                                            ...statusStyle,
                                                            gridColumn:
                                                                "1 / -1",
                                                        }}
                                                    >
                                                        {categoryFirst ? "Esta categoría no tiene servicios disponibles." : "Este negocio no tiene servicios configurados."}
                                                    </div>
                                                ) : (
                                                    (categoryFirst ? categoryCatalog.services : servicios).map((svc) => (
                                                        <ServicioCard
                                                            key={svc.id}
                                                            ticket={eligibleForRedemption && ticketsCompatibles.some(plan => plan.servicios[svc.id] > 0)}
                                                            svc={!categoryFirst && descuentoServicio(svc.id) ? {...svc,precio:descuentoServicio(svc.id)!.precio_final,precio_original:svc.precio,promo_id:descuentoServicio(svc.id)!.id} : svc}
                                                            isSelected={
                                                                servicioId ===
                                                                svc.id && promoElegida?.tipo !== "combo"
                                                            }
                                                            accentColor={accent}
                                                            placeholderImage={
                                                                placeholderImage
                                                            }
                                                            onSelect={() =>
                                                                elegirServicio(
                                                                    svc
                                                                )
                                                            }
                                                        />
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    )}

                                {stepId === "fecha" && (
                                    <div>
                                        {stepIndex>0 && <BookingBackButton onClick={volverPaso} />}
                                        <StepTitle title="Elegí el día" />
                                        {repetirReserva && servicioElegido && <p style={{ margin: "0 0 12px" }}>{servicioElegido.nombre}</p>}
                                        {promoElegida?.dias_semana != null && <p style={{fontSize:12,lineHeight:1.5,color:"var(--bf-text-muted)",margin:"0 0 12px"}}>Esta promo se aplica los {promoDaysLabel(promoElegida.dias_semana)} dentro de su vigencia.</p>}
                                        {promoElegida?.tipo === "descuento" && <p style={{fontSize:12,lineHeight:1.5,color:"var(--bf-text-muted)",margin:"-4px 0 14px"}}>Los días OFF tienen descuento. Las demás fechas se reservan al precio normal.</p>}
                                        <DiasBlock
                                            accent={accent}
                                            waitlistColor={waitlistColor}
                                            hoyBA={hoyBA}
                                            dias={diasDisponibles}
                                            fecha={fecha}
                                            diasLlenos={diasLlenos}
                                            diasCargando={diasCargando}
                                            cargandoNegocio={!negocio}
                                            hayMas={hayMasDias}
                                            diasPromo={diasDisponibles.filter(dia=>promoElegida?.tipo !== "combo" && !!promoParaFecha(dia))}
                                            expandido={verMasDias}
                                            onToggleMas={() =>
                                                setVerMasDias((v) => !v)
                                            }
                                            onSelect={elegirFecha}
                                        />
                                    </div>
                                )}

                                {stepId === "hora" && (
                                    <div>
                                        {!eligiendoPrimerTurno && <BookingBackButton onClick={volverPaso} />}
                                        <StepTitle title="Elegí el horario" />
                                        <HorarioBlock
                                            accent={accent}
                                            loading={loadingSlots}
                                            error={errorSlots}
                                            hora={hora}
                                            onSelect={(
                                                h: string,
                                                staffId?: string | null
                                            ) => elegirHora(h, staffId)}
                                            mostrarFiltroFranja={
                                                mostrarFiltroFranja
                                            }
                                            franjaGrupos={franjaGrupos}
                                            mostrarListaEspera={
                                                mostrarListaEspera
                                            }
                                            espera={{
                                                nombre: esperaNombre,
                                                setNombre: setEsperaNombre,
                                                email: esperaEmail,
                                                setEmail: setEsperaEmail,
                                                onSubmit: enviarListaEspera,
                                                submitting: esperaSubmitting,
                                                error: esperaError,
                                                success: esperaSuccess,
                                                accent,
                                            }}
                                        />
                                    </div>
                                )}

                                {stepId === "checkout" && (
                                    <div
                                        style={{
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 20,
                                            minWidth: 0,
                                            width: "100%",
                                        }}
                                    >
                                        {stepIndex > 0 && <BookingBackButton onClick={volverPaso} />}

                                        {bookingToken && (
                                            <BookingLogin api={api} slug={slug} onProfileChange={() => setAccountRevision(value => value + 1)} onSession={token => {
                                                setLoadingCuenta(Boolean(token))
                                                setCuentaConDatosCompletos(false)
                                                setBookingToken(token)
                                                if (!token) {
                                                    setNombre("")
                                                    setApellido("")
                                                    setEmail("")
                                                    setTelefono("")
                                                    setPais(PAISES[0])
                                                }
                                            }} />
                                        )}

                                        {loadingCuenta ? <BookingLoading/> : cuentaConDatosCompletos && !personalKey ? <div aria-label="Datos de tu cuenta" style={{fontSize:14,color:"var(--bf-text-muted)"}}>Reservás como <strong style={{color:"var(--bf-text)"}}>{nombre} {apellido}</strong></div> : <div style={{ minWidth: 0 }}>
                                            <SectionLabel
                                                text="Tus datos"
                                                accent={accent}
                                            />
                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: 10,
                                                    minWidth: 0,
                                                }}
                                            >
                                                <div className="bf-row-2">
                                                    <TextInput
                                                        placeholder="Nombre"
                                                        value={nombre}
                                                        onChange={setNombre}
                                                        accent={accent}
                                                    />
                                                    <TextInput
                                                        placeholder="Apellido"
                                                        value={apellido}
                                                        onChange={setApellido}
                                                        accent={accent}
                                                    />
                                                </div>
                                                <TextInput
                                                    placeholder="Email"
                                                    value={email}
                                                    onChange={(v) => {
                                                        setEmail(v)
                                                        if (emailError)
                                                            setEmailError("")
                                                    }}
                                                    onBlur={onBlurEmail}
                                                    accent={accent}
                                                    error={emailError}
                                                />
                                                {correoCuentaSinTelefono && email.trim().toLowerCase() === correoCuentaSinTelefono && (
                                                    <p style={{ margin: 0, fontSize: 13, color: "var(--bf-text-muted)" }}>Guardamos tu teléfono en tu cuenta para futuras reservas.</p>
                                                )}
                                                <TelInput
                                                    pais={pais}
                                                    setPais={setPais}
                                                    dropdownOpen={
                                                        paisDropdownOpen
                                                    }
                                                    setDropdownOpen={
                                                        setPaisDropdownOpen
                                                    }
                                                    btnRef={paisBtnRef}
                                                    value={telefono}
                                                    onChange={(v) => {
                                                        setTelefono(v)
                                                        if (telError)
                                                            setTelError("")
                                                    }}
                                                    onBlur={onBlurTelefono}
                                                    accent={accent}
                                                    error={telError}
                                                />
                                            </div>
                                        </div>}

                                        <div
                                            onClick={() => {
                                                setNotaBorrador(nota)
                                                setNotaAbierta(true)
                                            }}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                padding: "12px 14px",
                                                borderRadius: 12,
                                                border: "1.5px dashed var(--bf-border-strong)",
                                                cursor: "pointer",
                                                minWidth: 0,
                                                gap: 8,
                                            }}
                                        >
                                            <span
                                                style={{
                                                    fontSize: 13,
                                                    color: nota
                                                        ? accent
                                                        : "var(--bf-text-muted)",
                                                    fontWeight: 600,
                                                    overflow: "hidden",
                                                    textOverflow: "ellipsis",
                                                    whiteSpace: "nowrap",
                                                    minWidth: 0,
                                                }}
                                            >
                                                {nota
                                                    ? "Nota agregada — editar"
                                                    : "Dejar una nota (opcional)"}
                                            </span>
                                            <span
                                                style={{
                                                    fontSize: 16,
                                                    color: "var(--bf-text-faint)",
                                                    flexShrink: 0,
                                                }}
                                            >
                                                ›
                                            </span>
                                        </div>

                                        {!browseOfferId && habilitarExtras &&
                                            (loadingExtras ||
                                                extras.length > 0) && (
                                                <div
                                                    style={{
                                                        minWidth: 0,
                                                        width: "100%",
                                                    }}
                                                >
                                                    <SectionLabel
                                                        text={tituloExtras}
                                                        accent={accent}
                                                    />
                                                    <ExtrasBlock
                                                        accent={accent}
                                                        loading={loadingExtras}
                                                        extras={extras.filter(e=>!promoElegida?.items.some(i=>i.tipo === "producto" && i.id===e.id))}
                                                        tickets={eligibleForRedemption && usarTickets
                                                            ? (candidate || ticketsCompatibles.find(plan => extras.some(extra => plan.productos[extra.id] > 0)))?.productos
                                                            : undefined}
                                                        seleccionados={
                                                            extrasSeleccionados
                                                        }
                                                        onToggle={toggleExtra}
                                                        onCantidad={cambiarCantidadExtra}
                                                        placeholderImage={
                                                            placeholderImage
                                                        }
                                                    />
                                                </div>
                                            )}
                                    </div>
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>
                </div>

                {enCheckoutStep && (
                    <div className="bf-checkout-right">
                        <BookingCheckoutSummary title={groupMode ? `Resumen de ${basket.length} turno${basket.length === 1 ? "" : "s"}` : "Resumen de la reserva"}>
                            {groupMode && basket.map((item,index)=><div key={item.id} style={{fontSize:13,borderBottom:"1px solid #e5e7eb",paddingBottom:8}}>
                                <strong>{index+1}. {item.servicio_nombre}</strong><br/>
                                    {item.fecha ? `${formatearFecha(item.fecha)} · ${item.hora || "Sin horario"}` : "Día y hora pendientes"}
                                    {item.promocion_id ? " · Promo" : ""}
                                {item.equipo_nombre ? ` · ${item.equipo_nombre}` : ""}
                            </div>)}
                            {!groupMode && servicioElegido && (
                                <div
                                    style={{
                                        fontSize: 15,
                                        fontWeight: 700,
                                        color: "#111827",
                                        overflowWrap: "break-word",
                                    }}
                                >
                                    {servicioElegido.nombre}
                                </div>
                            )}
                            {!groupMode && (profesionalElegido || esCualquierProfesional) && (
                                <div
                                    style={{
                                        fontSize: 13,
                                        fontWeight: 500,
                                        color: "#4B5563",
                                        overflowWrap: "break-word",
                                    }}
                                >
                                    Con {nombreProfesionalActual}
                                </div>
                            )}
                            {!groupMode && fecha && (
                                <div
                                    style={{
                                        fontSize: 13,
                                        fontWeight: 500,
                                        color: "#4B5563",
                                        overflowWrap: "break-word",
                                    }}
                                >
                                    {formatearFecha(fecha)}
                                    {hora ? ` · ${hora} hs` : ""}
                                </div>
                            )}
                            {offerQuote && <div style={{fontSize:12,color:accent,fontWeight:600}}>Turnits Offer · <del style={{color:"#6b7280",fontWeight:400}}>{formatearMoneda(offerQuote.precio_original)}</del></div>}
                            {!groupMode && promoAplicada && <div style={{fontSize:12,lineHeight:1.5,color:"var(--bf-text-muted)"}}>Promo: {promoAplicada.nombre}{promoAplicada.tipo === "combo" && <div>Incluye {promoAplicada.items.map(i=>`${i.cantidad} × ${i.nombre}`).join(" + ")}</div>}</div>}
                            {extrasSeleccionados.length > 0 && (
                                <div
                                    style={{
                                        fontSize: 12.5,
                                        color: "#4B5563",
                                        marginTop: 2,
                                        overflowWrap: "break-word",
                                    }}
                                >
                                    +{" "}
                                    {extrasSeleccionados
                                        .map((e) => `${e.cantidad} × ${e.nombre}${productTickets[e.id] ? ` · ${productTickets[e.id]} con ticket` : ""}`)
                                        .join(", ")}
                                </div>
                            )}

                            <div
                                style={{
                                    height: 1,
                                    background: "#E5E7EB",
                                    margin: "8px 0",
                                }}
                            />

                            {canjeCarrito && <FilaResumen label="Tickets aplicados" valor={`${basket.length} tickets`} />}
                            {groupMode && !periodosCarrito && ticketsParaCarrito && <p style={{ fontSize: 12, margin: 0 }}>Para canjear el carrito necesitás un ticket compatible por cada turno.</p>}
                            {ticketTotal > 0 && <FilaResumen label={serviceTicket ? (ticketTotal === 1 ? "Ticket aplicado al servicio" : "Tickets aplicados al servicio y productos") : "Tickets aplicados a productos"}
                                valor={ticketLabel} />}
                            {ticketTotal > 0 && ticketCharge > 0 && <p style={{ fontSize: 12, margin: 0 }}>El saldo se paga con Mercado Pago.</p>}
                            {esSena ? (
                                <>
                                    <FilaResumen
                                        label="Precio del turno"
                                        valor={
                                            totalServicioYExtras != null
                                                ? formatearMoneda(
                                                      totalServicioYExtras
                                                  )
                                                : "—"
                                        }
                                    />
                                    <FilaResumen
                                        label={`Seña${negocio.porcentaje_sena ? ` (${negocio.porcentaje_sena}%)` : ""} — pagás ahora`}
                                        valor={
                                            totalAMostrar != null
                                                ? formatearMoneda(totalAMostrar)
                                                : "—"
                                        }
                                    />
                                    <FilaResumen
                                        label="Resto — pagás en el local"
                                        valor={
                                            totalPendiente != null
                                                ? formatearMoneda(
                                                      totalPendiente
                                                  )
                                                : "—"
                                        }
                                    />
                                </>
                            ) : (
                                <FilaResumen
                                    label={
                                        !ticketTotal && negocio?.agenda_sin_pagos
                                            ? "Valor del turno"
                                            : "Total a pagar"
                                    }
                                    valor={
                                        totalAMostrar != null
                                            ? formatearMoneda(totalAMostrar)
                                            : "—"
                                    }
                                />
                            )}
                        </BookingCheckoutSummary>

                        {checkoutMethods.length > 0 && (
                            <>
                                <div
                                    style={{
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: "#6B7280",
                                        textTransform: "uppercase",
                                    }}
                                >
                                    Método de pago
                                </div>

                                <PagoBlock
                                    metodos={checkoutMethods}
                                    seleccionado={checkoutMethod}
                                    onSelect={(k: CheckoutMethod) => {
                                        if (k === "tickets") {
                                            setUsarTickets(true)
                                        } else {
                                            setUsarTickets(false)
                                            setMetodo(k === "sin_pago" || checkoutMethod === k ? "" : k)
                                        }
                                        if (k !== "transferencia") {
                                            setComprobante(null)
                                            setErrorArchivo("")
                                        }
                                    }}
                                    logos={{
                                        tarjeta: logoTarjeta,
                                        mercadopago: logoMercadoPago,
                                        transferencia: logoTransferencia,
                                        efectivo: logoEfectivo,
                                    }}
                                    iconoAdjuntar={iconoAdjuntar}
                                    datosBancarios={negocio.datos_bancarios}
                                    comprobante={comprobante}
                                    errorArchivo={errorArchivo}
                                    onArchivo={manejarArchivo}
                                    onQuitarArchivo={() => setComprobante(null)}
                                    esSena={esSena}
                                    montoATransferir={totalAMostrar}
                                    montoPendienteEnLocal={totalPendiente}
                                    accent={accent}
                                />
                            </>
                        )}

                        {submitError && (
                            <div
                                style={{
                                    fontSize: 12.5,
                                    color: "#DC2626",
                                    overflowWrap: "break-word",
                                }}
                            >
                                {submitError}{recoveryUrl && <a href={recoveryUrl} style={{display:"block",color:"inherit",marginTop:8}}>Retomar el pago pendiente</a>}
                                {submitError.includes("No hay tiempo suficiente para el combo") && <button type="button" onClick={() => { setSubmitError(""); setSubmitEstado("idle"); setHora(""); setEquipoIdReservado(null); setSlotsRevision(value => value + 1); irAPaso("hora"); }} style={{display:"block",marginTop:8,padding:0,border:0,background:"transparent",color:"inherit",font:"inherit",fontWeight:700,textDecoration:"underline",cursor:"pointer"}}>Elegir otro horario</button>}
                            </div>
                        )}

                        <FillButton
                            onClick={() => confirmarReserva()}
                            disabled={
                                !puedeConfirmar || submitEstado === "loading" || basket.some(item => !item.fecha || !item.hora)
                            }
                            fill={accent}
                            style={{
                                width: "100%",
                                marginTop: 4,
                                padding: "14px",
                                borderRadius: 12,
                                fontSize: 14,
                                fontWeight: 700,
                            }}
                        >
                            {submitEstado === "loading"
                                ? "Procesando..."
                                : canjeCarrito ? "Confirmar con tickets"
                                : ticketTotal ? (ticketCharge > 0 ? bookingPaymentLabel("mercadopago", "Confirmar reserva") : "Confirmar con tickets")
                                : bookingPaymentLabel(
                                    browseOfferId ? "mercadopago" : metodoPagoRequerido && Number(totalServicioYExtras) > 0 ? metodo : "",
                                    basket.length > 1 ? `Confirmar ${basket.length} turnos` : "Confirmar reserva"
                                )}
                        </FillButton>
                    </div>
                )}
            </div>

            {!browseOfferId && !personalKey && (basket.length > 0 || !!servicioElegido) && <>
                <button type="button" onClick={() => setBasketOpen(true)}
                    aria-label="Abrir mis reservas" aria-expanded={basketOpen}
                    style={{position:"fixed",bottom:0,left:0,right:0,zIndex:3000,display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,
                        padding:"14px max(20px, env(safe-area-inset-right)) 14px max(20px, env(safe-area-inset-left))",border:0,
                        borderTop:"1px solid #e5e7eb",background:"#fff",color:"#111827",boxShadow:"0 -8px 28px #11182716",cursor:"pointer",fontFamily:"inherit"}}>
                    <span style={{textAlign:"left",minWidth:0}}><strong style={{display:"block",fontSize:14}}>Mis reservas · {basket.length || 1}</strong>
                        <span style={{display:"block",fontSize:12,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                            {ticketTotal && basket.length ? `${ticketLabel}${ticketCharge ? ` + ${formatearMoneda(ticketCharge)}` : ""}` : basket.length ? `${basket.filter(item => item.fecha && item.hora).length} con horario · ${formatearMoneda(basket.reduce((sum,item)=>sum+item.precio,0))}`
                                : `${servicioElegido?.nombre || "Elegí un servicio"}${fecha ? ` · ${formatearFecha(fecha)}` : ""}${hora ? ` · ${hora}` : ""}`}
                        </span></span>
                    <strong style={{color:accent,fontSize:13,whiteSpace:"nowrap",display:"flex",alignItems:"center",gap:7}}><span aria-hidden="true" style={{width:19,height:19,display:"inline-block",backgroundColor:accent,mask:"url('/icons/shopping-cart.svg') center / contain no-repeat"}}/>Ver carrito ↑</strong>
                </button>
                <AnimatePresence>{basketOpen && <OverlayFade role="dialog" aria-modal="true" aria-label="Mis reservas" className="bf-cart-overlay">
                    {headerBlock}
                    <div className="bf-cart-content">
                        <div className="bf-cart-back"><BookingBackButton onClick={() => setBasketOpen(false)}/></div>
                        <h2 className="bf-cart-title">Mis reservas</h2>
                        {basket.length === 0 && <div style={{padding:20,border:"1px solid #e5e7eb",borderRadius:14}}>Terminá de elegir día y hora para agregar {servicioElegido?.nombre} al carrito.</div>}
                        {basket.map((item, index) => <BasketItemEditor key={item.id} item={item} index={index + 1}
                            api={api} slug={slug} minDate={getHoyBAISO()}
                            others={basket.filter(other => other.id !== item.id)}
                            onChange={patch => {
                                setBasket(items => items.map(entry => entry.id === item.id ? { ...entry, ...patch } : entry))
                                if (!groupMode && item.id === activeBasketId.current) {
                                    if (patch.fecha !== undefined) { setFecha(patch.fecha); setHora("") }
                                    if (patch.hora !== undefined) setHora(patch.hora)
                                }
                            }}
                            onRemove={() => removeBasketItem(item.id)}
                        />)}
                        {!pagoGrupoDisponible && <p style={{fontSize:13,color:"#6b7280"}}>Las reservas múltiples requieren tickets, reserva sin pago o pago online. Transferencia y efectivo se coordinan de a un turno.</p>}
                        <button className="bf-cart-add" type="button" disabled={basket.length>=limiteCarrito || !pagoGrupoDisponible} onClick={addOtherService}>Agregar otro servicio <span aria-hidden="true">+</span></button>
                    </div>
                    <footer className="bf-cart-footer">
                      <div className="bf-cart-footer-inner">
                        <div className="bf-cart-total"><div><strong>Total</strong><small>Servicios: {basket.length}</small></div><strong>{ticketTotal ? `${ticketLabel}${ticketCharge ? ` + ${formatearMoneda(ticketCharge)}` : ""}` : formatearMoneda(basket.reduce((sum,item)=>sum+item.precio,0))}</strong></div>
                        <button className="bf-cart-continue" type="button" onClick={() => {setBasketOpen(false); if(stepId !== "checkout" && basket.length) setStepId("checkout")}}>{basket.length && basket.every(item=>item.fecha && item.hora) ? canjeCarrito || (ticketTotal && !ticketCharge) ? "Continuar a confirmar" : "Continuar al pago" : "Seguir eligiendo"}</button>
                      </div>
                    </footer>
                </OverlayFade>}</AnimatePresence>
            </>}
            <AnimatePresence>{cardSession && <BookingCardPayment session={cardSession} api={api} accent={accent} onClose={()=>setCardSession(null)} />}</AnimatePresence>
            <AnimatePresence>{notaAbierta && (
                <OverlayFade
                    style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 9999,
                        background: "rgba(0,0,0,0.4)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 20,
                    }}
                    onClick={() => setNotaAbierta(false)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: "#fff",
                            borderRadius: 16,
                            padding: 18,
                            width: "100%",
                            maxWidth: 380,
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                        }}
                    >
                        <span style={{ fontSize: 13, fontWeight: 700 }}>
                            Dejar una nota
                        </span>
                        <textarea
                            autoFocus
                            value={notaBorrador}
                            maxLength={notaMaxCaracteres}
                            onChange={(e) => setNotaBorrador(e.target.value)}
                            placeholder={notaPlaceholder}
                            style={{
                                width: "100%",
                                minHeight: 96,
                                resize: "none",
                                border: "1px solid #E5E7EB",
                                borderRadius: 10,
                                padding: 10,
                                fontSize: 13,
                                boxSizing: "border-box",
                                fontFamily: "inherit",
                            }}
                        />
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                            }}
                        >
                            <span style={{ fontSize: 11, color: "#94a3b8" }}>
                                {notaBorrador.length}/{notaMaxCaracteres}
                            </span>
                            <div style={{ display: "flex", gap: 8 }}>
                                <button
                                    onClick={() => setNotaAbierta(false)}
                                    style={btnSecundario}
                                >
                                    Cancelar
                                </button>
                                <motion.button
                                    whileHover={{
                                        boxShadow: `0 0 0 3px ${accent}40`,
                                    }}
                                    onClick={() => {
                                        setNota(notaBorrador.trim())
                                        setNotaAbierta(false)
                                    }}
                                    style={{
                                        ...btnPrimario,
                                        background: "#111827",
                                        boxShadow: `0 0 0 0px ${accent}00`,
                                        transition: "box-shadow 0.2s ease",
                                    }}
                                >
                                    Guardar
                                </motion.button>
                            </div>
                        </div>
                    </div>
                </OverlayFade>
            )}</AnimatePresence>

            <AnimatePresence>{modalSinPago && (
                <OverlayFade
                    onClick={() => setModalSinPago(false)}
                    style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 99999,
                        background: "rgba(0,0,0,0.4)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 20,
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: "#fff",
                            borderRadius: 20,
                            padding: "32px 28px 24px",
                            maxWidth: 360,
                            width: "100%",
                            textAlign: "center",
                            display: "flex",
                            flexDirection: "column",
                            gap: 12,
                            alignItems: "center",
                        }}
                    >
                        <div
                            style={{
                                width: 56,
                                height: 56,
                                borderRadius: "50%",
                                background: "#EFF6FF",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 26,
                                overflow: "hidden",
                            }}
                        >
                            {iconoSinPago ? (
                                <img
                                    src={iconoSinPago}
                                    alt=""
                                    style={{
                                        width: "60%",
                                        height: "60%",
                                        objectFit: "contain",
                                    }}
                                />
                            ) : (
                                "💳"
                            )}
                        </div>
                        <h2
                            style={{ margin: 0, fontSize: 17, fontWeight: 700 }}
                        >
                            Método de pago no configurado
                        </h2>
                        <p
                            style={{
                                margin: 0,
                                fontSize: 14,
                                color: "#6B7280",
                                lineHeight: 1.6,
                            }}
                        >
                            Este negocio aún no configuró cómo cobrar sus
                            turnos. Contactalo directamente para reservar.
                        </p>
                        <button
                            onClick={() =>
                                (window.location.href = `${window.location.origin}/agenda/${slug}`)
                            }
                            style={{
                                ...btnPrimario,
                                background: "#111",
                                width: "100%",
                            }}
                        >
                            Entendido
                        </button>
                    </div>
                </OverlayFade>
            )}</AnimatePresence>
        </div>
        </div>
        </div>
    )
}

export type BookingHeaderBusiness = Pick<Negocio, "business_name" | "logo_url"> & { tema?: Partial<Tema> }

export function BookingCheckoutHeader({ business, accent }: { business: BookingHeaderBusiness; accent: string }) {
    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 10,
                marginBottom: -6,
            }}
        >
            <LogoBlock negocio={business} accent={accent} />
            <h1
                style={{
                    fontFamily: "var(--store-heading-font, 'Inter Display', serif)",
                    fontSize: 28,
                    fontWeight: 400,
                    color: "var(--bf-text)",
                    margin: 0,
                    textAlign: "center",
                }}
            >
                {business.business_name}
            </h1>
        </div>
    )

}

export function BookingCheckoutFrame({ theme, left, right }: {
    theme?: Partial<Tema>; left: React.ReactNode; right?: React.ReactNode
}) {
    return <main className={`bf-full-viewport bf-themed-checkout store-font-${storeTheme(theme).fuente_tienda}`} style={{ width: "100%", maxWidth: 1100, minHeight: "100dvh", margin: "0 auto",
        boxSizing: "border-box", overflowX: "hidden", ...buildTemaVars({ ...DEFAULT_TEMA, ...theme }) }}>
        <style>{bookingStyles}</style>
        <div className="bf-checkout-shell">
            <div className="bf-checkout-left"><div className="bf-checkout-left-inner">{left}</div></div>
            {right && <div className="bf-checkout-right">{right}</div>}
        </div>
    </main>
}

export function BookingCheckoutSummary({ title, children }: { title: string; children: React.ReactNode }) {
    return <>
        <div style={{ fontSize: 22, fontWeight: 700, color: "var(--bf-text)" }}>{title}</div>
        <div style={{
            display: "flex", flexDirection: "column", gap: 8, minWidth: 0, background: "#FFFFFF", borderRadius: 16,
            padding: "16px 18px", border: "1px solid #E5E7EB", boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)", color: "#111827",
        }}>{children}</div>
    </>
}

function LogoBlock({ negocio, accent }: { negocio: BookingHeaderBusiness; accent: string }) {
    const [error, setError] = React.useState(false)
    React.useEffect(() => setError(false), [negocio.logo_url])
    const size = 64
    const initials =
        negocio.business_name
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase())
            .join("") || "?"
    return (
        <div
            style={{
                width: size,
                height: size,
                borderRadius: iconRadius(negocio.tema?.forma_icono, `${size * 0.18}px`),
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "var(--bf-card-bg, #fff)",
                border: "1px solid var(--bf-border)",
            }}
        >
            {negocio.logo_url && !error ? (
                <img
                    src={negocio.logo_url}
                    alt={negocio.business_name}
                    onError={() => setError(true)}
                    style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                    }}
                />
            ) : (
                <span
                    style={{
                        fontSize: size * 0.36,
                        fontWeight: 700,
                        color: accent,
                    }}
                >
                    {initials}
                </span>
            )}
        </div>
    )
}

function ChevronIcon() {
    return (
        <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M9 6l6 6-6 6" />
        </svg>
    )
}

function UsersIcon() {
    return (
        <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
            <path d="M16 5.3a3.2 3.2 0 010 5.9M18 14c1.8.7 3 2.3 3 5" />
        </svg>
    )
}

const filaStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: "12px 16px 12px 12px",
    borderRadius: "var(--bf-row-radius, 20px)",
    border: "none",
    background: "var(--bf-card-bg)",
    cursor: "pointer",
    width: "100%",
    boxSizing: "border-box",
    textAlign: "left",
    fontFamily: "inherit",
    color: "var(--bf-text)",
}

export function StepTitle({ title, hint, bottomGap = 16 }: { title: string; hint?: string; bottomGap?: number }) {
    return (
        <div style={{ marginTop: 10, marginBottom: bottomGap }}>
            <div
                style={{
                    fontFamily: "var(--store-heading-font, inherit)",
                    fontSize: 20,
                    fontWeight: 600,
                    letterSpacing: "-0.01em",
                    color: "var(--bf-text)",
                }}
            >
                {title}
            </div>
            {hint && (
                <div
                    style={{
                        fontSize: 13,
                        color: "var(--bf-text-muted)",
                        marginTop: 4,
                    }}
                >
                    {hint}
                </div>
            )}
        </div>
    )
}

function ProfesionalCard({
    prof,
    accentColor,
    placeholderAvatar,
    onSelect,
}: {
    prof: Profesional
    accentColor: string
    placeholderAvatar?: string
    onSelect: () => void
}) {
    const [imgError, setImgError] = React.useState(false)
    const showImg = !!prof.foto_url && !imgError
    const nombreCompleto = `${prof.nombre}${prof.apellido ? " " + prof.apellido : ""}`
    const color = prof.color || accentColor
    return (
        <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            onClick={onSelect}
            style={filaStyle}
        >
            <div
                style={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    flexShrink: 0,
                    overflow: "hidden",
                    background: showImg ? "var(--bf-border)" : color,
                    boxShadow: `0 0 0 2px var(--bf-bg), 0 0 0 3.5px ${color}`,
                    margin: 2,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: 19,
                }}
            >
                {showImg ? (
                    <img
                        src={prof.foto_url as string}
                        alt={nombreCompleto}
                        onError={() => setImgError(true)}
                        style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                        }}
                    />
                ) : placeholderAvatar ? (
                    <img
                        src={placeholderAvatar}
                        alt=""
                        style={{ width: "55%", height: "55%", opacity: 0.5 }}
                    />
                ) : (
                    nombreCompleto.charAt(0).toUpperCase()
                )}
            </div>
            <div
                style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 15,
                    fontWeight: 600,
                }}
            >
                {nombreCompleto}
            </div>
            <span style={{ color: "var(--bf-text-faint)", display: "flex" }}>
                <ChevronIcon />
            </span>
        </motion.button>
    )
}

function CualquierProfesionalCard({
    accentColor,
    iconoCualquiera,
    onSelect,
}: {
    accentColor: string
    iconoCualquiera?: string
    onSelect: () => void
}) {
    return (
        <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            onClick={onSelect}
            style={{
                ...filaStyle,
                background: "transparent",
                boxShadow: "inset 0 0 0 1.5px var(--bf-border-strong)",
            }}
        >
            <div
                style={{
                    width: 52,
                    height: 52,
                    margin: 2,
                    borderRadius: "50%",
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: withAlpha(accentColor, "14"),
                    color: accentColor,
                    overflow: "hidden",
                }}
            >
                {iconoCualquiera ? (
                    <img
                        src={iconoCualquiera}
                        alt=""
                        style={{
                            width: "55%",
                            height: "55%",
                            objectFit: "contain",
                        }}
                    />
                ) : (
                    <UsersIcon />
                )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Cualquiera</div>
                <div
                    style={{
                        fontSize: 12.5,
                        color: "var(--bf-text-muted)",
                        marginTop: 2,
                    }}
                >
                    No tengo preferencia
                </div>
            </div>
            <span style={{ color: "var(--bf-text-faint)", display: "flex" }}>
                <ChevronIcon />
            </span>
        </motion.button>
    )
}

function ClockIcon() {
    return (
        <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
        </svg>
    )
}

function BasketItemEditor({item,index,api,slug,minDate,others,onChange,onRemove}:{
    item:BasketItem;index:number;api:string;slug:string;minDate:string;others:BasketItem[];
    onChange:(patch:Partial<BasketItem>)=>void;onRemove:()=>void
}) {
    const [slots,setSlots]=React.useState<Slot[]>([])
    const [loading,setLoading]=React.useState(false)
    const [error,setError]=React.useState("")
    React.useEffect(()=>{
        if(!item.fecha){setSlots([]);return}
        const controller=new AbortController()
        setLoading(true);setError("")
        const params=new URLSearchParams({fecha:item.fecha,servicio_id:item.servicio_id})
        if(item.equipo_id)params.set("equipo_id",item.equipo_id)
        if(item.sucursal_id)params.set("sucursal_id",item.sucursal_id)
        if(item.promocion_id)params.set("promocion_id",item.promocion_id)
        fetch(`${api}/slots-disponibles/${encodeURIComponent(slug)}?${params}`,{signal:controller.signal,cache:"no-store"})
            .then(async response=>{const data=await response.json();if(!response.ok || !data.success)throw new Error(data.error || "No se pudieron cargar los horarios.");return data.slots as Slot[]})
            .then(setSlots).catch(error=>{if(!controller.signal.aborted)setError(error.message || "No se pudieron cargar los horarios.")})
            .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
        return ()=>controller.abort()
    },[api,slug,item.fecha,item.servicio_id,item.equipo_id,item.sucursal_id,item.promocion_id])
    const toMinutes=(value:string)=>Number(value.slice(0,2))*60+Number(value.slice(3,5))
    const available=slots.filter(slot=>!slot.lleno && slot.disponibles>0 && !others.some(other=>
        other.fecha===item.fecha && other.equipo_id===(slot.equipo_id || item.equipo_id) && !!other.hora &&
        toMinutes(slot.hora)<toMinutes(other.hora)+other.duracion && toMinutes(other.hora)<toMinutes(slot.hora)+item.duracion))
    return <section className="bf-basket-item-editor" aria-label={`Turno ${index}: ${item.servicio_nombre}`}>
      <div className="bf-cart-item">
        <div className="bf-cart-item-image">{item.imagen
          ? <img src={item.imagen} alt="" onError={event => { event.currentTarget.style.display = "none" }} />
          : <span aria-hidden="true">✦</span>}</div>
        <div className="bf-cart-item-copy">
          <strong className="bf-cart-item-name">{item.servicio_nombre}</strong>
          {item.equipo_nombre && <span className="bf-cart-item-person">Con {item.equipo_nombre}</span>}
          <div className="bf-cart-datetime">
            <CartDatePicker value={item.fecha} minDate={minDate} index={index}
              onChange={date => { if (date !== item.fecha) onChange({ fecha: date, hora: "" }) }} />
            <CartTimePicker value={item.hora} times={available.map(slot => slot.hora)} index={index}
              disabled={!item.fecha} loading={loading} error={error} onChange={hora => onChange({ hora })} />
          </div>
          <strong className="bf-cart-item-price">{formatearMoneda(item.precio)}</strong>
        </div>
        <button className="bf-cart-remove" type="button" onClick={onRemove} aria-label={`Quitar turno ${index} de ${item.servicio_nombre}`}>
          <span aria-hidden="true" />
        </button>
      </div>
      {loading && <InlineLoading label="Cargando horarios…" size="small" />}
      {error && <span role="alert" style={{ fontSize: 12, color: "#b91c1c" }}>{error}</span>}
      {!loading && !error && item.fecha && !item.hora && !available.length && <p role="status" className="bf-cart-status">No hay horarios disponibles para ese día.</p>}
    </section>
}

function BookingPromos({ promociones, servicios, accent, icono, onSelect }: {
    promociones: BookingPromo[]; servicios: Servicio[]; accent: string; icono?: string; onSelect: (promo: BookingPromo) => void
}) {
    const [open, setOpen] = React.useState(false)
    const pendingPromo = React.useRef<BookingPromo | null>(null)
    if (!promociones.length) return null
    const close = () => {
        setOpen(false)
        const promo = pendingPromo.current
        pendingPromo.current = null
        if (promo) onSelect(promo)
    }
    return <div style={{ position: "sticky", top: 0, zIndex: 30, width: "100vw", maxWidth: "100%", flexShrink: 0 }}>
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
            style={{ width: "100%", minHeight: 48, padding: "10px 18px", display: "flex", justifyContent: "center", alignItems: "center",
                gap: 7, border: 0, background: accent, color: "#fff", font: "inherit", fontWeight: 750, cursor: "pointer" }}>
            Ver promos <img src={icono || promosArrow} alt="" width="16" height="16" style={{ objectFit: "contain", filter: "brightness(0) invert(1)" }} />
        </button>
        <PublicOverlay title="Promos disponibles" open={open} onClose={close}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 260px),1fr))", gap: 14 }}>
                {promociones.map(promo => {
                    const images = (promo.items || []).map(item => ({
                        ...item,
                        url: promo.imagenes?.find(image => image.tipo === item.tipo && image.id === item.id)?.url ||
                            (item.tipo === "servicio" ? servicios.find(service => service.id === item.id)?.imagen : ""),
                    }))
                    return <article key={promo.id} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14,
                        border: "1px solid var(--bf-border)", borderRadius: "var(--bf-card-radius, 14px)", background: "var(--bf-card-bg)", minWidth: 0, overflowWrap: "anywhere" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                            <strong>{promo.nombre}</strong>
                            {promo.tipo === "combo" && <small style={{ color: "var(--bf-text-muted)" }}>Combo</small>}
                        </div>
                        {promo.dias_semana != null && <small>Sólo los {promoDaysLabel(promo.dias_semana)}</small>}
                        {!!images.length && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(58px,1fr))", gap: 6 }}>
                            {images.map(item => <div key={item.tipo + item.id} style={{ textAlign: "center", minWidth: 0 }}>
                                {item.url && <img src={item.url} alt="" loading="lazy"
                                    style={{ display: "block", width: "100%", aspectRatio: "1", objectFit: item.tipo === "producto" ? "contain" : "cover", borderRadius: 8 }} />}
                                <small>{item.cantidad} × {item.nombre}</small>
                            </div>)}
                        </div>}
                        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: "auto" }}>
                            <strong>{formatearMoneda(promo.precio_final)}</strong>
                            {promo.precio_original > promo.precio_final && <del style={{ color: "var(--bf-text-muted)" }}>{formatearMoneda(promo.precio_original)}</del>}
                        </div>
                        <button type="button" onClick={() => { pendingPromo.current = promo; setOpen(false) }}
                            style={{ border: 0, borderRadius: 9, padding: "10px 14px", background: accent, color: "white", font: "inherit", fontWeight: 700, cursor: "pointer" }}>
                            {promo.tipo === "combo" ? "Reservar combo" : "Reservar promo"}
                        </button>
                    </article>
                })}
            </div>
        </PublicOverlay>
    </div>
}
function ServicioCard({
    svc,
    ticket = false,
    isSelected,
    accentColor,
    placeholderImage,
    onSelect,
}: {
    svc: Servicio
    ticket?: boolean
    isSelected: boolean
    accentColor: string
    placeholderImage?: string
    onSelect: () => void
}) {
    const [imgError, setImgError] = React.useState(false)
    const [verDesc, setVerDesc] = React.useState(false)
    const [tactil, setTactil] = React.useState(false)
    const timer = React.useRef<any>(null)
    const largo = React.useRef(false)

    React.useEffect(() => {
        try {
            setTactil(window.matchMedia("(hover: none)").matches)
        } catch {}
        return () => clearTimeout(timer.current)
    }, [])

    const showImg = svc.imagen && !imgError
    const desc = (svc.descripcion || "").trim()
    const tieneDesc = desc.length > 0
    const durLabel =
        svc.duracion < 60
            ? `${svc.duracion} min`
            : svc.duracion % 60 === 0
              ? `${svc.duracion / 60} h`
              : `${Math.floor(svc.duracion / 60)} h ${svc.duracion % 60} min`

    // Mobile: mantener presionado muestra la descripción mientras se sostiene.
    const alPresionar = (e: React.PointerEvent) => {
        largo.current = false
        if (e.pointerType === "mouse" || !tieneDesc) return
        timer.current = setTimeout(() => {
            largo.current = true
            setVerDesc(true)
        }, 380)
    }
    const alSoltar = () => {
        clearTimeout(timer.current)
        if (largo.current) setVerDesc(false)
    }
    const alClickear = () => {
        if (largo.current) {
            largo.current = false
            return
        }
        onSelect()
    }

    return (
        <motion.div
            role="button"
            tabIndex={0}
            whileTap={{ scale: 0.985 }}
            onClick={alClickear}
            onKeyDown={(e: React.KeyboardEvent) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    onSelect()
                }
            }}
            onPointerDown={alPresionar}
            onPointerUp={alSoltar}
            onPointerCancel={alSoltar}
            onPointerLeave={alSoltar}
            onContextMenu={(e: React.MouseEvent) => {
                if (tieneDesc && tactil) e.preventDefault()
            }}
            onMouseLeave={() => !tactil && setVerDesc(false)}
            style={
                {
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    gap: 0,
                    width: "100%",
                    minWidth: 0,
                    boxSizing: "border-box",
                    cursor: "pointer",
                    overflow: "hidden",
                    borderRadius: "var(--bf-service-radius, 0px)",
                    background: "#fff",
                    border: "1px solid color-mix(in srgb, var(--bf-text) 16%, transparent)",
                    outline: `2px solid ${isSelected ? accentColor : "transparent"}`,
                    outlineOffset: 2,
                    transition: "outline-color 0.2s ease",
                    color: "var(--bf-text)",
                    userSelect: tactil ? "none" : undefined,
                    WebkitUserSelect: tactil ? "none" : undefined,
                    WebkitTouchCallout: "none",
                } as any
            }
        >
            <div
                style={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "1 / 1",
                    borderRadius: 0,
                    overflow: "hidden",
                    background: "var(--bf-panel-bg)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                }}
            >
                {showImg ? (
                    <img
                        src={svc.imagen}
                        alt={svc.nombre}
                        draggable={false}
                        onError={() => setImgError(true)}
                        style={{
                            position: "absolute",
                            inset: 0,
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            pointerEvents: "none",
                        }}
                    />
                ) : placeholderImage ? (
                    <img
                        src={placeholderImage}
                        alt=""
                        draggable={false}
                        style={{ width: "34%", height: "34%", opacity: 0.45 }}
                    />
                ) : (
                    <span style={{ fontSize: 30, opacity: 0.35 }}>✂</span>
                )}

                <AnimatePresence>
                    {isSelected && (
                        <motion.span
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            exit={{ scale: 0 }}
                            style={{
                                position: "absolute",
                                top: 10,
                                left: 10,
                                width: 24,
                                height: 24,
                                borderRadius: "50%",
                                background: accentColor,
                                color: "#fff",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <svg
                                width="13"
                                height="13"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <path d="M5 12.5l4.5 4.5L19 7.5" />
                            </svg>
                        </motion.span>
                    )}
                </AnimatePresence>

                {tieneDesc && !tactil && (
                    <button
                        type="button"
                        aria-label="Ver descripción"
                        onMouseEnter={() => setVerDesc(true)}
                        onFocus={() => setVerDesc(true)}
                        onBlur={() => setVerDesc(false)}
                        onClick={(e) => {
                            e.stopPropagation()
                            setVerDesc(true)
                        }}
                        style={{
                            position: "absolute",
                            top: 8,
                            right: 8,
                            width: 30,
                            height: 30,
                            borderRadius: "50%",
                            border: "none",
                            background:
                                "color-mix(in srgb, var(--bf-bg) 78%, transparent)",
                            backdropFilter: "blur(6px)",
                            WebkitBackdropFilter: "blur(6px)",
                            color: "var(--bf-text)",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: 0,
                        }}
                    >
                        <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden="true"
                        >
                            <circle cx="5" cy="12" r="1.8" />
                            <circle cx="12" cy="12" r="1.8" />
                            <circle cx="19" cy="12" r="1.8" />
                        </svg>
                    </button>
                )}

                <AnimatePresence>
                    {verDesc && tieneDesc && (
                        <motion.div
                            key="desc"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.16 }}
                            onClick={(e: React.MouseEvent) => {
                                if (tactil) return
                                e.stopPropagation()
                                setVerDesc(false)
                            }}
                            style={{
                                position: "absolute",
                                inset: 0,
                                padding: "14px",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "center",
                                gap: 4,
                                background:
                                    "color-mix(in srgb, var(--bf-bg) 94%, transparent)",
                                backdropFilter: "blur(8px)",
                                WebkitBackdropFilter: "blur(8px)",
                                cursor: "default",
                            }}
                        >
                            <div style={{ fontSize: 13, fontWeight: 600 }}>
                                {svc.nombre}
                            </div>
                            <div
                                style={{
                                    fontSize: 12.5,
                                    lineHeight: 1.45,
                                    color: "var(--bf-text-muted)",
                                    display: "-webkit-box",
                                    WebkitLineClamp: 6,
                                    WebkitBoxOrient: "vertical",
                                    overflow: "hidden",
                                }}
                            >
                                {desc}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            <div
                style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                    padding: "12px 12px 14px",
                    background: "#fff",
                }}
            >
                <div
                    style={{
                        fontSize: 16,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        letterSpacing: "-0.01em",
                        color: isSelected ? accentColor : "var(--bf-text)",
                        transition: "color 0.2s",
                    }}
                >
                    {svc.promo_id && <div style={{marginBottom:4,fontSize:11,color:accentColor}}>PROMO</div>}
                    <div style={{display:"flex",alignItems:"baseline",gap:6,flexWrap:"wrap"}}><span>${svc.precio.toLocaleString("es-AR")}</span>{svc.promo_id && <del style={{fontSize:11,color:"var(--bf-text-muted)",fontWeight:400}}>$ {Number(svc.precio_original).toLocaleString("es-AR")}</del>}</div>
                </div>
                <div
                    style={{
                        fontSize: 14,
                        fontWeight: 500,
                        lineHeight: 1.3,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                    }}
                >
                    {svc.nombre}
                </div>
                {ticket && <span style={{ alignSelf: "start", fontSize: 11, fontWeight: 700, color: accentColor }}>Disponible con ticket</span>}
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        marginTop: 2,
                        fontSize: 13,
                        color: "var(--bf-text-muted)",
                    }}
                >
                    <ClockIcon />
                    {durLabel}
                </div>
            </div>
        </motion.div>
    )
}

const DIAS_ABREV = ["Dom", "Lun", "Mar", "Mie", "Jue", "Vie", "Sab"]

// Selector de día en formato "chips": 4 por fila, máximo 2 filas
// (MAX_DIAS_VISIBLES). Cada chip muestra el número y el día abreviado.
function DiasBlock({
    accent,
    waitlistColor,
    hoyBA,
    dias,
    fecha,
    diasLlenos,
    diasPromo = [],
    diasCargando,
    cargandoNegocio,
    hayMas,
    expandido,
    onToggleMas,
    onSelect,
}: any) {
    const hoyISO = toISO(hoyBA.getFullYear(), hoyBA.getMonth(), hoyBA.getDate())
    if (!cargandoNegocio && dias.length === 0 && !hayMas) {
        return (
            <p
                style={{
                    fontSize: 14,
                    color: "var(--bf-text-muted)",
                    textAlign: "center",
                    margin: "24px 0",
                }}
            >
                No hay días disponibles por el momento.
            </p>
        )
    }
    const hayLlenos = dias.some((iso: string) => diasLlenos.includes(iso))
    return (
        <div className="bf-days-block" style={{ width: "100%", maxWidth: 340, margin: "0 auto" }}>
            <div className="bf-days-grid"
                style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                    gap: 8,
                }}
            >
                {dias.map((iso: string) => {
                    const [y, m, d] = iso.split("-").map(Number)
                    const dateObj = new Date(y, m - 1, d)
                    return (
                        <DiaChip
                            key={iso}
                            numero={padZ(d)}
                            nombre={DIAS_ABREV[dateObj.getDay()]}
                            accent={accent}
                            waitlistColor={waitlistColor}
                            isSelected={fecha === iso}
                            isHoy={iso === hoyISO}
                            isFull={diasLlenos.includes(iso)}
                            isPromo={diasPromo.includes(iso)}
                            isChecking={diasCargando.includes(iso)}
                            onClick={() => onSelect(iso)}
                        />
                    )
                })}
            </div>
            {hayMas && (
                <div
                    style={{
                        display: "flex",
                        justifyContent: "center",
                        marginTop: 10,
                    }}
                >
                    <motion.button
                        whileTap={{ scale: 0.96 }}
                        onClick={onToggleMas}
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "8px 14px",
                            borderRadius: 999,
                            border: "none",
                            background: "transparent",
                            color: "var(--bf-text-muted)",
                            fontSize: 13,
                            fontWeight: 600,
                            fontFamily: "inherit",
                            cursor: "pointer",
                        }}
                    >
                        {expandido ? "Ver menos" : "Ver más días"}
                        <svg
                            width="12"
                            height="12"
                            viewBox="0 0 12 12"
                            aria-hidden="true"
                            style={{
                                transform: expandido
                                    ? "rotate(180deg)"
                                    : "none",
                            }}
                        >
                            <path
                                d="M2.5 4.5 6 8l3.5-3.5"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    </motion.button>
                </div>
            )}
            {hayLlenos && (
                <div
                    style={{
                        display: "flex",
                        justifyContent: "center",
                        marginTop: 14,
                    }}
                >
                    <LegendItem
                        color="transparent"
                        label="Lista de espera"
                        border={waitlistColor}
                        dashed
                    />
                </div>
            )}
        </div>
    )
}

function DiaChip({
    numero,
    nombre,
    accent,
    waitlistColor,
    isSelected,
    isHoy,
    isFull,
    isChecking,
    isPromo,
    onClick,
}: any) {
    const background = isSelected
        ? accent
        : "color-mix(in srgb, var(--bf-text) 7%, transparent)"
    const color = isSelected ? "#FFF" : isFull ? "#B45309" : "var(--bf-text)"
    const border =
        isFull && !isSelected
            ? `1.5px dashed ${waitlistColor}`
            : isHoy && !isSelected
              ? `1.5px solid ${accent}`
              : "1.5px solid transparent"
    return (
        <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={onClick}
            title={isFull ? "Sin turnos libres — lista de espera" : isPromo ? "Descuento disponible este día" : "Precio normal"}
            style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 2,
                padding: "10px 12px",
                borderRadius: 8,
                border,
                background,
                color,
                fontFamily: "inherit",
                fontVariantNumeric: "tabular-nums",
                textAlign: "left",
                cursor: "pointer",
                position: "relative",
                lineHeight: 1.25,
            }}
        >
            <span style={{ fontSize: 16, fontWeight: 600 }}>{numero}</span>
            <span style={{ fontSize: 14, fontWeight: 500, opacity: 0.85 }}>
                {nombre}
            </span>
            {isPromo && <span style={{position:"absolute",top:0,right:0,padding:"3px 3px 3px 10px",background:accent,color:"white",fontSize:8,fontWeight:700,lineHeight:1,clipPath:"polygon(0 0,100% 0,100% 100%,0 100%,7px 50%)",borderTopRightRadius:6}}>OFF</span>}
            {isChecking && !isSelected && (
                <motion.span
                    aria-hidden="true"
                    animate={{ opacity: [0.25, 1, 0.25] }}
                    transition={{
                        repeat: Infinity,
                        duration: 1.1,
                        ease: "easeInOut",
                    }}
                    style={{
                        position: "absolute",
                        top: isPromo ? 20 : 6,
                        right: 6,
                        width: 4,
                        height: 4,
                        borderRadius: "50%",
                        background: "var(--bf-text-faint)",
                    }}
                />
            )}
        </motion.button>
    )
}

function LegendItem({ color, label, border = "none", dashed = false }: any) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
                style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: color,
                    border:
                        border !== "none"
                            ? `1.5px ${dashed ? "dashed" : "solid"} ${border}`
                            : "none",
                    flexShrink: 0,
                }}
            />
            <span style={{ fontSize: 11.5, color: "var(--bf-text-muted)" }}>
                {label}
            </span>
        </div>
    )
}

// Cantidad de columnas de horarios dentro de cada franja
const COLUMNAS_HORARIOS = 2

const FRANJA_LABELS: Record<string, string> = {
    manana: "Mañana",
    tarde: "Tarde",
    noche: "Noche",
}

function FranjaIcon({ id, size = 20 }: { id: string; size?: number }) {
    const common = {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.7,
        strokeLinecap: "round" as const,
        strokeLinejoin: "round" as const,
        "aria-hidden": true,
    }
    if (id === "manana")
        return (
            <svg {...common}>
                <path d="M12 2v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="M20 12h2" />
                <path d="m19.07 4.93-1.41 1.41" />
                <path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" />
                <path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
            </svg>
        )
    if (id === "tarde")
        return (
            <svg {...common}>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
            </svg>
        )
    return (
        <svg {...common}>
            <path d="M13 16a3 3 0 0 1 0 6H7a5 5 0 1 1 4.9-6Z" />
            <path d="M10.1 9A6 6 0 0 1 16 4a4.24 4.24 0 0 0 6 6 6 6 0 0 1-3 5.197" />
        </svg>
    )
}

function HorarioBlock({
    accent,
    loading,
    error,
    hora,
    onSelect,
    mostrarFiltroFranja,
    franjaGrupos,
    mostrarListaEspera,
    espera,
}: any) {
    const seccionRefs = React.useRef<Record<string, HTMLDivElement | null>>({})
    const horariosRef = React.useRef<HTMLDivElement | null>(null)
    const [mostrarFiltroSticky, setMostrarFiltroSticky] = React.useState(false)
    const filtroStickyEvaluado = React.useRef(false)
    const bloqueoScrollHasta = React.useRef(0)
    const [franjaActivaState, setFranjaActivaState] = React.useState("")
    // Franja que se resalta unos segundos después de tocar la botonera
    const [franjaResaltada, setFranjaResaltada] = React.useState("")
    const resaltadoTimer = React.useRef<ReturnType<typeof setTimeout> | null>(
        null
    )
    React.useEffect(
        () => () => {
            if (resaltadoTimer.current) clearTimeout(resaltadoTimer.current)
        },
        []
    )

    // La decisión se toma una sola vez según si el final de los horarios queda
    // fuera del primer viewport. Así no cambia al movernos por la página.
    React.useEffect(() => {
        if (filtroStickyEvaluado.current) return
        if (typeof window === "undefined") return
        const elemento = horariosRef.current
        if (!elemento) return
        filtroStickyEvaluado.current = true
        const esMobile = window.matchMedia("(max-width: 860px)").matches
        const horariosQuedanFueraDelViewport =
            elemento.getBoundingClientRect().bottom > window.innerHeight
        setMostrarFiltroSticky(esMobile && horariosQuedanFueraDelViewport)
    }, [loading, error, mostrarListaEspera, franjaGrupos])

    const franjaActiva = franjaGrupos.some(
        (g: any) => g.id === franjaActivaState
    )
        ? franjaActivaState
        : franjaGrupos[0]?.id

    // El scroll es el natural de la página: se escucha el scroll (en
    // captura, para que funcione aunque Framer scrollee dentro de otro
    // contenedor) y se marca como activa la última franja cuyo título ya
    // pasó el 35% superior de la pantalla.
    React.useEffect(() => {
        if (typeof window === "undefined" || franjaGrupos.length < 2) return
        const calcular = () => {
            if (Date.now() < bloqueoScrollHasta.current) return
            const umbral = window.innerHeight * 0.35
            let actual = franjaGrupos[0].id
            for (const g of franjaGrupos) {
                const el = seccionRefs.current[g.id]
                if (el && el.getBoundingClientRect().top <= umbral)
                    actual = g.id
            }
            setFranjaActivaState(actual)
        }
        window.addEventListener("scroll", calcular, {
            passive: true,
            capture: true,
        })
        window.addEventListener("resize", calcular)
        return () => {
            window.removeEventListener("scroll", calcular, true)
            window.removeEventListener("resize", calcular)
        }
    }, [franjaGrupos])

    function irAFranja(id: string) {
        const el = seccionRefs.current[id]
        if (!el) return
        setFranjaActivaState(id)
        bloqueoScrollHasta.current = Date.now() + 1000
        el.scrollIntoView({ behavior: "smooth", block: "start" })
        setFranjaResaltada(id)
        if (resaltadoTimer.current) clearTimeout(resaltadoTimer.current)
        resaltadoTimer.current = setTimeout(() => setFranjaResaltada(""), 2800)
    }

    if (loading) return <BookingLoading h={160} label="Cargando horarios…" />
    if (error)
        return <div style={{ ...statusStyle, color: "#e55" }}>{error}</div>
    if (mostrarListaEspera) return <WaitlistForm {...espera} />
    if (franjaGrupos.length === 0)
        return (
            <div style={statusStyle}>
                No hay turnos disponibles para este día. Probá eligiendo otra
                fecha.
            </div>
        )

    const mostrarTitulos = franjaGrupos.length > 1

    return (
        <div
            ref={horariosRef}
            style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                // La botonera se "mete" en el padding lateral del componente
                // para quedar más pegada al borde derecho y darle más ancho
                // a los horarios.
                marginRight: -10,
                minWidth: 0,
            }}
        >
            <div style={{ flex: 1, minWidth: 0 }}>
                {franjaGrupos.map((g: any, i: number) => (
                    <div
                        key={g.id}
                        ref={(el) => {
                            seccionRefs.current[g.id] = el
                        }}
                        style={{
                            marginTop: i === 0 ? 0 : 22,
                            scrollMarginTop: 16,
                        }}
                    >
                        {mostrarTitulos && (
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6,
                                    marginBottom: 10,
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    color:
                                        franjaResaltada === g.id
                                            ? accent
                                            : "var(--bf-text-muted)",
                                    transition: "color .3s",
                                }}
                            >
                                <FranjaIcon id={g.id} size={15} />
                                {FRANJA_LABELS[g.id]}
                            </div>
                        )}
                        <div className="bf-times-grid"
                            style={{
                                display: "grid",
                                gridTemplateColumns: `repeat(${COLUMNAS_HORARIOS}, minmax(0, 1fr))`,
                                gap: GRID_GAP,
                            }}
                        >
                            {g.slots.map((slot: Slot) => {
                                const isSelected = hora === slot.hora
                                const resaltado =
                                    franjaResaltada === g.id && !isSelected
                                return (
                                    <motion.button
                                        key={slot.hora}
                                        whileTap={{ scale: 0.95 }}
                                        onClick={() =>
                                            onSelect(slot.hora, slot.equipo_id)
                                        }
                                        style={{
                                            boxSizing: "border-box",
                                            minWidth: 0,
                                            padding: "13px 8px",
                                            borderRadius: 12,
                                            fontWeight: 600,
                                            fontSize: 14,
                                            fontFamily: "inherit",
                                            fontVariantNumeric: "tabular-nums",
                                            textAlign: "center",
                                            cursor: "pointer",
                                            border: "none",
                                            backgroundColor: isSelected
                                                ? accent
                                                : resaltado
                                                  ? withAlpha(accent, "26")
                                                  : "var(--bf-card-bg)",
                                            boxShadow: resaltado
                                                ? `inset 0 0 0 1.5px ${accent}`
                                                : "inset 0 0 0 1.5px transparent",
                                            transition:
                                                "background-color .3s, box-shadow .3s",
                                            color: isSelected
                                                ? "#FFF"
                                                : "var(--bf-text)",
                                        }}
                                    >
                                        {slot.hora}
                                    </motion.button>
                                )
                            })}
                        </div>
                    </div>
                ))}
            </div>
            {mostrarFiltroFranja && mostrarFiltroSticky && (
                <div
                    role="tablist"
                    aria-label="Ir a mañana, tarde o noche"
                    style={{
                        flexShrink: 0,
                        // sticky: acompaña al usuario mientras scrollea la página
                        position: "sticky",
                        top: "max(16px, calc(50vh - 60px))",
                        alignSelf: "flex-start",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        padding: 4,
                        borderRadius: 999,
                        border: "1.5px solid var(--bf-text-faint)",
                        boxSizing: "border-box",
                    }}
                >
                    {franjaGrupos.map((g: any) => {
                        const activa = g.id === franjaActiva
                        return (
                            <motion.button
                                key={g.id}
                                whileTap={{ scale: 0.9 }}
                                onClick={() => irAFranja(g.id)}
                                aria-label={`Ir a ${FRANJA_LABELS[g.id].toLowerCase()}`}
                                aria-selected={activa}
                                role="tab"
                                style={{
                                    width: 34,
                                    height: 34,
                                    padding: 0,
                                    borderRadius: "50%",
                                    border: "none",
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    backgroundColor: activa
                                        ? accent
                                        : "transparent",
                                    color: activa
                                        ? "#FFF"
                                        : "var(--bf-text-muted)",
                                    transition:
                                        "background-color .2s, color .2s",
                                }}
                            >
                                <FranjaIcon id={g.id} />
                            </motion.button>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

function WaitlistForm({
    accent,
    nombre,
    setNombre,
    email,
    setEmail,
    onSubmit,
    submitting,
    error,
    success,
}: {
    accent: string
    nombre: string
    setNombre: (v: string) => void
    email: string
    setEmail: (v: string) => void
    onSubmit: () => void
    submitting: boolean
    error: string | null
    success: boolean
}) {
    if (success) {
        return (
            <div style={waitlistCard}>
                <div
                    style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: "var(--bf-text)",
                    }}
                >
                    ¡Listo, te anotamos!
                </div>
                <div style={{ fontSize: 12.5, color: "var(--bf-text-muted)" }}>
                    Si se libera un turno ese día, te avisamos por email.
                </div>
            </div>
        )
    }
    return (
        <div style={waitlistCard}>
            <div
                style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: "var(--bf-text)",
                }}
            >
                No quedan turnos libres
            </div>
            <div style={{ fontSize: 12.5, color: "var(--bf-text-muted)" }}>
                Anotate en la lista de espera y te avisamos apenas se libere un
                lugar.
            </div>
            <input
                type="text"
                placeholder="Tu nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                style={waitlistInput}
            />
            <input
                type="email"
                placeholder="Tu email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={waitlistInput}
            />
            {error && (
                <div style={{ fontSize: 12, color: "#E55" }}>{error}</div>
            )}
            <FillButton
                onClick={onSubmit}
                disabled={submitting}
                fill={accent}
                style={{
                    width: "100%",
                    borderRadius: 12,
                    padding: 12,
                    fontSize: 13.5,
                    fontWeight: 700,
                    marginTop: 4,
                }}
            >
                {submitting ? "Enviando..." : "Anotarme en la lista de espera"}
            </FillButton>
        </div>
    )
}

function TextInput({
    placeholder,
    value,
    onChange,
    onBlur,
    accent,
    error,
}: any) {
    const [focused, setFocused] = React.useState(false)
    const border = error
        ? "#EF4444"
        : focused
          ? accent
          : "var(--bf-border-strong)"
    return (
        <div style={{ width: "100%", minWidth: 0 }}>
            <input
                placeholder={placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => {
                    setFocused(false)
                    onBlur?.()
                }}
                style={{
                    width: "100%",
                    minWidth: 0,
                    boxSizing: "border-box",
                    padding: 12,
                    borderRadius: 10,
                    border: `1px solid ${border}`,
                    fontSize: 14,
                    outline: "none",
                    fontFamily: "inherit",
                    background: "var(--bf-input-bg, transparent)",
                    color: "var(--bf-text)",
                }}
            />
            {error && (
                <p
                    style={{
                        margin: "4px 0 0 2px",
                        fontSize: 11,
                        color: "#EF4444",
                    }}
                >
                    {error}
                </p>
            )}
        </div>
    )
}

function TelInput({
    pais,
    setPais,
    dropdownOpen,
    setDropdownOpen,
    btnRef,
    value,
    onChange,
    onBlur,
    accent,
    error,
}: any) {
    const [focused, setFocused] = React.useState(false)
    const border = error
        ? "#EF4444"
        : focused
          ? accent
          : "var(--bf-border-strong)"
    return (
        <div style={{ width: "100%", minWidth: 0 }}>
            <div
                style={{
                    display: "flex",
                    alignItems: "stretch",
                    borderRadius: 10,
                    border: `1px solid ${border}`,
                    minWidth: 0,
                    width: "100%",
                    boxSizing: "border-box",
                    background: "var(--bf-input-bg, transparent)",
                }}
            >
                <div style={{ position: "relative", flexShrink: 0 }}>
                    <button
                        ref={btnRef}
                        type="button"
                        onClick={() => setDropdownOpen(!dropdownOpen)}
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "12px 10px",
                            background: "none",
                            border: "none",
                            borderRight: `1px solid ${border}`,
                            cursor: "pointer",
                            fontSize: 14,
                        }}
                    >
                        <img
                            className="bf-flag-emoji"
                            src={flagUrl(pais.code)}
                            alt={pais.code}
                        />
                        <span style={{ fontSize: 9, color: "var(--bf-text)" }}>
                            ▾
                        </span>
                    </button>
                    {dropdownOpen && (
                        <div
                            className="bf-scroll-list"
                            style={{
                                position: "absolute",
                                top: "100%",
                                left: 0,
                                marginTop: 4,
                                width: 220,
                                maxWidth: "calc(100vw - 32px)",
                                maxHeight: 220,
                                overflowY: "auto",
                                background: "var(--bf-panel-bg, #fff)",
                                border: "1px solid var(--bf-border)",
                                borderRadius: 10,
                                boxShadow: "0 8px 24px rgba(0,0,0,0.14)",
                                zIndex: 50,
                            }}
                        >
                            {PAISES.map((c) => (
                                <div
                                    key={c.code}
                                    onClick={() => {
                                        setPais(c)
                                        setDropdownOpen(false)
                                    }}
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 8,
                                        padding: "8px 12px",
                                        cursor: "pointer",
                                        fontSize: 13,
                                        color: "var(--bf-text)",
                                        background:
                                            pais.code === c.code
                                                ? accent + "18"
                                                : "transparent",
                                    }}
                                >
                                    <img
                                        src={flagUrl(c.code)}
                                        alt={c.code}
                                        style={{
                                            width: 20,
                                            height: 14,
                                            borderRadius: 2,
                                            objectFit: "cover",
                                            flexShrink: 0,
                                            boxShadow:
                                                "0 0 0 1px rgba(0,0,0,0.08)",
                                        }}
                                    />
                                    <span style={{ flex: 1, minWidth: 0 }}>
                                        {c.name}
                                    </span>
                                    <span
                                        style={{
                                            color: "var(--bf-text-faint)",
                                            fontSize: 12,
                                            flexShrink: 0,
                                        }}
                                    >
                                        {c.dial}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={phoneLimit(pais.code, value)}
                    title={phoneHint(pais.code)}
                    placeholder={pais.code === "AR" ? "3515551234" : "Código de área y número"}
                    value={value}
                    onChange={(e) =>
                        onChange(e.target.value.replace(/[^0-9]/g, ""))
                    }
                    onPaste={event => {
                        event.preventDefault();
                        const parsed = parsePhoneInput(event.clipboardData.getData('text'), pais.code);
                        if (parsed.tooLong) return;
                        const country = PAISES.find(item => item.code === parsed.code);
                        if (country) setPais(country);
                        onChange(parsed.digits);
                    }}
                    onFocus={() => setFocused(true)}
                    onBlur={() => {
                        setFocused(false)
                        onBlur?.()
                    }}
                    style={{
                        flex: "1 1 0%",
                        minWidth: 0,
                        width: "100%",
                        padding: 12,
                        border: "none",
                        outline: "none",
                        fontSize: 14,
                        fontFamily: "inherit",
                        background: "transparent",
                        color: "var(--bf-text)",
                    }}
                />
            </div>
            {error && (
                <p
                    style={{
                        margin: "4px 0 0 2px",
                        fontSize: 11,
                        color: "#EF4444",
                    }}
                >
                    {error}
                </p>
            )}
        </div>
    )
}

// ────────────────────────────────────────────────────────────
// Extras — ticker horizontal.
// Si el contenido entra en el ancho disponible, se muestra como
// una fila estática (sin animación, sin scroll). Si NO entra
// (el "stack" supera el ancho máximo), se duplica el contenido
// y se activa un ticker continuo en una sola dirección (hacia la
// izquierda, sin ida y vuelta): cuando el scroll llega a la mitad
// del contenido duplicado, se resetea instantáneamente a 0 — como
// el contenido está repetido, el salto es invisible y da la
// sensación de loop infinito. Tocar/arrastrar el stack pausa el
// ticker 3 segundos. El contenedor externo tiene un ancho máximo
// fijo y `overflow: hidden`, así el ticker nunca puede desbordar
// el layout, ni en mobile ni en desktop.
// ────────────────────────────────────────────────────────────
function ExtrasBlock({
    accent,
    loading,
    extras,
    tickets,
    seleccionados,
    onToggle,
    onCantidad,
    placeholderImage,
}: {
    accent: string
    loading: boolean
    extras: Extra[]
    tickets?: Record<string, number>
    seleccionados: ExtraSeleccionado[]
    onToggle: (extra: Extra) => void
    onCantidad: (extra: Extra, cambio: number) => void
    placeholderImage?: string
}) {
    const outerRef = React.useRef<HTMLDivElement>(null)
    const trackRef = React.useRef<HTMLDivElement>(null)
    const offsetRef = React.useRef(0)
    const pausedRef = React.useRef(false)
    const rafRef = React.useRef<number | null>(null)
    const resumeTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
        null
    )
    const [necesitaTicker, setNecesitaTicker] = React.useState(false)
    const [desktop,setDesktop]=React.useState(false)
    React.useEffect(()=>{const media=window.matchMedia("(min-width: 861px)");const sync=()=>setDesktop(media.matches);sync();media.addEventListener("change",sync);return ()=>media.removeEventListener("change",sync)},[])
    const VELOCIDAD = 0.35 // px por frame, igual que ExtrasCarousel

    // Mide, después de cada render (y ante cambios de tamaño de
    // pantalla), si el contenido real ocupa más ancho que el
    // disponible. outerRef siempre contiene UNA sola copia de las
    // tarjetas, así la medición no se ve afectada por la
    // duplicación que se agrega para el loop.
    // Además de la medición inmediata y el ResizeObserver, se hace
    // una remedición corta después del montaje (setTimeout 60ms) y
    // otra al evento "load" de la ventana: esto cubre el caso en que
    // el layout todavía no está asentado en el primer frame (fuentes
    // cargando, animación de entrada del paso de checkout, etc.) y
    // la primera medición da un ancho incorrecto.
    React.useEffect(() => {
        const outerEl = outerRef.current
        if (!outerEl) return

        function medir() {
            if (!outerEl) return
            const overflow = outerEl.scrollWidth > outerEl.clientWidth + 1
            setNecesitaTicker(overflow)
        }

        medir()
        const t1 = setTimeout(medir, 60)
        const t2 = setTimeout(medir, 350)
        const ro = new ResizeObserver(medir)
        ro.observe(outerEl)
        window.addEventListener("resize", medir)
        return () => {
            clearTimeout(t1)
            clearTimeout(t2)
            ro.disconnect()
            window.removeEventListener("resize", medir)
        }
    }, [extras])

    // Reinicia el offset cada vez que cambia la lista de extras
    // (mismo patrón que ExtrasCarousel al cambiar de servicio), para
    // no arrancar el loop desde una posición vieja.
    React.useEffect(() => {
        offsetRef.current = 0
        if (trackRef.current)
            trackRef.current.style.transform = "translateX(0px)"
    }, [extras])

    // Loop del ticker: exactamente el mismo mecanismo que usa
    // ExtrasCarousel — mueve un `translateX` sobre el track (en vez
    // de scrollLeft) y, al llegar a la mitad del contenido duplicado
    // (fin de la primera copia), reacomoda el offset sin que se note
    // el salto, porque la segunda copia es idéntica.
    React.useEffect(() => {
        if (!necesitaTicker || desktop) return

        function step() {
            if (trackRef.current && !pausedRef.current) {
                offsetRef.current -= VELOCIDAD
                const mitad = trackRef.current.scrollWidth / 2
                if (mitad > 0 && -offsetRef.current >= mitad) {
                    offsetRef.current += mitad
                }
                trackRef.current.style.transform = `translateX(${offsetRef.current}px)`
            }
            rafRef.current = requestAnimationFrame(step)
        }
        rafRef.current = requestAnimationFrame(step)
        return () => {
            if (rafRef.current) cancelAnimationFrame(rafRef.current)
        }
    }, [necesitaTicker, extras, desktop])

    function pausarAuto() {
        pausedRef.current = true
        if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current)
    }
    function reanudarAutoLuego() {
        if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current)
        // se frena 700ms desde que el usuario suelta/deja de tocar,
        // igual que ExtrasCarousel
        resumeTimeoutRef.current = setTimeout(() => {
            pausedRef.current = false
        }, 700)
    }

    if (loading) {
        return (
            <div
                style={{
                    display: "flex",
                    gap: 10,
                    width: "100%",
                    maxWidth: 416,
                    boxSizing: "border-box",
                }}
            >
                <BookingLoading h={150} />
            </div>
        )
    }
    const estaSeleccionado = (id: string) =>
        seleccionados.some((s) => s.id === id)

    // Cuando el ticker está activo duplicamos las tarjetas para
    // el loop infinito; si no hace falta, se muestra una sola vez.
    const itemsARenderizar = necesitaTicker && !desktop ? [...extras, ...extras] : extras

    function renderCard(extra: Extra, key: string) {
        const activo = estaSeleccionado(extra.id)
        const cantidad = seleccionados.find(s=>s.id===extra.id)?.cantidad || 0
        const agotado = extra.stock === 0
        const alLimite = cantidad >= Math.min(99, extra.stock ?? 99)
        const quantityForPrice = Math.max(1, cantidad)
        const covered = Math.min(tickets?.[extra.id] ?? 0, quantityForPrice)
        return (
            <div
                key={key}
                style={{
                    width: 132,
                    flexShrink: 0,
                    border: activo
                        ? `1.5px solid ${accent}`
                        : "1.5px solid var(--bf-border)",
                    borderRadius: "var(--bf-card-radius, 14px)",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    background: "var(--bf-card-bg, #fff)",
                }}
            >
                <div
                    style={{
                        width: "100%",
                        height: 96,
                        background: "var(--bf-border)",
                        position: "relative",
                    }}
                >
                    {extra.imagen_url ? (
                        <img
                            src={extra.imagen_url}
                            alt={extra.nombre}
                            style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                                display: "block",
                            }}
                        />
                    ) : placeholderImage ? (
                        <img
                            src={placeholderImage}
                            alt=""
                            style={{
                                width: "50%",
                                height: "50%",
                                opacity: 0.4,
                                margin: "25% auto",
                                display: "block",
                            }}
                        />
                    ) : null}
                    <div
                        style={{
                            position: "absolute",
                            bottom: 6,
                            left: 6,
                            padding: "3px 8px",
                            borderRadius: 999,
                            background: "rgba(255,255,255,0.92)",
                            fontSize: 11,
                            fontWeight: 700,
                            color: "#111827",
                            boxShadow: "0 1px 4px rgba(0,0,0,0.12)",
                        }}
                    >
                        {covered
                            ? `${covered} ${covered === 1 ? "ticket" : "tickets"}${quantityForPrice > covered ? ` + ${formatearMoneda((quantityForPrice - covered) * extra.precio)}` : ""}`
                            : formatearMoneda(Number(extra.precio) || 0)}
                    </div>
                </div>
                <div
                    style={{
                        padding: "8px 10px 10px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                    }}
                >
                    <div
                        style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: "var(--bf-text)",
                            lineHeight: 1.3,
                            minHeight: "2.6em",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                        }}
                    >
                        {extra.nombre}
                    </div>
                    {!!tickets?.[extra.id] && <span style={{ color: accent, fontSize: 11, fontWeight: 700 }}>{tickets[extra.id]} {tickets[extra.id] === 1 ? "ticket disponible" : "tickets disponibles"}</span>}
                    {activo ? <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:4,border:"1px solid var(--bf-border-strong)",borderRadius:8,padding:2}}>
                        <button type="button" aria-label={`Quitar una unidad de ${extra.nombre}`} onClick={()=>onCantidad(extra,-1)} style={{width:30,height:28,border:0,borderRadius:6,background:"transparent",color:"var(--bf-text)",fontSize:18,cursor:"pointer"}}>−</button>
                        <span aria-live="polite" style={{fontSize:12,fontWeight:700,color:"var(--bf-text)"}}>{cantidad}</span>
                        <button type="button" aria-label={`Agregar una unidad de ${extra.nombre}`} disabled={alLimite} onClick={()=>onCantidad(extra,1)} style={{width:30,height:28,border:0,borderRadius:6,background:accent,color:"white",fontSize:18,cursor:alLimite ? "default" : "pointer",opacity:alLimite ? .5 : 1}}>+</button>
                    </div> : <button
                        type="button"
                        disabled={agotado}
                        onClick={() => onToggle(extra)}
                        style={{
                            width: "100%",
                            padding: "6px 0",
                            borderRadius: 8,
                            border: activo
                                ? "none"
                                : "1px solid var(--bf-border-strong)",
                            background: activo ? accent : "transparent",
                            color: activo ? "#fff" : "var(--bf-text)",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                        }}
                    >
                        {agotado ? "Agotado" : tickets?.[extra.id] ? "+ Agregar con ticket" : "+ Agregar"}
                    </button>}

                </div>
            </div>
        )
    }

    return (
        <div
            ref={outerRef}
            className="bf-extras-desktop-wrap"
            onPointerDown={pausarAuto}
            onPointerUp={reanudarAutoLuego}
            onPointerLeave={reanudarAutoLuego}
            onTouchStart={pausarAuto}
            onTouchEnd={reanudarAutoLuego}
            onWheel={pausarAuto}
            style={{
                width: "100%",
                maxWidth: 416, // ancho fijo: 3 tarjetas de 132px + 2 gaps de 10px
                minWidth: 0,
                overflow: "hidden",
                boxSizing: "border-box",
                // mismo fade en los bordes que usa ExtrasCarousel
                WebkitMaskImage: necesitaTicker
                    ? "linear-gradient(90deg, transparent, black 20px, black calc(100% - 20px), transparent)"
                    : undefined,
                maskImage: necesitaTicker
                    ? "linear-gradient(90deg, transparent, black 20px, black calc(100% - 20px), transparent)"
                    : undefined,
            }}
        >
            <div
                ref={trackRef}
                className="bf-extras-row"
                style={{
                    display: "flex",
                    gap: 10,
                    width: necesitaTicker ? "max-content" : "100%",
                    maxWidth: "100%",
                    boxSizing: "border-box",
                    justifyContent: necesitaTicker ? "flex-start" : "center",
                    willChange: necesitaTicker ? "transform" : undefined,
                }}
            >
                {itemsARenderizar.map((extra, i) =>
                    renderCard(
                        extra,
                        necesitaTicker ? `${extra.id}-${i}` : extra.id
                    )
                )}
            </div>
        </div>
    )
}

export function PagoBlock({
    metodos,
    seleccionado,
    onSelect,
    logos,
    iconoAdjuntar,
    datosBancarios,
    comprobante,
    errorArchivo,
    onArchivo,
    onQuitarArchivo,
    esSena,
    montoATransferir,
    montoPendienteEnLocal,
    accent,
    subscription = false,
    disabled = false,
}: any) {
    const [copiaCbu, setCopiaCbu] = React.useState<{ cbu: string; estado: "copiado" | "error" } | null>(null)
    const cbu = datosBancarios?.cbu
    const estadoCopiaCbu = copiaCbu?.cbu === cbu ? copiaCbu?.estado : undefined

    async function copiarCbu() {
        if (!cbu) return
        try {
            await navigator.clipboard.writeText(cbu)
            setCopiaCbu({ cbu, estado: "copiado" })
        } catch {
            setCopiaCbu({ cbu, estado: "error" })
        }
    }
    if (metodos.length === 0) return null
    const transferenciaActiva = seleccionado === "transferencia"
    const visibles = transferenciaActiva && !metodos.some((m: any) => m.key === "tickets")
        ? metodos.filter((m: any) => m.key === "transferencia")
        : metodos
    const hayDatosBancarios =
        datosBancarios &&
        (datosBancarios.banco ||
            datosBancarios.titular ||
            datosBancarios.cbu ||
            datosBancarios.alias)

    return (
        <motion.div
            layout
            style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                minWidth: 0,
                width: "100%",
            }}
        >
            <AnimatePresence mode="popLayout" initial={false}>
                {visibles.map((m: any) => {
                    const activo = seleccionado === m.key
                    const esUnica = metodos.length === 1
                    return (
                        <motion.div
                            key={m.key}
                            layout
                            initial={{ opacity: 0, scale: 0.97 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.97 }}
                            role="radio" aria-checked={activo} aria-disabled={disabled} tabIndex={disabled ? -1 : 0}
                            onClick={() => !disabled && !esUnica && onSelect(m.key)}
                            onKeyDown={event => {
                                if (disabled || esUnica || ![" ", "Enter"].includes(event.key)) return
                                event.preventDefault()
                                onSelect(m.key)
                            }}
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 12,
                                padding: "12px 14px",
                                borderRadius: 12,
                                border: activo
                                    ? "1.5px solid #111827"
                                    : "1.5px solid #E5E7EB",
                                background: activo ? "#F9FAFB" : "#FFFFFF",
                                cursor: esUnica ? "default" : "pointer",
                                minWidth: 0,
                                boxSizing: "border-box",
                            }}
                        >
                            <div
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: "50%",
                                    background: "#F3F4F6",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    overflow: "hidden",
                                    flexShrink: 0,
                                }}
                            >
                                {m.icon ?? (logos[m.key] ? (
                                    <img
                                        src={logos[m.key]}
                                        alt={m.label}
                                        style={{
                                            width: 20,
                                            height: 20,
                                            objectFit: "contain",
                                        }}
                                    />
                                ) : (
                                    <span style={{ fontSize: 17 }}>
                                        {m.emoji}
                                    </span>
                                ))}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                    style={{
                                        fontSize: 14,
                                        fontWeight: 600,
                                        color: "#111827",
                                    }}
                                >
                                    {m.label}
                                </div>
                                <div
                                    style={{
                                        fontSize: 12.5,
                                        color: "#6B7280",
                                        overflowWrap: "break-word",
                                    }}
                                >
                                    {m.detalle}
                                </div>
                            </div>
                            {!esUnica && (
                                <div
                                    style={{
                                        width: 20,
                                        height: 20,
                                        borderRadius: "50%",
                                        border: activo
                                            ? "6px solid #111827"
                                            : "1.5px solid #D1D5DB",
                                        flexShrink: 0,
                                    }}
                                />
                            )}
                        </motion.div>
                    )
                })}

                {seleccionado === "transferencia" && (
                    <motion.div
                        key="detalle-transferencia"
                        layout
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 8,
                            padding: "10px 12px",
                            borderRadius: 12,
                            background: "#F9FAFB",
                            border: "1.5px solid #E5E7EB",
                            minWidth: 0,
                            boxSizing: "border-box",
                        }}
                    >
                        {/* FIX-SEÑA: si el negocio cobra con seña, se
                            repite acá — justo al lado de los datos
                            bancarios, en el punto donde el cliente
                            realmente hace la transferencia — cuánto
                            corresponde transferir ahora y cuánto queda
                            para pagar en el local. Antes este dato solo
                            estaba en el resumen de arriba, separado del
                            formulario, lo que generaba confusión sobre
                            si había que transferir el total o la seña. */}
                        {esSena && montoATransferir != null && (
                            <div
                                style={{
                                    padding: "10px 12px",
                                    borderRadius: 10,
                                    background: "#F3F4F6",
                                    border: "1.5px solid #D1D5DB",
                                }}
                            >
                                <div
                                    style={{
                                        fontSize: 12.5,
                                        fontWeight: 700,
                                        color: "#111827",
                                    }}
                                >
                                    Transferí{" "}
                                    {formatearMoneda(montoATransferir)}{" "}
                                    <span
                                        style={{
                                            fontWeight: 500,
                                            color: "#6B7280",
                                        }}
                                    >
                                        (seña para reservar)
                                    </span>
                                </div>
                                {montoPendienteEnLocal != null &&
                                    montoPendienteEnLocal > 0 && (
                                        <div
                                            style={{
                                                fontSize: 11.5,
                                                color: "#6B7280",
                                                marginTop: 2,
                                            }}
                                        >
                                            El resto (
                                            {formatearMoneda(
                                                montoPendienteEnLocal
                                            )}
                                            ) se abona en el local.
                                        </div>
                                    )}
                            </div>
                        )}
                        {hayDatosBancarios && (
                            <div
                                style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 3,
                                    fontSize: 12.5,
                                    color: "#111827",
                                    wordBreak: "break-word",
                                    overflowWrap: "break-word",
                                }}
                            >
                                {datosBancarios.banco && (
                                    <span>
                                        <strong>Banco:</strong>{" "}
                                        {datosBancarios.banco}
                                    </span>
                                )}
                                {datosBancarios.titular && (
                                    <span>
                                        <strong>Titular:</strong>{" "}
                                        {datosBancarios.titular}
                                    </span>
                                )}
                                {datosBancarios.alias && (
                                    <span>
                                        <strong>Alias:</strong>{" "}
                                        {datosBancarios.alias}
                                    </span>
                                )}
                                {cbu && (
                                    <div className="bf-transfer-cbu">
                                        <strong>CBU <span>•••• {cbu.slice(-4)}</span></strong>
                                        <button type="button" className="bf-copy-cbu" onClick={copiarCbu}
                                            data-copied={estadoCopiaCbu === "copiado"}>
                                            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
                                                stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                {estadoCopiaCbu === "copiado" ? <path d="m5 12 4 4L19 6" /> : <>
                                                    <rect x="8" y="8" width="12" height="12" rx="2" />
                                                    <path d="M16 4H6a2 2 0 0 0-2 2v10" />
                                                </>}
                                            </svg>
                                            {estadoCopiaCbu === "copiado" ? "Copiado" : "Copiar CBU"}
                                        </button>
                                        <span className="bf-copy-cbu-status" role="status">
                                            {estadoCopiaCbu === "copiado" && <span className="bf-copy-cbu-announcement">CBU copiado</span>}
                                            {estadoCopiaCbu === "error" && "El navegador bloqueó la copia del CBU."}
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}
                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            id="bf-comprobante-input"
                            style={{ display: "none" }}
                            onChange={(e) =>
                                onArchivo(e.target.files?.[0] || null)
                            }
                        />
                        {!comprobante ? (
                            <label
                                htmlFor="bf-comprobante-input"
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: 8,
                                    padding: 10,
                                    borderRadius: 10,
                                    border: "1.5px dashed #D1D5DB",
                                    background: "#FFFFFF",
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    color: "#111827",
                                    cursor: "pointer",
                                }}
                            >
                                {iconoAdjuntar ? (
                                    <img
                                        src={iconoAdjuntar}
                                        alt=""
                                        style={{ width: 20, height: 20 }}
                                    />
                                ) : (
                                    <span>📎</span>
                                )}
                                Adjuntar comprobante
                            </label>
                        ) : (
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    padding: "10px 12px",
                                    borderRadius: 10,
                                    border: "1.5px solid #111827",
                                    background: "#FFFFFF",
                                    fontSize: 12.5,
                                    minWidth: 0,
                                    color: "#111827",
                                }}
                            >
                                <span
                                    style={{
                                        fontWeight: 600,
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                        minWidth: 0,
                                    }}
                                >
                                    {comprobante.name}
                                </span>
                                <button
                                    onClick={onQuitarArchivo}
                                    style={{
                                        border: "none",
                                        background: "transparent",
                                        color: "#6B7280",
                                        fontSize: 12,
                                        cursor: "pointer",
                                        textDecoration: "underline",
                                        flexShrink: 0,
                                    }}
                                >
                                    Quitar
                                </button>
                            </div>
                        )}
                        {errorArchivo && (
                            <span style={{ fontSize: 11.5, color: "#DC2626" }}>
                                {errorArchivo}
                            </span>
                        )}
                        <span
                            style={{
                                fontSize: 11.5,
                                color: "#6B7280",
                            }}
                        >
                            {subscription ? "La suscripción se activa cuando el negocio confirme el pago." : 'Tu turno queda como "pendiente" hasta que el negocio confirme el pago.'}
                        </span>
                    </motion.div>
                )}

                {seleccionado === "efectivo" && (
                    <motion.span
                        key="nota-efectivo"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        style={{ fontSize: 12, color: "#6B7280" }}
                    >
                        {subscription ? "Pagá en el local. Los tickets se acreditan cuando el negocio confirme el cobro." : 'Tu turno queda como "pendiente" hasta que el negocio lo confirme.'}
                    </motion.span>
                )}
            </AnimatePresence>
        </motion.div>
    )
}

export function FilaResumen({ label, valor }: { label: string; valor: string }) {
    return (
        <div
            style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                width: "100%",
                minWidth: 0,
            }}
        >
            <div
                style={{
                    fontSize: 14,
                    color: "#6B7280",
                    minWidth: 0,
                    overflowWrap: "break-word",
                }}
            >
                {label}
            </div>
            <div
                style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: "#111827",
                    textAlign: "right",
                    flexShrink: 0,
                }}
            >
                {valor}
            </div>
        </div>
    )
}

const wrapperStyle: React.CSSProperties = {
    width: "100%",
    maxWidth: 440,
    margin: "0 auto",
    padding: "0 18px",
    display: "flex",
    flexDirection: "column",
    gap: 22,
    boxSizing: "border-box",
}
const statusStyle: React.CSSProperties = {
    textAlign: "center",
    padding: 24,
    color: "var(--bf-text-faint, #94a3b8)",
    fontSize: 13,
}
const waitlistCard: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: 18,
    borderRadius: 16,
    border: "1px solid var(--bf-border)",
    backgroundColor: "var(--bf-card-bg, #FAFAFA)",
    textAlign: "center",
}
const waitlistInput: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "11px 12px",
    borderRadius: 10,
    border: "1px solid var(--bf-border-strong, #E5E5E5)",
    fontSize: 13,
    outline: "none",
    background: "var(--bf-input-bg, transparent)",
    color: "var(--bf-text)",
}
const btnPrimario: React.CSSProperties = {
    padding: "10px 16px",
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 600,
    color: "#fff",
    border: "none",
    cursor: "pointer",
}
const btnSecundario: React.CSSProperties = {
    padding: "10px 16px",
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 600,
    color: "#6B7280",
    background: "transparent",
    border: "1px solid #E5E7EB",
    cursor: "pointer",
}




// Los campos sensibles pertenecen al SDK de MP; Turnits recibe solamente el token.
let bookingMpSdkPromise: Promise<void> | null = null
function loadBookingMpSdk(): Promise<void> {
    if((window as any).MercadoPago)return Promise.resolve()
    if(!bookingMpSdkPromise)bookingMpSdkPromise=new Promise((resolve,reject)=>{
        const script=document.createElement("script")
        script.src="https://sdk.mercadopago.com/js/v2"
        script.onload=()=>resolve()
        script.onerror=()=>{script.remove();bookingMpSdkPromise=null;reject(new Error("No se pudo cargar el formulario de tarjeta."))}
        document.head.appendChild(script)
    })
    return bookingMpSdkPromise
}
export function BookingCardPayment({session,api,accent,onClose,paymentPath="/api/card-payment",statusPath="/api/card-payment/status",authorization}:any) {
    const [message,setMessage]=React.useState("")
    const [ready,setReady]=React.useState(false)
    const [busy,setBusy]=React.useState(false)
    const [state,setState]=React.useState("idle")
    const busyRef=React.useRef(false)
    const stateRef=React.useRef("idle")
    const container=React.useRef("turnits-card-"+Math.random().toString(36).slice(2))
    const headers = React.useMemo(() => ({
        "Content-Type": "application/json",
        ...(authorization ? { Authorization: authorization } : {}),
    }), [authorization])
    const resultRef=React.useRef<(d:any)=>void>(()=>{})
    resultRef.current=(data:any)=>{
        if(data.success_url){window.location.href=data.success_url;return}
        const next=data.status || "unknown"
        stateRef.current=next;setState(next)
        setMessage(data.message || data.error || "Consultá el estado antes de volver a pagar.")
    }
    React.useEffect(()=>{
        let cancelled=false,controller:any=null
        loadBookingMpSdk().then(async()=>{
            if(cancelled)return
            const mp=new (window as any).MercadoPago(session.public_key,{locale:"es-AR"})
            const instance=await mp.bricks().create("cardPayment",container.current,{
                initialization:{amount:session.monto,payer:{email:session.email}},
                customization:{visual:{hideFormTitle:true,style:{theme:"default",customVariables:{baseColor:accent,borderRadiusMedium:"12px"}}}},
                callbacks:{
                    onReady:()=>{if(!cancelled)setReady(true)},
                    onError:()=>{if(!cancelled)setMessage("Revisá los datos. Si el formulario no carga, podés pagar con la opción Mercado Pago.")},
                    onSubmit:async(card:any)=>{
                        if(busyRef.current || stateRef.current!=="idle")throw new Error("Consultá el estado del pago.")
                        busyRef.current=true;setBusy(true);setMessage("")
                        try{
                            const response=await fetch(api+paymentPath,{method:"POST",headers,body:JSON.stringify({checkout_token:session.checkout_token,card})})
                            const data=await response.json()
                            if(cancelled)return
                            resultRef.current(data)
                            if(!response.ok)throw new Error("No se pudo confirmar el pago.")
                        }catch(e){if(!cancelled && stateRef.current==="idle")resultRef.current({status:"unknown",message:"No pudimos confirmar el resultado. Consultá el estado antes de volver a pagar."});throw e}
                        finally{busyRef.current=false;if(!cancelled)setBusy(false)}
                    }
                }
            })
            if(cancelled)instance.unmount();else controller=instance
        }).catch(()=>{if(!cancelled)setMessage("No se pudo cargar el formulario. Volvé y elegí Mercado Pago.")})
        return()=>{cancelled=true;controller?.unmount()}
    },[session,api,accent,paymentPath,headers])
    React.useEffect(()=>{
        if(state!=="pending" && state!=="unknown" && state!=="not_found")return
        let cancelled=false
        const timer=window.setInterval(()=>{
            if(busyRef.current)return
            fetch(api+statusPath,{method:"POST",headers,body:JSON.stringify({checkout_token:session.checkout_token})}).then(r=>r.json()).then(d=>{if(!cancelled && d.status && d.status!=="not_found")resultRef.current(d)}).catch(()=>{})
        },10000)
        return()=>{cancelled=true;window.clearInterval(timer)}
    },[state,api,session,statusPath,headers])
    async function checkStatus(){
        if(busyRef.current)return
        busyRef.current=true;setBusy(true)
        try{const r=await fetch(api+statusPath,{method:"POST",headers,body:JSON.stringify({checkout_token:session.checkout_token})});resultRef.current(await r.json())}
        catch{setMessage("No pudimos consultar el pago. Contactá al negocio antes de volver a pagar.")}
        finally{busyRef.current=false;setBusy(false)}
    }
    const unresolved=["pending","unknown","not_found","review"].includes(state)
    return <OverlayFade role="dialog" aria-modal="true" aria-label="Pago con tarjeta" style={{position:"fixed",inset:0,zIndex:10001,background:"rgba(15,23,42,.45)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
        <div style={{width:"100%",maxWidth:480,maxHeight:"calc(100dvh - 32px)",overflowY:"auto",background:"var(--bf-card-bg, #fff)",color:"var(--bf-text, #111827)",borderRadius:20,padding:24,boxShadow:"0 24px 80px rgba(0,0,0,.2)"}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}>
                <strong style={{fontSize:19}}>Pagá con tarjeta</strong>
                {!busy && !unresolved && <button type="button" onClick={onClose} aria-label="Volver al checkout" style={{border:0,background:"transparent",color:"inherit",cursor:"pointer",fontSize:24}}>×</button>}
            </div>
            <p style={{fontSize:14}}>Importe a pagar: <strong>{formatearMoneda(session.monto)}</strong></p>
            {!ready && state==="idle" && <InlineLoading label="Cargando formulario seguro…" />}
            <div id={container.current} style={{display:state==="idle"?"block":"none"}} />
            {busy && <p role="status">Procesando, esperá un momento...</p>}
            {message && <p role="status" style={{fontSize:13,lineHeight:1.5}}>{message}</p>}
            {unresolved && state!=="review" && <button type="button" disabled={busy} onClick={checkStatus} style={{background:accent,color:"#fff",border:0,borderRadius:10,padding:"12px 16px",cursor:"pointer"}}>Consultar estado del pago</button>}
            {(state==="rejected" || state==="not_charged") && <button type="button" onClick={onClose} style={{background:accent,color:"#fff",border:0,borderRadius:10,padding:"12px 16px",cursor:"pointer"}}>Volver al checkout</button>}
            <p style={{fontSize:11,color:"var(--bf-text-muted, #6b7280)",marginTop:16}}>Pago procesado por Mercado Pago. Turnits no guarda el número de tarjeta ni el CVV.</p>
        </div>
    </OverlayFade>
}
