import { sendAccountEmail } from "./account-email.js";

const zone = "America/Argentina/Buenos_Aires";
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const localTime = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, timeStyle: "medium", hourCycle: "h23" });
const readableDate = new Intl.DateTimeFormat("es-AR", { timeZone: zone, dateStyle: "full" });
const batchSize = 100;
const advanceMs = 4 * 60 * 60_000;

export function createBookingReminders({ supabase, webUrl, rescheduleUrl, send = sendAccountEmail, now = () => new Date(), enabled = true }) {
  let inProgress = false;
  return async function run() {
    const current = now();
    const cutoff = new Date(current.getTime() + advanceMs);
    const fecha = localDate.format(current);
    const lastDate = localDate.format(cutoff);
    const summary = { success: true, fecha, enviados: 0, fallidos: 0 };
    if (!enabled || inProgress) return summary;

    const candidates = day => {
      let query = supabase.from("turnos").select("id,slug,nombre,email,fecha,hora,servicio_nombre,gestion_token")
        .eq("fecha", day).eq("estado", "confirmado").or("recordatorio_enviado.is.null,recordatorio_enviado.eq.false")
        .not("email", "is", null).neq("email", "").not("hora", "is", null);
      const check = now();
      const checkDate = localDate.format(check);
      if (day < checkDate) return null;
      if (day === checkDate) query = query.gt("hora", localTime.format(check));
      if (day === lastDate) query = query.lte("hora", localTime.format(cutoff));
      return query;
    };
    inProgress = true;
    try {
      for (const day of new Set([fecha, lastDate])) {
        let afterId;
        for (;;) {
          let query = candidates(day)?.order("id").limit(batchSize);
          if (!query) break;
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
              const fresh = candidates(day);
              if (!fresh) break;
              const { data: turn, error: lookupError } = await fresh.eq("id", id).maybeSingle();
              if (lookupError) throw lookupError;
              if (!turn?.email?.trim() || !turn.hora) continue;
              const business = names.get(turn.slug) || turn.slug;
              const action = turn.gestion_token ? "Reprogramar turno" : "Ver agenda del negocio";
              const url = turn.gestion_token ? rescheduleUrl(turn.id, turn.gestion_token, turn.slug) : new URL(`/agenda/${encodeURIComponent(turn.slug)}`, webUrl).href;
              await send({
                to: turn.email.trim(), name: turn.nombre, section: "RECORDATORIO DE TURNO", note: "",
                subject: `Recordatorio de tu turno en ${business}`,
                intro: `Tenés un turno de ${turn.servicio_nombre || "servicio"} en ${business} el ${readableDate.format(new Date(`${day}T12:00:00Z`))} a las ${turn.hora.slice(0, 5)} h (hora argentina).`,
                action, url, expiry: "Si necesitás cambiar el horario, avisale al negocio con anticipación.",
                idempotencyKey: `booking-reminder/${turn.id}/${day}`,
              });
              const { error: updateError } = await supabase.from("turnos").update({ recordatorio_enviado: true }).eq("id", id).eq("fecha", day).eq("hora", turn.hora);
              if (updateError) throw updateError;
              summary.enviados++;
            } catch {
              summary.fallidos++;
            }
          }
          if (turns.length < batchSize) break;
          afterId = turns.at(-1).id;
        }
      }
      return summary;
    } finally {
      inProgress = false;
    }
  };
}
