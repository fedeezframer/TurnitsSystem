export const BRAND_WRITING_DURATION = 2200;

// Exact planet and orbit paths from the Turnits icon. Only the two central
// strokes move; the silhouette stays fixed through the loading cycle.
export const planetMarkup = `<svg class="turnits-load-planet" viewBox="0 0 48 48" aria-hidden="true" focusable="false" fill="none" stroke="#111" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="21" r="13"/><path d="M12 25C-1 39 19 40 35 29S48 11 35 16M11 32c9 3 22-3 29-12"/><path class="turnits-load-needle-short" d="M23 23 18 19"/><path class="turnits-load-needle-long" d="M23 23 31 14"/></svg>`;

export function isAppGateway(pathname: string) {
  return /^\/app\/?$/i.test(pathname);
}

export function isBrandPreloaderPath(pathname: string) {
  return /^\/(?:panel|browse)(?:\/|$)/i.test(pathname);
}

// This is shared by the HTML loader and the React loaders, so the first paint
// does not switch to a different loading illustration after JavaScript starts.
export function brandWritingSvg(_id: string) {
  return `<span class="turnits-load-mark" data-logo="true" aria-hidden="true"><img class="turnits-load-spinner" src="/assets/mingcute_loading-line.svg" alt="">${planetMarkup}</span>`;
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
