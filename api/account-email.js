const FROM = "Turnits <team@notificaciones.turnits.com>";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

const securityNote = "Si no pediste este cambio, ignorá este correo. Tu cuenta sigue protegida.";

export function accountEmailHtml({ name, subject, intro, action, url, code, expiry, section = "SEGURIDAD DE TU CUENTA", note = securityNote }) {
  const greeting = name ? `Hola, ${name}.` : "Hola.";
  const detail = code
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#176c20" style="padding:22px 12px;border-radius:10px"><p style="margin:0 0 7px;color:#dcefdc;font-size:11px;font-weight:700;letter-spacing:2px">TU CÓDIGO</p><p style="margin:0;color:#ffffff;font-size:36px;line-height:1.2;font-weight:800;letter-spacing:7px">${escapeHtml(code)}</p></td></tr></table>`
    : action && url ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#176c20" style="border-radius:9px"><a href="${escapeHtml(url)}" style="display:block;padding:16px 20px;color:#ffffff;font-size:13px;font-weight:700;letter-spacing:.5px;text-decoration:none">${escapeHtml(action)}</a></td></tr></table>` : "";
  return `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f0f0f0;color:#172017;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f0f0f0"><tr><td align="center" style="padding:36px 16px">
    <table role="presentation" width="520" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:520px;border:1px solid #e5e7e5;border-radius:12px;overflow:hidden">
      <tr><td align="center" style="padding:25px 24px;border-bottom:1px solid #e5e7e5"><img src="https://turnits.com/apple-touch-icon.png" width="48" height="48" alt="Turnits" style="display:block;width:48px;height:48px;border:0"></td></tr>
      <tr><td style="padding:32px 40px 38px">
        <p style="margin:0 0 9px;color:#176c20;font-size:10px;font-weight:700;letter-spacing:2px">${escapeHtml(section)}</p>
        <h1 style="margin:0 0 22px;color:#172017;font-size:22px;line-height:1.3">${escapeHtml(subject)}</h1>
        <p style="margin:0 0 10px;color:#4d574f;font-size:14px;line-height:1.6">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 26px;color:#4d574f;font-size:14px;line-height:1.6">${escapeHtml(intro).replaceAll("\n", "<br>")}</p>
        ${detail}
        ${expiry ? `<p style="margin:20px 0 0;color:#68716a;font-size:12px;line-height:1.6;text-align:center">${escapeHtml(expiry)}</p>` : ""}
        ${note ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr><td bgcolor="#fff9e8" style="padding:14px 16px;border:1px solid #f4dfa1;border-radius:8px;color:#74521a;font-size:12px;line-height:1.6">${escapeHtml(note)}</td></tr></table>` : ""}
      </td></tr>
      <tr><td align="center" bgcolor="#f8f9f8" style="padding:20px 24px;border-top:1px solid #e5e7e5;color:#7b827c;font-size:11px;line-height:1.6">¿Tenés dudas? <a href="https://turnits.com" style="color:#176c20;text-decoration:none;font-weight:700">Visitá Turnits</a><br>© ${new Date().getFullYear()} Turnits</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

export async function sendAccountEmail({ to, name, subject, intro, action, url, code, expiry, section, note = securityNote, idempotencyKey, apiKey = process.env.RESEND_API_KEY, fetchImpl = fetch }) {
  const greeting = name ? `Hola, ${name}.` : "Hola.";
  const detail = code ? `Código: ${code}` : action && url ? `${action}: ${url}` : "";
  const text = [greeting, intro, detail, expiry, note && (note === securityNote ? "Si no pediste este cambio, ignorá este correo." : note)].filter(Boolean).join("\n\n");
  const html = accountEmailHtml({ name, subject, intro, action, url, code, expiry, section, note });
  return sendTurnitsEmail({ to, subject, text, html, idempotencyKey, apiKey, fetchImpl });
}

export async function sendTurnitsEmail({ to, subject, html, text, idempotencyKey, apiKey = process.env.RESEND_API_KEY, fetchImpl = fetch }) {
  if (!apiKey) throw new Error("Resend is not configured");
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }) },
    body: JSON.stringify({ from: FROM, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Object.assign(new Error(`Resend rejected email (${response.status})`), { code: `resend_http_${response.status}` });
  const receipt = await response.json().catch(() => null);
  if (typeof receipt?.id !== "string" || !receipt.id) throw Object.assign(new Error("Resend did not confirm email"), { code: "resend_response_unconfirmed" });
  return receipt.id;
}

export function sendRegistrationCode({ to, name, code, idempotencyKey, apiKey, fetchImpl }) {
  return sendAccountEmail({
    to, name, code, idempotencyKey, apiKey, fetchImpl,
    subject: "Verificá tu registro en Turnits",
    intro: "Ingresá este código para completar tu registro.",
    expiry: "El código vence en 15 minutos.",
    note: "No compartas este código. Si no solicitaste el registro, ignorá este correo.",
  });
}
