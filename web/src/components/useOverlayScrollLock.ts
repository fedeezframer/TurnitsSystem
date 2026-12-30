import { useLayoutEffect, type RefObject } from "react"

type OverlayRef = RefObject<HTMLElement>
type ScrollLayer = { primary: OverlayRef; secondary?: OverlayRef }

const layers: ScrollLayer[] = []
let unlockDocument: (() => void) | undefined

function canScroll(target: EventTarget | null, dx: number, dy: number) {
    const layer = layers.at(-1)
    if (!(target instanceof Element) || !layer) return false
    const root = [layer.primary.current, layer.secondary?.current].find(el => el?.contains(target))
    if (!root) return false

    const horizontal = Math.abs(dx) > Math.abs(dy)
    const delta = horizontal ? dx : dy
    if (delta === 0) return true

    for (let element: Element | null = target; element; element = element.parentElement) {
        const computed = getComputedStyle(element)
        const overflow = horizontal ? computed.overflowX : computed.overflowY
        const offset = horizontal ? element.scrollLeft : element.scrollTop
        const max = horizontal
            ? element.scrollWidth - element.clientWidth
            : element.scrollHeight - element.clientHeight
        if (/^(auto|scroll|overlay)$/.test(overflow) && max > 1 &&
            (delta < 0 ? offset > 0 : offset < max - 1)) return true
        if (element === root) break
    }
    return false
}

function lockDocument() {
    const root = document.documentElement
    const { overflow, overscrollBehavior, scrollbarGutter } = root.style
    if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = "stable"
    root.style.overflow = "hidden"
    root.style.overscrollBehavior = "none"

    let lastTouch: { x: number; y: number } | undefined
    const wheel = (event: WheelEvent) => {
        if (!event.ctrlKey && event.cancelable && !canScroll(event.target, event.deltaX, event.deltaY)) event.preventDefault()
    }
    const touchStart = (event: TouchEvent) => {
        const touch = event.touches[0]
        lastTouch = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : undefined
    }
    const touchMove = (event: TouchEvent) => {
        if (event.touches.length !== 1) return
        const { clientX: x, clientY: y } = event.touches[0]
        if (lastTouch && event.cancelable && !canScroll(event.target, lastTouch.x - x, lastTouch.y - y)) event.preventDefault()
        lastTouch = { x, y }
    }
    window.addEventListener("wheel", wheel, { passive: false, capture: true })
    window.addEventListener("touchstart", touchStart, { passive: true, capture: true })
    window.addEventListener("touchmove", touchMove, { passive: false, capture: true })

    return () => {
        window.removeEventListener("wheel", wheel, true)
        window.removeEventListener("touchstart", touchStart, true)
        window.removeEventListener("touchmove", touchMove, true)
        Object.assign(root.style, { overflow, overscrollBehavior, scrollbarGutter })
    }
}

export function useOverlayScrollLock(active: boolean, primary: OverlayRef, secondary?: OverlayRef) {
    useLayoutEffect(() => {
        if (!active) return
        const layer = { primary, secondary }
        layers.push(layer)
        unlockDocument ??= lockDocument()
        return () => {
            layers.splice(layers.indexOf(layer), 1)
            if (layers.length === 0) {
                unlockDocument?.()
                unlockDocument = undefined
            }
        }
    }, [active, primary, secondary])
}
