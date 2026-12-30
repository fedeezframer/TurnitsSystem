import * as React from "react"
import "./agenda-dias.css"

const dateFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "full", timeZone: "UTC" })
const monthFormat = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" })
const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const toDate = (day: string) => new Date(day + "T12:00:00Z")
const toIso = (date: Date) => date.toISOString().slice(0, 10)
export function shiftDay(iso: string, count: number) {
    const date = toDate(iso)
    date.setUTCDate(date.getUTCDate() + count)
    return toIso(date)
}
function shiftMonth(iso: string, count: number) {
    const date = toDate(iso.slice(0, 7) + "-01")
    date.setUTCMonth(date.getUTCMonth() + count)
    return toIso(date)
}

type CalendarProps = {
    today: string
    selected: string
    selectDay: (day: string) => void
    days: ReadonlyMap<string, readonly unknown[]>
    dateTrigger: React.MutableRefObject<HTMLButtonElement | null>
}

export function AgendaCalendar({ today, selected, selectDay, days, dateTrigger }: CalendarProps) {
    const lastDay = shiftDay(today, 30)
    const [browsedMonth, setBrowsedMonth] = React.useState("")
    const firstMonth = shiftMonth(today, 0)
    const month = selected ? selected.slice(0, 7) + "-01" : browsedMonth >= firstMonth && browsedMonth <= shiftMonth(lastDay, 0) ? browsedMonth : firstMonth
    function browseMonth(next: string) {
        setBrowsedMonth(next)
        selectDay("")
    }
    const prevMonth = shiftMonth(month, -1)
    const nextMonth = shiftMonth(month, 1)
    const offset = (toDate(month).getUTCDay() + 6) % 7
    const size = toDate(shiftDay(nextMonth, -1)).getUTCDate()
    return (
        <section className="agenda-calendar" aria-label="Calendario de reservas">
            <header className="agenda-calendar-head">
                <h2 aria-live="polite">{monthFormat.format(toDate(month))}</h2>
                <div className="agenda-calendar-controls">
                    <button type="button" className="agenda-today" onClick={event => { dateTrigger.current = event.currentTarget; setBrowsedMonth(firstMonth); selectDay(today) }}>Hoy</button>
                    <button type="button" aria-label="Mes anterior" disabled={prevMonth < firstMonth}
                        onClick={() => browseMonth(prevMonth)}>
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m10 3-5 5 5 5" /></svg>
                    </button>
                    <button type="button" aria-label="Mes siguiente" disabled={nextMonth > lastDay} onClick={() => browseMonth(nextMonth)}>
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m6 3 5 5-5 5" /></svg>
                    </button>
                </div>
            </header>
            <div className="agenda-calendar-grid">
                {weekdays.map(day => <span className="agenda-weekday" key={day} aria-hidden="true">{day}</span>)}
                {Array.from({ length: offset }, (_, index) => <span aria-hidden="true" key={`pad-${index}`} />)}
                {Array.from({ length: size }, (_, index) => {
                    const day = shiftDay(month, index)
                    const count = days.get(day)?.length || 0
                    const available = day >= today && day <= lastDay
                    return <button type="button" key={day} disabled={!available} aria-pressed={selected === day}
                        aria-current={day === today ? "date" : undefined}
                        aria-label={`${dateFormat.format(toDate(day))}${available ? `, ${count} ${count === 1 ? "reserva" : "reservas"}` : ""}`}
                        className="agenda-calendar-day" onClick={event => { dateTrigger.current = event.currentTarget; selectDay(day) }}>
                        <span>{index + 1}</span>
                        {count > 0 && <small aria-hidden="true">{count}<span> {count === 1 ? "reserva" : "reservas"}</span></small>}
                    </button>
                })}
            </div>
        </section>
    )
}
