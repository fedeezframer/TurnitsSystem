export const planTieneFuncionesPremium = plan => plan === "basico" || plan === "premium";

export function vencimientoPlanMs(fecha) {
  if (typeof fecha !== "string" || !fecha) return null;
  const fin = /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? Date.parse(fecha + "T00:00:00-03:00") + 86_400_000
    : Date.parse(fecha);
  return Number.isFinite(fin) ? fin : null;
}

export function diasHastaVencer(fecha, ahora = Date.now()) {
  const fin = vencimientoPlanMs(fecha);
  return fin === null ? null : Math.ceil((fin - ahora) / 86_400_000);
}

export function planVencido(cuenta, ahora = Date.now()) {
  if (!planTieneFuncionesPremium(cuenta.plan)) return false;
  const fin = vencimientoPlanMs(cuenta.fecha_vencimiento);
  return fin !== null && fin <= ahora;
}

const billingRoutes = {
  GET: new Set(["/checkout/:id", "/suscripcion/:slug", "/suscripcion/:slug/automatica", "/suscripcion/:slug/compra/:id/estado", "/settings/:slug", "/cuenta/:slug/preferencias", "/cuenta/:slug/conexiones", "/cuenta/:slug/facturacion", "/cuenta/:slug/uso-plan"]),
  PUT: new Set(["/cuenta/:slug/preferencias"]),
  POST: new Set([
    "/suscripcion/:slug/canjear-basico",
    "/cuenta/:slug/cambiar-email",
    "/suscripcion/:slug/automatica", "/suscripcion/:slug/automatica/cancelar", "/suscripcion/:slug/cancelar-al-vencimiento",
    "/suscripcion/:slug/compra", "/suscripcion/:slug/compra/:id/cancelar", "/suscripcion/:slug/compra/:id/pagar",
    "/renovacion/checkout/:slug", "/renovacion/downgrade/:slug",
  ]),
};

export const permiteRecuperarPlan = (method, route) => billingRoutes[method]?.has(route) === true;
