export type MembershipTickets = {
    id: string
    membresia_id: string | null
    nombre: string
    servicios: Record<string, number>
    productos: Record<string, number>
    profesional_ids: string[]
    vence_at: string
}

export function ticketCount(items: Record<string, number>) {
    return Object.values(items).reduce((sum, amount) => sum + amount, 0)
}

export async function fetchMembershipTickets(api: string, slug: string, authorization: string, signal?: AbortSignal): Promise<MembershipTickets[]> {
    const response = await fetch(`${api}/membresias/${encodeURIComponent(slug)}/tickets`, { headers: { Authorization: authorization }, signal, cache: "no-store" })
    const result = await response.json()
    if (!response.ok || !result.success) throw new Error(result.error || "No pudimos consultar tus tickets.")
    return result.planes
}

export function allocateServiceTickets(
    plans: MembershipTickets[],
    bookings: { servicio_id: string; equipo_id: string | null; fecha: string; hora: string; promocion_id: string | null }[],
): string[] | null {
    if (!bookings.length || bookings.some(item => !item.fecha || !item.hora || item.promocion_id)) return null
    const tickets = plans.flatMap(plan => Object.entries(plan.servicios).flatMap(([service, count]) =>
        Array.from({ length: Math.min(count, bookings.length) }, () => ({ plan, service }))))
    const matched: (number | undefined)[] = []
    const assign = (index: number, seen: Set<number>): boolean => {
        const item = bookings[index]
        const starts = Date.parse(`${item.fecha}T${item.hora.slice(0, 5)}:00-03:00`)
        return tickets.some(({ plan, service }, i) => {
            if (seen.has(i) || service !== item.servicio_id || !(starts < Date.parse(plan.vence_at)) ||
                (plan.profesional_ids.length > 0 && (!item.equipo_id || !plan.profesional_ids.includes(item.equipo_id)))) return false
            seen.add(i)
            const previous = matched[i]
            if (previous !== undefined && !assign(previous, seen)) return false
            matched[i] = index
            return true
        })
    }
    if (!bookings.every((_, index) => assign(index, new Set()))) return null
    const periods: string[] = []
    matched.forEach((index, i) => { if (index !== undefined) periods[index] = tickets[i].plan.id })
    return periods
}
