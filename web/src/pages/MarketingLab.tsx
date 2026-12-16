import { useLayoutEffect, useRef } from "react"
import { useLocation, useNavigationType } from "react-router"
import LandingLab from "./LandingLab"
import PlansLab from "./PlansLab"
import { useMarketingWheelScroll } from "./useMarketingWheelScroll"
import "./turnits-marketing.css"

export default function MarketingLab({ landing = false }: { landing?: boolean }) {
  const { pathname, hash, key } = useLocation()
  const navigationType = useNavigationType()
  const previousPath = useRef<string>()
  const page = useRef<HTMLDivElement>(null)
  const showOpening = key === "default" && previousPath.current === undefined && !hash
  useMarketingWheelScroll(pathname)

  useLayoutEffect(() => {
    const previous = previousPath.current
    previousPath.current = pathname
    if (previous === pathname) return

    // On entry, the lazy marketing route may mount after the browser looks for the fragment.
    if (hash && (previous === undefined || navigationType !== "POP")) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "instant" })
    } else if (navigationType !== "POP") {
      window.scrollTo({ top: 0, behavior: "instant" })
      page.current?.querySelector("main")?.focus({ preventScroll: true })
    }
  }, [pathname, hash, navigationType])

  return <div key={pathname} ref={page} className="tm-page-entry">
    {landing ? <LandingLab showOpening={showOpening} /> : <PlansLab />}
  </div>
}
