import { appConfig } from "../config";
import * as React from "react";
import { useLocation } from "react-router";
import "./LoadingRunner.css";
import LoaderMark from "./LoaderMark";
import {
  BRAND_WRITING_DURATION,
  brandWritingSvg,
  isAppGateway,
  isBrandPreloaderPath,
  prepareBrandArtwork,
} from "../shared/brand-preloader";

export const PublicBookingLoaderContext = React.createContext(false);

// Keep the HTML loader mounted through JS download, lazy routes and session
// checks, so the loading cycle does not restart between those stages.
let startup = document.getElementById("turnits-startup-preloader");
let appDestinationPending = isAppGateway(window.location.pathname);
let pending = 0;
let routeReady = false;
let finished = !startup;
let writingStarted = false;
let writingComplete = false;
let startFrame = 0;

function finishStartup() {
  if (finished || !startup) return;
  const leaving = startup;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  finished = true;
  leaving.classList.add("is-leaving");
  setTimeout(() => leaving.remove(), reduced ? 0 : 190);
}

function readyToWrite() {
  return (
    !finished &&
    !writingStarted &&
    (appConfig.nativeBusinessApp || (routeReady && pending === 0)) &&
    startup?.classList.contains("is-art-ready")
  );
}

function startWhenReady() {
  if (writingComplete && routeReady && pending === 0) { finishStartup(); return; }
  if (!readyToWrite() || startFrame) return;
  // Let the last ready state commit and paint before starting the one timeline.
  startFrame = requestAnimationFrame(() => {
    startFrame = requestAnimationFrame(() => {
      startFrame = 0;
      if (!readyToWrite() || !startup) return;
      const writing = startup;
      writingStarted = true;
      writing.classList.add("is-writing");
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      setTimeout(
        () => {
          if (startup !== writing) return;
          writingComplete = true;
          startWhenReady();
        },
        reduced || writing.classList.contains("is-art-error")
          ? 0
          : BRAND_WRITING_DURATION,
      );
    });
  });
}
startup?.addEventListener("turnits-brand-ready", startWhenReady);

function mountStartupPreloader(ready: boolean) {
  if (!finished) return;
  startup?.remove();
  writingStarted = false;
  writingComplete = false;
  routeReady = ready;
  finished = false;
  startup = document.createElement("div");
  startup.id = "turnits-startup-preloader";
  startup.className = "turnits-brand-preloader";
  startup.setAttribute("role", "status");
  startup.setAttribute("aria-label", "Cargando Turnits");
  startup.innerHTML = brandWritingSvg("turnits-startup-writing");
  startup.addEventListener("turnits-brand-ready", startWhenReady);
  document.body.appendChild(startup);
  prepareBrandArtwork(startup);
}

export function prepareNativeSessionPreloader() {
  mountStartupPreloader(false);
  startWhenReady();
}

export function prepareAppDestinationPreloader(path: string) {
  if (!appDestinationPending) return;
  appDestinationPending = false;
  if (isBrandPreloaderPath(path)) mountStartupPreloader(false);
}

export function NativePanelPreloaderOnResume() {
  const { pathname } = useLocation();
  React.useEffect(() => {
    if (!isBrandPreloaderPath(pathname)) return;
    const resume = () => {
      if (document.visibilityState === "visible") mountStartupPreloader(true);
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [pathname]);
  return null;
}

export function useStartupLoading(loading: boolean) {
  React.useLayoutEffect(() => {
    if (!isBrandPreloaderPath(window.location.pathname) || !loading || finished || (!appConfig.nativeBusinessApp && writingStarted)) return;
    pending++;
    cancelAnimationFrame(startFrame);
    startFrame = 0;
    return () => {
      pending--;
      startWhenReady();
    };
  }, [loading]);
}

export function StartupRouteReady() {
  const { pathname } = useLocation();
  React.useEffect(() => {
    if (!appConfig.nativeBusinessApp && !isBrandPreloaderPath(pathname) && !isAppGateway(pathname)) {
      cancelAnimationFrame(startFrame);startFrame=0;
      startup?.remove();finished=true;routeReady=false;
      return;
    }
    routeReady = !isAppGateway(pathname) && !(appConfig.nativeBusinessApp && pathname === "/");
    startWhenReady();
    return () => {
      routeReady = false;
    };
  }, [pathname]);
  return null;
}

export function SoftRouteLoading({ label = "Cargando…" }: { label?: string } = {}) {
  return <div className="turnits-runner-loading turnits-panel-preloader" role="status" aria-label={label}>
    <LoaderMark logo />
  </div>;
}
export default function BrandPreloader() {
  useStartupLoading(true);
  if (!finished) return null;
  return <SoftRouteLoading />;
}
