import { useState } from "react";
import type { FormEvent } from "react";

type Expense = { id: string; description: string; date: string; cents: number };
type Draft = { id?: string; description: string; date: string; amount: string };
const storageKey = "turnits.internal.expenses.v1";
const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const percent = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 1 });
const showDate = (date: string) => date.split("-").reverse().join("/");

function readExpenses(): Expense[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(saved) ? saved.filter(expense => expense &&
      typeof expense.id === "string" && typeof expense.description === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(expense.date) &&
      Number.isSafeInteger(expense.cents) && expense.cents > 0) : [];
  } catch {
    return [];
  }
}

export default function InternalExpenses({ revenue, first, today }: {
  revenue: number; first: string; today: string;
}) {
  const [expenses, setExpenses] = useState(readExpenses);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const periodExpenses = expenses.filter(expense => expense.date >= first && expense.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date));
  const totalCents = periodExpenses.reduce((total, expense) => total + expense.cents, 0);
  const profitCents = Math.round(revenue * 100) - totalCents;

  function persist(next: Expense[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      setError("No se pudo guardar el cambio en este navegador.");
      return false;
    }
    setExpenses(next);
    setError("");
    return true;
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const cents = Math.round(Number(draft.amount.replace(",", ".")) * 100);
    const description = draft.description.trim();
    if (!description || !Number.isSafeInteger(cents) || cents <= 0 || draft.date < first || draft.date > today) {
      setError("Completá la descripción, un importe mayor a cero y una fecha del período.");
      return;
    }
    const expense = { id: draft.id ?? crypto.randomUUID(), description, date: draft.date, cents };
    const next = draft.id ? expenses.map(item => item.id === draft.id ? expense : item) : [...expenses, expense];
    if (persist(next)) setDraft(null);
  }

  return <article className="internal-profit">
    <div className="internal-profit-heading">
      <div>
        <h3>Resultado estimado del período</h3>
        <strong className="internal-profit-value" data-negative={profitCents < 0}>{money.format(profitCents / 100)}</strong>
      </div>
      {!draft && <button type="button" className="internal-primary" onClick={() => {
        setError("");
        setDraft({ description: "", date: today, amount: "" });
      }}>+ Cargar gasto</button>}
    </div>
    <dl className="internal-profit-totals">
      <div><dt>Ingresos de la vista</dt><dd>{money.format(revenue)}</dd></div>
      <div><dt>Gastos del período</dt><dd>{money.format(totalCents / 100)}</dd></div>
      {totalCents > 0 && <div><dt>ROI estimado</dt><dd>{percent.format(profitCents / totalCents)}</dd></div>}
    </dl>
    {draft && <form className="internal-expense-form" onSubmit={save}>
      <h4>{draft.id ? "Editar gasto" : "Cargar gasto"}</h4>
      <label>Descripción
        <input autoFocus required maxLength={120} value={draft.description} placeholder="Ej. Hosting de Turnits"
          onChange={event => setDraft({ ...draft, description: event.target.value })} />
      </label>
      <div className="internal-expense-fields">
        <label>Monto (ARS)
          <input required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" value={draft.amount} placeholder="0,00"
            onChange={event => setDraft({ ...draft, amount: event.target.value })} />
        </label>
        <label>Fecha
          <input required type="date" min={first} max={today} value={draft.date}
            onChange={event => setDraft({ ...draft, date: event.target.value })} />
        </label>
      </div>
      <div className="internal-expense-actions">
        <button type="button" onClick={() => { setDraft(null); setError(""); }}>Cancelar</button>
        <button className="internal-primary" type="submit">Guardar gasto</button>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
    {periodExpenses.length > 0 ? <ul className="internal-expenses">
      {periodExpenses.map(expense => <li key={expense.id}>
        <div><b>{expense.description}</b><small>{showDate(expense.date)}</small></div>
        <strong>{money.format(expense.cents / 100)}</strong>
        <div className="internal-expense-actions">
          <button type="button" disabled={!!draft} aria-label={`Editar ${expense.description}`} onClick={() => {
            setError("");
            setDraft({ ...expense, amount: (expense.cents / 100).toFixed(2) });
          }}>Editar</button>
          <button type="button" disabled={!!draft} aria-label={`Eliminar ${expense.description}`} onClick={() => {
            if (window.confirm(`¿Eliminar el gasto «${expense.description}»?`)) {
              persist(expenses.filter(item => item.id !== expense.id));
            }
          }}>Eliminar</button>
        </div>
      </li>)}
    </ul> : <p><small>Sin gastos cargados. La estimación parte de los ingresos brutos.</small></p>}
    <small>Gastos generales guardados solo en este navegador. El resultado usa los ingresos de la vista y no es una conciliación contable.</small>
  </article>;
}
