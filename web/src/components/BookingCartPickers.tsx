import * as React from "react";
import "./BookingCartPickers.css";

function dateFromISO(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}
function dateToISO(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
function firstOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 12);
}
function PickerIcon({ type }: { type: "date" | "time" }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {type === "date" ? <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M7.5 3v4M16.5 3v4M3.5 10h17M8 14h2m4 0h2m-8 3h2" /></>
      : <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>}
  </svg>;
}

function PickerDialog({ title, subtitle, onClose, children }: {
  title: string; subtitle: string; onClose: () => void; children: React.ReactNode
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  React.useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    const selected = element.querySelector<HTMLButtonElement>('[data-selected="true"]:not(:disabled)');
    selected?.focus();
    return () => { if (element.open) element.close(); };
  }, []);
  return <dialog ref={dialog} className="bf-picker-dialog" aria-labelledby={titleId}
    onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="bf-picker-dialog-inner">
      <header className="bf-picker-dialog-header">
        <div><h2 id={titleId}>{title}</h2><p>{subtitle}</p></div>
        <button type="button" className="bf-picker-close" aria-label="Cerrar" onClick={onClose}>×</button>
      </header>
      {children}
    </div>
  </dialog>;
}

function PickerTrigger({ type, label, value, ariaLabel, disabled, onClick }: {
  type: "date" | "time"; label: string; value: string; ariaLabel: string; disabled?: boolean; onClick: () => void
}) {
  return <div className="bf-picker-field">
    <span className="bf-picker-label">{label}</span>
    <button type="button" className="bf-picker-trigger" aria-label={ariaLabel} aria-haspopup="dialog" disabled={disabled} onClick={onClick}>
      <PickerIcon type={type} /><span>{value || "Elegir"}</span>
      <svg className="bf-picker-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
    </button>
  </div>;
}

export function CartDatePicker({ value, minDate, index, onChange }: {
  value: string; minDate: string; index: number; onChange: (value: string) => void
}) {
  const [open, setOpen] = React.useState(false);
  const [month, setMonth] = React.useState(() => firstOfMonth(dateFromISO(value || minDate)));
  const first = firstOfMonth(month);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const monthLabel = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" }).format(first);
  const minMonth = firstOfMonth(dateFromISO(minDate));
  const move = (delta: number) => setMonth(new Date(first.getFullYear(), first.getMonth() + delta, 1, 12));
  return <>
    <PickerTrigger type="date" label="Fecha" value={value ? value.split("-").reverse().join("/") : ""}
      ariaLabel={"Cambiar fecha del turno " + index}
      onClick={() => { setMonth(firstOfMonth(dateFromISO(value || minDate))); setOpen(true); }} />
    {open && <PickerDialog title="Elegí una fecha" subtitle="Seleccioná el día de este turno." onClose={() => setOpen(false)}>
      <div className="bf-calendar-nav">
        <button type="button" aria-label="Mes anterior" disabled={first <= minMonth} onClick={() => move(-1)}>‹</button>
        <strong aria-live="polite">{monthLabel}</strong>
        <button type="button" aria-label="Mes siguiente" onClick={() => move(1)}>›</button>
      </div>
      <div className="bf-calendar-grid">
        {["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].map(day => <span className="bf-calendar-weekday" key={day}>{day}</span>)}
        {Array.from({ length: offset }, (_, i) => <span key={"blank-" + i} />)}
        {Array.from({ length: days }, (_, i) => {
          const date = dateToISO(new Date(first.getFullYear(), first.getMonth(), i + 1, 12));
          return <button type="button" key={date} disabled={date < minDate} data-selected={date === value}
            aria-pressed={date === value} aria-label={new Intl.DateTimeFormat("es-AR", { dateStyle: "full" }).format(dateFromISO(date))}
            onClick={() => { onChange(date); setOpen(false); }}>{i + 1}</button>;
        })}
      </div>
    </PickerDialog>}
  </>;
}

export function CartTimePicker({ value, times, index, disabled, loading, error, onChange }: {
  value: string; times: string[]; index: number; disabled: boolean; loading: boolean; error: string; onChange: (value: string) => void
}) {
  const [open, setOpen] = React.useState(false);
  const options = Array.from(new Set(times)).sort();
  return <>
    <PickerTrigger type="time" label="Hora" value={value ? value + " hs" : ""}
      ariaLabel={"Cambiar hora del turno " + index} disabled={disabled || loading} onClick={() => setOpen(true)} />
    {open && <PickerDialog title="Elegí un horario" subtitle="Estos son los horarios disponibles para ese día." onClose={() => setOpen(false)}>
      {loading ? <p className="bf-picker-message" role="status">Cargando horarios…</p>
        : error ? <p className="bf-picker-message" role="alert">{error}</p>
        : !options.length ? <p className="bf-picker-message" role="status">No hay horarios disponibles. Probá con otra fecha.</p>
        : <div className="bf-time-grid">{options.map(time =>
          <button type="button" key={time} data-selected={time === value} aria-pressed={time === value}
            onClick={() => { onChange(time); setOpen(false); }}>{time} hs</button>)}</div>}
    </PickerDialog>}
  </>;
}
