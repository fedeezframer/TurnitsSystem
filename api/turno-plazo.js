export const PLAZO_TURNO_MS = 24 * 60 * 60 * 1000;
export const ERROR_PLAZO_TURNO = "Pasaron más de 24 horas desde el inicio del turno.";

export function edadTurno(fecha, hora, ahora = Date.now()) {
  return ahora - Date.parse(fecha + "T" + String(hora || "").slice(0, 5) + ":00-03:00");
}
