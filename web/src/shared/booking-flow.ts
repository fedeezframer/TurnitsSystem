export const BOOKING_STEP_ORDER = ["sucursal", "profesional", "servicio", "fecha", "hora", "checkout"];
const SERVICE_FIRST_ORDER = ["servicio", "sucursal", "profesional", "fecha", "hora", "checkout"];

export function onlyBookableBranch<T extends { equipo_ids?: string[]; sin_equipo?: boolean }>(branches: T[]): T | undefined {
  const bookable = branches.filter(branch => branch.equipo_ids?.length || branch.sin_equipo);
  return bookable.length === 1 ? bookable[0] : undefined;
}

export function bookingSteps(options: {
  offer: boolean;
  branchCount: number;
  branchPinned: boolean;
  professionalCount: number;
  professionalPinned: boolean;
  serviceResolved: boolean;
  serviceFirst?: boolean;
}) {
  if (options.offer) return ["checkout"];
  const order = options.serviceFirst ? SERVICE_FIRST_ORDER : BOOKING_STEP_ORDER;
  return order.filter(step =>
    step === "sucursal" ? options.branchCount > 1 && !options.branchPinned :
    step === "profesional" ? options.professionalCount > 1 && !options.professionalPinned :
    step === "servicio" ? !options.serviceResolved : true
  );
}

// A step can disappear when its only option finishes loading. Continue forwards
// instead of restarting at the branch picker, including after back navigation.
export function resolveBookingStep(current: string, steps: string[], serviceFirst = false) {
  if (steps.includes(current)) return current;
  const order = serviceFirst ? SERVICE_FIRST_ORDER : BOOKING_STEP_ORDER;
  return steps.find(step => order.indexOf(step) >= order.indexOf(current)) || steps.at(-1) || "";
}

type ScheduledBooking = { id: string; fecha: string; hora: string; duracion: number }
type AvailableSlot = { hora: string; lleno: boolean; disponibles: number }

const minutesOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export function firstSlotAfterBasket<T extends AvailableSlot>(
  date: string,
  slots: T[],
  basket: ScheduledBooking[],
  editingId: string | null,
  afterMinute = -1,
): T | undefined {
  let earliest = 0
  for (const item of basket) {
    if (item.id === editingId || !item.fecha || !item.hora) continue
    if (item.fecha > date) return undefined
    if (item.fecha === date) earliest = Math.max(earliest, minutesOfDay(item.hora) + item.duracion)
  }
  return slots.filter(slot => {
    const start = minutesOfDay(slot.hora)
    return !slot.lleno && slot.disponibles > 0 && start >= earliest && start > afterMinute
  }).sort((a, b) => a.hora.localeCompare(b.hora))[0]
}
