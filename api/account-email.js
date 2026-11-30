const FROM = "Turnits <team@notificaciones.turnits.com>";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

export async function sendAccountEmail({ to, name, subject, intro, action, url, code, expiry, idempotencyKey, apiKey = process.env.RESEND_API_KEY, fetchImpl = fetch }) {
  if (!apiKey) throw new Error("Resend is not configured");
  const greeting = name ? `Hola, ${name}.` : "Hola.";
  const detail = code ? `Código: ${code}` : `${action}: ${url}`;
  const detailHtml = code ? `<p style="font-size:32px;font-weight:700;letter-spacing:8px">${escapeHtml(code)}</p>` : `<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#176c20;color:white;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:700">${escapeHtml(action)}</a></p>`;
  const text = `${greeting}\n\n${intro}\n\n${detail}\n\n${expiry}\nSi no pediste este cambio, ignorá este correo.`;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font-family:Arial,sans-serif;line-height:1.55;color:#18221a;background:#f7f7f7;margin:0;padding:32px 16px"><main style="max-width:520px;margin:auto;background:white;padding:32px;border:1px solid #e3e9e1;border-radius:12px"><p style="font-size:24px;font-weight:700;margin:0 0 24px">turnits</p><h1 style="font-size:22px;margin:0 0 20px">${escapeHtml(subject)}</h1><p>${escapeHtml(greeting)}</p><p>${escapeHtml(intro)}</p>${detailHtml}<p style="color:#606060">${escapeHtml(expiry)} Si no pediste este cambio, ignorá este correo.</p></main></body></html>`;
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ from: FROM, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Resend rejected account email (${response.status})`);
  const receipt = await response.json().catch(() => null);
  if (!receipt?.id) throw new Error("Resend did not confirm account email");
  return receipt.id;
}
