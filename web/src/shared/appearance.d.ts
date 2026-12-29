export type CardShape = "original" | "rectas" | "suaves" | "redondeadas";
export type IconShape = "original" | "cuadrado" | "redondeado" | "circular";
export type StoreTemplate = "original" | "catalogo" | "editorial" | "vitrina" | "minimals";
export type StoreVariant = "equilibrada" | "compacta" | "inmersiva";
export type StoreFont = "editorial" | "moderna" | "suave" | "clasica" | "expresiva";
export const STORE_TEMPLATES: { value: "original" | "catalogo" | "minimals"; label: string; description: string }[];
export type StoreSection = "offers" | "promotions" | "featured" | "categories" | "availability" | "publication-notice" | "works" | "memberships" | "services" | "products" | "reviews" | "final" | "contact" | "signup" | "footer";
export const STORE_VARIANTS: { value: StoreVariant; label: string; description: string; order: StoreSection[] }[];
export function storeSectionOrder(variant?: StoreVariant): StoreSection[];
export const STORE_FONTS: { value: StoreFont; label: string; sample: string }[];

export function storeVariables(variant?: StoreVariant, theme?: Partial<Record<"fondo" | "texto" | "acento" | "primario", string>>): Record<string, string>;
export function storeCopyColor(theme: BusinessAppearance & { fondo?: string; texto?: string; acento?: string }, key: StoreCopyKey): string;
export function storeTheme(raw?: Partial<BusinessAppearance> | null): Required<Pick<BusinessAppearance, "plantilla_tienda" | "variante_tienda" | "fuente_tienda" | "contenido_tienda">>;
export type StoreCopyKey = "portada_titulo" | "portada_texto" | "ofertas_titulo" | "promos_titulo" | "servicios_titulo" | "categorias_titulo" | "disponibilidad_titulo";
export type StoreContent = {
  colores_texto?: Partial<Record<StoreCopyKey, string>>;
  portada_titulo?: string; portada_texto?: string; portada_imagen?: string; logo_encabezado?: string;
  ofertas_titulo?: string; promos_titulo?: string; servicios_titulo?: string;
  categorias_titulo?: string; disponibilidad_titulo?: string;
  servicios?: Record<string, { titulo?: string; imagen?: string }>;
};
export type BusinessAppearance = {
  contenido_tienda?: StoreContent;
  plantilla_tienda?: StoreTemplate;
  variante_tienda?: StoreVariant;
  fuente_tienda?: StoreFont;
  forma_tarjetas?: CardShape;
  forma_icono?: IconShape;
};
export const CARD_SHAPES: {
  value: CardShape;
  label: string;
  radius: string | null;
}[];
export const ICON_SHAPES: {
  value: IconShape;
  label: string;
  radius: string | null;
}[];
export const DEFAULT_APPEARANCE: Required<BusinessAppearance>;
export const TURNITS_GREEN: string;
type BookingColors = Record<"primario" | "secundario" | "fondo" | "texto" | "acento", string>;
export const DEFAULT_BOOKING_THEME: BookingColors;
export function bookingTheme(raw?: (Partial<BookingColors> & BusinessAppearance) | null, allowCustom?: boolean): BookingColors & Required<BusinessAppearance>;
export function cardRadius(shape?: string, fallback?: string): string;
export function iconRadius(shape?: string, fallback?: string): string;
export function appearanceChanges(
  raw: Record<string, unknown>,
): BusinessAppearance;
