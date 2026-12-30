import * as React from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { maplibreGL } from "@maplibre/maplibre-gl-leaflet";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { streetMapStyle, STREET_ATTRIBUTION } from "./street-map-style";
import { localMapUrl } from "./local-map-source";
setWorkerUrl(workerUrl);
import {
  branchesByDistance,
  validPoint,
  type GeoPoint,
} from "../shared/locations.js";
import "./BranchMap.css";

export type MapBranch = {
  id: string;
  nombre: string;
  direccion: string;
  latitud?: number | null;
  longitud?: number | null;
  equipo_ids?: string[];
  sin_equipo?: boolean;
  foto_url?: string | null;
};
type Pin = { id: string; nombre: string; latitud: number; longitud: number; foto_url?: string | null; disponible?: boolean };
const DEFAULT_CENTER: L.LatLngTuple = [-31.4167, -64.1833];

function nearbyPinGroups(pins: Pin[], map: L.Map): Pin[][] {
  const points = pins.map(pin => map.project([pin.latitud, pin.longitud], map.getZoom()));
  const visited = new Set<number>();
  const groups: Pin[][] = [];
  for (let i = 0; i < pins.length; i++) {
    if (visited.has(i)) continue;
    const queue = [i], group: Pin[] = [];
    visited.add(i);
    while (queue.length) {
      const current = queue.pop()!;
      group.push(pins[current]);
      for (let j = 0; j < pins.length; j++) {
        if (!visited.has(j) && points[current].distanceTo(points[j]) < 66) {
          visited.add(j);
          queue.push(j);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

function clusterMarker(pins: Pin[], select: (id: string) => void) {
  const badge = document.createElement("span");
  badge.className = "tn-map-cluster";
  badge.textContent = "+" + pins.length;
  const marker = L.marker([
    pins.reduce((sum, pin) => sum + pin.latitud, 0) / pins.length,
    pins.reduce((sum, pin) => sum + pin.longitud, 0) / pins.length,
  ], {
    icon: L.divIcon({ className: "tn-map-pin-container", html: badge, iconSize: [60, 60], iconAnchor: [30, 30] }),
    title: `${pins.length} sucursales cercanas`,
    keyboard: true,
  });
  const list = document.createElement("div");
  list.className = "tn-map-cluster-list";
  const heading = document.createElement("strong");
  heading.textContent = "Elegí una sucursal";
  list.appendChild(heading);
  for (const pin of pins) {
    const button = document.createElement("button");
    button.type = "button";
    button.disabled = pin.disponible === false;
    const thumbnail = document.createElement("span");
    thumbnail.className = "tn-map-cluster-thumb";
    thumbnail.textContent = pin.nombre.slice(0, 1).toLocaleUpperCase("es");
    if (pin.foto_url) {
      const image = document.createElement("img");
      image.src = pin.foto_url;
      image.alt = "";
      image.onerror = () => image.remove();
      thumbnail.appendChild(image);
    }
    const name = document.createElement("span");
    name.textContent = pin.nombre + (button.disabled ? " · Sin profesionales disponibles" : "");
    button.append(thumbnail, name);
    button.addEventListener("click", () => { marker.closePopup(); select(pin.id); });
    list.appendChild(button);
  }
  marker.bindPopup(list, { className: "tn-map-cluster-popup", maxWidth: 290 });
  return marker;
}
function canRenderStreets() {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    if (!context) return false;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}
function pinIcon(selected: boolean, compact: boolean, photo?: string | null, round = false) {
  if ((photo || round) && !compact) {
    const marker = document.createElement("span");
    marker.className = "tn-map-photo" + (selected ? " selected" : "");
    const placeholder = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 10c0 6-8 13-8 13S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
    marker.innerHTML = placeholder;
    if (photo) {
      const image = document.createElement("img");
      image.src = photo;
      image.alt = "";
      image.onerror = () => image.remove();
      marker.appendChild(image);
    }
    return L.divIcon({ className: "tn-map-pin-container tn-map-photo-marker", html: marker, iconSize: [60, 60], iconAnchor: [30, 30] });
  }
  if (compact)
    return L.divIcon({
      className: "tn-profile-map-pin",
      html: '<svg viewBox="0 0 32 42" aria-hidden="true"><path fill="#bc383a" d="M16 1A14 14 0 0 0 2 15c0 10 14 26 14 26s14-16 14-26A14 14 0 0 0 16 1Z"/><circle fill="#fff" cx="16" cy="15" r="5"/></svg>',
      iconSize: [26, 36],
      iconAnchor: [13, 35],
    });
  return L.divIcon({
    className: "tn-map-pin-container",
    html: `<span class="tn-map-pin ${selected ? "selected" : ""}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span>`,
    iconSize: [38, 46],
    iconAnchor: [19, 42],
    tooltipAnchor: [0, -35],
  });
}
export function BranchMap({
  pins,
  selected,
  onSelect,
  onPointChange,
  label = "Mapa de sucursales",
  editing = false,
  compact = false,
  expanded = false,
  clusterNearby = false,
}: {
  pins: Pin[];
  selected?: string;
  onSelect?: (id: string) => void;
  onPointChange?: (p: GeoPoint) => void;
  label?: string;
  editing?: boolean;
  compact?: boolean;
  expanded?: boolean;
  clusterNearby?: boolean;
}) {
  const container = React.useRef<HTMLDivElement>(null),
    map = React.useRef<L.Map | null>(null),
    layer = React.useRef<L.LayerGroup | null>(null),
    callbacks = React.useRef({ onSelect, onPointChange });
  callbacks.current = { onSelect, onPointChange };
  const [tileError, setTileError] = React.useState(false);
  const previousFit = React.useRef("");
  React.useEffect(() => {
    if (!container.current) return;
    previousFit.current = "";
    const instance = L.map(container.current, {
      scrollWheelZoom: false,
      worldCopyJump: true,
      zoomControl: !compact,
      dragging: !compact,
      touchZoom: !compact,
      doubleClickZoom: !compact,
      keyboard: !compact,
      // A dialog can unmount while Leaflet's zoom transition is still queued.
      zoomAnimation: !expanded,
      markerZoomAnimation: !expanded,
      maxZoom: 19,
    }).setView(DEFAULT_CENTER, 13);
    instance.attributionControl.setPrefix(false);
    instance.attributionControl.addAttribution(STREET_ATTRIBUTION);
    map.current = instance;
    layer.current = L.layerGroup().addTo(instance);
    let tiles: L.MaplibreGL | undefined;
    try {
      if (!canRenderStreets()) throw new Error("webgl-unavailable");
      tiles = maplibreGL({
        style: streetMapStyle(localMapUrl()),
        attributionControl: { customAttribution: STREET_ATTRIBUTION },
        renderWorldCopies: true,
      });
      // The adapter registers Leaflet events before creating its GL renderer.
      // A failed renderer must be removable without breaking map navigation.
      const remove = tiles.onRemove;
      tiles.onRemove = function (map) {
        if (this.getMaplibreMap()) return remove.call(this, map);
        this.getContainer()?.remove();
        return this;
      };
      tiles.addTo(instance);
      const vector = tiles.getMaplibreMap();
      vector.on("error", () => setTileError(true));
      vector.on("idle", () => {
        if (vector.areTilesLoaded()) setTileError(false);
      });
    } catch {
      if (tiles && instance.hasLayer(tiles)) instance.removeLayer(tiles);
      setTileError(true);
    }
    if (editing)
      instance.on("click", (event: L.LeafletMouseEvent) =>
        callbacks.current.onPointChange?.({
          latitud: Math.max(-90, Math.min(90, event.latlng.lat)),
          longitud: ((((event.latlng.lng + 180) % 360) + 360) % 360) - 180,
        }),
      );
    const resize = new ResizeObserver(() =>
      instance.invalidateSize({ animate: false }),
    );
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      instance.remove();
      map.current = null;
      layer.current = null;
    };
  }, [editing, compact, expanded]);
  React.useEffect(() => {
    const instance = map.current,
      group = layer.current;
    if (!instance || !group) return;
    const renderPins = () => {
      group.clearLayers();
      const groups = clusterNearby && !editing ? nearbyPinGroups(pins, instance) : pins.map(pin => [pin]);
      for (const nearby of groups) {
        if (nearby.length > 1) {
          clusterMarker(nearby, id => callbacks.current.onSelect?.(id)).addTo(group);
          continue;
        }
        const pin = nearby[0];
      const marker = L.marker([pin.latitud, pin.longitud], {
        icon: pinIcon(editing || pin.id === selected, compact || expanded, pin.foto_url, clusterNearby),
        draggable: editing,
        keyboard: !compact,
        title: pin.nombre,
        alt: pin.nombre,
        riseOnHover: true,
      });
      const text = document.createElement("span");
      text.textContent = pin.nombre;
      marker.bindTooltip(text, { direction: "top" });
      if (editing)
        marker.on("dragend", () => {
          const point = marker.getLatLng();
          callbacks.current.onPointChange?.({
            latitud: Math.max(-90, Math.min(90, point.lat)),
            longitud: ((((point.lng + 180) % 360) + 360) % 360) - 180,
          });
        });
      else marker.on("click", () => callbacks.current.onSelect?.(pin.id));
      marker.addTo(group);
    }
    };
    const fitKey = pins
      .map((p) => `${p.id}:${p.latitud}:${p.longitud}`)
      .join("|");
    if (fitKey && previousFit.current !== fitKey) {
      previousFit.current = fitKey;
      const bounds = L.latLngBounds(
        pins.map((p) => [p.latitud, p.longitud] as L.LatLngTuple),
      );
      instance.fitBounds(bounds, {
        padding: pins.some(pin => pin.foto_url) ? [64, 64] : [40, 40],
        maxZoom: editing || compact || expanded ? 16 : 14,
        animate: false,
      });
    }
    const active = pins.find((p) => p.id === selected);
    if (
      active &&
      !editing &&
      !instance.getBounds().contains([active.latitud, active.longitud])
    )
      instance.panTo([active.latitud, active.longitud]);
    renderPins();
    if (clusterNearby) instance.on("zoomend", renderPins);
    return () => { if (clusterNearby) instance.off("zoomend", renderPins); };
  }, [pins, selected, editing, compact, expanded, clusterNearby]);
  return (
    <div
      className={`tn-branch-map${compact ? " tn-branch-map-compact" : ""}${expanded ? " tn-branch-map-expanded" : ""}`}
    >
      <div
        className="tn-map-surface"
        ref={container}
        role="region"
        aria-label={label}
      />
      {tileError && (
        <p className="tn-map-error" role="status">
          {compact
            ? "No pudimos cargar el mapa."
            : "No pudimos cargar el fondo del mapa. Podés seguir eligiendo una sede o ingresar las coordenadas manualmente."}
        </p>
      )}
    </div>
  );
}
export function useDeviceLocation() {
  const [position, setPosition] = React.useState<GeoPoint | null>(null),
    [error, setError] = React.useState(""),
    [locating, setLocating] = React.useState(false),
    requestId = React.useRef(0);
  React.useEffect(
    () => () => {
      requestId.current++;
    },
    [],
  );
  const locate = () => {
    if (locating) return;
    if (!navigator.geolocation) {
      setError(
        "Tu navegador no permite obtener la ubicación. Podés elegir la sede manualmente.",
      );
      return;
    }
    const current = ++requestId.current;
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (current !== requestId.current) return;
        setLocating(false);
        const next = {
          latitud: p.coords.latitude,
          longitud: p.coords.longitude,
        };
        if (validPoint(next)) setPosition(next);
        else setError("No pudimos obtener una ubicación válida.");
      },
      (e) => {
        if (current !== requestId.current) return;
        setLocating(false);
        setError(
          e.code === 1
            ? "No diste permiso de ubicación. Podés elegir la sede manualmente."
            : "No pudimos obtener tu ubicación. Podés elegir la sede manualmente.",
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };
  return { position, error, locating, locate };
}
export function LocationPicker({
  latitud,
  longitud,
  onChange,
  disabled = false,
}: {
  latitud: number | null;
  longitud: number | null;
  onChange: (p: GeoPoint | null) => void;
  disabled?: boolean;
}) {
  const geo = useDeviceLocation(),
    change = React.useRef(onChange);
  change.current = onChange;
  React.useEffect(() => {
    if (geo.position && !disabled) change.current(geo.position);
  }, [geo.position]);
  const pins = React.useMemo(
    () =>
      validPoint({ latitud, longitud })
        ? [
            {
              id: "punto",
              nombre: "Ubicación de la sucursal",
              latitud: latitud!,
              longitud: longitud!,
            },
          ]
        : [],
    [latitud, longitud],
  );
  return (
    <div className="tn-location-picker">
      <div className="tn-map-actions">
        <div>
          <strong>Ubicación en el mapa</strong>
          <p>Tocá el mapa o arrastrá el pin hasta la entrada del local.</p>
        </div>
        <button
          className="tn-location-button"
          type="button"
          disabled={disabled || geo.locating}
          onClick={geo.locate}
        >
          {geo.locating ? "Buscando…" : "Usar mi ubicación"}
        </button>
      </div>
      <div
        style={{
          pointerEvents: disabled ? "none" : undefined,
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <BranchMap
          pins={pins}
          editing={!disabled}
          selected="punto"
          onPointChange={onChange}
          label="Ubicar sucursal en el mapa"
        />
      </div>
      <div className="tn-map-actions">
        <span className="tn-map-note">
          {!pins.length && "Escribí la dirección y salí del campo para ubicar el punto."}
        </span>
        {pins.length > 0 && (
          <button
            type="button"
            className="tn-location-button"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            Quitar ubicación
          </button>
        )}
      </div>
      {geo.error && (
        <p className="tn-map-note" role="status">
          {geo.error}
        </p>
      )}
    </div>
  );
}
export function BranchSelection({
  branches,
  selected,
  onSelect,
  onChoose,
  accent = "#197128",
  members = [],
}: {
  branches: MapBranch[];
  selected: string;
  onSelect: (id: string) => void;
  onChoose: (id: string) => void;
  accent?: string;
  members?: { id: string; nombre: string; foto_url?: string | null; color?: string }[];
}) {
  const geo = useDeviceLocation(),
    sorted = React.useMemo(
      () => branchesByDistance(branches, geo.position),
      [branches, geo.position],
    );
  const pins = React.useMemo(
    () =>
      branches.filter(validPoint).map((s) => ({
        id: s.id,
        nombre: s.nombre,
        latitud: s.latitud!,
        longitud: s.longitud!,
        foto_url: s.foto_url,
        disponible: !!s.equipo_ids?.length || !!s.sin_equipo,
      })),
    [branches],
  );
  const previousLocation = React.useRef<GeoPoint | null>(null);
  React.useEffect(() => {
    if (!geo.position || previousLocation.current === geo.position) return;
    previousLocation.current = geo.position;
    const nearest = sorted.find(
      (s) => s.distancia !== null && (s.equipo_ids?.length || s.sin_equipo),
    );
    if (nearest) onSelect(nearest.id);
  }, [geo.position, sorted, onSelect]);
  return (
    <section
      className="tn-branch-selection"
      style={{ "--tn-map-accent": accent } as React.CSSProperties}
    >
      <div className="tn-map-actions">
        <p>Ubicaciones disponibles</p>
        <button
          type="button"
          className="tn-location-button"
          disabled={geo.locating}
          onClick={geo.locate}
        >
          {geo.locating ? "Buscando…" : "Usar mi ubicación"}
        </button>
      </div>
      <BranchMap
        pins={pins}
        selected={selected}
        clusterNearby
        onSelect={(id) => {
          if (
            branches.find((s) => s.id === id)?.equipo_ids?.length ||
            branches.find((s) => s.id === id)?.sin_equipo
          )
            onChoose(id);
        }}
      />
      {geo.error && (
        <p className="tn-map-note" role="status">
          {geo.error}
        </p>
      )}
      {geo.position && <p className="tn-map-note">Distancias aproximadas en línea recta desde tu ubicación.</p>}
      {!pins.length && (
        <p className="tn-map-note">
          El negocio todavía no marcó sus sedes en el mapa. Elegí una de la
          lista para continuar.
        </p>
      )}
      <div className="tn-branch-options">
        {sorted.map((s) => {
          const available = !!s.equipo_ids?.length || !!s.sin_equipo,
            nearest =
              geo.position &&
              s.distancia !== null &&
              s.id ===
                sorted.find(
                  (x) =>
                    x.distancia !== null &&
                    (x.equipo_ids?.length || x.sin_equipo),
                )?.id;
          return (
            <button
              type="button"
              key={s.id}
              className="tn-branch-option"
              aria-pressed={selected === s.id}
              disabled={!available}
              onClick={() => onChoose(s.id)}
            >
              <span className="tn-branch-option-media">
                <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M7 20h34L37 9H11L7 20Zm4 0v19h26V20M19 39V26h10v13M7 20c0 6 8 6 8 0 0 6 9 6 9 0 0 6 9 6 9 0 0 6 8 6 8 0" /></svg>
                {s.foto_url && <img src={s.foto_url} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = "none"; }} />}
              </span>
              <span className="tn-branch-option-title">
                {s.nombre}
              </span>
              <span className="tn-branch-option-meta"><small>
                {!available
                  ? "Sin profesionales disponibles"
                  : s.distancia !== null
                    ? `${nearest ? "Más cercana · " : ""}${s.distancia < 1 ? `${Math.round(s.distancia * 1000)} m` : `${s.distancia.toLocaleString("es-AR", { maximumFractionDigits: 1 })} km`}`
                    : validPoint(s)
                      ? "Ubicación disponible en el mapa"
                      : "Ubicación pendiente"}
              </small><span className="tn-branch-member-stack" aria-hidden="true">
                {members.filter(member => s.equipo_ids?.includes(member.id)).slice(0, 3).map(member =>
                  <span key={member.id} style={{ background: member.color || "#52635b" }}>
                    {member.foto_url ? <img src={member.foto_url} alt="" /> : member.nombre.slice(0, 1).toUpperCase()}
                  </span>)}
              </span></span>
              {s.direccion && <span className="tn-branch-option-address">{s.direccion}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
