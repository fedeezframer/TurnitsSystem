export type CardShape = "original" | "rectas" | "suaves" | "redondeadas";
export type IconShape = "original" | "cuadrado" | "redondeado" | "circular";
export type BusinessAppearance = {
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
