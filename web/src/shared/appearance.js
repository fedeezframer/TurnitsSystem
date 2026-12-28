export const CARD_SHAPES = [
  { value: "original", label: "Original", radius: null },
  { value: "rectas", label: "Rectas", radius: "0px" },
  { value: "suaves", label: "Suaves", radius: "12px" },
  { value: "redondeadas", label: "Redondeadas", radius: "24px" },
];
export const ICON_SHAPES = [
  { value: "original", label: "Original", radius: null },
  { value: "cuadrado", label: "Cuadrado", radius: "0px" },
  { value: "redondeado", label: "Redondeado", radius: "18%" },
  { value: "circular", label: "Circular", radius: "50%" },
];
export const STORE_TEMPLATES = [
  { value: "catalogo", label: "Catálogo", description: "Tarjetas en grilla para explorar servicios y ofertas." },
  { value: "editorial", label: "Editorial", description: "Una lista amplia con imágenes y precios destacados." },
  { value: "vitrina", label: "Vitrina", description: "El primer servicio ocupa un espacio protagonista." },
];
export const STORE_VARIANTS = [
  { value: "clara", label: "Clara", background: "#f7f8fa", surface: "#ffffff", ink: "#18232d", muted: "#526273", border: "#dce3e9", accent: "#245a81", onAccent: "#ffffff" },
  { value: "calida", label: "Cálida", background: "#f8f1e7", surface: "#fffaf2", ink: "#38291f", muted: "#715b49", border: "#e3d3c2", accent: "#91462d", onAccent: "#ffffff" },
  { value: "oscura", label: "Oscura", background: "#161b22", surface: "#222a34", ink: "#f2f5f8", muted: "#b7c4d1", border: "#394653", accent: "#8bc9ef", onAccent: "#142331" },
];
export function storeVariables(variant) {
  const v = STORE_VARIANTS.find(item => item.value === variant) ?? STORE_VARIANTS[0];
  return {
    "--store-bg": v.background, "--store-surface": v.surface, "--store-ink": v.ink,
    "--store-muted": v.muted, "--store-border": v.border, "--store-accent": v.accent,
    "--store-on-accent": v.onAccent,
  };
}
export function storeTheme(raw) {
  return {
    plantilla_tienda: STORE_TEMPLATES.find(t => t.value === raw?.plantilla_tienda)?.value ?? "original",
    variante_tienda: STORE_VARIANTS.find(v => v.value === raw?.variante_tienda)?.value ?? "clara",
  };
}
export const DEFAULT_APPEARANCE = {
  plantilla_tienda: "original",
  variante_tienda: "clara",
  forma_tarjetas: "original",
  forma_icono: "original",
};
export const TURNITS_GREEN = "#1B6B1A";
export const DEFAULT_BOOKING_THEME = {
  primario: "#292929",
  secundario: "#666666",
  fondo: "#FFFFFF",
  texto: "#181818",
  acento: "#292929",
};

const legacyBookingTheme = {
  primario: "#6366F1",
  secundario: "#8B5CF6",
  fondo: "#F9FAFB",
  texto: "#111827",
  acento: "#EC4899",
};

export function bookingTheme(raw, allowCustom = true) {
  const base = { ...DEFAULT_BOOKING_THEME, ...DEFAULT_APPEARANCE };
  if (!allowCustom || !raw) return base;
  const isLegacyDefault = Object.entries(legacyBookingTheme)
    .every(([key, value]) => String(raw[key] || "").toUpperCase() === value);
  const colors = Object.fromEntries(Object.keys(DEFAULT_BOOKING_THEME)
    .filter(key => typeof raw[key] === "string" && /^#[0-9a-f]{6}$/i.test(raw[key]))
    .map(key => [key, raw[key]]));
  if (colors.primario && !colors.acento) colors.acento = colors.primario;
  return {
    ...base,
    ...(isLegacyDefault ? {} : colors),
    ...storeTheme(raw),
    forma_tarjetas: CARD_SHAPES.find(item => item.value === raw.forma_tarjetas)?.value ?? base.forma_tarjetas,
    forma_icono: ICON_SHAPES.find(item => item.value === raw.forma_icono)?.value ?? base.forma_icono,
  };
}
export function cardRadius(shape, fallback = "18px") {
  return CARD_SHAPES.find((s) => s.value === shape)?.radius ?? fallback;
}
export function iconRadius(shape, fallback = "50%") {
  return ICON_SHAPES.find((s) => s.value === shape)?.radius ?? fallback;
}
export function appearanceChanges(raw) {
  const data = {};
  for (const [key, options] of [
    ["forma_tarjetas", CARD_SHAPES],
    ["forma_icono", ICON_SHAPES],
  ]) {
    if (!Object.hasOwn(raw, key)) continue;
    if (!options.some((option) => option.value === raw[key]))
      throw new Error("Revisá la forma de las tarjetas y del ícono.");
    data[key] = raw[key];
  }
  for (const [key, values] of [
    ["plantilla_tienda", ["original", ...STORE_TEMPLATES.map(t => t.value)]],
    ["variante_tienda", STORE_VARIANTS.map(v => v.value)],
  ]) {
    if (!Object.hasOwn(raw, key)) continue;
    if (!values.includes(raw[key])) throw new Error("Revisá la plantilla y la variante de la tienda.");
    data[key] = raw[key];
  }
  return data;
}
