// All panel appointment dates are business dates in Argentina, not the device's timezone.
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit",
})
export function dashboardUpcoming(turnos, now = Date.now()) {
    if (!Array.isArray(turnos)) return []
    const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(now)).map(p => [p.type, p.value]))
    const today = `${parts.year}-${parts.month}-${parts.day}`
    return turnos.flatMap(turno => {
        if (!turno || turno.fecha !== today || turno.ausente === true || !["confirmado", "pendiente"].includes(turno.estado)) return []
        const hour = String(turno.hora || "").slice(0, 5)
        if (!/^\d{2}:\d{2}$/.test(hour)) return []
        const start = Date.parse(`${today}T${hour}:00-03:00`)
        if (!Number.isFinite(start)) return []
        const duration = [turno.duracion_reservada, turno.duracion].map(Number).find(d => Number.isFinite(d) && d > 0) || 30
        if (turno.estado === "pendiente" && start < now) return []
        if (turno.estado === "confirmado" && start + duration * 60000 <= now) return []
        return [{ ...turno, dashboardStatus: turno.estado === "pendiente" ? "Pendiente" : start <= now ? "En curso" : "Confirmado" }]
    }).sort((a, b) => String(a.hora).localeCompare(String(b.hora))).slice(0, 5)
}

export function hasKnownPrice(value) {
    return (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) && Number.isFinite(Number(value))
}
