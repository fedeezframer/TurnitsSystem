import { sendAccountEmail } from "./account-email.js";

const zone = "America/Argentina/Buenos_Aires";
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const hour = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" });
const readableDate = new Intl.DateTimeFormat("es-AR", { timeZone: zone, dateStyle: "full" });
const batchSize = 100;

export function createBookingReminders({ supabase, webUrl, rescheduleUrl, send = sendAccountEmail, now = () => new Date(), enabled = true }) {
  let inProgress = false;
  return async function run() {
    const current = now();
    const date = new Date(`${localDate.format(current)}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    const fecha = date.toISOString().slice(0, 10);
    const summary = { success: true, fecha, enviados: 0, fallidos: 0 };
    if (!enabled || inProgress || Number(hour.format(current)) < 18) return summary;

    const candidates = () => supabase.from("turnos").select("id,slug,nombre,email,fecha,hora,servicio_nombre,gestion_token")
      .eq("fecha", fecha).eq("estado", "confirmado").or("recordatorio_enviado.is.null,recordatorio_enviado.eq.false")
      .not("email", "is", null).neq("email", "");
    inProgress = true;
    try {
      let afterId;
      for (;;) {
        let query = candidates().order("id").limit(batchSize);
        if (afterId) query = query.gt("id", afterId);
        const { data: turns, error } = await query;
        if (error) throw error;
        if (!turns?.length) break;
        const { data: businesses, error: businessError } = await supabase.from("usuarios")
          .select("slug,business_name").in("slug", [...new Set(turns.map(turn => turn.slug))]);
        if (businessError) throw businessError;
        const names = new Map((businesses || []).map(business => [business.slug, business.business_name]));
        for (const { id } of turns) {
          try {
            const { data: turn, error: lookupError } = await candidates().eq("id", id).maybeSingle();
            if (lookupError) throw lookupError;
            if (!turn?.email?.trim() || !turn.hora) continue;
            const business = names.get(turn.slug) || turn.slug;
            const action = turn.gestion_token ? "Reprogramar turno" : "Ver agenda del negocio";
            const url = turn.gestion_token ? rescheduleUrl(turn.id, turn.gestion_token, turn.slug) : new URL(`/agenda/${encodeURIComponent(turn.slug)}`, webUrl).href;
            await send({
              to: turn.email.trim(), name: turn.nombre, section: "RECORDATORIO DE TURNO", note: "",
              subject: `Recordatorio de tu turno en ${business}`,
              intro: `Tenés un turno de ${turn.servicio_nombre || "servicio"} en ${business} el ${readableDate.format(date)} a las ${turn.hora.slice(0, 5)} h (hora argentina).`,
              action, url, expiry: "Si necesitás cambiar el horario, avisale al negocio con anticipación.",
              idempotencyKey: `booking-reminder/${turn.id}/${fecha}`,
            });
            const { error: updateError } = await supabase.from("turnos").update({ recordatorio_enviado: true }).eq("id", id).eq("fecha", fecha);
            if (updateError) throw updateError;
            summary.enviados++;
          } catch {
            summary.fallidos++;
          }
        }
        if (turns.length < batchSize) break;
        afterId = turns.at(-1).id;
      }
      return summary;
    } finally {
      inProgress = false;
    }
  };
}
