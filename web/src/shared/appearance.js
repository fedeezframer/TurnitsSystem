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
  { value: "equilibrada", label: "Equilibrada", description: "Portada y secciones con espacio para explorar." },
  { value: "compacta", label: "Compacta", description: "Servicios y promociones juntos, con menos espacio vertical." },
  { value: "inmersiva", label: "Inmersiva", description: "Portada amplia y fotografías protagonistas." },
];
export const STORE_FONTS = [
  { value: "editorial", label: "Editorial", sample: "Corte de pelo" },
  { value: "moderna", label: "Moderna", sample: "Corte de pelo" },
  { value: "suave", label: "Suave", sample: "Corte de pelo" },
  { value: "clasica", label: "Clásica", sample: "Corte de pelo" },
  { value: "expresiva", label: "Expresiva", sample: "Corte de pelo" },
];
export function storeVariables(variant, theme = {}) {
  const background = /^#[0-9a-f]{6}$/i.test(theme.fondo || "") ? theme.fondo : "#ffffff";
  const ink = /^#[0-9a-f]{6}$/i.test(theme.texto || "") ? theme.texto : "#181818";
  const accent = /^#[0-9a-f]{6}$/i.test(theme.acento || "") ? theme.acento : "#292929";
  const channels = accent.slice(1).match(/../g).map(hex => {
    const n = parseInt(hex, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  const onAccent = luminance > 0.179 ? "#111111" : "#ffffff";
  return { "--store-bg": background, "--store-surface": "color-mix(in srgb, " + background + " 96%, " + ink + ")",
    "--store-ink": ink, "--store-muted": "color-mix(in srgb, " + ink + " 68%, " + background + ")",
    "--store-border": "color-mix(in srgb, " + ink + " 18%, " + background + ")",
    "--store-accent": accent, "--store-on-accent": onAccent };
}
export function storeTheme(raw) {
  const legacy = { clara: "equilibrada", calida: "compacta", oscura: "inmersiva" };
  const variant = legacy[raw?.variante_tienda] || raw?.variante_tienda;
  return {
    plantilla_tienda: STORE_TEMPLATES.find(t => t.value === raw?.plantilla_tienda)?.value ?? "original",
    variante_tienda: STORE_VARIANTS.find(v => v.value === variant)?.value ?? "equilibrada",
    fuente_tienda: STORE_FONTS.find(f => f.value === raw?.fuente_tienda)?.value ?? "editorial",
  };
}
export const DEFAULT_APPEARANCE = {
  plantilla_tienda: "original",
  variante_tienda: "equilibrada",
  fuente_tienda: "editorial",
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
    ["variante_tienda", [...STORE_VARIANTS.map(v => v.value), "clara", "calida", "oscura"]],
    ["fuente_tienda", STORE_FONTS.map(f => f.value)],
  ]) {
    if (!Object.hasOwn(raw, key)) continue;
    if (!values.includes(raw[key])) throw new Error("Revisá la plantilla y la variante de la tienda.");
    data[key] = raw[key];
  }
  return data;
}
