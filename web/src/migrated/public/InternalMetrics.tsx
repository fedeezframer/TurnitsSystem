import { useEffect, useState } from "react";
import InternalExpenses from "./InternalExpenses";
import "./internal-metrics.css";

type Activity = { bookings: number; revenue: number; collected: number; credits: number | null; lastBooking: string | null };
type Customer = { id: string; nombre_persona: string; apellido: string; email: string; activo: boolean; email_verificado: boolean; created_at: string; bookings: number };
type Business = { id: string; slug: string; business_name: string; email: string; plan: string; activo: boolean; creado: string; fecha_vencimiento: string | null; tiene_mp: boolean };
type Metrics = {
  days: number; first: string; today: string; revenue: number; manual: number; automatic: number;
  creditRevenue: number; commissionRevenue: number; platformRevenue: number;
  totalPayments: number; payingBusinesses: number; unmatched: number; bookings: number;
  activeBusinesses: number; activeCustomers: number; enabledCustomers: number;
  firstBookingBusinesses?: number; activeBusinessesLast7?: number;
  daily: { date: string; revenue: number; payments: number }[];
  recent: { id: string; slug: string; date: string; amount: number; plan: string; automatic: boolean }[];
  customers: Customer[]; business: Record<string, Activity>;
};

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
const showDate = (value: string) => date.format(new Date(value.length === 10 ? value + "T12:00:00-03:00" : value));
const pageSize = 15;
type Sort = "bookings" | "collected" | "credits" | "revenue";

export default function InternalMetrics({ api, token, businesses, updated }: {
  api: string; token: string; businesses: Business[]; updated: number;
}) {
  const [days, setDays] = useState(0);
  const [from, setFrom] = useState("");
  const [metrics, setMetrics] = useState<{ key: string; data: Metrics } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<"businesses" | "customers">("businesses");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("bookings");
  const [page, setPage] = useState(0);

  const query = days === -1 ? new URLSearchParams({ days: "0", desde: from }).toString() : new URLSearchParams({ days: String(days) }).toString();
  useEffect(() => {
    if (days === -1 && !from) return;
    const controller = new AbortController();
    fetch(api + "/internal/metricas?" + query, {
      headers: { Authorization: "Bearer " + token }, signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error("metrics");
      const result = await response.json();
      setMetrics({ key: query, data: result.metrics });
      setFailed(false);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [api, token, days, from, query, updated, attempt]);

  const data = metrics?.key === query ? metrics.data : null;
  const needle = search.trim().toLowerCase();
  const people = kind === "businesses"
    ? businesses.map(b => ({
        id: b.id, name: b.business_name || b.slug, email: b.email, detail: "/" + b.slug,
        enabled: b.activo, joined: b.creado, bookings: data?.business[b.slug]?.bookings || 0,
        collected: data?.business[b.slug]?.collected ?? 0, credits: data?.business[b.slug]?.credits ?? null,
        revenue: data?.business[b.slug]?.revenue || 0, extra: b.plan + " · " + (b.tiene_mp ? "MP conectado" : "MP pendiente"),
        last: data?.business[b.slug]?.lastBooking || b.fecha_vencimiento,
        lastLabel: data?.business[b.slug]?.lastBooking ? "Última reserva" : "Vencimiento",
      }))
    : (data?.customers || []).map(c => ({
        id: c.id, name: c.nombre_persona + " " + (c.apellido || ""), email: c.email, detail: "",
        enabled: c.activo, joined: c.created_at, bookings: c.bookings, revenue: null, collected: null, credits: null,
        extra: c.email_verificado ? "Correo verificado" : "Correo pendiente", last: null, lastLabel: "",
      }));
  const sortKey = kind === "businesses" ? sort : "bookings";
  const filtered = people
    .filter(p => [p.name, p.email, p.detail].some(value => value?.toLowerCase().includes(needle)))
    .sort((a, b) => (b[sortKey] ?? -1) - (a[sortKey] ?? -1) || a.name.localeCompare(b.name, "es-AR"));
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const max = Math.max(1, ...((data?.daily || []).map(day => day.revenue)));

  return <section className="internal-metrics" aria-label="Métricas de Turnits">
    <header>
      <div><h2>Ingresos y actividad</h2>{data && <p>{showDate(data.first)} al {showDate(data.today)} · Argentina</p>}</div>
      <label>Período <select value={days} onChange={e => { setDays(Number(e.target.value)); setPage(0); setFailed(false); }}>
        <option value={0}>Mes actual</option>
        <option value={7}>7 días</option><option value={30}>30 días</option><option value={90}>90 días</option>
        <option value={-1}>Desde una fecha</option>
      </select></label>
      {days === -1 && <label>Desde <input type="date" max={metrics?.data.today} value={from}
        onChange={event => { setFrom(event.target.value); setPage(0); setFailed(false); }} /></label>}
    </header>
    {failed && <p role="alert">No se pudieron actualizar las métricas. <button onClick={() => setAttempt(attempt + 1)}>Reintentar</button></p>}
    {!data && !failed && <p role="status">{days === -1 && !from ? "Elegí la fecha de inicio." : "Cargando métricas…"}</p>}
    {data && <>
      <div className="internal-kpis">
        <article className="internal-kpi-primary"><span>Ingresos brutos de Turnits</span><strong>{money.format(data.platformRevenue)}</strong><small>Planes, créditos y comisiones cobradas</small></article>
        <article><span>Ingresos brutos por planes</span><strong>{money.format(data.revenue)}</strong><small>{data.totalPayments} cobros · {data.payingBusinesses} negocios pagadores</small></article>
        <article><span>Comisiones cobradas</span><strong>{money.format(data.commissionRevenue)}</strong></article>
        <article><span>Venta de créditos</span><strong>{money.format(data.creditRevenue)}</strong></article>
        <article><span>Negocios con actividad</span><strong>{data.activeBusinesses}</strong><small>{data.bookings} turnos sin cancelar</small></article>
        {data.firstBookingBusinesses !== undefined && <article><span>Negocios con su primer turno</span><strong>{data.firstBookingBusinesses}</strong><small>Primer turno atendible en el período</small></article>}
        {data.activeBusinessesLast7 !== undefined && <article><span>Negocios activos en 7 días</span><strong>{data.activeBusinessesLast7}</strong><small>Con turnos confirmados o completados</small></article>}
        <article><span>Clientes con actividad</span><strong>{data.activeCustomers}</strong><small>{data.enabledCustomers} cuentas habilitadas de {data.customers.length}</small></article>
      </div>
      {data.unmatched > 0 && <p role="status">{data.unmatched} cobros acreditados sin importe conciliado quedan fuera del total.</p>}
      <div className="internal-metrics-grid">
        <article>
          <h3>Cobros de planes por día</h3>
          {data.revenue > 0 ? <div className="internal-bars" role="group" aria-label="Ingresos diarios en pesos argentinos">
            {data.daily.map(day => <div key={day.date} className="internal-day" title={showDate(day.date) + " · " + money.format(day.revenue)}>
              <span className="internal-bar" style={{ height: (day.revenue / max * 100) + "%" }} />
            </div>)}
          </div> : <p>Sin cobros conciliados para este período.</p>}
          <details><summary>Ver valores por día</summary>
            <div className="internal-table"><table><thead><tr><th>Fecha</th><th>Cobros</th><th>Importe</th></tr></thead><tbody>
              {[...data.daily].reverse().map(d => <tr key={d.date}><td>{showDate(d.date)}</td><td>{d.payments}</td><td>{money.format(d.revenue)}</td></tr>)}
            </tbody></table></div>
          </details>
        </article>
        <InternalExpenses key={days} revenue={data.platformRevenue} first={data.first} today={data.today} />
      </div>
      <article>
        <h3>Últimos cobros acreditados</h3>
        {!data.recent.length ? <p>Sin cobros conciliados para mostrar.</p> : <div className="internal-table"><table>
          <thead><tr><th>Fecha</th><th>Negocio</th><th>Plan</th><th>Origen</th><th>Importe</th></tr></thead>
          <tbody>{data.recent.map(p => <tr key={p.id}><td>{showDate(p.date)}</td><td>{p.slug}</td><td>{p.plan}</td><td>{p.automatic ? "Renovación" : "Compra"}</td><td>{money.format(p.amount)}</td></tr>)}</tbody>
        </table></div>}
      </article>
      <article>
        <h3>Detalle de cuentas</h3>
        <div className="internal-filters">
          <label>Tipo <select value={kind} onChange={e => { setKind(e.target.value === "customers" ? "customers" : "businesses"); setPage(0); }}>
            <option value="businesses">Negocios</option><option value="customers">Clientes</option>
          </select></label>
          <label>Buscar <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="Nombre, correo o usuario" /></label>
          {kind === "businesses" && <label>Ordenar de mayor a menor <select value={sort} onChange={e => { setSort(e.target.value as Sort); setPage(0); }}>
            <option value="bookings">Turnos</option><option value="collected">Ingresos del negocio</option>
            <option value="credits">Créditos disponibles</option><option value="revenue">Cobros de plan</option>
          </select></label>}
        </div>
        {kind === "businesses" && <p><small>Los turnos se agrupan por fecha agendada. Los ingresos del negocio suman los pagos registrados en esos turnos. Los créditos muestran el saldo actual para turnos manuales.</small></p>}
        {!filtered.length ? <p>No hay cuentas para mostrar.</p> : <div className="internal-table"><table>
          <thead><tr><th>Cuenta</th><th>Estado</th><th>Turnos</th>{kind === "businesses" && <><th>Ingresos del negocio</th><th>Créditos disponibles</th><th>Cobros de plan</th></>}</tr></thead>
          <tbody>{filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(p => <tr key={p.id}>
            <td><details><summary>{p.name}</summary><div>{p.email}</div>{p.detail && <div>{p.detail}</div>}
              <small>{p.joined && "Alta: " + showDate(p.joined)} · {p.extra}{p.last && " · " + p.lastLabel + ": " + showDate(p.last)}</small>
            </details></td>
            <td>{p.enabled ? "Habilitada" : "Desactivada"}</td><td>{p.bookings}</td>
            {kind === "businesses" && <><td>{money.format(p.collected ?? 0)}</td><td>{p.credits ?? "—"}</td><td>{money.format(p.revenue ?? 0)}</td></>}
          </tr>)}</tbody>
        </table></div>}
        {lastPage > 0 && <div className="internal-filters">
          <button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Anterior</button>
          <span>Página {currentPage + 1} de {lastPage + 1}</span>
          <button disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>Siguiente</button>
        </div>}
      </article>
    </>}
  </section>;
}
