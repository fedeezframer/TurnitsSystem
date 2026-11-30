import { PLANET_IMAGE } from "../shared/brand-preloader"

export default function LoaderMark({ logo = false }: { logo?: boolean }) {
  return <span className="turnits-load-mark" data-logo={logo ? "true" : "false"} aria-hidden="true">
    <img className="turnits-load-spinner" src="/assets/mingcute_loading-line.svg" alt="" />
    {logo && <img className="turnits-load-planet" src={PLANET_IMAGE} alt="" />}
  </span>
}
