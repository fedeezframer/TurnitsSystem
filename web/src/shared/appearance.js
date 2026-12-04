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
export const DEFAULT_APPEARANCE = {
  forma_tarjetas: "original",
  forma_icono: "original",
};
export const TURNITS_GREEN = "#1B6B1A";
export const DEFAULT_BOOKING_THEME = {
  primario: TURNITS_GREEN,
  secundario: "#6B7280",
  fondo: "#FFFFFF",
  texto: "#111827",
  acento: TURNITS_GREEN,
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
  return data;
}
