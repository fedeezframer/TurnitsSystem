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

export async function loadInternalMetrics(db, days, now = new Date(), lookupLegacyPayment) {
  const today = dayFormat.format(now);
  const first = new Date(Date.parse(today) - (days - 1) * dayMs).toISOString().slice(0, 10);
  const since = first + "T00:00:00-03:00";
  const [ledger, bookings, accounts] = await Promise.all([
    readPages(() => db.from("renovaciones_procesadas")
      .select("payment_id,slug,created_at").gte("created_at", since).order("payment_id")),
    readPages(() => db.from("turnos")
      .select("id,slug,consumidor_id,created_at").gte("created_at", since)
      .neq("estado", "cancelado").order("id")),
    readPages(() => db.from("consumidores")
      .select("id,nombre_persona,apellido,email,activo,email_verificado,created_at").order("id")),
  ]);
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

  const daily = new Map(Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.parse(first) + index * dayMs).toISOString().slice(0, 10);
    return [date, { date, revenue: 0, payments: 0 }];
  }));
  const business = new Map();
  const customer = new Map();
  const paying = new Set();
  const recent = [];
  let unmatched = 0;
  let manual = 0;
  let automatic = 0;
  for (const booking of bookings) {
    const activity = business.get(booking.slug) || { bookings: 0, revenue: 0, lastBooking: null };
    activity.bookings++;
    if (!activity.lastBooking || booking.created_at > activity.lastBooking) activity.lastBooking = booking.created_at;
    business.set(booking.slug, activity);
    if (booking.consumidor_id) customer.set(booking.consumidor_id, (customer.get(booking.consumidor_id) || 0) + 1);
  }
  const activeBusinesses = business.size;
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
    const activity = business.get(payment.slug) || { bookings: 0, revenue: 0, lastBooking: null };
    activity.revenue += amount;
    business.set(payment.slug, activity);
    paying.add(payment.slug);
    recent.push({ id: payment.payment_id, slug: payment.slug, date: payment.created_at, amount, plan: transaction.plan, automatic: !purchase });
  }
  recent.sort((a, b) => b.date.localeCompare(a.date));
  return {
    days, first, today, daily: [...daily.values()], revenue: manual + automatic, manual, automatic,
    totalPayments: recent.length, payingBusinesses: paying.size, unmatched,
    recent: recent.slice(0, 20), bookings: bookings.length, activeBusinesses,
    activeCustomers: accounts.filter(account => customer.has(account.id)).length,
    enabledCustomers: accounts.filter(account => account.activo).length,
    customers: accounts.map(account => ({ ...account, bookings: customer.get(account.id) || 0 })),
    business: Object.fromEntries(business),
  };
}
