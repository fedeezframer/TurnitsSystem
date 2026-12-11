import type { StyleSpecification } from "maplibre-gl";
import { appConfig } from "../config";
export const STREET_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

// Only real street geometry and street names: no POIs, terrain or place labels.
export function streetMapStyle(sourceUrl: string): StyleSpecification {
  const roads = [
    "match",
    ["get", "kind"],
    [
      "motorway",
      "trunk",
      "primary",
      "secondary",
      "tertiary",
      "residential",
      "unclassified",
      "living_street",
      "pedestrian",
      "motorway_link",
      "trunk_link",
      "primary_link",
      "secondary_link",
      "tertiary_link",
      "busway",
      "bus_guideway",
      "footway",
      "cycleway",
      "steps",
      "service",
      "track",
      "path",
    ],
    true,
    false,
  ] as any;
  return {
    version: 8,
    name: "Turnits · Calles",
    glyphs: new URL(
      "/maps/fonts/{fontstack}/{range}.pbf",
      appConfig.nativeBusinessApp ? appConfig.siteUrl : window.location.origin,
    ).href
      .replaceAll("%7B", "{")
      .replaceAll("%7D", "}"),
    sources: {
      streets: {
        type: "vector",
        url: sourceUrl,
        attribution: STREET_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: "paper",
        type: "background",
        paint: { "background-color": "#e4e7e4" },
      },
      {
        id: "street-edges",
        type: "line",
        source: "streets",
        "source-layer": "streets",
        filter: roads,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#d6dad6",
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            1,
            13,
            4,
            16,
            14,
            19,
            34,
          ],
        },
      },
      {
        id: "streets",
        type: "line",
        source: "streets",
        "source-layer": "streets",
        filter: roads,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            0.6,
            13,
            2.5,
            16,
            11,
            19,
            30,
          ],
        },
      },
      {
        id: "avenues",
        type: "line",
        source: "streets",
        "source-layer": "streets",
        filter: [
          "match",
          ["get", "kind"],
          ["motorway", "trunk", "primary", "secondary", "tertiary"],
          true,
          false,
        ],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            1,
            13,
            5,
            16,
            18,
            19,
            44,
          ],
        },
      },
      {
        id: "street-names",
        type: "symbol",
        source: "streets",
        "source-layer": "street_labels",
        minzoom: 12,
        filter: ["all", roads, ["has", "name"]],
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 180,
          "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            12,
            11,
            16,
            13,
            19,
            15,
          ],
          "text-max-angle": 30,
          "text-padding": 5,
        },
        paint: {
          "text-color": "#7b847f",
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.5,
        },
      },
    ],
  };
}
