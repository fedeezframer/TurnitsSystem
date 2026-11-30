export const BRAND_WRITING_DURATION = 2200;

export const PLANET_IMAGE = "/assets/loading/turnits-planet-transparent.gif";
export const PLANET_STILL_IMAGE = "/assets/loading/turnits-planet-original.png";

export function isAppGateway(pathname: string) {
  return /^\/app\/?$/i.test(pathname);
}

export function isBrandPreloaderPath(pathname: string) {
  return /^\/(?:panel|browse)(?:\/|$)/i.test(pathname);
}

// This is shared by the HTML loader and the React loaders, so the first paint
// does not switch to a different loading illustration after JavaScript starts.
export function brandWritingSvg(_id: string) {
  return `<span class="turnits-load-mark" data-logo="true" aria-hidden="true"><img class="turnits-load-spinner" src="/assets/mingcute_loading-line.svg" alt=""><picture class="turnits-load-planet-picture"><source media="(prefers-reduced-motion: reduce)" srcset="${PLANET_STILL_IMAGE}"><img class="turnits-load-planet" src="${PLANET_IMAGE}" alt=""></picture></span>`;
}

export function prepareBrandArtwork(container: HTMLElement) {
  if (container.classList.contains("is-art-ready")) return () => {};
  container.dataset.startedAt = String(performance.now());
  container.classList.add("is-art-ready");
  container.dispatchEvent(new Event("turnits-brand-ready"));
  return () => {};
}

export function startupPreloaderHtml() {
  const markup = `<div id="turnits-startup-preloader" class="turnits-brand-preloader" role="status" aria-label="Cargando Turnits">${brandWritingSvg("turnits-startup-writing")}</div>`;
  return `<script>if((${isBrandPreloaderPath.toString()})(location.pathname)){document.currentScript.insertAdjacentHTML('beforebegin',${JSON.stringify(markup)});(${prepareBrandArtwork.toString()})(document.getElementById('turnits-startup-preloader'))}</script>`;
}
