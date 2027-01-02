import { centavos, montoDelTurno } from "./booking-income.js";
import { scopedRows } from "./internal-business-scope.js";

const timeZone = "America/Argentina/Buenos_Aires";
const dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone });
const dayMs = 86400000;
const pageSize = 500;

async function readPages(query) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query().range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

async function byPayment(db, table, columns, payments, filter = query => query) {
  const rows = [];
  for (let index = 0; index < payments.length; index += 100) {
    const { data, error } = await filter(
      db.from(table).select(columns).in("payment_id", payments.slice(index, index + 100)),
    );
    if (error) throw error;
    rows.push(...data);
  }
  return new Map(rows.map(row => [row.payment_id, row]));
}

export async function loadInternalMetrics(db, days, now = new Date(), lookupLegacyPayment, desde, scope) {
  const today = dayFormat.format(now);
  const first = desde ?? (days === 0 ? today.slice(0, 7) + "-01"
    : new Date(Date.parse(today) - (days - 1) * dayMs).toISOString().slice(0, 10));
  const dayCount = (Date.parse(today) - Date.parse(first)) / dayMs + 1;
  const since = first + "T00:00:00-03:00";
  const [rawLedger, rawBookings, accounts, rawBusinesses, rawCreditSales, rawOfflineFees, rawOnlineFees, rawHistorial] = await Promise.all([
    readPages(() => db.from("renovaciones_procesadas")
      .select("payment_id,slug,created_at").gte("created_at", since).order("payment_id")),
    readPages(() => db.from("turnos")
      .select("id,slug,consumidor_id,fecha,estado,ausente,metodo_pago,pago_estado,monto_pagado,ajuste_cobro")
      .gte("fecha", first).lte("fecha", today)
      .order("id")),
    readPages(() => db.from("consumidores")
      .select("id,nombre_persona,apellido,email,activo,email_verificado,created_at").order("id")),
    readPages(() => db.from("usuarios").select("slug").order("id")),
    readPages(() => db.from("creditos_manuales_compras")
      .select("usuario_id,importe").gte("acreditado_at", since).is("revocado_at", null).order("id")),
    readPages(() => db.from("turnits_comision_cobros")
      .select("slug,importe").gte("paid_at", since).eq("estado", "pagada").order("id")),
    readPages(() => db.from("turnos")
      .select("slug,payment_id,comision_plataforma").gte("fecha_pago", since)
      .eq("pago_estado", "aprobado").eq("metodo_pago", "mercadopago")
      .gt("comision_plataforma", 0).order("id")),
    readPages(() => db.from("turnos").select("slug,fecha,ausente")
      .in("estado", ["confirmado", "completado"]).lte("fecha", today).order("id")),
  ]);
  const ledger = scopedRows(rawLedger, scope);
  const bookings = scopedRows(rawBookings, scope);
  const businesses = scopedRows(rawBusinesses, scope);
  const creditSales = scopedRows(rawCreditSales, scope, "usuario_id");
  const offlineFees = scopedRows(rawOfflineFees, scope);
  const onlineFees = scopedRows(rawOnlineFees, scope);
  const historial = scopedRows(rawHistorial, scope);
  const primeraActividad = new Map();
  const activosUltimosSiete = new Set();
  const haceSeisDias = new Date(Date.parse(today) - 6 * dayMs).toISOString().slice(0, 10);
  for (const turno of historial) {
    if (turno.ausente) continue;
    const primera = primeraActividad.get(turno.slug);
    if (!primera || turno.fecha < primera) primeraActividad.set(turno.slug, turno.fecha);
    if (turno.fecha >= haceSeisDias) activosUltimosSiete.add(turno.slug);
  }
  const payments = ledger.map(row => row.payment_id);
  const [purchases, installments] = await Promise.all([
    byPayment(db, "compras_planes", "payment_id,importe,plan", payments, query => query.eq("estado", "approved")),
    byPayment(db, "renovaciones_automaticas_cuotas",
      "payment_id,suscripcion:renovaciones_automaticas(importe,plan)", payments),
  ]);

  const missing = ledger.filter(row => !purchases.has(row.payment_id) && !installments.get(row.payment_id)?.suscripcion);
  const legacy = new Map();
  if (lookupLegacyPayment) {
    await Promise.all(missing.slice(-10).map(async row => {
      const payment = await lookupLegacyPayment(row);
      if (payment) legacy.set(row.payment_id, payment);
    }));
  }

  const daily = new Map(Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(Date.parse(first) + index * dayMs).toISOString().slice(0, 10);
    return [date, { date, revenue: 0, payments: 0 }];
  }));
  const business = new Map();
  const activityFor = slug => {
    if (!business.has(slug)) business.set(slug, { bookings: 0, revenue: 0, collected: 0, lastBooking: null, credits: null });
    return business.get(slug);
  };
  for (let start = 0; start < businesses.length; start += 12) {
    await Promise.all(businesses.slice(start, start + 12).map(async ({ slug }) => {
      const { data, error } = await db.rpc("saldo_creditos_manuales", { p_slug: slug });
      if (error) throw error;
      activityFor(slug).credits = data ? Number(data.incluidos) + Number(data.adicionales) : null;
    }));
  }
  const customer = new Map();
  const paying = new Set();
  const recent = [];
  let unmatched = 0;
  let manual = 0;
  let automatic = 0;
  for (const booking of bookings) {
    const activity = activityFor(booking.slug);
    activity.collected += montoDelTurno(booking);
    if (!["confirmado", "completado"].includes(booking.estado) || booking.ausente) continue;
    activity.bookings++;
    if (!activity.lastBooking || booking.fecha > activity.lastBooking) activity.lastBooking = booking.fecha;
    if (booking.consumidor_id) customer.set(booking.consumidor_id, (customer.get(booking.consumidor_id) || 0) + 1);
  }
  const activeBusinesses = [...business.values()].filter(activity => activity.bookings > 0).length;
  for (const payment of ledger) {
    const purchase = purchases.get(payment.payment_id) || legacy.get(payment.payment_id);
    const transaction = purchase || installments.get(payment.payment_id)?.suscripcion;
    const amount = Number(transaction?.importe);
    const bucket = daily.get(dayFormat.format(new Date(payment.created_at)));
    if (!bucket) continue;
    if (!Number.isFinite(amount) || amount <= 0) {
      unmatched++;
      continue;
    }
    bucket.revenue += amount;
    bucket.payments++;
    if (purchase) manual += amount;
    else automatic += amount;
    activityFor(payment.slug).revenue += amount;
    paying.add(payment.slug);
    recent.push({ id: payment.payment_id, slug: payment.slug, date: payment.created_at, amount, plan: transaction.plan, automatic: !purchase });
  }
  recent.sort((a, b) => b.date.localeCompare(a.date));
  const feesByPayment = new Map();
  for (const fee of onlineFees) {
    if (fee.payment_id && !feesByPayment.has(fee.payment_id)) {
      feesByPayment.set(fee.payment_id, centavos(fee.comision_plataforma));
    }
  }
  const creditRevenue = creditSales.reduce((sum, sale) => sum + centavos(sale.importe), 0) / 100;
  const commissionRevenue = (offlineFees.reduce((sum, fee) => sum + centavos(fee.importe), 0)
    + [...feesByPayment.values()].reduce((sum, amount) => sum + amount, 0)) / 100;
  for (const activity of business.values()) activity.collected /= 100;
  return {
    testBusinessesExcluded: scope?.includeTests ? 0 : scope?.testCount || 0,
    firstBookingBusinesses: [...primeraActividad.values()].filter(fecha => fecha >= first).length,
    activeBusinessesLast7: activosUltimosSiete.size,
    creditRevenue, commissionRevenue, platformRevenue: manual + automatic + creditRevenue + commissionRevenue,
    days, first, today, daily: [...daily.values()], revenue: manual + automatic, manual, automatic,
    totalPayments: recent.length, payingBusinesses: paying.size, unmatched,
    recent: recent.slice(0, 20), bookings: [...business.values()].reduce((sum, activity) => sum + activity.bookings, 0), activeBusinesses,
    activeCustomers: accounts.filter(account => customer.has(account.id)).length,
    enabledCustomers: accounts.filter(account => account.activo).length,
    customers: accounts.map(account => ({ ...account, bookings: customer.get(account.id) || 0 })),
    business: Object.fromEntries(business),
  };
}
