// Public business name and service labels verified for the Turnits account.
// All prices, people, bookings and aggregate numbers below are demo fixtures.
export const business = { name: "Turnits", productionPanel: "https://turnits.com/panel/turnits" }

export const services = [
  { name: "Corte de Pelo", duration: "40 min", price: 18000 },
  { name: "Corte de Pelo + Barba", duration: "1 h", price: 26500 },
  { name: "Global", duration: "1 h", price: 42000 },
  { name: "Mechitas", duration: "1 h", price: 36000 },
]

export const team = [
  { name: "Alex", role: "Administración", shifts: "Lun a vie · 09:00–17:00" },
  { name: "Martina", role: "Profesional", shifts: "Mar a sáb · 10:00–18:00" },
  { name: "Rocío", role: "Profesional", shifts: "Lun a vie · 12:00–20:00" },
]

export const clients = [
  { name: "Camila R.", visits: 5, lastVisit: "12 dic" },
  { name: "Mateo P.", visits: 3, lastVisit: "10 dic" },
  { name: "Lucía M.", visits: 8, lastVisit: "9 dic" },
  { name: "Julián A.", visits: 2, lastVisit: "7 dic" },
  { name: "Sofía L.", visits: 4, lastVisit: "5 dic" },
  { name: "Valentina S.", visits: 1, lastVisit: "3 dic" },
]

export type BookingStatus = "Confirmado" | "Pendiente" | "Atendido"
export type DemoBooking = { id: number; day: number; time: string; client: number; service: number; member: number; status: BookingStatus }

export const demoBookings: DemoBooking[] = [
  { id: 1, day: 0, time: "09:00", client: 4, service: 0, member: 0, status: "Atendido" },
  { id: 2, day: 0, time: "10:30", client: 0, service: 0, member: 1, status: "Confirmado" },
  { id: 3, day: 0, time: "11:15", client: 1, service: 1, member: 0, status: "Confirmado" },
  { id: 4, day: 0, time: "14:00", client: 2, service: 2, member: 2, status: "Pendiente" },
  { id: 5, day: 0, time: "15:30", client: 3, service: 3, member: 1, status: "Confirmado" },
  { id: 6, day: 1, time: "10:00", client: 4, service: 1, member: 0, status: "Confirmado" },
  { id: 7, day: 1, time: "12:30", client: 5, service: 2, member: 2, status: "Pendiente" },
  { id: 8, day: 2, time: "11:00", client: 2, service: 3, member: 1, status: "Confirmado" },
  { id: 9, day: -1, time: "09:30", client: 5, service: 0, member: 0, status: "Atendido" },
]

const endDate = new Date(2026, 11, 16, 12)
const weekday = new Intl.DateTimeFormat("es-AR", { weekday: "short" })
const shortDate = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short" })
const currency = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })

export const formatMoney = (value: number) => currency.format(value)

export function dateLabel(offset: number, withWeekday = false) {
  const date = new Date(endDate)
  date.setDate(date.getDate() + offset)
  return withWeekday ? `${weekday.format(date)} ${date.getDate()}` : shortDate.format(date)
}

const dailyTotals = [
  { income: 95000, bookings: 6 }, { income: 126000, bookings: 7 }, { income: 85000, bookings: 4 },
  { income: 137000, bookings: 7 }, { income: 73000, bookings: 4 }, { income: 114000, bookings: 6 },
  { income: 140500, bookings: 5 },
]

export function getPeriod(days: number) {
  const dates = Array.from({ length: days }, (_, index) => {
    const offset = index - days + 1
    const sample = dailyTotals[(dailyTotals.length + offset % dailyTotals.length - 1) % dailyTotals.length]
    return { ...sample, offset }
  })
  const totals = dates.reduce((sum, date) => ({ income: sum.income + date.income, bookings: sum.bookings + date.bookings }), { income: 0, bookings: 0 })
  const interval = days > 7 ? 5 : 1
  const bars = dates.filter((_, index) => index % interval === 0).map(date => {
    const group = dates.slice(date.offset + days - 1, date.offset + days - 1 + interval)
    return { label: dateLabel(date.offset, days === 7), income: group.reduce((sum, item) => sum + item.income, 0) }
  })
  return { ...totals, occupancy: Math.round(totals.bookings * 100 / (days * 8)), bars }
}
