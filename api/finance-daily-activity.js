// Daily amounts use the existing payment calculation. Durations are reserved
// minutes for attended appointments, so missing durations remain unknown.
export function financeDailyActivity(attended, payment) {
  const days = new Map()
  for (const turn of attended) {
    const date = String(turn.fecha || "").slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const day = days.get(date) || { fecha: date, facturado: 0, minutosReservados: 0, sinDuracion: 0, turnos: 0 }
    day.facturado += Number(payment(turn).bruto || 0) / 100
    day.turnos++
    const duration = Number(turn.duracion_reservada)
    if (Number.isFinite(duration) && duration > 0) day.minutosReservados += duration
    else day.sinDuracion++
    days.set(date, day)
  }
  return [...days.values()].sort((a, b) => a.fecha.localeCompare(b.fecha))
}
