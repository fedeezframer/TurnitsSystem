/**
 * Reporting-only cohort. Never changes, disables or deletes any account.
 * Configure exact test account UUIDs server-side; future registrations default real.
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function loadInternalBusinessScope(db, includeTests = false, config = process.env.INTERNAL_TEST_BUSINESS_IDS || "") {
  const ids = [...new Set(String(config).split(",").map(value => value.trim().toLowerCase()).filter(Boolean))];
  if (ids.some(id => !uuid.test(id))) throw new Error("Invalid internal test business configuration");
  if (!ids.length) return { ids: new Set(), slugs: new Set(), testCount: 0, includeTests };
  const { data, error } = await db.from("usuarios").select("id,slug").in("id", ids);
  if (error) throw error;
  const rows = data || [];
  return {
    ids: new Set(includeTests ? [] : ids),
    slugs: new Set(includeTests ? [] : rows.map(row => row.slug).filter(Boolean)),
    testCount: rows.length,
    includeTests,
  };
}
export function scopedQuery(query, scope, key = "slug") {
  for (const value of key === "id" ? scope.ids : scope.slugs) query = query.neq(key, value);
  return query;
}
export function scopedRows(rows, scope, key = "slug") {
  const excluded = key === "id" || key === "usuario_id" ? scope?.ids : scope?.slugs;
  return excluded?.size ? rows.filter(row => !excluded.has(row[key])) : rows;
}
