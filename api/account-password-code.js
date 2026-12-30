import crypto from "node:crypto";
import { sendAccountEmail } from "./account-email.js";

const EXPIRES_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const codeHash = (userId, code, secret) => crypto.createHmac("sha256", secret).update(`${userId}:${code}`).digest("hex");

export function registerAccountPasswordCode({ app, db, requireAuth, limiter, bcrypt, rounds, validatePassword, passwordError, secret = process.env.JWT_SECRET }) {
  const path = "/cuenta/:slug/password-code";
  async function owner(req, res) {
    if (req.auth.rol && req.auth.rol !== "owner") { res.status(403).json({ success: false, error: "Solo el titular puede cambiar la contraseña." }); return null; }
    const { data, error } = await db.from("usuarios").select("id,email,nombre_persona").eq("slug", req.params.slug).maybeSingle();
    if (error) throw error;
    if (!data) { res.status(404).json({ success: false, error: "Cuenta no encontrada." }); return null; }
    return data;
  }
  async function check(userId, code) {
    if (!/^\d{6}$/.test(String(code || ""))) return false;
    const { data: record, error } = await db.from("account_password_codes").select("code_hash,expires_at,attempts").eq("usuario_id", userId).maybeSingle();
    if (error) throw error;
    if (!record || Date.parse(record.expires_at) <= Date.now() || record.attempts >= MAX_ATTEMPTS) return false;
    const valid = crypto.timingSafeEqual(Buffer.from(record.code_hash, "hex"), Buffer.from(codeHash(userId, code, secret), "hex"));
    const { data: updated, error: updateError } = await db.from("account_password_codes").update({ attempts: record.attempts + 1 }).eq("usuario_id", userId).eq("attempts", record.attempts).eq("code_hash", record.code_hash).select("usuario_id").maybeSingle();
    if (updateError) throw updateError;
    return valid && Boolean(updated);
  }
  app.post(path, requireAuth, limiter, async (req, res) => {
    try {
      if (!process.env.RESEND_API_KEY) return res.status(503).json({ success: false, error: "El correo no está disponible ahora." });
      const user = await owner(req, res);
      if (!user) return;
      const { data: previous, error: readError } = await db.from("account_password_codes").select("created_at").eq("usuario_id", user.id).maybeSingle();
      if (readError) throw readError;
      if (previous && Date.now() - Date.parse(previous.created_at) < 60000) return res.status(429).json({ success: false, error: "Esperá un minuto para pedir otro código." });
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
      const hash = codeHash(user.id, code, secret);
      const { error: saveError } = await db.from("account_password_codes").upsert({ usuario_id: user.id, code_hash: hash, expires_at: new Date(Date.now() + EXPIRES_MS).toISOString(), attempts: 0, created_at: new Date().toISOString() }, { onConflict: "usuario_id" });
      if (saveError) throw saveError;
      try {
        await sendAccountEmail({ to: user.email, name: user.nombre_persona, subject: "Código para cambiar tu contraseña", intro: "Ingresá este código en Turnits para continuar.", code, expiry: "El código vence en 10 minutos.", idempotencyKey: `password-code/${user.id}/${hash}` });
      } catch (mailError) {
        await db.from("account_password_codes").delete().eq("usuario_id", user.id).eq("code_hash", hash);
        throw mailError;
      }
      res.set("Cache-Control", "no-store").json({ success: true, message: "Te enviamos un código al correo asociado." });
    } catch (error) { console.error("Error enviando código de contraseña:", error.message); res.status(503).json({ success: false, error: "No pudimos enviar el código. Volvé a intentar." }); }
  });
  app.post(`${path}/verify`, requireAuth, limiter, async (req, res) => {
    try {
      const user = await owner(req, res);
      if (!user) return;
      if (!await check(user.id, req.body?.code)) return res.status(400).json({ success: false, error: "Código incorrecto o vencido. Solicitá otro si es necesario." });
      res.set("Cache-Control", "no-store").json({ success: true });
    } catch (error) { console.error("Error verificando código de contraseña:", error.message); res.status(503).json({ success: false, error: "No pudimos verificar el código." }); }
  });
  app.post(`${path}/complete`, requireAuth, limiter, async (req, res) => {
    try {
      const user = await owner(req, res);
      if (!user) return;
      if (!validatePassword(req.body?.new_password)) return res.status(400).json({ success: false, error: passwordError });
      if (!await check(user.id, req.body?.code)) return res.status(400).json({ success: false, error: "Código incorrecto o vencido. Solicitá otro si es necesario." });
      const password = await bcrypt.hash(String(req.body.new_password), rounds);
      const { error } = await db.from("usuarios").update({ password }).eq("id", user.id);
      if (error) throw error;
      await db.from("account_password_codes").delete().eq("usuario_id", user.id);
      res.set("Cache-Control", "no-store").json({ success: true, message: "Contraseña actualizada." });
    } catch (error) { console.error("Error cambiando contraseña:", error.message); res.status(503).json({ success: false, error: "No pudimos cambiar la contraseña." }); }
  });
}
