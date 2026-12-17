import { useLayoutEffect } from "react"

const wheelSmoothingMs = 145

export function useMarketingWheelScroll(pathname: string) {
  useLayoutEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const scroller = document.scrollingElement
    if (!scroller) return

    const controller = new AbortController()
    const { signal } = controller
    let frame = 0
    let target = 0
    let position = 0
    let displayed = 0
    let previousTime = 0

    function cancelScroll() {
      cancelAnimationFrame(frame)
      frame = 0
    }

    function animate(now: number) {
      frame = 0
      if (window.scrollY !== displayed) return

      const elapsed = Math.max(0, Math.min(now - previousTime, 50))
      const blend = 1 - Math.exp(-elapsed / wheelSmoothingMs)
      previousTime = now
      const done = Math.abs(target - position) < 0.8
      position = done ? target : position + (target - position) * blend
      // Each frame supplies its own easing. CSS smooth scrolling still handles anchors.
      window.scrollTo({ top: position, behavior: "instant" })
      displayed = window.scrollY
      if (!done) frame = requestAnimationFrame(animate)
    }

    function onWheel(event: WheelEvent) {
      if (motion.matches || !event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 32 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? window.innerHeight : 1
      const { deltaX, deltaY } = event
      if (!deltaY || Math.abs(deltaX) >= Math.abs(deltaY)) return

      const insideScroller = event.composedPath().some(node => node instanceof HTMLElement && (
        node.matches("select") ||
        (node !== scroller && node !== document.body && node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY))
      ))
      if (insideScroller) return

      const current = window.scrollY
      const delta = deltaY * unit
      const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      let start = frame && current === displayed ? target : current
      if ((start - current) * delta < 0) start = current
      const next = Math.min(max, Math.max(0, start + delta))
      if (!frame && next === current) return

      event.preventDefault()
      target = next
      if (frame && current === displayed) return
      cancelScroll()
      position = displayed = current
      previousTime = performance.now()
      frame = requestAnimationFrame(animate)
    }

    window.addEventListener("wheel", onWheel, { passive: false, signal })
    for (const event of ["pointerdown", "keydown", "hashchange", "popstate"]) {
      window.addEventListener(event, cancelScroll, { passive: true, signal })
    }
    motion.addEventListener("change", cancelScroll, { signal })
    return () => {
      controller.abort()
      cancelScroll()
    }
  }, [pathname])
}
