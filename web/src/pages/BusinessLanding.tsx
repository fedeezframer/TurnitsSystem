import { readableAccent } from "../shared/readable-accent"
import { PublicationDialog, usePublicationBlock, type Publication, type PublicationReview } from "../components/PublicationDialog"
import BusinessLocations, { BusinessLocationContent } from "../components/BusinessLocations"
import PublicOverlay from "../components/PublicOverlay"
import { PublicHeaderLogo } from "../components/PublicHeaderLogo"
import { MembershipCatalog, type Membership } from "./MembershipCatalog"
import { TemplateCatalogSection, TemplateMemberships, catalogPath, catalogOrder, type StoreCatalogItem } from "./StoreCatalogSections"
import BookingLogin, { readBookingToken } from "../components/BookingLogin"
import * as React from "react"
import { Link, useParams } from "react-router"
import AgendaClosed, { MissingPage } from "./AgendaClosed"
import { AnimatePresence, motion } from "framer-motion"
import { appConfig } from "../config"
import BrandPreloader from "../components/BrandPreloader"
import { SocialIcon } from "../components/SocialIcon"
import whatsappLogo from "../components/whatsapp-icon.svg"
import repeatBookingIcon from "../components/iconmind_save-for-later-outline-thin.svg"
import arrowUpRightIcon from "../components/bi_arrow-up-short.svg"
import { enlacesPublicos } from "../shared/socials.js"
import { bookingTheme, storeCopyColor, storeVariables, storeSectionOrder, type StoreTemplate, type StoreVariant } from "../shared/appearance.js"
import { promoAppliesOn, promoDaysLabel } from "../shared/promotions.js"
import "./BusinessLanding.css"
import "./StoreTemplates.css"
import "./StoreMinimals.css"
import "../shared/store-fonts.css"

// Página pública del negocio: turnits.com/{slug}
// Reúne lo que más impacta en la reserva (Offer por subasta, combos y
// promociones) con datos que el negocio ya configura desde el panel.

const money = (value: number) => `$${Number(value || 0).toLocaleString("es-AR")}`
const maskedIcon = (source: string): React.CSSProperties => ({ maskImage: `url("${source}")`, WebkitMaskImage: `url("${source}")` })
const reducedMotionQuery = "(prefers-reduced-motion: reduce)"
const subscribeToMotion = (notify: () => void) => {
  const preference = window.matchMedia(reducedMotionQuery)
  preference.addEventListener("change", notify)
  return () => preference.removeEventListener("change", notify)
}
const useReducedMotion = () => React.useSyncExternalStore(subscribeToMotion, () => window.matchMedia(reducedMotionQuery).matches, () => false)

interface Offer {
  id: string
  slug: string
  servicio_id: string
  equipo_id: string
  sucursal_id?: string
  nombre: string
  precio: number
  precio_original: number
  fecha: string
  hora: string
  cierre: string
  imagen?: string | null
}

interface Promo {
  id: string
  nombre: string
  tipo: "combo" | "descuento"
  servicio_id: string
  precio_original: number
  precio_final: number
  fecha_inicio: string
  fecha_fin: string
  dias_semana?: number[] | null
  hora_desde?: string | null
  hora_hasta?: string | null
  items?: { id: string; tipo: string; nombre: string; cantidad: number }[]
  imagenes?: { id: string; tipo: string; url: string }[]
}
interface PublicServiceCategory { id: string; titulo: string; descripcion: string }
interface Service { id: string; nombre: string; precio: number; duracion: number; descripcion?: string; imagen_url?: string | null; reservas_90d?: number; orden?: number; categoria?: PublicServiceCategory | null }
interface Member { id: string; nombre: string; apellido?: string; color?: string; foto_url?: string | null }
type Review = PublicationReview & { created_at?: string }
interface RepeatBooking { servicio_id: string; equipo_id: string | null; sucursal_id: string | null }
interface Branch { equipo_ids?: string[]; id: string; nombre: string; direccion: string; latitud?: number | null; longitud?: number | null }

function SlowHorizontalRail({ as: Element = "div", className, label, loop = false, fog = false, dragWithMouse = false, driftSpeed = .012, centerStart = false, children }: {
  as?: "div" | "nav"; className: string; label: string; loop?: boolean; fog?: boolean; dragWithMouse?: boolean; driftSpeed?: number; centerStart?: boolean; children: React.ReactNode
}) {
  const ref = React.useRef<HTMLElement | null>(null)
  const reduced = useReducedMotion()
  const [overflow, setOverflow] = React.useState(false)

  React.useEffect(() => {
    const node = ref.current
    if (!node) return
    const group = loop ? node.querySelector<HTMLElement>(".bl-work-group") : null
    const hoverPointer = window.matchMedia("(hover: hover)")
    let cycle = 0
    let frame = 0
    let visible = false
    let starting = true
    let held = false
    let resumeAt = 0
    let lastTime = 0
    let remainder = 0
    let direction = 1
    let written = node.scrollLeft
    let drag: { id: number; x: number; scale: number; moved: boolean } | null = null
    let suppressClick = false
    let clearClick = 0
    let settleBounds = 0

    const goTo = (left: number) => {
      node.scrollTo({ left, behavior: "instant" })
      written = node.scrollLeft
    }
    const measure = () => {
      setOverflow(node.scrollWidth > node.clientWidth + 2)
      cycle = group?.offsetWidth || 0
      const first = group?.firstElementChild as HTMLElement | null
      if (centerStart && group && first?.offsetWidth && node.clientWidth) {
        // In a view timeline, a photo exits at |progress| = 1. Start
        // bending its neighbor only after that exit, accounting for
        // the measured card spacing and the current rail width.
        const step = first.offsetWidth + (parseFloat(getComputedStyle(group).columnGap) || 0)
        const afterNeighborExit = 1 - 2 * step / (node.clientWidth + first.offsetWidth)
        node.style.setProperty("--thurn-arc-start", String(Math.min(.74, Math.max(.30, afterNeighborExit + .018))))
      } else {
        node.style.removeProperty("--thurn-arc-start")
      }
      if (starting && cycle) {
        // On a one-card-wide Thurn rail, expose both neighboring cards
        // immediately rather than beginning with the first photo cut off.
        const inset = centerStart && first && node.clientWidth < first.offsetWidth * 2
          ? Math.max(0, (node.clientWidth - first.offsetWidth) / 2) : 0
        goTo(cycle - inset)
        starting = false
      }
    }
    const pause = () => {
      resumeAt = performance.now() + 2600
      remainder = 0
      delete node.dataset.drifting
    }
    const startInteraction = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return
      held = true
      suppressClick = false
      pause()
      if (dragWithMouse && event.pointerType === "mouse" && node.scrollWidth > node.clientWidth + 2) {
        drag = { id: event.pointerId, x: event.clientX, scale: node.getBoundingClientRect().width / node.offsetWidth || 1, moved: false }
      }
    }
    const endInteraction = (event: PointerEvent) => {
      if (!event.isPrimary) return
      if (drag?.id === event.pointerId) {
        drag = null
        delete node.dataset.workDragging
        clearClick = window.setTimeout(() => { suppressClick = false }, 0)
      }
      if (!held) return
      held = false
      pause()
      scheduleBounds()
    }
    const bounds = () => {
      if (cycle && node.scrollLeft < cycle / 2) goTo(node.scrollLeft + cycle)
      else if (cycle && node.scrollLeft >= cycle * 1.5) goTo(node.scrollLeft - cycle)
    }
    const scheduleBounds = () => {
      if (!cycle) return
      window.clearTimeout(settleBounds)
      settleBounds = window.setTimeout(() => { if (!held) bounds() }, 150)
    }
    const dragRail = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId || !(event.buttons & 1)) return
      const delta = event.clientX - drag.x
      if (!drag.moved) {
        if (Math.abs(delta) < 6) return
        drag.moved = true
        suppressClick = true
        node.dataset.workDragging = ""
        node.setPointerCapture(event.pointerId)
      }
      event.preventDefault()
      drag.x = event.clientX
      goTo(node.scrollLeft - delta / drag.scale)
      bounds()
    }
    const preventDragClick = (event: MouseEvent) => {
      if (!suppressClick) return
      event.preventDefault()
      event.stopPropagation()
    }
    const preventNativeDrag = (event: DragEvent) => event.preventDefault()
    const onScroll = () => {
      if (Math.abs(node.scrollLeft - written) > 1) {
        pause()
        written = node.scrollLeft
        scheduleBounds()
      }
    }
    const tick = (now: number) => {
      frame = 0
      if (!visible || reduced) return
      const elapsed = lastTime ? Math.min(now - lastTime, 50) : 0
      lastTime = now
      const max = node.scrollWidth - node.clientWidth
      const canMove = max > 2 && !document.hidden && !held && now >= resumeAt &&
        !node.matches(":focus-within") && !(hoverPointer.matches && node.matches(":hover"))
      if (canMove) {
        remainder += elapsed * driftSpeed
        const pixels = Math.floor(remainder)
        if (pixels) {
          node.dataset.drifting = "true"
          remainder -= pixels
          goTo(node.scrollLeft + pixels * direction)
          bounds()
          if (!cycle && (node.scrollLeft >= max - 1 || node.scrollLeft < 1)) {
            direction = node.scrollLeft >= max - 1 ? -1 : 1
            resumeAt = now + 900
          }
        }
      } else {
        remainder = 0
      }
      frame = requestAnimationFrame(tick)
    }
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(node)
    if (group) resize.observe(group)
    const childrenChanged = new MutationObserver(measure)
    childrenChanged.observe(node, { childList: true })
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      cancelAnimationFrame(frame)
      lastTime = 0
      if (visible && !reduced) {
        resumeAt = performance.now() + 550
        frame = requestAnimationFrame(tick)
      }
    }, { threshold: .15 })
    observer.observe(node)
    node.addEventListener("scroll", onScroll)
    node.addEventListener("pointerdown", startInteraction)
    if (dragWithMouse) {
      node.addEventListener("pointermove", dragRail)
      node.addEventListener("click", preventDragClick, true)
      node.addEventListener("dragstart", preventNativeDrag)
    }
    node.addEventListener("wheel", pause, { passive: true })
    node.addEventListener("focusin", pause)
    window.addEventListener("pointerup", endInteraction)
    window.addEventListener("pointercancel", endInteraction)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      resize.disconnect()
      childrenChanged.disconnect()
      delete node.dataset.drifting
      delete node.dataset.workDragging
      node.style.removeProperty("--thurn-arc-start")
      window.clearTimeout(clearClick)
      window.clearTimeout(settleBounds)
      node.removeEventListener("scroll", onScroll)
      node.removeEventListener("pointerdown", startInteraction)
      node.removeEventListener("pointermove", dragRail)
      node.removeEventListener("click", preventDragClick, true)
      node.removeEventListener("dragstart", preventNativeDrag)
      node.removeEventListener("wheel", pause)
      node.removeEventListener("focusin", pause)
      window.removeEventListener("pointerup", endInteraction)
      window.removeEventListener("pointercancel", endInteraction)
    }
  }, [loop, reduced, dragWithMouse, driftSpeed, centerStart])

  const rail = <Element className={className} ref={node => { ref.current = node }} aria-label={label}
    role={Element === "div" ? "region" : undefined} tabIndex={overflow ? 0 : undefined} data-overflow={overflow || undefined}
    onKeyDown={event => {
      if (event.target !== event.currentTarget || !overflow) return
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault()
        event.currentTarget.scrollBy({ left: event.key === "ArrowLeft" ? -180 : 180, behavior: reduced ? "instant" : "smooth" })
      }
    }}>{children}</Element>
  return fog ? <div className="bl-minimals-rail-frame">{rail}</div> : rail
}

function LoopingWorkList({ children, count, thurn }: { children: (group: number, folded: boolean) => React.ReactNode; count: number; thurn: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [active, setActive] = React.useState(false)
  const reduced = useReducedMotion()
  const folded = thurn && active && !reduced && CSS.supports("animation-timeline", "view(inline)")
  React.useLayoutEffect(() => {
    const container = ref.current
    const group = container?.querySelector<HTMLElement>("[data-work-source]")
    if (!container || !group) return
    const measure = () => setActive(count > 1 && group.offsetWidth > container.clientWidth + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    observer.observe(group)
    return () => observer.disconnect()
  }, [count, active])
  React.useLayoutEffect(() => {
    const rail = ref.current?.querySelector<HTMLElement>(".bl-work-list")
    if (!folded || !rail) return
    let width = 0
    let pending = 0
    let cards: { node: HTMLElement; center: number; width: number }[] = []
    const paint = () => {
      pending = 0
      const scroll = rail.scrollLeft
      const center = width / 2
      for (const card of cards) {
        const inset = Math.min(card.width / 2, width * .21)
        const position = card.center - scroll
        const anchor = Math.max(inset, Math.min(position, width - inset))
        const distance = anchor - position
        const aperture = card.width * .52
        if (Math.abs(distance) >= aperture) {
          card.node.dataset.outsideTurn = ""
          continue
        }
        delete card.node.dataset.outsideTurn
        const side = (anchor - center) / (center - inset || 1)
        const bend = Math.sign(side) * Math.pow(Math.abs(side), 2)
        card.node.style.setProperty("--thurn-fold-progress", String(bend))
        card.node.style.setProperty("--thurn-edge-offset", `${distance}px`)
        card.node.style.setProperty("--thurn-edge-opacity", String(1 - Math.abs(distance) / aperture))
      }
    }
    const schedule = () => { if (!pending) pending = requestAnimationFrame(paint) }
    const measure = () => {
      width = rail.clientWidth
      cards = [...rail.querySelectorAll<HTMLElement>(".bl-work-folded")].map(node => ({
        node, center: node.offsetLeft + node.offsetWidth / 2, width: node.offsetWidth,
      }))
      schedule()
    }
    const size = new ResizeObserver(measure)
    size.observe(rail)
    const track = rail.querySelector(".bl-work-track")
    if (track) size.observe(track)
    const content = new MutationObserver(measure)
    content.observe(rail, { childList: true, subtree: true })
    rail.addEventListener("scroll", schedule, { passive: true })
    measure()
    return () => {
      size.disconnect()
      content.disconnect()
      rail.removeEventListener("scroll", schedule)
      cancelAnimationFrame(pending)
    }
  }, [folded])
  return <div ref={ref} className="bl-work-rail"><SlowHorizontalRail className="bl-work-list" label="Publicaciones" loop={active} dragWithMouse centerStart={folded} driftSpeed={folded ? .026 : undefined}>
    <div className={`bl-work-track${active ? "" : " is-static"}`}>
      {(active ? [0, 1, 2] : [1]).map(group => <div className="bl-work-group" key={group} data-work-source={group === 1 || undefined}>{children(group, folded)}</div>)}
    </div>
  </SlowHorizontalRail></div>
}

const THURN_STRIPS_PER_HALF = 8

function thurnPublicationStrips(url: string, imageStyle: React.CSSProperties, side: "left" | "right", depth = 0): React.ReactElement {
  const index = side === "left" ? THURN_STRIPS_PER_HALF - 1 - depth : THURN_STRIPS_PER_HALF + depth
  const style = { "--thurn-image-index": index, "--thurn-strip-depth": depth } as React.CSSProperties
  return <div className={`bl-thurn-strip bl-thurn-strip-${side}`} style={style} data-outer-edge={depth === THURN_STRIPS_PER_HALF - 1 || undefined}>
    <div className="bl-thurn-texture"><img src={url} alt="" style={imageStyle} loading="lazy" /></div>
    {depth + 1 < THURN_STRIPS_PER_HALF && thurnPublicationStrips(url, imageStyle, side, depth + 1)}
  </div>
}

function ThurnPublicationFaces({ url, imageStyle }: { url: string; imageStyle: React.CSSProperties }) {
  return <div className="bl-thurn-fold" aria-hidden="true" style={{ "--thurn-strip-count": 2 * THURN_STRIPS_PER_HALF } as React.CSSProperties}>
    {thurnPublicationStrips(url, imageStyle, "left")}
    {thurnPublicationStrips(url, imageStyle, "right")}
  </div>
}

// The interactive photo stays in its original square while the decorative
// strips bend around it. Keeping the fold outside the caption also makes the
// hit area independent of the 3D transform.
function ThurnWorkPhoto({ url, imageStyle, alt, duplicate, onOpen }: {
  url: string; imageStyle: React.CSSProperties; alt: string; duplicate: boolean; onOpen: () => void
}) {
  const [loadedUrl, setLoadedUrl] = React.useState<string | null>(null)
  const ready = loadedUrl === url
  return <div className="bl-thurn-media" data-fold-ready={ready || undefined}>
    {ready && <ThurnPublicationFaces url={url} imageStyle={imageStyle} />}
    <button type="button" className="bl-work-photo" tabIndex={duplicate ? -1 : undefined} aria-label="Abrir publicación" onClick={onOpen}>
      <img src={url} alt={alt} loading="lazy" style={imageStyle} onLoad={() => setLoadedUrl(url)} />
    </button>
  </div>
}

function MinimalsCover({ src }: { src: string }) {
  const slot = React.useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = React.useState(false)
  const [failed, setFailed] = React.useState(false)

  React.useLayoutEffect(() => {
    const frame = slot.current
    const hero = frame?.parentElement
    const copy = hero?.querySelector<HTMLElement>(".bl-minimals-hero-copy")
    if (!loaded || failed || !frame || !hero || !copy || !CSS.supports("animation-timeline", "view()")) return
    const measure = () => {
      frame.style.setProperty("--minimals-frame-top", `${frame.offsetTop}px`)
      frame.style.setProperty("--minimals-frame-side", `${frame.offsetLeft}px`)
      const centerOffset = Math.max(0, (hero.offsetHeight - copy.offsetHeight) / 2 - copy.offsetTop)
      copy.style.setProperty("--minimals-copy-center", `${centerOffset}px`)
      frame.dataset.coverReady = ""
    }
    const resize = new ResizeObserver(measure)
    measure()
    resize.observe(hero)
    resize.observe(frame)
    resize.observe(copy)
    return () => resize.disconnect()
  }, [loaded, failed])

  if (failed) return null
  return <div ref={slot} className="bl-minimals-cover" aria-hidden="true">
    <div className="bl-minimals-picture">
      <img src={src} alt="" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
    </div>
  </div>
}

function StoreServiceRail({ children }: { children: React.ReactNode }) {
  const cards = React.Children.toArray(children)
  const count = cards.length
  const [loop, setLoop] = React.useState(false)
  const edge = loop && count > 1 ? 2 : 0
  const rail = React.useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const [visible, setVisible] = React.useState(false)
  const pointer = React.useRef<{ id: number; x: number; left: number; dragging: boolean } | null>(null)
  const touching = React.useRef(false)
  const suppressClick = React.useRef(false)
  const settle = React.useRef(0)

  const getMetrics = React.useCallback(() => {
    const node = rail.current
    const first = node?.children[0] as HTMLElement | undefined
    if (!node || !first) return
    const second = node.children[1] as HTMLElement | undefined
    const step = second ? second.offsetLeft - first.offsetLeft : 1
    const start = first.offsetLeft + (first.offsetWidth - node.clientWidth) / 2
    return { node, step, start }
  }, [])

  const paint = React.useCallback(() => {
    const metrics = getMetrics()
    if (!metrics) return
    const { node, start, step } = metrics
    if (!step) return
    const position = (node.scrollLeft - start) / step
    Array.from(node.children).forEach((element, index) => {
      const side = edge ? Math.max(-2, Math.min(index - position, 2)) : 0
      const slide = element as HTMLElement
      slide.style.setProperty("--service-depth", String(Math.abs(side)))
      slide.style.setProperty("--service-side", String(side))
    })
  }, [edge, getMetrics])

  const goTo = React.useCallback((index: number, behavior: ScrollBehavior) => {
    const metrics = getMetrics()
    if (!metrics) return
    const last = count + edge * 2 - 1
    const next = Math.max(0, Math.min(index, last))
    metrics.node.scrollTo({ left: metrics.start + next * metrics.step, behavior })
    if (behavior === "instant") paint()
  }, [count, edge, getMetrics, paint])

  const move = React.useCallback((direction: number) => {
    const metrics = getMetrics()
    if (!metrics || !metrics.step || !edge) return
    const index = Math.round((metrics.node.scrollLeft - metrics.start) / metrics.step)
    goTo(index + direction, reduced ? "instant" : "smooth")
  }, [edge, getMetrics, goTo, reduced])

  const onScroll = () => {
    paint()
    window.clearTimeout(settle.current)
    if (!edge) return
    settle.current = window.setTimeout(() => {
      settle.current = 0
      if (pointer.current || touching.current) return
      const metrics = getMetrics()
      if (!metrics || !metrics.step) return
      const index = Math.round((metrics.node.scrollLeft - metrics.start) / metrics.step)
      if (index < edge || index >= edge + count) {
        goTo(edge + ((index - edge) % count + count) % count, "instant")
      }
    }, 160)
  }

  React.useLayoutEffect(() => {
    const node = rail.current
    if (!node) return
    goTo(edge, "instant")
    const measure = () => {
      const metrics = getMetrics()
      const first = node.firstElementChild as HTMLElement | null
      if (!metrics || !first) return
      setLoop(count > 1 && first.offsetWidth + metrics.step * (count - 1) > node.clientWidth + 1)
    }
    measure()
    const size = new ResizeObserver(measure)
    size.observe(node)
    if (node.firstElementChild) size.observe(node.firstElementChild)
    const visibility = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: .4 })
    visibility.observe(node)
    return () => {
      size.disconnect()
      visibility.disconnect()
      window.clearTimeout(settle.current)
      settle.current = 0
    }
  }, [count, edge, getMetrics, goTo])

  React.useEffect(() => {
    if (reduced || !edge || !visible) return
    const timer = window.setInterval(() => {
      const node = rail.current
      const hovering = window.matchMedia("(hover: hover)").matches && node?.matches(":hover")
      if (node && !document.hidden && !pointer.current && !touching.current && !settle.current &&
        !hovering && !node.matches(":focus-within")) move(1)
    }, 3000)
    return () => window.clearInterval(timer)
  }, [edge, move, reduced, visible])

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = pointer.current
    if (!state || state.id !== event.pointerId) return
    pointer.current = null
    if (!state.dragging) return
    delete event.currentTarget.dataset.dragging
    const metrics = getMetrics()
    if (metrics?.step) goTo(Math.round((metrics.node.scrollLeft - metrics.start) / metrics.step), reduced ? "instant" : "smooth")
    window.setTimeout(() => { suppressClick.current = false }, 0)
  }

  return <div className="bl-service-rail-wrap">
    <div className="bl-service-rail" ref={rail} onScroll={onScroll} tabIndex={edge ? 0 : undefined} data-loop={edge ? "true" : undefined}
      role="region" aria-label="Carrusel de servicios"
      onTouchStart={() => { touching.current = true }}
      onTouchEnd={() => { touching.current = false; onScroll() }}
      onTouchCancel={() => { touching.current = false; onScroll() }}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault()
          move(event.key === "ArrowLeft" ? -1 : 1)
        }
      }}
      onPointerDown={event => {
        if (!edge || event.pointerType !== "mouse" || event.button !== 0) return
        pointer.current = { id: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, dragging: false }
      }}
      onPointerMove={event => {
        const state = pointer.current
        if (!state || state.id !== event.pointerId || !event.buttons) return
        const delta = event.clientX - state.x
        if (!state.dragging && Math.abs(delta) < 6) return
        const node = event.currentTarget
        if (!state.dragging) {
          state.dragging = true
          suppressClick.current = true
          node.dataset.dragging = "true"
          node.setPointerCapture(event.pointerId)
        }
        const scale = node.getBoundingClientRect().width / node.offsetWidth || 1
        node.scrollLeft = state.left - delta / scale
      }}
      onPointerUp={finishDrag} onPointerCancel={finishDrag} onPointerLeave={event => {
        if (!pointer.current?.dragging) finishDrag(event)
      }}
      onDragStart={event => event.preventDefault()}
      onClickCapture={event => {
        if (!suppressClick.current) return
        event.preventDefault()
        event.stopPropagation()
      }}>
      {Array.from({ length: count + edge * 2 }, (_, index) => {
        const copy = index < edge || index >= count + edge
        const card = cards[((index - edge) % count + count) % count]
        return <div className="bl-service-slide" key={index} aria-hidden={copy || undefined}
          ref={element => { element?.toggleAttribute("inert", copy) }}>{card}</div>
      })}
    </div>
  </div>
}


function StaticServiceList({ children }: { children: React.ReactNode }) {
  return <div className="bl-service-list">{children}</div>
}

async function getJson(path: string, signal?: AbortSignal) {
  const response = await fetch(`${appConfig.apiUrl}${path}`, { signal, cache: "no-store" })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.success) throw new Error(data?.error || "No disponible")
  return data
}

function countdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(Math.floor(total / 3600))}h ${pad(Math.floor((total % 3600) / 60))}m ${pad(total % 60)}s`
}
function offerLink(slug: string, offer: Offer) {
  const params = new URLSearchParams({
    servicio_id: offer.servicio_id,
    equipo_id: offer.equipo_id,
    fecha: offer.fecha,
    hora: offer.hora,
    browse_offer_id: offer.id,
    ...(offer.sucursal_id ? { sucursal_id: offer.sucursal_id } : {}),
  })
  return `/agenda/${encodeURIComponent(slug)}?${params}`
}

// Keep the cover pinned only when it fits the current scroll viewport.
// In the scaled Studio preview the viewport lives outside the storefront.
function ThurnContent({ children }: React.PropsWithChildren) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const content = ref.current
    const hero = content?.parentElement?.querySelector<HTMLElement>(":scope > .bl-hero")
    const viewport = content?.closest<HTMLElement>(".studio-viewport")
    if (!hero) return
    const measure = () => {
      const scale = hero.getBoundingClientRect().width / hero.offsetWidth || 1
      const viewportHeight = (viewport?.clientHeight ?? document.documentElement.clientHeight) / scale
      // On a short screen or with long copy, let the bottom of the hero
      // enter view before pinning it so no controls become unreachable.
      hero.style.setProperty("--thurn-hero-top", `${Math.min(0, viewportHeight - hero.offsetHeight)}px`)
    }
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(hero)
    if (viewport) resize.observe(viewport)
    window.addEventListener("resize", measure)
    return () => {
      resize.disconnect()
      window.removeEventListener("resize", measure)
      hero.style.removeProperty("--thurn-hero-top")
    }
  }, [])
  return <div ref={ref} className="bl-thurn-content">{children}</div>
}

// Render actual DOM order so scrolling, keyboard navigation, Studio and
// accessibility follow the same variant rather than just CSS flex ordering.
function StorefrontBody({ children, template, variant }: React.PropsWithChildren<{template:StoreTemplate; variant:StoreVariant}>) {
  if (template !== "catalogo" && template !== "minimals") return <>{children}</>
  const order = storeSectionOrder(variant)
  const ranks = new Map<string, number>(order.map((key, index) => [key, index]))
  const sections: React.ReactNode[] = []
  React.Children.forEach(children, child => {
    if (React.isValidElement(child)) sections.push(child)
  })
  const rank = (child:React.ReactNode) => React.isValidElement(child) && child.key !== null
    ? ranks.get(String(child.key)) ?? order.indexOf("reviews") : order.indexOf("reviews")
  sections.sort((a,b)=>rank(a)-rank(b))
  return template === "catalogo" ? <ThurnContent>{sections}</ThurnContent> : <>{sections}</>
}

export default function BusinessLanding({ preview }: {
  preview?: { slug: string; theme: NonNullable<Parameters<typeof bookingTheme>[0]>; onFieldSelect: (field: string) => void }
} = {}) {
  const params = useParams()
  const slug = (preview?.slug || params.slug || "").trim().toLowerCase()
  const isPreview = !!preview
  const [state, setState] = React.useState<"loading" | "ready" | "missing" | "paused">("loading")
  const [negocio, setNegocio] = React.useState<any>(null)
  const [perfil, setPerfil] = React.useState<any>(null)
  const [reviews, setReviews] = React.useState({ promedio: 0, cantidad: 0 })
  const [selectedPublication, setSelectedPublication] = React.useState<{ slug: string; item: Publication } | null>(null)
  const { blocked: publicationsBlocked, setBlocked: setPublicationsBlocked } = usePublicationBlock(slug)
  const [reviewItems, setReviewItems] = React.useState<Review[]>([])
  const [memberships, setMemberships] = React.useState<Membership[]>([])
  const [products, setProducts] = React.useState<StoreCatalogItem[]>([])
  const [productPurchase, setProductPurchase] = React.useState(false)
  const [promos, setPromos] = React.useState<Promo[]>([])
  React.useEffect(() => {
    if (!isPreview && memberships.length && window.location.hash === "#bl-memberships") {
      document.getElementById("bl-memberships")?.scrollIntoView()
    }
  }, [memberships.length, isPreview])
  const [services, setServices] = React.useState<Service[]>([])
  const [memberServiceIds, setMemberServiceIds] = React.useState<Record<string, string[]>>({})
  const [members, setMembers] = React.useState<Member[]>([])
  const [branches, setBranches] = React.useState<Branch[]>([])
  const [bookingToken, setBookingToken] = React.useState(readBookingToken)
  const [repeatBooking, setRepeatBooking] = React.useState<{slug: string; turno: RepeatBooking} | null>(null)
  React.useEffect(() => {
    setRepeatBooking(null)
    if (isPreview || !slug || !bookingToken) return
    const controller = new AbortController()
    fetch(`${appConfig.apiUrl}/browse/mi-cuenta/repetir?slug=${encodeURIComponent(slug)}`, {
      headers: { Authorization: `Bearer ${bookingToken}` }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return
      const data = await response.json()
      if (!controller.signal.aborted && readBookingToken() === bookingToken && data.success && data.turno) {
        setRepeatBooking({ slug, turno: data.turno })
      }
    }).catch(() => {})
    return () => controller.abort()
  }, [bookingToken, slug, isPreview])
  const [locationsOpen, setLocationsOpen] = React.useState(false)
  const [availability, setAvailability] = React.useState<Record<string, { date: string; time: string } | null>>({})
  const [todaySlots, setTodaySlots] = React.useState<number | null>(null)
  const [offers, setOffers] = React.useState<Offer[]>([])
  const [offerIndex, setOfferIndex] = React.useState(0)
  const reduceMotion = useReducedMotion()
  const pageRef = React.useRef<HTMLElement>(null)
  const [infoOpen, setInfoOpen] = React.useState(false)
  const scrollToSection = (event: React.MouseEvent<HTMLElement>) => {
    if (isPreview) return
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]')
    if (!link || !event.currentTarget.contains(link)) return
    const target = document.getElementById(link.hash.slice(1))
    if (!target) return
    event.preventDefault()
    window.history.pushState(null, "", link.hash)
    const headerHeight = event.currentTarget.querySelector("header")?.getBoundingClientRect().height ?? 0
    const scrollMargin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0
    const offset = Math.max(headerHeight + 16, scrollMargin)
    window.scrollTo({ top: window.scrollY + target.getBoundingClientRect().top - offset, behavior: reduceMotion ? "instant" : "smooth" })
  }
  const [offerPaused, setOfferPaused] = React.useState(false)
  const [offset, setOffset] = React.useState(0)
  const [now, setNow] = React.useState(() => Date.now())
  const [logoFailed, setLogoFailed] = React.useState(false)
  const [bannerFailed, setBannerFailed] = React.useState(false)
  const [shareStatus, setShareStatus] = React.useState("")
  const [headlineIndex, setHeadlineIndex] = React.useState(0)

  React.useEffect(() => {
    if (!slug) return
    const controller = new AbortController()
    setState("loading"); setNegocio(null); setPerfil(null); setPromos([]); setMemberships([]); setProducts([]); setProductPurchase(false); setOffers([]); setLogoFailed(false); setBannerFailed(false); setServices([]); setMemberServiceIds({}); setMembers([]); setBranches([]); setLocationsOpen(false); setInfoOpen(false); setReviewItems([]); setAvailability({}); setTodaySlots(null)
    const s = encodeURIComponent(slug)
    getJson(`/negocio/${s}`, controller.signal).then(data => {
      if (controller.signal.aborted) return
      if (!data.negocio) return setState("missing")
      if (data.suspendido) return setState("paused")
      setNegocio(data.negocio)
      setState("ready")
    }).catch(() => { if (!controller.signal.aborted) setState("missing") })
    const update = (path: string, apply: (data: any) => void) => {
      getJson(path, controller.signal).then(data => { if (!controller.signal.aborted) apply(data) }).catch(() => {})
    }
    update(`/perfil/${s}`, data => setPerfil(data.perfil))
    update(`/perfil/${s}/resenas`, data => { setReviews({ promedio: data.promedio || 0, cantidad: data.cantidad || 0 }); setReviewItems(data.resenas || []) })
    update(`/membresias/${s}`, data => setMemberships(data.membresias || []))
    update(`/productos/${s}`, data => { setProducts((data.productos || []).sort(catalogOrder)); setProductPurchase(data.compra_habilitada === true) })
    update(`/promociones/${s}`, data => setPromos(data.promociones || []))
    update(`/sucursales/${s}`, data => setBranches(data.sucursales || []))
    const teamRequest = getJson(`/equipo/${s}`, controller.signal).catch(() => ({ equipo: [] }))
    teamRequest.then(data => { if (!controller.signal.aborted) setMembers(data.equipo || []) })
    const showServices = (list: Service[]) => setServices([...new Map(list.map(service => [service.id, service])).values()].sort((a, b) =>
        Number(b.reservas_90d || 0) - Number(a.reservas_90d || 0) ||
        Number(a.orden || 0) - Number(b.orden || 0) ||
        a.nombre.localeCompare(b.nombre, "es"),
      ))
    const servicesRequest = getJson(`/servicios/${s}`, controller.signal).catch(() => ({ servicios: [] }))
    servicesRequest.then(data => { if (!controller.signal.aborted) showServices(data.servicios || []) })
    Promise.all([servicesRequest, teamRequest]).then(async ([srv, team]) => {
      if (controller.signal.aborted) return
      const memberList: Member[] = team.equipo || []
      const base: Service[] = srv.servicios || []
      const byMember = await Promise.all(memberList.map(member => getJson(`/servicios/${s}?equipo_id=${encodeURIComponent(member.id)}`, controller.signal).catch(() => ({ servicios: [] }))))
      if (controller.signal.aborted) return
      setMemberServiceIds(Object.fromEntries(memberList.map((member, index) => [
        member.id, (byMember[index].servicios || []).map((service: Service) => service.id),
      ])))
      showServices([...base, ...byMember.flatMap(data => data.servicios || [])])
    })
    return () => controller.abort()
  }, [slug])

  const repeat = repeatBooking?.slug === slug ? repeatBooking.turno : null
  const repeatBranch = repeat && branches.find(branch => branch.id === (repeat.sucursal_id || "principal"))
  const repeatMember = repeat && members.find(member => member.id === repeat.equipo_id)
  const repeatLink = repeat && services.some(service => service.id === repeat.servicio_id) &&
    (repeatMember || (!repeat.equipo_id && !members.length)) && (repeatBranch || (!branches.length && !repeat.sucursal_id)) &&
    (!repeatBranch || !repeatMember || repeatBranch.equipo_ids?.includes(repeatMember.id)) &&
    (!repeatMember || memberServiceIds[repeatMember.id]?.includes(repeat.servicio_id))
    ? `/agenda/${encodeURIComponent(slug)}?${new URLSearchParams({
        servicio_id: repeat.servicio_id, repetir: "1",
        ...(repeatBranch ? { sucursal_id: repeatBranch.id } : {}),
        ...(repeatMember ? { equipo_id: repeatMember.id } : {}),
      })}` : ""
  const hasServices = services.length > 0
  React.useEffect(() => {
    if (state !== "ready" || !members.length || !hasServices) return
    const controller = new AbortController()
    const formatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" })
    const firstDate = new Date(`${formatter.format(new Date())}T12:00:00Z`)
    const dates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(firstDate); d.setUTCDate(d.getUTCDate() + i)
      return formatter.format(d)
    })
    const checkedMembers = members.slice(0, 6)
    Promise.all(checkedMembers.map(async member => {
      try {
        const data = await getJson(`/slots-disponibles/${encodeURIComponent(slug)}?fecha=${dates[0]}&equipo_id=${encodeURIComponent(member.id)}`, controller.signal)
        const open = (data.slots || []).filter((item: any) => !item.lleno)
        return { id: member.id, next: open[0] ? { date: dates[0], time: String(open[0].hora).slice(0, 5) } : null, todayCount: open.length }
      } catch { return { id: member.id, next: null, todayCount: null } }
    })).then(async todayRows => {
      if (controller.signal.aborted) return
      setTodaySlots(todayRows.some(row => row.todayCount !== null) ? todayRows.reduce((total, row) => total + (row.todayCount || 0), 0) : null)
      setAvailability(Object.fromEntries(todayRows.map(row => [row.id, row.next])))
      const futureRows = await Promise.all(todayRows.filter(row => !row.next).map(async row => {
        for (const date of dates.slice(1)) {
        try {
          const data = await getJson(`/slots-disponibles/${encodeURIComponent(slug)}?fecha=${date}&equipo_id=${encodeURIComponent(row.id)}`, controller.signal)
          const open = (data.slots || []).filter((item: any) => !item.lleno)
          if (open[0]) return { id: row.id, next: { date, time: String(open[0].hora).slice(0, 5) } }
        } catch { if (controller.signal.aborted) break }
        }
        return { id: row.id, next: null }
      }))
      if (!controller.signal.aborted) setAvailability(Object.fromEntries([...todayRows.filter(row => row.next), ...futureRows].map(row => [row.id, row.next])))
    })
    return () => controller.abort()
  }, [state, slug, members, hasServices])

  const loadOffers = React.useCallback(() => {
    if (!slug) return
    getJson(`/browse/ofertas?slug=${encodeURIComponent(slug)}`)
      .then(data => {
        setOffset(Date.parse(data.server_time) - Date.now() || 0)
        // Defensa extra: si la API todavía no soporta ?slug=, nunca mostrar ofertas de otros negocios.
        const popularity = new Map(services.map(service => [service.id, Number(service.reservas_90d || 0)]))
        setOffers((data.ofertas || []).filter((o: Offer) => o.slug === slug).sort((a: Offer, b: Offer) =>
          Date.parse(a.cierre) - Date.parse(b.cierre) ||
          (popularity.get(b.servicio_id) || 0) - (popularity.get(a.servicio_id) || 0) ||
          a.nombre.localeCompare(b.nombre, "es"),
        ))
      })
      .catch(() => setOffers([]))
  }, [slug, services])
  React.useEffect(() => {
    // Pagar una Offer requiere cuenta de cliente: sólo se muestra si esa experiencia está habilitada.
    if (state !== "ready" || !appConfig.customerExperienceEnabled) return
    loadOffers()
    const refresh = window.setInterval(loadOffers, 60000)
    return () => window.clearInterval(refresh)
  }, [state, loadOffers])
  React.useEffect(() => {
    if (!offers.length && !members.length && !promos.length) return
    const tick = window.setInterval(() => setNow(Date.now()), offers.length ? 1000 : 60000)
    return () => window.clearInterval(tick)
  }, [offers.length, members.length, promos.length])

  const title = perfil?.nombre || negocio?.business_name
  React.useEffect(() => {
    if (!title) return
    const previous = document.title
    document.title = `${title} | Turnits`
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const previousDescription = description?.content
    if (description) description.content = (perfil?.descripcion || `Reservá tu turno en ${title} desde Turnits.`).slice(0, 160)
    return () => { document.title = previous; if (description && previousDescription) description.content = previousDescription }
  }, [title, perfil?.descripcion])

  const serverNow = now + offset
  const liveOffers = offers.filter(o => Date.parse(o.cierre) > serverNow)
  const todayISO = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date())
  const timeToday = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date())
  const promoToday = (promo: Promo) => promoAppliesOn(promo, todayISO) && (!promo.hora_hasta || promo.hora_hasta > timeToday)
  const headlines = [
    ...(todaySlots != null && todaySlots > 0 ? [{ text: `${todaySlots} ${todaySlots === 1 ? "horario libre" : "horarios libres"} hoy`, action: "Reservar ahora", href: `/agenda/${encodeURIComponent(slug)}` }] : []),
    ...(promos.some(promoToday) ? [{ text: "Hoy hay promociones para vos", action: "Ver promos", href: "#bl-promos" }] : []),
    ...(liveOffers.some(offer => offer.fecha === todayISO) ? [{ text: "Ofertas de último momento para hoy", action: "Ver ofertas", href: "#bl-offers" }] : []),
  ]
  if (!headlines.length) headlines.push({ text: "Elegí tu próximo turno en minutos", action: "Reservar ahora", href: `/agenda/${encodeURIComponent(slug)}` })
  React.useEffect(() => {
    if (headlines.length < 2 || reduceMotion) return
    const timer = window.setInterval(() => setHeadlineIndex(index => (index + 1) % headlines.length), 6000)
    return () => window.clearInterval(timer)
  }, [headlines.length, reduceMotion])
  const headline = headlines[headlineIndex % headlines.length]
  React.useEffect(() => {
    if (offerIndex >= liveOffers.length) setOfferIndex(0)
  }, [liveOffers.length, offerIndex])
  React.useEffect(() => {
    if (liveOffers.length < 2 || offerPaused || reduceMotion) return
    const timer = window.setInterval(() => setOfferIndex(index => (index + 1) % liveOffers.length), 7000)
    return () => window.clearInterval(timer)
  }, [liveOffers.length, offerPaused, offerIndex, reduceMotion])
  React.useEffect(() => {
    if (offers.length && offers.some(o => Date.parse(o.cierre) <= serverNow)) loadOffers()
  }, [serverNow > 0 && offers.some(o => Date.parse(o.cierre) <= serverNow), loadOffers])

  if (!slug || state === "missing") return isPreview ? <p role="status">No se encontró la tienda.</p> : <MissingPage />
  if (state === "paused") return isPreview ? <p role="status">La tienda está pausada.</p> : <AgendaClosed />
  if (state === "loading") return isPreview ? <p role="status">Cargando tienda…</p> : <BrandPreloader />

  const appearance = bookingTheme(preview?.theme || negocio?.tema, isPreview || negocio?.plan !== "gratis")
  const content = appearance.contenido_tienda
  const color = appearance.acento
  const storeTemplate = appearance.plantilla_tienda
  const isMinimals = storeTemplate === "minimals"
  const hasStorefront = storeTemplate === "catalogo" || isMinimals
  const categories = new Map<string, { category: PublicServiceCategory; services: Service[] }>()
  for (const service of services) {
    if (!service.categoria) continue
    const group = categories.get(service.categoria.id)
    if (group) group.services.push(service)
    else categories.set(service.categoria.id, { category: service.categoria, services: [service] })
  }
  const featuredServices = services.filter(service => Number(service.reservas_90d) > 0).slice(0,5)
  const allServices = [...services].sort(catalogOrder)
  const displayedServices = hasStorefront ? featuredServices : allServices
  const storeStyle = storeVariables(appearance.variante_tienda, appearance)
  const style = { "--bl-color": color, "--bl-ink": readableAccent(color), ...storeStyle,
    ...(storeTemplate === "original" ? {} : { "--bl-color": "var(--store-accent)", "--bl-ink": "var(--store-accent)" })
  } as React.CSSProperties
  const name = title || "Negocio"
  const enc = encodeURIComponent(slug)
  const logo = !logoFailed && (perfil?.foto_perfil_url || negocio?.logo_url)
  const banner = !bannerFailed && perfil?.banner_url
  const tagline = (perfil?.descripcion || perfil?.categoria || "").trim()
  const branchAddress = String(branches[0]?.direccion || "").trim()
  const locality = [perfil?.ciudad, perfil?.provincia].filter(Boolean).join(", ")
  const address = [branchAddress || perfil?.direccion, locality && (!branchAddress || !perfil?.ciudad || !branchAddress.toLocaleLowerCase("es-AR").includes(String(perfil.ciudad).toLocaleLowerCase("es-AR"))) ? locality : ""].filter(Boolean)
  const socials = perfil ? enlacesPublicos(perfil) : []
  const works = publicationsBlocked ? [] : (Array.isArray(perfil?.fotos) ? perfil.fotos : []).filter((url: unknown): url is string => typeof url === "string" && !!url).map((url: string) => ({ url, post: perfil?.publicaciones?.[url], description: perfil?.publicaciones?.[url]?.descripcion || perfil?.titulos_fotos?.[url] || "" }))
  const serviceImage = (service: Service) => content.servicios?.[service.id]?.imagen || service.imagen_url || service.descripcion?.match(/^\[img:(.*?)\]/s)?.[1] || works.find(work => work.post?.servicio_id === service.id)?.url
  const serviceTitle = (service: Service) => content.servicios?.[service.id]?.titulo || service.nombre
  const heroImage = content.portada_imagen || banner || works[0]?.url || services.map(serviceImage).find(Boolean)
  const heroTitle = content.portada_titulo || (tagline && tagline.length <= 85 ? tagline : name)
  const heroSubtitle = content.portada_texto || (isMinimals && tagline !== heroTitle ? tagline : "") || (perfil?.categoria && heroTitle !== perfil.categoria ? perfil.categoria : "")
  const titleColor = storeCopyColor(appearance, "portada_titulo")
  const subtitleColor = storeCopyColor(appearance, "portada_texto")
  const heroColors = isMinimals ? {
    "--minimals-title": titleColor,
    "--minimals-subtitle": subtitleColor,
    "--minimals-title-on-photo": storeCopyColor({ ...appearance, plantilla_tienda: "catalogo" }, "portada_titulo"),
    "--minimals-subtitle-on-photo": storeCopyColor({ ...appearance, plantilla_tienda: "catalogo" }, "portada_texto"),
  } as React.CSSProperties : undefined
  const heroHeading = <h1 style={{ color: titleColor }} className={name.length > 22 ? "bl-name-long bl-name-extra-long" : name.length > 15 ? "bl-name-long" : undefined}>{hasStorefront ? heroTitle : content.portada_titulo || name}</h1>
  const heroActions = <div className="bl-store-hero-actions">
    <button type="button" aria-haspopup="dialog" aria-expanded={infoOpen} onClick={() => setInfoOpen(true)}>Ver información</button>
    <Link to={`/agenda/${enc}`}>Reservar</Link>
  </div>
  const heroDescription = heroSubtitle && <p className="bl-tagline" style={{ color: subtitleColor }}>{heroSubtitle}</p>
  const rankedMembers = [...members].sort((a, b) => {
    const left = availability[a.id], right = availability[b.id]
    return (left ? `${left.date}T${left.time}` : "9999").localeCompare(right ? `${right.date}T${right.time}` : "9999")
  })
  const rankedPromos = promos.filter(p => {
    for (let offset = 0; offset <= 30; offset++) {
      const date = new Date(`${todayISO}T12:00:00Z`)
      date.setUTCDate(date.getUTCDate() + offset)
      const candidate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(date)
      if (promoAppliesOn(p, candidate)) return true
    }
    return false
  }).sort((a, b) => Number(promoToday(b)) - Number(promoToday(a)) || ((b.precio_original - b.precio_final) / Math.max(b.precio_original, 1)) - ((a.precio_original - a.precio_final) / Math.max(a.precio_original, 1)))
  const discountForService = (service: Service) => rankedPromos
    .filter(p => p.tipo === "descuento" && p.servicio_id === service.id && p.items?.length === 1 && p.items[0].tipo === "servicio" && p.items[0].cantidad === 1 && p.precio_final < p.precio_original)
    .sort((a, b) => a.precio_final - b.precio_final)[0]
  const sharePage = async () => {
    const url = `${appConfig.siteUrl}/${enc}`
    try {
      if (navigator.share) await navigator.share({ title: name, url })
      else { await navigator.clipboard.writeText(url); setShareStatus("Enlace copiado") }
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") setShareStatus("No pudimos copiar el enlace")
    }
  }
  const whatsappLink = socials.find((red: any) => red.key === "whatsapp")?.url || (perfil?.telefono_publico ? `https://wa.me/${String(perfil.telefono_publico).replace(/\D/g, "")}` : "")
  const infoBranches = branches.length ? branches : address.length || perfil?.latitud != null
    ? [{ id: "principal", nombre: name, direccion: address.join(", "), latitud: perfil?.latitud, longitud: perfil?.longitud }]
    : []
  const timeUntil = (date: string, time: string) => {
    const target = Date.parse(`${date}T${time}:00-03:00`)
    const minutes = Math.max(0, Math.ceil((target - now) / 60000))
    if (minutes === 0) return "ahora"
    if (minutes < 60) return `en ${minutes} min`
    if (minutes < 1440) return `en ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`
    const days = Math.floor(minutes / 1440)
    const hours = Math.floor((minutes % 1440) / 60)
    return `en ${days} ${days === 1 ? "día" : "días"}${hours ? ` y ${hours} h` : ""}`
  }
  const offerDateLabel = (date: string) => {
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date())
    if (date === today) return "HOY"
    const tomorrowDate = new Date(`${today}T12:00:00Z`)
    tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1)
    if (date === tomorrowDate.toISOString().slice(0, 10)) return "MAÑANA"
    return new Date(`${date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
      weekday: "short", day: "numeric", month: "short", timeZone: "America/Argentina/Buenos_Aires",
    }).replaceAll(".", "").toLocaleUpperCase("es-AR")
  }

  const promoCard = (p: Promo) => {
    const isToday = promoToday(p)
    const productImages = p.imagenes?.filter(image => image.tipo === "producto").slice(0, 2) || []
    const service = services.find(item => item.id === p.servicio_id)
    const cover = p.imagenes?.find(image => image.tipo !== "producto")?.url ||
      (service && serviceImage(service)) || p.imagenes?.[0]?.url
    const serviceQuantity = p.items?.filter(item => item.tipo === "servicio")
      .reduce((total, item) => total + Math.max(0, Number(item.cantidad) || 0), 0) || 0
    return (
      <Link key={p.id} className={`bl-promo${isToday ? " bl-promo-today" : ""}`} to={`/agenda/${enc}?${new URLSearchParams({ servicio_id: p.servicio_id, promo_id: p.id })}`}>
        <div className="bl-promo-img">
          {cover && <img src={cover} alt="" loading="lazy" />}
          {isToday && !hasStorefront && <span className="bl-promo-today-badge">Disponible hoy</span>}
          {productImages.length > 0 && <span className="bl-promo-products">{productImages.map(image => <img key={image.id} src={image.url} alt="" loading="lazy" />)}</span>}
          {!hasStorefront && p.dias_semana?.length ? <small>SOLO {promoDaysLabel(p.dias_semana).toLocaleUpperCase("es-AR")}</small> : null}
          {serviceQuantity > 1 && <span className="bl-promo-quantity" aria-label={`${serviceQuantity} servicios incluidos`}>x{serviceQuantity}</span>}
        </div>
        <div className="bl-promo-body">
          {hasStorefront && p.precio_original > p.precio_final && <span className="bl-promo-discount">
            {Math.round((1 - p.precio_final / p.precio_original) * 100)}% OFF
          </span>}
          <strong>{p.nombre}</strong>
          {hasStorefront && !!p.items?.length && <ul className="bl-promo-items">
            {p.items.map((item, index) => <li key={index}>{item.nombre}{item.cantidad > 1 ? " ×" + item.cantidad : ""}</li>)}
          </ul>}
          {hasStorefront && !isToday && !!p.dias_semana?.length && <span className="bl-promo-hours">Días: {promoDaysLabel(p.dias_semana)}</span>}
          {p.hora_desde && p.hora_hasta && <span className="bl-promo-hours">De {p.hora_desde} a {p.hora_hasta}</span>}
          <span className="bl-promo-price"><b>{money(p.precio_final)}</b>{p.precio_original > p.precio_final && <s>{money(p.precio_original)}</s>}</span>
          <span className="bl-promo-cta">{hasStorefront ? "Reservar promo" : "Reservar"}</span>
        </div>
      </Link>
    )
  }

  const availabilitySection = members.length > 0 && services.length > 0 && <section key="availability" data-studio-field="disponibilidad_titulo" className="bl-section bl-availability"><div className="bl-section-heading"><div><h2 style={{ color: storeCopyColor(appearance, "disponibilidad_titulo") }}>{content.disponibilidad_titulo || (hasStorefront ? "Nuestra disponibilidad" : "Tu próximo turno, más cerca")}</h2><p>{hasStorefront ? "El próximo turno es tuyo" : "Una vista rápida de los horarios de nuestro equipo."}</p></div><Link to={`/agenda/${enc}`}>Ver agenda</Link></div><div className="bl-list">{rankedMembers.slice(0, 6).map((member) => {
          const next = availability[member.id], initials = `${member.nombre?.[0] || ""}${member.apellido?.[0] || ""}`.toUpperCase()
          const memberColor = /^#[0-9a-f]{6}$/i.test(member.color || "") ? member.color : color
          return <Link className="bl-member" key={member.id} to={`/agenda/${enc}?${new URLSearchParams({ equipo_id: member.id, proximo_turno: "1" })}`}>
            <span className="bl-avatar" style={{ "--member-color": memberColor } as React.CSSProperties}>{member.foto_url ? <img src={member.foto_url} alt="" /> : initials || member.nombre?.[0]}</span>
            <span className="bl-member-copy"><strong>{member.nombre} {member.apellido}</strong><small>{next ? <>Disponible <b>{timeUntil(next.date, next.time)}</b></> : "Ver disponibilidad"}</small><span className="bl-member-next">Agendar próximo turno</span></span>
            <span className="bl-member-arrow" aria-hidden="true"><i className="bl-mask-icon" style={maskedIcon(arrowUpRightIcon)} /></span>
          </Link>
        })}</div></section>

  const promotionsSection = rankedPromos.length > 0 && <section key="promotions" data-studio-field="promos_titulo" id="bl-promos" className="bl-section bl-promotions"><div className="bl-section-heading"><div><h2 style={{ color: storeCopyColor(appearance, "promos_titulo") }}>{content.promos_titulo || (hasStorefront ? (rankedPromos.every(promoToday) ? "Promoción de hoy" : "Promociones disponibles") : "Más para vos, por menos")}</h2><p>{hasStorefront ? "Aprovechá estos beneficios" : "Combos y beneficios para tu próxima visita."}</p></div></div><div className="bl-promo-grid">{rankedPromos.map(promoCard)}</div></section>

  const showReviews = reviews.cantidad >= 3 && reviewItems.length > 0
  const sectionLinks = ([
    ["bl-services", "Servicios", services.length > 0, "services"],
    ["bl-products", "Productos", products.length > 0, "products"],
    ["bl-works", "Trabajos", works.length > 0, "works"],
    ["bl-memberships", "Suscripciones", memberships.length > 0, "memberships"],
    ["bl-promos", "Promociones", rankedPromos.length > 0, "promotions"],
    ["bl-reviews", "Reseñas", showReviews, "reviews"],
    ["bl-offers", "Ofertas", hasStorefront && liveOffers.length > 0, "offers"],
    ["bl-categories", "Categorías", hasStorefront && categories.size > 0, "categories"],
  ] as const).filter(([, , visible]) => visible)
  if (hasStorefront) {
    const order = storeSectionOrder(appearance.variante_tienda)
    sectionLinks.sort((a,b) => order.indexOf(a[3]) - order.indexOf(b[3]))
  }

  return (
    <main ref={pageRef} className={`bl-page store-font-${appearance.fuente_tienda}${isPreview ? " bl-preview" : ""}${storeTemplate === "original" ? "" : ` bl-store bl-store-${isMinimals ? "catalogo bl-store-minimals" : storeTemplate} bl-layout-${appearance.variante_tienda}`}`} style={style}
      onClickCapture={event => {
        if (!preview) return
        const target = event.target as HTMLElement
        if (target.closest(".bl-offer-controls")) return
        const field = target.closest<HTMLElement>("[data-studio-field]")?.dataset.studioField
        const link = target.closest<HTMLAnchorElement>("a")
        if (field) preview.onFieldSelect(field)
        if (link || target.closest("button")) {
          event.preventDefault(); event.stopPropagation()
          const href = link?.getAttribute("href")
          if (href?.startsWith("#")) {
            const targetSection = pageRef.current?.querySelector<HTMLElement>(href)
            const viewport = pageRef.current?.closest<HTMLElement>(".studio-viewport")
            if (targetSection && viewport) {
              const headerHeight = pageRef.current?.querySelector("header")?.getBoundingClientRect().height ?? 0
              const page = pageRef.current
              const scale = page ? page.getBoundingClientRect().width / page.offsetWidth || 1 : 1
              const distance = targetSection.getBoundingClientRect().top - viewport.getBoundingClientRect().top - headerHeight
              viewport.scrollTop += distance / scale - 12
            }
          }
        }
      }} onClick={scrollToSection}>
      <div className="bl-wrap">
        <header className="bl-sticky-header">
        {hasStorefront ? <div className="bl-store-header">
          <span className="bl-header-brand" data-studio-field="encabezado">
            <PublicHeaderLogo src={content.logo_encabezado} name={name} fallback={<span className="bl-store-wordmark">{name}</span>} />
          </span>
          <div className="bl-store-header-actions">
            <BookingLogin api={appConfig.apiUrl} slug={slug} accent="var(--store-link)" iconOnly onSession={setBookingToken} />
            <Link className="bl-store-reserve" to={`/agenda/${enc}`}>Reservar ahora</Link>
          </div>
        </div> : <>
          <div style={{ background: "linear-gradient(110deg, color-mix(in srgb, var(--bl-color) 10%, white), white 55%)", color: "var(--bl-ink)" }}>
            <div style={{ width: "min(calc(100% - 34px), 1160px)", margin: "0 auto", padding: "9px 0", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px 16px" }}>
              <span className="bl-header-brand" data-studio-field="encabezado">
                <PublicHeaderLogo src={content.logo_encabezado} name={name} fallback={
                  <img src="/assets/browse/LogoTurnitsCompletoB.png" alt="Turnits" style={{ width: "clamp(68px, 24vw, 108px)", height: 28, objectFit: "contain", objectPosition: "left" }} />
                } />
              </span>
              <BookingLogin api={appConfig.apiUrl} slug={slug} accent="var(--bl-ink)" onSession={setBookingToken} />
            </div>
          </div>
          <div className="bl-bar" style={{ position: "relative" }}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={`${headline.text}-${headline.href}`} className="bl-bar-slide" initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : -8 }} transition={{ duration: reduceMotion ? 0 : .25 }}>
                <span>{headline.text}</span>
                {headline.href.startsWith("#") ? <a className="bl-reserve" href={headline.href}>{headline.action}</a> : <Link className="bl-reserve" to={headline.href}>{headline.action} <i className="bl-mask-icon" style={maskedIcon(arrowUpRightIcon)} aria-hidden="true" /></Link>}
              </motion.div>
            </AnimatePresence>
          </div>
        </>}
        {sectionLinks.length > 0 && <div className="bl-subheader">
          <SlowHorizontalRail as="nav" className="bl-nav" label="Explorar este negocio">
            {sectionLinks.map(([id, label]) => <a key={id} href={"#" + id}>{label}</a>)}
          </SlowHorizontalRail>
        </div>}
        </header>

        <section data-studio-field="portada" className={`bl-hero${banner ? " bl-hero-with-banner" : ""}`} style={heroColors}>
          {isMinimals ? <>
            <div className="bl-minimals-hero-copy">{heroHeading}{heroDescription}{heroActions}</div>
            {heroImage && <MinimalsCover key={heroImage} src={heroImage} />}
          </> : <>{hasStorefront ? <div className="bl-store-hero-image" aria-hidden="true">
            {heroImage && <img src={heroImage} alt="" onError={event => { event.currentTarget.style.display = "none" }} />}
          </div> : <>
            {(content.portada_imagen || banner) ? <img className="bl-hero-banner" src={content.portada_imagen || banner} alt="" onError={() => setBannerFailed(true)} /> : <div className="bl-hero-pattern" aria-hidden="true" />}
            <div className="bl-logo">{logo ? <img src={logo} alt={`Logo de ${name}`} onError={() => setLogoFailed(true)} /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}</div>
          </>}
          {heroHeading}
          {hasStorefront ? <>{heroDescription}{heroActions}</> : (content.portada_texto || tagline) && <p className="bl-tagline" style={{ color: subtitleColor }}>{content.portada_texto || tagline}</p>}
          </>}
          {!hasStorefront && <div id="bl-business-info" className="bl-business-info">
          {locationsOpen && <BusinessLocations branches={branches} onClose={() => setLocationsOpen(false)} />}
          <div className="bl-info">
            {branches.length > 1 ? <button type="button" className="bl-info-item" aria-haspopup="dialog" aria-expanded={locationsOpen}
              onClick={() => setLocationsOpen(true)} style={{ border: 0, background: "transparent", padding: 0, cursor: "pointer" }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 12 3.5 6.5 6.5 0 0 1 18.5 10c0 5.400-6.500 11-6.500 11Z" /><circle cx="12" cy="10" r="2.400" /></svg>
              <span>Ver ubicaciones</span>
            </button> : address.length > 0 && (
              <a className="bl-info-item" href={branches[0]?.latitud != null && branches[0]?.longitud != null ? `https://www.google.com/maps/search/?api=1&query=${branches[0].latitud},${branches[0].longitud}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.join(", "))}`} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 12 3.5 6.5 6.5 0 0 1 18.5 10c0 5.400-6.500 11-6.500 11Z" /><circle cx="12" cy="10" r="2.400" /></svg>
                <span>{address.map((line, i) => <React.Fragment key={i}>{i > 0 && <br />}{line}</React.Fragment>)}</span>
              </a>
            )}
            {showReviews && <a className="bl-info-item bl-reviews" href="#bl-reviews" aria-label={`${reviews.cantidad} reseñas, calificación ${reviews.promedio.toLocaleString("es-AR")} de 5`}>
              <strong className="bl-review-score">{reviews.promedio.toLocaleString("es-AR")}</strong>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.500 2.900 6 6.600.8-4.900 4.500 1.300 6.500L12 17l-5.900 3.300 1.300-6.500L2.500 9.300l6.600-.8z" /></svg>
              <span>{reviews.cantidad} reseñas</span>
            </a>}
          </div>
          {socials.length > 0 && <div className="bl-socials">{socials.map((red: any) => <a key={red.key} href={red.url} target="_blank" rel="noopener noreferrer" aria-label={red.label}><SocialIcon name={red.key} /></a>)}</div>}
          <button className="bl-share" type="button" onClick={sharePage}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13.5v5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5v-5" /></svg>Compartir página</button>
          {shareStatus && <span className="bl-share-status" role="status">{shareStatus}</span>}
          </div>}
        </section>

        {infoOpen && <PublicOverlay title={name} fullViewport onClose={() => setInfoOpen(false)}>
          <div className="bl-information-grid">
            <section className="bl-information-locations">
              <h3>Ubicaciones</h3>
              {infoBranches.length ? <BusinessLocationContent branches={infoBranches} /> : <p>El negocio todavía no publicó sus ubicaciones.</p>}
            </section>
            <section className="bl-information-contact">
              {(perfil?.descripcion || content.portada_texto) && <div><h3>Sobre el negocio</h3><p>{perfil?.descripcion || content.portada_texto}</p></div>}
              {(socials.length > 0 || whatsappLink) && <div>
                <h3>Contacto y redes</h3>
                <div className="bl-information-socials">
                  {socials.map(red => <a key={red.key} href={red.url} target="_blank" rel="noopener noreferrer"><SocialIcon name={red.key} />{red.label}</a>)}
                  {whatsappLink && !socials.some(red => red.key === "whatsapp") && <a href={whatsappLink} target="_blank" rel="noopener noreferrer"><SocialIcon name="whatsapp" />WhatsApp</a>}
                </div>
              </div>}
              {showReviews && <a href="#bl-reviews" onClick={() => setInfoOpen(false)}>{reviews.promedio.toLocaleString("es-AR")} de 5 · {reviews.cantidad} reseñas</a>}
              <div className="bl-information-actions">
                <Link className="bl-store-reserve" to={`/agenda/${enc}`}>Reservar</Link>
                <button className="bl-share" type="button" onClick={sharePage}>Compartir página</button>
              </div>
              {shareStatus && <span role="status">{shareStatus}</span>}
            </section>
          </div>
        </PublicOverlay>}

        {!isPreview && bookingToken && repeatLink && <Link className="bl-repeat-booking" to={repeatLink}>
          <i className="bl-mask-icon" style={maskedIcon(repeatBookingIcon)} aria-hidden="true" />
          Reservar lo mismo
        </Link>}

        <StorefrontBody template={storeTemplate} variant={appearance.variante_tienda}>
        {liveOffers.length > 0 && <section key="offers" data-studio-field="ofertas_titulo" id="bl-offers" className="bl-section bl-last-minute"><div className="bl-section-heading"><div><span className="bl-kicker">Solo por tiempo limitado</span><h2 style={{ color: storeCopyColor(appearance, "ofertas_titulo") }}>{content.ofertas_titulo || "Oferta de último momento"}</h2><p>{isMinimals ? "Los lugares son individuales y por tiempo limitado" : "Un horario libre, un mejor precio. Reservalo antes de que termine."}</p></div></div>
          <div className="bl-offer-slider" onMouseEnter={() => setOfferPaused(true)} onMouseLeave={() => setOfferPaused(false)} onFocusCapture={() => setOfferPaused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOfferPaused(false) }}>
            <AnimatePresence mode="wait" initial={false}>
            {(() => {
              const offer = liveOffers[offerIndex] || liveOffers[0]
              const offeredService = services.find(service => service.id === offer.servicio_id)
              const offerImage = offer.imagen || (offeredService && serviceImage(offeredService))
              const offerMember = members.find(member => member.id === offer.equipo_id)
              const initials = `${offerMember?.nombre?.[0] || ""}${offerMember?.apellido?.[0] || ""}`.toUpperCase()
              const memberColor = /^#[0-9a-f]{6}$/i.test(offerMember?.color || "") ? offerMember?.color : color
              return <motion.div key={`${offer.id}-${offer.fecha}-${offer.hora}`} className="bl-offer-frame" initial={{ opacity: 0, x: reduceMotion ? 0 : 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduceMotion ? 0 : -20 }} transition={{ duration: reduceMotion ? 0 : .3, ease: "easeOut" }}><Link className="bl-offer" to={offerLink(slug, offer)} aria-label={`Reservar ${offer.nombre} a ${money(offer.precio)}, ${offerDateLabel(offer.fecha)} ${offer.hora.slice(0, 5)}`}>
                <div className="bl-offer-img">
                  {offerImage && <img src={offerImage} alt="" />}
                  <span className="bl-offer-timer" aria-label={`Termina en ${countdown(Date.parse(offer.cierre) - serverNow)}`}>
                    <i className="bl-mask-icon" style={maskedIcon("/assets/panel-nav/hugeicons_time-quarter-02.svg")} aria-hidden="true" />
                    {countdown(Date.parse(offer.cierre) - serverNow)}
                  </span>
                </div>
                <div className="bl-offer-body">
                  <strong>{offer.nombre}</strong>
                  <small className="bl-offer-time">
                    <span><i className="bl-mask-icon" style={maskedIcon("/assets/panel-nav/fa7-regular_calendar-alt.svg")} aria-hidden="true" />{offerDateLabel(offer.fecha)}</span>
                    <span><i className="bl-mask-icon" style={maskedIcon("/assets/panel-nav/hugeicons_time-quarter-02.svg")} aria-hidden="true" />{offer.hora.slice(0, 5)} hs</span>
                  </small>
                  <small className="bl-offer-provider">Con {offerMember?.nombre || "nuestro equipo"} {offerMember && (offerMember.foto_url ? <img className="bl-offer-member-photo" src={offerMember.foto_url} alt="" /> : <span className="bl-offer-member-photo bl-offer-member-initials" style={{ "--member-color": memberColor } as React.CSSProperties} aria-hidden="true">{initials}</span>)}</small>
                  <span className="bl-offer-price"><b>{money(offer.precio)}</b>{offer.precio_original > offer.precio && <s>{money(offer.precio_original)}</s>}</span>
                  <span className="bl-offer-cta">Reservar</span>
                </div>
              </Link></motion.div>
            })()}
            </AnimatePresence>
            {liveOffers.length > 1 && <div className="bl-offer-controls" aria-label="Más ofertas disponibles">
              <div className="bl-offer-dots" role="group" aria-label="Elegir oferta">
                {liveOffers.map((offer, index) => <button key={`${offer.id}-${offer.fecha}-${offer.hora}`} type="button" aria-label={`Ver oferta ${index + 1} de ${liveOffers.length}`} aria-pressed={index === offerIndex} onClick={() => setOfferIndex(index)} />)}
              </div>
            </div>}
          </div>
        </section>}

        {isMinimals ? promotionsSection : availabilitySection}

        {displayedServices.length > 0 && <section key="featured" data-studio-field={hasStorefront ? undefined : "servicios_titulo"} id={hasStorefront ? "bl-featured" : "bl-services"} className="bl-section">
          <div className="bl-section-heading"><div>
            <h2 style={{ color: storeCopyColor(appearance, "servicios_titulo") }}>{hasStorefront ? "Más comprados" : (content.servicios_titulo || "Servicios")}</h2>
            {hasStorefront && <p>Los más reservados en los últimos 90 días.</p>}
          </div></div>
          {(() => {
          const serviceCards = displayedServices.map(service => {
          const discount = discountForService(service)
          const image = serviceImage(service)
          if (hasStorefront) return <article className="bl-service bl-coverflow-card" key={service.id}>
            <div className="bl-coverflow-title"><strong>{serviceTitle(service)}</strong></div>
            <div className="bl-coverflow-photo">
              {image && <img src={image} alt="" loading="lazy" draggable={false} />}
              <Link to={`/agenda/${enc}?servicio_id=${encodeURIComponent(service.id)}`} aria-label={`Reservar ${service.nombre}`}>Reservar</Link>
            </div>
            <div className="bl-coverflow-details">
              <span className="bl-service-price"><b>{discount?.dias_semana != null ? "Desde " : ""}{money(discount?.precio_final ?? service.precio)}</b>{discount && <s>{money(service.precio)}</s>}</span>
              <span className="bl-service-duration">{service.duracion} min</span>
            </div>
          </article>
          return <article className="bl-service" data-studio-field={"servicio:" + service.id} key={service.id}>
            {image ? <img src={image} alt="" loading="lazy" /> : <span className="bl-service-placeholder" aria-hidden="true">✦</span>}
            <div><strong>{serviceTitle(service)}</strong><span className="bl-service-price"><b>{discount?.dias_semana != null ? "Desde " : ""}{money(discount?.precio_final ?? service.precio)}</b>{discount && <s>{money(service.precio)}</s>}</span></div><span className="bl-service-duration">{service.duracion} min</span><Link to={`/agenda/${enc}?servicio_id=${encodeURIComponent(service.id)}`} aria-label={`Reservar ${service.nombre}`}><i className="bl-mask-icon" style={maskedIcon(arrowUpRightIcon)} aria-hidden="true" /></Link>
          </article>
          })
          return hasStorefront ? <StoreServiceRail>{serviceCards}</StoreServiceRail> : <StaticServiceList>{serviceCards}</StaticServiceList>
        })()}{!hasStorefront && <Link className="sc-more" to={catalogPath(slug, "servicios")}>Ver más</Link>}</section>}

        {hasStorefront && categories.size > 0 && <section key="categories" data-studio-field="categorias_titulo" id="bl-categories" className="bl-section bl-service-types">
          <div className="bl-section-heading"><div><h2 style={{ color: storeCopyColor(appearance, "categorias_titulo") }}>{content.categorias_titulo || "Tipos de servicios"}</h2><p>Explorá las opciones</p></div></div>
          <SlowHorizontalRail className="bl-type-rail" label="Tipos de servicios" fog={isMinimals}>{[...categories.values()].map(group => {
            const { id, titulo } = group.category
            const image = group.services.map(serviceImage).find(Boolean)
            return <Link className="bl-type-card" key={id} to={`${catalogPath(slug, "servicios")}?categoria=${encodeURIComponent(id)}`}>
              {image && <img src={image} alt="" loading="lazy" />}<span>{titulo}</span>
            </Link>
          })}</SlowHorizontalRail>
        </section>}

        {isMinimals && availabilitySection}

        {publicationsBlocked && <section key="publication-notice" className="bl-section"><p>Bloqueaste las publicaciones de este negocio.</p><button type="button" onClick={() => setPublicationsBlocked(false)}>Desbloquear autor</button></section>}
        {works.length > 0 && <section key="works" id="bl-works" className="bl-section bl-works"><div className="bl-section-heading"><div><h2>Trabajos que hablan por sí solos</h2><p>Explorá resultados reales y reservá el servicio que te gusta.</p></div></div><LoopingWorkList count={works.length} thurn={storeTemplate === "catalogo"}>{(group, folded) => works.map(({ url, post, description }, index) => {
          const linked = services.find(service => service.id === post?.servicio_id)
          const duplicate = group !== 1
          const objectPosition = `${post?.encuadre_x ?? 50}% ${post?.encuadre_y ?? 50}%`
          const imageStyle = { objectPosition, transform: `scale(${post?.zoom ?? 1})`, transformOrigin: objectPosition }
          const alt = duplicate ? "" : description || "Trabajo realizado por el negocio"
          const onOpen = () => setSelectedPublication({ slug, item: { url, post, description } })
          return <article className={folded ? "bl-work bl-work-folded" : "bl-work"} key={`${url}-${index}`} aria-hidden={duplicate || undefined}>
            {folded ? <ThurnWorkPhoto url={url} imageStyle={imageStyle} alt={alt} duplicate={duplicate} onOpen={onOpen} /> :
              <button type="button" className="bl-work-photo" tabIndex={duplicate ? -1 : undefined} aria-label="Abrir publicación" onClick={onOpen}>
                <img src={url} alt={alt} loading="lazy" style={imageStyle} />
              </button>}
            <div className="bl-work-copy">{linked && <span>{linked.nombre}</span>}{description && <p>{description}</p>}<Link tabIndex={duplicate ? -1 : undefined} to={`/agenda/${enc}${linked ? `?servicio_id=${encodeURIComponent(linked.id)}` : ""}`}>Reservar {linked ? "este servicio" : "turno"} <i className="bl-mask-icon" style={maskedIcon(arrowUpRightIcon)} aria-hidden="true" /></Link></div>
          </article>
        })}</LoopingWorkList></section>}

        {!isMinimals && promotionsSection}

        {hasStorefront ? <TemplateMemberships key="memberships" plans={memberships} slug={slug} canPurchase={negocio?.modo_agenda !== "presupuesto"} fallbackImage={heroImage} minimals={isMinimals}/> : memberships.length > 0 && <section key="memberships" id="bl-memberships" className="bl-section bl-memberships" aria-labelledby="bl-memberships-title">
          <div className="bl-section-heading"><h2 id="bl-memberships-title">Suscripciones</h2></div>
          <MembershipCatalog plans={memberships} action={plan => negocio?.modo_agenda !== "presupuesto" && (
            <Link className="bl-membership-buy" to={`/agenda/${enc}?suscripcion=${encodeURIComponent(plan.id)}`}>Comprar <i className="bl-mask-icon" style={maskedIcon(arrowUpRightIcon)} aria-hidden="true" /></Link>
          )} />
        </section>}

        {hasStorefront && <TemplateCatalogSection key="services" items={allServices} slug={slug} kind="servicios"
          title={content.servicios_titulo && !/^m[aá]s\s+comprados$/i.test(content.servicios_titulo.trim()) ? content.servicios_titulo : "Nuestros servicios"} titleColor={storeCopyColor(appearance, "servicios_titulo")}
          getImage={item => { const service = allServices.find(s => s.id === item.id); return service ? serviceImage(service) : item.imagen_url }}
          getTitle={item => content.servicios?.[item.id]?.titulo || item.nombre}
          getPrice={item => {
            const service = allServices.find(s => s.id === item.id)
            const discount = service && discountForService(service)
            return (discount?.dias_semana != null ? "Desde " : "") + money(discount?.precio_final ?? item.precio)
          }} />}
        <TemplateCatalogSection key="products" items={products} slug={slug} kind="productos" canPurchase={productPurchase} />

        {showReviews && <section key="reviews" id="bl-reviews" className="bl-section bl-reviews-section"><div className="bl-section-heading"><div><h2>Reseñas de clientes</h2><p>{reviews.promedio.toLocaleString("es-AR")} de 5 · {reviews.cantidad} reseñas</p></div></div><SlowHorizontalRail className="bl-review-list" label="Reseñas de clientes" fog={isMinimals}>{reviewItems.map(review => <motion.article className="bl-review" key={review.id} initial={reduceMotion ? false : { opacity: .65, x: 14 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: false, amount: .3 }} transition={{ duration: reduceMotion ? 0 : .28 }}><div className="bl-stars" aria-label={`${review.puntuacion} de 5 estrellas`}>{"★".repeat(Math.max(0, Math.min(5, Number(review.puntuacion))))}</div>{review.comentario && <p>“{review.comentario}”</p>}<strong>{review.nombre}</strong></motion.article>)}</SlowHorizontalRail></section>}

        <section key="final" className="bl-final-cta"><h2>¿Ya sabés cuándo venís?</h2><p>Elegí el servicio y reservá en pocos pasos.</p><Link to={`/agenda/${enc}`}>Encontrar mi turno</Link></section>

        {whatsappLink && <section key="contact" className="bl-section bl-contact"><div><h2>¿Te quedó alguna duda?</h2><p>Escribinos y te ayudamos a elegir.</p></div><a href={whatsappLink} target="_blank" rel="noopener noreferrer">Consultar por WhatsApp <img src={whatsappLogo} alt="" /></a></section>}
        <section key="signup" className="bl-signup"><span>Para negocios</span><p>Hacé crecer tu agenda con Turnits.</p><Link to="/registro/negocio">Crear mi agenda</Link></section>

        <footer key="footer" className="bl-footer">
          <span className="bl-footer-credit">
            <span>Hecho en</span>
            <span className="bl-footer-logo" role="img" aria-label="Turnits">
              <img src="/assets/turnits-logo-completo.png" alt="" aria-hidden="true" />
            </span>
          </span>
          <div className="bl-footer-links"><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos y condiciones</Link></div>
        </footer>
        </StorefrontBody>
      </div>
      {selectedPublication?.slug === slug && !publicationsBlocked && <PublicationDialog
        key={selectedPublication.item.url}
        publication={selectedPublication.item}
        author={name}
        serviceName={services.find(service => service.id === selectedPublication.item.post?.servicio_id)?.nombre || selectedPublication.item.post?.servicio_nombre}
        api={appConfig.apiUrl}
        slug={slug}
        onBlock={() => { setPublicationsBlocked(true); setSelectedPublication(null) }}
        onClose={() => setSelectedPublication(null)}
      />}
    </main>
  )
}
