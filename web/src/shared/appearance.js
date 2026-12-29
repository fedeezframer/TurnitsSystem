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
  { value: "suave", label: "Suave", sample: "Tu próximo turno" },
  { value: "moderna", label: "Moderna", sample: "Tu próximo turno" },
  { value: "editorial", label: "Editorial", sample: "Tu próximo turno" },
  { value: "clasica", label: "Clásica", sample: "Tu próximo turno" },
  { value: "expresiva", label: "Expresiva", sample: "Tu próximo turno" },
];
export function storeVariables(variant, theme = {}) {
  const background = /^#[0-9a-f]{6}$/i.test(theme.fondo || "") ? theme.fondo : "#ffffff";
  const ink = /^#[0-9a-f]{6}$/i.test(theme.texto || "") ? theme.texto : "#181818";
  const accent = /^#[0-9a-f]{6}$/i.test(theme.acento || "") ? theme.acento : "#292929";
  const button = /^#[0-9a-f]{6}$/i.test(theme.primario || "") ? theme.primario : accent;
  const contrastText = color => {
    const channels = color.slice(1).match(/../g).map(hex => {
      const n = parseInt(hex, 16) / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    });
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    return luminance > 0.179 ? "#111111" : "#ffffff";
  };
  return { "--store-bg": background, "--store-surface": "color-mix(in srgb, " + background + " 96%, " + ink + ")",
    "--store-ink": ink, "--store-muted": "color-mix(in srgb, " + ink + " 68%, " + background + ")",
    "--store-border": "color-mix(in srgb, " + ink + " 18%, " + background + ")",
    "--store-accent": accent, "--store-on-accent": contrastText(accent),
    "--store-button": button, "--store-on-button": contrastText(button) };
}
const STORE_COPY_LIMITS = { portada_titulo: 120, portada_texto: 300, ofertas_titulo: 90, promos_titulo: 90, servicios_titulo: 90, categorias_titulo: 90, disponibilidad_titulo: 90 };
function storeContent(raw, strict = false) {
  const result = {};
  const fail = () => { if (strict) throw new Error("Revisá los textos y las imágenes de la tienda."); };
  if (raw == null) return result;
  if (typeof raw !== "object" || Array.isArray(raw)) { fail(); return result; }
  for (const [key, limit] of Object.entries(STORE_COPY_LIMITS)) {
    if (!Object.hasOwn(raw, key)) continue;
    if (typeof raw[key] !== "string" || raw[key].length > limit) { fail(); continue; }
    result[key] = raw[key].trim();
  }
  if (Object.hasOwn(raw, "colores_texto")) {
    const colors = raw.colores_texto;
    if (!colors || typeof colors !== "object" || Array.isArray(colors)) {
      fail();
    } else {
      result.colores_texto = {};
      for (const [key, color] of Object.entries(colors)) {
        if (!Object.hasOwn(STORE_COPY_LIMITS, key) || typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) {
          fail();
          continue;
        }
        result.colores_texto[key] = color.toLowerCase();
      }
    }
  }
  const image = value => typeof value === "string" && value.length <= 2048 && (!value || /^https:\/\/[^\s]+$/i.test(value));
  for (const key of ["portada_imagen", "logo_encabezado"]) {
    if (!Object.hasOwn(raw, key)) continue;
    if (image(raw[key])) result[key] = raw[key]; else fail();
  }
  if (Object.hasOwn(raw, "servicios")) {
    if (!raw.servicios || typeof raw.servicios !== "object" || Array.isArray(raw.servicios) || Object.keys(raw.servicios).length > 100) { fail(); return result; }
    result.servicios = {};
    for (const [id, entry] of Object.entries(raw.servicios)) {
      if (!/^[a-z0-9_-]{1,80}$/i.test(id) || ["__proto__", "constructor", "prototype"].includes(id) || !entry || typeof entry !== "object" || Array.isArray(entry)) { fail(); continue; }
      const item = {};
      if (Object.hasOwn(entry, "titulo")) { if (typeof entry.titulo === "string" && entry.titulo.length <= 100) item.titulo = entry.titulo.trim(); else fail(); }
      if (Object.hasOwn(entry, "imagen")) { if (image(entry.imagen)) item.imagen = entry.imagen; else fail(); }
      result.servicios[id] = item;
    }
  }
  return result;
}
export function storeTheme(raw) {
  const legacy = { clara: "equilibrada", calida: "compacta", oscura: "inmersiva" };
  const variant = legacy[raw?.variante_tienda] || raw?.variante_tienda;
  return {
    plantilla_tienda: STORE_TEMPLATES.find(t => t.value === raw?.plantilla_tienda)?.value ?? "original",
    variante_tienda: STORE_VARIANTS.find(v => v.value === variant)?.value ?? "equilibrada",
    contenido_tienda: storeContent(raw?.contenido_tienda),
    fuente_tienda: STORE_FONTS.find(f => f.value === raw?.fuente_tienda)?.value ?? DEFAULT_APPEARANCE.fuente_tienda,
  };
}
export const DEFAULT_APPEARANCE = {
  plantilla_tienda: "original",
  variante_tienda: "equilibrada",
  fuente_tienda: "suave",
  contenido_tienda: {},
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
  if (Object.hasOwn(raw, "contenido_tienda")) data.contenido_tienda = storeContent(raw.contenido_tienda, true);
  return data;
}
