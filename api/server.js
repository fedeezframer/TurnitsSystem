import { registerOtturn } from "./otturn.js";
import { manualBookingFingerprint, moveProposalArgs, moveProposalMatches, bookingSnapshotMatches, preserveBookingSnapshot, isBookingCapacityConflict } from "./otturn-write-safety.js";
import { verificarDestinatariosMP } from "./platform-payment-recipient.js";
import { checkoutReturnUrls, registerPlatformCheckout } from "./platform-checkout.js";
import { cardRejectionDetail } from "./card-rejection.js";
import { financeDailyActivity } from "./finance-daily-activity.js";
import { resumenClientes, clienteEmpleado } from "./customer-model.js";
import { movimientosCobrosRegistrados, importeCobrosRango } from "./cash-movements.js";
import { serializarPorClave, tituloNotificacionLimpio, idAlertaSobreventa } from "./payment-notifications.js";
import { cobroFinanciero, resumenFinanciero, esTurnoAtendido, esTurnoContable, minutosReservados, porcentajeEmpleado, comisionEmpleado } from "./finance-model.js";
import { apnsConfigured, sendIosPush } from "./ios-push.js";
import { expireUnusedPlanCheckout, isFreshPlanCheckout, planCheckoutExpiration, validPlanCardType, isLivePlanPayment, matchesPlanPurchase } from "./plan-checkout.js";
import { loadInternalMetrics } from "./internal-metrics.js";
import express        from "express";
import cors           from "cors";
import { createClient } from "@supabase/supabase-js";
import { MercadoPagoConfig, Preference } from "mercadopago";
import fetch          from "node-fetch";
import bcrypt         from "bcryptjs";
import jwt            from "jsonwebtoken";
import rateLimit      from "express-rate-limit";
import multer         from "multer";
import { clientOffers } from "./client-offers.js";
import crypto         from "crypto";
import webpush        from "web-push";
import { normalizePromoDays, promoAppliesOn, promoAppliesAt, promoHasMatchingDate } from "../web/src/shared/promotions.js";
import { crearSucursales } from "./perfil-sucursales.js";
import { createBranchPanel } from "./branch-panel.js";
import { registerPanelNotifications } from "./panel-notifications.js";
import { empleadoLimitado, permisoGestionTurnosPropios, rutaGestionTurnoPropio, limitarTurnoPropio, preservarSucursalTurnoPropio, accionTurnoPropioPermitida } from "./employee-turn-management.js";
import { sedeDelDia, sedesDelProfesional } from "./schedule-branches.js";
import { completarCobrosPorDefecto, ajusteDeCajaAlAnular, ajusteDeCajaAlCompletar, cobrosDelPeriodo, prepararPagoManual, registerCashClose, conBloqueoCaja, cajaAdmiteCobro } from "./cash-close.js";
import { registerAnalysis, leerPaginas, visitasIdentificadas } from "./analysis.js";
import { edadTurno, ERROR_PLAZO_TURNO, PLAZO_TURNO_MS } from "./turno-plazo.js";
import { cargarCobroTurno, crearCobroTurno, camposIngreso, camposCobroTurno, camposCobroConComisiones, finTurno, saldoDelTurno, montoDelTurno, compararCobroOriginal, resumenCobroTurno, ticketPromedioAtendidos } from "./booking-income.js";
import { businessIcon } from "./business-appearance.js";
import { appearanceChanges, bookingTheme } from "../web/src/shared/appearance.js";
import { createConsumerAccounts, consumerIdentity } from "./consumer-accounts.js";
import { registerBookingAccountMenu } from "./booking-account-menu.js";
import { registerMembershipPayments } from "./membresia-pagos.js";
import { registerProductOrders } from "./product-orders.js";
import { registerMembresias } from "./membresias.js";
import { validCategories } from "../web/src/shared/categories.js";
import { createBrowse, offersAllowed, offerWindowAllowed } from "./browse.js";
import { createQuoteBooking } from "./quote-booking.js";
import { createQuotePayments } from "./quote-payments.js";
import { registerPlanRenewals } from "./plan-renewals.js";
import { registerAccountPreferences } from "./account-preferences.js";
import { sendNotificationEmail } from "./notification-email.js";
import { sendAccountEmail, sendRegistrationCode } from "./account-email.js";
import { createBookingReminders } from "./booking-reminders.js";
import { registerAccountPasswordCode } from "./account-password-code.js";
import { PAQUETES_CREDITOS_MANUALES, registerManualCredits } from "./manual-credits.js";
import { diasHastaVencer, permiteRecuperarPlan, planTieneFuncionesPremium, planVencido, vencimientoPlanMs } from "./plan-access.js";
import { createReferenceCleanup } from "./quote-references.js";
import { validateEnvironment, stagingMiddleware } from "./environment.js";
import path from "node:path";
import { createReceiptAccess } from "./receipt-access.js";
import { appleSignInConfigured, exchangeAppleCode, revokeAppleToken, verifiedAppleSubject } from "./apple-sign-in.js";
import { securityHeaders, allowedOrigins, originGuard, handleRequestBodyError } from "./http-security.js";
import { validNewPassword, PASSWORD_ERROR, validRegistrationPassword, REGISTRATION_PASSWORD_ERROR } from "../web/src/shared/password-policy.js";
import { validInternationalPhone } from "../web/src/shared/phone-policy.js";

// ══════════════════════════════════════════════════════════════
// CONFIGURACIÓN GLOBAL
// ══════════════════════════════════════════════════════════════
const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(securityHeaders);
const quoteBookingEnabled = process.env.QUOTE_BOOKING_ENABLED === "true" && process.env.QUOTE_BOOKING_ROLLOUT_ENABLED === "true";
validateEnvironment();
app.use(stagingMiddleware());
if (process.env.APP_ENV === "staging") {
  const webRoot = path.resolve("web/dist");
  app.get("/robots.txt", (_req,res)=>res.type("text/plain").send("User-agent: *\nDisallow: /\n"));
  app.use((req,res,next)=>{
    if(req.method === "GET" && req.headers.accept?.includes("text/html") && /^\/(?:$|login(?:\/|$)|registro(?:\/|$)|register(?:\/|$)|browse(?:\/|$)|consultas(?:\/|$)|checkout(?:\/|$)|panel(?:-test)?(?:\/|$)|renovar(?:\/|$)|agenda(?:-test)?(?:\/|$)|perfil(?:\/|$)|planes(?:\/|$)|success(?:\/|$)|sucess(?:\/|$)|pendiente(?:\/|$)|error(?:\/|$)|alert(?:\/|$)|reprogramar(?:\/|$)|terminos(?:\/|$)|privacidad(?:\/|$)|cambiar-)/.test(req.path))return res.sendFile(path.join(webRoot,"index.html"));
    next();
  });
  app.use(express.static(webRoot,{index:false}));
}
app.set("trust proxy", 1);
// FIX-CACHE: la API nunca devuelve ETag/304. Junto con el "no-store" de más
// abajo, evita que el navegador o una PWA reutilicen respuestas viejas.
app.disable("etag");

const emailEnabled = Boolean(process.env.RESEND_API_KEY);

const BCRYPT_ROUNDS  = 10;
const CACHE_DURATION = 20_000;
// FIX-SEC: JWT de 7 días bajado a 1 día. Reduce la ventana de exposición
// si un token se filtra (XSS, dispositivo compartido, etc).
const JWT_EXPIRY     = process.env.JWT_EXPIRY || "1d";
const API_URL        = process.env.API_URL || "https://negosocio.onrender.com";
// Versión vigente del panel (componente de Framer). Debe coincidir con
// PANEL_BUILD_VERSION en PanelTurnits.tsx para activar la actualización
// automática en sesiones que quedaron abiertas.
const PANEL_VERSION  = "2026.10.12-reduccion-planes-v5";

const DIAS_PRUEBA        = parseInt(process.env.DIAS_PRUEBA       || "30");
const PRECIO_BASICO = Number(process.env.PRECIO_BASICO || "19900");
const PRECIO_PREMIUM = Number(process.env.PRECIO_PREMIUM || "49900");
if (![PRECIO_BASICO, PRECIO_PREMIUM].every(p => Number.isSafeInteger(p) && p > 0)) {
  throw new Error("PRECIO_BASICO y PRECIO_PREMIUM deben ser importes enteros positivos en ARS.");
}
const PRECIO_RENOVACION = PRECIO_BASICO; // compatibilidad interna
const precioMensualPlan = plan => plan === "premium" ? PRECIO_PREMIUM : PRECIO_BASICO;
const precioAnualPlan = plan => Math.round(precioMensualPlan(plan) * 12 * 67 / 100);
const nombrePlan = plan => plan === "premium" ? "Premium" : plan === "basico" ? "Básico" : "Gratis";
// Tope de saldo del plan Gratis: equivalente a un mes de Básico.
const TURNITS_COMISION_TOPE_ARS = Number(process.env.TURNITS_COMISION_TOPE_ARS || 9000);
const TURNITS_COMISION_MINIMA_ARS = 300;
const TURNITS_COMISION_TASA = 0.02;

// Planes: gratis < basico < premium.
//  · Gratis: funciones limitadas. Cobra comisión de Turnits.
//  · Básico: herramientas para negocios chicos; titular + 2 miembros. Sin comisión de Turnits.
//  · Premium: equipo sin límite y sin comisión Turnits por cobros online.
//    Suscripción mensual; los accesos otorgados sin vencimiento se conservan.
const PLANES_VALIDOS = ["gratis", "basico", "premium"];
const esPlanVip = (plan) => plan === "premium";
const planCobraComision = plan => !planTieneFuncionesPremium(plan);
// Meta del logro "Facturaste $500 USD" (Tus logros, panel > Inicio). Se
// fija en pesos porque es lo que factura el negocio; ~USD 500 al tipo de
// cambio de referencia. Se compara contra la facturación histórica total
// (pagos aprobados de todos los tiempos), no contra un período.
const LOGRO_FACTURACION_META_ARS = parseInt(process.env.LOGRO_FACTURACION_META_ARS || "600000");
const MP_PLATFORM_TOKEN  = process.env.MP_PLATFORM_TOKEN          || "";
// FIX-SEC: secret propio para validar la firma de los webhooks de MP.
const MP_WEBHOOK_SECRET  = process.env.MP_WEBHOOK_SECRET          || "";
const MP_TEST_ACCESS_TOKEN = process.env.MP_TEST_ACCESS_TOKEN || "";
const MP_TEST_WEBHOOK_SECRET = process.env.MP_TEST_WEBHOOK_SECRET || "";
const QUOTE_WEBHOOK_SECRET = process.env.APP_ENV === "staging" ? MP_TEST_WEBHOOK_SECRET : MP_WEBHOOK_SECRET;
// FIX-SEC: clave para cifrar en reposo el access_token/refresh_token de MP
// de cada negocio (AES-256-GCM). Generarla UNA sola vez con:
//   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
// y guardarla en Render como env var (32 bytes en hex = 64 caracteres).
// Si se pierde o se cambia, los tokens ya cifrados en la base quedan
// ilegibles (el negocio tendría que reconectar Mercado Pago).
const MP_TOKEN_ENC_KEY   = process.env.MP_TOKEN_ENC_KEY           || "";
if (!MP_TOKEN_ENC_KEY) {
  console.warn("⚠️  MP_TOKEN_ENC_KEY no configurada. Los tokens de Mercado Pago de los negocios NO se pueden cifrar/descifrar (falta la clave).");
}
const WEB_URL            = process.env.WEB_URL                    || "https://turnits.com";
const PANEL_URL          = process.env.PANEL_URL                  || `${WEB_URL}/panel`;
const SUCCESS_URL        = process.env.SUCCESS_URL                || "https://turnits.com/success";
const PENDIENTE_URL      = process.env.PENDING_URL                || "https://turnits.com/pendiente";
const ERROR_URL          = process.env.ERROR_URL                  || "https://turnits.com/error";
const RENOVACION_SUCCESS = process.env.RENOVACION_SUCCESS_URL     || `${PANEL_URL}?status=renovacion_ok`;
const RENOVACION_CANCEL  = process.env.RENOVACION_CANCEL_URL      || `${PANEL_URL}?status=renovacion_cancel`;

const CBU_REGEX   = /^\d{22}$/;
const ALIAS_REGEX = /^[a-zA-Z0-9._-]{6,30}$/;

const REPROGRAMAR_URL = process.env.REPROGRAMAR_URL || "https://turnits.com/reprogramar";

// ══════════════════════════════════════════════════════════════
// WHATSAPP (Meta Cloud API)
// Requiere WHATSAPP_TOKEN (token permanente del System User) y
// WHATSAPP_PHONE_NUMBER_ID (de WhatsApp > Configuración de la API
// en developers.facebook.com). Si no están seteadas, enviarWhatsapp()
// no hace nada (no rompe el flujo, solo no manda el mensaje).
// ══════════════════════════════════════════════════════════════
const WHATSAPP_TOKEN           = process.env.WHATSAPP_TOKEN || "";
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
const WHATSAPP_API_VERSION     = process.env.WHATSAPP_API_VERSION || "v21.0";
const WHATSAPP_LANG            = process.env.WHATSAPP_LANG || "es";
// Token propio (elegido por vos) para validar el GET de verificación
// del webhook de Meta. Solo hace falta si activás el webhook.
const WHATSAPP_VERIFY_TOKEN    = process.env.WHATSAPP_VERIFY_TOKEN || "";

if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
  console.warn("⚠️  WhatsApp no configurado (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID). Los avisos por WhatsApp no se van a enviar.");
}

// ══════════════════════════════════════════════════════════════
// WEB PUSH (notificaciones del navegador para el panel del negocio)
// Se generan una sola vez con `npx web-push generate-vapid-keys`
// y se cargan acá como env vars. VAPID_SUBJECT tiene que ser un
// mailto: o https:// real (Meta/los navegadores lo usan para
// contactar al dueño de las claves si algo anda mal).
// ══════════════════════════════════════════════════════════════
const VAPID_PUBLIC_KEY  = process.env.VAPID_PUBLIC_KEY  || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT     = process.env.VAPID_SUBJECT     || "mailto:soporte@turnits.com";

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} else {
  console.warn("⚠️  Web Push no configurado (faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY). Las notificaciones del navegador no se van a enviar.");
}

// Mismo mapeo de íconos que ya usás en el NotificacionesPanel de Framer,
// para que el título del push se vea consistente con el panel in-app.
const PUSH_ICONOS_POR_TIPO = {
  turno_nuevo:      "📅",
  turno_cancelado:  "❌",
  turno_pendiente:  "⏱️",
  pago_aprobado:    "💰",
  lista_espera:     "⏳",
  vencimiento:      "⚠️",
  recordatorio:     "🔔",
  tip:              "💡",
  sistema:          "ℹ️",
};

// ══════════════════════════════════════════════════════════════
// enviarPush: manda una Web Push a TODOS los dispositivos que ese
// negocio activó. Nunca bloquea el flujo principal. Si un endpoint
// ya no es válido (404/410 → el usuario desinstaló, borró permisos,
// cambió de navegador), se borra la suscripción vieja de la DB sola.
// ══════════════════════════════════════════════════════════════
let allowsAccountPush = async () => true;
async function enviarPush(slug, { titulo, mensaje, tipo = "sistema", url = null, equipoId = null }) {
  try {
    if (!(await allowsAccountPush(slug, tipo))) return;
    if (apnsConfigured()) {
      enviarPushIos(slug, equipoId, { title: titulo, body: mensaje })
        .catch(error => console.error("Error enviando aviso iOS:", error.message));
    }
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return;
    let consultaSubs = supabase.from("push_subscriptions")
      .select("id, endpoint, p256dh, auth").eq("slug", slug);
    // Las notificaciones del negocio siguen llegando a los dispositivos del
    // titular; los avisos de un turno del equipo sólo al titular y al empleado asignado.
    consultaSubs = equipoId
      ? consultaSubs.or(`equipo_id.is.null,equipo_id.eq.${equipoId}`)
      : consultaSubs.is("equipo_id", null);
    const { data: subs, error } = await consultaSubs;
    if (error || !subs?.length) return;

    const payload = JSON.stringify({
      title: `${PUSH_ICONOS_POR_TIPO[tipo] || "🔔"} ${titulo}`,
      body:  mensaje,
      tag:   tipo,
      url:   url || `${PANEL_URL}/${slug}`,
    });

    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload
        );
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", s.id);
        } else {
          console.error(`❌ Error enviando push a ${slug}:`, e.message);
        }
      }
    }));
  } catch (e) {
    console.error("❌ Error en enviarPush:", e.message);
  }
}

async function enviarPushIos(slug, equipoId, alert) {
  const query = supabase.from("ios_push_devices").select("token, updated_at").eq("slug", slug);
  const { data, error } = await (equipoId
    ? query.or(`equipo_id.is.null,equipo_id.eq.${equipoId}`)
    : query.is("equipo_id", null));
  if (error) throw error;
  const devices = new Map((data || []).map(device => [device.token, device.updated_at]));
  const expired = await sendIosPush([...devices.keys()], alert);
  await Promise.all(expired.map(async token => {
    const { error } = await supabase.from("ios_push_devices").delete()
      .eq("token", token).eq("updated_at", devices.get(token));
    if (error) console.error("Error limpiando registro APNs:", error.message);
  }));
}

// Nombres de las plantillas aprobadas en Meta (WhatsApp Manager).
// Si les cambiás el nombre allá, actualizá acá.
const WHATSAPP_TEMPLATES = {
  TURNO_NUEVO:         "turno_nuevo_cliente",
  TURNO_CANCELADO:     "turno_cancelado_cliente",
  TURNO_REPROGRAMADO:  "turno_reprogramado_cliente",
  TURNO_RECORDATORIO:  "turno_recordatorio_cliente",
};

// FIX-AR: Meta exige el número en formato E.164 SIN el "+", y para
// celulares argentinos hace falta el "9" después del 54 (aunque para
// llamar/mandar SMS dentro de Argentina ya no se use). Ej: un celu
// guardado como "3511234567" (10 dígitos, con característica) tiene
// que viajar como "5493511234567". Si el negocio ya cargó el teléfono
// con 54 o 549 adelante, no se duplica nada.
function formatWhatsappAR(telefonoRaw) {
  let t = String(telefonoRaw || "").replace(/\D/g, "");
  if (!t) return null;
  if (t.startsWith("00")) t = t.slice(2);
  if (t.startsWith("54")) t = t.slice(2);
  if (t.startsWith("9"))  t = t.slice(1);
  if (t.startsWith("0"))  t = t.slice(1);   // 0 de larga distancia
  if (t.startsWith("15") && t.length > 10) t = t.slice(2); // 15 viejo, solo si no rompe el largo
  if (t.length < 8 || t.length > 11) return null; // número claramente inválido, no intentamos mandar
  return `549${t}`;
}

// ══════════════════════════════════════════════════════════════
// enviarWhatsapp: manda un mensaje de plantilla vía WhatsApp Cloud API.
// Nunca bloquea el flujo principal (igual que los mails): si falla,
// solo se loguea. `parametros` es un array de strings, en el mismo
// orden que las variables {{1}}, {{2}}, ... de la plantilla.
// ══════════════════════════════════════════════════════════════
async function enviarWhatsapp(telefonoRaw, templateName, parametros = []) {
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) return;
  const to = formatWhatsappAR(telefonoRaw);
  if (!to) {
    console.warn(`⚠️  WhatsApp no enviado: teléfono inválido (${telefonoRaw})`);
    return;
  }

  try {
    const resp = await fetch(
      `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${WHATSAPP_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: templateName,
            language: { code: WHATSAPP_LANG },
            components: parametros.length
              ? [{ type: "body", parameters: parametros.map((p) => ({ type: "text", text: String(p ?? "") })) }]
              : [],
          },
        }),
      }
    );
    const data = await resp.json();
    if (!resp.ok) {
      console.error(`❌ WhatsApp (${templateName}) a ${to}:`, JSON.stringify(data.error || data));
    }
  } catch (e) {
    console.error(`❌ Error enviando WhatsApp (${templateName}) a ${to}:`, e.message);
  }
}

function armarReprogramarUrl(turnoId, gestionToken, slug) {
  return `${REPROGRAMAR_URL}?turno_id=${turnoId}&token=${gestionToken}&slug=${slug}`;
}
 
function validarDatosBancarios(d) {
  if (typeof d !== "object" || d === null || Array.isArray(d)) return false;
  const { banco, titular, cbu, alias } = d;
  if (banco    !== undefined && (typeof banco    !== "string" || banco.length    > 60)) return false;
  if (titular  !== undefined && (typeof titular  !== "string" || titular.length  > 80)) return false;
  if (cbu   !== undefined && cbu   !== "" && (typeof cbu !== "string" || !CBU_REGEX.test(cbu)))     return false;
  if (alias !== undefined && alias !== "" && !ALIAS_REGEX.test(alias)) return false;
  return true;
}

function tokenDeGestionValido(tokenRecibido, tokenReal) {
  if (!tokenRecibido || !tokenReal) return false;
  const a = Buffer.from(String(tokenRecibido));
  const b = Buffer.from(String(tokenReal));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ══════════════════════════════════════════════════════════════
// MULTER
// FIX-SEC: se restringe el tipo de archivo a nivel de fileFilter,
// además del límite de tamaño que ya existía. No se acepta SVG
// (puede llevar <script> embebido -> XSS almacenado).
// ══════════════════════════════════════════════════════════════
const TIPOS_IMAGEN_PERMITIDOS = ["image/jpeg", "image/png", "image/webp"];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!TIPOS_IMAGEN_PERMITIDOS.includes(file.mimetype)) {
      return cb(new Error("Formato de imagen no permitido. Usá JPG, PNG o WEBP."));
    }
    cb(null, true);
  },
});

// ══════════════════════════════════════════════════════════════
// SUPABASE
// FIX: priorizar la service role key explícita. Este backend hace
// updates/deletes/storage admin, así que NUNCA debe usarse la anon key.
// Si en Render solo existe SUPABASE_KEY (nombre viejo), se usa como
// fallback para no romper el deploy actual, pero conviene migrar
// la variable a SUPABASE_SERVICE_ROLE_KEY cuanto antes.
// ══════════════════════════════════════════════════════════════
const SUPABASE_SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn("⚠️  Usando SUPABASE_KEY como fallback. Migrar a SUPABASE_SERVICE_ROLE_KEY y verificar que sea la service role, no la anon key.");
}
const supabase = createClient(process.env.SUPABASE_URL, SUPABASE_SECRET);

// ══════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════
const cleanSlug = (raw) => {
  if (!raw) return "";
  return raw.toLowerCase().trim()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
};

const isActivo = (val) => val === "true" || val === true;

const rutasReservadas = new Set(['admin', 'agenda', 'agenda-test', 'alert', 'api', 'app', 'assets', 'browse', 'cambiar-contrasena', 'cambiar-contraseña', 'checkout', 'consultas', 'eliminar-cuenta', 'error', 'internal', 'login', 'login-test', 'panel', 'panel-test', 'pendiente', 'perfil', 'plan-vencido', 'planes', 'politica-de-privacidad', 'privacidad', 'public', 'register', 'register-test', 'registro', 'renovar', 'reprogramar', 'store-login', 'success', 'sucess', 'terminos', 'terminos-y-condiciones', 'test']);
async function generarSlugUnico(businessName) {
  const base = cleanSlug(businessName);
  let n = 2;
  let slug = rutasReservadas.has(base) ? `${base}-${n++}` : base;
  while (true) {
    const { data } = await supabase.from("usuarios").select("id").eq("slug", slug).maybeSingle();
    if (!data) break;
    slug = `${base}-${n++}`;
  }
  return slug;
}

// Borra un negocio y TODO lo que cuelga de su slug. Se usa al eliminar la
// cuenta (dueño) y desde el superadmin.
//
// Los slugs se REUTILIZAN: al borrar un negocio su slug queda libre y
// generarSlugUnico() se lo da al próximo registro con ese nombre. Por eso no
// se puede dejar ninguna fila huérfana con ese slug: la cuenta nueva la
// "heredaría" (servicios, extras, equipo, notificaciones —y como los tips se
// deduplican por slug, ni siquiera se generarían los nuevos—, etc.).
// Una sola operación: las FK del negocio eliminan sus dependencias y las
// referencias cruzadas de presupuestos se validan al confirmar la transacción.
// Si alguna relación impide el borrado, se conserva la cuenta completa.
async function borrarNegocioCompleto(slug) {
  await desvincularApple(slug);
  const { error } = await supabase.from("usuarios").delete().eq("slug", slug);
  if (error) throw new Error(`usuarios: ${error.message}`);

  // Imágenes en Storage (logo, comprobantes, fotos de servicios / equipo /
  // extras). "Best effort": el negocio ya está borrado, si algo falla acá
  // solo se loguea.
  try {
    for(let i=0;i<20;i++) {
      const {data,error}=await supabase.storage.from("logos").list(`${slug}/perfil`,{limit:100});
      if(error || !data?.length)break;
      const {error:removeError}=await supabase.storage.from("logos").remove(data.map(file=>`${slug}/perfil/${file.name}`));
      if(removeError)break;
    }
  }catch(e){console.warn("No se pudieron limpiar todas las fotos del perfil eliminado.");}
  for (const bucket of ["logos", "comprobantes", "servicios", "equipo", "extras"]) {
    try {
      for (let i = 0; i < 20; i++) {
        const { data: archivos, error: listErr } = await supabase.storage.from(bucket).list(slug, { limit: 100 });
        if (listErr || !archivos?.length) break;
        const { error: rmErr } = await supabase.storage.from(bucket).remove(archivos.map((a) => `${slug}/${a.name}`));
        if (rmErr) break;
      }
    } catch (e) {
      console.warn(`⚠️  No se pudo limpiar el bucket "${bucket}" de ${slug}:`, e?.message || e);
    }
  }

  invalidateCache(slug);
}

const validateEmail    = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const validatePassword = validNewPassword;
const validatePhone = (p) => {
  const digits = String(p).replace(/\s/g, "");
  return /^[0-9]{7,15}$/.test(digits) && (!digits.startsWith("54") || validInternationalPhone(digits));
};
const cleanPhone = (p) => p.toString().replace(/[\s()+-]/g, "").trim();

function fechaArgentinaISO(fecha = new Date()) {
  const local = new Date(fecha.toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" }));
  return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
}

function periodoArgentina(fecha = new Date()) {
  return `${fechaArgentinaISO(fecha).slice(0, 7)}-01`;
}

function fechaVencimientoComision(periodo) {
  const [year, month] = String(periodo || "").slice(0, 7).split("-").map(Number);
  if (!year || !month) return null;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-05`;
}

const COMISION_POR_PLAN = {
  gratis:  { tasa: TURNITS_COMISION_TASA, minima: TURNITS_COMISION_MINIMA_ARS },
  basico:  { tasa: 0, minima: 0 },
  premium: { tasa: 0,                     minima: 0 },
};
function configComisionPlan(plan, estadoSuscripcion) {
  return COMISION_POR_PLAN[plan] || COMISION_POR_PLAN.gratis;
}
function calcularComisionTurnits(base, plan = "gratis", estadoSuscripcion) {
  const cfg = configComisionPlan(plan, estadoSuscripcion);
  const importe = Number(base || 0);
  return Math.max(cfg.minima, Math.round(importe * cfg.tasa));
}

async function obtenerEstadoComisionesTurnits(slug) {
  const { data, error } = await supabase.from("turnits_comisiones")
    .select("id, importe, estado, periodo, created_at, metodo_pago, servicio, fecha_turno, turno_id")
    .eq("slug", slug).eq("estado", "pendiente")
    .order("created_at", { ascending: false });
  if (error) throw error;

  const filas = data || [];
  const saldoPendiente = filas.reduce((sum, row) => sum + Number(row.importe || 0), 0);
  const hoy = fechaArgentinaISO();
  const periodoActual = periodoArgentina();
  const vencidas = filas.filter((row) => {
    const vencimiento = fechaVencimientoComision(row.periodo);
    return String(row.periodo) < periodoActual && vencimiento && hoy > vencimiento;
  });
  const saldoVencido = vencidas.reduce((sum, row) => sum + Number(row.importe || 0), 0);
  return {
    movimientos: filas,
    saldo_pendiente: saldoPendiente,
    saldo_mes_actual: filas.filter((row) => String(row.periodo).slice(0, 10) === periodoActual)
      .reduce((sum, row) => sum + Number(row.importe || 0), 0),
    saldo_vencido: saldoVencido,
    cantidad_pendiente: filas.length,
    limite: TURNITS_COMISION_TOPE_ARS,
    bloqueada: saldoPendiente >= TURNITS_COMISION_TOPE_ARS || saldoVencido > 0,
    motivo_bloqueo: saldoVencido > 0 ? "deuda_vencida" : saldoPendiente >= TURNITS_COMISION_TOPE_ARS ? "limite_alcanzado" : null,
    vencimiento_proximo: filas.map((row) => fechaVencimientoComision(row.periodo)).filter(Boolean).sort()[0] || null,
  };
}

async function validarReservasPorComisiones(slug, comisionNueva = 0) {
  // El split retiene la comisión online; no hay bloqueos por saldo offline.
  return { permitido: true, estado: { bloqueada: false, saldo_pendiente: 0, saldo_vencido: 0 } };
}

// ¿La agenda pública del negocio está pausada por deuda de comisiones?
// (límite alcanzado o deuda vencida). Premium nunca. Se usa para mostrar el
// mismo 404/"suspendido" que cuando no se paga el plan.
async function agendaPausadaPorComisiones(slug, plan) {
  return false;
}

// Un cobro pendiente solo se puede reutilizar si sigue representando
// EXACTAMENTE la deuda actual (mismas comisiones pendientes, mismo importe).
// Si entró una comisión nueva o se anuló/pagó alguna, el preference quedó viejo.
function cobroCoincideConDeuda(cobro, estado) {
  if (!cobro || !cobro.init_point) return false;
  const idsCobro = (Array.isArray(cobro.comision_ids) ? cobro.comision_ids : []).map(String).sort();
  const idsDeuda = (estado.movimientos || []).map((m) => String(m.id)).sort();
  if (idsCobro.length !== idsDeuda.length) return false;
  if (idsCobro.some((id, i) => id !== idsDeuda[i])) return false;
  return Math.abs(Number(cobro.importe || 0) - Number(estado.saldo_pendiente || 0)) < 0.01;
}

// FIX-SEC: helper de sanitización estricta para valores que van a
// construirse dentro de filtros PostgREST (.or()). Rechaza cualquier
// caracter que no sea alfanumérico, @, ., -, _  -> evita que un email
// o teléfono "creativo" (ej: "a,id.gt.0@x.co") altere la sintaxis del
// filtro e inyecte condiciones extra (equivalente a SQL injection en
// la capa de filtros de Supabase).
const esValorSeguroParaFiltro = (v) => /^[a-zA-Z0-9@._-]+$/.test(v);

const calcularVencimiento = (diasExtra = 30, baseISO = null) => {
  const base = baseISO ? new Date(baseISO + "T12:00:00-03:00") : new Date();
  base.setDate(base.getDate() + diasExtra);
  return base.toISOString().split("T")[0];
};

// Determina si una fecha es día laboral (según horarios + excepciones). Devuelve la config del día o null.
function obtenerIntervalosDia(horarios, excepciones, fecha) {
  const excepcionesArr = excepciones || [];
  const excDelDia = Array.isArray(excepcionesArr)
    ? excepcionesArr.find((e) => (typeof e === "string" ? e === fecha : e?.fecha === fecha))
    : null;
  const excType = typeof excDelDia === "string" ? "block" : excDelDia?.type;

  if (excType === "block") return null;

  const toMin = (t) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };

  // Excepción con intervalos propios para ESTA fecha puntual
  if (excType === "custom") {
    const intervalos = (excDelDia?.slots || [])
      .map(([desde, hasta]) => [toMin(desde), toMin(hasta)])
      .filter(([ini, fin]) => ini != null && fin != null && fin > ini);
    return intervalos.length ? intervalos : null;
  }

  // Sin excepción: horario semanal recurrente de ese día
  const diasSemana = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  const diaConfig = horarios?.[diasSemana[new Date(fecha + "T12:00:00").getDay()]];
  if (!diaConfig?.activo) return null;

  const inicioJornada = toMin(diaConfig.jornada?.[0]);
  const finJornada    = toMin(diaConfig.jornada?.[1]);
  if (inicioJornada == null || finJornada == null || finJornada <= inicioJornada) return null;

  const dIni = toMin(diaConfig.descanso?.[0]);
  const dFin = toMin(diaConfig.descanso?.[1]);

  if (dIni != null && dFin != null && dFin > dIni) {
    const intervalos = [];
    if (dIni > inicioJornada) intervalos.push([inicioJornada, dIni]);
    if (finJornada > dFin)    intervalos.push([dFin, finJornada]);
    return intervalos;
  }
  return [[inicioJornada, finJornada]];
}

// ══════════════════════════════════════════════════════════════
// VALIDACIÓN DE ESTRUCTURA: horarios / excepciones
// FIX-SEC: antes /settings/:slug guardaba "horarios" y "excepciones"
// tal cual venían del body, sin validar forma. Un valor malformado
// no rompe la DB pero rompe silenciosamente el cálculo de slots.
// Estas funciones validan la forma esperada antes de guardar.
// ══════════════════════════════════════════════════════════════
function esFechaAgenda(fecha) {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha.startsWith("0000-")) return false;
  const dia = new Date(fecha + "T00:00:00Z");
  return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === fecha;
}

const esDuracionManualValida = value => Number.isInteger(value) && value >= 1 && value <= 1440;
const HORA_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DIAS_SEMANA_VALIDOS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

function validarHorarios(horarios) {
  if (typeof horarios !== "object" || horarios === null || Array.isArray(horarios)) return false;
  for (const [dia, config] of Object.entries(horarios)) {
    if (!DIAS_SEMANA_VALIDOS.includes(dia)) return false;
    if (typeof config !== "object" || config === null) return false;
    if (typeof config.activo !== "boolean") return false;
    if (config.activo) {
      if (!Array.isArray(config.jornada) || config.jornada.length !== 2) return false;
      if (!config.jornada.every((h) => HORA_REGEX.test(h))) return false;
      if (config.descanso !== undefined && config.descanso !== null) {
  const esVacio = Array.isArray(config.descanso) && config.descanso.every((h) => h == null);
  if (!esVacio) {
    if (!Array.isArray(config.descanso) || config.descanso.length !== 2) return false;
    if (!config.descanso.every((h) => HORA_REGEX.test(h))) return false;
  }
}
    }
  }
  return true;
}

function validarExcepciones(excepciones) {
  if (!Array.isArray(excepciones)) return false;
  const FECHA_REGEX = /^\d{4}-\d{2}-\d{2}$/;
  return excepciones.every((exc) => {
    if (typeof exc === "string") return FECHA_REGEX.test(exc);
    if (typeof exc !== "object" || exc === null) return false;
    if (!FECHA_REGEX.test(exc.fecha || "")) return false;
    if (!["block", "custom"].includes(exc.type)) return false;
    if (exc.type === "custom") {
      if (!Array.isArray(exc.slots)) return false;
      return exc.slots.every((s) => Array.isArray(s) && s.length === 2 && s.every((h) => HORA_REGEX.test(h)));
    }
    return true;
  });
}

function horaDentroDeIntervalos(horarios, excepciones, fecha, hora) {
  const intervalos = obtenerIntervalosDia(horarios, excepciones, fecha);
  if (!intervalos) return false;
  const [h, m] = hora.split(":").map(Number);
  const minutos = h * 60 + m;
  return intervalos.some(([ini, fin]) => minutos >= ini && minutos < fin);
}

function mediosOfflinePermitidos(user) {
  return planTieneFuncionesPremium(user?.plan);
}
function limitarPagosPorPlan(config) {
  const result={...config};
  if (result.metodo_pago === "sena") result.porcentaje_sena = Math.max(20, Math.min(100, Math.round(Number(result.porcentaje_sena) || 30)));
  if(!mediosOfflinePermitidos(result)) {
    result.acepta_transferencia=false;result.acepta_efectivo=false;result.datos_bancarios={};result.agenda_sin_pagos=false;
    if(result.metodo_pago === "none" || !result.metodo_pago)result.metodo_pago="total";
  }
  return result;
}
function usaCuentaMpPersonal(miembro) {
  return !!miembro?.puede_recibir_pagos_personales && !!miembro?.mp_access_token;
}
function configNegocioParaEquipo(user, miembro) {
  if (!miembro) return limitarPagosPorPlan(user);
  const config = { ...user };
  const configPersonal = [
    ...(miembro.puede_configurar_horarios ? ["horarios", "excepciones", "anticipacion_minutos"] : []),
    ...(miembro.puede_recibir_pagos_personales ? ["metodo_pago", "porcentaje_sena", "acepta_transferencia", "acepta_efectivo", "datos_bancarios", "agenda_sin_pagos"] : []),
  ];
  configPersonal.forEach((key) => {
    if (miembro[key] !== null && miembro[key] !== undefined) config[key] = miembro[key];
  });
  // The owner's switch pauses collection for the whole agenda. A saved
  // personal setting must not turn payments back on for one professional.
  if(mediosOfflinePermitidos(user) && user.agenda_sin_pagos === true)config.agenda_sin_pagos=true;
  // Mercado Pago es opcional por integrante: sin conexión individual usa
  // la cuenta central del negocio; con conexión, cobra en la cuenta propia.
  const usaCuentaPersonal = usaCuentaMpPersonal(miembro);
  config.mp_access_token = usaCuentaPersonal ? miembro.mp_access_token : user.mp_access_token;
  config.mp_refresh_token = usaCuentaPersonal ? miembro.mp_refresh_token : user.mp_refresh_token;
  config.mp_token_expires_at = usaCuentaPersonal ? miembro.mp_token_expires_at : user.mp_token_expires_at;
  config.mp_public_key = usaCuentaPersonal ? miembro.mp_public_key : user.mp_public_key;
  return limitarPagosPorPlan(config);
}

async function aplicarVarianteServicio(slug, servicioId, equipoId, servicio) {
  await sucursalesApp.validarEquipoReserva(slug,equipoId);
  if (!servicio) return servicio;
  const {data:scope,error:scopeError}=await supabase.from("servicios").select("owner_equipo_id").eq("slug",slug).eq("id",servicioId).maybeSingle();
  if(scopeError)throw scopeError;
  if(scope?.owner_equipo_id && scope.owner_equipo_id !== equipoId)throw new Error("Este servicio pertenece a otro profesional.");
  if (!equipoId || !UUID_REGEX.test(String(equipoId))) return servicio;
  const { data: variante, error } = await supabase.from("servicio_equipo")
    .select("precio_override, imagen_url_override, orden_override")
    .eq("servicio_id", servicioId).eq("equipo_id", equipoId).maybeSingle();
  if (error) throw error;
  if (!variante) throw new Error("El servicio no está asignado a este profesional.");
  return {
    ...servicio,
    precio: variante.precio_override !== null && variante.precio_override !== undefined
      ? Number(variante.precio_override) : servicio.precio,
    descripcion: variante.imagen_url_override
      ? `[img:${variante.imagen_url_override}]${String(servicio.descripcion || "").replace(/^\[img:.*?\]/s, "")}`
      : servicio.descripcion,
    orden: variante.orden_override !== null && variante.orden_override !== undefined
      ? variante.orden_override : servicio.orden,
  };
}

const ANTICIPACION_MINUTOS_DEFAULT = 30;
const ANTICIPACION_MINUTOS_MAX = 43200; // 30 días

function anticipacionEfectiva(anticipacionMinutos) {
  const valor = Number(anticipacionMinutos);
  return Number.isInteger(valor) && valor >= 1
    ? Math.min(valor, ANTICIPACION_MINUTOS_MAX)
    : ANTICIPACION_MINUTOS_DEFAULT;
}

function fechaHoraArgentinaEnMinutos(fecha, hora) {
  const [anio, mes, dia] = String(fecha || "").split("-").map(Number);
  const [horas, minutos] = String(hora || "").slice(0, 5).split(":").map(Number);
  if (![anio, mes, dia, horas, minutos].every(Number.isFinite)) return NaN;
  return Date.UTC(anio, mes - 1, dia, horas, minutos) / 60000;
}

const argentinaDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Argentina/Buenos_Aires",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function ahoraArgentinaEnMinutos() {
  const partes = argentinaDateTimeFormatter.formatToParts(new Date());
  const valores = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
  return fechaHoraArgentinaEnMinutos(
    `${valores.year}-${valores.month}-${valores.day}`,
    `${valores.hour}:${valores.minute}`
  );
}

function horarioDeReprogramacionVigente(fecha, hora) {
  return fechaHoraArgentinaEnMinutos(fecha, hora) > ahoraArgentinaEnMinutos();
}

function cumpleAnticipacionReserva(fecha, hora, anticipacionMinutos) {
  return fechaHoraArgentinaEnMinutos(fecha, hora) >= ahoraArgentinaEnMinutos() + anticipacionEfectiva(anticipacionMinutos);
}

// ══════════════════════════════════════════════════════════════
// HELPER: NOTIFICACIONES IN-APP (bandeja de entrada del panel)
// Inserta una fila en `notificaciones`. Nunca bloquea el flujo
// principal: si falla, solo se loguea.
// ══════════════════════════════════════════════════════════════
async function crearNotificacion({ slug, tipo, titulo, mensaje, data = {}, idempotencyId = null }) {
  titulo = tituloNotificacionLimpio(titulo);
  let equipoIdPush = null;
  try {
    const datosNotificacion = { ...(data || {}) };
    if (datosNotificacion.turno_id) {
      const { data: turnoRelacionado } = await supabase.from("turnos").select("equipo_id,sucursal_id")
        .eq("id", datosNotificacion.turno_id).eq("slug", slug).maybeSingle();
      if (turnoRelacionado?.equipo_id) datosNotificacion.equipo_id = turnoRelacionado.equipo_id;
      if (turnoRelacionado) datosNotificacion.sucursal_id = turnoRelacionado.sucursal_id || "principal";
    } else if (datosNotificacion.equipo_id) {
      const { data: miembroNotificacion } = await supabase.from("equipo").select("sucursal_id")
        .eq("id", datosNotificacion.equipo_id).eq("slug", slug).maybeSingle();
      if (miembroNotificacion) datosNotificacion.sucursal_id = miembroNotificacion.sucursal_id || "principal";
    }
    equipoIdPush = datosNotificacion.equipo_id || null;
    const { error } = await supabase.from("notificaciones").insert([{
      ...(idempotencyId ? { id: idempotencyId } : {}),
      slug, tipo, titulo, mensaje, data: datosNotificacion,
    }]);
    if (idempotencyId && error?.code === "23505") return false;
    if (idempotencyId && error) throw error;
    if (error) console.error("Error creando notificación:", error.message);
  } catch (e) {
    if (idempotencyId) throw e;
    console.error("Error creando notificación:", e.message);
  }
  enviarPush(slug, { titulo, mensaje, tipo, equipoId: equipoIdPush }).catch((e) => console.error("Error enviando push:", e.message));
  return true;
}

// ══════════════════════════════════════════════════════════════
// HELPER: TIPS DE BUENAS PRÁCTICAS (bandeja de entrada)
// ══════════════════════════════════════════════════════════════
async function generarTips(slug) {
  try {
    const [{ data: user }, { data: servicios }] = await Promise.all([
      supabase.from("usuarios").select("mp_access_token, logo_url, created_at").eq("slug", slug).maybeSingle(),
      supabase.from("servicios").select("id").eq("slug", slug).limit(1),
    ]);
    if (!user) return;

    const yaExiste = async (clave) => {
      const { data } = await supabase.from("notificaciones")
        .select("id").eq("slug", slug).eq("tipo", "tip")
        .contains("data", { clave }).maybeSingle();
      return !!data;
    };

    if (!user.mp_access_token && !(await yaExiste("conectar_mp"))) {
      await crearNotificacion({
        slug, tipo: "tip",
        titulo: "Te recomendamos conectar Mercado Pago",
        mensaje: "Con un método de pago activo (seña o pago total) reducís el ausentismo: los clientes que pagan casi no faltan.",
        data: { clave: "conectar_mp", seccion: "pagos" },
      });
    }

    if ((!servicios || servicios.length === 0) && !(await yaExiste("cargar_servicios"))) {
      await crearNotificacion({
        slug, tipo: "tip",
        titulo: "Cargá tus servicios",
        mensaje: "Definir servicios con precio y duración hace que la reserva sea más rápida y clara para tus clientes.",
        data: { clave: "cargar_servicios", seccion: "servicios" },
      });
    }

    if (!(await businessIcon(supabase, slug, user.logo_url)) && !(await yaExiste("subir_logo"))) {
      await crearNotificacion({
        slug, tipo: "tip",
        titulo: "Sumá la foto de tu negocio",
        mensaje: "Cargá una foto de perfil para que tus clientes identifiquen tu negocio al reservar.",
        data: { clave: "subir_logo", seccion: "perfil" },
      });
    }
  } catch (e) {
    console.error("Error generando tips:", e.message);
  }
}

// Notifica al primero en la lista de espera cuando se libera un cupo
async function notificarListaEspera(slug, fecha) {
  const { data: pendientes } = await supabase.from("lista_espera")
    .select("*").eq("slug", slug).eq("fecha", fecha).eq("estado", "pendiente")
    .order("created_at", { ascending: true }).limit(1);
  if (!pendientes?.length) return;

  const entrada = pendientes[0];
  const { data: user } = await supabase.from("usuarios").select("business_name").eq("slug", slug).maybeSingle();

  if ((entrada.canal_aviso === "email" || entrada.canal_aviso === "ambos") && entrada.email && emailEnabled) {
    sendNotificationEmail({
      action: "turnoLiberado", emailCliente: entrada.email, nombreCliente: entrada.nombre,
      businessName: user?.business_name || "", fecha, slug,
    }).catch((e) => console.error("Error mail lista de espera:", e.message));
  }

  if ((entrada.canal_aviso === "whatsapp" || entrada.canal_aviso === "ambos") && entrada.telefono) {
    enviarWhatsapp(entrada.telefono, WHATSAPP_TEMPLATE_LISTA_ESPERA, [
      { type: "body", parameters: [
        { type: "text", text: entrada.nombre.slice(0, 60) },
        { type: "text", text: (user?.business_name || "").slice(0, 60) },
        { type: "text", text: fecha },
      ]},
    ]).catch((e) => console.error("Error whatsapp lista de espera:", e.message));
  }

  await supabase.from("lista_espera").update({ estado: "notificado" }).eq("id", entrada.id);

  crearNotificacion({
    slug,
    tipo: "lista_espera",
    titulo: "Se avisó un cupo liberado",
    mensaje: `${entrada.nombre} fue notificado/a por ${entrada.canal_aviso} sobre un cupo libre el ${fecha}.`,
    data: { fecha },
  });
}

async function verificarPassword(passwordIngresado, passwordGuardado, userId) {
  const stored   = String(passwordGuardado);
  const esBcrypt = /^\$2[aby]\$/.test(stored);
  if (esBcrypt) return await bcrypt.compare(String(passwordIngresado), stored);
  const ok = stored === String(passwordIngresado);
  if (ok) {
    const hash = await bcrypt.hash(String(passwordIngresado), BCRYPT_ROUNDS);
    await supabase.from("usuarios").update({ password: hash }).eq("id", userId);
    console.log(`🔄 Password migrado a bcrypt: user ${userId}`);
  }
  return ok;
}

// ══════════════════════════════════════════════════════════════
// CACHÉ EN MEMORIA
// ══════════════════════════════════════════════════════════════
const globalCache = {};
const invalidateCache = (slug) => { delete globalCache[slug]; };

// ══════════════════════════════════════════════════════════════
// FIX-SEC: bloqueo de fuerza bruta por CUENTA (además del rate
// limit por IP que ya existía). Cuenta intentos fallidos de login
// por email/slug en memoria y bloquea temporalmente tras 8 intentos
// en 15 minutos. Es en memoria (no persiste un redeploy), pero corta
// el caso real: un atacante insistiendo contra una cuenta puntual
// aunque rote de IP.
// ══════════════════════════════════════════════════════════════
const intentosFallidosLogin = new Map(); // key -> { intentos, primerIntento, bloqueadoHasta }
const MAX_INTENTOS_LOGIN   = 8;
const VENTANA_INTENTOS_MS  = 15 * 60 * 1000;
const BLOQUEO_MS           = 15 * 60 * 1000;

function chequearBloqueoLogin(key) {
  const registro = intentosFallidosLogin.get(key);
  if (!registro) return { bloqueado: false };
  if (registro.bloqueadoHasta && Date.now() < registro.bloqueadoHasta) {
    return { bloqueado: true, minutosRestantes: Math.ceil((registro.bloqueadoHasta - Date.now()) / 60000) };
  }
  return { bloqueado: false };
}

function registrarIntentoFallidoLogin(key) {
  const ahora = Date.now();
  let registro = intentosFallidosLogin.get(key);
  if (!registro || ahora - registro.primerIntento > VENTANA_INTENTOS_MS) {
    registro = { intentos: 0, primerIntento: ahora, bloqueadoHasta: null };
  }
  registro.intentos += 1;
  if (registro.intentos >= MAX_INTENTOS_LOGIN) {
    registro.bloqueadoHasta = ahora + BLOQUEO_MS;
  }
  intentosFallidosLogin.set(key, registro);
}

function limpiarIntentosLogin(key) {
  intentosFallidosLogin.delete(key);
}

// ══════════════════════════════════════════════════════════════
// RATE LIMITING
// FIX-SEC: se agrega limiterCodigo, más estricto, para los endpoints
// de códigos numéricos de 6 dígitos (antes solo tenían el límite
// global de 200/min, que permite fuerza bruta sobre 1.000.000 de
// combinaciones en tiempo razonable).
// ══════════════════════════════════════════════════════════════
const limiterAuth    = rateLimit({ windowMs: 15 * 60 * 1000, max: 20,  message: { success: false, error: "Demasiados intentos. Probá de nuevo en unos minutos." },  standardHeaders: true, legacyHeaders: false });
const limiterBooking = rateLimit({ windowMs: 60 * 1000,       max: 20,  message: { success: false, error: "Demasiadas solicitudes de reserva. Probá de nuevo en un momento." } });
// FIX-429: antes respondía texto plano (no JSON), y el panel lo mostraba como
// "Error de conexión" en todos los widgets a la vez. Ahora responde JSON y con
// más margen (una carga del panel dispara decenas de requests).
const limiterAPI     = rateLimit({
  windowMs: 60 * 1000, max: 600,
  message: { success: false, error: "Demasiadas solicitudes. Probá de nuevo en un momento." },
});
const opcionesLimiteCodigo = { windowMs: 15 * 60 * 1000, max: 10,  message: { success: false, error: "Demasiados intentos. Probá de nuevo en unos minutos." }, standardHeaders: true, legacyHeaders: false };
const limiterCodigo = rateLimit(opcionesLimiteCodigo);
const limiterRegistroAgenda = rateLimit(opcionesLimiteCodigo);

// ══════════════════════════════════════════════════════════════
// MIDDLEWARES
// Browser calls require an explicitly allowed application or widget origin.
// Requests without Origin still require route authentication and authorization.
const browserOrigins = allowedOrigins(process.env);
app.use(originGuard(browserOrigins));
app.use(cors({
  origin: (origin, cb) => cb(null, origin || false),
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "x-api-key", "x-receipt-token"],
}));

// FIX-CACHE: ninguna respuesta de la API debe quedar cacheada (ni en el
// navegador, ni en una PWA instalada, ni en un proxy/CDN intermedio). Los
// datos del panel (turnos, stats, settings) cambian todo el tiempo y una
// respuesta vieja acá es exactamente lo que hace que "se quede en la versión
// de ayer". Va antes del rate limit para que también aplique a los 429.
app.use((req, res, next) => {
  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma":        "no-cache",
    "Expires":       "0",
  });
  next();
});

app.use(limiterAPI);
app.use(express.json({ limit: "10mb" }));
app.use(handleRequestBodyError);

// ══════════════════════════════════════════════════════════════
// MIDDLEWARE: JWT AUTH
// ══════════════════════════════════════════════════════════════
async function requireAuth(req, res, next) {
  try {
    const header = req.headers["authorization"];
    if (!header?.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, error: "No autorizado: falta el token." });
    }
    const token   = header.split(" ")[1];
    const secret  = process.env.JWT_SECRET;
    if (!secret) return res.status(500).json({ success: false, error: "JWT_SECRET no configurado." });
    const payload = jwt.verify(token, secret);
    if (payload.rol === "superadmin") { req.auth = payload; return next(); }
    if (payload.rol === "consumidor" || payload.consumidorId || !payload.slug) {
      return res.status(403).json({ success: false, error: "Esta cuenta no tiene acceso al panel del negocio." });
    }
    // All supplied business identifiers must agree; a path slug cannot
    // mask the body/query slug a handler later uses.
    const slugsSolicitados = [req.params.slug, req.body?.slug, req.query?.slug].filter(v => v != null && v !== "");
    if (slugsSolicitados.some(v => typeof v !== "string" || cleanSlug(v) !== payload.slug)) {
      return res.status(403).json({ success: false, error: "No autorizado para este negocio." });
    }
    if (payload.rol === "empleado") {
      // Las sesiones de empleado sólo acceden a su panel, aprobación acotada
      // de reservas pendientes y, si reciben el permiso, gestión de turnos propios.
      const puedeVincularApple = ["/auth/ios/apple/link","/auth/apple/link"].includes(req.path) && req.method === "POST";
      const puedeGestionarPush = ["/push/subscribe", "/push/ios-device"].includes(req.path) && ["POST", "DELETE"].includes(req.method);
      const puedeAprobarTurnoPropio = req.path === `/turnos/${req.params.id}` && req.method === "PUT" && !!req.params.id;
      const puedeCrearTurnoManualPropio = req.path === "/admin/turnos/manual" && req.method === "POST";
      if (!payload.equipoId) {
        return res.status(403).json({ success: false, error: "Esta sección no está disponible para tu perfil." });
      }
      const { data: miembro, error: miembroError } = await supabase.from("equipo")
        .select("id, slug, nombre, apellido, rol, activo, foto_url, color, es_dueño, sucursal_id, sucursales_ids, login_email, login_activado, horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, agenda_sin_pagos, mp_access_token, puede_configurar_horarios, puede_recibir_pagos_personales, puede_crear_servicios, puede_registrar_turnos_manuales, comision_por_servicio")
        .eq("id", payload.equipoId).eq("slug", payload.slug).eq("es_dueño", false).maybeSingle();
      if (miembroError) throw miembroError;
      if (!miembro || !isActivo(miembro.activo) || !miembro.login_activado) {
        return res.status(403).json({ success: false, error: "Tu acceso fue desactivado. Contactá al titular del negocio." });
      }
      const { data: negocio, error: negocioError } = await supabase.from("usuarios")
        .select("activo, plan, fecha_vencimiento").eq("slug", payload.slug).maybeSingle();
      if (negocioError) throw negocioError;
      if (!negocio || !isActivo(negocio.activo) || !planTieneFuncionesPremium(negocio.plan) ||
          (negocio.fecha_vencimiento && diasHastaVencer(negocio.fecha_vencimiento) <= 0)) {
        return res.status(403).json({ success: false, error: "El acceso del equipo no está habilitado para este negocio." });
      }
      req.auth = payload;
      req.empleado = miembro;
      req.sucursalAdmin = await sucursalesApp.resolverAdmin(req);
      if (req.sucursalAdmin) {
        try { await branchPanel.guard(req); }
        catch (error) {
          return res.status(error.status || 500).json({ success: false, error: error.publicMessage || "No se pudo verificar el acceso a la sucursal." });
        }
      } else if (!req.path.startsWith("/empleado/") && !puedeGestionarPush && !puedeVincularApple && !puedeAprobarTurnoPropio && !puedeCrearTurnoManualPropio && !rutaGestionTurnoPropio(req) && !(req.method === "GET" && /^\/agenda\/[^/]+$/.test(req.path)) && !/^\/sesion\/panel\//.test(req.path)) {
        return res.status(403).json({ success: false, error: "Esta sección no está disponible para tu perfil." });
      }
      return next();
    }
    if (!permiteRecuperarPlan(req.method, req.route?.path)) {
      const { data: cuenta, error } = await supabase.from("usuarios")
        .select("plan,fecha_vencimiento").eq("slug", payload.slug).maybeSingle();
      if (error) return res.status(503).json({ success: false, error: "No se pudo verificar el acceso al panel." });
      if (!cuenta) return res.status(403).json({ success: false, error: "No autorizado para este negocio." });
      if (planVencido(cuenta)) {
        return res.status(403).json({ success: false, code: "plan_expired", error: "Tu plan venció. Elegí un plan para volver al panel." });
      }
    }
    req.auth = payload;
    next();
  } catch (e) {
    if (e.name === "TokenExpiredError") {
      return res.status(401).json({ success: false, error: "Sesión expirada. Volvé a iniciar sesión." });
    }
    res.status(401).json({ success: false, error: "Token inválido." });
  }
}

// ══════════════════════════════════════════════════════════════
// COMISIONES TURNITS — saldo mensual por efectivo / transferencia
// ══════════════════════════════════════════════════════════════
const sucursalesApp=crearSucursales({app,supabase,requireAuth,cleanSlug,isActivo,invalidateCache,multer});
if (process.env.OTTURN_ENABLED === "true") registerOtturn({ app, db: supabase, findOtturnBookings, moveOtturnBooking, findOtturnAvailability, findOtturnFinance, findOtturnBookingsRead, toolValidators: {validarHorarios,validarExcepciones,obtenerIntervalosDia,isActivo,diasHastaVencer,validarReservasPorComisiones,validateEmail,validatePhone,cleanPhone,planTieneFuncionesPremium}, requireAuth, isQuoteMode: esAgendaPresupuesto, invalidateCache, limiter: rateLimit({windowMs:60000,max:60,standardHeaders:true,legacyHeaders:false,message:{success:false,error:"Demasiadas solicitudes. Probá de nuevo en un momento."}}) });
const branchPanel=createBranchPanel({app,supabase,requireAuth,cleanSlug,sedesParaHorarios:sucursalesApp.sedesParaHorarios});
allowsAccountPush = registerAccountPreferences({app,db:supabase,requireAuth});
registerAccountPasswordCode({ app, db: supabase, requireAuth, limiter: limiterAuth, bcrypt, rounds: BCRYPT_ROUNDS, validatePassword, passwordError: PASSWORD_ERROR });
registerMembresias({ app, supabase, requireAuth, cleanSlug, isActivo, diasHastaVencer, catalogoConProfesionales });
const consumerAccounts=createConsumerAccounts({app,supabase,bcrypt,jwt,limiterAuth,limiterCodigo,limiterRegistroAgenda,fetch,
  rounds:BCRYPT_ROUNDS,expiry:JWT_EXPIRY});
const receiptAccess = createReceiptAccess({ secret: () => process.env.JWT_SECRET, supabase, consumerAccounts });
const browse=createBrowse({app,supabase,jwt,bcrypt,requireAuth,consumerAccounts,limiterAuth,limiterBooking,limiterRead:rateLimit({windowMs:60000,max:90,standardHeaders:true,legacyHeaders:false,message:{success:false,error:"Demasiadas solicitudes. Probá de nuevo en un momento."}}),multer,
 configForMember:configNegocioParaEquipo,intervals:obtenerIntervalosDia,available:promoDisponibilidad,validateMember:sucursalesApp.validarEquipoReserva,
 checkCommissions:agendaPausadaPorComisiones,createCheckout:crearCheckoutOffer,
 notifyBooking:(t,u)=>{crearNotificacion({slug:t.slug,tipo:'turno_nuevo',titulo:'Canje de T-Coins',mensaje:`${t.nombre} canjeó ${t.tc_gastados} T-Coins por ${t.servicio_nombre}.`,data:{turno_id:t.id,equipo_id:t.equipo_id,fecha:t.fecha,hora:t.hora}});enviarMailTurno({adminEmail:u.email,emailCliente:t.email,nombreCliente:t.nombre,fechaHora:`${t.fecha} ${t.hora}`,slug:t.slug,servicio:t.servicio_nombre,profesional:t.equipo_nombre,precioTotal:Number(t.precio_cobrado),montoOnline:0,metodoPago:'canje',reprogramarUrl:armarReprogramarUrl(t.id,t.gestion_token,t.slug),extras:t.extras});invalidateCache(t.slug)},
 mail:sendNotificationEmail
});
registerBookingAccountMenu({
  app, supabase, auth: browse.auth, cleanSlug, limiterAuth,
  limiterRead: rateLimit({ windowMs: 60000, max: 45, standardHeaders: true, legacyHeaders: false, message: { success: false, error: "Demasiadas solicitudes. Probá de nuevo en un momento." } }),
  rescheduleUrl: armarReprogramarUrl, validPhone: validInternationalPhone,
});

const quoteGatewayContext = async (slug, memberId) => {
  const [userResult, memberResult] = await Promise.all([supabase.from("usuarios").select("*").eq("slug", slug).single(), supabase.from("equipo").select("*").eq("slug", slug).eq("id", memberId).single()]);
  if (userResult.error || memberResult.error) throw userResult.error || memberResult.error;
  return { user: userResult.data, member: memberResult.data };
};
const quoteGatewayToken = async ctx => {
  if (process.env.APP_ENV === "staging") {
    if (!MP_TEST_ACCESS_TOKEN) throw new Error("Falta la credencial de prueba de Mercado Pago.");
    return MP_TEST_ACCESS_TOKEN;
  }
  const token = usaCuentaMpPersonal(ctx.member) ? await obtenerTokenMpVigenteEquipo(ctx.user.slug, ctx.member.id, ctx.member) : await obtenerTokenMpVigente(ctx.user.slug, ctx.user);
  if (!token) throw new Error("El negocio debe reconectar Mercado Pago."); return token;
};
const quoteGatewayRequest = async (ctx, path, options = {}) => {
  const response = await fetch(`https://api.mercadopago.com${path}`, { ...options, headers: { Authorization: `Bearer ${await quoteGatewayToken(ctx)}`, "Content-Type": "application/json", ...options.headers }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error("No pudimos verificar la operación con Mercado Pago."); return response.json();
};
const quotePayments = createQuotePayments({supabase,context:browse.quoteContext,available:promoDisponibilidad,apiUrl:API_URL,siteUrl:WEB_URL,
  enabled:quoteBookingEnabled && process.env.QUOTE_PAYMENTS_ENABLED === "true" && !!QUOTE_WEBHOOK_SECRET && (process.env.APP_ENV !== "staging" || !!MP_TEST_ACCESS_TOKEN),
  gateway:{context:quoteGatewayContext,
    canPay:ctx=>process.env.APP_ENV === "staging" ? !!MP_TEST_ACCESS_TOKEN : !!ctx.config?.mp_access_token,
    seller:async ctx=>({id:String((await quoteGatewayRequest(ctx,"/users/me")).id)}),
    preference:async(ctx,body,key)=>{
      const fee=process.env.APP_ENV === "staging" ? 0 : planCobraComision(ctx.user.plan,ctx.user.estado_suscripcion)?calcularComisionTurnits(Number(body.items[0].unit_price),ctx.user.plan,ctx.user.estado_suscripcion):0;
      return new Preference(new MercadoPagoConfig({accessToken:await quoteGatewayToken(ctx)})).create({body:{...body,...(fee>0?{marketplace_fee:fee}:{})},requestOptions:{idempotencyKey:key}});
    },
    payment:(ctx,id)=>quoteGatewayRequest(ctx,`/v1/payments/${encodeURIComponent(id)}`),
    search:(ctx,id)=>quoteGatewayRequest(ctx,`/v1/payments/search?external_reference=${encodeURIComponent(id)}&sort=date_created&criteria=desc&limit=20`),
    refund:(ctx,id,key)=>quoteGatewayRequest(ctx,`/v1/payments/${encodeURIComponent(id)}/refunds`,{method:"POST",headers:{"X-Idempotency-Key":key},body:"{}"})
  },
  notify:async consultation=>crearNotificacion({slug:consultation.slug,tipo:"presupuesto_reintegrado",titulo:"Pago reintegrado",mensaje:"Se reintegró un pago de presupuesto que no pudo confirmarse. Revisá la consulta.",data:{consulta_id:consultation.id}})
});
if (quotePayments.enabled) {
  const retryQuoteRefunds = () => quotePayments.retryRefunds().catch(() => console.error("Quote refund reconciliation unavailable"));
  setInterval(retryQuoteRefunds,60000).unref(); void retryQuoteRefunds();
}
createQuoteBooking({app,supabase,consumerAuth:browse.auth,requireAuth,limiter:rateLimit({windowMs:60000,max:120,standardHeaders:true,legacyHeaders:false,message:{success:false,error:"Demasiadas solicitudes. Probá de nuevo en un momento."}}),guestLimiter:rateLimit({windowMs:15*60*1000,max:12,standardHeaders:true,legacyHeaders:false,message:{success:false,error:"Demasiadas solicitudes. Probá de nuevo en un momento."}}),context:browse.quoteContext,available:promoDisponibilidad,multer,payments:quotePayments,webhookSecret:QUOTE_WEBHOOK_SECRET,enabled:quoteBookingEnabled});
if (quoteBookingEnabled) {
  const cleanup = createReferenceCleanup(supabase);
  const run = () => cleanup().catch(() => console.error("Quote reference cleanup pending"));
  setInterval(run,3600000).unref(); void run();
}

// Sólo se asocian reservas a una cuenta verificada mediante su JWT, nunca por email del formulario.
async function consumidorReserva(req) {
 const raw=req.headers.authorization?.split(' ')[1];if(!raw)return null;
 let payload;try{payload=jwt.verify(raw,process.env.JWT_SECRET)}catch{throw Object.assign(new Error('Tu sesión venció. Volvé a iniciar sesión.'),{status:401})}
 if(payload.rol!=='consumidor')return null;
 const c=await consumerAccounts.findById(payload.consumidorId);
 if(!c?.activo||!c?.email_verificado)throw Object.assign(new Error('La cuenta de usuario ya no está activa.'),{status:401});return c.id;
}

const membershipBusiness = async (slug, { allowInactive = false, allowPresupuesto = false } = {}) => {
  const { data: user, error } = await supabase.from("usuarios").select(
    "slug,business_name,activo,fecha_vencimiento,plan,estado_suscripcion,modo_agenda,acepta_transferencia,acepta_efectivo,datos_bancarios,agenda_sin_pagos,metodo_pago,mp_access_token,mp_refresh_token,mp_token_expires_at"
  ).eq("slug", cleanSlug(slug)).maybeSingle();
  if (error) throw error;
  if (!user || (!allowInactive && (!isActivo(user.activo) || user.estado_suscripcion === "suspendido" || (!allowPresupuesto && user.modo_agenda === "presupuesto") ||
    (user.fecha_vencimiento && diasHastaVencer(user.fecha_vencimiento) <= 0) ||
    await agendaPausadaPorComisiones(user.slug, user.plan)))) {
    throw Object.assign(new Error("El negocio no está disponible para realizar compras."), { status: 404 });
  }
  return { user, member: null };
};

function membershipMethods(ctx) {
  const user = limitarPagosPorPlan(ctx.user);
  if (user.agenda_sin_pagos) return [];
  const bank = user.datos_bancarios || {};
  const online = !!user.mp_access_token && ["sena", "total"].includes(user.metodo_pago);
  return [
    ...(online ? ["mercadopago", ...(process.env.MP_TURNERO_PUBLIC_KEY && process.env.JWT_SECRET ? ["tarjeta"] : [])] : []),
    ...(user.acepta_transferencia && (bank.cbu || bank.alias) ? ["transferencia"] : []),
    ...(user.acepta_efectivo ? ["efectivo"] : []),
  ];
}

const storefrontPaymentGateway = {
    publicKey: process.env.MP_TURNERO_PUBLIC_KEY,
    search: (ctx, id) => quoteGatewayRequest(ctx, `/v1/payments/search?external_reference=${encodeURIComponent(id)}&sort=date_created&criteria=desc&limit=20`),
    cardMethods: ctx => quoteGatewayRequest(ctx, "/v1/payment_methods"),
    card: (ctx, body, key) => {
      const fee = process.env.APP_ENV === "staging" ? 0 : planCobraComision(ctx.user.plan, ctx.user.estado_suscripcion)
        ? calcularComisionTurnits(body.transaction_amount, ctx.user.plan, ctx.user.estado_suscripcion) : 0;
      return quoteGatewayRequest(ctx, "/v1/payments", {
        method: "POST", headers: { "X-Idempotency-Key": key },
        body: JSON.stringify({ ...body, ...(fee > 0 ? { application_fee: fee } : {}) }),
      });
    },
    seller: ctx => quoteGatewayRequest(ctx, "/users/me"),
    preference: async (ctx, body, key) => {
      const fee = process.env.APP_ENV === "staging" ? 0 : planCobraComision(ctx.user.plan, ctx.user.estado_suscripcion)
        ? calcularComisionTurnits(body.items.reduce((total,item)=>total+Number(item.unit_price)*Number(item.quantity),0), ctx.user.plan, ctx.user.estado_suscripcion) : 0;
      return new Preference(new MercadoPagoConfig({ accessToken: await quoteGatewayToken(ctx) }))
        .create({ body: { ...body, ...(fee > 0 ? { marketplace_fee: fee } : {}) }, requestOptions: { idempotencyKey: key } });
    },
    payment: (ctx, id) => quoteGatewayRequest(ctx, `/v1/payments/${encodeURIComponent(id)}`),
    refund: (ctx, id, key) => quoteGatewayRequest(ctx, `/v1/payments/${encodeURIComponent(id)}/refunds`, {
      method: "POST", headers: { "X-Idempotency-Key": key }, body: "{}",
    }),
  };

registerMembershipPayments({
  app, supabase, consumerId: consumidorReserva, business: membershipBusiness, apiUrl: API_URL, siteUrl: WEB_URL,
  limiter: limiterBooking, requireAuth, methods: membershipMethods,
  uploadProof: (req, res) => new Promise((resolve, reject) => {
    upload.single("comprobante")(req, res, error => error
      ? reject(Object.assign(new Error(error.message), { status: 400 })) : resolve());
  }),
  notify: order => crearNotificacion({
    slug: order.slug, tipo: "sistema", titulo: "Pago de suscripción pendiente",
    mensaje: `Revisá el cobro de ${order.nombre} en Mi Agenda.`,
    data: { seccion: "agenda", membresia_periodo_id: order.id },
  }),
  gateway: storefrontPaymentGateway,
});


// Purchases of products use the business's own payment settings, never an
// appointment or a professional's personal Mercado Pago account.
const productBusiness = (slug, options = {}) => membershipBusiness(slug,{...options,allowPresupuesto:true});
async function productPickupLocations(ctx) {
  const slug=ctx.user.slug;
  const [branchRows,profile] = await Promise.all([
    supabase.from("sucursales").select("id,nombre,direccion,activo,es_principal,foto_archivo").eq("slug",slug).order("created_at"),
    supabase.from("negocio_perfiles").select("direccion").eq("slug",slug).maybeSingle(),
  ]);
  if(branchRows.error)throw branchRows.error;
  if(profile.error)throw profile.error;
  const rows=branchRows.data||[];
  const principal=rows.find(row=>row.es_principal);
  const activeIds=await sucursalesApp.sedesActivas(slug,ctx.user);
  const publicBranch=row=>({id:row.es_principal?"principal":row.id,nombre:row.nombre,direccion:row.direccion||"",
    foto_url:row.foto_archivo?supabase.storage.from("logos").getPublicUrl(slug+"/perfil/"+row.foto_archivo).data.publicUrl:null});
  return [
    ...(activeIds.has("principal")&&(!principal||principal.activo)?[principal?publicBranch(principal):{id:"principal",nombre:"Local principal",direccion:profile.data?.direccion||"",foto_url:null}]:[]),
    ...rows.filter(row=>!row.es_principal&&row.activo&&activeIds.has(row.id)).map(publicBranch),
  ];
}
const productCheckoutEnabled=process.env.PRODUCT_CHECKOUT_ENABLED!=="false";
const productOrders=registerProductOrders({
  app,supabase,consumerId:consumidorReserva,business:productBusiness,methods:membershipMethods,gateway:storefrontPaymentGateway,
  apiUrl:API_URL,siteUrl:WEB_URL,limiter:limiterBooking,requireAuth,cleanSlug,pickups:productPickupLocations,enabled:productCheckoutEnabled,webhookSecret:QUOTE_WEBHOOK_SECRET,
  uploadProof:(req,res)=>new Promise((resolve,reject)=>upload.single("comprobante")(req,res,error=>error?reject(Object.assign(new Error(error.message),{status:400})):resolve())),
  notify:order=>crearNotificacion({slug:order.slug,tipo:"sistema",titulo:order.estado==="pagado"?"Nuevo pedido de producto":order.estado==="reintegro_pendiente"?"Pedido con reintegro pendiente":"Pedido de producto pendiente",
    mensaje:`${order.cantidad} × ${order.nombre}. Retiro en ${order.sucursal_nombre}. Revisá el pedido en Productos.`,
    data:{seccion:"servicios",vista:"extras",pedido_producto_id:order.id}}),
});
if(productCheckoutEnabled){
  const retryProductRefunds=()=>productOrders.retryRefunds().catch(()=>console.error("Product refund reconciliation unavailable"));
  setInterval(retryProductRefunds,60000).unref();
  let reconcilingProducts=false;
  setInterval(async()=>{if(reconcilingProducts)return;reconcilingProducts=true;try{await productOrders.reconcilePending()}catch{console.error("Product payment reconciliation unavailable")}finally{reconcilingProducts=false}},90000).unref();
}

app.get("/comisiones-turnits/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const [{ data: user, error: userError }, estado] = await Promise.all([
      supabase.from("usuarios").select("plan, estado_suscripcion").eq("slug", slug).maybeSingle(),
      obtenerEstadoComisionesTurnits(slug),
    ]);
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const periodoActual = periodoArgentina();
    const { desde, hasta } = rangoPeriodoArg("mes");
    const [{ data: turnosMes, error: turnosError }, { data: comisionesOfflineMes, error: comisionesMesError }, cobroTurno] = await Promise.all([
      supabase.from("turnos")
        .select("estado," + camposIngreso + "," + camposCobroTurno)
        .eq("slug", slug).gte("fecha", desde).lte("fecha", hasta),
      supabase.from("turnits_comisiones")
        .select("importe, estado").eq("slug", slug).eq("periodo", periodoActual).neq("estado", "anulada"),
      cargarCobroTurno(supabase, slug),
    ]);
    if (turnosError) throw turnosError;
    if (comisionesMesError) throw comisionesMesError;

    let ingresoBruto = 0, ingresoMp = 0, ingresoMpConDetalle = 0, ingresoOffline = 0;
    let comisionMpReal = 0, comisionTurnitsOnline = 0, turnosMpSinDetalle = 0, turnosMpConDetalle = 0;
    for (const turno of turnosMes || []) {
      comisionTurnitsOnline += Number(turno.comision_plataforma || 0);
      if (turno.estado === "cancelado" || turno.estado === "pendiente") continue;
      const montoCobrado = cobroTurno(turno).bruto / 100;
      ingresoBruto += cobroTurno(turno).bruto / 100;
      if (montoCobrado === 0) continue;
      if (turno.metodo_pago === "mercadopago") {
        ingresoMp += montoCobrado;
        if (turno.comision_mp == null) turnosMpSinDetalle++;
        else {
          turnosMpConDetalle++;
          ingresoMpConDetalle += montoCobrado;
          comisionMpReal += Number(turno.comision_mp || 0);
        }
      } else if (["efectivo", "transferencia"].includes(turno.metodo_pago)) {
        ingresoOffline += montoCobrado;
      }
    }
    const comisionTurnitsOfflineMes = (comisionesOfflineMes || []).reduce((sum, row) => sum + Number(row.importe || 0), 0);
    const r2 = (n) => Math.round(n * 100) / 100;
    const comisionTurnitsMes = comisionTurnitsOnline + comisionTurnitsOfflineMes;
    const totalComisionesMes = comisionMpReal + comisionTurnitsMes;

    const { data: cobroPendiente } = await supabase.from("turnits_comision_cobros")
      .select("id, importe, init_point, created_at, comision_ids").eq("slug", slug).eq("estado", "pendiente")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    // Si el preference ya no coincide con la deuda actual (entró una comisión
    // nueva, se anuló o se pagó otra) no se ofrece "continuar pago pendiente":
    // el botón vuelve a "Pagar saldo" y se genera uno nuevo con el saldo real.
    const cobroPendienteVigente = cobroCoincideConDeuda(cobroPendiente, estado) ? cobroPendiente : null;

    res.json({
      success: true,
      ...estado,
      plan: user.plan || "gratis",
      ...(esPlanVip(user.plan) ? { bloqueada: false, motivo_bloqueo: null } : {}),
      periodo_actual: periodoArgentina(),
      metricas_mes: {
        desde, hasta,
        ingreso_bruto: r2(ingresoBruto),
        ingreso_mercado_pago: r2(ingresoMp),
        ingreso_mercado_pago_con_detalle: r2(ingresoMpConDetalle),
        ingreso_efectivo_transferencia: r2(ingresoOffline),
        turnos_mp_con_detalle: turnosMpConDetalle,
        comision_mercado_pago: r2(comisionMpReal),
        comision_turnits_online: r2(comisionTurnitsOnline),
        comision_turnits_efectivo_transferencia: r2(comisionTurnitsOfflineMes),
        comision_turnits_total: r2(comisionTurnitsMes),
        total_comisiones: r2(totalComisionesMes),
        ingreso_neto_estimado: r2(ingresoBruto - totalComisionesMes),
        turnos_mp_sin_detalle: turnosMpSinDetalle,
      },
      cobro_pendiente: cobroPendienteVigente
        ? { id: cobroPendienteVigente.id, importe: cobroPendienteVigente.importe, init_point: cobroPendienteVigente.init_point, created_at: cobroPendienteVigente.created_at }
        : null,
      movimientos: estado.movimientos.map((m) => ({
        id: m.id, turno_id: m.turno_id, importe: Number(m.importe || 0),
        estado: m.estado, periodo: m.periodo, fecha_turno: m.fecha_turno,
        servicio: m.servicio, metodo_pago: m.metodo_pago,
        vencimiento: fechaVencimientoComision(m.periodo),
      })),
    });
  } catch (e) {
    console.error("Error GET /comisiones-turnits:", e.message);
    res.status(500).json({ success: false, error: "No se pudo cargar el saldo de comisiones." });
  }
});

app.post("/comisiones-turnits/:slug/pagar", requireAuth, (_req, res) => {
  return res.status(410).json({success:false,error:"El pago de saldos fue retirado. Las comisiones online se descuentan automáticamente."});
});

// ══════════════════════════════════════════════════════════════
// MIDDLEWARE: ADMIN KEY
// FIX-SEC: comparación en tiempo constante (crypto.timingSafeEqual)
// en vez de "===", para no filtrar por timing cuánto del secret
// coincide. Requiere que ambos buffers tengan el mismo largo, por
// eso se compara el largo primero (si difiere, ya es inválido).
// ══════════════════════════════════════════════════════════════
const requireAdminKey = (req, res, next) => {
  const key = req.headers["x-api-key"] || "";
  const secret = process.env.ADMIN_SECRET || "";
  if (!secret) return res.status(401).json({ success: false, error: "No autorizado." });

  const keyBuf    = Buffer.from(String(key));
  const secretBuf = Buffer.from(secret);
  const valido = keyBuf.length === secretBuf.length && crypto.timingSafeEqual(keyBuf, secretBuf);

  if (!valido) return res.status(401).json({ success: false, error: "No autorizado." });
  next();
};

// ══════════════════════════════════════════════════════════════
// MIDDLEWARE: SUPERADMIN
// Acepta JWT de admin (login normal desde /login, tabla "admins")
// o la x-api-key (para llamadas server-to-server / cron). Así no
// rompemos nada de lo que ya usaba requireAdminKey directamente.
// ══════════════════════════════════════════════════════════════
function requireSuperadmin(req, res, next) {
  const header = req.headers["authorization"];
  if (header?.startsWith("Bearer ")) {
    try {
      const payload = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET);
      if (payload.rol === "superadmin") { req.auth = payload; return next(); }
    } catch (e) { /* si el JWT falla o no es de superadmin, probamos con x-api-key abajo */ }
  }
  return requireAdminKey(req, res, next);
}


// ══════════════════════════════════════════════════════════════
// HELPERS DE MÉTRICAS
// ══════════════════════════════════════════════════════════════
function generarRangoDias(desdeISO, cantidad) {
  const dias = [];
  const base = new Date(desdeISO + "T12:00:00");
  for (let i = 0; i < cantidad; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    dias.push(d.toISOString().split("T")[0]);
  }
  return dias;
}

function agruparPagos(movimientos) {
  const porDia = {}, porSemana = {}, porMes = {};
  const porEstado = { aprobado: 0, pendiente: 0, rechazado: 0 };
  let volumenTotal = 0, cantidadTotal = 0;

  movimientos.forEach((movimiento) => {
    const estado = "aprobado";
    const fecha = fechaArgentinaISO(new Date(movimiento.momento));
    const monto = movimiento.centavos;
    const diaSemana = new Date(fecha + "T12:00:00Z").getUTCDay();
    const semKey = sumarDiasISO(fecha, -((diaSemana + 6) % 7));
    const mesKey = fecha.slice(0, 7);

    if (!porDia[fecha])     porDia[fecha]     = { volumen: 0, cantidad: 0, aprobado: 0, pendiente: 0, rechazado: 0 };
    if (!porSemana[semKey]) porSemana[semKey] = { label: semKey, volumen: 0, cantidad: 0 };
    if (!porMes[mesKey])    porMes[mesKey]    = { label: mesKey, volumen: 0, cantidad: 0 };

    porDia[fecha].volumen      += monto;
    porDia[fecha].cantidad     += 1;
    porDia[fecha][estado]       = (porDia[fecha][estado] || 0) + 1;
    porSemana[semKey].volumen  += monto; porSemana[semKey].cantidad += 1;
    porMes[mesKey].volumen     += monto; porMes[mesKey].cantidad    += 1;
    porEstado[estado]           = (porEstado[estado] || 0) + 1;

    volumenTotal += monto;
    if (monto > 0) cantidadTotal += 1;
  });

  for (const periodo of [porDia, porSemana, porMes]) {
    for (const fila of Object.values(periodo)) fila.volumen /= 100;
  }
  return {
    porDia,
    porSemana:      Object.values(porSemana).sort((a, b) => a.label.localeCompare(b.label)),
    porMes:         Object.values(porMes).sort((a, b)    => a.label.localeCompare(b.label)),
    porEstado, volumenTotal: volumenTotal / 100, cantidadTotal,
    ticketPromedio: cantidadTotal > 0 ? Math.round(volumenTotal / cantidadTotal / 100) : 0,
  };
}

// ══════════════════════════════════════════════════════════════
// HELPERS DE MÉTRICAS — widgets del dashboard nuevo del panel
//  · "Servicios más pedidos"        -> stats.serviciosMasPedidos
//  · "¿Cuándo vuelven tus clientes?" -> stats.diasRecurrentes
// Ambos devuelven [{ nombre, cantidad, porcentaje }] ordenado de mayor a menor.
// ══════════════════════════════════════════════════════════════
const NOMBRES_DIAS_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

// Cuenta reservas por servicio. `porcentaje` es sobre el total de turnos que
// tienen servicio asignado (los turnos sin servicio no entran en la cuenta).
function calcularServiciosMasPedidos(turnos, limite = 5) {
  const conteo = Object.create(null);
  let total = 0;
  (turnos || []).forEach((t) => {
    const nombre = String(t.servicio_nombre || "").trim();
    if (!nombre || nombre === "null") return;
    conteo[nombre] = (conteo[nombre] || 0) + 1;
    total += 1;
  });
  return Object.entries(conteo)
    .map(([nombre, cantidad]) => ({ nombre, cantidad, porcentaje: Math.round((cantidad / total) * 100) }))
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre))
    .slice(0, limite);
}

// Días de la semana en los que los clientes VUELVEN. Una "visita de retorno" es
// cualquier turno de un cliente que no sea su primero (confirmado/completado).
// Los pendientes de aprobación, cancelados y no-shows no cuentan como visita.
// Los turnos cargados a mano (sin teléfono ni email) no se pueden atribuir a
// un cliente, así que se ignoran.
function calcularDiasRecurrentes(turnos) {
  const ESTADOS_VISITA = ["confirmado", "completado"];
  const porCliente = {};
  (turnos || []).forEach((t) => {
    if (!ESTADOS_VISITA.includes(t.estado) || !t.fecha) return;
    const key = t.telefono || t.email?.toLowerCase();
    if (!key) return;
    if (!porCliente[key]) porCliente[key] = [];
    porCliente[key].push(`${t.fecha} ${(t.hora || "").slice(0, 5)}`);
  });

  const cantidadPorDia = {};
  let total = 0;
  Object.values(porCliente).forEach((visitas) => {
    visitas.sort().slice(1).forEach((f) => {   // se descarta la primera visita
      const dia = new Date(f.slice(0, 10) + "T12:00:00").getDay();
      cantidadPorDia[dia] = (cantidadPorDia[dia] || 0) + 1;
      total += 1;
    });
  });

  return Object.entries(cantidadPorDia)
    .map(([dia, cantidad]) => ({ nombre: NOMBRES_DIAS_SEMANA[dia], cantidad, porcentaje: Math.round((cantidad / total) * 100) }))
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre));
}

// Ranking del mes: todos los turnos confirmados/completados, incluso primeras visitas.
function calcularDiasConMasTurnos(turnos) {
  const conteo = Array(7).fill(0);
  for (const t of turnos || []) {
    if (!["confirmado", "completado"].includes(t.estado) || !fechaISOValida(String(t.fecha || "").slice(0, 10))) continue;
    conteo[new Date(String(t.fecha).slice(0, 10) + "T12:00:00Z").getUTCDay()]++;
  }
  const total = conteo.reduce((a,b) => a+b, 0);
  return conteo.map((cantidad,dia) => ({nombre:NOMBRES_DIAS_SEMANA[dia],cantidad,porcentaje:total ? Math.round(cantidad / total * 100) : 0,dia}))
    .filter(d => d.cantidad > 0).sort((a,b) => b.cantidad-a.cantidad || ((a.dia+6)%7)-((b.dia+6)%7));
}

// El panel guarda la imagen del servicio dentro de "[img:URL]texto".
function largoDescripcionServicio(descripcion) {
  return String(descripcion ?? "").replace(/^\[img:.*?\]/s, "").length;
}

// ══════════════════════════════════════════════════════════════
// COMPARATIVAS "Cómo venís respecto al período anterior" (panel)
// El mes compara el acumulado hasta hoy con los mismos días del mes anterior;
// la semana compara semanas calendario completas. Las reservas futuras ya
// confirmadas cuentan dentro del rango que les corresponde.
// Todo con fechas ISO "YYYY-MM-DD" (sin husos horarios de por medio).
// ══════════════════════════════════════════════════════════════
const sumarDiasISO = (iso, n) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function rangosComparativos(hoyISO) {
  const ini = (iso) => iso.slice(0, 8) + "01";
  const inicioMes    = ini(hoyISO);
  const finMesAnt    = sumarDiasISO(inicioMes, -1);
  const inicioMesAnt = ini(finMesAnt);
  // En la comparación mensual, alinea el avance de ambos meses por día del
  // calendario: el 5 de octubre se compara con el 5 de septiembre, no con el
  // cierre completo de septiembre.
  const diaActual = Number(hoyISO.slice(8, 10));
  const diaMaximoMesAnterior = Number(finMesAnt.slice(8, 10));
  const finMesAntComparable = `${inicioMesAnt.slice(0, 8)}${String(Math.min(diaActual, diaMaximoMesAnterior)).padStart(2, "0")}`;

  const dow            = new Date(hoyISO + "T12:00:00Z").getUTCDay(); // 0 = domingo
  const diasDesdeLunes = dow === 0 ? 6 : dow - 1;
  const inicioSem      = sumarDiasISO(hoyISO, -diasDesdeLunes);
  const inicioSemAnt   = sumarDiasISO(inicioSem, -7);
  const finSemActual   = sumarDiasISO(inicioSem, 6);
  const finSemAnt      = sumarDiasISO(inicioSemAnt, 6);
  const anio = Number(hoyISO.slice(0, 4));
  const mismoDiaAnioAnterior = `${anio - 1}-${hoyISO.slice(5)}`;
  const finAnioAnterior = mismoDiaAnioAnterior.slice(5) === "02-29" ? `${anio - 1}-02-28` : mismoDiaAnioAnterior;

  return {
    mes:    { actual: { desde: inicioMes, hasta: hoyISO }, anterior: { desde: inicioMesAnt, hasta: finMesAntComparable } },
    semana: { actual: { desde: inicioSem, hasta: finSemActual }, anterior: { desde: inicioSemAnt, hasta: finSemAnt } },
    anio: { actual: { desde: `${anio}-01-01`, hasta: hoyISO }, anterior: { desde: `${anio - 1}-01-01`, hasta: finAnioAnterior } },
  };
}

// ══════════════════════════════════════════════════════════════
// HELPER: ENVIAR MAIL DE TURNO
// ══════════════════════════════════════════════════════════════
// FIX-SEÑA: se agrega "tipoCobro" (sena | total | null), separado de
// "metodoPago" (el canal: mercadopago | transferencia | efectivo). Antes
// el mail decidía "seña vs total" mirando metodoPago, lo cual solo
// funcionaba por accidente para Mercado Pago (porque ahí el canal y el
// tipo de cobro se guardaban mezclados en el mismo campo) y nunca
// funcionó para transferencia. Ahora ambos datos viajan por separado y
// el template de Apps Script arma el mensaje ("seña" / "total" / "resto
// pendiente") en base a tipoCobro, sea cual sea el canal.
function enviarMailTurno({ adminEmail, emailCliente, nombreCliente, fechaHora, slug, servicio, profesional, precioTotal, montoOnline, metodoPago, tipoCobro, reprogramarUrl, extras }) {
  if (!emailEnabled) return;
  const panelUrl = `${PANEL_URL}/${slug}`;
  const extrasPayload = Array.isArray(extras)
    ? extras.map((e) => ({ nombre: e.nombre, precio: Number(e.precio) || 0 }))
    : [];

  sendNotificationEmail({
    action:        "newAppointmentEmail",
    nombreCliente,
    fechaHora,
    adminEmail,
    emailCliente:  emailCliente || "",
    slug,
    servicio:      servicio     || "",
    profesional:   profesional  || "",
    precioTotal:   precioTotal  || 0,
    montoOnline:   montoOnline  || 0,
    metodoPago:    metodoPago   || "none",
    tipoCobro:     tipoCobro    || null,
    extras:        extrasPayload,   // ← nuevo
    panelUrl,
  }).catch((e) => console.error("Error mail turno admin:", e.message));

  if (emailCliente) {
    sendNotificationEmail({
      action:        "newAppointmentEmailCliente",
      nombreCliente,
      fechaHora,
      emailCliente,
      slug,
      servicio:      servicio    || "",
      profesional:   profesional || "",
      precioTotal:   precioTotal || 0,
      montoOnline:   montoOnline || 0,
      metodoPago:    metodoPago  || "none",
      tipoCobro:     tipoCobro   || null,
      extras:        extrasPayload,   // ← nuevo
      reprogramarUrl: reprogramarUrl || "",
    }).catch((e) => console.error("Error mail turno cliente:", e.message));
  }
}

// ══════════════════════════════════════════════════════════════
// HELPER: AVISAR CONFLICTO DE SOBREVENTA AL ADMIN
// ══════════════════════════════════════════════════════════════
function enviarMailConflictoTurno({ adminEmail, nombreCliente, fechaHora, slug, payment_id, monto }) {
  if (!adminEmail || !emailEnabled) return;
  sendNotificationEmail({
    action: "turnoConflicto",
    adminEmail,
    nombreCliente,
    fechaHora,
    slug,
    payment_id,
    monto,
    panelUrl: `${PANEL_URL}/${slug}`,
  }).catch((e) => console.error("Error mail conflicto turno:", e.message));
}

// ══════════════════════════════════════════════════════════════
// RUTAS BASE
// ══════════════════════════════════════════════════════════════
app.get("/",       (_, res) => res.json({ status: "online", version: "13.8-sec", timestamp: new Date().toISOString() }));
app.get("/health", (_, res) => res.json({ status: "ok",     timestamp: new Date().toISOString() }));

// ══════════════════════════════════════════════════════════════
// PANEL — Versión vigente (auto-actualización del panel)
// GET /panel-version
// El panel (componente de Framer) consulta esto al abrir, cada pocos
// minutos y cuando la app vuelve a primer plano. Si "version" es distinta
// de PANEL_BUILD_VERSION (constante dentro del componente), sabe que
// quedó una versión vieja en caché y se recarga sola.
// OPCIONAL: sin PANEL_VERSION devuelve version "" y el panel se apoya solo
// en la detección por huella de scripts (no requiere mantenimiento).
// Uso para forzar la actualización de todos: subir PANEL_BUILD_VERSION en el
// código del componente, PUBLICAR en Framer, y recién ahí poner el mismo
// valor en PANEL_VERSION en Render.
// ══════════════════════════════════════════════════════════════
app.get("/panel-version", (_, res) => res.json({ success: true, version: PANEL_VERSION }));

// ══════════════════════════════════════════════════════════════
// REGISTRO — PASO 1
// POST /registro/iniciar
// ══════════════════════════════════════════════════════════════
app.get("/planes", (_req,res) => res.json({success:true, moneda:"ARS", dias_prueba_basico:DIAS_PRUEBA, dias_prueba_premium:DIAS_PRUEBA, comision_trial:{minima:0,tasa:0}, comision_trial_por_plan:{basico:configComisionPlan("basico","trial"),premium:configComisionPlan("premium","trial")}, planes:[
  {id:"gratis",nombre:"Gratis",precio_mensual:0,miembros_adicionales:0,comision_minima:300,comision_tasa:0.02,clientes_visibles:10,finanzas:true,temas:false,promociones:false,pagos_directos:false,sin_cobro:false,sucursales:false,soporte:"lista_espera"},
  {id:"basico",nombre:"Básico",precio_mensual:PRECIO_BASICO,precio_anual:precioAnualPlan("basico"),descuento_anual:33,dias_anual:365,miembros_adicionales:2,comision_minima:0,comision_tasa:0,clientes_visibles:50,finanzas:true,temas:true,promociones:true,pagos_directos:true,sin_cobro:true,sucursales:false,soporte:"lista_espera"},
  {id:"premium",nombre:"Premium",precio_mensual:PRECIO_PREMIUM,precio_anual:precioAnualPlan("premium"),descuento_anual:33,dias_anual:365,miembros_adicionales:null,comision_minima:0,comision_tasa:0,clientes_visibles:null,finanzas:true,temas:true,promociones:true,pagos_directos:true,sin_cobro:true,sucursales:true,soporte:"prioritario"}
]}));

function emitirRegistroSocial(provider, sub, extras = {}) {
  return jwt.sign({ provider, ...extras }, process.env.JWT_SECRET, {
    algorithm: "HS256", subject: sub, audience: "turnits-registro-negocio-social", expiresIn: "45m",
  });
}

function leerRegistroSocial(ticket) {
  if (typeof ticket !== "string" || ticket.length > 4096) return null;
  try {
    const data = jwt.verify(ticket, process.env.JWT_SECRET, {
      algorithms: ["HS256"], audience: "turnits-registro-negocio-social",
    });
    if (!["apple", "google"].includes(data.provider) || typeof data.sub !== "string") return null;
    if (data.provider === "apple" && typeof data.refresh !== "string") return null;
    if (data.provider === "google" && typeof data.email !== "string") return null;
    return data;
  } catch { return null; }
}

app.post("/registro/iniciar", limiterAuth, async (req, res) => {
  try {
    if (!process.env.RESEND_API_KEY)
      return res.status(503).json({ success: false, error: "El correo de verificación no está disponible ahora." });
    const { nombre_persona, apellido, email, telefono, business_name, password, horarios, duracion_turno, plan, codigo_referido } = req.body;
    const modoAgenda = req.body.modo_agenda || "normal";
    if (!["normal", "presupuesto"].includes(modoAgenda) || (modoAgenda === "presupuesto" && !quoteBookingEnabled)) return res.status(400).json({success:false,error:"Este tipo de agenda todavía no está habilitado."});
    const rubros = req.body.rubros === undefined ? null : validCategories(req.body.rubros, false);
    if (req.body.rubros !== undefined && !rubros)
      return res.status(400).json({success:false,error:"Elegí un solo rubro para tu negocio."});
    if(rubros && (typeof nombre_persona !== "string" || !nombre_persona.trim() || typeof apellido !== "string" || !apellido.trim() || typeof email !== "string" || email.length>254 || typeof telefono !== "string" || !telefono || typeof password !== "string" || Buffer.byteLength(password)>72 || typeof business_name !== "string" || typeof req.body.usuario !== "string"))
      return res.status(400).json({success:false,error:"Revisá los datos del negocio y completá todos los campos."});
    const requestedSlug = req.body.usuario === undefined ? null : String(req.body.usuario).trim().toLowerCase();
    if (rutasReservadas.has(requestedSlug)) return res.status(409).json({success:false,error:"Ese usuario está reservado. Elegí otro."});
    if (requestedSlug !== null && (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(requestedSlug) || requestedSlug.endsWith("-")))
      return res.status(400).json({success:false,error:"El enlace debe tener entre 2 y 30 letras minúsculas, números o guiones."});

    if (!nombre_persona || !email || !password || !business_name)
      return res.status(400).json({ success: false, error: "Faltan campos obligatorios." });
    if (!validateEmail(email))
      return res.status(400).json({ success: false, error: "Email inválido." });
    if (!validRegistrationPassword(password))
      return res.status(400).json({ success: false, error: REGISTRATION_PASSWORD_ERROR });
    if (telefono && !(rubros ? validInternationalPhone(cleanPhone(telefono)) : validatePhone(cleanPhone(telefono))))
      return res.status(400).json({ success: false, error: "Ingresá un teléfono válido con código de país y de área." });
    if (business_name.trim().length < 2)
      return res.status(400).json({ success: false, error: "El nombre del negocio es demasiado corto." });
    // FIX-SEC: nombre_persona / apellido / business_name ahora se validan
    // en largo y se recortan caracteres de control, para reducir el
    // riesgo de que texto libre malicioso termine en mails/paneles sin escapar.
    if (nombre_persona.trim().length > 80 || business_name.trim().length > 80 || (apellido && apellido.trim().length > 80)) {
      return res.status(400).json({ success: false, error: "Alguno de los campos es demasiado largo." });
    }
    // FIX-SEC: si mandan horarios en el registro, se valida la forma.
    if (horarios !== undefined && horarios !== null && !validarHorarios(horarios)) {
      return res.status(400).json({ success: false, error: "Formato de horarios inválido." });
    }

    const emailClean = email.trim().toLowerCase();

    const { data: yaExiste } = await supabase
      .from("usuarios").select("id").eq("email", emailClean).maybeSingle();
    if (yaExiste)
      return res.status(409).json({ success: false, error: "Ya existe una cuenta con ese email." });

    if (rubros) {
      const conflicts = await Promise.all([
        supabase.from("equipo").select("id").eq("login_email",emailClean).maybeSingle(),
        supabase.from("admins").select("id").eq("email",emailClean).maybeSingle(),
      ]);
      if(conflicts.some(result=>result.error)) throw conflicts.find(result=>result.error).error;
      if(conflicts.some(result=>result.data)) return res.status(409).json({success:false,error:"Ya existe una cuenta con ese email. Iniciá sesión."});
    }
    if(requestedSlug) {
      const {data:taken,error:slugError}=await supabase.from("usuarios").select("id").eq("slug",requestedSlug).maybeSingle();
      if(slugError) throw slugError;
      if(taken) return res.status(409).json({success:false,error:"Ese usuario ya está en uso. Elegí otro."});
    }

    let codigoReferido = null;
    if (codigo_referido !== undefined) {
      codigoReferido = typeof codigo_referido === "string" ? normalizarReferralCode(codigo_referido) : null;
      if (!codigoReferido) return res.status(400).json({ success: false, error: "Revisá el código de referido." });
      const { data: referido, error: errorReferido } = await supabase.from("usuarios")
        .select("id").eq("referral_code", codigoReferido).maybeSingle();
      if (errorReferido) throw errorReferido;
      if (!referido) return res.status(400).json({ success: false, error: "Ese código de referido no existe." });
    }

    const password_hash = await bcrypt.hash(String(password), BCRYPT_ROUNDS);
    const codigo        = crypto.randomInt(100000, 1000000).toString();
    const codigo_expiry = new Date(Date.now() + 1000 * 60 * 15).toISOString();

    const { error } = await supabase.from("registros_pendientes").upsert([{
      email:          emailClean,
      nombre_persona: nombre_persona.trim(),
      apellido:       apellido?.trim()       || null,
      telefono:       telefono ? cleanPhone(telefono) : null,
      business_name:  business_name.trim(),
      password_hash,
      plan:           PLANES_VALIDOS.includes(plan) ? plan : "gratis",
      referral_code:  codigoReferido,
      horarios:       horarios && typeof horarios === "object" ? horarios : null,
      duracion_turno: parseInt(duracion_turno) || 30,
      codigo,
      codigo_expiry,
      rubro: rubros?.[0] || null,
      slug_solicitado: requestedSlug,
      ...(quoteBookingEnabled ? {modo_agenda:modoAgenda} : {}),
    }], { onConflict: "email" });

    if (error) throw error;

    await sendRegistrationCode({
      to: emailClean, name: nombre_persona.trim(), code: codigo,
      idempotencyKey: `business-registration/${crypto.randomUUID()}`,
    });
    res.json({ success: true, message: "Código enviado. Revisá tu email." });

  } catch (e) {
    console.error("Error en /registro/iniciar:", e.message);
    res.status(500).json({ success: false, error: "No se pudo iniciar el registro." });
  }
});

// ══════════════════════════════════════════════════════════════
// REGISTRO — PASO 2
// POST /registro/verificar
// FIX-SEC: agregado limiterCodigo (además de limiterAuth) para
// cortar fuerza bruta sobre el código de 6 dígitos.
// ══════════════════════════════════════════════════════════════
app.post("/registro/verificar", limiterAuth, limiterCodigo, async (req, res) => {
  try {
    const { email, codigo, registro_social } = req.body;
    if (!email || !codigo)
      return res.status(400).json({ success: false, error: "Faltan email y código." });

    const emailClean = email.trim().toLowerCase();
    const social = registro_social === undefined ? null : leerRegistroSocial(registro_social);
    if (registro_social !== undefined && !social) return res.status(400).json({
      success: false, error: "La vinculación venció. Volvé a iniciar sesión con Apple o Google.",
    });
    if (social?.provider === "google" && emailClean !== social.email) return res.status(400).json({
      success: false, error: "Registrá el negocio con el mismo correo que verificaste con Google.",
    });

    const { data: pendiente, error } = await supabase
      .from("registros_pendientes").select("*")
      .eq("email", emailClean).maybeSingle();

    if (error) throw error;
    if (!pendiente)
      return res.status(404).json({ success: false, error: "No hay un registro pendiente para ese email." });
    if (pendiente.codigo !== codigo.trim())
      return res.status(400).json({ success: false, error: "Código incorrecto." });
    if (new Date(pendiente.codigo_expiry) < new Date())
      return res.status(400).json({ success: false, error: "El código expiró. Iniciá el registro de nuevo." });

    const { data: yaExiste } = await supabase
      .from("usuarios").select("id").eq("email", emailClean).maybeSingle();
    if (yaExiste)
      return res.status(409).json({ success: false, error: "Ya existe una cuenta con ese email." });

    const slug              = pendiente.slug_solicitado || await generarSlugUnico(pendiente.business_name);
    if(rutasReservadas.has(slug)) return res.status(409).json({success:false,error:"Ese usuario está reservado. Registrate con otro."});
    if(pendiente.slug_solicitado) {
      const {data:taken,error:slugError}=await supabase.from("usuarios").select("id").eq("slug",slug).maybeSingle();
      if(slugError) throw slugError;
      if(taken) return res.status(409).json({success:false,error:"Ese usuario ya está en uso. Volvé atrás y elegí otro."});
    }
    const planFinal         = PLANES_VALIDOS.includes(pendiente.plan) ? pendiente.plan : "gratis";
    const fechaVencimiento  = planTieneFuncionesPremium(planFinal) ? calcularVencimiento(DIAS_PRUEBA) : null;
    const estadoSuscripcion = planTieneFuncionesPremium(planFinal) ? "trial" : "activo";

    const insertData = {
      nombre_persona:     pendiente.nombre_persona,
      apellido:           pendiente.apellido           || null,
      email:              emailClean,
      telefono:           pendiente.telefono           || null,
      business_name:      pendiente.business_name,
      ...(pendiente.rubro ? {rubro:pendiente.rubro} : {}),
      ...(quoteBookingEnabled ? {modo_agenda:pendiente.modo_agenda || "normal"} : {}),
      slug,
      password:           pendiente.password_hash,
      plan:               planFinal,
      // FIX-UX: antes arrancaba en "none" (sin cobro online) incluso en
      // el trial premium, así que el negocio nacía sin poder cobrar hasta
      // que alguien entrara a tocar el switch manualmente. Default: Total
      // del servicio (una vez que conecte MP, ya puede cobrar el 100%).
      metodo_pago:        "total",
      porcentaje_sena:    30,
      excepciones:        [],
      activo:             "true",
      email_verificado:   true,
      estado_suscripcion: estadoSuscripcion,
      fecha_vencimiento:  fechaVencimiento,
    };
    if (pendiente.horarios)       insertData.horarios       = pendiente.horarios;
    if (pendiente.duracion_turno) insertData.duracion_turno = pendiente.duracion_turno;

    const { data: nuevo, error: insertError } = social
      ? await supabase.rpc("registrar_negocio_social", {
        p_usuario: insertData, p_proveedor: social.provider, p_sub: social.sub, p_refresh: social.refresh ?? null,
      })
      : await supabase.from("usuarios").insert([insertData])
        .select("id, slug, business_name, email, nombre_persona, plan, estado_suscripcion, fecha_vencimiento").single();

    if (insertError) {
      if (insertError.code === "23505")
        return res.status(409).json({ success: false, error: social
          ? "El correo, el nombre de usuario o el acceso con Apple o Google ya están asociados. Revisá tus datos o ingresá a la cuenta existente."
          : "El email o usuario ya está registrado. Volvé atrás para revisarlo." });
      throw insertError;
    }

    await supabase.from("registros_pendientes").delete().eq("email", emailClean);

    registrarReferido(nuevo, pendiente).catch((e) => console.error("Error registrando referido:", e.message));
    asegurarReferralCode(nuevo.slug).catch((e) => console.error("Error generando referral_code:", e.message));

    try {
  await supabase.from("equipo").insert([{
    slug: nuevo.slug,
    nombre: nuevo.nombre_persona,
    apellido: pendiente.apellido || null,
    color: "#6366F1",
    rol: "dueño",
    activo: true,
    es_dueño: true,
  }]);
} catch (e) {
  console.error("No se pudo crear la fila de equipo del dueño:", e.message);
}
    
    if (emailEnabled) {
      sendNotificationEmail({
        action:      "bienvenida",
        adminEmail:  nuevo.email,
        nombre:      nuevo.nombre_persona,
        slug:        nuevo.slug,
        panel_url:   `${PANEL_URL}/${nuevo.slug}`,
        dias_prueba: planTieneFuncionesPremium(planFinal) ? DIAS_PRUEBA : 0,
      }).catch((e) => console.error("Error mail bienvenida:", e.message));
    }

    crearNotificacion({
      slug: nuevo.slug,
      tipo: "sistema",
      titulo: "¡Bienvenido a Turnits!",
      mensaje: "Tu cuenta está lista. Configurá tus servicios y horarios para empezar a recibir turnos.",
      data: { clave: "bienvenida" },
    });
    generarTips(nuevo.slug);

    const secret = process.env.JWT_SECRET;
    const token  = secret
      ? jwt.sign({ slug: nuevo.slug, negocioId: nuevo.id, rol: "owner" }, secret, { expiresIn: JWT_EXPIRY })
      : null;

    console.log(`✅ Registro verificado y cuenta creada: ${slug}`);

    res.status(201).json({
      success:           true,
      slug:              nuevo.slug,
      business_name:     nuevo.business_name,
      plan:              nuevo.plan,
      requiere_pago:     false,
      panel_url:         `${PANEL_URL}/${nuevo.slug}`,
      token,
      dias_prueba:       planFinal === "basico" ? DIAS_PRUEBA : null,
      fecha_vencimiento: fechaVencimiento,
    });

  } catch (e) {
    console.error("Error en /registro/verificar:", e.message);
    res.status(500).json({ success: false, error: "No se pudo verificar el registro." });
  }
});

// ══════════════════════════════════════════════════════════════
// REGISTRO — Reenviar código
// POST /registro/reenviar-codigo
// ══════════════════════════════════════════════════════════════
app.post("/registro/reenviar-codigo", limiterAuth, async (req, res) => {
  try {
    if (!process.env.RESEND_API_KEY)
      return res.status(503).json({ success: false, error: "El correo de verificación no está disponible ahora." });
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, error: "Email requerido." });

    const emailClean = email.trim().toLowerCase();

    const { data: pendiente, error } = await supabase
      .from("registros_pendientes").select("nombre_persona")
      .eq("email", emailClean).maybeSingle();

    if (error) throw error;
    if (!pendiente)
      return res.status(404).json({ success: false, error: "No hay un registro pendiente para ese email." });

    const codigo        = crypto.randomInt(100000, 1000000).toString();
    const codigo_expiry = new Date(Date.now() + 1000 * 60 * 15).toISOString();

    const { error: updateError } = await supabase.from("registros_pendientes")
      .update({ codigo, codigo_expiry })
      .eq("email", emailClean);
    if (updateError) throw updateError;

    await sendRegistrationCode({
      to: emailClean, name: pendiente.nombre_persona, code: codigo,
      idempotencyKey: `business-registration/${crypto.randomUUID()}`,
    });
    res.json({ success: true, message: "Código reenviado." });

  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo reenviar el código." });
  }
});

// ══════════════════════════════════════════════════════════════
// TURNOS — Check cliente duplicado
// POST /turnos/check-cliente
// ══════════════════════════════════════════════════════════════
app.post("/turnos/check-cliente", limiterBooking, async (req, res) => {
  try {
    const { slug, email, telefono } = req.body;
    const slugClean = cleanSlug(slug || "");

    if (!slugClean || (!email && !telefono)) {
      return res.status(400).json({ success: false, error: "Faltan parámetros." });
    }

    const emailClean = email?.trim().toLowerCase();
    const phoneClean = telefono ? cleanPhone(telefono.toString()) : null;

    if (emailClean && !validateEmail(emailClean)) {
      return res.status(400).json({ success: false, error: "Email inválido." });
    }
    if (phoneClean && !validatePhone(phoneClean)) {
      return res.status(400).json({ success: false, error: "Teléfono inválido." });
    }

    const hoy = new Date().toISOString().split("T")[0];

    const [porEmail, porTelefono] = await Promise.all([
      emailClean
        ? supabase.from("turnos").select("id, email, telefono")
            .eq("slug", slugClean).gte("fecha", hoy).neq("estado", "cancelado").eq("email", emailClean)
        : Promise.resolve({ data: [] }),
      phoneClean
        ? supabase.from("turnos").select("id, email, telefono")
            .eq("slug", slugClean).gte("fecha", hoy).neq("estado", "cancelado").eq("telefono", phoneClean)
        : Promise.resolve({ data: [] }),
    ]);

    const turnos = [...(porEmail.data || []), ...(porTelefono.data || [])];
    const existe = turnos.length > 0;
    const coincide_email    = existe && !!emailClean && turnos.some(t => t.email?.toLowerCase() === emailClean);
    const coincide_telefono = existe && !!phoneClean && turnos.some(t => t.telefono === phoneClean);

    res.json({ success: true, existe, coincide_email, coincide_telefono });
  } catch (e) {
    console.error("Error en /turnos/check-cliente:", e.message);
    res.status(500).json({ success: false, error: "Error al verificar el cliente." });
  }
});

// ══════════════════════════════════════════════════════════════
// AUTH — LOGIN
// POST /login
// FIX-SEC: bloqueo temporal por cuenta tras varios intentos
// fallidos (además del rate limit por IP), y limpieza del contador
// al loguear con éxito.
// ══════════════════════════════════════════════════════════════
// Acceso Google integrado en el servidor principal.
async function datosSesionSocial(user, member, consumer) {
  let payload, result;
  if (user) {
    const days = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const expired = days !== null && days <= 0;
    if (!isActivo(user.activo) && !expired) return { error: 'Este negocio está desactivado.' };
    payload = {slug:user.slug,negocioId:user.id,rol:'owner'};
    result = {slug:user.slug,email:user.email,business_name:user.business_name,nombre_persona:user.nombre_persona,apellido:user.apellido || '',plan:user.plan || 'gratis',suscripcion:{estado:expired?'suspendido':user.estado_suscripcion || 'trial',fecha_vencimiento:user.fecha_vencimiento,dias_restantes:days,vencida:expired}};
    if (expired && planTieneFuncionesPremium(user.plan)) result.redirect='renovar';
  } else if(consumer && consumer.activo === true && consumer.email_verificado === true) {
    payload={consumidorId:consumer.id,rol:'consumidor'};
    result={tipo_cuenta:'usuario',rol:'consumidor',consumidor_id:consumer.id,email:consumer.email,nombre_persona:consumer.nombre_persona,apellido:consumer.apellido || '',intereses:consumer.intereses,redirect:'browse'};
  } else if (member && !member.es_dueño && member.login_activado && isActivo(member.activo)) {
    const {data:business,error} = await supabase.from('usuarios').select('activo,plan,fecha_vencimiento').eq('slug',member.slug).maybeSingle();
    if (error) throw error;
    if (!business || !isActivo(business.activo) || !planTieneFuncionesPremium(business.plan) || (business.fecha_vencimiento && diasHastaVencer(business.fecha_vencimiento) <= 0)) return { error: 'El acceso del equipo no está habilitado para este negocio.' };
    payload = {slug:member.slug,equipoId:member.id,rol:'empleado'};
    result = {slug:member.slug,email:member.login_email,rol:'empleado',equipo_id:member.id,nombre_persona:`${member.nombre}${member.apellido ? ' '+member.apellido : ''}`};
  } else return { error: 'El acceso a esta cuenta está desactivado.' };
  return { payload, result };
}

function registerGoogleRoutes({ app, limiterAuth, supabase, jwt, bcrypt, crypto, JWT_EXPIRY, isActivo, diasHastaVencer, planTieneFuncionesPremium, verificarPassword, chequearBloqueoLogin, registrarIntentoFallidoLogin, limpiarIntentosLogin, verifyGoogle, env = process.env }) {
  const challenges = new Map();
  const iosGoogleClientId = '506021794027-qdrsihspgejv5kbgo8mptmun08bu2ir8.apps.googleusercontent.com';
  const isIOS = req => req.path.toLowerCase().startsWith('/auth/ios/google');
  const isAndroid = req => req.path.toLowerCase().startsWith('/auth/android/google');
  const isNative = req => isIOS(req) || isAndroid(req);
  const clientFor = req => isIOS(req) ? iosGoogleClientId : env.GOOGLE_CLIENT_ID;
  const origins = new Set((env.GOOGLE_ALLOWED_ORIGINS || 'https://turnits.com,https://www.turnits.com').split(',').map(v => v.trim()).filter(Boolean));
  function onlyOrigin(req, res, next) {
    const origin = req.headers.origin;
    const allowed = isNative(req) ? !origin || origin === 'capacitor://localhost' || origin === 'https://localhost' : origins.has(origin);
    if (!allowed || !req.is('application/json')) return res.status(403).json({success:false,error:'Origen no autorizado.'});
    res.setHeader('Cache-Control', 'no-store');
    return next();
  }
  function cleanup() { for (const [key, challenge] of challenges) if (challenge.expiry < Date.now()) challenges.delete(key); }
  app.post(['/auth/google/challenge', '/auth/ios/google/challenge', '/auth/android/google/challenge'], limiterAuth, onlyOrigin, (req, res) => {
    const audience = clientFor(req);
    if (!audience) return res.status(503).json({success:false,error:'El acceso con Google todavía no está configurado.'});
    cleanup();
    if (challenges.size >= 2000) return res.status(503).json({success:false,error:'Probá de nuevo en un momento.'});
    const nonce = crypto.randomBytes(32).toString('hex');
    challenges.set(nonce, { audience, expiry: Date.now() + 5 * 60 * 1000 });
    return res.json({success:true,nonce});
  });
  app.post(['/auth/google', '/auth/ios/google', '/auth/android/google'], limiterAuth, onlyOrigin, async (req, res) => {
    try {
      const audience = clientFor(req);
      if (!audience || !env.JWT_SECRET) return res.status(503).json({success:false,error:'El acceso con Google todavía no está configurado.'});
      const {credential, nonce, tipo_cuenta} = req.body || {};
      if (tipo_cuenta && !['usuario','negocio'].includes(tipo_cuenta)) return res.status(400).json({success:false,error:'Elegí el tipo de cuenta.'});
      const challenge = typeof nonce === 'string' ? challenges.get(nonce) : null;
      if (typeof credential !== 'string' || credential.length > 16000 || !challenge || challenge.audience !== audience || challenge.expiry < Date.now()) return res.status(401).json({success:false,error:'Volvé a seleccionar tu cuenta de Google.'});
      challenges.delete(nonce); // Consume synchronously before provider verification.
      let google;
      try { google = await verifyGoogle(credential, audience); }
      catch (error) {
        if (error.code === 'ERR_MODULE_NOT_FOUND') return res.status(503).json({success:false,error:'Falta configurar Google en el servidor.'});
        return res.status(401).json({success:false,error:'No pudimos verificar tu cuenta de Google. Volvé a intentar.'});
      }
      if (!google || google.nonce !== nonce || typeof google.sub !== 'string' || !google.sub || google.email_verified !== true) return res.status(401).json({success:false,error:'La credencial de Google no es válida.'});
      let bindingQuery = supabase.from('google_login_accounts').select('google_sub,usuario_id,equipo_id,consumidor_id').eq('google_sub',google.sub);
      if (tipo_cuenta) bindingQuery = bindingQuery.eq('tipo_cuenta',tipo_cuenta);
      const {data:bindings,error:bindingError} = await bindingQuery;
      if (bindingError) throw bindingError;
      if (bindings.length > 1) return res.status(409).json({success:false,code:'account_type_required',error:'Elegí Usuario o Negocio para iniciar sesión.'});
      const binding = bindings[0];
      let user = null, member = null, consumer = null;
      const email = typeof google.email === 'string' ? google.email.trim().toLowerCase() : '';
      if (binding) {
        const table = binding.usuario_id ? 'usuarios' : binding.equipo_id ? 'equipo' : 'consumidores';
        const id = binding.usuario_id || binding.equipo_id || binding.consumidor_id;
        const {data,error} = await supabase.from(table).select('*').eq('id',id).maybeSingle();
        if (error) throw error;
        if (binding.usuario_id) user = data; else if(binding.equipo_id) member = data; else consumer = data;
      } else {
        // Sólo el email del token verificado; nunca se toma un email enviado por el navegador.
        const authoritative = email.endsWith('@gmail.com') || (typeof google.hd === 'string' && google.hd.length > 0);
        if (!email || (!authoritative && tipo_cuenta !== 'negocio')) return res.status(403).json({success:false,code:'google_email_not_authoritative',error:'Para este correo, ingresá con tu acceso habitual. También podés usar una cuenta Gmail o Google Workspace.'});
        if (tipo_cuenta !== 'usuario') {
          const {data:owner,error:ownerError} = await supabase.from('usuarios').select('*').eq('email',email).maybeSingle();
          if (ownerError) throw ownerError;
          if (owner) user = owner;
          else {
            const {data:employee,error:employeeError} = await supabase.from('equipo').select('*').eq('login_email',email).eq('es_dueño',false).maybeSingle();
            if (employeeError) throw employeeError;
            member = employee;
          }
        }
        if (tipo_cuenta !== 'negocio' && !user && !member) {
          const {data,error}=await supabase.from('consumidores').select('*').eq('email',email).maybeSingle();
          if(error) throw error;
          consumer=data;
        }
        if (!authoritative && (user || member || consumer)) return res.status(403).json({success:false,error:'Ingresá con tu acceso habitual para este correo.'});
        if (!user && !member && !consumer) {
          return res.status(404).json({
            success: false, code: 'google_registration_required',
            error: 'Completá el registro de tu cuenta para empezar.', email,
            ...(tipo_cuenta === 'negocio' ? {
              registro_social: emitirRegistroSocial('google', google.sub, { email }),
              nombre: typeof google.given_name === 'string' ? google.given_name.slice(0, 80) : '',
              apellido: typeof google.family_name === 'string' ? google.family_name.slice(0, 80) : '',
            } : {}),
          });
        }
      }
      const session = await datosSesionSocial(user, member, consumer);
      if (session.error) return res.status(403).json({ success: false, error: session.error });
      const { payload, result } = session;

      if (!binding) {
        const {error} = await supabase.from('google_login_accounts').insert({google_sub:google.sub,usuario_id:user?.id || null,equipo_id:member?.id || null,consumidor_id:consumer?.id || null});
        if (error?.code === '23505') return res.status(409).json({success:false,error:'Esta cuenta ya está conectada a otra cuenta de Google. Usá esa cuenta o tu acceso habitual.'});
        if (error) throw error;
        limpiarIntentosLogin(email);
      }
      const token = jwt.sign(payload,env.JWT_SECRET,{expiresIn:JWT_EXPIRY});
      return res.json({success:true,...result,token});
    } catch (error) {
      console.error('Error de login Google:',error.code || error.name || 'unknown');
      return res.status(500).json({success:false,error:'No pudimos completar el acceso con Google. Probá de nuevo.'});
    }
  });
}


let googleClientPromise;
async function verifyGoogle(credential, audience) {
  googleClientPromise ||= import('google-auth-library').then(({ OAuth2Client }) => new OAuth2Client());
  const client = await googleClientPromise;
  const ticket = await client.verifyIdToken({ idToken: credential, audience });
  return ticket.getPayload();
}
registerGoogleRoutes({ app, limiterAuth, supabase, jwt, bcrypt, crypto, JWT_EXPIRY, isActivo, diasHastaVencer, planTieneFuncionesPremium, verificarPassword, chequearBloqueoLogin, registrarIntentoFallidoLogin, limpiarIntentosLogin, verifyGoogle });
async function desvincularApple(slug, equipoId) {
  if (!appleSignInConfigured()) return;
  const query = supabase.from("apple_login_accounts").select("refresh_token_encrypted").eq("slug", slug);
  if (equipoId) query.eq("equipo_id", equipoId);
  const { data, error } = await query;
  if (error) throw error;
  for (const binding of data) await revokeAppleToken(binding.refresh_token_encrypted);
}

const appleChallenges = new Map();
const appleRoute = "/auth/ios/apple";
function appleRequest(req, res, next) {
  res.setHeader("Cache-Control", "no-store");
  const origin = req.headers.origin;
  const androidWeb = req.path.startsWith("/auth/android/apple");
  const web = req.path.startsWith("/auth/apple") || androidWeb;
  const origins = (process.env.APPLE_WEB_ORIGINS || "https://turnits.com,https://www.turnits.com").split(",").map(v => v.trim());
  if ((androidWeb ? !["capacitor://localhost", "https://localhost"].includes(origin) : web ? !origin || !origins.includes(origin) || !origin.startsWith("https://") : origin && !["capacitor://localhost", "https://localhost"].includes(origin)) || !req.is("application/json")) {
    return res.status(403).json({ success: false, error: "Origen no autorizado." });
  }
  if (web) {
    req.appleAudience = process.env.APPLE_WEB_CLIENT_ID;
    req.appleRedirect = androidWeb ? "https://turnits.com/login" : origin + "/login";
    if (!req.appleAudience) return res.status(503).json({ success:false, error:"Apple todavía no está disponible en la web." });
  }
  if (!appleSignInConfigured()) {
    return res.status(503).json({ success: false, error: "El acceso con Apple todavía no está disponible." });
  }
  return next();
}

app.post([appleRoute + "/challenge", "/auth/apple/challenge", "/auth/android/apple/challenge"], limiterAuth, appleRequest, (req, res) => {
  const now = Date.now();
  for (const [nonce, item] of appleChallenges) if (item.expiry <= now) appleChallenges.delete(nonce);
  if (appleChallenges.size >= 2000) return res.status(503).json({ success: false, error: "Probá de nuevo en un momento." });
  const nonce = crypto.randomBytes(32).toString("hex");
  appleChallenges.set(nonce, { expiry:now + 5 * 60 * 1000, audience:req.appleAudience, redirect:req.appleRedirect });
  return res.json({ success: true, nonce, clientId:req.appleAudience, redirectURI:req.appleRedirect });
});

async function appleIdentity(req) {
  const body = req.body;
  const { credential, nonce } = body || {};
  const item = appleChallenges.get(nonce);
  if (typeof credential !== "string" || credential.length > 16000 || !item || item.expiry <= Date.now() ||
      item.audience !== req.appleAudience || item.redirect !== req.appleRedirect) return null;
  appleChallenges.delete(nonce);
  try { return await verifiedAppleSubject(credential, nonce, req.appleAudience); }
  catch { return null; }
}

app.post([appleRoute, "/auth/apple", "/auth/android/apple"], limiterAuth, appleRequest, async (req, res) => {
  try {
    const subject = await appleIdentity(req);
    if (!subject) return res.status(401).json({ success: false, error: "Volvé a iniciar sesión con Apple." });
    const { data: binding, error } = await supabase.from("apple_login_accounts")
      .select("slug,usuario_id,equipo_id").eq("apple_sub", subject).maybeSingle();
    if (error) throw error;
    if (!binding) {
      const { authorizationCode, nonce } = req.body;
      if (authorizationCode === undefined) return res.status(409).json({ success: false, code: "apple_link_required" });
      if (typeof authorizationCode !== "string" || !authorizationCode || authorizationCode.length > 4096) {
        return res.status(401).json({ success: false, error: "Volvé a iniciar sesión con Apple." });
      }
      const refresh = await exchangeAppleCode(authorizationCode, subject, req.appleAudience, req.appleRedirect);
      return res.status(409).json({
        success: false, code: "apple_registration_required",
        registro_social: emitirRegistroSocial("apple", subject, { refresh }),
      });
    }
    const { data: account, error: accountError } = await supabase.from(binding.usuario_id ? "usuarios" : "equipo")
      .select("*").eq("id", binding.usuario_id || binding.equipo_id).eq("slug", binding.slug).maybeSingle();
    if (accountError) throw accountError;
    const { payload, result, error: sessionError } = await datosSesionSocial(
      binding.usuario_id ? account : null, binding.equipo_id ? account : null, null,
    );
    if (sessionError) return res.status(403).json({ success: false, error: sessionError });
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: JWT_EXPIRY });
    return res.json({ success: true, ...result, token });
  } catch (error) {
    console.error("Error de login Apple:", error.code || error.name);
    return res.status(500).json({ success: false, error: "No pudimos completar el acceso con Apple." });
  }
});

app.post([appleRoute + "/link", "/auth/apple/link"], limiterAuth, appleRequest, requireAuth, async (req, res) => {
  try {
    const { rol, negocioId, equipoId, slug } = req.auth;
    const usuario_id = rol === "owner" ? negocioId : null;
    const equipo_id = rol === "empleado" ? equipoId : null;
    if (!usuario_id && !equipo_id) return res.status(403).json({ success: false, error: "Este perfil no puede vincular Apple." });
    const { authorizationCode, nonce, registro_social } = req.body || {};
    const ticket = registro_social === undefined ? null : leerRegistroSocial(registro_social);
    if (registro_social !== undefined && ticket?.provider !== "apple") {
      return res.status(400).json({ success: false, error: "La vinculación venció. Volvé a iniciar sesión con Apple." });
    }
    if (!ticket && (typeof authorizationCode !== "string" || authorizationCode.length > 4096)) {
      return res.status(400).json({ success: false, error: "Volvé a iniciar sesión con Apple." });
    }
    const subject = ticket?.sub ?? await appleIdentity(req);
    if (!subject) {
      return res.status(401).json({ success: false, error: "Volvé a iniciar sesión con Apple." });
    }
    const refresh_token_encrypted = ticket?.refresh ?? await exchangeAppleCode(authorizationCode, subject, req.appleAudience, req.appleRedirect);
    const { error } = await supabase.from("apple_login_accounts")
      .insert({ apple_sub: subject, slug, usuario_id, equipo_id, refresh_token_encrypted });
    if (error?.code === "23505") {
      const { data: existing, error: lookupError } = await supabase.from("apple_login_accounts")
        .select("usuario_id,equipo_id").eq("apple_sub", subject).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing && existing.usuario_id === usuario_id && existing.equipo_id === equipo_id) return res.json({ success: true });
      return res.status(409).json({ success: false, error: "Esta cuenta de Turnits o de Apple ya está vinculada." });
    }
    if (error) throw error;
    return res.json({ success: true });
  } catch (error) {
    console.error("Error al vincular Apple:", error.code || error.name);
    return res.status(500).json({ success: false, error: "No pudimos vincular el acceso con Apple. Volvé a intentar." });
  }
});

app.post("/login", limiterAuth, async (req, res) => {
  try {
    const rawSlug  = cleanSlug(req.body.slug || "");
    const email    = req.body.email?.trim().toLowerCase() || "";
    const password = req.body.password;
    const accountType = req.body.tipo_cuenta;
    if (accountType && !["usuario", "negocio"].includes(accountType))
      return res.status(400).json({ success: false, error: "Elegí el tipo de cuenta." });
    if (accountType === "usuario" && rawSlug)
      return res.status(400).json({ success: false, error: "Ingresá con el correo de tu cuenta de usuario." });

    if ((!rawSlug && !email) || typeof password !== "string") {
      return res.status(400).json({ success: false, error: "Faltan email (o slug) y contraseña." });
    }

    const claveBloqueo = rawSlug || email;
    const estadoBloqueo = chequearBloqueoLogin(claveBloqueo);
    if (estadoBloqueo.bloqueado) {
      return res.status(429).json({
        success: false,
        error: `Demasiados intentos fallidos. Probá de nuevo en ${estadoBloqueo.minutosRestantes} minuto(s).`,
      });
    }

    if (accountType === "usuario") {
      const consumer = await consumerAccounts.findByEmail(email);
      if (consumer && consumer.activo === true && consumer.email_verificado === true && await bcrypt.compare(password, consumer.password)) {
        limpiarIntentosLogin(claveBloqueo);
        return res.json(consumerAccounts.session(consumer));
      }
      registrarIntentoFallidoLogin(claveBloqueo);
      return res.status(401).json({ success: false, error: "Credenciales incorrectas." });
    }

    // ── Login como ADMIN (tabla separada "admins") ──
    if (email) {
      const { data: admin } = await supabase.from("admins")
        .select("id, email, password, nombre, activo")
        .eq("email", email).maybeSingle();

      if (admin) {
        if (!admin.activo) {
          registrarIntentoFallidoLogin(claveBloqueo);
          return res.status(403).json({ success: false, error: "Cuenta de administrador desactivada." });
        }
        const passwordOk = await bcrypt.compare(String(password), admin.password);
        if (!passwordOk) {
          registrarIntentoFallidoLogin(claveBloqueo);
          return res.status(401).json({ success: false, error: "Credenciales incorrectas." });
        }
        limpiarIntentosLogin(claveBloqueo);

        const secret = process.env.JWT_SECRET;
        if (!secret) return res.status(500).json({ success: false, error: "JWT_SECRET no configurado." });

        const token = jwt.sign(
          { adminId: admin.id, email: admin.email, rol: "superadmin" },
          secret, { expiresIn: JWT_EXPIRY }
        );

        return res.json({
          success:  true,
          token,
          es_admin: true,
          nombre:   admin.nombre || "Admin",
          email:    admin.email,
          redirect: "internal",
        });
      }
    }

    let query = supabase.from("usuarios")
      .select("id, slug, password, business_name, nombre_persona, apellido, email, activo, plan, estado_suscripcion, fecha_vencimiento");
    query = rawSlug ? query.eq("slug", rawSlug) : query.eq("email", email);

    const { data: user, error } = await query.maybeSingle();
    if (error) throw error;
    if (!user) {
      if (email) {
        const { data: miembro, error: miembroError } = await supabase.from("equipo")
          .select("id, slug, nombre, apellido, activo, es_dueño, login_email, login_password, login_activado")
          .eq("login_email", email).eq("es_dueño", false).maybeSingle();
        if (miembroError) throw miembroError;
        const passwordOk = miembro?.login_activado && miembro?.login_password
          ? await bcrypt.compare(String(password), miembro.login_password)
          : false;
        if (miembro && passwordOk && isActivo(miembro.activo)) {
          const { data: negocio, error: negocioError } = await supabase.from("usuarios")
            .select("activo, plan, fecha_vencimiento").eq("slug", miembro.slug).maybeSingle();
          if (negocioError) throw negocioError;
          if (!negocio || !isActivo(negocio.activo) || !planTieneFuncionesPremium(negocio.plan)) {
            registrarIntentoFallidoLogin(claveBloqueo);
            return res.status(403).json({ success: false, error: "El acceso del equipo no está habilitado para este negocio." });
          }
          const diasRestantesEmpleado = negocio.fecha_vencimiento ? diasHastaVencer(negocio.fecha_vencimiento) : null;
          if (diasRestantesEmpleado !== null && diasRestantesEmpleado <= 0) {
            registrarIntentoFallidoLogin(claveBloqueo);
            return res.status(403).json({ success: false, error: "El acceso del equipo está pausado. Contactá al titular del negocio." });
          }
          limpiarIntentosLogin(claveBloqueo);
          const secret = process.env.JWT_SECRET;
          if (!secret) return res.status(500).json({ success: false, error: "JWT_SECRET no configurado." });
          const token = jwt.sign(
            { slug: miembro.slug, equipoId: miembro.id, rol: "empleado" },
            secret, { expiresIn: JWT_EXPIRY }
          );
          return res.json({
            success: true,
            token,
            slug: miembro.slug,
            rol: "empleado",
            equipo_id: miembro.id,
            nombre_persona: `${miembro.nombre}${miembro.apellido ? ` ${miembro.apellido}` : ""}`,
            email,
          });
        }
        if(!miembro && accountType !== "negocio") {
          const consumer=await consumerAccounts.findByEmail(email);
          if(consumer && consumer.activo === true && consumer.email_verificado === true && await bcrypt.compare(password,consumer.password)) {
            limpiarIntentosLogin(claveBloqueo);
            return res.json(consumerAccounts.session(consumer));
          }
        }
      }
      registrarIntentoFallidoLogin(claveBloqueo);
      return res.status(401).json({ success: false, error: "Credenciales incorrectas." });
    }

    const passwordOk = await verificarPassword(password, user.password, user.id);
    if (!passwordOk) {
      registrarIntentoFallidoLogin(claveBloqueo);
      return res.status(401).json({ success: false, error: "Credenciales incorrectas." });
    }

    limpiarIntentosLogin(claveBloqueo);

    const diasRestantes      = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const suscripcionVencida = diasRestantes !== null && diasRestantes <= 0;
    const esPremium          = planTieneFuncionesPremium(user.plan);

    if (!isActivo(user.activo) && !suscripcionVencida) {
      return res.status(403).json({ success: false, error: "Este negocio está desactivado." });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) return res.status(500).json({ success: false, error: "JWT_SECRET no configurado." });

    const token = jwt.sign(
      { slug: user.slug, negocioId: user.id, rol: "owner" },
      secret, { expiresIn: JWT_EXPIRY }
    );

    const estadoSuscripcion = user.estado_suscripcion || "trial";

    if (suscripcionVencida && esPremium) {
      return res.json({
        success:        true,
        token,
        slug:           user.slug,
        business_name:  user.business_name,
        nombre_persona: user.nombre_persona,
        apellido:       user.apellido || "",
        email:          user.email,
        plan:           user.plan,
        redirect:       "renovar",
        suscripcion: {
          estado:            "suspendido",
          fecha_vencimiento: user.fecha_vencimiento,
          dias_restantes:    diasRestantes,
          vencida:           true,
        },
      });
    }

    res.json({
      success:        true,
      token,
      slug:           user.slug,
      business_name:  user.business_name,
      nombre_persona: user.nombre_persona,
      apellido:       user.apellido || "",
      email:          user.email,
      plan:           user.plan || "gratis",
      suscripcion: {
        estado:            suscripcionVencida ? "suspendido" : estadoSuscripcion,
        fecha_vencimiento: user.fecha_vencimiento,
        dias_restantes:    diasRestantes,
        alerta:            diasRestantes !== null && diasRestantes <= 5 && diasRestantes > 0,
        vencida:           suscripcionVencida,
      },
    });
  } catch (e) {
    console.error("Error en /login:", e.message);
    res.status(500).json({ success: false, error: "Error al iniciar sesión." });
  }
});

// ══════════════════════════════════════════════════════════════
// AUTH — VERIFY SESSION
// GET /verify-session
// ══════════════════════════════════════════════════════════════
app.get("/verify-session", async (req, res) => {
  try {
    const token = req.headers["authorization"]?.split(" ")[1] || req.query.token;
    if (!token) return res.json({ active: false, reason: "no_token" });

    const payload    = jwt.verify(token, process.env.JWT_SECRET);
    if(payload.rol === "consumidor") {
      const consumer=await consumerAccounts.findById(payload.consumidorId);
      if(!consumer || consumer.activo !== true || consumer.email_verificado !== true) return res.json({active:false,reason:"consumer_access_disabled"});
      return res.json({active:true,...consumerIdentity(consumer)});
    }
    if (payload.rol === "empleado" && payload.equipoId) {
      const [{ data: miembro, error: errorMiembro }, { data: negocio, error: errorNegocio }] = await Promise.all([
        supabase.from("equipo").select("id, slug, nombre, apellido, activo, es_dueño, login_activado")
          .eq("id", payload.equipoId).eq("slug", payload.slug).eq("es_dueño", false).maybeSingle(),
        supabase.from("usuarios").select("activo, plan, fecha_vencimiento").eq("slug", payload.slug).maybeSingle(),
      ]);
      if (errorMiembro || errorNegocio) throw errorMiembro || errorNegocio;
      if (!miembro || !isActivo(miembro.activo) || !miembro.login_activado || !negocio ||
          !isActivo(negocio.activo) || !planTieneFuncionesPremium(negocio.plan) ||
          (negocio.fecha_vencimiento && diasHastaVencer(negocio.fecha_vencimiento) <= 0)) {
        return res.json({ active: false, reason: "employee_access_disabled" });
      }
      return res.json({
        active: true,
        slug: miembro.slug,
        rol: "empleado",
        equipo_id: miembro.id,
        nombre_persona: `${miembro.nombre}${miembro.apellido ? ` ${miembro.apellido}` : ""}`,
      });
    }
    const { data: user, error: errorUsuario } = await supabase.from("usuarios")
      .select("slug, business_name, email, nombre_persona, activo, plan, estado_suscripcion, fecha_vencimiento")
      .eq("slug", payload.slug).maybeSingle();

    if (errorUsuario) throw errorUsuario;
    if (!user || !isActivo(user.activo)) return res.json({ active: false, reason: "not_found" });

    const diasRestantes = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const vencida = diasRestantes !== null && diasRestantes <= 0;
    res.json({
      active:         true,
      slug:           user.slug,
      business_name:  user.business_name,
      email:          user.email,
      nombre_persona: user.nombre_persona,
      plan:           user.plan || "gratis",
      suscripcion: {
        estado:         user.estado_suscripcion,
        dias_restantes: diasRestantes,
        vencida,
        vencimiento_en: planTieneFuncionesPremium(user.plan) ? vencimientoPlanMs(user.fecha_vencimiento) : null,
      },
    });
  } catch (e) {
    if (["JsonWebTokenError","TokenExpiredError","NotBeforeError"].includes(e.name)) return res.json({ active: false, reason: "invalid_token" });
    console.error("[verify-session] verification failed", { name: e?.name || "Error", code: e?.code || null, message: String(e?.message || "unknown").slice(0, 240) });
    res.status(503).json({ error: "No se pudo verificar la sesión en este momento." });
  }
});

// ══════════════════════════════════════════════════════════════
// ADMIN — RESETEAR PASSWORD
// POST /admin/reset-password
// ══════════════════════════════════════════════════════════════
app.post("/admin/reset-password", requireAdminKey, async (req, res) => {
  try {
    const { email, new_password } = req.body;
    if (!email || !new_password) return res.status(400).json({ success: false, error: "Faltan email y new_password." });
    if (!validatePassword(new_password)) return res.status(400).json({ success: false, error: PASSWORD_ERROR });
    const hash = await bcrypt.hash(String(new_password), BCRYPT_ROUNDS);
    const { error } = await supabase.from("usuarios").update({ password: hash }).eq("email", email.trim().toLowerCase());
    if (error) throw error;
    res.json({ success: true, message: `Password actualizado para ${email}` });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo actualizar el password." });
  }
});

// ══════════════════════════════════════════════════════════════
// AUTH — Enviar código de verificación (por slug)
// POST /auth/send-code
// FIX-SEC: limiterCodigo agregado.
// ══════════════════════════════════════════════════════════════
app.post("/auth/send-code", limiterCodigo, async (req, res) => {
  try {
    const { slug } = req.body;
    if (!slug) return res.status(400).json({ success: false, error: "Slug requerido." });

    const codigo = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 1000 * 60 * 15);

    const { data: user, error } = await supabase
      .from("usuarios")
      .update({ codigo_verificacion: codigo, codigo_verificacion_expiry: expiry.toISOString() })
      .eq("slug", cleanSlug(slug))
      .select("email, nombre_persona")
      .single();

    if (error) throw error;

    await sendNotificationEmail({
      action: "verificarCodigo",
      email: user.email,
      nombre: user.nombre_persona,
      codigo,
    });

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo enviar el código." });
  }
});

// ══════════════════════════════════════════════════════════════
// AUTH — Verificar código (por slug)
// POST /auth/verify-code
// FIX-SEC: limiterCodigo agregado.
// ══════════════════════════════════════════════════════════════
app.post("/auth/verify-code", limiterCodigo, async (req, res) => {
  try {
    const { slug, codigo } = req.body;
    if (!slug || !codigo) return res.status(400).json({ success: false, error: "Faltan parámetros." });

    const { data: user, error } = await supabase
      .from("usuarios")
      .select("codigo_verificacion, codigo_verificacion_expiry, email_verificado")
      .eq("slug", cleanSlug(slug))
      .maybeSingle();

    if (error) throw error;
    if (!user) return res.status(404).json({ success: false, error: "Usuario no encontrado." });
    if (user.email_verificado) return res.json({ success: true, ya_verificado: true });
    if (user.codigo_verificacion !== codigo.trim())
      return res.status(400).json({ success: false, error: "Código incorrecto." });
    if (new Date(user.codigo_verificacion_expiry) < new Date())
      return res.status(400).json({ success: false, error: "El código expiró. Pedí uno nuevo." });

    const { error: updError } = await supabase.from("usuarios").update({
      email_verificado:           true,
      codigo_verificacion:        null,
      codigo_verificacion_expiry: null,
    }).eq("slug", cleanSlug(slug));
    if (updError) throw updError;

    invalidateCache(slug);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo verificar el código." });
  }
});
// ══════════════════════════════════════════════════════════════
// NEGOCIO PÚBLICO
// GET /negocio/:slug
// ══════════════════════════════════════════════════════════════
app.get("/negocio/:slug", async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });
 
const { data: user, error } = await supabase.from("usuarios")
  .select(
    "slug, business_name, horarios, excepciones, duracion_turno, capacidad_por_turno, " +
    "metodo_pago, porcentaje_sena, mp_access_token, activo, plan, estado_suscripcion, " +
    "fecha_vencimiento, tema, logo_url, acepta_transferencia, acepta_efectivo, datos_bancarios, telefono, agenda_sin_pagos, modo_agenda"
  )
  .eq("slug", slug)
  .maybeSingle();
 
    if (error) throw error;
    if (!user)              return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    if (!isActivo(user.activo)) return res.status(404).json({ success: false, error: "Negocio no disponible." });
    const diasRestantes  = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estaSuspendido = user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0);
 
    if (estaSuspendido) {
      return res.json({ success: true, suspendido: true, negocio: { slug: user.slug, business_name: user.business_name } });
    }

    if (user.plan === "gratis" && !user.mp_access_token) {
      return res.json({ success: true, suspendido: true, motivo: "mercadopago_requerido", negocio: { slug: user.slug, business_name: user.business_name } });
    }

    // Deuda de comisiones (límite alcanzado o vencida): misma respuesta que
    // cuando no se paga el plan, así la página pública cae en el 404.
    // No toca estado_suscripcion: al pagar, la agenda vuelve sola.
    if (await agendaPausadaPorComisiones(slug, user.plan)) {
      return res.json({ success: true, suspendido: true, motivo: "comisiones", negocio: { slug: user.slug, business_name: user.business_name } });
    }

    let configEquipo = null;
    let horariosEquipoUnion = null;
    let excepcionesEquipoUnion = [];
    let equipoCualquiera = String(req.query.equipo_id || "") === "cualquiera";
    const equipoIdQuery = String(req.query.equipo_id || "");
    if (equipoCualquiera) {
      const { data: miembros, error: equipoError } = await supabase.from("equipo")
        .select("id, horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos, mp_access_token, puede_configurar_horarios, puede_recibir_pagos_personales")
        .eq("slug", slug).eq("activo", true);
      if (equipoError) throw equipoError;
      horariosEquipoUnion = {};
      const excepcionesCustom = new Map();
      (miembros || []).forEach((miembro) => {
        const efectivo = configNegocioParaEquipo(user, miembro);
        Object.entries(efectivo.horarios || {}).forEach(([dia, config]) => {
          if (config?.activo) horariosEquipoUnion[dia] = { ...(horariosEquipoUnion[dia] || config), activo: true };
        });
        (Array.isArray(efectivo.excepciones) ? efectivo.excepciones : []).forEach((ex) => {
          if (ex?.type === "custom" && Array.isArray(ex.slots) && ex.slots.length) {
            const actual = excepcionesCustom.get(ex.fecha) || { ...ex, slots: [] };
            const hashes = new Set(actual.slots.map((slot) => JSON.stringify(slot)));
            ex.slots.forEach((slot) => { const key = JSON.stringify(slot); if (!hashes.has(key)) { hashes.add(key); actual.slots.push(slot); } });
            excepcionesCustom.set(ex.fecha, actual);
          }
        });
      });
      excepcionesEquipoUnion = [...excepcionesCustom.values()];
    }
    if (UUID_REGEX.test(equipoIdQuery)) {
      const { data: miembro, error: miembroError } = await supabase.from("equipo")
        .select("horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos, mp_access_token, puede_configurar_horarios, puede_recibir_pagos_personales")
        .eq("id", equipoIdQuery).eq("slug", slug).eq("activo", true).maybeSingle();
      if (miembroError) throw miembroError;
      if (miembro) configEquipo = miembro;
    }
    const configEquipoEfectiva = configNegocioParaEquipo(user, configEquipo);
    const valorConfig = (key) => configEquipoEfectiva[key];
    const horariosPublicos = equipoCualquiera ? horariosEquipoUnion : valorConfig("horarios");
    const excepcionesPublicas = equipoCualquiera ? excepcionesEquipoUnion : valorConfig("excepciones");
    const metodoPublico = valorConfig("metodo_pago");
    const porcentajeSenaPublico = valorConfig("porcentaje_sena");
    const agendaSinPagosEquipo = mediosOfflinePermitidos(user) && valorConfig("agenda_sin_pagos") === true;
    const mpDisponibleToken = configEquipoEfectiva.mp_access_token;
    const aceptaTransferenciaPublico = valorConfig("acepta_transferencia");
    const aceptaEfectivoPublico = valorConfig("acepta_efectivo");
    const datosBancariosPublicos = valorConfig("datos_bancarios");

    const esPremium               = user.plan === "basico";
    const esTrialPremium          = esPremium && user.estado_suscripcion === "trial";
    const agendaSinPagos          = agendaSinPagosEquipo;
    const metodoPagoEfectivo      = agendaSinPagos ? "none" : !mediosOfflinePermitidos(user) && (!metodoPublico || metodoPublico === "none") ? "total" : metodoPublico;
    const mpDisponible            = !agendaSinPagos && !!mpDisponibleToken && ["sena", "total"].includes(metodoPagoEfectivo);
    const transferenciaDisponible = !agendaSinPagos && mediosOfflinePermitidos(user) && !!aceptaTransferenciaPublico;
    const efectivoDisponible      = !agendaSinPagos && mediosOfflinePermitidos(user) && !!aceptaEfectivoPublico;
 
    const metodos_pago_disponibles = [
      ...(mpDisponible            ? ["mercadopago"]  : []),
      ...(transferenciaDisponible ? ["transferencia"] : []),
      ...(efectivoDisponible      ? ["efectivo"]      : []),
    ];
 
    res.json({
      success: true,
      negocio: {
        slug:                user.slug,
        business_name:       user.business_name,
        modo_agenda:         user.modo_agenda || "normal",
        telefono:            user.telefono || null,
        horarios:            horariosPublicos         || {},
        excepciones:         excepcionesPublicas      || [],
        duracion_turno:      user.duracion_turno      || 30,
        capacidad_por_turno: user.capacidad_por_turno || 1,
        metodo_pago:         metodoPagoEfectivo         || "none",
        porcentaje_sena:     porcentajeSenaPublico     || 30,
        tiene_mp:            !!mpDisponibleToken,
        plan:                user.plan                || "gratis",
        agenda_sin_pagos:    agendaSinPagos,
        tema:                bookingTheme(user.tema, planTieneFuncionesPremium(user.plan)),
        logo_url:            await businessIcon(supabase, slug, user.logo_url),
        metodos_pago_disponibles,
        datos_bancarios:     transferenciaDisponible ? (datosBancariosPublicos || {}) : null,
      },
    });
  } catch (e) {
    console.error("Error en /negocio:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener el negocio." });
  }
});

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolverExtras(slugClean, servicioId, extraIdsRaw, cantidadesRaw, equipoId = null, req = null) {
  let cantidades=cantidadesRaw || {};
  if(typeof cantidades === "string"){try{cantidades=JSON.parse(cantidades)}catch{cantidades={}}}
  if(!cantidades || typeof cantidades!=="object" || Array.isArray(cantidades))cantidades={};
  const ids = Array.isArray(extraIdsRaw)
    ? [...new Set(extraIdsRaw.filter((id) => typeof id === "string" && UUID_REGEX.test(id)))]
    : [];
  if (ids.length === 0) return { extras: [], montoExtras: 0 };

  const extrasQuery = req ? branchPanel.from(req, "extras") : supabase.from("extras");
  const { data: extrasDB, error } = await extrasQuery
    .select("id, nombre, precio, owner_equipo_id").eq("slug", slugClean).eq("activo", true).in("id", ids);
  if (req && error) throw error;
  if (!extrasDB?.length) return { extras: [], montoExtras: 0 };

  let permitidos = new Set(extrasDB.map((e) => e.id));
  if (servicioId) {
    const { data: vinculos } = await supabase.from("servicio_extras")
      .select("extra_id").eq("servicio_id", servicioId).in("extra_id", [...permitidos]);
    permitidos = new Set((vinculos || []).map((v) => v.extra_id));
    if(equipoId && UUID_REGEX.test(String(equipoId)))extrasDB.filter(e=>!e.owner_equipo_id).forEach(e=>permitidos.add(e.id));
  }

  const extras = extrasDB
    .filter((e) => permitidos.has(e.id) && (!e.owner_equipo_id || e.owner_equipo_id === equipoId))
    .map((e) => {
      const solicitada=Number(cantidades[e.id] ?? 1);
      const cantidad=Number.isInteger(solicitada) ? Math.max(1,Math.min(99,solicitada)) : 1;
      const precio_unitario=Number(e.precio) || 0;
      return {id:e.id,nombre:e.nombre,cantidad,precio_unitario,precio:Math.round(precio_unitario*cantidad*100)/100};
    });
  const montoExtras = extras.reduce((acc, e) => acc + e.precio, 0);
  return { extras, montoExtras };
}

app.get("/extras/:servicio_id", async (req, res) => {
  try {
    const { servicio_id } = req.params;
    if (!servicio_id || !UUID_REGEX.test(servicio_id)) {
      return res.status(400).json({ success: false, error: "servicio_id inválido." });
    }
 
    const { data: vinculos, error } = await supabase
      .from("servicio_extras")
      .select("extra_id, extras!inner(id, nombre, descripcion, precio, imagen_url, activo, orden, owner_equipo_id, stock)")
      .eq("servicio_id", servicio_id)
      .eq("extras.activo", true);
 
    if (error) throw error;
 
    let compartidos=[];
    if(UUID_REGEX.test(String(req.query.equipo_id || ""))){
      const {data:servicio,error:se}=await supabase.from("servicios").select("slug,owner_equipo_id").eq("id",servicio_id).maybeSingle();if(se)throw se;
      if(servicio && (!servicio.owner_equipo_id || servicio.owner_equipo_id === req.query.equipo_id)){
        const {data:link,error:le}=await supabase.from("servicio_equipo").select("servicio_id").eq("servicio_id",servicio_id).eq("equipo_id",req.query.equipo_id).maybeSingle();if(le)throw le;
        if(link){const {data,error:ce}=await supabase.from("extras").select("*").eq("slug",servicio.slug).is("owner_equipo_id",null).eq("activo",true);if(ce)throw ce;compartidos=data || [];}
      }
    }
    const merged=new Map([...((vinculos || []).map(v=>v.extras)),...compartidos].filter(Boolean).map(e=>[e.id,e]));
    const extras = [...merged.values()]
      .filter(e => e && (!e.owner_equipo_id || e.owner_equipo_id === req.query.equipo_id))
      .sort((a, b) => (a.orden || 0) - (b.orden || 0))
      .map(({ id, nombre, descripcion, precio, imagen_url, stock }) => ({
        id, nombre, descripcion, precio, imagen_url, stock,
      }));
 
    const idsConStock = extras.filter(e => e.stock != null).map(e => e.id);
    if (idsConStock.length) {
      const { data, error } = await supabase.rpc("stock_disponible_productos", { p_ids: idsConStock });
      if (error) throw error;
      const disponible = new Map(data.map(extra => [extra.id, extra.stock]));
      for (const extra of extras) if (disponible.has(extra.id)) extra.stock = disponible.get(extra.id);
    }
    res.json({ success: true, extras, cantidades_disponibles: true });
  } catch (e) {
    console.error("Error en /extras/:servicio_id:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener los extras." });
  }
});

// GET /equipo/:slug — profesionales activos (público, para el checkout)
// Solo se devuelven profesionales con al menos un servicio activo
// vinculado (tabla servicio_equipo). Un profesional sin servicios
// configurados no tiene nada reservable, así que no debe aparecer
// en el selector de la agenda pública: si por esto queda un solo
// profesional, el frontend salta directamente el paso de "elegir
// profesional" (ver requiereProfesional en BookingFlow).
app.get("/equipo/:slug", async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    const { data: user } = await supabase.from("usuarios").select("activo").eq("slug", slug).maybeSingle();
    if (!user || !isActivo(user.activo)) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const servicioId = req.query.servicio_id;
    if(servicioId && !UUID_REGEX.test(servicioId)) return res.status(400).json({success:false,error:"Servicio inválido."});
    let query = supabase.from("equipo")
      .select("id, nombre, apellido, color, foto_url, servicio_equipo!inner(servicio_id, servicios!inner(activo, slug, owner_equipo_id))")
      .eq("slug", slug).eq("activo", true)
      .eq("servicio_equipo.servicios.activo", "true")
      .eq("servicio_equipo.servicios.slug", slug)
      .order("created_at", { ascending: true });
    if(servicioId)query=query.eq("servicio_equipo.servicio_id",servicioId);
    const { data, error } = await query;
    if (error) throw error;

    // Sacamos el campo embebido servicio_equipo: solo lo usamos para
    // filtrar, el frontend no lo necesita.
    const vistos = new Set();
    const equipo = (data || [])
      .filter(p=>!servicioId || p.servicio_equipo?.some(v=>v.servicio_id===servicioId && (!v.servicios?.owner_equipo_id || v.servicios.owner_equipo_id===p.id)))
      .filter((p) => (vistos.has(p.id) ? false : (vistos.add(p.id), true)))
      .map(({ servicio_equipo, ...p }) => p);

    res.json({ success: true, equipo:await sucursalesApp.filtroEquipoPublico(slug,equipo) });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener el equipo." });
  }
});

// ══════════════════════════════════════════════════════════════
// SLOTS DISPONIBLES
// GET /slots-disponibles/:slug
// ══════════════════════════════════════════════════════════════
// Promos públicas y cálculo autorizado para reservas.
function promoHoyArgentina() { return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date()); }
function promoError(message) { const error=new Error(message);error.promoValidacion=true;return error; }
const resolveClientOffer=clientOffers({app,db:supabase,branchPanel,requireAuth,limiter:limiterBooking,variant:aplicarVarianteServicio,resolvePublicPromo:resolverPromoBooking,sincronizarCobroAutomatico});
async function resolverPromoBooking(slug,id,servicioId,fecha,equipoId,redeem) {
  if(typeof id === "string" && id.startsWith("co_"))return resolveClientOffer(slug,id,servicioId,fecha,equipoId,redeem);
  if(!id) return null;
  const {data:negocioPlan,error:planError}=await supabase.from('usuarios').select('plan').eq('slug',slug).maybeSingle();
  if(planError)throw planError;
  if(!negocioPlan || !PLANES_VALIDOS.includes(negocioPlan.plan))throw promoError('Las promociones no están disponibles para este negocio.');
  if(!UUID_REGEX.test(String(id)))throw promoError('La promoción seleccionada no es válida.');
  const {data:p,error}=await supabase.from('promociones').select('*').eq('slug',slug).eq('id',id).maybeSingle();if(error)throw error;
  const today=promoHoyArgentina();
  if(!p || !p.activo || today<p.fecha_inicio || today>p.fecha_fin || (fecha && !promoAppliesOn(p,fecha)))throw promoError('La promo no está vigente para ese día. Elegí otra fecha o servicio.');
  if(p.owner_equipo_id && p.owner_equipo_id !== equipoId)throw promoError('Esta promo pertenece a otro profesional.');
  if(!p.owner_equipo_id) {
    let assignedId=equipoId;
    if(!assignedId){const {data:owner,error:oe}=await supabase.from('equipo').select('id').eq('slug',slug).eq('es_dueño',true).eq('activo',true).maybeSingle();if(oe)throw oe;assignedId=owner?.id;}
    if(!assignedId || !UUID_REGEX.test(String(assignedId)))throw promoError('Elegí un profesional para ver esta promoción.');
    const {data:assignment,error:ae}=await supabase.from('promocion_equipo').select('promocion_id').eq('promocion_id',p.id).eq('equipo_id',assignedId).maybeSingle();if(ae)throw ae;
    if(!assignment)throw promoError('Esta promoción no está asignada a ese profesional.');
    equipoId=assignedId;
  }
  const servicios=p.items.filter(i=>i.tipo==='servicio');
  if(!servicios.length || servicios[0].id !== servicioId)throw promoError('La promo no corresponde al servicio seleccionado.');
  let duracion=0,capacidad=Infinity;
  const imagenes=[];
  for(const item of p.items) {
    const {data,error}=await supabase.from(item.tipo==='servicio' ? 'servicios':'extras').select(item.tipo==='servicio' ? 'id,activo,duracion,capacidad,descripcion,owner_equipo_id':'id,activo,imagen_url,owner_equipo_id').eq('slug',slug).eq('id',item.id).maybeSingle();if(error)throw error;
    if(!data || !isActivo(data.activo))throw promoError('Un elemento de esta promo ya no está disponible.');
    if(data.owner_equipo_id && data.owner_equipo_id !== equipoId)throw promoError('Un elemento pertenece a otro profesional.');
    const image=item.tipo==='producto' ? data.imagen_url : String(data.descripcion || '').match(/^\[img:(.*?)\]/s)?.[1];
    if(image)imagenes.push({id:item.id,tipo:item.tipo,url:image});
    if(item.tipo==='servicio') {
      duracion+=Number(data.duracion || 30)*item.cantidad;capacidad=Math.min(capacidad,Number(data.capacidad || 1));
      if(equipoId && UUID_REGEX.test(String(equipoId))) {const {data:v,error:ve}=await supabase.from('servicio_equipo').select('id').eq('servicio_id',item.id).eq('equipo_id',equipoId).maybeSingle();if(ve)throw ve;if(!v)throw promoError('Ese profesional no ofrece todos los servicios de la promo.');}
    }
  }
  const total=Number(p.precio_final),ratio=total/Number(p.precio_original);
  if(!Number.isFinite(total) || total<=0 || !Number.isFinite(ratio) || ratio<=0 || ratio>=1)throw promoError('El precio de esta promo no es válido.');
  const extras=p.items.filter(i=>i.tipo==='producto').map(i=>({id:i.id,nombre:i.nombre,cantidad:i.cantidad,precio:Math.round(Number(i.precio)*i.cantidad*ratio*100)/100,promo_incluido:true}));
  const montoExtras=Math.round(extras.reduce((sum,i)=>sum+i.precio,0)*100)/100;
  return {id:p.id,nombre:p.nombre,tipo:p.tipo,items:p.items,imagenes,fecha_inicio:p.fecha_inicio,fecha_fin:p.fecha_fin,dias_semana:p.dias_semana ?? null,hora_desde:p.hora_desde ? String(p.hora_desde).slice(0,5) : null,hora_hasta:p.hora_hasta ? String(p.hora_hasta).slice(0,5) : null,precio_original:Number(p.precio_original),precio_final:total,servicio_id:servicios[0].id,duracion,capacidad,extras,montoExtras,precioServicio:Math.round((total-montoExtras)*100)/100};
}
async function promoDisponibilidad(slug,fecha,hora,promo,config,empleado,servicioId,read=(_key,load)=>load()) {
  if(!promo){
    const {data:srv,error}=servicioId ? await supabase.from('servicios').select('duracion,capacidad').eq('slug',slug).eq('id',servicioId).maybeSingle() : {data:null,error:null};if(error)throw error;
    promo={duracion:Number(srv?.duracion || config.duracion_turno || 30),capacidad:Number(srv?.capacidad || config.capacidad_por_turno || 1)};
  }
  const minutes=t=>Number(String(t).slice(0,2))*60+Number(String(t).slice(3,5));const inicio=minutes(hora),fin=inicio+promo.duracion;
  if(promo.id && !promoAppliesAt(promo,fecha,hora,promo.duracion))throw promoError('La promoción no está disponible en ese horario.');
  const intervalos=obtenerIntervalosDia(config.horarios,config.excepciones,fecha) || [];
  if(!intervalos.some(([a,b])=>inicio>=a && fin<=b))throw promoError('No hay tiempo suficiente para el combo en ese horario.');
  let query=supabase.from('turnos').select('hora,servicio_id,duracion_reservada').eq('slug',slug).eq('fecha',fecha).in('estado',['confirmado','pendiente']);
  if(empleado?.es_dueño)query=query.or(`equipo_id.eq.${empleado.id},equipo_id.is.null`);else query=empleado ? query.eq('equipo_id',empleado.id) : query.is('equipo_id',null);
  const [{data:turnos,error},{data:servicios,error:se}]=await Promise.all([
    read(['occupancy',slug,fecha,empleado?.id || null,!!empleado?.es_dueño],()=>query),
    read(['service-durations',slug],()=>supabase.from('servicios').select('id,duracion').eq('slug',slug)),
  ]);
  if(error)throw error;if(se)throw se;
  const durations=new Map((servicios || []).map(s=>[s.id,s.duracion]));
  const overlap=(turnos || []).filter(t=>{const a=minutes(t.hora);return inicio<a+Number(t.duracion_reservada || durations.get(t.servicio_id) || config.duracion_turno || 30)&&fin>a}).length;
  if(overlap>=promo.capacidad)throw promoError('Ese horario ya no tiene lugar para el combo. Elegí otro.');
}
app.get('/promociones/:slug',limiterBooking,promocionesAsync(async(req,res)=>{
  const slug=cleanSlug(req.params.slug),today=promoHoyArgentina();
  const {data:negocio,error:ne}=await supabase.from('usuarios').select('activo,plan').eq('slug',slug).maybeSingle();if(ne)throw ne;
  if(!negocio || !isActivo(negocio.activo))return res.status(404).json({success:false,error:'Negocio no disponible.'});
  if(!PLANES_VALIDOS.includes(negocio.plan))return res.json({success:true,promociones:[]});
  const {data,error}=await supabase.from('promociones').select('id,items').eq('slug',slug).eq('activo',true).lte('fecha_inicio',today).gte('fecha_fin',today).order('created_at',{ascending:false});
  if(error && ['42P01','PGRST205'].includes(error.code))return res.json({success:true,promociones:[]});if(error)throw error;
  const promociones=[];
  for(const p of data || []) {
    const primary=p.items.find(i=>i.tipo==='servicio');if(!primary)continue;
    try {const resolved=await resolverPromoBooking(slug,p.id,primary.id,null,req.query.equipo_id);promociones.push(resolved)}catch(e){if(!e.promoValidacion)throw e;}
  }
  res.json({success:true,promociones});
}));

function matchesOtturnClientName(booking, name) {
  const words = value => String(value || "").normalize("NFD").replace(/\p{M}/gu, "")
    .toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const wanted = words(name);
  const saved = words([booking.nombre, booking.apellido].filter(Boolean).join(" "));
  return wanted.length > 0 && wanted.every(word => saved.some(part =>
    part === word || (word.length >= 3 && part.startsWith(word))
  ));
}

async function findOtturnBookings(req, name, {maxPages=Infinity}={}) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  const fields = "id,nombre,apellido,fecha,hora,servicio_id,servicio_nombre,equipo_id,equipo_nombre,sucursal_id,estado,ausente";
  const forBusiness = () => branchPanel.from(req, "turnos").select(fields).eq("slug", req.auth.slug);
  const pageSize = 300;
  const results = [];
  let inactive;

  // Online and manual appointments share this query and the same name matcher.
  for (const searchRecent of [false, true]) {
    const query = searchRecent
      ? forBusiness().gte("fecha", sumarDiasISO(today, -30)).lte("fecha", today)
      : forBusiness().gte("fecha", today);
    if (searchRecent) query.order("fecha", { ascending: false }).order("hora", { ascending: false });
    else query.order("fecha").order("hora");
    query.order("id");

    for (let start = 0; ; start += pageSize) {
      if(start/pageSize>=maxPages)return {turnos:results.slice(0,20),hayMas:true,busquedaIncompleta:true};
      const { data, error } = await query.range(start, start + pageSize - 1);
      if (error) throw error;
      for (const booking of data || []) {
        if (!matchesOtturnClientName(booking, name)) continue;
        const movable = ESTADOS_GESTION_TURNO.includes(booking.estado) && !booking.ausente &&
          horarioDeReprogramacionVigente(booking.fecha, booking.hora);
        if (movable) {
          results.push(booking);
          if (results.length > 20) return { turnos: results.slice(0, 20), hayMas: true };
        } else {
          inactive ||= {
            fecha: booking.fecha,
            hora: booking.hora.slice(0, 5),
            estado: booking.ausente ? "no_asistio" : booking.estado
          };
        }
      }
      if ((data || []).length < pageSize || (searchRecent && inactive)) break;
    }
    if (results.length || inactive) break;
  }
  return { turnos: results, ...(results.length || !inactive ? {} : { turnoNoVigente: inactive }) };
}
async function findOtturnBookingsRead(req,name){return findOtturnBookings(req,name,{maxPages:10});}
async function moveOtturnBooking(req, input, apply=false) {
  const { id, fecha, originalFecha, originalHora } = input;
  const preference = apply ? undefined : input.preferencia;
  let hora = input.hora;
  if (!UUID_REGEX.test(String(id)) || !esFechaAgenda(fecha) ||
      (preference === undefined ? !HORA_REGEX.test(String(hora)) : !["primero", "ultimo"].includes(preference)))
    return { error: "Fecha u horario inválido.", status: 400 };
  const slug=req.auth.slug;
  if (req.auth.rol !== "owner") return { error: "No autorizado.", status: 403 };
  if (apply && (!UUID_REGEX.test(String(input.solicitud_id)) || !esFechaAgenda(originalFecha) ||
      !HORA_REGEX.test(String(originalHora)) || !ESTADOS_GESTION_TURNO.includes(input.originalEstado) ||
      ![input.originalEquipo,input.originalSucursal,input.originalServicio].every(value => value === null || UUID_REGEX.test(String(value))) ||
      !(input.originalDuracion === null || Number.isInteger(input.originalDuracion))))
    return { error: "La propuesta no es válida. Preparala de nuevo.", status: 400 };
  const executeMove = async (write) => {
    const {data,error}=await supabase.rpc("mover_turno_otturn",moveProposalArgs(input,slug,write));
    if(error){
      if(isBookingCapacityConflict(error))return {error:"conflicto"};
      throw error;
    }
    return data;
  };
  const replay = apply ? await executeMove(false) : null;
  const changed = () => ({error:"El turno cambió. Prepará la reprogramación de nuevo.",status:409});
  const {data:t,error}=await branchPanel.from(req,"turnos")
    .select("id,nombre,apellido,fecha,hora,servicio_id,servicio_nombre,equipo_id,sucursal_id,duracion_reservada,estado,ausente,email,promocion")
    .eq("slug",slug).eq("id",id).maybeSingle();
  if(error)throw error;
  const responseTurn = (repetido = false) => ({turno:{id:t.id,nombre:t.nombre,apellido:t.apellido,servicio_nombre:t.servicio_nombre,
    originalFecha:apply ? originalFecha : t.fecha,originalHora:apply ? originalHora : String(t.hora).slice(0,5),
    originalEquipo:apply ? input.originalEquipo : t.equipo_id ?? null,
    originalSucursal:apply ? input.originalSucursal : t.sucursal_id ?? null,
    originalEstado:apply ? input.originalEstado : t.estado,
    originalServicio:apply ? input.originalServicio : t.servicio_id ?? null,
    originalDuracion:apply ? input.originalDuracion : t.duracion_reservada ?? null,fecha,hora}, ...(repetido ? {repetido:true} : {})});
  const recover = async (fallback) => {
    if (!apply || !t) return fallback;
    const result = await executeMove(false);
    return result?.id && result.repetido ? responseTurn(true) : fallback;
  };
  if (replay?.error) return changed();
  if (replay?.id && replay.repetido && t) return responseTurn(true);
  if(!t||!ESTADOS_GESTION_TURNO.includes(t.estado)||t.ausente||!horarioDeReprogramacionVigente(t.fecha,t.hora))
    return recover({error:"El turno ya no está vigente.",status:409});
  if(apply&&!moveProposalMatches(t,input)) return recover(changed());
  const currentTime = String(t.hora).slice(0, 5);
  const sameDay = t.fecha === fecha;
  if (!preference && sameDay && currentTime === hora)
    return { error: "Ese ya es el horario del turno.", status: 409 };
  let result, status = 200;
  await slotsDisponiblesHandler({
    params: { slug },
    query: { fecha, servicio_id: t.servicio_id, equipo_id: t.equipo_id || "", sucursal_id: t.sucursal_id || "principal" },
    path: "/otturn/horarios/" + slug,
    turnoReprogramado: { id: t.id, duracion: t.duracion_reservada, capacidad: t.promocion?.capacidad }
  }, { status(n) { status = n; return this; }, json(v) { result = v; return this; } });
  if (status >= 500) return { error: "No pude consultar los horarios disponibles. Probá de nuevo.", status: 503 };
  if (status !== 200 || !result?.success)
    return { error: result?.error || "No pude consultar la disponibilidad del turno.", status: 409 };

  const available = (result.slots || []).filter(slot => !slot.lleno && slot.disponibles > 0);
  if (preference === "primero") hora = available.find(slot => !sameDay || slot.hora < currentTime)?.hora;
  if (preference === "ultimo") hora = available.findLast(slot => !sameDay || slot.hora > currentTime)?.hora;
  if (preference && !hora) {
    const description = sameDay ? (preference === "primero" ? " más temprano" : " más tarde") : "";
    return { error: "No encontré un horario libre" + description + " para ese día. ¿Probamos otro día?", status: 409 };
  }
  if (!available.some(slot => slot.hora === hora))
    return recover({ error: "Ese horario no está disponible para el turno.", status: 409 });
  if(apply){
    const result=await executeMove(true);
    if(result?.error==="conflicto") return {error:"Ese horario ya no está disponible para el turno.",status:409};
    if(!result?.id)return changed();
    if(!result.repetido){
      invalidateCache(slug);
      if(emailEnabled&&t.email)sendNotificationEmail({action:"reprogramacionAprobada",emailCliente:t.email,nombreCliente:t.nombre,
        fechaNueva:fecha+" "+hora,servicio:t.servicio_nombre||"",slug}).catch(()=>{});
    }
    return responseTurn(result.repetido);
  }
  return responseTurn();
}
const slotsDisponiblesHandler = async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { fecha, servicio_id } = req.query;
    const equipoIdQuery = String(req.query.equipo_id || "");
    if (!slug || !fecha) return res.status(400).json({ success: false, error: "Faltan slug o fecha." });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return res.status(400).json({ success: false, error: "Formato de fecha inválido." });

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("horarios, duracion_turno, capacidad_por_turno, anticipacion_minutos, excepciones, activo, estado_suscripcion, fecha_vencimiento, plan")
      .eq("slug", slug).maybeSingle();
    if (userError) throw userError;
    if (!user || !isActivo(user.activo)) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const diasRestantes  = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estaSuspendido = user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0);
    if (estaSuspendido) return res.json({ success: true, slots: [], suspendido: true, puede_anotarse_espera: false });
    if (await agendaPausadaPorComisiones(slug, user.plan)) {
      return res.json({ success: true, slots: [], suspendido: true, motivo: "comisiones", puede_anotarse_espera: false });
    }

    const modoCualquiera = equipoIdQuery === "cualquiera";
    let miembrosAgenda = [];
    if (UUID_REGEX.test(equipoIdQuery)) {
      const { data: miembro, error: miembroError } = await supabase.from("equipo")
        .select("id, nombre, apellido, es_dueño, sucursal_id, sucursales_ids, horarios, excepciones, anticipacion_minutos, puede_configurar_horarios")
        .eq("id", equipoIdQuery).eq("slug", slug).eq("activo", true).maybeSingle();
      if (miembroError) throw miembroError;
      if (!miembro) return res.status(400).json({ success: false, error: "El profesional seleccionado no está disponible." });
      miembrosAgenda = [miembro];
    } else if (modoCualquiera) {
      if (!servicio_id || !UUID_REGEX.test(String(servicio_id))) return res.status(400).json({ success: false, error: "Elegí un servicio antes de buscar horarios." });
      const { data: asignaciones, error: asignacionesError } = await supabase.from("servicio_equipo")
        .select("equipo_id").eq("servicio_id", servicio_id);
      if (asignacionesError) throw asignacionesError;
      const ids = [...new Set((asignaciones || []).map((x) => x.equipo_id).filter(Boolean))];
      if (ids.length) {
        const { data, error: equipoError } = await supabase.from("equipo")
          .select("id, nombre, apellido, es_dueño, sucursal_id, sucursales_ids, horarios, excepciones, anticipacion_minutos, puede_configurar_horarios")
          .eq("slug", slug).eq("activo", true).in("id", ids);
        if (equipoError) throw equipoError;
        miembrosAgenda = data || [];
      }
      if (!miembrosAgenda.length) return res.json({ success: true, slots: [], puede_anotarse_espera: false });
    } else {
      miembrosAgenda = [null];
    }

    let servicioBase = null;
    if (servicio_id) {
      if (!UUID_REGEX.test(String(servicio_id))) return res.status(400).json({ success: false, error: "El servicio seleccionado no es válido." });
      const { data, error: servicioError } = await supabase.from("servicios")
        .select("id, duracion, capacidad, slug, activo").eq("id", servicio_id).eq("slug", slug).maybeSingle();
      if (servicioError) throw servicioError;
      if (!data || !isActivo(data.activo)) return res.status(404).json({ success: false, error: "El servicio ya no está disponible." });
      servicioBase = data;
    }
    if (UUID_REGEX.test(equipoIdQuery) && servicio_id) {
      const { data: vinculo, error: vinculoError } = await supabase.from("servicio_equipo")
        .select("id").eq("servicio_id", servicio_id).eq("equipo_id", equipoIdQuery).maybeSingle();
      if (vinculoError) throw vinculoError;
      if (!vinculo) return res.status(400).json({ success: false, error: "Ese profesional no ofrece el servicio seleccionado." });
    }

    let promocionSlots=null;
    try {promocionSlots=await resolverPromoBooking(slug,req.query.promocion_id,servicio_id,fecha,UUID_REGEX.test(equipoIdQuery) ? equipoIdQuery : null);}catch(e){if(e.promoValidacion)return res.status(400).json({success:false,error:e.message});throw e;}
    const toMin = (t) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };
    const fromMin = (m) => `${Math.floor(m / 60).toString().padStart(2, "0")}:${(m % 60).toString().padStart(2, "0")}`;
    const [{ data: todosServicios, error: serviciosError }, sedesActivas] = await Promise.all([
      supabase.from("servicios").select("id, duracion").eq("slug", slug),
      sucursalesApp.sedesActivas(slug, user),
    ]);
    if (serviciosError) throw serviciosError;
    const duracionPorServicio = {};
    (todosServicios || []).forEach((s) => { duracionPorServicio[s.id] = s.duracion; });
    let historialOtturn = [], fechasOtturn = [];
    const esConsultaOtturn = req.path.startsWith("/otturn/horarios/") && !!req.auth;
    if (esConsultaOtturn) {
      const hoy = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(new Date());
      const base = new Date(hoy+"T00:00:00Z"), objetivo = new Date(fecha+"T00:00:00Z").getUTCDay();
      for (let i=1; i<=28 && fechasOtturn.length<4; i++) {
        const d=new Date(base); d.setUTCDate(d.getUTCDate()-i);
        if(d.getUTCDay()===objetivo) fechasOtturn.push(d.toISOString().slice(0,10));
      }
      if(fechasOtturn.length) {
        for(let offset=0;;offset+=1000) {
          const {data,error}=await supabase.from("turnos").select("fecha,hora,servicio_id,duracion_reservada,equipo_id")
            .eq("slug",slug).in("fecha",fechasOtturn).in("estado",["confirmado","completado","pendiente"])
            .order("fecha").order("hora").range(offset,offset+999);
          if(error) throw error;
          historialOtturn.push(...(data||[]));
          if((data||[]).length<1000) break;
        }
      }
    }

    const slotsPorHora = new Map();
    const sedeSolicitada = req.query.sucursal_id;
    for (const miembro of miembrosAgenda) {
      const sede = sedeDelDia(miembro, fecha);
      if (!sedesActivas.has(sede) || (sedeSolicitada && sede !== sedeSolicitada)) continue;
      if(promocionSlots && miembro) {try{await resolverPromoBooking(slug,req.query.promocion_id,servicio_id,fecha,miembro.id);}catch(e){if(e.promoValidacion)continue;throw e;}}
      const configAgenda = configNegocioParaEquipo(user, miembro);
      const duracionGuardada = Number(req.turnoReprogramado?.duracion);
      const duracionSolicitada = (Number.isInteger(duracionGuardada) && duracionGuardada > 0 ? duracionGuardada : null)
        || promocionSlots?.duracion || servicioBase?.duracion || user.duracion_turno || 30;
      const capacidad = Number(req.turnoReprogramado?.capacidad) > 0 ? Number(req.turnoReprogramado.capacidad) : promocionSlots?.capacidad || servicioBase?.capacidad || user.capacidad_por_turno || 1;
      const intervalosDia = obtenerIntervalosDia(configAgenda.horarios, configAgenda.excepciones, fecha);
      if (!intervalosDia) continue;
      const slotsGenerados = new Set();
      intervalosDia.forEach(([ini, fin]) => { for (let cursor = ini; cursor + duracionSolicitada <= fin; cursor += duracionSolicitada) slotsGenerados.add(cursor); });
      let queryTurnosDia = supabase.from("turnos").select("hora, estado, servicio_id, duracion_reservada")
        .eq("slug", slug).eq("fecha", fecha).in("estado", ["confirmado", "pendiente"]);
      if (req.turnoReprogramado) queryTurnosDia = queryTurnosDia.neq("id", req.turnoReprogramado.id);
      if (miembro?.es_dueño) queryTurnosDia = queryTurnosDia.or(`equipo_id.eq.${miembro.id},equipo_id.is.null`);
      else queryTurnosDia = miembro ? queryTurnosDia.eq("equipo_id", miembro.id) : queryTurnosDia.is("equipo_id", null);
      const { data: turnosDia, error: turnosError } = await queryTurnosDia;
      if (turnosError) throw turnosError;
      const rangosOcupados = (turnosDia || []).map((t) => {
        const inicio = toMin(String(t.hora || "").slice(0, 5));
        return { inicio, fin: inicio + (t.duracion_reservada || t.servicio_id && duracionPorServicio[t.servicio_id] || user.duracion_turno || 30) };
      });
      // Turnos manuales pueden empezar fuera de la grilla online. Agregar
      // sus finales evita redondear de más y permite liberar el primer minuto
      // exacto posterior al último turno manual superpuesto.
      for (const [ini, fin] of intervalosDia) {
        for (const rango of rangosOcupados) {
          if (rango.fin >= ini && rango.fin + duracionSolicitada <= fin) slotsGenerados.add(rango.fin);
        }
      }
      const anticipacion = Number(configAgenda.anticipacion_minutos) || ANTICIPACION_MINUTOS_DEFAULT;
      for (const slotInicio of slotsGenerados) {
        const hora = fromMin(slotInicio);
        if (!cumpleAnticipacionReserva(fecha, hora, anticipacion)) continue;
        const slotFin = slotInicio + duracionSolicitada;
        if(promocionSlots && !promoAppliesAt(promocionSlots,fecha,hora,duracionSolicitada))continue;
        const ocupados = rangosOcupados.filter(({ inicio, fin }) => slotInicio < fin && slotFin > inicio).length;
        const disponibles = Math.max(0, capacidad - ocupados);
        const anterior = slotsPorHora.get(hora);
        const demandaHistorica = esConsultaOtturn && historialOtturn.length && capacidad > 0 ? historialOtturn.filter(t => {
          if (miembro ? (t.equipo_id !== miembro.id && !(miembro.es_dueño && !t.equipo_id)) : !!t.equipo_id) return false;
          const inicio=toMin(String(t.hora||"").slice(0,5));
          const fin=inicio+(t.duracion_reservada || duracionPorServicio[t.servicio_id] || user.duracion_turno || 30);
          return slotInicio<fin && slotFin>inicio;
        }).length / (Number(capacidad)*fechasOtturn.length) : null;
        const candidato = { hora, disponibles, lleno: disponibles <= 0, equipo_id: miembro?.id || null, sucursal_id: sede, ...(esConsultaOtturn ? { capacidad, ocupados, demanda_historica:demandaHistorica } : {}) };
        if (!anterior || (candidato.disponibles > 0 && anterior.disponibles <= 0)) slotsPorHora.set(hora, candidato);
      }
    }
    const slots = [...slotsPorHora.values()].sort((a, b) => a.hora.localeCompare(b.hora));

    const puedeAnotarseEspera = slots.length > 0 && slots.every((s) => s.lleno);

    res.json({ success: true, slots, puede_anotarse_espera: puedeAnotarseEspera });
  } catch (e) {
    console.error("Error en /slots-disponibles:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener los turnos disponibles." });
  }
};
// Reuse the real availability handler with a server-owned identity/query.
async function findOtturnAvailability(req,{fecha,servicio_id,equipo_id=""}){
  if(req.auth?.rol!=="owner"||!req.auth.slug||!esFechaAgenda(fecha)||!UUID_REGEX.test(String(servicio_id))||!(equipo_id===""||equipo_id==="cualquiera"||UUID_REGEX.test(String(equipo_id))))throw Error("Consulta de horarios inválida");
  let status=200,result;
  await slotsDisponiblesHandler({auth:req.auth,params:{slug:req.auth.slug},query:{fecha,servicio_id,equipo_id},
    path:"/slots-disponibles/"+req.auth.slug},{status(n){status=n;return this;},json(value){result=value;return this;}});
  if(status!==200||!result?.success)throw Error("No pude consultar la disponibilidad");
  return result;
}
app.get("/slots-disponibles/:slug", slotsDisponiblesHandler);
app.get("/otturn/horarios/:slug", requireAuth, slotsDisponiblesHandler);


// ══════════════════════════════════════════════════════════════
// SERVICIOS — PÚBLICOS
// GET /servicios/:slug
// ══════════════════════════════════════════════════════════════
const serviciosPopularidadCache = new Map();
async function popularidadServiciosPublicos(slug) {
  const cached = serviciosPopularidadCache.get(slug);
  if (cached && Date.now() - cached.at < 60_000) return cached.counts;
  const desde = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date(Date.now() - 90 * 24 * 60 * 60 * 1000));
  const { data, error } = await supabase.from("turnos")
    .select("servicio_id")
    .eq("slug", slug)
    .in("estado", ["confirmado", "completado"])
    .gte("fecha", desde)
    .limit(5000);
  if (error) throw error;
  const counts = new Map();
  for (const turno of data || []) {
    if (turno.servicio_id) counts.set(turno.servicio_id, (counts.get(turno.servicio_id) || 0) + 1);
  }
  serviciosPopularidadCache.set(slug, { at: Date.now(), counts });
  return counts;
}
async function ordenarServiciosPorPopularidad(slug, servicios) {
  const counts = await popularidadServiciosPublicos(slug);
  return servicios.map((servicio) => ({
    ...servicio,
    reservas_90d: counts.get(servicio.id) || 0,
  })).sort((a, b) =>
    b.reservas_90d - a.reservas_90d ||
    Number(a.orden || 0) - Number(b.orden || 0) ||
    String(a.nombre || "").localeCompare(String(b.nombre || ""), "es"),
  );
}
app.get("/servicios/:slug", async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { equipo_id } = req.query;
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });
    if (!quoteBookingEnabled) {
      const { data: negocio, error: negocioError } = await supabase.from("usuarios").select("modo_agenda").eq("slug", slug).maybeSingle();
      if (negocioError) throw negocioError;
      if (negocio?.modo_agenda === "presupuesto") return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    }

    // "Cualquiera" puede ofrecer la unión de los servicios asignados al
    // equipo activo, pero no servicios que nadie tiene configurados.
    if (equipo_id === "cualquiera") {
      const { data: equipo, error: equipoError } = await supabase.from("equipo")
        .select("id").eq("slug", slug).eq("activo", true);
      if (equipoError) throw equipoError;
      const equipoIds = (equipo || []).map((miembro) => miembro.id);
      if (!equipoIds.length) return res.json({ success: true, servicios: [] });

      const { data: vinculos, error } = await supabase.from("servicio_equipo")
        .select("precio_override, imagen_url_override, orden_override, servicios!inner(id, nombre, descripcion, duracion, duracion_variable, precio, capacidad, activo, orden, slug, owner_equipo_id, categoria:servicio_categorias(id,titulo,descripcion))")
        .in("equipo_id", equipoIds)
        .eq("servicios.slug", slug)
        .eq("servicios.activo", "true");
      if (error) throw error;

      const serviciosUnicos = new Map();
      (vinculos || []).forEach((v) => {
        const servicio = v.servicios;
        if (servicio && !servicio.owner_equipo_id && !serviciosUnicos.has(servicio.id)) {
          serviciosUnicos.set(servicio.id, servicio);
        }
      });
      const servicios = await ordenarServiciosPorPopularidad(slug, Array.from(serviciosUnicos.values()));
      return res.json({ success: true, servicios });
    }

    // Filtrado por profesional: solo servicios vinculados a ese equipo_id
    if (equipo_id && UUID_REGEX.test(equipo_id)) {
      const { data: vinculos, error } = await supabase.from("servicio_equipo")
        .select("servicio_id, precio_override, imagen_url_override, orden_override, servicios!inner(id, nombre, descripcion, duracion, duracion_variable, precio, capacidad, activo, orden, slug, owner_equipo_id, categoria:servicio_categorias(id,titulo,descripcion))")
        .eq("equipo_id", equipo_id)
        .eq("servicios.slug", slug)
        .eq("servicios.activo", "true");
      if (error) throw error;

      const servicios = (vinculos || [])
        .filter(v => !v.servicios?.owner_equipo_id || v.servicios.owner_equipo_id === equipo_id)
        .map((v) => v.servicios ? {
          ...v.servicios,
          precio: v.precio_override !== null && v.precio_override !== undefined ? Number(v.precio_override) : Number(v.servicios.precio || 0),
          imagen_url: v.imagen_url_override || null,
          orden: v.orden_override !== null && v.orden_override !== undefined ? v.orden_override : v.servicios.orden,
        } : null)
        .filter(Boolean);

      return res.json({ success: true, servicios: await ordenarServiciosPorPopularidad(slug, servicios) });
    }

    // Sin filtro: comportamiento original
    const { data, error } = await supabase.from("servicios")
      .select("id, nombre, descripcion, duracion, precio, capacidad, orden, categoria:servicio_categorias(id,titulo,descripcion)")
      .eq("slug", slug).is("owner_equipo_id",null).eq("activo", "true")
      .order("orden", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;
    res.json({ success: true, servicios: await ordenarServiciosPorPopularidad(slug, data || []) });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener los servicios." });
  }
});

// ══════════════════════════════════════════════════════════════
// SERVICIOS — ADMIN — UPLOAD IMAGEN
// POST /admin/servicios/upload-imagen
// FIX-SEC: multer ya filtra por mimetype (ver TIPOS_IMAGEN_PERMITIDOS).
// Se agrega manejo del error de multer para devolver 400 en vez de 500.
// ══════════════════════════════════════════════════════════════
app.post("/admin/servicios/upload-imagen", requireAuth, (req, res, next) => {
  upload.single("imagen")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    // FIX-SEC: en multipart requireAuth no ve req.body.slug (multer corre después),
    // así que había que no confiar en él: se usa el slug del token.
    const slug = cleanSlug(req.auth.rol === "superadmin" ? (req.body.slug || "") : req.auth.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Falta el negocio." });
    if (!req.file) return res.status(400).json({ success: false, error: "No se recibió imagen." });

    const ext      = req.file.mimetype === "image/png" ? "png" : req.file.mimetype === "image/webp" ? "webp" : "jpg";
    const fileName = `${slug}/${Date.now()}.${ext}`;

    const { error } = await supabase.storage
      .from("servicios")
      .upload(fileName, req.file.buffer, { contentType: req.file.mimetype, upsert: true });

    if (error) throw error;

    const { data } = supabase.storage.from("servicios").getPublicUrl(fileName);
    res.json({ success: true, url: data.publicUrl });
  } catch (e) {
    console.error("Error upload imagen:", e.message);
    res.status(500).json({ success: false, error: "No se pudo subir la imagen." });
  }
});

const PRECIO_MINIMO_EXTRA = 100; // ajustá si querés otro piso
 
const errorStockProductos = error => error?.code === "PST01";
const stockValido = value => value === undefined || value === null || Number.isInteger(value) && value >= 0 && value <= 999999;
const vencimientoStock = fecha => fecha ? { expires: true, expiration_date_from: new Date().toISOString(), expiration_date_to: new Date(fecha).toISOString() } : {};

async function devolverPagoSinStock(token, paymentId, pendingId) {
  const response = await fetch("https://api.mercadopago.com/v1/payments/" + encodeURIComponent(paymentId) + "/refunds", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "X-Idempotency-Key": "turnits-stock-refund-" + paymentId },
    body: "{}", signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) return false;
  if (pendingId) {
    const { error } = await supabase.from("pagos_pendientes").update({ estado: "rechazado", payment_id: String(paymentId) }).eq("id", pendingId).neq("estado","aprobado");
    if (error) throw error;
  }
  return true;
}

function validarExtraBody({ nombre, precio }) {
  if (!nombre || !nombre.trim() || nombre.trim().length > 80) return "Nombre inválido.";
  const p = Number(precio);
  if (!Number.isFinite(p) || p < PRECIO_MINIMO_EXTRA) return `El precio mínimo es $${PRECIO_MINIMO_EXTRA}.`;
  return null;
}

// ══════════════════════════════════════════════════════════════
// SERVICIOS — ADMIN — CRUD
// FIX: estas rutas faltaban por completo. Es la causa del
// "Ruta no encontrada" al crear/editar/listar servicios desde el
// panel — ServiciosManager.tsx llama a GET/POST/PUT/DELETE
// /admin/servicios(/:id) y ninguna de esas rutas existía, así que
// caían en el handler 404 genérico. Los servicios viejos no se
// borraron de la base: el panel simplemente no podía traerlos
// porque GET /admin/servicios/:slug no existía.
// ══════════════════════════════════════════════════════════════

const PRECIO_MINIMO_SERVICIO = 2500; // mismo piso que usa el form en ServiciosManager.tsx

async function esAgendaPresupuesto(slug) {
  if (!quoteBookingEnabled) return false;
  const { data, error } = await supabase.from("usuarios").select("modo_agenda").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return data?.modo_agenda === "presupuesto";
}
function validarServicioBody({ nombre, precio }, presupuesto = false) {
  if (!nombre || !nombre.trim() || nombre.trim().length > 80) return "Nombre inválido.";
  const p = Number(precio);
  if (!presupuesto && (!Number.isFinite(p) || p < PRECIO_MINIMO_SERVICIO)) return `El precio mínimo es $${PRECIO_MINIMO_SERVICIO}.`;
  return null;
}


// Sólo información pública de profesionales activos, con sus asignaciones reales.
async function catalogoConProfesionales(slug,items,tipo,req) {
  if(!items?.length)return [];
  const {data:equipo,error:ee}=await (req ? branchPanel.from(req,'equipo') : supabase.from('equipo')).select('id,nombre,apellido,foto_url,color,activo').eq('slug',slug).order('created_at',{ascending:true});if(ee)throw ee;
  if(!equipo?.length)return items.map(item=>({...item,profesionales:[]}));
  const ids=equipo.map(e=>e.id);
  let servicios=[],promos=[];
  if(tipo !== 'producto'){
    const {data,error}=await supabase.from('servicio_equipo').select('servicio_id,equipo_id,precio_override,imagen_url_override,orden_override').in('equipo_id',ids);if(error)throw error;servicios=data || [];
  }
  if(tipo === 'promo'){
    const {data,error}=await supabase.from('promocion_equipo').select('promocion_id,equipo_id').in('equipo_id',ids).in('promocion_id',items.map(i=>i.id));if(error)throw error;promos=data || [];
  }
  const offers=(serviceId,memberId)=>servicios.some(v=>v.servicio_id===serviceId && v.equipo_id===memberId);
  return items.map(original=>{
    const item={...original};
    if(tipo === 'servicio' && item.owner_equipo_id){
      const v=servicios.find(v=>v.servicio_id===item.id && v.equipo_id===item.owner_equipo_id);
      if(v?.precio_override != null)item.precio=Number(v.precio_override);
      if(v?.orden_override != null)item.orden=v.orden_override;
      if(v?.imagen_url_override)item.imagen_url=v.imagen_url_override;
    }
    return {...item,creador:equipo.find(e=>e.id===item.owner_equipo_id) || null,profesionales:equipo.filter(e=>{
    if(!isActivo(e.activo))return false;
    if(item.owner_equipo_id && item.owner_equipo_id !== e.id)return false;
    if(tipo === 'producto')return true;
    if(tipo === 'servicio')return offers(item.id,e.id);
    return (item.owner_equipo_id === e.id || promos.some(v=>v.promocion_id===item.id && v.equipo_id===e.id)) && (item.items || []).filter(i=>i.tipo==='servicio').every(i=>offers(i.id,e.id));
  })};});
}

const SERVICE_CATEGORY_FIELDS = "id,titulo,descripcion";

app.get("/admin/categorias-servicios/:slug", requireAuth, async (req, res) => {
  const slug = cleanSlug(req.params.slug);
  const { data, error } = await supabase.from("servicio_categorias")
    .select(SERVICE_CATEGORY_FIELDS).eq("slug", slug).order("titulo");
  if (error) return res.status(500).json({ success: false, error: "No se pudieron cargar las categorías." });
  res.json({ success: true, categorias: data });
});

app.post("/admin/categorias-servicios/:slug", requireAuth, async (req, res) => {
  const slug = cleanSlug(req.params.slug);
  const { titulo, descripcion = "" } = req.body || {};
  if (typeof titulo !== "string" || !titulo.trim() || titulo.trim().length > 80 ||
      typeof descripcion !== "string" || descripcion.trim().length > 500) {
    return res.status(400).json({ success: false, error: "Revisá el título y la descripción de la categoría." });
  }
  const { data, error } = await supabase.from("servicio_categorias")
    .insert({ slug, titulo: titulo.trim(), descripcion: descripcion.trim() })
    .select(SERVICE_CATEGORY_FIELDS).single();
  if (error?.code === "23505") {
    return res.status(409).json({ success: false, error: "Ya existe una categoría con ese título." });
  }
  if (error) return res.status(500).json({ success: false, error: "No se pudo crear la categoría." });
  res.status(201).json({ success: true, categoria: data });
});

async function categoriaServicioValida(slug, categoriaId) {
  if (categoriaId == null) return true;
  if (typeof categoriaId !== "string" || !UUID_REGEX.test(categoriaId)) return false;
  const { data, error } = await supabase.from("servicio_categorias").select("id")
    .eq("slug", slug).eq("id", categoriaId).maybeSingle();
  if (error) throw error;
  return !!data;
}

// GET /admin/servicios/:slug — todos los servicios del negocio (activos e inactivos)
app.get("/admin/servicios/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data, error } = await branchPanel.from(req, "servicios")
      .select("id, nombre, descripcion, duracion, duracion_variable, precio, capacidad, activo, orden, owner_equipo_id, categoria_id")
      .eq("slug", slug)
      .order("orden", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;

    // FIX: mismo criterio que "usuarios.activo" — se guarda como texto
    // ("true"/"false"), no boolean, así que se normaliza con isActivo()
    // antes de devolverlo (el frontend espera un boolean real).
    const servicios = (data || []).map((s) => ({ ...s, activo: isActivo(s.activo) }));
    const {data:negocio,error:planError}=await supabase.from("usuarios").select("plan").eq("slug",slug).maybeSingle();
    if(planError)throw planError;
    res.json({ success: true, servicios: await catalogoConProfesionales(slug,servicios,"servicio",req), plan: negocio?.plan || "gratis" });
  } catch (e) {
    console.error("Error en GET /admin/servicios:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener los servicios." });
  }
});

// POST /admin/servicios — crear servicio
app.post("/admin/servicios", requireAuth, async (req, res) => {
  try {
    const { slug, nombre, descripcion, duracion, duracion_variable, precio, capacidad, orden, categoria_id } = req.body;
    const slugClean = cleanSlug(slug || req.auth.slug);
    if (!(await categoriaServicioValida(slugClean, categoria_id))) {
      return res.status(400).json({ success: false, error: "Elegí una categoría de este negocio." });
    }

    const quoteMode = await esAgendaPresupuesto(slugClean);
    const errorValidacion = validarServicioBody({ nombre, precio }, quoteMode);
    if (errorValidacion) return res.status(400).json({ success: false, error: errorValidacion });
    if (descripcion !== undefined && descripcion !== null && largoDescripcionServicio(descripcion) > 1000) {
      return res.status(400).json({ success: false, error: "La descripción es demasiado larga." });
    }

    let equipoConsulta = [];
    if (quoteMode) {
      const { data: equipo, error: equipoError } = await branchPanel.from(req, "equipo")
        .select("id")
        .eq("slug", slugClean)
        .eq("activo", true);
      if (equipoError) throw equipoError;
      equipoConsulta = (equipo || []).map(({ id }) => ({ equipo_id: id }));
      if (!equipoConsulta.length) {
        return res.status(409).json({
          success: false,
          error: "Agregá primero al menos un profesional activo en Equipo para ofrecer servicios por consulta.",
        });
      }
    }

    const dur = parseInt(duracion);
    const cap = parseInt(capacidad);

    const { data, error } = await supabase.from("servicios").insert([{
      slug: slugClean,
      nombre: nombre.trim(),
      categoria_id: categoria_id ?? null,
      descripcion: descripcion?.trim() || null,
      duracion: Number.isFinite(dur) && dur > 0 ? dur : 30,
      duracion_variable: duracion === null,
      precio: quoteMode ? 0 : Number(precio),
      capacidad: Number.isFinite(cap) && cap > 0 ? cap : 1,
      orden: parseInt(orden) || 0,
      activo: "true",
    }]).select().single();

    if (error) throw error;
    if (equipoConsulta.length) {
      const { error: asignacionError } = await branchPanel.from(req, "servicio_equipo").insert(
        equipoConsulta.map(({ equipo_id }) => ({ servicio_id: data.id, equipo_id })),
      );
      if (asignacionError) {
        const { error: limpiezaError } = await supabase.from("servicios").delete()
          .eq("id", data.id)
          .eq("slug", slugClean);
        if (limpiezaError) console.error("Error limpiando servicio sin asignación:", limpiezaError.message);
        throw asignacionError;
      }
    }
    invalidateCache(slugClean);
    res.status(201).json({ success: true, servicio: { ...data, activo: isActivo(data.activo) } });
  } catch (e) {
    console.error("Error creando servicio:", e.message);
    res.status(e.code === "P0001" && /^Límite de /.test(e.message) ? 409 : 500).json({ success: false, error: e.code === "P0001" && /^Límite de /.test(e.message) ? e.message : "No se pudo crear el servicio." });
  }
});

// PUT /admin/servicios/:id — editar servicio (también usada para el toggle activo/inactivo)
app.put("/admin/servicios/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.body.slug || req.auth.slug);
    const { nombre, descripcion, duracion, precio, capacidad, orden, activo, categoria_id } = req.body;
    const quoteMode = await esAgendaPresupuesto(slugClean);

    const update = {};

    if (categoria_id !== undefined) {
      if (!(await categoriaServicioValida(slugClean, categoria_id))) {
        return res.status(400).json({ success: false, error: "Elegí una categoría de este negocio." });
      }
      update.categoria_id = categoria_id;
    }

    if (nombre !== undefined) {
      if (!nombre || !nombre.trim() || nombre.trim().length > 80) {
        return res.status(400).json({ success: false, error: "Nombre inválido." });
      }
      update.nombre = nombre.trim();
    }
    if (precio !== undefined) {
      const p = Number(precio);
      if (!quoteMode && (!Number.isFinite(p) || p < PRECIO_MINIMO_SERVICIO)) {
        return res.status(400).json({ success: false, error: `El precio mínimo es $${PRECIO_MINIMO_SERVICIO}.` });
      }
      update.precio = quoteMode ? 0 : p;
    }
    if (descripcion !== undefined) {
      if (descripcion !== null && largoDescripcionServicio(descripcion) > 1000) {
        return res.status(400).json({ success: false, error: "La descripción es demasiado larga." });
      }
      update.descripcion = descripcion?.trim() || null;
    }
    if (duracion !== undefined) update.duracion_variable = duracion === null;
    if (duracion !== undefined && duracion !== null) {
      const d = parseInt(duracion);
      if (!Number.isFinite(d) || d <= 0 || d > 1440) {
        return res.status(400).json({ success: false, error: "Duración inválida." });
      }
      update.duracion = d;
    }
    if (capacidad !== undefined) {
      const c = parseInt(capacidad);
      if (!Number.isFinite(c) || c <= 0 || c > 500) {
        return res.status(400).json({ success: false, error: "Capacidad inválida." });
      }
      update.capacidad = c;
    }
    if (orden !== undefined) update.orden = parseInt(orden) || 0;
    if (activo !== undefined) update.activo = (activo === true || activo === "true") ? "true" : "false";

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ success: false, error: "No hay campos para actualizar." });
    }

    const { data, error } = await supabase.from("servicios")
      .update(update).eq("id", id).eq("slug", slugClean)
      .select().single();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Servicio no encontrado." });

    if(data.owner_equipo_id){
      const variant={};
      if(update.precio !== undefined)variant.precio_override=update.precio;
      if(update.orden !== undefined)variant.orden_override=update.orden;
      if(update.descripcion !== undefined)variant.imagen_url_override=String(update.descripcion || '').match(/^\[img:(.*?)\]/s)?.[1]?.trim() || null;
      if(Object.keys(variant).length){const {error:ve}=await supabase.from('servicio_equipo').update(variant).eq('servicio_id',id).eq('equipo_id',data.owner_equipo_id);if(ve)throw ve;}
    }
    invalidateCache(slugClean);
    res.json({ success: true, servicio: (await catalogoConProfesionales(slugClean,[{...data,activo:isActivo(data.activo)}],"servicio"))[0] });
  } catch (e) {
    console.error("Error actualizando servicio:", e.message);
    res.status(500).json({ success: false, error: "No se pudo actualizar el servicio." });
  }
});

// DELETE /admin/servicios/:id
// NOTA: si algún turno viejo quedó referenciando este servicio_id
// (columna turnos.servicio_id) y esa FK no tiene ON DELETE SET NULL
// o CASCADE, el DELETE puede fallar. Si te pasa eso, contame y
// lo resolvemos (lo más simple: ON DELETE SET NULL en esa FK, ya
// que turnos guarda servicio_nombre/precio_cobrado como snapshot
// y no depende de que el servicio siga existiendo).
app.delete("/admin/servicios/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.body?.slug || req.query?.slug || req.auth.slug);
    const { error } = await supabase.from("servicios").delete().eq("id", id).eq("slug", slugClean);
    if (error) throw error;
    invalidateCache(slugClean);
    res.json({ success: true });
  } catch (e) {
    console.error("Error eliminando servicio:", e.message);
    res.status(500).json({ success: false, error: "No se pudo eliminar el servicio." });
  }
});

app.get(["/admin/equipo/:id/servicios-disponibles","/empleado/:slug/sucursal/miembros/:id/servicios-disponibles"], requireAuth, sucursalesApp.equipoMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.query.slug || req.auth.slug);
    if (req.auth.rol !== "superadmin" && slugClean !== req.auth.slug) return res.status(403).json({ success: false, error: "No autorizado." });
    const { data: miembro, error: miembroError } = await branchPanel.from(req, "equipo").select("id")
      .eq("id", id).eq("slug", slugClean).maybeSingle();
    if (miembroError) throw miembroError;
    if (!miembro) return res.status(404).json({ success: false, error: "Integrante no encontrado." });

    const [{ data: servicios, error: e1 }, { data: vinculos, error: e2 }] = await Promise.all([
      branchPanel.from(req, "servicios").select("id, nombre, descripcion, precio, duracion, duracion_variable, activo, orden")
        .eq("slug", slugClean).or(`owner_equipo_id.is.null,owner_equipo_id.eq.${id}`)
        .order("orden", { ascending: true }).order("created_at", { ascending: true }),
      branchPanel.from(req, "servicio_equipo").select("servicio_id, precio_override, imagen_url_override, orden_override").eq("equipo_id", id),
    ]);
    if (e1) throw e1;
    if (e2) throw e2;

    const vinculosPorServicio = new Map((vinculos || []).map((v) => [v.servicio_id, v]));
    const resultado = (servicios || []).map((s) => ({
      ...s,
      activo: isActivo(s.activo),
      vinculado: vinculosPorServicio.has(s.id),
      precio_override: vinculosPorServicio.get(s.id)?.precio_override ?? null,
      imagen_url_override: vinculosPorServicio.get(s.id)?.imagen_url_override ?? null,
      orden_override: vinculosPorServicio.get(s.id)?.orden_override ?? null,
    }));

    res.json({ success: true, servicios: resultado });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener los servicios." });
  }
});

// POST /admin/equipo/:id/servicios — vincular
app.post(["/admin/equipo/:id/servicios","/empleado/:slug/sucursal/miembros/:id/servicios"], requireAuth, sucursalesApp.equipoMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { servicio_id } = req.body;
    const slugClean = cleanSlug(req.body.slug || req.auth.slug);
    if (req.auth.rol !== "superadmin" && slugClean !== req.auth.slug) return res.status(403).json({ success: false, error: "No autorizado." });
    if (!servicio_id) return res.status(400).json({ success: false, error: "Falta servicio_id." });

    const [{ data: miembro }, { data: servicio }] = await Promise.all([
      branchPanel.from(req, "equipo").select("id").eq("id", id).eq("slug", slugClean).maybeSingle(),
      branchPanel.from(req, "servicios").select("id, owner_equipo_id").eq("id", servicio_id).eq("slug", slugClean).maybeSingle(),
    ]);
    if (!miembro)  return res.status(404).json({ success: false, error: "Miembro no encontrado." });
    if(servicio?.owner_equipo_id && servicio.owner_equipo_id !== id)return res.status(403).json({success:false,error:"El servicio solo puede asignarse a su creador."});
    if (!servicio) return res.status(404).json({ success: false, error: "Servicio no encontrado." });

    const { error } = await branchPanel.from(req, "servicio_equipo")
      .upsert([{ servicio_id, equipo_id: id }], { onConflict: "servicio_id,equipo_id" });
    if (error) throw error;

    res.status(201).json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo vincular el servicio." });
  }
});

// El titular puede supervisar y ajustar el precio individual del vínculo
// sin cambiar el precio base del servicio compartido.
app.put("/admin/equipo/:id/servicios/:servicio_id", requireAuth, async (req, res) => {
  try {
    const { id, servicio_id } = req.params;
    const slug = cleanSlug(req.body?.slug || req.auth.slug);
    if (req.auth.rol !== "superadmin" && slug !== req.auth.slug) return res.status(403).json({ success: false, error: "No autorizado." });
    const [{ data: miembro }, { data: servicio }] = await Promise.all([
      branchPanel.from(req, "equipo").select("id").eq("id", id).eq("slug", slug).maybeSingle(),
      branchPanel.from(req, "servicios").select("id").eq("id", servicio_id).eq("slug", slug).maybeSingle(),
    ]);
    if (!miembro || !servicio) return res.status(404).json({ success: false, error: "Integrante o servicio no encontrado." });
    if (Object.hasOwn(req.body || {}, "orden_servicios")) {
      const ids = req.body.orden_servicios;
      if (!Array.isArray(ids) || !ids.includes(servicio_id) || ids.length > 10000 ||
          new Set(ids).size !== ids.length || ids.some(value => typeof value !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)))
        return res.status(400).json({success:false, error:"Revisá el orden de los servicios."});
      const result = await supabase.rpc("ordenar_servicios_equipo", {p_slug:slug, p_equipo:id, p_ids:ids});
      if (result.error) throw result.error;
      if (!result.data) return res.status(409).json({success:false, error:"Las asignaciones cambiaron. Volvé a abrir este integrante."});
      invalidateCache(slug);
      return res.json({success:true});
    }
    const update = {};
    const { precio_override: precio, imagen_url_override: imagen, orden_override: orden } = req.body || {};
    if (precio !== undefined) {
      if (precio !== null && (!Number.isFinite(Number(precio)) || Number(precio) < 0 || Number(precio) > 100000000))
        return res.status(400).json({ success: false, error: "Precio propio inválido." });
      update.precio_override = precio === null ? null : Number(precio);
    }
    if (imagen !== undefined) {
      if (imagen !== null && (typeof imagen !== "string" || imagen.length > 2048 || (imagen && !/^https:\/\//i.test(imagen))))
        return res.status(400).json({ success: false, error: "La foto debe ser una URL HTTPS válida." });
      update.imagen_url_override = imagen || null;
    }
    if (orden !== undefined) {
      if (orden !== null && (!Number.isInteger(Number(orden)) || Number(orden) < 0 || Number(orden) > 100000))
        return res.status(400).json({ success: false, error: "Orden inválido." });
      update.orden_override = orden === null ? null : Number(orden);
    }
    if (!Object.keys(update).length) return res.status(400).json({ success: false, error: "No hay cambios para guardar." });
    const { data, error } = await branchPanel.from(req, "servicio_equipo")
      .update(update)
      .eq("equipo_id", id).eq("servicio_id", servicio_id)
      .select("servicio_id, precio_override, imagen_url_override, orden_override").maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "El servicio no está asignado a este integrante." });
    invalidateCache(slug);
    res.json({ success: true, ...data });
  } catch (e) {
    console.error("Error actualizando precio propio del servicio:", e.message);
    res.status(500).json({ success: false, error: "No se pudo guardar el precio propio." });
  }
});

// DELETE /admin/equipo/:id/servicios/:servicio_id — desvincular
app.delete(["/admin/equipo/:id/servicios/:servicio_id","/empleado/:slug/sucursal/miembros/:id/servicios/:servicio_id"], requireAuth, sucursalesApp.equipoMiddleware, async (req, res) => {
  try {
    const { id, servicio_id } = req.params;
    // FIX-SEC: verificar que el miembro del equipo sea de ESTE negocio
    // (antes cualquier negocio logueado podía desvincular los de otro).
    if (req.auth.rol !== "superadmin") {
      const { data: propio } = await branchPanel.from(req, "equipo")
        .select("id").eq("id", id).eq("slug", req.auth.slug).maybeSingle();
      if (!propio) return res.status(404).json({ success: false, error: "No encontrado." });
    }
    const { error } = await branchPanel.from(req, "servicio_equipo")
      .delete().eq("equipo_id", id).eq("servicio_id", servicio_id);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo desvincular el servicio." });
  }
});

app.post("/admin/equipo/upload-foto", requireAuth, (req, res, next) => {
  upload.single("foto")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    // FIX-SEC: en multipart requireAuth no ve req.body.slug (multer corre después),
    // así que había que no confiar en él: se usa el slug del token.
    const slug = cleanSlug(req.auth.rol === "superadmin" ? (req.body.slug || "") : req.auth.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Falta el negocio." });
    if (!req.file) return res.status(400).json({ success: false, error: "No se recibió imagen." });

    const ext = req.file.mimetype === "image/png" ? "png" : req.file.mimetype === "image/webp" ? "webp" : "jpg";
    const fileName = `${slug}/${Date.now()}.${ext}`;

    const { error } = await supabase.storage
      .from("equipo")
      .upload(fileName, req.file.buffer, { contentType: req.file.mimetype, upsert: true });

    if (error) throw error;

    const { data } = supabase.storage.from("equipo").getPublicUrl(fileName);
    res.json({ success: true, url: data.publicUrl });
  } catch (e) {
    console.error("Error upload foto equipo:", e.message);
    res.status(500).json({ success: false, error: "No se pudo subir la foto." });
  }
});

// ══════════════════════════════════════════════════════════════
// EXTRAS — ADMIN — CRUD
// ══════════════════════════════════════════════════════════════
 
// GET /admin/extras/:slug  — todos los productos del negocio
app.get("/admin/extras/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data, error } = await branchPanel.from(req, "extras")
      .select("*").eq("slug", slug)
      .order("orden", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;
    res.json({ success: true, extras: await catalogoConProfesionales(slug,data || [],"producto",req) });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener los productos." });
  }
});
 
// POST /admin/extras  — crear producto
app.post("/admin/extras", requireAuth, async (req, res) => {
  try {
    const { slug, nombre, descripcion, precio, imagen_url, orden, stock } = req.body;
    const slugClean = cleanSlug(slug || req.auth.slug);
 
    if (!stockValido(stock)) return res.status(400).json({ success: false, error: "Ingresá un stock entre 0 y 999.999 unidades." });
    const errorValidacion = validarExtraBody({ nombre, precio });
    if (errorValidacion) return res.status(400).json({ success: false, error: errorValidacion });
    if (descripcion !== undefined && descripcion !== null && String(descripcion).length > 300) {
      return res.status(400).json({ success: false, error: "La descripción es demasiado larga." });
    }
 
    const { data, error } = await supabase.from("extras").insert([{
      slug: slugClean,
      nombre: nombre.trim(),
      descripcion: descripcion?.trim() || null,
      precio: Number(precio),
      stock: stock ?? null,
      imagen_url: imagen_url || null,
      orden: parseInt(orden) || 0,
      activo: true,
    }]).select().single();
 
    if (error) throw error;
    res.status(201).json({ success: true, extra: (await catalogoConProfesionales(slugClean,[data],"producto"))[0] });
  } catch (e) {
    console.error("Error creando extra:", e.message);
    res.status(e.code === "P0001" && /^Límite de /.test(e.message) ? 409 : 500).json({ success: false, error: e.code === "P0001" && /^Límite de /.test(e.message) ? e.message : "No se pudo crear el producto." });
  }
});
 
// PUT /admin/extras/:id  — editar producto
app.put("/admin/extras/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.body.slug || req.auth.slug);
    const { nombre, descripcion, precio, imagen_url, activo, orden, stock, stock_anterior } = req.body;
 
    if (!stockValido(stock) || !stockValido(stock_anterior)) return res.status(400).json({ success: false, error: "Ingresá un stock entre 0 y 999.999 unidades." });
    const update = {};
    if (stock !== undefined) update.stock = stock;
    if (nombre !== undefined || precio !== undefined) {
      // si se toca nombre o precio, revalidar el par completo contra
      // lo que llegó (evita mandar un precio viejo inválido a mitad de edición)
      const errorValidacion = validarExtraBody({
        nombre: nombre !== undefined ? nombre : "placeholder",
        precio: precio !== undefined ? precio : PRECIO_MINIMO_EXTRA,
      });
      if (nombre !== undefined && (!nombre || !nombre.trim() || nombre.trim().length > 80)) {
        return res.status(400).json({ success: false, error: "Nombre inválido." });
      }
      if (precio !== undefined) {
        const p = Number(precio);
        if (!Number.isFinite(p) || p < PRECIO_MINIMO_EXTRA) {
          return res.status(400).json({ success: false, error: `El precio mínimo es $${PRECIO_MINIMO_EXTRA}.` });
        }
        update.precio = p;
      }
      if (nombre !== undefined) update.nombre = nombre.trim();
    }
    if (descripcion !== undefined) {
      if (descripcion !== null && String(descripcion).length > 300) {
        return res.status(400).json({ success: false, error: "La descripción es demasiado larga." });
      }
      update.descripcion = descripcion?.trim() || null;
    }
    if (imagen_url !== undefined) update.imagen_url = imagen_url || null;
    if (activo !== undefined) update.activo = activo === true || activo === "true";
    if (orden !== undefined) update.orden = parseInt(orden) || 0;
 
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ success: false, error: "No hay campos para actualizar." });
    }
 
    const consulta = supabase.from("extras")
      .update(update).eq("id", id).eq("slug", slugClean);
    if (stock !== undefined && stock_anterior !== undefined) {
      if (stock_anterior === null) consulta.is("stock", null);
      else consulta.eq("stock", stock_anterior);
    }
    const { data, error } = await consulta.select().maybeSingle();
    if (!error && !data && stock !== undefined) return res.status(409).json({ success: false, error: "El stock cambió. Actualizá el listado antes de editar las unidades." });
 
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Producto no encontrado." });
    res.json({ success: true, extra: (await catalogoConProfesionales(slugClean,[data],"producto"))[0] });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo actualizar el producto." });
  }
});
 
// DELETE /admin/extras/:id
// (servicio_extras tiene ON DELETE CASCADE, así que se desvincula solo)
app.delete("/admin/extras/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.body?.slug || req.query?.slug || req.auth.slug);
    const { error } = await supabase.from("extras").delete().eq("id", id).eq("slug", slugClean);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo eliminar el producto." });
  }
});
 
// POST /admin/extras/upload-imagen  — mismo patrón que servicios,
// bucket "extras" en vez de "servicios"
app.post("/admin/extras/upload-imagen", requireAuth, (req, res, next) => {
  upload.single("imagen")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    // FIX-SEC: en multipart requireAuth no ve req.body.slug (multer corre después),
    // así que había que no confiar en él: se usa el slug del token.
    const slug = cleanSlug(req.auth.rol === "superadmin" ? (req.body.slug || "") : req.auth.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Falta el negocio." });
    if (!req.file) return res.status(400).json({ success: false, error: "No se recibió imagen." });
 
    const ext = req.file.mimetype === "image/png" ? "png" : req.file.mimetype === "image/webp" ? "webp" : "jpg";
    const fileName = `${slug}/${Date.now()}.${ext}`;
 
    const { error } = await supabase.storage
      .from("extras")
      .upload(fileName, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
 
    if (error) throw error;
 
    const { data } = supabase.storage.from("extras").getPublicUrl(fileName);
    res.json({ success: true, url: data.publicUrl });
  } catch (e) {
    console.error("Error upload imagen extra:", e.message);
    res.status(500).json({ success: false, error: "No se pudo subir la imagen." });
  }
});
 
// ══════════════════════════════════════════════════════════════
// EXTRAS — VINCULACIÓN CON SERVICIOS (tabla servicio_extras)
// ══════════════════════════════════════════════════════════════
 
// GET /admin/servicios/:id/extras-disponibles
// Todos los productos del negocio + cuál está vinculado a ESTE
// servicio en particular. Pensado para pintar de una sola vez el
// selector de "Productos relacionados" en el panel.
app.get("/admin/servicios/:id/extras-disponibles", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.query.slug || req.auth.slug);
 
    const [{ data: extras, error: e1 }, { data: vinculos, error: e2 }] = await Promise.all([
      supabase.from("extras").select("*").eq("slug", slugClean)
        .order("orden", { ascending: true }).order("created_at", { ascending: true }),
      supabase.from("servicio_extras").select("extra_id").eq("servicio_id", id),
    ]);
    if (e1) throw e1;
    if (e2) throw e2;
 
    const vinculadosSet = new Set((vinculos || []).map((v) => v.extra_id));
    const resultado = (extras || []).map((e) => ({ ...e, vinculado: vinculadosSet.has(e.id) }));
 
    res.json({ success: true, extras: resultado });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener los productos." });
  }
});
 
// POST /admin/servicios/:id/extras  — vincular un producto existente
app.post("/admin/servicios/:id/extras", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { extra_id } = req.body;
    const slugClean = cleanSlug(req.body.slug || req.auth.slug);
    if (!extra_id) return res.status(400).json({ success: false, error: "Falta extra_id." });
 
    // Validar que el servicio y el extra sean del mismo negocio
    // (evita que alguien vincule un extra de otro negocio a mano).
    const [{ data: servicio }, { data: extra }] = await Promise.all([
      supabase.from("servicios").select("id,owner_equipo_id").eq("id", id).eq("slug", slugClean).maybeSingle(),
      supabase.from("extras").select("id,owner_equipo_id").eq("id", extra_id).eq("slug", slugClean).maybeSingle(),
    ]);
    if (!servicio) return res.status(404).json({ success: false, error: "Servicio no encontrado." });
    if(extra?.owner_equipo_id && extra.owner_equipo_id !== servicio?.owner_equipo_id)return res.status(400).json({success:false,error:"Un producto privado solo puede vincularse a los servicios de su creador."});
    if (!extra) return res.status(404).json({ success: false, error: "Producto no encontrado." });
 
    const { error } = await supabase.from("servicio_extras")
      .upsert([{ servicio_id: id, extra_id }], { onConflict: "servicio_id,extra_id" });
    if (error) throw error;
 
    res.status(201).json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo vincular el producto." });
  }
});
 
// DELETE /admin/servicios/:id/extras/:extra_id  — desvincular
app.delete("/admin/servicios/:id/extras/:extra_id", requireAuth, async (req, res) => {
  try {
    const { id, extra_id } = req.params;
    // FIX-SEC: verificar que el servicio sea de ESTE negocio.
    if (req.auth.rol !== "superadmin") {
      const { data: propio } = await supabase.from("servicios")
        .select("id").eq("id", id).eq("slug", req.auth.slug).maybeSingle();
      if (!propio) return res.status(404).json({ success: false, error: "No encontrado." });
    }
    const { error } = await supabase.from("servicio_extras")
      .delete().eq("servicio_id", id).eq("extra_id", extra_id);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo desvincular el producto." });
  }
});

// ══════════════════════════════════════════════════════════════
// LISTA DE ESPERA
// ══════════════════════════════════════════════════════════════
app.post("/turnos/lista-espera", limiterBooking, async (req, res) => {
  try {
    const { slug, fecha, servicio_id, nombre, telefono, email, canal_aviso } = req.body;
    const slugClean = cleanSlug(slug || "");
    const canal = ["email", "whatsapp", "ambos"].includes(canal_aviso) ? canal_aviso : null;

    if (!slugClean || !fecha || !nombre || !canal) {
      return res.status(400).json({ success: false, error: "Faltan datos requeridos." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return res.status(400).json({ success: false, error: "Formato de fecha inválido." });
    if (nombre.trim().length < 2 || nombre.trim().length > 80) return res.status(400).json({ success: false, error: "Nombre inválido." });
    if ((canal === "email" || canal === "ambos") && !email)
      return res.status(400).json({ success: false, error: "Falta el email." });
    if ((canal === "whatsapp" || canal === "ambos") && !telefono)
      return res.status(400).json({ success: false, error: "Falta el teléfono." });
    if (email && !validateEmail(email))
      return res.status(400).json({ success: false, error: "Email inválido." });

    const phoneClean = telefono ? cleanPhone(telefono.toString()) : null;
    if (phoneClean && !validatePhone(phoneClean))
      return res.status(400).json({ success: false, error: "Teléfono inválido." });

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("horarios, excepciones, activo, estado_suscripcion, fecha_vencimiento")
      .eq("slug", slugClean).maybeSingle();
    if (userError) throw userError;
    if (!user || !isActivo(user.activo)) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const diasRestantes  = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estaSuspendido = user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0);
    if (estaSuspendido) return res.status(403).json({ success: false, error: "Este servicio está pausado temporalmente." });

    const estadoComisiones = await validarReservasPorComisiones(slugClean);
    if (!estadoComisiones.permitido) {
      return res.status(403).json({ success: false, error: estadoComisiones.codigo, message: "La agenda está pausada por un saldo pendiente de Turnits. El negocio puede regularizarlo desde Comisiones y deudas." });
    }

    const intervalosDia = obtenerIntervalosDia(user.horarios, user.excepciones, fecha);
    if (!intervalosDia) return res.status(400).json({ success: false, error: "Ese día no es un día laboral." });

    const emailClean = email?.trim().toLowerCase() || null;

    const { data: entrada, error } = await supabase.from("lista_espera").insert([{
      slug: slugClean, fecha, servicio_id: servicio_id || null,
      nombre: nombre.trim(), telefono: phoneClean, email: emailClean,
      canal_aviso: canal, estado: "pendiente",
    }]).select().single();
    if (error) {
      if (error.code === "23505") return res.status(409).json({ success: false, error: "Ya estás anotado en la lista de espera para ese día." });
      throw error;
    }

    res.status(201).json({ success: true, id: entrada.id, message: "Te anotamos en la lista de espera. Te avisamos si se libera un turno." });
  } catch (e) {
    console.error("Error en /turnos/lista-espera:", e.message);
    res.status(500).json({ success: false, error: "No se pudo anotar en la lista de espera." });
  }
});

app.get("/admin/lista-espera/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data, error } = await supabase.from("lista_espera")
      .select("*").eq("slug", slug).eq("estado", "pendiente")
      .order("fecha", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;
    res.json({ success: true, lista_espera: data || [] });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener la lista de espera." });
  }
});

app.delete("/admin/lista-espera/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.body?.slug || req.query?.slug || req.auth.slug);
    const { error } = await supabase.from("lista_espera").delete().eq("id", id).eq("slug", slugClean);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo eliminar." });
  }
});

// Cron diario: borra solicitudes de días que ya pasaron sin liberarse
app.get("/cron/limpiar-lista-espera", requireAdminKey, async (req, res) => {
  try {
    const hoyISO = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" })).toISOString().split("T")[0];
    const { data, error } = await supabase.from("lista_espera")
      .delete().lt("fecha", hoyISO).eq("estado", "pendiente").select("id");
    if (error) throw error;
    res.json({ success: true, borrados: data?.length || 0 });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al limpiar la lista de espera." });
  }
});

// ══════════════════════════════════════════════════════════════
// TURNOS — RESERVA PÚBLICA (sin pago)
// POST /turnos/reservar
// ══════════════════════════════════════════════════════════════
app.post("/turnos/reservar", limiterBooking, async (req, res) => {
  try {
    if (req.body?.browse_offer_id) return res.status(409).json({ success: false, error: "Las Turnits Offers se confirman con pago completo desde la agenda." });
    const { name, phone, email, fecha, hora, slug, servicio_id, apellido, extra_ids, equipo_id } = req.body;
    const slugClean = cleanSlug(slug || "");

    if (!name || !phone || !fecha || !hora || !slugClean) {
      return res.status(400).json({ success: false, error: "Faltan datos requeridos." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return res.status(400).json({ success: false, error: "Formato de fecha inválido." });
    if (name.trim().length < 2 || name.trim().length > 80) return res.status(400).json({ success: false, error: "Nombre inválido." });
    const phoneClean = cleanPhone(phone.toString());
    if (!validatePhone(phoneClean)) return res.status(400).json({ success: false, error: "Teléfono inválido (7-15 dígitos)." });
    if (email && !validateEmail(email)) return res.status(400).json({ success: false, error: "Email inválido." });

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("*").eq("slug", slugClean).maybeSingle();
    if (userError) throw userError;
    if (!user)              return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    if (!isActivo(user.activo)) return res.status(404).json({ success: false, error: "Negocio no disponible." });
    let empleadoReserva = null;
    if (equipo_id && UUID_REGEX.test(equipo_id)) {
      const { data: miembro, error: miembroError } = await supabase.from("equipo")
        .select("id, nombre, apellido, es_dueño, activo, sucursal_id, sucursales_ids, horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos, mp_access_token, mp_refresh_token, mp_token_expires_at, mp_public_key, puede_configurar_horarios, puede_recibir_pagos_personales")
        .eq("id", equipo_id).eq("slug", slugClean).eq("activo", true).maybeSingle();
      if (miembroError) throw miembroError;
      if (!miembro) return res.status(400).json({ success: false, error: "Profesional inválido." });
      empleadoReserva = miembro;
    }
    const sedeReserva = sedeDelDia(empleadoReserva, fecha);
    if ((req.body?.sucursal_id && req.body.sucursal_id !== sedeReserva) || !(await sucursalesApp.sedesActivas(slugClean, user)).has(sedeReserva))
      return res.status(409).json({ success: false, error: "El profesional no atiende en esa sucursal para la fecha elegida." });
    const configReserva = configNegocioParaEquipo(user, empleadoReserva);
    if (!horaDentroDeIntervalos(configReserva.horarios, configReserva.excepciones, fecha, hora))
      return res.status(400).json({ success: false, error: "Ese horario ya no está disponible para este profesional." });
    if (!cumpleAnticipacionReserva(fecha, hora, configReserva.anticipacion_minutos)) {
      return res.status(400).json({ success: false, codigo: "anticipacion_minima", error: "Este turno debe reservarse con más anticipación. Elegí otro horario." });
    }

    const diasRestantes  = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estaSuspendido = user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0);
    if (estaSuspendido) return res.status(403).json({ success: false, error: "Este servicio está pausado temporalmente." });

    const esPlanGratis = user.plan === "gratis";
    const esTrialPremium = user.plan === "basico" && user.estado_suscripcion === "trial";
    const agendaSinPagos = mediosOfflinePermitidos(user) && configReserva.agenda_sin_pagos === true;
    const tieneMP      = !!configReserva.mp_access_token;
    const metodoPagoEfectivo = configReserva.metodo_pago;
    const requierePago = (tieneMP || configReserva.acepta_transferencia || configReserva.acepta_efectivo) && (metodoPagoEfectivo === "sena" || metodoPagoEfectivo === "total");


    if (!mediosOfflinePermitidos(user) && !tieneMP) return res.status(403).json({success:false,error:"free_no_payment_method",message:"El negocio debe conectar Mercado Pago para recibir reservas en Gratis."});
    if (requierePago && !agendaSinPagos) return res.status(403).json({ success: false, error: "Este turno requiere pago previo." });

    const emailClean = email?.trim().toLowerCase();

let capacidad      = user.capacidad_por_turno || 1;
let servicioNombre = null;
let precioCobrado  = 0;

if (servicio_id) {
  const { data: srvBase, error: srvError } = await supabase.from("servicios")
    .select("id, slug, nombre, descripcion, capacidad, precio, orden")
    .eq("id", servicio_id).eq("slug", slugClean).maybeSingle();
  if (srvError) throw srvError;
  const srv = await aplicarVarianteServicio(slugClean, servicio_id, empleadoReserva?.id, srvBase);
  if (srv) {
    servicioNombre = srv.nombre;
    capacidad      = srv.capacidad || capacidad;
    precioCobrado  = Number(srv.precio || 0);
  }
}

        let equipoIdValido = null;
    let equipoNombre   = null;
    if (equipo_id && UUID_REGEX.test(equipo_id)) {
      const { data: prof } = await supabase.from("equipo")
        .select("id, nombre, apellido")
        .eq("id", equipo_id).eq("slug", slugClean).eq("activo", true).maybeSingle();
      if (prof) {
        equipoIdValido = prof.id;
        equipoNombre = `${prof.nombre}${prof.apellido ? " " + prof.apellido : ""}`;
      }
    }

let { extras: extrasResueltos, montoExtras } = await resolverExtras(slugClean, servicio_id || null, extra_ids, req.body.extra_cantidades, equipo_id || null);
    let promoReserva=null;
    try {
      promoReserva=await resolverPromoBooking(slugClean,req.body.promocion_id,servicio_id,fecha,empleadoReserva?.id,{phone:phoneClean,email:emailClean,time:hora});
      if(promoReserva && (!Number.isFinite(Number(req.body.promocion_precio)) || Math.abs(Number(req.body.promocion_precio)-promoReserva.precio_final)>0.005))throw promoError('El precio de la promo cambió. Volvé a elegirla para ver el precio actualizado.');
      await promoDisponibilidad(slugClean,fecha,hora,promoReserva,configReserva,empleadoReserva,servicio_id);
      if(promoReserva){
        const incluidos=new Set(promoReserva.extras.map(e=>e.id));
        extrasResueltos=extrasResueltos.filter(e=>!incluidos.has(e.id));
        montoExtras=extrasResueltos.reduce((sum,e)=>sum+Number(e.precio || 0),0)+promoReserva.montoExtras;
        extrasResueltos=[...promoReserva.extras,...extrasResueltos];
        precioCobrado=promoReserva.precioServicio;servicioNombre=promoReserva.nombre;
        capacidad=promoReserva.capacidad;
      }
    }catch(e){if(e.promoValidacion)return res.status(400).json({success:false,error:e.message});throw e;}

    // El trigger compartido verifica el cupo dentro de la transacción.


    const { data: turno, error: turnoError } = await supabase.from("turnos").insert([{
      slug:            slugClean,
      nombre:          name.trim(),
      telefono:        phoneClean,
      apellido:        apellido?.trim().slice(0, 80) || null,
      email:           emailClean || null,
      fecha,
      hora,
      servicio_id:     servicio_id || null,
      servicio_nombre: servicioNombre,
      equipo_id:       equipoIdValido,
      equipo_nombre:   equipoNombre,
      ...(promoReserva ? {promocion:promoReserva,duracion_reservada:promoReserva.duracion} : {}),
      precio_cobrado:  precioCobrado + montoExtras,
      extras:          extrasResueltos,
      monto_extras:    montoExtras,
      monto_pagado:    0,
      estado:          "confirmado",
      consumidor_id: await consumidorReserva(req),
      tc_elegible: true,
      metodo_pago:     "none",
      pago_estado:     "sin_pago",
    }]).select().single();
    if(isBookingCapacityConflict(turnoError))return res.status(409).json({success:false,error:"Ese horario ya fue reservado. Elegí otro."});
    if (turnoError) throw turnoError;

    // FIX BUG: era "jsenviarMailTurno" (typo, función inexistente),
    // por eso toda reserva sin pago tiraba 500 después de crear el
    // turno en la DB. Corregido a "enviarMailTurno".
    enviarMailTurno({
  adminEmail:    user.email,
  emailCliente:  emailClean || "",
  nombreCliente: name.trim(),
  fechaHora:     `${fecha} ${hora}`,
  slug:          slugClean,
  servicio:      servicioNombre || "",
  profesional:   equipoNombre || "",
  precioTotal:   precioCobrado + montoExtras,   // ← antes faltaba montoExtras
  montoOnline:   0,
  metodoPago:    user.metodo_pago || "none",
  extras:        extrasResueltos,               // ← nuevo
  reprogramarUrl: armarReprogramarUrl(turno.id, turno.gestion_token, slugClean),
});

    enviarWhatsapp(phoneClean, WHATSAPP_TEMPLATES.TURNO_NUEVO, [
      name.trim(), user.business_name || slugClean, fecha, hora.slice(0, 5), servicioNombre || "turno",
    ]).catch((e) => console.error("Error WhatsApp turno nuevo:", e.message));

    crearNotificacion({
      slug: slugClean,
      tipo: "turno_nuevo",
      titulo: "Nuevo turno reservado",
      mensaje: `${name.trim()} reservó ${servicioNombre ? servicioNombre + " " : ""}para el ${fecha} a las ${hora}hs.`,
      data: { turno_id: turno.id, fecha, hora },
    });

    invalidateCache(slugClean);

    const comprobanteUrl = receiptAccess.url(SUCCESS_URL, { slug: slugClean, turnoId: turno.id });
    res.json({ success: true, turno_id: turno.id, comprobante_url: comprobanteUrl, message: "Turno creado con éxito." });
  } catch (e) {
    if (errorStockProductos(e)) return res.status(409).json({ success: false, error: e.message });
    console.error("Error en /turnos/reservar:", e.message);
    res.status(500).json({ success: false, error: "No se pudo crear el turno." });
  }
});

// ══════════════════════════════════════════════════════════════
// TURNOS — RESERVA MANUAL (transferencia / efectivo)
// POST /turnos/reservar-manual
// Siempre queda estado = "pendiente" hasta que el vendedor la
// apruebe o rechace desde el panel.
// ══════════════════════════════════════════════════════════════
app.post("/turnos/reservar-manual", limiterBooking, (req, res, next) => {
  upload.single("comprobante")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    if (req.body?.browse_offer_id) return res.status(409).json({ success: false, error: "Las Turnits Offers se confirman con pago completo desde la agenda." });
    const { name, apellido, phone, email, fecha, hora, slug, servicio_id, metodo_pago, equipo_id } = req.body;
    let extraIds = [];
    try { extraIds = JSON.parse(req.body.extra_ids || "[]"); } catch { extraIds = []; }
    const slugClean = cleanSlug(slug || "");

    if (!name || !phone || !fecha || !hora || !slugClean || !metodo_pago) {
      return res.status(400).json({ success: false, error: "Faltan datos requeridos." });
    }
    if (!["transferencia", "efectivo"].includes(metodo_pago)) {
      return res.status(400).json({ success: false, error: "Método de pago inválido." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return res.status(400).json({ success: false, error: "Formato de fecha inválido." });
    if (name.trim().length < 2 || name.trim().length > 80) return res.status(400).json({ success: false, error: "Nombre inválido." });

    const phoneClean = cleanPhone(phone.toString());
    if (!validatePhone(phoneClean)) return res.status(400).json({ success: false, error: "Teléfono inválido (7-15 dígitos)." });
    if (email && !validateEmail(email)) return res.status(400).json({ success: false, error: "Email inválido." });

    if (metodo_pago === "transferencia" && !req.file) {
      return res.status(400).json({ success: false, error: "Adjuntá el comprobante de la transferencia." });
    }

    {
      const mode = await supabase.from("usuarios").select("*").eq("slug", slugClean).maybeSingle();
      if (mode.error) throw mode.error;
      if (mode.data?.modo_agenda === "presupuesto") return res.status(409).json({ success: false, error: "Este negocio coordina las reservas mediante presupuesto por chat." });
    }

    const { data: user, error: userError } = await supabase.from("usuarios").select("*").eq("slug", slugClean).maybeSingle();
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    if (!isActivo(user.activo)) return res.status(404).json({ success: false, error: "Negocio no disponible." });
    let empleadoReserva = null;
    if (equipo_id && UUID_REGEX.test(equipo_id)) {
      const { data: miembro, error: miembroError } = await supabase.from("equipo")
        .select("id, nombre, apellido, es_dueño, activo, sucursal_id, sucursales_ids, horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos, mp_access_token, mp_refresh_token, mp_token_expires_at, mp_public_key, puede_configurar_horarios, puede_recibir_pagos_personales")
        .eq("id", equipo_id).eq("slug", slugClean).eq("activo", true).maybeSingle();
      if (miembroError) throw miembroError;
      if (!miembro) return res.status(400).json({ success: false, error: "Profesional inválido." });
      empleadoReserva = miembro;
    }
    const sedeReserva = sedeDelDia(empleadoReserva, fecha);
    if ((req.body?.sucursal_id && req.body.sucursal_id !== sedeReserva) || !(await sucursalesApp.sedesActivas(slugClean, user)).has(sedeReserva))
      return res.status(409).json({ success: false, error: "El profesional no atiende en esa sucursal para la fecha elegida." });
    const configReserva = configNegocioParaEquipo(user, empleadoReserva);
    if (!horaDentroDeIntervalos(configReserva.horarios, configReserva.excepciones, fecha, hora))
      return res.status(400).json({ success: false, error: "Ese horario ya no está disponible para este profesional." });
    if (!cumpleAnticipacionReserva(fecha, hora, configReserva.anticipacion_minutos)) {
      return res.status(400).json({ success: false, codigo: "anticipacion_minima", error: "Este turno debe reservarse con más anticipación. Elegí otro horario." });
    }

    const diasRestantes  = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estaSuspendido = user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0);
    if (estaSuspendido) return res.status(403).json({ success: false, error: "Este servicio está pausado temporalmente." });

    // Los medios directos pertenecen a Básico/Premium activos.
    if (!mediosOfflinePermitidos(user)) {
      return res.status(403).json({ success: false, error: "Este negocio no ofrece este método de pago." });
    }
    if(configReserva.agenda_sin_pagos)return res.json({isFree:true,agenda_sin_pagos:true});
    if (metodo_pago === "transferencia" && !configReserva.acepta_transferencia) {
      return res.status(403).json({ success: false, error: "Este negocio no acepta pagos por transferencia." });
    }
    if (metodo_pago === "efectivo" && !configReserva.acepta_efectivo) {
      return res.status(403).json({ success: false, error: "Este negocio no acepta pagos en efectivo." });
    }

    const estadoComisiones = await validarReservasPorComisiones(slugClean);
    if (!estadoComisiones.permitido) {
      return res.status(403).json({ success: false, error: estadoComisiones.codigo, message: "La agenda está pausada por un saldo pendiente de Turnits. El negocio puede regularizarlo desde Comisiones y deudas." });
    }

    const emailClean = email?.trim().toLowerCase();
    const hoy = promoHoyArgentina();
    const pendientes = () => supabase.from("turnos").select("id").eq("slug", slugClean)
      .eq("estado", "pendiente").gte("fecha", hoy).limit(1);
    const [pendienteTel, pendienteMail] = await Promise.all([
      pendientes().eq("telefono", phoneClean),
      emailClean ? pendientes().eq("email", emailClean) : { data: [] },
    ]);
    if (pendienteTel.error || pendienteMail.error) throw pendienteTel.error || pendienteMail.error;
    if (pendienteTel.data.length || pendienteMail.data.length) {
      return res.status(409).json({ success: false, error: "Ya tenés un turno pendiente de aprobación en este negocio." });
    }


    let capacidad      = user.capacidad_por_turno || 1;
    let servicioNombre = null;
    let precioCobrado  = 0;
    if (servicio_id) {
      const { data: srvBase, error: srvError } = await supabase.from("servicios").select("id, slug, nombre, descripcion, capacidad, precio, orden").eq("id", servicio_id).eq("slug", slugClean).maybeSingle();
      if (srvError) throw srvError;
      const srv = await aplicarVarianteServicio(slugClean, servicio_id, empleadoReserva?.id, srvBase);
      if (srv) { servicioNombre = srv.nombre; capacidad = srv.capacidad || capacidad; precioCobrado = Number(srv.precio || 0); }
    }

    const equipoIdValido = empleadoReserva?.id || null;
    const equipoNombre = empleadoReserva ? `${empleadoReserva.nombre}${empleadoReserva.apellido ? " " + empleadoReserva.apellido : ""}` : null;
    
    let { extras: extrasResueltos, montoExtras } = await resolverExtras(slugClean, servicio_id || null, extraIds, req.body.extra_cantidades, equipo_id || null);
    let promoReserva=null;
    try {
      promoReserva=await resolverPromoBooking(slugClean,req.body.promocion_id,servicio_id,fecha,empleadoReserva?.id,{phone:phoneClean,email:emailClean,time:hora});
      if(promoReserva && (!Number.isFinite(Number(req.body.promocion_precio)) || Math.abs(Number(req.body.promocion_precio)-promoReserva.precio_final)>0.005))throw promoError('El precio de la promo cambió. Volvé a elegirla para ver el precio actualizado.');
      await promoDisponibilidad(slugClean,fecha,hora,promoReserva,configReserva,empleadoReserva,servicio_id);
      if(promoReserva){
        const incluidos=new Set(promoReserva.extras.map(e=>e.id));
        extrasResueltos=extrasResueltos.filter(e=>!incluidos.has(e.id));
        montoExtras=extrasResueltos.reduce((sum,e)=>sum+Number(e.precio || 0),0)+promoReserva.montoExtras;
        extrasResueltos=[...promoReserva.extras,...extrasResueltos];
        precioCobrado=promoReserva.precioServicio;servicioNombre=promoReserva.nombre;
        capacidad=promoReserva.capacidad;
      }
    }catch(e){if(e.promoValidacion)return res.status(400).json({success:false,error:e.message});throw e;}
    const baseComision = precioCobrado + montoExtras;
    const importeComisionTurnits = baseComision > 0 ? calcularComisionTurnits(baseComision, user.plan, user.estado_suscripcion) : 0;
    const validacionComisionReserva = await validarReservasPorComisiones(slugClean, importeComisionTurnits);
    if (!validacionComisionReserva.permitido) {
      return res.status(403).json({
        success: false,
        error: validacionComisionReserva.codigo,
        message: validacionComisionReserva.codigo === "comision_vencida"
          ? "El negocio tiene un saldo de Turnits vencido y no puede recibir nuevas reservas."
          : "El negocio alcanzó el límite de saldo de Turnits y no puede recibir nuevas reservas.",
      });
    }

    // FIX-SEÑA: el tipo de cobro (seña vs. total) es una configuración del
    // negocio (user.metodo_pago / user.porcentaje_sena), NO algo que
    // mande el cliente en el body — se calcula acá igual que en
    // /api/create-preference, para que "cuánto hay que transferir" y
    // "cuánto queda pendiente" salgan siempre del mismo lugar y no se
    // puedan falsear desde el front. Efectivo no usa este concepto: se
    // paga siempre el total en persona.
    const tipoCobro = metodo_pago === "transferencia" && (configReserva.metodo_pago === "sena" || configReserva.metodo_pago === "total")
      ? configReserva.metodo_pago
      : null;
    const porcSenaTransferencia = configReserva.porcentaje_sena || 30;

    // El trigger compartido verifica el cupo dentro de la transacción.


    let comprobantePath = null;
    if (metodo_pago === "transferencia") {
      const ext = req.file.mimetype === "image/png" ? "png" : req.file.mimetype === "image/webp" ? "webp" : "jpg";
      comprobantePath = `${slugClean}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("comprobantes")
        .upload(comprobantePath, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
      if (upErr) throw upErr;
    }

    const { data: turno, error: turnoError } = await supabase.from("turnos").insert([{
      slug: slugClean, nombre: name.trim(), apellido: apellido?.trim().slice(0, 80) || null,
      telefono: phoneClean, email: emailClean || null, fecha, hora,
      servicio_id: servicio_id || null, servicio_nombre: servicioNombre,
      equipo_id: equipoIdValido, equipo_nombre: equipoNombre,
      ...(promoReserva ? {promocion:promoReserva,duracion_reservada:promoReserva.duracion} : {}),
      precio_cobrado: precioCobrado + montoExtras,
      extras: extrasResueltos,
      monto_extras: montoExtras,
      monto_pagado: 0,
      tipo_cobro: tipoCobro,
      porcentaje_sena: tipoCobro === "sena" ? porcSenaTransferencia : null,
      estado: "pendiente", metodo_pago,
      consumidor_id: await consumidorReserva(req),
      tc_elegible: true,
      // Tanto efectivo como transferencia requieren aprobación del profesional.
      pago_estado: "pendiente",
      comprobante_path: comprobantePath,
    }]).select().single();
    if(isBookingCapacityConflict(turnoError)){
      if(comprobantePath)await supabase.storage.from("comprobantes").remove([comprobantePath]).catch(()=>{});
      return res.status(409).json({success:false,error:"Ese horario ya fue reservado. Elegí otro."});
    }
    if (turnoError) throw turnoError;

    if (importeComisionTurnits > 0) {
      const { error: comisionError } = await supabase.from("turnits_comisiones").insert([{
        slug: slugClean,
        turno_id: turno.id,
        telefono_negocio: user.telefono || null,
        nombre_negocio: user.business_name || slugClean,
        fecha_turno: fecha,
        servicio: servicioNombre || "Turno",
        metodo_pago,
        base_calculo: precioCobrado + montoExtras,
        tasa: configComisionPlan(user.plan, user.estado_suscripcion).tasa,
        importe: importeComisionTurnits,
        periodo: periodoArgentina(),
      }]);
      if (comisionError) {
        await supabase.from("turnos").delete().eq("id", turno.id).eq("slug", slugClean);
        throw comisionError;
      }
    }

    if (emailEnabled) {
  sendNotificationEmail({
    action:      "turnoPendienteAprobacion",
    adminEmail:  user.email,
    nombreCliente: name.trim(),
    fechaHora:   `${fecha} ${hora}`,
    slug:        slugClean,
    servicio:    servicioNombre || "",
    profesional: equipoNombre || "",
    metodoPago:  metodo_pago,
    tipoCobro:   tipoCobro,
    montoEsperado: tipoCobro === "sena"
    ? Math.round((precioCobrado + montoExtras) * porcSenaTransferencia / 100)
    : (precioCobrado + montoExtras),
    precioTotal: precioCobrado + montoExtras,
    extras:      extrasResueltos,
    panelUrl:    `${PANEL_URL}/${slugClean}`,
  }).catch((e) => console.error("Error mail turno pendiente:", e.message));
}

    crearNotificacion({
      slug: slugClean,
      tipo: "turno_pendiente",
      titulo: `Nuevo turno pendiente (${metodo_pago})`,
      mensaje: `${name.trim()} reservó ${servicioNombre ? servicioNombre + " " : ""}para el ${fecha} a las ${hora}hs y espera tu aprobación (${metodo_pago}).`,
      data: { turno_id: turno.id, fecha, hora, metodo_pago },
    });

    invalidateCache(slugClean);

    res.status(201).json({
      success: true,
      turno_id: turno.id,
      comprobante_url: receiptAccess.url(PENDIENTE_URL, { slug: slugClean, turnoId: turno.id }),
      estado: "pendiente",
      message: "Tu reserva quedó pendiente de aprobación. Te avisamos apenas el negocio la confirme.",
    });
  } catch (e) {
    if (errorStockProductos(e)) return res.status(409).json({ success: false, error: e.message });
    console.error("Error en /turnos/reservar-manual:", e.message);
    res.status(500).json({ success: false, error: "No se pudo crear la reserva." });
  }
});

// ══════════════════════════════════════════════════════════════
// TURNOS — COMPROBANTE PÚBLICO
// GET /turnos/publico/:id
// ══════════════════════════════════════════════════════════════
app.get("/turnos/publico/:id", receiptAccess.handler());
app.post("/turnos/publico/:id/resena", limiterBooking, receiptAccess.handler());
app.get("/turnos/by-payment", receiptAccess.handler(true));

app.get("/admin/horarios-liberados/:slug", requireAuth, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const slug = cleanSlug(req.params.slug);
    const ahora = Date.now();
    const hoy = promoHoyArgentina();
    const ventanaReprogramacion = 60 * 60_000;
    const [cancelados, reprogramados] = await Promise.all([
      branchPanel.from(req, "turnos")
        .select("id,fecha,hora,servicio_id,equipo_id,sucursal_id,liberado_at").eq("slug", slug).eq("estado", "cancelado")
        .not("liberado_at", "is", null).not("servicio_id", "is", null).gte("fecha", hoy)
        .order("fecha").order("hora").order("liberado_at", { ascending: false }),
      branchPanel.from(req, "reprogramaciones")
        .select("id,fecha_actual,hora_actual,fecha_propuesta,hora_propuesta,resuelto_at,turnos!inner(servicio_id,equipo_id,sucursal_id)")
        .eq("slug", slug).eq("estado", "aprobada").gte("fecha_actual", hoy)
        .gte("resuelto_at", new Date(ahora - ventanaReprogramacion - 60_000).toISOString())
        .order("fecha_actual").order("hora_actual").order("resuelto_at", { ascending: false }),
    ]);
    if (cancelados.error || reprogramados.error) throw cancelados.error || reprogramados.error;
    const turnos = [...(cancelados.data || []), ...(reprogramados.data || []).flatMap(cambio => {
      const anterior = fechaHoraArgentinaEnMinutos(cambio.fecha_actual, cambio.hora_actual);
      const nuevo = fechaHoraArgentinaEnMinutos(cambio.fecha_propuesta, cambio.hora_propuesta);
      if (!(nuevo > anterior) || !cambio.turnos?.servicio_id) return [];
      return [{ ...cambio.turnos, id: cambio.id, fecha: cambio.fecha_actual, hora: cambio.hora_actual,
        liberado_at: cambio.resuelto_at, reprogramado: true }];
    })].sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora).slice(0, 5).localeCompare(String(b.hora).slice(0, 5)) ||
      Date.parse(b.liberado_at) - Date.parse(a.liberado_at));
    if (!turnos.length) return res.json({ success: true, horario: null });
    const { data: user, error } = await supabase.from("usuarios").select("*").eq("slug", slug).maybeSingle();
    if (error) throw error;
    if (!user || !isActivo(user.activo) || user.modo_agenda === "presupuesto" || user.estado_suscripcion === "suspendido" ||
        (user.fecha_vencimiento && diasHastaVencer(user.fecha_vencimiento) <= 0) || await agendaPausadaPorComisiones(slug, user.plan)) {
      return res.json({ success: true, horario: null });
    }
    for (const turno of turnos || []) {
      const hora = String(turno.hora).slice(0,5);
      const inicio = Date.parse(turno.fecha + "T" + hora + ":00-03:00");
      if (inicio <= ahora) continue;
      const equipo = supabase.from("equipo").select("*").eq("slug", slug).eq("activo", true);
      const [profesional, catalogo] = await Promise.all([
        (turno.equipo_id ? equipo.eq("id", turno.equipo_id) : equipo.eq("es_dueño", true)).maybeSingle(),
        supabase.from("servicios").select("id,nombre,activo,owner_equipo_id,duracion,capacidad,precio").eq("slug", slug).eq("id", turno.servicio_id).maybeSingle(),
      ]);
      if (profesional.error || catalogo.error) throw profesional.error || catalogo.error;
      const miembro = profesional.data, servicio = catalogo.data;
      if (!miembro || !servicio || !isActivo(servicio.activo) || (servicio.owner_equipo_id && servicio.owner_equipo_id !== miembro.id) ||
          (turno.sucursal_id || null) !== (miembro.sucursal_id || null)) continue;
      const config = configNegocioParaEquipo(user, miembro);
      // Public booking accepts the final eligible minute in its entirety.
      const cierre = inicio - anticipacionEfectiva(config.anticipacion_minutos) * 60_000;
      const vence = cierre + 60_000;
      if (vence <= ahora || !cumpleAnticipacionReserva(turno.fecha, hora, config.anticipacion_minutos)) continue;
      if (turno.reprogramado && Date.parse(turno.liberado_at) < cierre - ventanaReprogramacion) continue;
      const { data: vinculo, error: linkError } = await supabase.from("servicio_equipo").select("id,precio_override")
        .eq("servicio_id", servicio.id).eq("equipo_id", miembro.id).maybeSingle();
      if (linkError) throw linkError;
      if (!vinculo) continue;
      const duracion = Number(servicio.duracion || user.duracion_turno || 30);
      const capacidad = Number(servicio.capacidad || user.capacidad_por_turno || 1);
      const minutos = Number(hora.slice(0,2)) * 60 + Number(hora.slice(3,5));
      const intervalos = obtenerIntervalosDia(config.horarios, config.excepciones, turno.fecha) || [];
      if (!intervalos.some(([desde, hasta]) => minutos >= desde && minutos + duracion <= hasta && (minutos - desde) % duracion === 0)) continue;
      try {
        await sucursalesApp.validarEquipoReserva(slug, miembro.id);
        await promoDisponibilidad(slug, turno.fecha, hora, { duracion, capacidad }, config, miembro, servicio.id);
      } catch (error) {
        if (error.promoValidacion || error instanceof Error && /no est[aá] disponible/.test(error.message)) continue;
        throw error;
      }
      let oferta_id = null;
      if (!req.sucursalAdmin && offersAllowed(user.plan) && !config.agenda_sin_pagos && config.mp_access_token) {
        const { data: ofertas, error: ofertasError } = await supabase.from("turnits_offers")
          .select("id,franjas,precio_minimo").eq("slug", slug).eq("servicio_id", servicio.id)
          .eq("equipo_id", miembro.id).eq("activo", true).order("updated_at", { ascending: false }).order("id");
        if (ofertasError) console.error("Ofertas para horario liberado:", ofertasError.code || ofertasError.name);
        const precio = Number(vinculo.precio_override ?? servicio.precio);
        oferta_id = ofertas?.find(oferta => Number(oferta.precio_minimo) > 0 && Number(oferta.precio_minimo) < precio &&
          offerWindowAllowed(oferta.franjas, turno.fecha, hora, duracion))?.id ?? null;
      }
      return res.json({ success: true, ahora, horario: {
        id: turno.id, fecha: turno.fecha, hora, duracion, servicio_id: servicio.id, servicio: servicio.nombre,
        equipo_id: miembro.id, profesional: turno.equipo_id ? [miembro.nombre, miembro.apellido].filter(Boolean).join(" ") : null,
        sucursal_id: turno.sucursal_id, liberado_at: turno.liberado_at, vence_at: new Date(vence).toISOString(),
        oferta_id, oferta_cierre_at: oferta_id ? new Date(cierre).toISOString() : null,
      } });
    }
    res.json({ success: true, horario: null });
  } catch (error) {
    console.error("Horarios liberados:", error.code || error.name);
    res.status(500).json({ success: false, error: "No pudimos consultar los horarios liberados." });
  }
});

app.get("/admin/turnos-pendientes/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data, error } = await branchPanel.from(req, "turnos")
      .select("id, nombre, apellido, telefono, email, fecha, hora, servicio_id, servicio_nombre, precio_cobrado, metodo_pago, pago_estado, comprobante_path, created_at")
      .eq("slug", slug).eq("estado", "pendiente").in("metodo_pago", ["transferencia", "efectivo"])
      .order("fecha", { ascending: true }).order("hora", { ascending: true });
    if (error) throw error;

    const turnos = (data || []).map((t) => ({ ...t, tiene_comprobante: !!t.comprobante_path }));
    res.json({ success: true, turnos_pendientes: turnos });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener los turnos pendientes." });
  }
});

// Signed URL de corta duración — el comprobante NUNCA se sirve como
// URL pública porque puede tener CBU/alias/nombre del titular.
// GET /admin/turnos/:id/comprobante
app.get("/admin/turnos/:id/comprobante", requireAuth, async (req, res) => {
  try {
    const slugClean = cleanSlug(req.query.slug || req.auth.slug);
    const { data: turno, error } = await branchPanel.from(req, "turnos")
      .select("comprobante_path").eq("id", req.params.id).eq("slug", slugClean).maybeSingle();
    if (error) throw error;
    if (!turno?.comprobante_path) return res.status(404).json({ success: false, error: "No hay comprobante para este turno." });

    const { data: signed, error: signError } = await supabase.storage
      .from("comprobantes").createSignedUrl(turno.comprobante_path, 60 * 10); // 10 minutos
    if (signError) throw signError;

    res.json({ success: true, url: signed.signedUrl });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo obtener el comprobante." });
  }
});

// PUT /admin/turnos/:slug/:id/asistencia
// Completa un turno, registra una ausencia o quita la marca de ausencia.
const mutacionCaja = handler => (req, res) => conBloqueoCaja(cleanSlug(req.auth?.slug || req.params.slug || req.body?.slug || ""), () => handler(req, res));

app.put("/admin/turnos/:slug/:id/asistencia", requireAuth, mutacionCaja(async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const id = String(req.params.id || "");
    if (!slug || slug !== cleanSlug(req.auth?.slug || "")) {
      return res.status(403).json({ success: false, error: "No tenés acceso a este negocio." });
    }
    if (empleadoLimitado(req) && !permisoGestionTurnosPropios(req)) {
      return res.status(403).json({ success: false, error: "El titular no habilitó la gestión de tus turnos." });
    }
    const { ausente, completado, cobro_final } = req.body || {};
    if (typeof ausente !== "boolean" || typeof completado !== "boolean" || (ausente && completado) || (cobro_final !== undefined && !ausente)) {
      return res.status(400).json({ success: false, error: "Indicá si el turno fue completo o ausente." });
    }
    const consultaTurno = limitarTurnoPropio(branchPanel.from(req, "turnos")
      .select("id, equipo_id, estado, fecha, hora, ausente, duracion_reservada, sucursal_id, precio_cobrado, monto_pagado, pago_estado, metodo_pago, ajuste_cobro, fecha_pago, servicio_id")
      .eq("id", id).eq("slug", slug), req);
    const { data: turno, error: turnoError } = await consultaTurno.maybeSingle();
    if (turnoError) throw turnoError;
    if (!turno) return res.status(404).json({ success: false, error: "Turno no encontrado." });
    if (!["confirmado", "completado", "no_asistio"].includes(turno.estado)) {
      return res.status(409).json({ success: false, error: "Solo podés actualizar la asistencia de un turno confirmado." });
    }
    const expected = req.body.turnoEsperado;
    if (!bookingSnapshotMatches(turno,expected))
      return res.status(409).json({ success: false, error: "El turno cambió. Volvé a buscarlo antes de confirmar." });
    const edad = edadTurno(turno.fecha, turno.hora);
    if (!Number.isFinite(edad) || edad < 0) return res.status(409).json({ error: "El turno todavía no empezó." });
    if (edad >= PLAZO_TURNO_MS) return res.status(409).json({ error: ERROR_PLAZO_TURNO });
    const estado = ausente ? "no_asistio" : completado ? "completado" : "confirmado";
    if (ausente && Number(turno.precio_cobrado) > 0 && cobro_final === undefined)
      return res.status(400).json({ error: "Indicá cuánto se cobró antes de marcar la ausencia." });
    const cambios = { estado, ausente };
    if (cobro_final !== undefined) {
      const resultado = await ajusteAnularTurno(turno, slug, cobro_final, req.sucursalAdmin?.id);
      if (resultado.error) return res.status(resultado.status).json({ error: resultado.error });
      cambios.ajuste_cobro = resultado.ajuste;
    } else if (completado && (turno.estado !== estado || turno.ausente)) {
      const ajuste = await ajusteCompletarTurno(turno, slug, req.sucursalAdmin?.id);
      if (ajuste) cambios.ajuste_cobro = ajuste;
    }
    const actualizar = preservarSucursalTurnoPropio(limitarTurnoPropio(branchPanel.from(req, "turnos").update(cambios).eq("id", id).eq("slug", slug)
      .eq("estado", turno.estado).eq("fecha", turno.fecha).eq("hora", turno.hora), req), req, turno);
    if (turno.ausente == null) actualizar.is("ausente", null); else actualizar.eq("ausente", turno.ausente);
    if (cambios.ajuste_cobro) compararCobroOriginal(actualizar, turno);
    if (expected != null) preserveBookingSnapshot(actualizar, turno);
    const { data: actualizado, error: updateError } = await actualizar.select("id,estado,ausente,fecha,hora,duracion_reservada,precio_cobrado,monto_pagado,pago_estado,metodo_pago,ajuste_cobro").maybeSingle();
    if (updateError) throw updateError;
    if (!actualizado) return res.status(409).json({ success: false, error: "El turno cambió mientras se actualizaba. Volvé a abrirlo." });
    invalidateCache(slug);
    res.json({ success: true, turno: actualizado, cobro: resumenCobroTurno(actualizado) });
  } catch (e) {
    console.error("Error en PUT /admin/turnos/:slug/:id/asistencia:", e.message);
    res.status(500).json({ success: false, error: "No se pudo actualizar la asistencia." });
  }
}));

// ══════════════════════════════════════════════════════════════
// TURNOS — ACTUALIZAR ESTADO (admin)
// PUT /turnos/:id
// ══════════════════════════════════════════════════════════════
app.put("/turnos/:id", requireAuth, mutacionCaja(async (req, res) => {
  try {
    const { id }    = req.params;
    const slugClean = cleanSlug(req.body?.slug || req.auth?.slug || "");
    const { estado, notas, equipo_id, cobro_final } = req.body;
    if (empleadoLimitado(req) && (notas !== undefined || equipo_id !== undefined)) {
      return res.status(403).json({ success: false, error: "No podés cambiar el profesional ni las notas." });
    }

    // estado y notas siguen siendo opcionales entre sí, pero ahora también
    // se puede mandar solo equipo_id (asignar/reasignar profesional desde
    // la agenda, sin tocar el estado del turno).
    const ESTADOS_VALIDOS = ["confirmado", "pendiente", "cancelado", "completado", "no_asistio"];
    if (estado !== undefined && !ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({ success: false, error: `Estado inválido. Debe ser uno de: ${ESTADOS_VALIDOS.join(", ")}` });
    }
    if (notas !== undefined && notas !== null && String(notas).length > 1000) {
      return res.status(400).json({ success: false, error: "Las notas son demasiado largas." });
    }
    if (estado === undefined && notas === undefined && equipo_id === undefined) {
      return res.status(400).json({ success: false, error: "No se recibió ningún cambio para aplicar." });
    }

    // Asignación de profesional: equipo_id debe pertenecer al mismo negocio
    // y estar activo. Mandar equipo_id null/"" desasigna (turno sin profesional).
    let equipoAsignado; // undefined = no tocar este campo
    if (equipo_id !== undefined) {
      if (equipo_id === null || equipo_id === "") {
        equipoAsignado = { id: null, nombre: null };
      } else if (UUID_REGEX.test(equipo_id)) {
        const { data: prof } = await branchPanel.from(req, "equipo")
          .select("id, nombre, apellido")
          .eq("id", equipo_id).eq("slug", slugClean).eq("activo", true).maybeSingle();
        if (!prof) {
          return res.status(400).json({ success: false, error: "Profesional inválido." });
        }
        equipoAsignado = { id: prof.id, nombre: `${prof.nombre}${prof.apellido ? " " + prof.apellido : ""}` };
      } else {
        return res.status(400).json({ success: false, error: "Profesional inválido." });
      }
    }

  const consultaExistente = limitarTurnoPropio(branchPanel.from(req, "turnos")
  .select("id, slug, equipo_id, estado, fecha, hora, nombre, apellido, email, telefono, servicio_nombre, equipo_nombre, metodo_pago, pago_estado, precio_cobrado, tipo_cobro, porcentaje_sena, extras, gestion_token, monto_pagado, ajuste_cobro, sucursal_id, ausente, duracion_reservada, servicio_id, fecha_pago")
  .eq("id", id).eq("slug", slugClean), req);
  const { data: turnoExistente, error: fetchError } = await consultaExistente.maybeSingle();

    if (fetchError) throw fetchError;
    if (!turnoExistente) return res.status(404).json({ success: false, error: "Turno no encontrado." });

    // Keep the legacy pending approval and allow authorized employees
    // to cancel only their own existing confirmed/attended appointments.
    if (!accionTurnoPropioPermitida(req, turnoExistente, { estado, notas, equipo_id, cobro_final })) {
      return res.status(403).json({ success: false, error: "No tenés permiso para este cambio en el turno." });
    }

    const expected = req.body.turnoEsperado;
    if (!bookingSnapshotMatches(turnoExistente,expected))
      return res.status(409).json({ success: false, error: "El turno cambió. Volvé a buscarlo antes de confirmar." });
    const cambiaAsistenciaOCancela = estado === "cancelado" || estado === "no_asistio";
    if (cambiaAsistenciaOCancela) {
      const edad = edadTurno(turnoExistente.fecha, turnoExistente.hora);
      if (!Number.isFinite(edad)) return res.status(409).json({ success: false, error: "No pudimos verificar el horario del turno." });
      if (edad >= PLAZO_TURNO_MS) return res.status(409).json({ success: false, error: ERROR_PLAZO_TURNO });
      if (estado === "no_asistio" && edad < 0) return res.status(409).json({ success: false, error: "El turno todavía no empezó." });
    }

    // Aprobación de un turno manual (transferencia/efectivo) pendiente
    const esAprobacionManual =
      estado === "confirmado" &&
      turnoExistente.estado === "pendiente" &&
      ["transferencia", "efectivo"].includes(turnoExistente.metodo_pago);

    let comisionManualNueva = 0;
    let usuarioComision = null;
    let comisionExistenteManual = null;
    if (esAprobacionManual) {
      const { data: negocioComision, error: negocioComisionError } = await supabase.from("usuarios")
        .select("plan, estado_suscripcion, telefono, business_name").eq("slug", slugClean).maybeSingle();
      if (negocioComisionError) throw negocioComisionError;
      usuarioComision = negocioComision;
      if (negocioComision && planCobraComision(negocioComision.plan, negocioComision.estado_suscripcion)) {
        const { data: comision, error: comisionLookupError } = await supabase.from("turnits_comisiones")
          .select("id, estado").eq("turno_id", turnoExistente.id).maybeSingle();
        if (comisionLookupError) throw comisionLookupError;
        comisionExistenteManual = comision;
        // En reservas nuevas el saldo ya se genera al agendar. Este fallback
        // completa reservas anteriores al cambio o reactivadas tras anularse.
        if (!comision || comision.estado === "anulada") {
          comisionManualNueva = 0; // Sin cargos por aprobación manual.
          const validacionComision = await validarReservasPorComisiones(slugClean, comisionManualNueva);
          if (!validacionComision.permitido) {
            return res.status(403).json({
              success: false,
              error: validacionComision.codigo,
              message: validacionComision.codigo === "comision_vencida"
                ? "No se puede confirmar el turno porque hay un saldo de Turnits vencido. Pagalo desde Comisiones y deudas."
                : "Este turno supera el límite de saldo de Turnits. Pagá lo acumulado desde Comisiones y deudas para seguir confirmando reservas.",
            });
          }
        }
      }
    }

    const updateData = {};
    if (estado !== undefined) updateData.estado = estado;
    if (estado === "no_asistio") updateData.ausente = true;
    else if (["confirmado", "completado"].includes(estado) && turnoExistente.ausente) updateData.ausente = false;
    if (cambiaAsistenciaOCancela && ["confirmado", "completado", "no_asistio"].includes(turnoExistente.estado) &&
        Number(turnoExistente.precio_cobrado) > 0 && cobro_final === undefined && estado !== turnoExistente.estado)
      return res.status(400).json({ error: "Indicá cuánto se cobró antes de cambiar la asistencia o cancelar." });
    if (cobro_final !== undefined) {
      if (!cambiaAsistenciaOCancela || (empleadoLimitado(req) && !permisoGestionTurnosPropios(req))
          || !["confirmado", "completado", "no_asistio"].includes(turnoExistente.estado)) {
        return res.status(400).json({ error: "No corresponde ajustar el pago de este turno." });
      }
      const resultado = await ajusteAnularTurno(turnoExistente, slugClean, cobro_final, req.sucursalAdmin?.id);
      if (resultado.error) return res.status(resultado.status).json({ error: resultado.error });
      updateData.ajuste_cobro = resultado.ajuste;
    } else if (estado === "completado" && (estado !== turnoExistente.estado || turnoExistente.ausente)) {
      const ajuste = await ajusteCompletarTurno(turnoExistente, slugClean, req.sucursalAdmin?.id);
      if (ajuste) updateData.ajuste_cobro = ajuste;
    }
    if (empleadoLimitado(req) && turnoExistente.estado === "pendiente" && estado === "cancelado" && turnoExistente.pago_estado !== "aprobado") updateData.pago_estado = "rechazado";
    if (notas !== undefined) updateData.notas = notas;
    if (equipoAsignado !== undefined) {
      updateData.equipo_id     = equipoAsignado.id;
      updateData.equipo_nombre = equipoAsignado.nombre;
    }

    // FIX-SEÑA: antes se marcaba monto_pagado = precio_cobrado siempre,
    // como si toda aprobación manual (transferencia/efectivo) implicara
    // "pagó el total". Si el turno se creó como seña (tipo_cobro='sena',
    // guardado en /turnos/reservar-manual), lo que se aprueba es SOLO el
    // monto de la seña; el resto queda pendiente y así lo va a reflejar
    // el comprobante del cliente y el panel (comparando monto_pagado
    // contra precio_cobrado), igual que ya funciona para Mercado Pago.
    const precioTotalTurno = turnoExistente.precio_cobrado || 0;
    const montoAprobado = turnoExistente.tipo_cobro === "sena"
      ? Math.round(precioTotalTurno * (turnoExistente.porcentaje_sena || 30) / 100)
      : precioTotalTurno;

    if (esAprobacionManual) {
      if (Number(montoAprobado) > 0 && !await cajaAdmiteCobro(supabase, { slug: slugClean, fecha: fechaArgentinaISO(), alcance: req.sucursalAdmin?.id, turno: turnoExistente })) {
        return res.status(409).json({ success: false, error: "La caja de hoy está cerrada. No podés registrar ese cobro." });
      }
      updateData.pago_estado  = "aprobado";
      updateData.monto_pagado = montoAprobado;
      updateData.fecha_pago   = new Date().toISOString();
    }

    const actualizar = branchPanel.from(req, "turnos").update(updateData).eq("id", id).eq("slug", slugClean);
    if (empleadoLimitado(req)) {
      // Ownership, branch and observed appointment/payment state must remain
      // true at the atomic write even if the owner reassigns it concurrently.
      preservarSucursalTurnoPropio(limitarTurnoPropio(actualizar, req), req, turnoExistente)
        .eq("estado", turnoExistente.estado).eq("fecha", turnoExistente.fecha).eq("hora", turnoExistente.hora);
      if (turnoExistente.ausente == null) actualizar.is("ausente", null);
      else actualizar.eq("ausente", turnoExistente.ausente);
      compararCobroOriginal(actualizar, turnoExistente);
    }
    if (cambiaAsistenciaOCancela) actualizar.eq("fecha", turnoExistente.fecha).eq("hora", turnoExistente.hora).eq("estado", turnoExistente.estado);
    if (updateData.ajuste_cobro) {
      if (cobro_final !== undefined) {
        if (turnoExistente.ausente == null) actualizar.is("ausente", null);
        else actualizar.eq("ausente", turnoExistente.ausente);
      }
      if (!cambiaAsistenciaOCancela) actualizar.eq("fecha", turnoExistente.fecha).eq("hora", turnoExistente.hora).eq("estado", turnoExistente.estado);
      compararCobroOriginal(actualizar, turnoExistente);
    }
    if (expected != null) preserveBookingSnapshot(actualizar, turnoExistente);
    const { data: turnoActualizado, error: updateError } = await actualizar.select().maybeSingle();
    if (updateError) throw updateError;
    if (!turnoActualizado) return res.status(409).json({ success: false, error: "El turno cambió. Actualizá la agenda y volvé a intentar." });

    if (esAprobacionManual && usuarioComision && planCobraComision(usuarioComision.plan, usuarioComision.estado_suscripcion) && comisionManualNueva > 0) {
      const datosComision = {
        slug: slugClean,
        turno_id: turnoExistente.id,
        telefono_negocio: usuarioComision.telefono || null,
        nombre_negocio: usuarioComision.business_name || slugClean,
        fecha_turno: turnoExistente.fecha,
        servicio: turnoExistente.servicio_nombre || "Turno",
        metodo_pago: turnoExistente.metodo_pago,
        base_calculo: Number(turnoExistente.precio_cobrado || 0),
        tasa: configComisionPlan(usuarioComision.plan, usuarioComision.estado_suscripcion).tasa,
        importe: comisionManualNueva,
        periodo: periodoArgentina(),
      };
      let comisionError = null;
      if (comisionExistenteManual?.estado === "anulada") {
        const { error } = await supabase.from("turnits_comisiones").update({
          ...datosComision, estado: "pendiente", annulled_at: null, paid_at: null, cobro_id: null,
        }).eq("id", comisionExistenteManual.id);
        comisionError = error;
      } else if (!comisionExistenteManual) {
        const { error } = await supabase.from("turnits_comisiones").insert([datosComision]);
        comisionError = error;
      }
      if (comisionError) {
        // No dejar la reserva confirmada sin su cargo asociado.
        await branchPanel.from(req, "turnos").update({ estado: "pendiente", pago_estado: turnoExistente.pago_estado }).eq("id", id).eq("slug", slugClean);
        throw comisionError;
      }
    }

    // La comisión de Turnits se genera al AGENDAR el turno y se mantiene
    // aunque después se cancele, no asista o se rechace: ya no se anula.

    const ESTADOS_OCUPAN = ["confirmado", "pendiente"];
    const liberaCupo = estado !== undefined && ESTADOS_OCUPAN.includes(turnoExistente.estado) && !ESTADOS_OCUPAN.includes(estado);
    if (liberaCupo) {
      notificarListaEspera(slugClean, turnoExistente.fecha).catch((e) => console.error("Error notificando lista de espera:", e.message));
    }

    if (estado === "cancelado" && turnoExistente.estado !== "cancelado") {
      crearNotificacion({
        slug: slugClean,
        tipo: "turno_cancelado",
        titulo: "Turno cancelado",
        mensaje: `Se canceló el turno de ${turnoExistente.nombre || "un cliente"} del ${turnoExistente.fecha} a las ${turnoExistente.hora?.slice(0, 5) || ""}hs.`,
        data: { turno_id: id, fecha: turnoExistente.fecha },
      });

      if (turnoExistente.telefono) {
        const { data: negocioCancel } = await supabase.from("usuarios").select("business_name").eq("slug", slugClean).maybeSingle();
        enviarWhatsapp(turnoExistente.telefono, WHATSAPP_TEMPLATES.TURNO_CANCELADO, [
          turnoExistente.nombre || "Cliente", negocioCancel?.business_name || slugClean,
          turnoExistente.fecha, turnoExistente.hora?.slice(0, 5) || "",
        ]).catch((e) => console.error("Error WhatsApp turno cancelado:", e.message));
      }
    }

    // Avisar al cliente que su turno (transferencia/efectivo) fue aprobado.
    if (esAprobacionManual) {
  if (turnoExistente.email && emailEnabled) {
    sendNotificationEmail({
      action:        "newAppointmentEmailCliente",
      nombreCliente: turnoExistente.nombre,
      fechaHora:     `${turnoExistente.fecha} ${turnoExistente.hora.slice(0, 5)}`,
      emailCliente:  turnoExistente.email,
      slug:          slugClean,
      servicio:      turnoExistente.servicio_nombre || "",
      profesional:   turnoExistente.equipo_nombre || "",
      precioTotal:   precioTotalTurno,
      montoOnline:   turnoExistente.metodo_pago === "transferencia" ? montoAprobado : 0,
      metodoPago:    turnoExistente.metodo_pago,
      tipoCobro:     turnoExistente.tipo_cobro || null,
      extras:        turnoExistente.extras || [],
      reprogramarUrl: armarReprogramarUrl(turnoExistente.id, turnoExistente.gestion_token, slugClean),
    }).catch((e) => console.error("Error mail aprobación turno:", e.message));
  }
  if (turnoExistente.telefono) {
    const { data: negocioAprob } = await supabase.from("usuarios").select("business_name").eq("slug", slugClean).maybeSingle();
    enviarWhatsapp(turnoExistente.telefono, WHATSAPP_TEMPLATES.TURNO_NUEVO, [
      turnoExistente.nombre || "Cliente", negocioAprob?.business_name || slugClean,
      turnoExistente.fecha, turnoExistente.hora?.slice(0, 5) || "", turnoExistente.servicio_nombre || "turno",
    ]).catch((e) => console.error("Error WhatsApp aprobación turno:", e.message));
  }
}

    invalidateCache(slugClean);
    const logCambio = [
      estado !== undefined ? `estado=${estado}` : null,
      equipoAsignado !== undefined ? `profesional=${equipoAsignado.nombre || "sin asignar"}` : null,
    ].filter(Boolean).join(", ");
    console.log(`✅ Turno ${id} → ${logCambio} (${slugClean})`);
    res.json({ success: true, turno: turnoActualizado, cobro: resumenCobroTurno(turnoActualizado) });
  } catch (e) {
    console.error("Error en PUT /turnos/:id:", e.message);
    res.status(500).json({ success: false, error: "No se pudo actualizar el turno." });
  }
}));

// ══════════════════════════════════════════════════════════════
// TURNOS — CARGA MANUAL (turnos acordados por fuera de la app)
// POST /admin/turnos/manual
// Body: { slug, nombre, fecha, hora, servicio_id? }
//
// Es para que el negocio anote en su agenda un turno que cerró por
// WhatsApp, en persona, por teléfono, etc. Solo lleva nombre, día,
// hora y servicio. Se guarda SIN teléfono ni email, y eso es a
// propósito: así no dispara mails/WhatsApp al cliente (no hay a
// quién avisar), el cron de recordatorios lo saltea (filtra
// telefono not null) y no se cuela en la sección de Clientes.
// Ocupa el horario como cualquier turno confirmado, así que el link
// público deja de ofrecer ese slot.
//
// Las reservas ingresadas por el negocio admiten superposición.
// ══════════════════════════════════════════════════════════════
registerManualCredits({
  app, supabase, requireAuth, limiterBooking, cleanSlug,
  paymentToken: MP_PLATFORM_TOKEN, apiUrl: API_URL, panelUrl: PANEL_URL,
});
if(process.env.APP_ENV!=="staging"){
  void verificarDestinatariosMP({fetchImpl:fetch,platformToken:MP_PLATFORM_TOKEN,subscriptionsToken:process.env.MP_SUBSCRIPTIONS_ACCESS_TOKEN})
    .then(result=>console.log("MP platform recipients:",JSON.stringify(result)))
    .catch(()=>console.warn("MP platform recipients: unavailable"));
}

app.post("/admin/turnos/manual", requireAuth, mutacionCaja(async (req, res) => {
  try {
    const { nombre, apellido, telefono, email, fecha, hora, servicio_id, extra_ids = [], extra_cantidades = {} } = req.body || {};
    const solicitud = req.body?.solicitud_id || crypto.randomUUID();
    if (req.body?.forzar !== undefined && typeof req.body.forzar !== "boolean")
      return res.status(400).json({ success:false,error:"Opción de cupo inválida." });
    const forzar = req.body?.forzar !== false; // preserve existing panel behavior; Otturn explicitly opts into strict capacity.
    if (typeof solicitud !== "string" || !UUID_REGEX.test(solicitud)) return res.status(400).json({ error: "Solicitud inválida." });
    let { equipo_id } = req.body || {};
    const slugClean = cleanSlug(req.body?.slug || req.auth?.slug || "");
    if (!slugClean) return res.status(400).json({ success: false, error: "Falta el negocio." });

    const nombreClean = typeof nombre === "string" ? nombre.trim() : "";
    const apellidoClean = typeof apellido === "string" ? apellido.trim().slice(0, 80) : "";
    if (!esFechaAgenda(fecha)) {
      return res.status(400).json({ success: false, error: "Fecha inválida." });
    }
    if (typeof hora !== "string" || !HORA_REGEX.test(hora)) {
      return res.status(400).json({ success: false, error: "Hora inválida." });
    }
    if (servicio_id && !UUID_REGEX.test(String(servicio_id))) {
      return res.status(400).json({ success: false, error: "Servicio inválido." });
    }

    const esPasado = Date.parse(fecha + "T" + hora + ":00-03:00") <= Date.now();

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("activo, duracion_turno, capacidad_por_turno, plan, estado_suscripcion, telefono, business_name, horarios, excepciones, agenda_sin_pagos, mp_access_token").eq("slug", slugClean).maybeSingle();
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    if (user.plan === "gratis" && !user.mp_access_token) return res.status(403).json({ success: false, error: "Conectá Mercado Pago para usar la agenda en Gratis." });

    const permiteCorreo = planTieneFuncionesPremium(user.plan);
    const telefonoClean = typeof telefono === "string" ? telefono.trim() : "";
    const emailClean = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!permiteCorreo && emailClean) {
      return res.status(403).json({ success: false, error: "El correo está disponible en Básico y Premium." });
    }
    if ((!permiteCorreo || nombreClean) && (nombreClean.length < 2 || nombreClean.length > 80)) {
      return res.status(400).json({ success: false, error: "Ingresá un nombre de 2 a 80 caracteres." });
    }
    if (telefonoClean && (telefonoClean.length > 30 || !/^\+?[\d ().-]+$/.test(telefonoClean) || !/^\d{7,15}$/.test(telefonoClean.replace(/\D/g, "")))) {
      return res.status(400).json({ success: false, error: "Ingresá un teléfono válido." });
    }
    if (emailClean && (emailClean.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean))) {
      return res.status(400).json({ success: false, error: "Ingresá un correo válido." });
    }

    let miembroManual = null;
    if (req.auth?.rol === "empleado" && !req.sucursalAdmin) {
      if (req.empleado?.slug !== slugClean || String(equipo_id || "") !== String(req.empleado.id)) {
        return res.status(403).json({ success: false, error: "Sólo podés agendar turnos para tu propio perfil." });
      }
      if (!req.empleado.puede_registrar_turnos_manuales) {
        return res.status(403).json({ success: false, error: "El titular no habilitó el registro de turnos manuales." });
      }
      miembroManual = req.empleado;
      equipo_id = miembroManual.id;
    } else if (equipo_id) {
      if (!UUID_REGEX.test(String(equipo_id))) return res.status(400).json({ success: false, error: "Profesional inválido." });
      const { data: miembro, error: miembroError } = await branchPanel.from(req, "equipo")
        .select("id, slug, nombre, apellido, activo, es_dueño, sucursal_id, sucursales_ids, horarios, excepciones, anticipacion_minutos, puede_configurar_horarios, puede_recibir_pagos_personales, metodo_pago, porcentaje_sena, agenda_sin_pagos, mp_access_token")
        .eq("id", equipo_id).eq("slug", slugClean).eq("activo", true).maybeSingle();
      if (miembroError) throw miembroError;
      if (!miembro) return res.status(400).json({ success: false, error: "Profesional inválido." });
      miembroManual = miembro;
    }

    if (req.sucursalAdmin && sedeDelDia(miembroManual, fecha) !== req.sucursalAdmin.id) {
      return res.status(409).json({ success: false, error: "El profesional trabaja en otra sucursal en esa fecha." });
    }
    const sede = miembroManual ? sedeDelDia(miembroManual, fecha) : "principal";
    const sucursal = sede === "principal" ? null : sede;
    const huella = manualBookingFingerprint(req.body || {}, {
      slug:slugClean, actor:req.empleado?.id || req.auth?.negocioId || "owner",
      equipoId:miembroManual?.id, sucursalId:sucursal, forzar,
    });
    const { data: reintento, error: errorReintento } = await supabase.rpc("consultar_reintento_turno_manual", {
      p_slug:slugClean,p_solicitud:solicitud,p_equipo:miembroManual?.id || null,p_sucursal:sucursal,p_huella:huella,
    });
    if(errorReintento)throw errorReintento;
    if(reintento?.id)return res.status(201).json({success:true,turno_id:reintento.id,
      gestion_url:!esPasado&&reintento.gestion_token?armarReprogramarUrl(reintento.id,reintento.gestion_token,slugClean):null});
    if(reintento?.error)return res.status(409).json({success:false,error:"Esta solicitud ya fue utilizada. Volvé a abrir el formulario."});
    if(!reintento || reintento.status!=="nuevo")throw Error("Respuesta de reintento inválida.");
    if (!esPasado && req.auth?.rol === "empleado" && !req.sucursalAdmin) {
      const configEmpleado = configNegocioParaEquipo(user, miembroManual);
      if (!horaDentroDeIntervalos(configEmpleado.horarios, configEmpleado.excepciones, fecha, hora)) {
        return res.status(400).json({ success: false, error: "Ese horario no está dentro de tu disponibilidad." });
      }
    }

    if (!Array.isArray(extra_ids) || extra_ids.some((id) => typeof id !== "string" || !UUID_REGEX.test(id))) {
      return res.status(400).json({ success: false, error: "Seleccioná productos válidos." });
    }
    const productosSeleccionados = new Set(extra_ids);
    if (!extra_cantidades || typeof extra_cantidades !== "object" || Array.isArray(extra_cantidades) ||
        Object.entries(extra_cantidades).some(([id, cantidad]) =>
          !productosSeleccionados.has(id) || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99)) {
      return res.status(400).json({ success: false, error: "Las cantidades de productos deben estar entre 1 y 99." });
    }
    const { extras, montoExtras } = await resolverExtras(slugClean, null, extra_ids, extra_cantidades, miembroManual?.id, req);
    if (extras.length !== productosSeleccionados.size) {
      return res.status(400).json({ success: false, error: "Algún producto ya no está disponible para este turno." });
    }

    let servicioNombre = null;
    let precio         = 0;
    let duracion       = user.duracion_turno      || 30;
    let capacidad      = user.capacidad_por_turno || 1;
    if (servicio_id) {
      const { data: srvBase, error: srvError } = await branchPanel.from(req, "servicios")
        .select("nombre, precio, duracion, duracion_variable, capacidad").eq("id", servicio_id).eq("slug", slugClean).maybeSingle();
      if (srvError) throw srvError;
      if (!srvBase) return res.status(400).json({ success: false, error: "Servicio no encontrado." });
      let srv = srvBase;
      if (miembroManual && !miembroManual.es_dueño) {
        const { data: variante, error: varianteError } = await branchPanel.from(req, "servicio_equipo")
          .select("precio_override").eq("servicio_id", servicio_id).eq("equipo_id", miembroManual.id).maybeSingle();
        if (varianteError) throw varianteError;
        if (!variante) return res.status(400).json({ success: false, error: "Ese servicio no está disponible para el profesional seleccionado." });
        srv = { ...srvBase, precio: variante.precio_override ?? srvBase.precio };
      }
      servicioNombre = srv.nombre;
      precio         = Number(srv.precio || 0);
      const minutos = req.body.duracion_minutos;
      if (srv.duracion_variable && !esDuracionManualValida(minutos))
        return res.status(400).json({ success: false, error: "Ingresá la duración real del turno, entre 1 y 1440 minutos." });
      duracion = srv.duracion_variable ? minutos : srv.duracion || duracion;
      capacidad      = srv.capacidad || capacidad;
    }

    const total = Math.round((precio + montoExtras) * 100) / 100;
    if (req.body?.precio_esperado !== undefined && (typeof req.body.precio_esperado !== "number" ||
      !Number.isFinite(req.body.precio_esperado) || Math.round(req.body.precio_esperado*100) !== Math.round(total*100)))
      return res.status(409).json({success:false,error:"El precio cambió. Prepará el turno nuevamente."});
    const pago = await prepararPagoManual(supabase, {
      fecha, hora: hora + ":00", duracion_reservada: duracion, precio_cobrado: total,
      sucursal_id: sede === "principal" ? null : sede,
    }, req.body || {}, { slug: slugClean, alcance: req.sucursalAdmin?.id });
    if (pago.error) return res.status(pago.status).json({ success: false, error: pago.error });

    // Comisión de Turnits: los turnos cargados a mano también la suman. Solo
    // si el servicio tiene precio (un turno sin servicio/precio, ej. para
    // bloquear un horario, no genera cargo porque se cobraría el mínimo).
    const importeComisionTurnits = precio > 0 ? calcularComisionTurnits(precio, user.plan, user.estado_suscripcion) : 0;
    if (importeComisionTurnits > 0) {
      const validacionComision = await validarReservasPorComisiones(slugClean, importeComisionTurnits);
      if (!validacionComision.permitido) {
        return res.status(403).json({
          success: false,
          codigo: validacionComision.codigo,
          error: validacionComision.codigo === "comision_vencida"
            ? "Tenés un saldo de Turnits vencido y no podés agendar turnos. Pagalo desde Comisiones y deudas."
            : "Alcanzaste el límite de saldo de Turnits y no podés agendar turnos. Pagá lo acumulado desde Comisiones y deudas.",
        });
      }
    }

    const filaTurno = {
      slug:            slugClean,
      sucursal_id:     sucursal,
      _solicitud_huella: huella,
      equipo_id:       miembroManual?.id || null,
      equipo_nombre:   miembroManual ? `${miembroManual.nombre}${miembroManual.apellido ? " " + miembroManual.apellido : ""}` : null,
      nombre:          nombreClean || "Sin nombre",
      ...(apellidoClean ? { apellido: apellidoClean } : {}),
      telefono:        telefonoClean || null,
      email:           emailClean || null,
      fecha,
      hora,
      servicio_id:     servicio_id || null,
      servicio_nombre: servicioNombre,
      precio_cobrado:  total,
      extras,
      monto_extras:    montoExtras,
      duracion_reservada: duracion,
      ...pago.campos,
    };

    const comision = importeComisionTurnits > 0 ? {
      telefono_negocio: user.telefono || null,
      nombre_negocio: user.business_name || slugClean,
      servicio: servicioNombre || "Turno",
      metodo_pago: filaTurno.metodo_pago,
      base_calculo: precio,
      tasa: configComisionPlan(user.plan, user.estado_suscripcion).tasa,
      importe: importeComisionTurnits,
      periodo: periodoArgentina(),
    } : null;
    const { data: turno, error: insertError } = await supabase.rpc("crear_turno_con_credito_v2", {
      p_turno: filaTurno,
      p_comision: comision,
      p_solicitud: solicitud,
      p_forzar: forzar,
      p_capacidad: capacidad,
      p_duracion_default: user.duracion_turno || 30,
    });
    if (isBookingCapacityConflict(insertError)) return res.status(409).json({success:false,conflicto:true,error:"Ese horario ya fue reservado. Elegí otro."});
    if (insertError) throw insertError;
    if (turno?.error === "sin_creditos") {
      return res.status(409).json({ success: false, codigo: "sin_creditos", error: "Te quedaste sin créditos para registrar turnos manuales." });
    }
    if (turno?.error === "conflicto") {
      return res.status(409).json({ success: false, conflicto: true, error: "Ya hay un turno en ese horario. ¿Querés agendarlo igual?" });
    }
    if (!turno?.id) return res.status(409).json({ success: false, error: "Volvé a abrir el formulario para registrar otro turno." });

    invalidateCache(slugClean);
    console.log(`✅ Turno manual ${turno.id} (${slugClean}) ${fecha} ${hora}`);
    res.status(201).json({
      success: true,
      turno_id: turno.id,
      gestion_url: !esPasado && turno.gestion_token ? armarReprogramarUrl(turno.id, turno.gestion_token, slugClean) : null,
    });
  } catch (e) {
    if (errorStockProductos(e)) return res.status(409).json({ success: false, error: e.message });
    console.error("Error en POST /admin/turnos/manual:", e.code || "", e.message);
    res.status(500).json({ success: false, error: "No se pudo agendar el turno." });
  }
}));

// ══════════════════════════════════════════════════════════════
// AGENDA — Próximos 30 días
// GET /agenda/:slug
// ══════════════════════════════════════════════════════════════
app.get("/agenda/:slug", requireAuth, async (req, res) => {
  try {
    const slug     = cleanSlug(req.params.slug);
    const ahoraArg = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" }));
    const hoyISO   = ahoraArg.toISOString().split("T")[0];
    const hasta    = new Date(ahoraArg); hasta.setDate(hasta.getDate() + 30);
    const hastaISO = hasta.toISOString().split("T")[0];

    const fechaConsulta = req.query.fecha;
    if (fechaConsulta !== undefined && !esFechaAgenda(fechaConsulta)) {
      return res.status(400).json({ success: false, error: "Fecha inválida." });
    }

    await sincronizarCobroAutomatico(req, slug);
    const equipoPropio = req.empleado && !req.sucursalAdmin ? req.empleado.id : null;
    const turnosVisibles = (fields) => {
      const query = branchPanel.from(req, "turnos").select(fields).eq("slug", slug);
      return equipoPropio ? query.eq("equipo_id", equipoPropio) : query;
    };

    const agendaFields = [
      "id", "created_at", "fecha_pago", "fecha", "hora", "nombre", "apellido",
      "servicio_nombre", "servicio_id", "promocion", "equipo_id", "equipo_nombre", "sucursal_id",
      "precio_cobrado", "presupuesto_detalle", "monto_pagado", "tipo_cobro", "porcentaje_sena",
      "pago_estado", "metodo_pago", "comprobante_path", "estado", "email", "telefono", "notas", "extras",
      "monto_extras", "tc_gastados", "ausente", "ajuste_cobro", "duracion_reservada", "gestion_token",
    ].join(",");

    const vistaTurnos = req.query.vista === "turnos";
    const incluirEstados = vistaTurnos && req.query.estados === "1";
    const historial = vistaTurnos && req.query.historial === "1";
    const turnosAgenda = turnosVisibles(agendaFields)
      .order("fecha", { ascending: true }).order("hora", { ascending: true });
    if (!incluirEstados) turnosAgenda.neq("estado", "cancelado");
    const rangoAgenda = fechaConsulta
      ? turnosAgenda.eq("fecha", fechaConsulta)
      : turnosAgenda.gte("fecha", historial ? sumarDiasISO(hoyISO, -30) : hoyISO).lte("fecha", hastaISO);
    const upcoming = (async () => {
      const data = [];
      const pagina = 500;
      rangoAgenda.order("id");
      for (let desde = 0; ; desde += pagina) {
        const resultado = await rangoAgenda.range(desde, desde + pagina - 1);
        if (resultado.error) return resultado;
        data.push(...resultado.data);
        if (resultado.data.length < pagina) return { data };
      }
    })();
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    const recentPayments = !historial && !fechaConsulta && vistaTurnos ? turnosVisibles(agendaFields)
      .lt("fecha", hoyISO).neq("estado", "cancelado").gt("monto_pagado", 0)
      .gte("fecha_pago", since).order("fecha_pago", { ascending: false }).limit(100) : Promise.resolve({ data: [] });
    const ayer = sumarDiasISO(hoyISO, -1);
    const historicoEstados = !historial && !fechaConsulta && incluirEstados ? turnosVisibles(agendaFields)
      .gte("fecha", since.slice(0, 10)).lt("fecha", hoyISO)
      .or("estado.in.(cancelado,no_asistio),ausente.eq.true,and(fecha.gte." + ayer + ",estado.in.(confirmado,completado))")
      .order("fecha", { ascending: false }).order("hora", { ascending: false }).limit(100) : Promise.resolve({ data: [] });
    const pendingReschedules = branchPanel.from(req, "reprogramaciones")
      .select("turno_id, fecha_propuesta, hora_propuesta, id" + (equipoPropio ? ",turnos!inner(equipo_id)" : ""))
      .eq("slug", slug).eq("estado", "pendiente");
    if (equipoPropio) pendingReschedules.eq("turnos.equipo_id", equipoPropio);
    const solicitado = !fechaConsulta && UUID_REGEX.test(String(req.query.turno_id || ""))
      ? turnosVisibles(agendaFields).eq("id", req.query.turno_id).maybeSingle() : Promise.resolve({ data: null });
    const [future, recent, historico, reprogramaciones, seleccionado, calcularCobro] = await Promise.all([
      upcoming, recentPayments, historicoEstados, pendingReschedules, solicitado, cargarCobroTurno(supabase, slug),
    ]);
    const pendientesReprog = reprogramaciones.data;
    const errorAgenda = future.error || recent.error || historico.error || seleccionado.error || reprogramaciones.error;
    if (errorAgenda) throw errorAgenda;
    const turnos = [...new Map([...future.data || [], ...recent.data || [], ...historico.data || []]
      .map(turno => [turno.id, turno])).values()];
    if (seleccionado.data && !turnos.some(turno => turno.id === seleccionado.data.id)) turnos.push(seleccionado.data);

    const reprogPorTurno = {};
    (pendientesReprog || []).forEach((r) => { reprogPorTurno[r.turno_id] = r; });

    const porFecha = {};
    (turnos || []).forEach((t) => {
      if (!porFecha[t.fecha]) porFecha[t.fecha] = [];
      porFecha[t.fecha].push({
        id:             t.id,
        created_at:     t.created_at,
        fecha_pago:     t.fecha_pago || null,
        nombre:         t.nombre,
        apellido:       t.apellido || null,
        hora:           t.hora.slice(0, 5),
        duracion_reservada: Number(t.duracion_reservada) || 0,
        gestion_url: t.gestion_token && t.estado === "confirmado" && edadTurno(t.fecha, t.hora) < 0
          ? armarReprogramarUrl(t.id, t.gestion_token, slug) : null,
        servicio:       t.servicio_nombre || null,
        servicio_id:    t.servicio_id || t.promocion?.servicio_id || null,
        equipo_id:      t.equipo_id       || null,
        equipo_nombre:  t.equipo_nombre   || null,
        sucursal_id:    t.sucursal_id     || null,
        precio_cobrado: t.precio_cobrado  || 0,
        presupuesto_detalle: t.presupuesto_detalle || null,
        monto_pagado:   t.monto_pagado    || 0,
        monto_pendiente_local: saldoDelTurno(t) / 100,
        tipo_cobro:     t.tipo_cobro || null,
        porcentaje_sena: t.porcentaje_sena || null,
        pago_estado:    t.pago_estado     || "sin_pago",
        metodo_pago:    t.metodo_pago     || "none",
        estado:         t.estado,
        ausente:        t.ausente,
        ...resumenCobroTurno(t, calcularCobro(t).finalizado, calcularCobro(t).fin),
        tiene_comprobante: Boolean(t.comprobante_path),
        email:          t.email,
        telefono:       t.telefono,
        notas:          t.notas || null,
        extras:         t.extras       || [],
        monto_extras:   t.monto_extras || 0,
        tc_gastados:    t.tc_gastados || 0,
        reprogramacion_pendiente: t.estado !== "cancelado" && reprogPorTurno[t.id]
          ? {
              id:               reprogPorTurno[t.id].id,
              fecha_propuesta:  reprogPorTurno[t.id].fecha_propuesta,
              hora_propuesta:   reprogPorTurno[t.id].hora_propuesta,
            }
          : null,
      });
    });

    const dias = Object.keys(porFecha).sort().map((fecha) => ({
      fecha, esHoy: fecha === hoyISO, turnos: porFecha[fecha],
    }));
    res.json({ success: true, hoy: hoyISO, dias });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener la agenda." });
  }
});

// ══════════════════════════════════════════════════════════════
// SETTINGS
// ══════════════════════════════════════════════════════════════
app.get("/settings/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data: user, error } = await supabase.from("usuarios")
      .select(
        "slug, business_name, nombre_persona, apellido, email, telefono, " +
        "plan, duracion_turno, capacidad_por_turno, anticipacion_minutos, anticipacion_cancelacion_minutos, metodo_pago, porcentaje_sena, " +
        "horarios, excepciones, mp_access_token, " +
        "estado_suscripcion, fecha_vencimiento, activo, " +
        "acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos"
      )
      .eq("slug", slug).maybeSingle();

    if (error) throw error;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const diasRestantes = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;

    if (req.query.vista === "cobros") {
      if (req.sucursalAdmin) return res.status(403).json({ success: false, error: "Solo el titular puede configurar los cobros." });
      const planes = Object.fromEntries(Object.keys(COMISION_POR_PLAN).map(plan => [plan, {
        ...configComisionPlan(plan, plan === user.plan ? user.estado_suscripcion : null),
        mediosOffline: mediosOfflinePermitidos({ plan }),
      }]));
      return res.json({ success: true, settings: {
        plan: user.plan || "gratis", planes, mp_conectado: !!user.mp_access_token,
        metodo_pago: user.metodo_pago, porcentaje_sena: user.porcentaje_sena,
        agenda_sin_pagos: mediosOfflinePermitidos(user) && !!user.agenda_sin_pagos,
        acepta_efectivo: mediosOfflinePermitidos(user) && !!user.acepta_efectivo,
        acepta_transferencia: mediosOfflinePermitidos(user) && !!user.acepta_transferencia,
        cbu_final: mediosOfflinePermitidos(user) ? String(user.datos_bancarios?.cbu || "").slice(-4) : "",
      } });
    }
    if (req.sucursalAdmin) return res.json({ success: true, settings: {
      slug: user.slug, business_name: `${user.business_name} · ${req.sucursalAdmin.nombre}`,
      nombre_persona: req.empleado.nombre, apellido: req.empleado.apellido,
      plan: user.plan, activo: isActivo(user.activo), estado_suscripcion: user.estado_suscripcion,
      duracion_turno: user.duracion_turno, capacidad_por_turno: user.capacidad_por_turno,
      anticipacion_minutos: user.anticipacion_minutos, horarios: req.empleado.horarios ?? user.horarios ?? {},
      excepciones: req.empleado.excepciones ?? user.excepciones ?? [],
      metodo_pago: user.metodo_pago, porcentaje_sena: user.porcentaje_sena,
      agenda_sin_pagos: mediosOfflinePermitidos(user) && user.agenda_sin_pagos === true,
      acepta_transferencia: mediosOfflinePermitidos(user) && !!user.acepta_transferencia,
      acepta_efectivo: mediosOfflinePermitidos(user) && !!user.acepta_efectivo,
      sucursal_admin: { id: req.sucursalAdmin.id, nombre: req.sucursalAdmin.nombre },
    } });
    res.json({
      success: true,
      settings: {
        slug:                user.slug,
        business_name:       user.business_name,
        nombre_persona:      user.nombre_persona,
        apellido:            user.apellido,
        email:               user.email,
        telefono:            user.telefono,
        plan:                user.plan || "gratis",
        duracion_turno:      user.duracion_turno,
        capacidad_por_turno: user.capacidad_por_turno,
        anticipacion_minutos: Math.min(
          Math.max(Number(user.anticipacion_minutos) || ANTICIPACION_MINUTOS_DEFAULT, 1),
          ANTICIPACION_MINUTOS_MAX
        ),
        anticipacion_cancelacion_minutos: user.anticipacion_cancelacion_minutos,
        metodo_pago:         !mediosOfflinePermitidos(user) && user.metodo_pago === "none" ? "total" : user.metodo_pago,
        porcentaje_sena:     user.porcentaje_sena,
        horarios:            user.horarios    || {},
        excepciones:         user.excepciones || [],
        activo:              isActivo(user.activo),
        estado_suscripcion:  user.estado_suscripcion,
        fecha_vencimiento:   user.fecha_vencimiento,
        mp_status:           user.mp_access_token ? "Conectado" : "Desconectado",
        dias_restantes:      diasRestantes,
        alerta_vencimiento:  diasRestantes !== null && diasRestantes <= 5 && diasRestantes > 0,
        acepta_transferencia: mediosOfflinePermitidos(user) && !!user.acepta_transferencia,
        acepta_efectivo:      mediosOfflinePermitidos(user) && !!user.acepta_efectivo,
        agenda_sin_pagos:     mediosOfflinePermitidos(user) && user.agenda_sin_pagos === true,
        datos_bancarios:      !mediosOfflinePermitidos(user) ? {} : (user.datos_bancarios || {}),
      },
    });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener la configuración." });
  }
});

app.put("/settings/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    const ALLOWED_FIELDS = [
      "business_name", "nombre_persona", "apellido", "telefono",
      "duracion_turno", "capacidad_por_turno", "anticipacion_minutos", "anticipacion_cancelacion_minutos",
      "metodo_pago", "porcentaje_sena",
      "horarios", "excepciones",
      "acepta_transferencia", "acepta_efectivo", "datos_bancarios",
      "agenda_sin_pagos",
    ];

    const update = {};
    ALLOWED_FIELDS.forEach((field) => {
      if (req.body[field] !== undefined) update[field] = req.body[field];
    });

    if (update.duracion_turno !== undefined) {
      const d = parseInt(update.duracion_turno);
      if (!Number.isFinite(d) || d <= 0 || d > 1440) return res.status(400).json({ success: false, error: "Duración de turno inválida." });
      update.duracion_turno = d;
    }
    if (update.capacidad_por_turno !== undefined) {
      const c = parseInt(update.capacidad_por_turno);
      if (!Number.isFinite(c) || c <= 0 || c > 500) return res.status(400).json({ success: false, error: "Capacidad inválida." });
      update.capacidad_por_turno = c;
    }
    if (update.anticipacion_minutos !== undefined) {
      const a = Number(update.anticipacion_minutos);
      if (!Number.isInteger(a) || a < 1 || a > ANTICIPACION_MINUTOS_MAX) {
        return res.status(400).json({ success: false, error: "La anticipación debe ser entre 1 minuto y 30 días." });
      }
      update.anticipacion_minutos = a;
    }
    if (update.anticipacion_cancelacion_minutos !== undefined) {
      if (req.empleado) return res.status(403).json({ success: false, error: "Solo el titular puede configurar el plazo de cancelación." });
      const minutos = Number(update.anticipacion_cancelacion_minutos);
      if (!Number.isInteger(minutos) || minutos < 1 || minutos > ANTICIPACION_MINUTOS_MAX) {
        return res.status(400).json({ success: false, error: "El plazo de cancelación debe ser entre 1 minuto y 30 días." });
      }
      update.anticipacion_cancelacion_minutos = minutos;
    }
    if (update.porcentaje_sena !== undefined) {
      const p = Number(update.porcentaje_sena);
      if (!Number.isInteger(p) || p < 20 || p > 100) return res.status(400).json({ success: false, error: "Porcentaje de seña inválido." });
      update.porcentaje_sena = p;
    }
    if (update.agenda_sin_pagos !== undefined) {
      if (typeof update.agenda_sin_pagos !== "boolean") {
        return res.status(400).json({ success: false, error: "Valor inválido para agenda_sin_pagos." });
      }
      const { data: negocioActual, error: negocioError } = await supabase.from("usuarios")
        .select("plan").eq("slug", slug).maybeSingle();
      if (negocioError) throw negocioError;
      if (!negocioActual) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
      if (update.agenda_sin_pagos && !mediosOfflinePermitidos(negocioActual)) {
        return res.status(403).json({ success: false, error: "La agenda sin cobro está disponible en Básico y Premium." });
      }
    }
    if (update.metodo_pago !== undefined && !["none", "sena", "total"].includes(update.metodo_pago)) {
      return res.status(400).json({ success: false, error: "Método de pago inválido." });
    }
    if (update.telefono !== undefined) {
      const tel = cleanPhone(update.telefono);
      if (!validatePhone(tel)) return res.status(400).json({ success: false, error: "Teléfono inválido." });
      update.telefono = tel;
    }
    if (update.business_name !== undefined) {
      if (update.business_name.trim().length < 2 || update.business_name.trim().length > 80) return res.status(400).json({ success: false, error: "Nombre de negocio inválido." });
      update.business_name = update.business_name.trim();
    }
    if (update.nombre_persona !== undefined) {
      if (update.nombre_persona.trim().length < 2 || update.nombre_persona.trim().length > 80) return res.status(400).json({ success: false, error: "Nombre inválido." });
      update.nombre_persona = update.nombre_persona.trim();
    }
    if (update.apellido !== undefined) update.apellido = String(update.apellido).trim().slice(0, 80);

    if (update.excepciones !== undefined && !Array.isArray(update.excepciones)) {
      update.excepciones = Object.entries(update.excepciones).map(([fecha, exc]) => ({
        fecha, type: exc.type ?? "block",
        ...(exc.slots ? { slots: exc.slots } : {}),
      }));
    }

    if (update.horarios !== undefined && !validarHorarios(update.horarios)) {
      return res.status(400).json({ success: false, error: "Formato de horarios inválido." });
    }
    if (update.excepciones !== undefined && !validarExcepciones(update.excepciones)) {
      return res.status(400).json({ success: false, error: "Formato de excepciones inválido." });
    }

    if (update.metodo_pago !== undefined || update.acepta_transferencia !== undefined || update.acepta_efectivo !== undefined || update.datos_bancarios !== undefined) {
      const { data: negocioActual } = await supabase.from("usuarios").select("plan, estado_suscripcion").eq("slug", slug).maybeSingle();
      if (!negocioActual) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
      const esTrialPremium = negocioActual.plan === "basico" && negocioActual.estado_suscripcion === "trial";
      if (!mediosOfflinePermitidos(negocioActual)) {
        if (update.metodo_pago === "none") update.metodo_pago = "total";
        if (update.acepta_transferencia !== undefined) update.acepta_transferencia = false;
        if (update.acepta_efectivo !== undefined) update.acepta_efectivo = false;
        if (update.datos_bancarios !== undefined) update.datos_bancarios = {};
      }
    }
    if (update.acepta_transferencia !== undefined) {
      update.acepta_transferencia = update.acepta_transferencia === true || update.acepta_transferencia === "true";
    }
    if (update.acepta_efectivo !== undefined) {
      update.acepta_efectivo = update.acepta_efectivo === true || update.acepta_efectivo === "true";
    }
    if (req.query.vista === "cobros" && update.acepta_transferencia === true) {
      const { data: actual, error } = await supabase.from("usuarios").select("datos_bancarios").eq("slug", slug).single();
      if (error) throw error;
      const banco = { ...actual.datos_bancarios, ...update.datos_bancarios };
      if (typeof banco.cbu !== "string" || !CBU_REGEX.test(banco.cbu)) return res.status(400).json({ success: false, error: "Ingresá un CBU de 22 dígitos." });
      if (update.datos_bancarios) update.datos_bancarios = banco;
    }
    if (update.datos_bancarios !== undefined && !validarDatosBancarios(update.datos_bancarios)) {
      return res.status(400).json({ success: false, error: "Datos bancarios inválidos (revisá CBU/alias)." });
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ success: false, error: "No hay campos válidos para actualizar." });
    }

    const { error } = await supabase.from("usuarios").update(update).eq("slug", slug);
    if (error) throw error;
    invalidateCache(slug);
    res.json({ success: true, updated: Object.keys(update) });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo actualizar la configuración." });
  }
});

const ESTADOS_GESTION_TURNO = ["confirmado", "pendiente"];
const ANTICIPACION_CANCELACION_DEFAULT = 24 * 60;

async function anticipacionCancelacion(slug) {
  const { data, error } = await supabase.from("usuarios")
    .select("anticipacion_cancelacion_minutos").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return data?.anticipacion_cancelacion_minutos ?? ANTICIPACION_CANCELACION_DEFAULT;
}

function clientePuedeCancelarTurno(turno, minutos) {
  return ESTADOS_GESTION_TURNO.includes(turno.estado) &&
    cumpleAnticipacionReserva(turno.fecha, turno.hora, minutos);
}

async function configReprogramacion(turno, user, slug, fecha) {
  let miembro = null;
  if (turno.equipo_id) {
    const { data, error } = await supabase.from("equipo")
      .select("horarios,excepciones,sucursal_id,sucursales_ids,puede_configurar_horarios")
      .eq("slug", slug).eq("id", turno.equipo_id).eq("activo", true).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    miembro = data;
  }
  const sede = sedeDelDia(miembro, fecha);
  if (sede !== (turno.sucursal_id || "principal") || !(await sucursalesApp.sedesActivas(slug, user)).has(sede)) return null;
  return configNegocioParaEquipo(user, miembro);
}

app.get("/reprogramar/info/:turno_id", async (req, res) => {
  try {
    const { turno_id } = req.params;
    const slug  = cleanSlug(req.query.slug || "");
    const token = req.query.token || "";
 
    if (!turno_id || !UUID_REGEX.test(turno_id) || !slug || !token) {
      return res.status(400).json({ success: false, error: "Parámetros inválidos." });
    }
 
    const { data: turno, error } = await supabase.from("turnos")
      .select("id, slug, nombre, fecha, hora, servicio_nombre, servicio_id, equipo_id, sucursal_id, estado, gestion_token")
      .eq("id", turno_id).eq("slug", slug).maybeSingle();
    if (error) throw error;
    if (!turno) return res.status(404).json({ success: false, error: "Turno no encontrado." });
    if (!tokenDeGestionValido(token, turno.gestion_token)) {
      return res.status(403).json({ success: false, error: "Link inválido." });
    }
 
    const minutosCancelacion = await anticipacionCancelacion(slug);
    const { data: pendiente } = await supabase.from("reprogramaciones")
      .select("id, fecha_propuesta, hora_propuesta")
      .eq("turno_id", turno_id).eq("estado", "pendiente").maybeSingle();
 
    const puedeReprogramar =
      ESTADOS_GESTION_TURNO.includes(turno.estado) &&
      horarioDeReprogramacionVigente(turno.fecha, turno.hora) &&
      !pendiente;
 
    res.json({
      success: true,
      turno: {
        nombre:    turno.nombre,
        fecha:     turno.fecha,
        hora:      turno.hora.slice(0, 5),
        servicio:  turno.servicio_nombre,
        servicio_id: turno.servicio_id,
        equipo_id: turno.equipo_id,
        sucursal_id: turno.sucursal_id || "principal",
        estado:    turno.estado,
      },
      puede_reprogramar: puedeReprogramar,
      puede_cancelar: clientePuedeCancelarTurno(turno, minutosCancelacion),
      anticipacion_cancelacion_minutos: minutosCancelacion,
      solicitud_pendiente: pendiente
        ? { fecha_propuesta: pendiente.fecha_propuesta, hora_propuesta: pendiente.hora_propuesta }
        : null,
    });
  } catch (e) {
    console.error("Error en /reprogramar/info:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener el turno." });
  }
});
 
app.post("/reprogramar/cancelar", limiterBooking, async (req, res) => {
  const { turno_id, slug, token } = req.body || {};
  const slugClean = typeof slug === "string" ? cleanSlug(slug) : "";
  if (typeof turno_id !== "string" || !UUID_REGEX.test(turno_id) ||
      !slugClean || typeof token !== "string" || !token) {
    return res.status(400).json({ success: false, error: "Link de turno inválido." });
  }

  const fueraDePlazo = () => res.status(409).json({
    success: false, error: "Ya pasó el plazo de cancelación configurado por el negocio. Contactalo para pedir un cambio.",
  });
  try {
    const { data: turno, error } = await supabase.from("turnos")
      .select("id, fecha, hora, estado, nombre, equipo_id, gestion_token")
      .eq("id", turno_id).eq("slug", slugClean).maybeSingle();
    if (error) throw error;
    if (!turno) return res.status(404).json({ success: false, error: "Turno no encontrado." });
    if (!tokenDeGestionValido(token, turno.gestion_token)) {
      return res.status(403).json({ success: false, error: "Link inválido." });
    }
    if (turno.estado === "cancelado") return res.json({ success: true });
    if (!clientePuedeCancelarTurno(turno, await anticipacionCancelacion(slugClean))) return fueraDePlazo();

    const { data: cancelado, error: cancelError } = await supabase.rpc("cancelar_turno_cliente_con_credito", {
      p_turno: { ...turno, slug: slugClean },
    });
    if (cancelError) throw cancelError;
    if (!cancelado) {
      return res.status(409).json({
        success: false, error: "El turno cambió mientras lo cancelabas. Volvé a abrir el link para ver el estado actual.",
      });
    }

    invalidateCache(slugClean);
    await Promise.allSettled([
      supabase.from("reprogramaciones").update({ estado: "rechazada", resuelto_at: new Date().toISOString() })
        .eq("turno_id", turno.id).eq("slug", slugClean).eq("estado", "pendiente")
        .then(({ error }) => { if (error) console.error("Error cerrando reprogramación de turno cancelado:", error.message); }),
      crearNotificacion({
        slug: slugClean,
        tipo: "turno_cancelado",
        titulo: "Turno cancelado por el cliente",
        mensaje: `${turno.nombre || "Un cliente"} canceló el turno del ${turno.fecha} a las ${turno.hora.slice(0, 5)} hs.`,
        data: { turno_id: turno.id, equipo_id: turno.equipo_id, fecha: turno.fecha },
      }),
      notificarListaEspera(slugClean, turno.fecha),
    ]);
    res.json({ success: true });
  } catch (e) {
    console.error("Error cancelando turno desde el enlace:", e.message);
    res.status(500).json({ success: false, error: "No pudimos cancelar el turno. Intentá de nuevo." });
  }
});

// POST /reprogramar/solicitar
// Body: { turno_id, slug, token, fecha_nueva, hora_nueva }
app.post("/reprogramar/solicitar", limiterBooking, async (req, res) => {
  try {
    const { turno_id, slug, token, fecha_nueva, hora_nueva } = req.body;
    const slugClean = cleanSlug(slug || "");
 
    if (!turno_id || !UUID_REGEX.test(turno_id) || !slugClean || !token || !fecha_nueva || !hora_nueva) {
      return res.status(400).json({ success: false, error: "Faltan datos requeridos." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha_nueva)) {
      return res.status(400).json({ success: false, error: "Formato de fecha inválido." });
    }
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(hora_nueva)) {
      return res.status(400).json({ success: false, error: "Formato de hora inválido." });
    }
 
    const { data: turno, error: turnoError } = await supabase.from("turnos")
      .select("id, slug, fecha, hora, estado, servicio_id, equipo_id, sucursal_id, gestion_token")
      .eq("id", turno_id).eq("slug", slugClean).maybeSingle();
    if (turnoError) throw turnoError;
    if (!turno) return res.status(404).json({ success: false, error: "Turno no encontrado." });
    if (!tokenDeGestionValido(token, turno.gestion_token)) {
      return res.status(403).json({ success: false, error: "Link inválido." });
    }
    if (!["confirmado", "pendiente"].includes(turno.estado)) {
      return res.status(400).json({ success: false, error: "Este turno ya no se puede reprogramar." });
    }
 
    if (!horarioDeReprogramacionVigente(turno.fecha, turno.hora) ||
        !horarioDeReprogramacionVigente(fecha_nueva, hora_nueva)) {
      return res.status(409).json({ success: false, error: "El turno original o el horario propuesto ya pasó." });
    }

    const horaActualFmt = turno.hora.slice(0, 5);
    if (fecha_nueva === turno.fecha && hora_nueva === horaActualFmt) {
      return res.status(400).json({ success: false, error: "Elegí una fecha u horario distinto al actual." });
    }
 
    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("horarios, excepciones, capacidad_por_turno, activo, plan, estado_suscripcion, fecha_vencimiento, email, business_name")
      .eq("slug", slugClean).maybeSingle();
    if (userError) throw userError;
    if (!user || !isActivo(user.activo)) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
 
    const diasRestantes  = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estaSuspendido = user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0);
    if (estaSuspendido) return res.status(403).json({ success: false, error: "Este servicio está pausado temporalmente." });
 
    const config = await configReprogramacion(turno, user, slugClean, fecha_nueva);
    if (!config || !horaDentroDeIntervalos(config.horarios, config.excepciones, fecha_nueva, hora_nueva)) {
      return res.status(400).json({ success: false, error: "Ese día u horario no está disponible." });
    }
 
    let capacidad = user.capacidad_por_turno || 1;
    if (turno.servicio_id) {
      const { data: srv } = await supabase.from("servicios").select("capacidad").eq("id", turno.servicio_id).maybeSingle();
      if (srv?.capacidad) capacidad = srv.capacidad;
    }
    const { count } = await supabase.from("turnos").select("id", { count: "exact" })
      .eq("slug", slugClean).eq("fecha", fecha_nueva).eq("hora", hora_nueva).neq("estado", "cancelado");
    if (count >= capacidad) {
      return res.status(400).json({ success: false, error: "Ese horario ya está lleno, elegí otro." });
    }
 
    const { data: solicitud, error: insertError } = await supabase.from("reprogramaciones").insert([{
      turno_id, slug: slugClean,
      fecha_actual: turno.fecha, hora_actual: horaActualFmt,
      fecha_propuesta: fecha_nueva, hora_propuesta: hora_nueva,
      estado: "pendiente",
    }]).select().single();
 
    if (insertError) {
      if (insertError.code === "23505") {
        return res.status(409).json({ success: false, error: "Ya tenés una solicitud de reprogramación pendiente para este turno." });
      }
      throw insertError;
    }
 
    if (emailEnabled && user.email) {
      sendNotificationEmail({
        action: "reprogramacionSolicitada",
        adminEmail: user.email,
        fechaActual: `${turno.fecha} ${horaActualFmt}`,
        fechaPropuesta: `${fecha_nueva} ${hora_nueva}`,
        slug: slugClean,
        panelUrl: `${PANEL_URL}/${slugClean}`,
      }).catch((e) => console.error("Error mail reprogramación solicitada:", e.message));
    }
 
    crearNotificacion({
      slug: slugClean,
      tipo: "reprogramacion_solicitada",
      titulo: "Solicitud de reprogramación",
      mensaje: `Un cliente pidió mover su turno del ${turno.fecha} ${horaActualFmt}hs al ${fecha_nueva} ${hora_nueva}hs. Revisalo en tu agenda.`,
      data: { turno_id, solicitud_id: solicitud.id, fecha_actual: turno.fecha, fecha_propuesta: fecha_nueva },
    });
 
    res.status(201).json({ success: true, message: "Solicitud enviada. Te avisamos cuando el negocio la responda." });
  } catch (e) {
    console.error("Error en /reprogramar/solicitar:", e.message);
    res.status(500).json({ success: false, error: "No se pudo enviar la solicitud." });
  }
});
 
 
// ────────────────────────────────────────────────────────────────
// BLOQUE 4 — Rutas de admin de reprogramaciones
// ────────────────────────────────────────────────────────────────
 
app.get("/admin/reprogramaciones/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data, error } = await branchPanel.from(req, "reprogramaciones")
      .select("id, turno_id, fecha_actual, hora_actual, fecha_propuesta, hora_propuesta, created_at, turnos!inner(nombre, apellido, telefono, email, servicio_id, servicio_nombre)")
      .eq("slug", slug).eq("estado", "pendiente")
      .order("created_at", { ascending: true });
    if (error) throw error;
 
    const solicitudes = (data || []).map((s) => ({
      id: s.id, turno_id: s.turno_id,
      fecha_actual: s.fecha_actual, hora_actual: s.hora_actual,
      fecha_propuesta: s.fecha_propuesta, hora_propuesta: s.hora_propuesta,
      created_at: s.created_at,
      cliente: {
        nombre: s.turnos?.nombre, apellido: s.turnos?.apellido,
        telefono: s.turnos?.telefono, email: s.turnos?.email,
      },
      servicio: s.turnos?.servicio_nombre,
      servicio_id: s.turnos?.servicio_id,
    }));
 
    res.json({ success: true, solicitudes });
  } catch (e) {
    console.error("Error en /admin/reprogramaciones:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener las solicitudes." });
  }
});
 
app.put("/admin/reprogramaciones/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = cleanSlug(req.body?.slug || req.auth?.slug || "");
    const { accion } = req.body;
 
    if (!["aprobar", "rechazar"].includes(accion)) {
      return res.status(400).json({ success: false, error: "Acción inválida." });
    }
 
    const { data: solicitud, error: fetchError } = await branchPanel.from(req, "reprogramaciones")
      .select("*, turnos!inner(id, nombre, telefono, email, servicio_nombre, servicio_id, fecha, hora, estado, equipo_id, sucursal_id, duracion_reservada, ausente")
      .eq("id", id).eq("slug", slugClean).maybeSingle();
    if (fetchError) throw fetchError;
    if (!solicitud) return res.status(404).json({ success: false, error: "Solicitud no encontrada o ya resuelta." });
 
    const turno = solicitud.turnos;
    const resultadoEsperado=accion==="aprobar"?"aprobada":"rechazada";
    if(solicitud.estado===resultadoEsperado)return res.json({success:true,estado:resultadoEsperado});
    if(solicitud.estado!=="pendiente")return res.status(409).json({success:false,error:"La solicitud ya fue resuelta."});
    const resolver = async () => {
      const {data,error}=await supabase.rpc("resolver_reprogramacion_segura",{p_slug:slugClean,p_id:id,p_accion:accion,
        p_equipo:turno.equipo_id||null,p_sucursal:turno.sucursal_id||null,p_estado:turno.estado,p_servicio:turno.servicio_id||null,
        p_duracion:turno.duracion_reservada??null});
      if(error)throw error;
      return data;
    };
    if (accion === "rechazar") {
      const resultado=await resolver();
      if(resultado?.estado!=="rechazada")return res.status(409).json({success:false,error:"La solicitud cambió."});
      if(resultado.repetido)return res.json({success:true,estado:"rechazada"});

 
      if (emailEnabled && turno.email) {
        sendNotificationEmail({
          action: "reprogramacionRechazada",
          emailCliente: turno.email,
          nombreCliente: turno.nombre,
          fechaActual: `${solicitud.fecha_actual} ${solicitud.hora_actual}`,
          slug: slugClean,
        }).catch((e) => console.error("Error mail reprogramación rechazada:", e.message));
      }

      // Nota: el rechazo de una solicitud de reprogramación no dispara
      // WhatsApp porque no encaja con ninguna de las 4 plantillas (no es
      // "cancelado" ni "reprogramado", el turno original sigue en pie).
      // Si querés cubrirlo, se puede sumar una 5ta plantilla tipo
      // "turno_reprogramacion_rechazada_cliente" y engancharla acá.

      return res.json({ success: true, estado: "rechazada" });
    }
 
    const sigueVigente = () =>
      ["confirmado", "pendiente"].includes(turno.estado) &&
      horarioDeReprogramacionVigente(turno.fecha, turno.hora) &&
      horarioDeReprogramacionVigente(solicitud.fecha_propuesta, solicitud.hora_propuesta);
    const vencida = () => res.status(409).json({
      success: false, codigo: "reprogramacion_vencida",
      error: "El turno o el horario propuesto ya no está vigente.",
    });
    if (!sigueVigente()) return vencida();

    const { data: userCap, error: configError } = await supabase.from("usuarios")
      .select("capacidad_por_turno,horarios,excepciones,activo,plan,estado_suscripcion,fecha_vencimiento").eq("slug", slugClean).maybeSingle();
    if (configError) throw configError;
    const config = userCap && await configReprogramacion(turno, userCap, slugClean, solicitud.fecha_propuesta);
    if (!config || !horaDentroDeIntervalos(config.horarios, config.excepciones, solicitud.fecha_propuesta, solicitud.hora_propuesta))
      return res.status(409).json({ success: false, error: "El profesional ya no atiende en esa sucursal en el horario propuesto." });
    if (!sigueVigente()) return vencida();
    const resultado=await resolver();
    if(resultado?.estado!=="aprobada")return vencida();
    if(resultado.repetido)return res.json({success:true,estado:"aprobada"});

    notificarListaEspera(slugClean, solicitud.fecha_actual)
      .catch((e) => console.error("Error notificando lista de espera:", e.message));
 
    if (emailEnabled && turno.email) {
      sendNotificationEmail({
        action: "reprogramacionAprobada",
        emailCliente: turno.email,
        nombreCliente: turno.nombre,
        fechaNueva: `${solicitud.fecha_propuesta} ${solicitud.hora_propuesta}`,
        servicio: turno.servicio_nombre || "",
        slug: slugClean,
      }).catch((e) => console.error("Error mail reprogramación aprobada:", e.message));
    }

    if (turno.telefono) {
      const { data: negocioReprog } = await supabase.from("usuarios").select("business_name").eq("slug", slugClean).maybeSingle();
      enviarWhatsapp(turno.telefono, WHATSAPP_TEMPLATES.TURNO_REPROGRAMADO, [
        turno.nombre || "Cliente", negocioReprog?.business_name || slugClean,
        solicitud.fecha_propuesta, solicitud.hora_propuesta?.slice(0, 5) || "",
      ]).catch((e) => console.error("Error WhatsApp reprogramación aprobada:", e.message));
    }
 
    crearNotificacion({
      slug: slugClean,
      tipo: "sistema",
      titulo: "Turno reprogramado",
      mensaje: `El turno de ${turno.nombre || "un cliente"} se movió al ${solicitud.fecha_propuesta} ${solicitud.hora_propuesta}hs.`,
      // FIX: es sobre un turno puntual → agenda, no "inicio".
      data: { turno_id: turno.id, seccion: "agenda" },
    });
 
    invalidateCache(slugClean);
    res.json({ success: true, estado: "aprobada" });
  } catch (e) {
    if(isBookingCapacityConflict(e))return res.status(409).json({success:false,error:"Ese horario ya no está disponible."});
    console.error("Error en PUT /admin/reprogramaciones/:id:", e.message);
    res.status(500).json({ success: false, error: "No se pudo procesar la solicitud." });
  }
});

// ══════════════════════════════════════════════════════════════
// TEMA — Guardar / Leer
// PUT/GET /admin/tema/:slug
// ══════════════════════════════════════════════════════════════
app.put("/admin/tema/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { primario, secundario, fondo, texto, acento, guardar_paleta, nombre_paleta } = req.body;

    const COLOR_KEYS = ["primario", "secundario", "fondo", "texto", "acento"];
    const temaActual = { primario, secundario, fondo, texto, acento };
    const temaFiltrado = {};
    COLOR_KEYS.forEach((key) => {
      const v = temaActual[key];
      if (v !== undefined && v !== null && v !== "") temaFiltrado[key] = v;
    });
    try {
      const colorValido = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
      if (Object.values(temaFiltrado).some(value => typeof value !== "string" || !colorValido.test(value)))
        return res.status(400).json({ success: false, error: "Revisá los colores del tema." });
      for (const key of COLOR_KEYS) {
        const color = temaFiltrado[key];
        if (typeof color === "string" && color.length === 4)
          temaFiltrado[key] = "#" + [...color.slice(1)].map(c => c + c).join("");
      }
      Object.assign(temaFiltrado, appearanceChanges(req.body));
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }

    const { data: user, error: fetchError } = await supabase.from("usuarios")
      .select("plan, tema, paletas_personalizadas").eq("slug", slug).maybeSingle();
    if (fetchError) throw fetchError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    if (!planTieneFuncionesPremium(user.plan)) return res.status(403).json({success:false,codigo:"plan_requerido",error:"La personalización de temas requiere Básico o Premium."});
    const temaMerged = { ...(user.tema || {}), ...temaFiltrado };
    const update = { tema: temaMerged };

    if (guardar_paleta) {
      const COLORES_VALIDOS = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
      const camposOk = COLOR_KEYS.every((k) => COLORES_VALIDOS.test(temaMerged[k] || ""));
      if (!camposOk) {
        return res.status(400).json({ success: false, error: "Colores inválidos para guardar la paleta." });
      }
      const paletasActuales = Array.isArray(user.paletas_personalizadas) ? user.paletas_personalizadas : [];
      const nuevaPaleta = {
        id: crypto.randomUUID(),
        nombre: (nombre_paleta || "Mi paleta").trim().slice(0, 30),
        tema: temaMerged,
        created_at: new Date().toISOString(),
      };
      update.paletas_personalizadas = [...paletasActuales, nuevaPaleta].slice(-10);
    }

    if (Object.keys(temaFiltrado).length === 0 && !guardar_paleta) {
      return res.status(400).json({ success: false, error: "No hay valores de tema para guardar." });
    }

    const { error: updError } = await supabase.from("usuarios").update(update).eq("slug", slug);
    if (updError) throw updError;
    invalidateCache(slug);

    res.json({ success: true, tema: temaMerged, paletas_personalizadas: update.paletas_personalizadas || user.paletas_personalizadas || [] });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo guardar el tema." });
  }
});

app.get("/admin/tema/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data: user, error } = await supabase.from("usuarios")
      .select("plan, tema, logo_url, paletas_personalizadas").eq("slug", slug).maybeSingle();
    if (error) throw error;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    res.json({
      success: true,
      plan: user.plan || "gratis",
      tema: bookingTheme(user.tema, planTieneFuncionesPremium(user.plan)),
      logo_url: await businessIcon(supabase, slug, user.logo_url),
      paletas_personalizadas: user.paletas_personalizadas || [],
    });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener el tema." });
  }
});

// ══════════════════════════════════════════════════════════════
// LOGO — Upload
// POST /admin/logo/:slug
// ══════════════════════════════════════════════════════════════
app.post("/admin/logo/:slug", requireAuth, (req, res, next) => {
  upload.single("logo")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!req.file) return res.status(400).json({ success: false, error: "No se recibió imagen." });

    const ext      = req.file.mimetype === "image/png"  ? "png"
                   : req.file.mimetype === "image/webp" ? "webp"
                   : "jpg";
    const fileName = `${slug}/logo.${ext}`;

    await supabase.storage.from("logos").remove([
      `${slug}/logo.png`, `${slug}/logo.jpg`, `${slug}/logo.webp`,
    ]);

    const { error: uploadError } = await supabase.storage
      .from("logos")
      .upload(fileName, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: true,
      });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from("logos").getPublicUrl(fileName);
    const logoUrl  = data.publicUrl + `?v=${Date.now()}`;

    const { error: updError } = await supabase.from("usuarios").update({ logo_url: logoUrl }).eq("slug", slug);
    if (updError) throw updError;
    invalidateCache(slug);

    res.json({ success: true, logo_url: logoUrl });
  } catch (e) {
    console.error("Error upload logo:", e.message);
    res.status(500).json({ success: false, error: "No se pudo subir el logo." });
  }
});

// DELETE /admin/logo/:slug
app.delete("/admin/logo/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);

    await supabase.storage.from("logos").remove([
      `${slug}/logo.png`, `${slug}/logo.jpg`, `${slug}/logo.webp`,
    ]);

    const { error: updError } = await supabase.from("usuarios").update({ logo_url: null }).eq("slug", slug);
    if (updError) throw updError;
    invalidateCache(slug);

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo eliminar el logo." });
  }
});

// ══════════════════════════════════════════════════════════════
// EQUIPO — CRUD
// ══════════════════════════════════════════════════════════════

app.get("/admin/equipo/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data, error } = await branchPanel.from(req, "equipo")
      .select("id, slug, nombre, apellido, color, rol, activo, created_at, foto_url, es_dueño, login_email, login_activado, puede_configurar_horarios, puede_recibir_pagos_personales, puede_crear_servicios, puede_registrar_turnos_manuales, comision_por_servicio")
      .eq("slug", slug)
      .order("es_dueño", { ascending: false })
.order("created_at", { ascending: true });
    if (error) throw error;
    res.json({ success: true, equipo: data || [] });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener el equipo." });
  }
});

function comisionIntegranteValida(valor) {
  return valor === null || (typeof valor === "number" && Number.isFinite(valor) && valor >= 0 && valor <= 100);
}

app.post(["/admin/equipo","/empleado/:slug/sucursal/miembros"], requireAuth, sucursalesApp.equipoMiddleware, async (req, res) => {
  try {
    const { slug, nombre, apellido, color, rol, foto_url } = req.body;
    const comision = req.body.comision_por_servicio ?? null;
    if (!comisionIntegranteValida(comision)) {
      return res.status(400).json({ success: false, error: "Ingresá un porcentaje entre 0 y 100." });
    }
    if (req.sucursalAdmin && comision !== null) {
      return res.status(403).json({ success: false, error: "La comisión la configura el titular del negocio." });
    }
    const loginEmail = String(req.body.login_email || "").trim().toLowerCase() || null;
    const permisos = {
      puede_configurar_horarios: req.body.puede_configurar_horarios === true,
      puede_recibir_pagos_personales: req.body.puede_recibir_pagos_personales === true,
      puede_crear_servicios: req.body.puede_crear_servicios === true,
      puede_registrar_turnos_manuales: !req.sucursalAdmin && req.body.puede_registrar_turnos_manuales === true,
    };
    const slugClean = req.sucursalAdmin?.slug || cleanSlug(slug || req.auth.slug);

    if (!slugClean || !nombre) {
      return res.status(400).json({ success: false, error: "Faltan nombre y slug." });
    }
    if (nombre.trim().length < 1 || nombre.trim().length > 80) {
      return res.status(400).json({ success: false, error: "Nombre inválido." });
    }
    if (loginEmail && !validateEmail(loginEmail)) {
      return res.status(400).json({ success: false, error: "El email de acceso no es válido." });
    }
    const { data: negocio, error: negocioError } = await supabase.from("usuarios")
      .select("plan").eq("slug", slugClean).maybeSingle();
    if (negocioError) throw negocioError;
    if (!negocio || !planTieneFuncionesPremium(negocio.plan)) {
      return res.status(403).json({ success: false, error: "El acceso individual del equipo requiere el plan Básico." });
    }
    if (negocio.plan === "basico") {
      const {count,error:limitError}=await branchPanel.from(req, "equipo").select("id",{count:"exact",head:true}).eq("slug",slugClean).eq("es_dueño",false);
      if(limitError)throw limitError;
      if(count>=2)return res.status(403).json({success:false,codigo:"limite_equipo_basico",error:"Básico incluye al titular y hasta 2 miembros adicionales. Para ampliar el equipo necesitás Premium."});
    }
    if (loginEmail) {
      const [{ data: ownerWithEmail }, { data: adminWithEmail }] = await Promise.all([
        supabase.from("usuarios").select("id").eq("email", loginEmail).maybeSingle(),
        supabase.from("admins").select("id").eq("email", loginEmail).maybeSingle(),
      ]);
      if (ownerWithEmail || adminWithEmail) {
        return res.status(409).json({ success: false, error: "Ese email ya se usa para otra cuenta de Turnits. Usá uno distinto para el integrante." });
      }
    }

    let sucursalInicial = null;
    if (!req.sucursalAdmin && req.body.sucursal_id && req.body.sucursal_id !== "principal") {
      if (negocio.plan !== "premium" || !UUID_REGEX.test(req.body.sucursal_id))
        return res.status(400).json({ success: false, error: "Elegí una sucursal de tu negocio." });
      const { data: sucursal, error } = await supabase.from("sucursales").select("id")
        .eq("slug", slugClean).eq("id", req.body.sucursal_id).eq("es_principal", false).maybeSingle();
      if (error) throw error;
      if (!sucursal) return res.status(400).json({ success: false, error: "No encontramos esa sucursal." });
      sucursalInicial = sucursal.id;
    }

    let loginResetToken = null;
    let loginResetExpiry = null;
    if (loginEmail) {
      const { data: existente, error: existenteError } = await branchPanel.from(req, "equipo")
        .select("id").eq("login_email", loginEmail).eq("es_dueño", false).maybeSingle();
      if (existenteError) throw existenteError;
      if (existente) return res.status(409).json({ success: false, error: "Ese email ya está asociado a un integrante." });
      loginResetToken = crypto.randomUUID();
      loginResetExpiry = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
    }

    const COLORES_VALIDOS = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
    const colorFinal = color && COLORES_VALIDOS.test(color) ? color : "#6366F1";
    const ROLES_VALIDOS = ["colaborador", "admin"];
    const rolFinal = ROLES_VALIDOS.includes(rol) ? rol : "colaborador";

    const { data, error } = await branchPanel.from(req, "equipo").insert([{
      slug:     slugClean,
      nombre:   nombre.trim(),
      apellido: apellido?.trim().slice(0, 80) || null,
      color:    colorFinal,
      rol:      req.sucursalAdmin ? "colaborador" : rolFinal,
      foto_url: foto_url || null,
      activo:   true,
      login_email: loginEmail,
      login_reset_token: loginResetToken,
      login_reset_token_expiry: loginResetExpiry,
      login_activado: false,
      ...permisos,
      comision_por_servicio: comision,
      sucursal_id: sucursalInicial,
      ...(req.sucursalAdmin ? {sucursal_id:sucursalesApp.idEquipoSede(req.sucursalAdmin),puede_configurar_horarios:false,puede_recibir_pagos_personales:false,puede_crear_servicios:false} : {}),
    }]).select("id, slug, nombre, apellido, color, rol, activo, created_at, foto_url, es_dueño, login_email, login_activado, puede_configurar_horarios, puede_recibir_pagos_personales, puede_crear_servicios, puede_registrar_turnos_manuales, comision_por_servicio").single();

    if (error) throw error;
    if (loginEmail && emailEnabled) {
      const resetUrl = `${WEB_URL}/cambiar-contraseña?token=${loginResetToken}`;
      const { data: negocio } = await supabase.from("usuarios")
        .select("business_name").eq("slug", slugClean).maybeSingle();
      sendNotificationEmail({
        action: "teamInvitation",
        email: loginEmail,
        nombre: `${data.nombre}${data.apellido ? ` ${data.apellido}` : ""}`,
        resetUrl,
        businessName: negocio?.business_name || "el negocio",
      }).catch((e) => console.error("Error enviando invitación al equipo:", e.message));
    }
    res.status(201).json({ success: true, miembro: data, invitacion_enviada: Boolean(loginEmail && emailEnabled) });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo crear el miembro del equipo." });
  }
});

app.put(["/admin/equipo/:id","/empleado/:slug/sucursal/miembros/:id"], requireAuth, sucursalesApp.equipoMiddleware, async (req, res) => {
  try {
    const { id }    = req.params;
    const slugClean = req.sucursalAdmin?.slug || cleanSlug(req.body.slug || req.auth.slug);
    const { nombre, apellido, color, rol, activo, foto_url } = req.body;

    const { data: actual, error: fetchError } = await branchPanel.from(req, "equipo").select(req.sucursalAdmin ? "es_dueño,sucursal_id" : "es_dueño").eq("id", id).eq("slug", slugClean).maybeSingle();
    if (fetchError) throw fetchError;
    if (!actual) return res.status(404).json({ success: false, error: "Miembro no encontrado." });
    if(req.sucursalAdmin && (actual.sucursal_id!==sucursalesApp.idEquipoSede(req.sucursalAdmin) || actual.es_dueño || Object.keys(req.body).some(key=>!["slug","nombre","apellido","color","foto_url","activo"].includes(key)))) {
      return res.status(403).json({success:false,error:"Sólo podés editar los datos de otros miembros de tu sucursal. Los permisos los define el dueño general."});
    }

    if (actual.es_dueño) {
      if (rol !== undefined && rol !== "dueño") {
        return res.status(400).json({ success: false, error: "No podés cambiar el rol del titular de la cuenta." });
      }
      if (activo !== undefined && !(activo === true || activo === "true")) {
        return res.status(400).json({ success: false, error: "El titular de la cuenta no se puede desactivar." });
      }
    }

    const update = {};
    if (nombre !== undefined) {
      if (nombre.trim().length < 1 || nombre.trim().length > 80) return res.status(400).json({ success: false, error: "Nombre inválido." });
      update.nombre = nombre.trim();
    }
    if (apellido !== undefined) update.apellido = apellido ? String(apellido).trim().slice(0, 80) : null;
    if (color !== undefined) {
      const COLORES_VALIDOS = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
      if (!COLORES_VALIDOS.test(color)) return res.status(400).json({ success: false, error: "Color inválido." });
      update.color = color;
    }
    if (rol !== undefined && !actual.es_dueño) {
      if (!["colaborador", "admin"].includes(rol)) return res.status(400).json({ success: false, error: "Rol inválido." });
      update.rol = rol;
    }
    if (activo !== undefined) update.activo = activo === true || activo === "true";
    if (foto_url !== undefined) update.foto_url = foto_url || null;
    if (!actual.es_dueño) {
      for (const key of ["puede_configurar_horarios", "puede_recibir_pagos_personales", "puede_crear_servicios"]) {
        if (req.body[key] !== undefined) {
          if (typeof req.body[key] !== "boolean") return res.status(400).json({ success: false, error: `Permiso inválido: ${key}.` });
          update[key] = req.body[key];
        }
      }
    }

    if (!actual.es_dueño && !req.sucursalAdmin && req.body.puede_registrar_turnos_manuales !== undefined) {
      if (typeof req.body.puede_registrar_turnos_manuales !== "boolean") {
        return res.status(400).json({ success: false, error: "Permiso de turnos manuales inválido." });
      }
      update.puede_registrar_turnos_manuales = req.body.puede_registrar_turnos_manuales;
    }

    if (!actual.es_dueño && req.body.comision_por_servicio !== undefined) {
      const comision = req.body.comision_por_servicio;
      if (!comisionIntegranteValida(comision)) {
        return res.status(400).json({ success: false, error: "Ingresá un porcentaje entre 0 y 100." });
      }
      update.comision_por_servicio = comision;
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ success: false, error: "No hay campos para actualizar." });
    }

    const { data, error } = await branchPanel.from(req, "equipo")
      .update(update).eq("id", id).eq("slug", slugClean)
      .select("id, slug, nombre, apellido, color, rol, activo, created_at, foto_url, es_dueño, login_email, login_activado, puede_configurar_horarios, puede_recibir_pagos_personales, puede_crear_servicios, puede_registrar_turnos_manuales, comision_por_servicio").single();

    if (error) throw error;
    // Cambiar permisos altera la disponibilidad y el perfil que consumen el
    // panel del empleado y el booking. Evitamos servir una copia previa.
    invalidateCache(slugClean);
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    res.set("CDN-Cache-Control", "no-store");
    res.json({ success: true, miembro: data });
  } catch (e) {
    console.error("Error actualizando miembro de equipo:", e.message);
    res.status(500).json({ success: false, error: "No se pudo actualizar." });
  }
});

app.delete("/admin/equipo/:id", requireAuth, async (req, res) => {
  try {
    const { id }    = req.params;
    const slugClean = cleanSlug(req.body?.slug || req.query?.slug || req.auth.slug);

    const { data: actual } = await branchPanel.from(req, "equipo")
      .select("es_dueño").eq("id", id).eq("slug", slugClean).maybeSingle();
    if (actual?.es_dueño) {
      return res.status(403).json({ success: false, error: "No podés eliminar al titular de la cuenta." });
    }

    if (actual) await desvincularApple(slugClean, id);
    const { error } = await branchPanel.from(req, "equipo").delete().eq("id", id).eq("slug", slugClean);
    if (error) throw error;
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo eliminar." });
  }
});

// ══════════════════════════════════════════════════════════════
// PANEL REDUCIDO DEL EMPLEADO — sólo sus turnos, servicios y clientes
// ══════════════════════════════════════════════════════════════
app.get("/empleado/:slug/turnos/:id/comprobante", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!req.empleado || req.empleado.slug !== slug) {
      return res.status(403).json({ success: false, error: "No autorizado para este perfil." });
    }
    const { data: turno, error } = await supabase.from("turnos")
      .select("comprobante_path").eq("id", req.params.id).eq("slug", slug)
      .eq("equipo_id", req.empleado.id).maybeSingle();
    if (error) throw error;
    if (!turno?.comprobante_path) return res.status(404).json({ success: false, error: "No hay comprobante adjunto." });
    const { data: signed, error: signError } = await supabase.storage
      .from("comprobantes").createSignedUrl(turno.comprobante_path, 60 * 10);
    if (signError) throw signError;
    res.json({ success: true, url: signed.signedUrl });
  } catch (e) {
    console.error("Error en comprobante de turno de empleado:", e.message);
    res.status(500).json({ success: false, error: "No se pudo cargar el comprobante." });
  }
});


function requireEmployeeCatalog(req,res,next) {
  if(!req.empleado || req.empleado.slug !== cleanSlug(req.params.slug))return res.status(403).json({success:false,error:"No autorizado para este perfil."});
  if(!req.empleado.puede_crear_servicios)return res.status(403).json({success:false,error:"El titular no habilitó la gestión de tu catálogo."});
  next();
}
app.get("/empleado/:slug/extras", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if(!req.empleado || req.empleado.slug !== slug)return res.status(403).json({success:false,error:"No autorizado para este perfil."});
    const { data, error } = await supabase.from("extras")
      .select("*").eq("slug", slug).or(`owner_equipo_id.is.null,owner_equipo_id.eq.${req.empleado.id}`)
      .order("orden", { ascending: true }).order("created_at", { ascending: true });
    if (error) throw error;
    const catalogo=await catalogoConProfesionales(slug,data || [],"producto");
    res.json({ success: true, extras: catalogo.map(e=>({...e,compartido:!e.owner_equipo_id,puede_editar:!!req.empleado.puede_crear_servicios && e.owner_equipo_id === req.empleado.id})) });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener los productos." });
  }
});
 
// POST /admin/extras  — crear producto
app.post("/empleado/:slug/extras", requireAuth, requireEmployeeCatalog, async (req, res) => {
  try {
    const { nombre, descripcion, precio, imagen_url, orden, stock } = req.body || {};
    const slugClean = req.empleado.slug;
 
    if (!stockValido(stock)) return res.status(400).json({ success: false, error: "Ingresá un stock entre 0 y 999.999 unidades." });
    const errorValidacion = validarExtraBody({ nombre, precio });
    if (errorValidacion) return res.status(400).json({ success: false, error: errorValidacion });
    if (descripcion !== undefined && descripcion !== null && String(descripcion).length > 300) {
      return res.status(400).json({ success: false, error: "La descripción es demasiado larga." });
    }
 
    const { data, error } = await supabase.from("extras").insert([{
      slug: slugClean,
      owner_equipo_id: req.empleado.id,
      nombre: nombre.trim(),
      descripcion: descripcion?.trim() || null,
      precio: Number(precio),
      stock: stock ?? null,
      imagen_url: imagen_url || null,
      orden: parseInt(orden) || 0,
      activo: true,
    }]).select().single();
 
    if (error) throw error;
    const {data:links,error:le}=await supabase.from("servicio_equipo").select("servicio_id").eq("equipo_id",req.empleado.id);
    if(le)throw le;
    if(links?.length){const {error:linkError}=await supabase.from("servicio_extras").upsert(links.map(v=>({servicio_id:v.servicio_id,extra_id:data.id})),{onConflict:"servicio_id,extra_id"});if(linkError)throw linkError;}
    invalidateCache(slugClean);
    res.status(201).json({ success: true, extra: (await catalogoConProfesionales(slugClean,[data],"producto"))[0] });
  } catch (e) {
    console.error("Error creando extra:", e.message);
    res.status(e.code === "P0001" && /^Límite de /.test(e.message) ? 409 : 500).json({ success: false, error: e.code === "P0001" && /^Límite de /.test(e.message) ? e.message : "No se pudo crear el producto." });
  }
});
 
// PUT /empleado/:slug/extras/:id  — editar producto
app.put("/empleado/:slug/extras/:id", requireAuth, requireEmployeeCatalog, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = req.empleado.slug;
    const { nombre, descripcion, precio, imagen_url, activo, orden, stock, stock_anterior } = req.body;
 
    if (!stockValido(stock) || !stockValido(stock_anterior)) return res.status(400).json({ success: false, error: "Ingresá un stock entre 0 y 999.999 unidades." });
    const update = {};
    if (stock !== undefined) update.stock = stock;
    if (nombre !== undefined || precio !== undefined) {
      // si se toca nombre o precio, revalidar el par completo contra
      // lo que llegó (evita mandar un precio viejo inválido a mitad de edición)
      const errorValidacion = validarExtraBody({
        nombre: nombre !== undefined ? nombre : "placeholder",
        precio: precio !== undefined ? precio : PRECIO_MINIMO_EXTRA,
      });
      if (nombre !== undefined && (!nombre || !nombre.trim() || nombre.trim().length > 80)) {
        return res.status(400).json({ success: false, error: "Nombre inválido." });
      }
      if (precio !== undefined) {
        const p = Number(precio);
        if (!Number.isFinite(p) || p < PRECIO_MINIMO_EXTRA) {
          return res.status(400).json({ success: false, error: `El precio mínimo es ${PRECIO_MINIMO_EXTRA}.` });
        }
        update.precio = p;
      }
      if (nombre !== undefined) update.nombre = nombre.trim();
    }
    if (descripcion !== undefined) {
      if (descripcion !== null && String(descripcion).length > 300) {
        return res.status(400).json({ success: false, error: "La descripción es demasiado larga." });
      }
      update.descripcion = descripcion?.trim() || null;
    }
    if (imagen_url !== undefined) update.imagen_url = imagen_url || null;
    if (activo !== undefined) update.activo = activo === true || activo === "true";
    if (orden !== undefined) update.orden = parseInt(orden) || 0;
 
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ success: false, error: "No hay campos para actualizar." });
    }
 
    const consulta = supabase.from("extras")
      .update(update).eq("id", id).eq("slug", slugClean).eq("owner_equipo_id", req.empleado.id);
    if (stock !== undefined && stock_anterior !== undefined) {
      if (stock_anterior === null) consulta.is("stock", null);
      else consulta.eq("stock", stock_anterior);
    }
    const { data, error } = await consulta.select().maybeSingle();
    if (!error && !data && stock !== undefined) return res.status(409).json({ success: false, error: "El stock cambió. Actualizá el listado antes de editar las unidades." });
 
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Producto no encontrado." });
    invalidateCache(slugClean);
    res.json({ success: true, extra: (await catalogoConProfesionales(slugClean,[data],"producto"))[0] });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo actualizar el producto." });
  }
});
 
// DELETE /empleado/:slug/extras/:id
// (servicio_extras tiene ON DELETE CASCADE, así que se desvincula solo)
app.delete("/empleado/:slug/extras/:id", requireAuth, requireEmployeeCatalog, async (req, res) => {
  try {
    const { id } = req.params;
    const slugClean = req.empleado.slug;
    const { data, error } = await supabase.from("extras").delete().eq("id", id).eq("slug", slugClean).eq("owner_equipo_id", req.empleado.id).select("id").maybeSingle();
    if (error) throw error;
    if(!data)return res.status(404).json({success:false,error:"Producto no encontrado en tu perfil."});
    invalidateCache(slugClean);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo eliminar el producto." });
  }
});
 
// POST /empleado/:slug/extras/upload-imagen  — mismo patrón que servicios,
// bucket "extras" en vez de "servicios"
app.post("/empleado/:slug/extras/upload-imagen", requireAuth, requireEmployeeCatalog, (req, res, next) => {
  upload.single("imagen")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    // FIX-SEC: en multipart requireAuth no ve req.body.slug (multer corre después),
    // así que había que no confiar en él: se usa el slug del token.
    const slug = cleanSlug(req.auth.rol === "superadmin" ? (req.body.slug || "") : req.auth.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Falta el negocio." });
    if (!req.file) return res.status(400).json({ success: false, error: "No se recibió imagen." });
 
    const ext = req.file.mimetype === "image/png" ? "png" : req.file.mimetype === "image/webp" ? "webp" : "jpg";
    const fileName = `${slug}/${Date.now()}.${ext}`;
 
    const { error } = await supabase.storage
      .from("extras")
      .upload(fileName, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
 
    if (error) throw error;
 
    const { data } = supabase.storage.from("extras").getPublicUrl(fileName);
    res.json({ success: true, url: data.publicUrl });
  } catch (e) {
    console.error("Error upload imagen extra:", e.message);
    res.status(500).json({ success: false, error: "No se pudo subir la imagen." });
  }
});
 
// ══════════════════════════════════════════════════════════════

app.get("/empleado/:slug/resumen", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const miembro = req.empleado;
    if (!miembro || miembro.slug !== slug) {
      return res.status(403).json({ success: false, error: "No autorizado para este perfil." });
    }

    const fechaConsulta = req.query.fecha;
    if (fechaConsulta !== undefined && !esFechaAgenda(fechaConsulta)) {
      return res.status(400).json({ success: false, error: "Fecha inválida." });
    }
    await sincronizarCobroAutomatico(req, slug);

    const hoyEmpleado = fechaArgentinaISO();
    const [anioEmpleado, mesEmpleado] = hoyEmpleado.slice(0, 7).split("-");
    const inicioMesEmpleado = `${anioEmpleado}-${mesEmpleado}-01`;
    const finMesEmpleado = new Date(Date.UTC(Number(anioEmpleado), Number(mesEmpleado), 0)).toISOString().slice(0, 10);
    const columnasTurnoEmpleado = "id, fecha, hora, nombre, apellido, telefono, email, servicio_nombre, estado, notas, precio_cobrado, monto_pagado, metodo_pago, pago_estado, tipo_cobro, porcentaje_sena, extras, equipo_nombre, comprobante_path, tc_gastados, ausente, ajuste_cobro, duracion_reservada, servicio_id";
    const [turnosFuturosRes, turnosPasadosRes, vinculosRes, turnosMesRes, cobroTurno, turnosFechaRes, historialClientes] = await Promise.all([
      supabase.from("turnos").select(columnasTurnoEmpleado)
        .eq("slug", slug).eq("equipo_id", miembro.id)
        .gte("fecha", hoyEmpleado).order("fecha", { ascending: true }).order("hora", { ascending: true }).limit(150),
      supabase.from("turnos").select(columnasTurnoEmpleado)
        .eq("slug", slug).eq("equipo_id", miembro.id)
        .lt("fecha", hoyEmpleado).order("fecha", { ascending: false }).order("hora", { ascending: false }).limit(150),
      supabase.from("servicio_equipo").select("servicio_id, precio_override, imagen_url_override, orden_override").eq("equipo_id", miembro.id),
      leerPaginas(() => supabase.from("turnos").select("id,nombre,apellido,telefono,email,servicio_nombre,estado,consumidor_id," + camposIngreso + "," + camposCobroConComisiones)
        .eq("slug", slug).eq("equipo_id", miembro.id)
        .gte("fecha", inicioMesEmpleado).lte("fecha", finMesEmpleado)).then(data => ({ data })),
      cargarCobroTurno(supabase, slug),
      fechaConsulta ? supabase.from("turnos").select(columnasTurnoEmpleado)
        .eq("slug", slug).eq("equipo_id", miembro.id)
        .eq("fecha", fechaConsulta).order("hora", { ascending: true }) : Promise.resolve({ data: null }),
      leerPaginas(() => supabase.from("turnos").select("id,nombre,apellido,telefono,email,servicio_nombre,estado,consumidor_id," + camposIngreso + "," + camposCobroConComisiones)
        .eq("slug", slug).eq("equipo_id", miembro.id).lte("fecha", hoyEmpleado)),
    ]);
    if (turnosFechaRes.error) throw turnosFechaRes.error;
    if (turnosFuturosRes.error) throw turnosFuturosRes.error;
    if (turnosPasadosRes.error) throw turnosPasadosRes.error;
    if (vinculosRes.error) throw vinculosRes.error;
    if (turnosMesRes.error) throw turnosMesRes.error;
    const turnos = [...(turnosFuturosRes.data || []), ...(turnosPasadosRes.data || [])];
    const vinculos = vinculosRes.data || [];

    const servicioIds = [...new Set((vinculos || []).map((v) => v.servicio_id).filter(Boolean))];
    let servicios = [];
    if (servicioIds.length) {
      const { data, error } = await supabase.from("servicios")
        .select("id, nombre, descripcion, duracion, duracion_variable, precio, capacidad, orden, activo, owner_equipo_id")
        .eq("slug", slug).in("id", servicioIds).order("nombre", { ascending: true });
      if (error) throw error;
      const variantes = new Map(vinculos.map((v) => [v.servicio_id, v]));
      servicios = (data || []).map((s) => {
        const variante = variantes.get(s.id) || {};
        const imagenBase = String(s.descripcion || "").match(/^\[img:(.*?)\]/s)?.[1]?.trim() || null;
        return {
          ...s,
          activo: isActivo(s.activo),
          perfil_propio: s.owner_equipo_id === miembro.id,
          descripcion: String(s.descripcion || "").replace(/^\[img:.*?\]/s, "").trim(),
          precio: variante.precio_override !== null && variante.precio_override !== undefined ? Number(variante.precio_override) : Number(s.precio || 0),
          imagen_url: variante.imagen_url_override || imagenBase,
          orden: variante.orden_override !== null && variante.orden_override !== undefined ? variante.orden_override : s.orden,
        };
      });
    }

    const gruposClientes = resumenClientes(historialClientes, cobroTurno).filter(c => c.ultimaAtencion);
    const clientes = gruposClientes.map(clienteEmpleado).sort((a,b) => b.ultimoTurno.localeCompare(a.ultimoTurno));

    const turnosMes = turnosMesRes.data || [];
    const porcentajeComision = porcentajeEmpleado(miembro);
    const comisionDelTurno = turno => comisionEmpleado(cobroFinanciero(turno, cobroTurno), porcentajeComision);
    const resumen = resumenFinanciero(turnosMes, cobroTurno, { porcentaje: porcentajeComision });
    const ingresosMes = resumen.comision / 100;
    const visitasDelMes = turnosMes.filter(t => esTurnoAtendido(t, cobroTurno(t)));
    const reservasMes = turnosMes.filter(t => esTurnoContable(t) && t.estado !== "cancelado");
    const clientesMes = gruposClientes.filter(c => c.visitas.some(t => t.fecha >= inicioMesEmpleado && t.fecha <= finMesEmpleado)).length;
    const serviciosMasPedidos = calcularServiciosMasPedidos(visitasDelMes);
    const clientesRecientes = clientes.slice(0, 4);
    const semanas = [0, 0, 0, 0, 0];
    const ingresosPorSemana = [0, 0, 0, 0, 0];
    const ventasPorDia = {};
    turnosMes.forEach((t) => {
      const comision = comisionDelTurno(t) / 100;
      const dia = Number(String(t.fecha).slice(8, 10));
      if (dia >= 1 && dia <= 31) {
        const semana = Math.min(4, Math.floor((dia - 1) / 7));
        if (esTurnoAtendido(t, cobroTurno(t))) semanas[semana]++;
        ingresosPorSemana[semana] += comision;
      }
      if (t.fecha) {
        ventasPorDia[t.fecha] = ventasPorDia[t.fecha] || { volumen: 0 };
        ventasPorDia[t.fecha].volumen += comision;
      }
    });
    const turnosHoy = turnosMes.filter(t => t.fecha === hoyEmpleado).sort((a,b) => a.hora.localeCompare(b.hora) || String(a.id).localeCompare(String(b.id)));
    const turnosHoyConfirmados = turnosMes.filter(t => t.fecha === hoyEmpleado && esTurnoContable(t) && t.estado !== "cancelado");
    const mostrarCobro = turno => {
      const cobro = cobroTurno(turno);
      const inicio = Date.parse(turno.fecha + "T" + turno.hora + "-03:00");
      return { ...resumenCobroTurno(turno, cobro.finalizado, cobro.fin),
        duracion: Number.isFinite(cobro.fin - inicio) ? Math.max(0, (cobro.fin - inicio) / 60000) : 0,
        monto_pendiente_local: saldoDelTurno(turno) / 100,
        ausente: Boolean(turno.ausente || turno.estado === "no_asistio"),
        duracion_reservada: Number(turno.duracion_reservada) || 0 };
    };

    res.json({
      success: true,
      sucursal_admin: await sucursalesApp.resolverAdmin(req),
      perfil: {
        id: miembro.id,
        nombre: miembro.nombre,
        apellido: miembro.apellido,
        color: miembro.color,
        foto_url: miembro.foto_url,
        puede_configurar_horarios: !!miembro.puede_configurar_horarios,
        puede_recibir_pagos_personales: !!miembro.puede_recibir_pagos_personales,
        puede_crear_servicios: !!miembro.puede_crear_servicios,
        puede_registrar_turnos_manuales: !!miembro.puede_registrar_turnos_manuales,
      },
      turnos: (turnosFechaRes.data ?? turnos).map((turno) => ({
        id: turno.id,
        fecha: turno.fecha,
        hora: String(turno.hora || "").slice(0, 5),
        cliente: `${turno.nombre || ""}${turno.apellido ? ` ${turno.apellido}` : ""}`.trim() || "Cliente",
        telefono: turno.telefono || null,
        email: turno.email || null,
        servicio: turno.servicio_nombre || "Turno",
        estado: turno.estado,
        notas: turno.notas || null,
        precio_cobrado: Number(turno.precio_cobrado || 0),
        monto_pagado: Number(turno.monto_pagado || 0),
        ...mostrarCobro(turno),
        metodo_pago: turno.metodo_pago || null,
        pago_estado: turno.pago_estado || "sin_pago",
        tipo_cobro: turno.tipo_cobro || null,
        porcentaje_sena: turno.porcentaje_sena || null,
        extras: turno.extras || [],
        equipo_nombre: turno.equipo_nombre || null,
        tiene_comprobante: !!turno.comprobante_path,
        tc_gastados: Number(turno.tc_gastados || 0),
      })),
      servicios,
      clientes,
      inicio: {
        turnos: reservasMes.length,
        turnos_atendidos: resumen.atendidos,
        ingresos: ingresosMes,
        comision_por_servicio: miembro.puede_recibir_pagos_personales ? 100 : miembro.comision_por_servicio,
        clientes: clientesMes,
        ticket_promedio: resumen.comisionPromedio,
        comision_promedio: resumen.comisionPromedio,
        turnos_hoy: turnosHoyConfirmados.length,
        stats: {
          chartData: semanas.map((turnos, i) => ({ label: `Sem ${i + 1}`, turnos, ingresos: ingresosPorSemana[i] })),
          ventasPorDia,
          serviciosMasPedidos,
          clientesRecientes,
          turnosLista: turnosHoy.map((t) => ({
            id: t.id, fecha: t.fecha, hora: String(t.hora || "").slice(0, 5),
            nombre: t.nombre, apellido: t.apellido, servicio: t.servicio_nombre,
            cliente: [t.nombre, t.apellido].filter(Boolean).join(" ") || "Cliente",
            estado: t.estado, precio_cobrado: Number(t.precio_cobrado || 0), monto_pagado: Number(t.monto_pagado || 0),
            pago_estado: t.pago_estado || "sin_pago", metodo_pago: t.metodo_pago || null,
            ...mostrarCobro(t),
          })),
        },
      },
    });
  } catch (e) {
    console.error("Error cargando resumen de empleado:", e.message);
    res.status(500).json({ success: false, error: "No se pudo cargar tu panel." });
  }
});

// El empleado administra únicamente los servicios que tiene vinculados.
// El titular conserva acceso completo por las rutas /admin existentes.
app.post("/empleado/:slug/servicios/upload-imagen", requireAuth, (req, res, next) => {
  upload.single("imagen")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const miembro = req.empleado;
    if (!miembro || miembro.slug !== slug) return res.status(403).json({ success: false, error: "No autorizado." });
    if (!miembro.puede_crear_servicios) return res.status(403).json({ success: false, error: "El titular no habilitó la edición de servicios." });
    if (!req.file) return res.status(400).json({ success: false, error: "No se recibió imagen." });
    const ext = req.file.mimetype === "image/png" ? "png" : req.file.mimetype === "image/webp" ? "webp" : "jpg";
    const fileName = `${slug}/equipo/${miembro.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("servicios").upload(fileName, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from("servicios").getPublicUrl(fileName);
    res.json({ success: true, url: data.publicUrl });
  } catch (e) {
    console.error("Error upload imagen servicio empleado:", e.message);
    res.status(500).json({ success: false, error: "No se pudo subir la imagen." });
  }
});

app.post("/empleado/:slug/servicios", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const miembro = req.empleado;
    if (!miembro || miembro.slug !== slug) return res.status(403).json({ success: false, error: "No autorizado." });
    if (!miembro.puede_crear_servicios) return res.status(403).json({ success: false, error: "El titular no habilitó la creación de servicios." });
    const { nombre, descripcion, duracion, precio, capacidad, imagen_url } = req.body || {};
    const quoteMode = await esAgendaPresupuesto(slug);
    const errorValidacion = validarServicioBody({ nombre, precio }, quoteMode);
    if (errorValidacion) return res.status(400).json({ success: false, error: errorValidacion });
    if (descripcion !== undefined && descripcion !== null && largoDescripcionServicio(descripcion) > 1000)
      return res.status(400).json({ success: false, error: "La descripción es demasiado larga." });
    if (imagen_url !== undefined && imagen_url !== null && (typeof imagen_url !== "string" || imagen_url.length > 2048 || !/^https:\/\//i.test(imagen_url)))
      return res.status(400).json({ success: false, error: "La foto debe ser una URL HTTPS válida." });
    const dur = parseInt(duracion, 10);
    const cap = parseInt(capacidad, 10);
    // Si el catálogo ya tiene un servicio del mismo nombre, el empleado lo
    // reutiliza y personaliza el vínculo; nunca crea duplicados por nombre.
    const { data: existente, error: existenteError } = await supabase.from("servicios")
      .select("id, nombre, descripcion, duracion, duracion_variable, precio, capacidad, activo, orden, owner_equipo_id")
      .eq("slug", slug).eq("owner_equipo_id", miembro.id).ilike("nombre", nombre.trim()).limit(1).maybeSingle();
    if (existenteError) throw existenteError;
    let servicio = existente;
    let servicioCreadoAhora = false;
    let servicioError = null;
    if (!servicio) {
      const creado = await supabase.from("servicios").insert([{
      slug,
      owner_equipo_id: miembro.id,
      nombre: nombre.trim(),
      descripcion: `${imagen_url ? `[img:${imagen_url}]` : ""}${descripcion?.trim() || ""}` || null,
      duracion: Number.isFinite(dur) && dur > 0 ? dur : 30,
      duracion_variable: duracion === null,
      precio: quoteMode ? 0 : Number(precio),
      capacidad: Number.isFinite(cap) && cap > 0 ? cap : 1,
      orden: 0,
      activo: "true",
      }]).select("id, nombre, descripcion, duracion, duracion_variable, precio, capacidad, activo, orden, owner_equipo_id").single();
      servicio = creado.data;
      servicioError = creado.error;
      servicioCreadoAhora = !creado.error && !!creado.data;
    }
    if (servicioError) throw servicioError;
    const { data: vinculoExistente, error: vinculoError } = await supabase.from("servicio_equipo")
      .select("servicio_id").eq("servicio_id", servicio.id).eq("equipo_id", miembro.id).maybeSingle();
    if (vinculoError) throw vinculoError;
    if (vinculoExistente) return res.status(409).json({ success: false, error: "Ya tenés este servicio en tu agenda." });
    const orden = Number(req.body?.orden);
    const { error: linkError } = await supabase.from("servicio_equipo").insert(
      [{ servicio_id: servicio.id, equipo_id: miembro.id, precio_override: quoteMode ? null : Number(precio), imagen_url_override: imagen_url || null, orden_override: Number.isInteger(orden) && orden >= 0 ? orden : null }]
    );
    if (linkError) {
      if (servicioCreadoAhora) await supabase.from("servicios").delete().eq("id", servicio.id).eq("slug", slug);
      throw linkError;
    }
    const {data:productos,error:productosError}=await supabase.from("extras").select("id").eq("slug",slug).or(`owner_equipo_id.is.null,owner_equipo_id.eq.${miembro.id}`);if(productosError)throw productosError;
    if(productos?.length){const {error:pe}=await supabase.from("servicio_extras").upsert(productos.map(x=>({servicio_id:servicio.id,extra_id:x.id})),{onConflict:"servicio_id,extra_id"});if(pe)throw pe;}
    invalidateCache(slug);
    res.status(201).json({ success: true, servicio: {
      ...servicio,
      perfil_propio: servicio.owner_equipo_id === miembro.id,
      profesionales: (await catalogoConProfesionales(slug,[servicio],"servicio"))[0].profesionales,
      precio: quoteMode ? 0 : Number(precio),
      imagen_url: imagen_url || null,
      orden: Number.isFinite(Number(req.body?.orden)) ? Number(req.body.orden) : (servicio.orden || 0),
      activo: isActivo(servicio.activo),
    } });
  } catch (e) {
    console.error("Error creando servicio de empleado:", e.message);
    res.status(e.code === "P0001" && /^Límite de /.test(e.message) ? 409 : 500).json({ success: false, error: e.code === "P0001" && /^Límite de /.test(e.message) ? e.message : "No se pudo crear el servicio." });
  }
});

app.put("/empleado/:slug/servicios/:id", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { id } = req.params;
    const miembro = req.empleado;
    if (!miembro || miembro.slug !== slug) return res.status(403).json({ success: false, error: "No autorizado." });
    if (!miembro.puede_crear_servicios) return res.status(403).json({ success: false, error: "El titular no habilitó la edición de servicios." });
    const { data: servicio, error: servicioError } = await supabase.from("servicios")
      .select("id, slug, nombre, descripcion, duracion, duracion_variable, precio, capacidad, activo, orden, owner_equipo_id")
      .eq("id", id).eq("slug", slug).maybeSingle();
    if (servicioError) throw servicioError;
    if (!servicio) return res.status(404).json({ success: false, error: "Servicio no encontrado." });
    if (servicio.owner_equipo_id && servicio.owner_equipo_id !== miembro.id)
      return res.status(404).json({ success: false, error: "Servicio no encontrado en tu perfil." });
    const { data: asignacion, error: asignacionError } = await supabase.from("servicio_equipo")
      .select("servicio_id, precio_override, imagen_url_override, orden_override").eq("servicio_id", id).eq("equipo_id", miembro.id).maybeSingle();
    if (asignacionError) throw asignacionError;
    if (!asignacion) return res.status(404).json({ success: false, error: "Este servicio no está asignado a tu agenda." });
    const body = req.body || {}, camposPropios = {}, update = {};
    if (servicio.owner_equipo_id === miembro.id) {
      if (body.nombre !== undefined && typeof body.nombre !== "string")
        return res.status(400).json({ success: false, error: "Nombre inválido." });
      const validation = validarServicioBody({ nombre: body.nombre ?? servicio.nombre, precio: body.precio ?? servicio.precio }, await esAgendaPresupuesto(slug));
      if (validation) return res.status(400).json({ success: false, error: validation });
      if (body.nombre !== undefined) camposPropios.nombre = body.nombre.trim();
      if (body.activo !== undefined) {
        if (![true, false, "true", "false"].includes(body.activo)) return res.status(400).json({success:false,error:"Estado inválido."});
        camposPropios.activo = isActivo(body.activo) ? "true" : "false";
      }
      if (body.descripcion !== undefined) {
        if ((body.descripcion !== null && typeof body.descripcion !== "string") || largoDescripcionServicio(body.descripcion) > 1000)
          return res.status(400).json({ success: false, error: "Descripción inválida o demasiado larga." });
        camposPropios.descripcion = body.descripcion;
      }
      for (const key of ["duracion", "capacidad"]) {
        if (body[key] !== undefined && (key !== "duracion" || body[key] !== null)) {
          const n = Number(body[key]);
          if (!Number.isInteger(n) || n < 1 || n > 10000)
            return res.status(400).json({ success: false, error: "Duración o capacidad inválida." });
          camposPropios[key] = n;
        }
      }
      if (body.duracion !== undefined) camposPropios.duracion_variable = body.duracion === null;
    }
    const { precio, imagen_url, orden } = body;
    if (precio !== undefined) {
      const precioNum = Number(precio);
      if (!Number.isFinite(precioNum) || precioNum < 0 || precioNum > 100000000) return res.status(400).json({ success: false, error: "Precio inválido." });
      update.precio_override = precioNum;
    }
    if (imagen_url !== undefined) {
      if (imagen_url !== null && (typeof imagen_url !== "string" || imagen_url.length > 2048 || (imagen_url && !/^https:\/\//i.test(imagen_url)))) return res.status(400).json({ success: false, error: "La URL de la foto debe ser HTTPS." });
      update.imagen_url_override = imagen_url || null;
    }
    if (orden !== undefined) {
      const ordenNum = Number(orden);
      if (!Number.isInteger(ordenNum) || ordenNum < 0 || ordenNum > 100000) return res.status(400).json({ success: false, error: "Orden inválido." });
      update.orden_override = ordenNum;
    }
    if (!Object.keys(update).length && !Object.keys(camposPropios).length)
      return res.status(400).json({ success: false, error: "No hay campos para actualizar." });
    // Validate every field and assignment before either write. Name/duration-
    // only edits of private services are valid even with no price override.
    let vinculo = asignacion;
    if (Object.keys(update).length) {
      const { data, error } = await supabase.from("servicio_equipo")
        .update(update).eq("servicio_id", id).eq("equipo_id", miembro.id)
        .select("servicio_id, precio_override, imagen_url_override, orden_override").maybeSingle();
      if (error) throw error;
      if (!data) return res.status(409).json({ success: false, error: "La asignación cambió. Actualizá el catálogo." });
      vinculo = data;
    }
    if (Object.keys(camposPropios).length) {
      const { data, error } = await supabase.from("servicios").update(camposPropios)
        .eq("slug", slug).eq("id", id).eq("owner_equipo_id", miembro.id).select("id").maybeSingle();
      if (error) throw error;
      if (!data) return res.status(409).json({ success: false, error: "El servicio cambió. Actualizá el catálogo." });
      Object.assign(servicio, camposPropios);
    }
    invalidateCache(slug);
    res.json({ success: true, servicio: {
      ...servicio,
      perfil_propio: servicio.owner_equipo_id === miembro.id,
      precio: vinculo.precio_override !== null ? Number(vinculo.precio_override) : Number(servicio.precio || 0),
      imagen_url: vinculo.imagen_url_override || null,
      orden: vinculo.orden_override !== null ? vinculo.orden_override : servicio.orden,
      activo: isActivo(servicio.activo),
    } });
  } catch (e) {
    console.error("Error editando servicio de empleado:", e.message);
    res.status(500).json({ success: false, error: "No se pudo actualizar el servicio." });
  }
});

app.delete("/empleado/:slug/servicios/:id", requireAuth, requireEmployeeCatalog, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { id } = req.params;
    const miembro = req.empleado;
    if (!miembro || miembro.slug !== slug) return res.status(403).json({ success: false, error: "No autorizado." });
    const { data: servicio, error: servicioError } = await supabase.from("servicios")
      .select("id,owner_equipo_id").eq("id", id).eq("slug", slug).maybeSingle();
    if (servicioError) throw servicioError;
    if (!servicio || (servicio.owner_equipo_id && servicio.owner_equipo_id !== miembro.id))
      return res.status(404).json({ success: false, error: "Servicio no encontrado." });
    const { data: vinculo, error: vinculoError } = await supabase.from("servicio_equipo")
      .select("servicio_id").eq("servicio_id", id).eq("equipo_id", miembro.id).maybeSingle();
    if (vinculoError) throw vinculoError;
    if (!vinculo) return res.status(404).json({ success: false, error: "Servicio no encontrado." });
    // Desvincular a un empleado no modifica el servicio compartido.
    const { error } = await supabase.from("servicio_equipo").delete().eq("servicio_id", id).eq("equipo_id", miembro.id);
    if (error) throw error;
    invalidateCache(slug);
    res.json({ success: true });
  } catch (e) {
    console.error("Error eliminando servicio de empleado:", e.message);
    res.status(500).json({ success: false, error: "No se pudo quitar el servicio." });
  }
});

// Configuración de horarios y cobros propia del empleado. Los valores nulos
// heredan el valor del negocio hasta que el integrante los personalice.
app.get("/empleado/:slug/config", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const miembro = req.empleado;
    if (!miembro || miembro.slug !== slug) return res.status(403).json({ success: false, error: "No autorizado." });
    const [miembroRes, negocioRes] = await Promise.all([
      supabase.from("equipo").select("sucursal_id,sucursales_ids,horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos, mp_access_token, puede_configurar_horarios, puede_recibir_pagos_personales, puede_crear_servicios")
        .eq("id", miembro.id).eq("slug", slug).single(),
      supabase.from("usuarios").select("business_name, plan, estado_suscripcion, horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos, mp_access_token")
        .eq("slug", slug).single(),
    ]);
    if (miembroRes.error) throw miembroRes.error;
    if (negocioRes.error) throw negocioRes.error;
    const personal = miembroRes.data;
    const negocio = negocioRes.data;
    const keys = ["horarios", "excepciones", "anticipacion_minutos", "metodo_pago", "porcentaje_sena", "acepta_transferencia", "acepta_efectivo", "datos_bancarios", "agenda_sin_pagos"];
    const settings = {};
    const heredados = {};
    const puedeConfigurarHorarios = !!personal.puede_configurar_horarios;
    const puedeConfigurarPagos = !!personal.puede_recibir_pagos_personales;
    keys.forEach((key) => {
      const correspondePermiso = ["horarios", "excepciones", "anticipacion_minutos"].includes(key)
        ? puedeConfigurarHorarios
        : puedeConfigurarPagos;
      const propio = correspondePermiso && personal[key] !== null && personal[key] !== undefined;
      settings[key] = propio ? personal[key] : negocio[key];
      heredados[key] = !propio;
    });
    if(!mediosOfflinePermitidos(negocio)) {
      settings.acepta_transferencia=false;settings.acepta_efectivo=false;settings.datos_bancarios={};settings.agenda_sin_pagos=false;
      if(!settings.metodo_pago || settings.metodo_pago === "none")settings.metodo_pago="total";
    }
    settings.horarios = settings.horarios || {};
    settings.excepciones = settings.excepciones || [];
    settings.datos_bancarios = settings.datos_bancarios || {};
    settings.anticipacion_minutos = Number(settings.anticipacion_minutos) || ANTICIPACION_MINUTOS_DEFAULT;
    settings.plan = negocio.plan;
    settings.estado_suscripcion = negocio.estado_suscripcion;
    settings.business_name = negocio.business_name;
    settings.mp_personal_conectado = !!personal.mp_access_token;
    settings.mp_cuenta_negocio_disponible = !!negocio.mp_access_token;
    settings.mp_status = personal.mp_access_token ? "Conectado" : "Desconectado";
    settings.puede_configurar_horarios = !!personal.puede_configurar_horarios;
    settings.puede_recibir_pagos_personales = !!personal.puede_recibir_pagos_personales;
    settings.puede_crear_servicios = !!personal.puede_crear_servicios;
    settings.heredados = heredados;
    settings.sucursales_horario = puedeConfigurarHorarios ? await sucursalesApp.sedesParaHorarios(slug, personal) : [];
    res.json({ success: true, settings });
  } catch (e) {
    console.error("Error cargando configuración del empleado:", e.message);
    res.status(500).json({ success: false, error: "No se pudo cargar tu configuración." });
  }
});

async function actualizarConfigEquipo(slug, equipoId, body, puedeElegirSede = true) {
  const fields = ["horarios", "excepciones", "anticipacion_minutos", "metodo_pago", "porcentaje_sena", "acepta_transferencia", "acepta_efectivo", "datos_bancarios", "agenda_sin_pagos"];
  const update = {};
  fields.forEach((key) => { if (body[key] !== undefined) update[key] = body[key]; });
  // El editor trabaja con un mapa {fecha: excepción}; la base de datos y
  // el motor de disponibilidad guardan la lista normalizada [{fecha,...}].
  if (update.excepciones && !Array.isArray(update.excepciones) && typeof update.excepciones === "object") {
    update.excepciones = Object.entries(update.excepciones).map(([fecha, exc]) => ({
      fecha,
      type: exc?.type || "block",
      ...(Array.isArray(exc?.slots) ? { slots: exc.slots } : {}),
      ...(exc?.sucursal_id !== undefined ? { sucursal_id: exc.sucursal_id } : {}),
    }));
  }
  if (!Object.keys(update).length) return { error: "No hay cambios para guardar." };
  if (update.horarios !== undefined && !validarHorarios(update.horarios)) return { error: "Formato de horarios inválido." };
  if (update.excepciones !== undefined && !validarExcepciones(update.excepciones)) return { error: "Formato de excepciones inválido." };
  const sedes = [...Object.values(update.horarios || {}), ...(update.excepciones || [])]
    .map(cambio => cambio?.sucursal_id).filter(id => id !== undefined);
  if (sedes.length || (!puedeElegirSede && (update.horarios || update.excepciones))) {
    const { data: miembro, error } = await supabase.from("equipo").select("sucursal_id,sucursales_ids")
      .eq("slug", slug).eq("id", equipoId).single();
    if (error) throw error;
    const asignadas = sedesDelProfesional(miembro);
    if (!puedeElegirSede && (asignadas.length > 1 || sedes.length))
      return { error: "El titular o el profesional configura el horario entre varias sucursales." };
    if (sedes.some(id => !asignadas.includes(id)))
      return { error: "Elegí una sucursal asignada al profesional." };
  }
  if (update.anticipacion_minutos !== undefined) {
    const val = Number(update.anticipacion_minutos);
    if (!Number.isInteger(val) || val < 1 || val > ANTICIPACION_MINUTOS_MAX) return { error: "La anticipación debe ser entre 1 minuto y 30 días." };
    update.anticipacion_minutos = val;
  }
  if (update.metodo_pago !== undefined && update.metodo_pago !== null && !["none", "sena", "total"].includes(update.metodo_pago)) return { error: "Método de pago inválido." };
  if (update.porcentaje_sena !== undefined && update.porcentaje_sena !== null) {
    const val = Number(update.porcentaje_sena);
    if (!Number.isInteger(val) || val < 20 || val > 100) return { error: "Porcentaje de seña inválido." };
    update.porcentaje_sena = val;
  }
  for (const key of ["acepta_transferencia", "acepta_efectivo", "agenda_sin_pagos"]) {
    if (update[key] !== undefined && update[key] !== null && typeof update[key] !== "boolean") return { error: `Valor inválido para ${key}.` };
  }
  if (update.datos_bancarios !== undefined && update.datos_bancarios !== null && !validarDatosBancarios(update.datos_bancarios)) return { error: "Datos bancarios inválidos." };
  if (update.agenda_sin_pagos === true) {
    const { data: negocio, error } = await supabase.from("usuarios").select("plan").eq("slug", slug).single();
    if (error) throw error;
    if (!mediosOfflinePermitidos(negocio)) return { error: "La agenda sin cobro está disponible en Básico y Premium." };
  }
  if(["metodo_pago","acepta_transferencia","acepta_efectivo","datos_bancarios"].some(key=>update[key]!==undefined)) {
    const {data:negocio,error}=await supabase.from("usuarios").select("plan,estado_suscripcion").eq("slug",slug).single();
    if(error)throw error;
    if(!mediosOfflinePermitidos(negocio)) {
      update.acepta_transferencia=false;update.acepta_efectivo=false;update.datos_bancarios={};
      if(update.metodo_pago === "none")update.metodo_pago="total";
    }
  }
  const { error } = await supabase.from("equipo").update(update).eq("id", equipoId).eq("slug", slug).eq("es_dueño", false);
  if (error) throw error;
  invalidateCache(slug);
  return { success: true };
}

app.put("/empleado/:slug/config", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const miembro = req.empleado;
    if (!miembro || miembro.slug !== slug) return res.status(403).json({ success: false, error: "No autorizado." });
    const body = req.body || {};
    if (!miembro.puede_configurar_horarios && ["horarios", "excepciones", "anticipacion_minutos"].some((k) => body[k] !== undefined))
      return res.status(403).json({ success: false, error: "El titular no habilitó la configuración de horarios." });
    if (!miembro.puede_recibir_pagos_personales && ["metodo_pago", "porcentaje_sena", "acepta_transferencia", "acepta_efectivo", "datos_bancarios", "agenda_sin_pagos"].some((k) => body[k] !== undefined))
      return res.status(403).json({ success: false, error: "El titular no habilitó la configuración de pagos de este integrante." });
    const result = await actualizarConfigEquipo(slug, miembro.id, body);
    if (result.error) return res.status(400).json({ success: false, error: result.error });
    res.json({ success: true });
  } catch (e) {
    console.error("Error guardando configuración del empleado:", e.message);
    res.status(500).json({ success: false, error: "No se pudo guardar la configuración." });
  }
});

// El titular puede ajustar los mismos campos de cualquier integrante desde
// Equipo; el administrador de sucursal sólo puede modificar disponibilidad
// de integrantes de su sede. requireAuth bloquea los campos de cobro.
app.put("/admin/equipo/:id/config", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.body?.slug || req.auth.slug);
    if (req.auth.rol !== "superadmin" && slug !== req.auth.slug) return res.status(403).json({ success: false, error: "No autorizado." });
    const { data: miembro, error } = await supabase.from("equipo").select("id")
      .eq("id", req.params.id).eq("slug", slug).eq("es_dueño", false).maybeSingle();
    if (error) throw error;
    if (!miembro) return res.status(404).json({ success: false, error: "Integrante no encontrado." });
    const result = await actualizarConfigEquipo(slug, miembro.id, req.body || {}, !req.sucursalAdmin);
    if (result.error) return res.status(400).json({ success: false, error: result.error });
    res.json({ success: true });
  } catch (e) {
    console.error("Error guardando configuración desde Equipo:", e.message);
    res.status(500).json({ success: false, error: "No se pudo guardar la configuración del integrante." });
  }
});

// ══════════════════════════════════════════════════════════════
// FINANZAS DEL NEGOCIO — ingresos brutos, gastos y balance estimado
// ══════════════════════════════════════════════════════════════
const FINANZAS_CATEGORIAS = new Set(["productos", "alquiler", "servicios", "personal", "impuestos", "marketing", "mantenimiento", "otros"]);
const fechaISOValida = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const numeroMesDias = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

function promocionesAsync(handler) { return (req,res) => Promise.resolve(handler(req,res)).catch(e => { console.error("Error de promociones:",e.code || e.message);res.status(e.code === "P0001" && /^Límite de /.test(e.message) ? 409 : 500).json({success:false,error:e.code === "P0001" && /^Límite de /.test(e.message) ? e.message : "No se pudo completar la operación de promociones."}); }); }
// Gestión de promociones del titular. Precios y pertenencia verificados en el servidor.
function promocionesValidar(body) {
  const {nombre,tipo,items,descuento_tipo,valor,fecha_inicio,fecha_fin}=body || {};
  if (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 100 || !['combo','descuento'].includes(tipo)) throw new Error('Revisá el nombre y el tipo de promoción.');
  if (!fechaISOValida(fecha_inicio) || !fechaISOValida(fecha_fin) || fecha_fin < fecha_inicio) throw new Error('Elegí una fecha de inicio y una fecha de fin válidas.');
  if (!Array.isArray(items) || !items.length || items.length > 30) throw new Error('Seleccioná los elementos de la promoción.');
  const keys=new Set();
  for(const item of items) {
    if(!item || !['servicio','producto'].includes(item.tipo) || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) || !Number.isInteger(item.cantidad) || item.cantidad < 1 || item.cantidad > 99 || keys.has(item.tipo+':'+item.id)) throw new Error('Revisá los elementos y sus cantidades.');
    keys.add(item.tipo+':'+item.id);
  }
  if(tipo === 'descuento' && (items.length !== 1 || items[0].tipo !== 'servicio' || items[0].cantidad !== 1)) throw new Error('El descuento individual debe aplicarse a un único servicio.');
  if(tipo === 'combo' && items.reduce((sum,item)=>sum+item.cantidad,0)<2) throw new Error('Un combo debe incluir al menos dos servicios o productos.');
  if(!['porcentaje','precio_final'].includes(descuento_tipo) || typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0 || valor > 100000000000 || (descuento_tipo === 'porcentaje' && valor >= 100)) throw new Error('Ingresá un porcentaje entre 0 y 100 o un precio final válido.');
  const dias_semana=normalizePromoDays(body.dias_semana);
  if(!promoHasMatchingDate({fecha_inicio,fecha_fin,dias_semana}))throw new Error('No hay ningún día seleccionado dentro de la vigencia. Revisá los días o las fechas.');
  const hora_desde=body.hora_desde || null,hora_hasta=body.hora_hasta || null;
  if((hora_desde !== null || hora_hasta !== null) && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora_desde || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora_hasta || '') || hora_desde >= hora_hasta))throw new Error('Elegí una hora de inicio y fin válidas para la promoción.');
  const presentacion = {};
  if (Object.hasOwn(body, "descripcion")) {
    if (typeof body.descripcion !== "string" || body.descripcion.length > 2000) throw new Error("La descripción admite hasta 2000 caracteres.");
    presentacion.descripcion = body.descripcion.trim();
  }
  if (Object.hasOwn(body, "imagen_url")) {
    const url = body.imagen_url;
    if (typeof url !== "string" || url.length > 2048 || (url && !/^https:\/\//i.test(url))) throw new Error("La imagen debe tener una URL HTTPS válida.");
    presentacion.imagen_url = url || null;
  }
  return {...presentacion,nombre:nombre.trim(),tipo,items,descuento_tipo,valor,fecha_inicio,fecha_fin,dias_semana,hora_desde,hora_hasta,activo:body.activo !== false};
}
async function promocionesPreparar(slug,body,equipoId=null) {
  let datos;try{datos=promocionesValidar(body);}catch(e){e.promoValidacion=true;throw e;}const items=[];
  for(const item of datos.items) {
    const {data,error}=await supabase.from(item.tipo === 'servicio' ? 'servicios' : 'extras').select('id,nombre,precio,activo,owner_equipo_id').eq('slug',slug).eq('id',item.id).maybeSingle();
    if(error) throw error;
    if(!data || !isActivo(data.activo)) {const e=new Error('Uno de los elementos ya no está disponible en tu catálogo.');e.promoValidacion=true;throw e;}
    if(data.owner_equipo_id && data.owner_equipo_id !== equipoId)throw promoError("Ese elemento pertenece a otro profesional.");
    if(equipoId && item.tipo === "servicio") {const {data:v,error:ve}=await supabase.from("servicio_equipo").select("precio_override").eq("servicio_id",item.id).eq("equipo_id",equipoId).maybeSingle();if(ve)throw ve;if(!v)throw promoError("El servicio no está asignado a tu perfil.");if(v.precio_override != null)data.precio=Number(v.precio_override);}
    items.push({tipo:item.tipo,id:data.id,cantidad:item.cantidad,nombre:data.nombre,precio:Number(data.precio)});
  }
  const precio_original=Math.round(items.reduce((sum,item)=>sum+item.precio*item.cantidad,0)*100)/100;
  const precio_final=Math.round((datos.descuento_tipo === 'porcentaje' ? precio_original*(1-datos.valor/100) : datos.valor)*100)/100;
  if(!Number.isFinite(precio_original) || precio_original <= 0 || !Number.isFinite(precio_final) || precio_final <= 0 || precio_final >= precio_original) {const e=new Error('El precio promocional debe ser mayor a cero y menor al precio original.');e.promoValidacion=true;throw e;}
  return {...datos,slug,items,precio_original,precio_final,updated_at:new Date().toISOString()};
}
async function requirePromocionesPlan(req,res,next) {
  try {
    const {data,error}=await supabase.from("usuarios").select("plan").eq("slug",cleanSlug(req.params.slug)).maybeSingle();
    if(error)throw error;
    if(!data || !PLANES_VALIDOS.includes(data.plan)) return res.status(403).json({success:false,codigo:"plan_requerido",error:"Plan no disponible."});
    next();
  }catch{return res.status(500).json({success:false,error:"No pudimos verificar tu plan."});}
}
app.get('/admin/promociones/:slug',requireAuth,requirePromocionesPlan,promocionesAsync(async(req,res)=>{
  const {data,error}=await branchPanel.from(req, 'promociones').select('*').eq('slug',cleanSlug(req.params.slug)).order('created_at',{ascending:false});
  if(error) return res.status(500).json({success:false,error:error.code === '42P01' || error.code === 'PGRST205' ? 'Falta instalar Promociones.sql en Supabase.' : 'No se pudieron cargar las promociones.'});
  res.json({success:true,dias_semana_habilitado:true,promociones:await catalogoConProfesionales(cleanSlug(req.params.slug),data || [],"promo",req)});
}));
async function promocionesGuardar(req,res) {
  try {
    const slug=cleanSlug(req.params.slug);let datos,body=req.body;
    try {promocionesValidar(req.body);} catch(e) {return res.status(400).json({success:false,error:e.message});}
    let ownerId=req.empleado?.id || null;
    if(req.params.id){
      const {data:existing,error:xe}=await branchPanel.from(req, 'promociones').select('*').eq('slug',slug).eq('id',req.params.id).maybeSingle();if(xe)throw xe;
      if(!existing || (req.empleado && existing.owner_equipo_id !== req.empleado.id))return res.status(404).json({success:false,error:'Promoción no encontrada en tu perfil.'});
      ownerId=existing.owner_equipo_id || null;
      // Older clients do not send this field; preserve an existing schedule.
      if(!Object.hasOwn(body,'dias_semana'))body={...body,dias_semana:existing.dias_semana ?? null};
      if(!Object.hasOwn(body,'hora_desde') && !Object.hasOwn(body,'hora_hasta'))body={...body,hora_desde:existing.hora_desde ? String(existing.hora_desde).slice(0,5) : null,hora_hasta:existing.hora_hasta ? String(existing.hora_hasta).slice(0,5) : null};
    }
    datos=await promocionesPreparar(slug,body,ownerId);
    datos.owner_equipo_id=ownerId;
    const write=()=>{
      let query=req.params.id ? branchPanel.from(req, 'promociones').update(datos).eq('slug',slug).eq('id',req.params.id) : branchPanel.from(req, 'promociones').insert(datos);
      if(req.params.id)query=ownerId ? query.eq('owner_equipo_id',ownerId) : query.is('owner_equipo_id',null);
      return query.select('*').maybeSingle();
    };
    let {data,error}=await write();
    if(error && ['PGRST204','42703'].includes(error.code) && /dias_semana/.test(error.message || '')) {
      if(datos.dias_semana !== null)return res.status(409).json({success:false,error:'La programación por días todavía no está habilitada. Contactá a soporte para activarla.'});
      // Keep daily promotions working while the optional migration is installed.
      delete datos.dias_semana;({data,error}=await write());
    }
    if(error) throw error;
    if(!data) return res.status(404).json({success:false,error:'No encontramos esa promoción.'});
    res.status(req.params.id ? 200 : 201).json({success:true,promocion:(await catalogoConProfesionales(slug,[data],"promo"))[0]});
  } catch(e) {console.error('Error guardando promoción:',e.code || e.message);const limited=e.code==='P0001' && /^Límite de /.test(e.message);res.status(limited ? 409 : e.promoValidacion ? 400 : 500).json({success:false,error:limited || e.promoValidacion ? e.message : 'No se pudo guardar la promoción. Revisá que Promociones.sql esté instalado.'});}
}
app.post('/admin/promociones/:slug',requireAuth,requirePromocionesPlan,promocionesGuardar);
app.put('/admin/promociones/:slug/:id',requireAuth,requirePromocionesPlan,promocionesGuardar);
async function promocionesEstado(req,res) {
  const slug=cleanSlug(req.params.slug),activo=req.body?.activo;
  if(!UUID_REGEX.test(String(req.params.id)) || typeof activo !== 'boolean')return res.status(400).json({success:false,error:'Revisá la promoción y el estado elegido.'});
  // New activation starts immediately and stays active until paused. Keep legacy
  // date columns populated because public booking flows still read them.
  const changes={activo,updated_at:new Date().toISOString(),...(activo ? {fecha_inicio:promoHoyArgentina(),fecha_fin:'2099-12-31'} : {})};
  let query=supabase.from('promociones').update(changes).eq('slug',slug).eq('id',req.params.id);
  if(req.empleado)query=query.eq('owner_equipo_id',req.empleado.id);
  const {data,error}=await query.select('*').maybeSingle();if(error)throw error;
  if(!data)return res.status(404).json({success:false,error:'No encontramos esa promoción en tu catálogo.'});
  res.json({success:true,promocion:(await catalogoConProfesionales(slug,[data],"promo"))[0]});
}
app.put('/admin/promociones/:slug/:id/estado',requireAuth,requirePromocionesPlan,promocionesAsync(promocionesEstado));
app.delete('/admin/promociones/:slug/:id',requireAuth,requirePromocionesPlan,promocionesAsync(async(req,res)=>{
  const {data,error}=await supabase.from('promociones').delete().eq('slug',cleanSlug(req.params.slug)).eq('id',req.params.id).select('id').maybeSingle();
  if(error) return res.status(500).json({success:false,error:'No se pudo eliminar la promoción.'});
  if(!data) return res.status(404).json({success:false,error:'No encontramos esa promoción.'});
  res.json({success:true});
}));


app.get('/empleado/:slug/promociones',requireAuth,requireEmployeeCatalog,requirePromocionesPlan,promocionesAsync(async(req,res)=>{
 const {data,error}=await supabase.from('promociones').select('*').eq('slug',cleanSlug(req.params.slug)).eq('owner_equipo_id',req.empleado.id).order('created_at',{ascending:false});if(error)throw error;res.json({success:true,dias_semana_habilitado:true,promociones:await catalogoConProfesionales(cleanSlug(req.params.slug),data || [],"promo")});
}));
app.post('/empleado/:slug/promociones',requireAuth,requireEmployeeCatalog,requirePromocionesPlan,promocionesGuardar);
app.put('/empleado/:slug/promociones/:id',requireAuth,requireEmployeeCatalog,requirePromocionesPlan,promocionesGuardar);
app.put('/empleado/:slug/promociones/:id/estado',requireAuth,requireEmployeeCatalog,requirePromocionesPlan,promocionesAsync(promocionesEstado));
app.delete('/empleado/:slug/promociones/:id',requireAuth,requireEmployeeCatalog,requirePromocionesPlan,promocionesAsync(async(req,res)=>{
 const {data,error}=await supabase.from('promociones').delete().eq('slug',cleanSlug(req.params.slug)).eq('owner_equipo_id',req.empleado.id).eq('id',req.params.id).select('id').maybeSingle();if(error)throw error;if(!data)return res.status(404).json({success:false,error:'Promoción no encontrada en tu perfil.'});res.json({success:true});
}));

async function contextoPromocionesEquipo(req,res) {
  const slug=cleanSlug(req.query?.slug || req.body?.slug || req.auth.slug), equipoId=req.params.id;
  if(!UUID_REGEX.test(String(equipoId))) {res.status(400).json({success:false,error:'Profesional inválido.'});return null;}
  if(req.auth.rol !== 'superadmin' && slug !== req.auth.slug){res.status(403).json({success:false,error:'No autorizado.'});return null;}
  const [{data:miembro,error:me},{data:negocio,error:ne}]=await Promise.all([
    supabase.from('equipo').select('id').eq('slug',slug).eq('id',equipoId).maybeSingle(),
    supabase.from('usuarios').select('plan').eq('slug',slug).maybeSingle()
  ]);
  if(me)throw me;if(ne)throw ne;
  if(!miembro){res.status(404).json({success:false,error:'Profesional no encontrado.'});return null;}
  if(!negocio || !PLANES_VALIDOS.includes(negocio.plan)){res.status(403).json({success:false,error:'Plan no disponible.'});return null;}
  return {slug,equipoId};
}
async function validarAsignacionPromo(slug,promo,equipoId) {
  if(promo.owner_equipo_id)throw promoError('Las promociones privadas permanecen en el perfil de su creador.');
  for(const item of promo.items || []){
    const {data:elemento,error:ee}=await supabase.from(item.tipo==='servicio' ? 'servicios' : 'extras').select('id,owner_equipo_id').eq('slug',slug).eq('id',item.id).maybeSingle();if(ee)throw ee;
    if(!elemento || (elemento.owner_equipo_id && elemento.owner_equipo_id !== equipoId))throw promoError('La promo contiene elementos de otro perfil o que ya no existen.');
    if(item.tipo==='servicio'){
      const {data:link,error:le}=await supabase.from('servicio_equipo').select('servicio_id').eq('servicio_id',item.id).eq('equipo_id',equipoId).maybeSingle();if(le)throw le;
      if(!link)throw promoError('Primero asignale a este profesional todos los servicios que incluye la promoción.');
    }
  }
}
app.get('/admin/equipo/:id/promociones-disponibles',requireAuth,promocionesAsync(async(req,res)=>{
  const context=await contextoPromocionesEquipo(req,res);if(!context)return;
  const {slug,equipoId}=context;
  const [{data:promos,error:pe},{data:links,error:le}]=await Promise.all([
    branchPanel.from(req, 'promociones').select('id,nombre,precio_final,activo,items,fecha_inicio,fecha_fin').eq('slug',slug).is('owner_equipo_id',null).order('created_at',{ascending:false}),
    branchPanel.from(req, 'promocion_equipo').select('promocion_id').eq('equipo_id',equipoId)
  ]);if(pe)throw pe;if(le)throw le;
  const selected=new Set((links || []).map(v=>v.promocion_id));
  res.json({success:true,promociones:(promos || []).map(p=>({...p,precio:Number(p.precio_final),vinculado:selected.has(p.id)}))});
}));
app.post('/admin/equipo/:id/promociones',requireAuth,promocionesAsync(async(req,res)=>{
  const context=await contextoPromocionesEquipo(req,res);if(!context)return;
  const {slug,equipoId}=context, promocionId=req.body?.promocion_id;
  if(!UUID_REGEX.test(String(promocionId)))return res.status(400).json({success:false,error:'Promoción inválida.'});
  const {data:promo,error:pe}=await branchPanel.from(req, 'promociones').select('*').eq('slug',slug).eq('id',promocionId).maybeSingle();if(pe)throw pe;
  if(!promo)return res.status(404).json({success:false,error:'Promoción no encontrada.'});
  try{await validarAsignacionPromo(slug,promo,equipoId);}catch(e){if(!e.promoValidacion)throw e;return res.status(400).json({success:false,error:e.message});}
  const {error}=await branchPanel.from(req, 'promocion_equipo').upsert({promocion_id:promocionId,equipo_id:equipoId},{onConflict:'promocion_id,equipo_id'});if(error)throw error;
  invalidateCache(slug);res.status(201).json({success:true});
}));
app.delete('/admin/equipo/:id/promociones/:promocionId',requireAuth,promocionesAsync(async(req,res)=>{
  const context=await contextoPromocionesEquipo(req,res);if(!context)return;
  const {slug,equipoId}=context, promocionId=req.params.promocionId;
  if(!UUID_REGEX.test(String(promocionId)))return res.status(400).json({success:false,error:'Promoción inválida.'});
  const {data:promo,error:pe}=await branchPanel.from(req, 'promociones').select('id,owner_equipo_id').eq('slug',slug).eq('id',promocionId).maybeSingle();if(pe)throw pe;
  if(!promo || promo.owner_equipo_id)return res.status(404).json({success:false,error:'Promoción no encontrada en el catálogo compartido.'});
  const {error}=await branchPanel.from(req, 'promocion_equipo').delete().eq('equipo_id',equipoId).eq('promocion_id',promocionId);if(error)throw error;
  invalidateCache(slug);res.json({success:true});
}));

// Cálculo compartido de cobros, comisiones y fin del turno.
const cobroTurno = crearCobroTurno([], 30);

registerCashClose({ app, supabase, branchPanel, requireAuth, cleanSlug, today: promoHoyArgentina, invalidateCache });

async function financeSummaryHandler(req, res, options={}) {
  try {
    const slug = cleanSlug(req.params.slug);
    const mes = String(req.query.mes || "");
    if (!/^\d{4}-\d{2}$/.test(mes) || Number(mes.slice(5)) < 1 || Number(mes.slice(5)) > 12) return res.status(400).json({ success: false, error: "Período inválido." });
    const desde = `${mes}-01`;
    const [anio, mesNumero] = mes.split("-").map(Number);
    const ultimoDia = numeroMesDias(anio, mesNumero);
    const hasta = `${mes}-${String(ultimoDia).padStart(2, "0")}`;
    if(options.readOnly!==true)await sincronizarCobroAutomatico(req, slug);
    const cargarPaginas = async (crearQuery) => {
      const filas = [];
      const maxPages=options.readOnly===true?5:50;
      for (let pagina = 0; pagina < maxPages; pagina++) {
        const { data, error } = await crearQuery().range(pagina * 1000, pagina * 1000 + 999);
        if (error) throw error;
        filas.push(...(data || []));
        if (!data || data.length < 1000) break;
        if(options.readOnly===true&&pagina===maxPages-1)throw Error("El período supera el límite de consulta de Otturn; revisalo en Finanzas.");
      }
      return filas;
    };
    const [turnosConsultados, gastosDb, equipo, cobroTurno] = await Promise.all([
      cargarPaginas(() => branchPanel.from(req, "turnos").select("id, estado, equipo_id, servicio_nombre," + camposIngreso + "," + camposCobroConComisiones).eq("slug", slug).gte("fecha", desde).lte("fecha", hasta).order("id", { ascending: true })),
      cargarPaginas(() => branchPanel.from(req, "finanzas_gastos").select("id, descripcion, categoria, monto, fecha, tipo, recurrente, recurrencia_hasta, created_at").eq("slug", slug).lte("fecha", hasta).order("fecha", { ascending: true })),
      cargarPaginas(() => branchPanel.from(req, "equipo").select("id, nombre, apellido, es_dueño, comision_por_servicio, puede_recibir_pagos_personales").eq("slug", slug).order("id")),
      cargarCobroTurno(supabase, slug),
    ]);
    // Defensa adicional: ningún turno fuera del mes entra en ingresos ni comisiones.
    const turnosDelPeriodo = (turnosConsultados || []).filter(t => {
      const fecha = String(t.fecha || "").slice(0, 10);
      return fecha >= desde && fecha <= hasta;
    });
    // Se atribuyen cobros y las comisiones reales al turno del período; una
    // reserva pendiente sin cobro no es una atención ni un ingreso.
    const turnos = turnosDelPeriodo;
    const gastos = [];
    for (const g of gastosDb || []) {
      const inicio = String(g.fecha).slice(0, 10);
      if (!g.recurrente) {
        if (inicio >= desde && inicio <= hasta) gastos.push({ ...g, fecha: inicio, monto: Number(g.monto), origen_recurrente: false });
        continue;
      }
      const inicioMes = inicio.slice(0, 7);
      const fin = g.recurrencia_hasta ? String(g.recurrencia_hasta).slice(0, 10) : hasta;
      if (inicioMes > mes || fin < desde) continue;
      const diaBase = Number(inicio.slice(8, 10));
      const fechaOcurrencia = `${mes}-${String(Math.min(diaBase, ultimoDia)).padStart(2, "0")}`;
      if (fechaOcurrencia >= inicio && fechaOcurrencia <= fin) gastos.push({ ...g, fecha: fechaOcurrencia, fecha_inicio: inicio, monto: Number(g.monto), origen_recurrente: true });
    }
    const porCategoria = {};
    for (const g of gastos) porCategoria[g.categoria] = (porCategoria[g.categoria] || 0) + Number(g.monto || 0);
    const colaboradores = new Map(equipo.filter(m => !m.es_dueño).map(m => [m.id, {
      id: m.id, nombre: [m.nombre, m.apellido].filter(Boolean).join(" "), servicios: new Map(),
      porcentaje: porcentajeEmpleado(m), configurado: m.puede_recibir_pagos_personales || m.comision_por_servicio != null,
    }]));
    const resumen = resumenFinanciero(turnos, cobroTurno);
    for (const turno of turnos) {
      const cobro = cobroFinanciero(turno, cobroTurno);
      const miembro = colaboradores.get(turno.equipo_id);
      const atendido = esTurnoAtendido(turno, cobro);
      if (!miembro || (!atendido && !cobro.bruto && !cobro.mp && !cobro.turnits)) continue;
      const nombre = turno.servicio_nombre || "Servicio";
      const servicio = miembro.servicios.get(nombre) || { nombre, turnos: 0, cobrado: 0, neto: 0, comision: 0 };
      servicio.turnos += Number(atendido);
      servicio.cobrado += cobro.bruto;
      servicio.neto += cobro.neto;
      servicio.comision += comisionEmpleado(cobro, miembro.porcentaje);
      miembro.servicios.set(nombre, servicio);
    }
    const detalleColaboradores = [...colaboradores.values()].filter(m => m.servicios.size).map(m => {
      const servicios = [...m.servicios.values()];
      return {
        id: m.id, nombre: m.nombre, comision_por_servicio: m.configurado ? m.porcentaje : null,
        cobrado: servicios.reduce((sum, servicio) => sum + servicio.cobrado, 0) / 100,
        neto: servicios.reduce((sum, servicio) => sum + servicio.neto, 0) / 100,
        liquidacion_estimada: servicios.reduce((sum, servicio) => sum + servicio.comision, 0) / 100,
        servicios: servicios.map(({ comision, ...servicio }) => ({ ...servicio, cobrado: servicio.cobrado / 100,
          neto: servicio.neto / 100, liquidacion_estimada: comision / 100 })),
      };
    });
    const comisionesMercadoPago = resumen.mp / 100;
    const comisionesTurnits = resumen.turnits / 100;
    const comisionesTotales = (resumen.mp + resumen.turnits) / 100;
    const ingresosBrutos = resumen.bruto / 100;
    const atendidos = turnos.filter(t => esTurnoAtendido(t, cobroTurno(t)));
    const ticket = resumen.ticket;
    const gastosManuales = gastos.reduce((s, g) => s + Number(g.monto || 0), 0);
    const gastosTotales = gastosManuales + comisionesTotales;
    const balance = ingresosBrutos - gastosTotales;
    const categorias = Object.entries(porCategoria).map(([categoria, total]) => ({ categoria, total, porcentajeGastos: gastosTotales > 0 ? Number(total) / gastosTotales * 100 : 0 }));
    if (comisionesMercadoPago > 0) categorias.push({ categoria: "comision_mercadopago", total: comisionesMercadoPago, porcentajeGastos: gastosTotales > 0 ? comisionesMercadoPago / gastosTotales * 100 : 0 });
    if (comisionesTurnits > 0) categorias.push({ categoria: "comision_turnits", total: comisionesTurnits, porcentajeGastos: gastosTotales > 0 ? comisionesTurnits / gastosTotales * 100 : 0 });
    const etiquetas = { productos: "Productos e insumos", alquiler: "Alquiler", servicios: "Servicios", personal: "Personal y comisiones", impuestos: "Impuestos", marketing: "Marketing", mantenimiento: "Mantenimiento", otros: "Otros gastos", comision_mercadopago: "Comisión Mercado Pago", comision_turnits: "Comisión Turnits" };
    categorias.sort((a, b) => Number(b.total) - Number(a.total));
    const mayor = categorias[0];
    const gastosFijos = gastos.filter(g => g.tipo === "fijo" || g.origen_recurrente).reduce((s, g) => s + Number(g.monto || 0), 0);
    const gastosVariables = gastos.filter(g => g.tipo === "variable" && !g.origen_recurrente).reduce((s, g) => s + Number(g.monto || 0), 0) + comisionesTotales;
    const ratioVariable = ingresosBrutos > 0 ? gastosVariables / ingresosBrutos : null;
    const puntoEquilibrio = ratioVariable !== null && ratioVariable < 1 ? gastosFijos / (1 - ratioVariable) : null;
    res.json({ success: true, periodo: mes, summary: {
      ingresosBrutos, ingresosCobrados: ingresosBrutos, ingresosNetos: resumen.neto / 100, turnosSinComisionMp: resumen.sinComisionMp, colaboradores: detalleColaboradores, cantidadTurnos: resumen.atendidos, gastosManuales, comisionesMercadoPago, comisionesTurnits, comisionesTotales, gastosTotales, balance,
      margenOperativo: ingresosBrutos > 0 ? balance / ingresosBrutos * 100 : null,
      ticket, turnosAtendidos: atendidos.length, actividadDiaria: financeDailyActivity(atendidos, cobroTurno),
      puntoEquilibrio, mayorGasto: mayor ? { ...mayor, label: etiquetas[mayor.categoria] || mayor.categoria } : null,
      categorias: categorias.map(c => ({ ...c, porcentajeIngresos: ingresosBrutos > 0 ? Number(c.total) / ingresosBrutos * 100 : null, label: etiquetas[c.categoria] || c.categoria })),
    }, gastos: gastos.sort((a, b) => b.fecha.localeCompare(a.fecha)) });
  } catch (e) {
    console.error("Error en /finanzas:", e.message);
    res.status(500).json({ success: false, error: "No se pudieron calcular las finanzas." });
  }
}
app.get("/finanzas/:slug", requireAuth, financeSummaryHandler);

// Same totals/formulas as Finanzas, but its read-only model tool must
// not implicitly apply the automatic cash updates the panel GET performs.
async function findOtturnFinance(req,{mes}){
 if(req.auth?.rol!=="owner"||!req.auth.slug||!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(mes))throw Error("Período inválido");
 let result,status=200;
 await financeSummaryHandler({auth:req.auth,params:{slug:req.auth.slug},query:{mes}},
  {status(n){status=n;return this;},json(value){result=value;return this;}},{readOnly:true});
 if(status!==200||!result?.success)throw Error("No pude consultar Finanzas");
 return {periodo:result.periodo,summary:result.summary};
}

app.post("/finanzas/:slug/gastos", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { descripcion, categoria, monto, fecha, tipo, recurrente } = req.body || {};
    const importe = Number(monto);
    if (!String(descripcion || "").trim() || String(descripcion).length > 160 || !FINANZAS_CATEGORIAS.has(categoria) || !Number.isFinite(importe) || importe <= 0 || importe > 100000000000 || !fechaISOValida(fecha) || !["fijo", "variable"].includes(tipo)) return res.status(400).json({ success: false, error: "Revisá descripción, categoría, monto, fecha y tipo de gasto." });
    const esRecurrente = recurrente === true;
    const { data, error } = await branchPanel.from(req, "finanzas_gastos").insert({ slug, descripcion: String(descripcion).trim(), categoria, monto: importe, fecha, tipo: esRecurrente ? "fijo" : tipo, recurrente: esRecurrente }).select("id").single();
    if (error) throw error;
    res.status(201).json({ success: true, id: data.id });
  } catch (e) { console.error("Error creando gasto:", e.message); res.status(500).json({ success: false, error: "No se pudo guardar el gasto." }); }
});

app.put("/finanzas/:slug/gastos/:id", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { descripcion, categoria, monto, fecha, tipo, recurrente } = req.body || {};
    const importe = Number(monto);
    if (!String(descripcion || "").trim() || String(descripcion).length > 160 || !FINANZAS_CATEGORIAS.has(categoria) || !Number.isFinite(importe) || importe <= 0 || importe > 100000000000 || !fechaISOValida(fecha) || !["fijo", "variable"].includes(tipo)) return res.status(400).json({ success: false, error: "Revisá descripción, categoría, monto, fecha y tipo de gasto." });
    const esRecurrente = recurrente === true;
    const { data: gastoActual, error: buscarError } = await branchPanel.from(req, "finanzas_gastos").select("id, fecha, recurrente").eq("slug", slug).eq("id", req.params.id).maybeSingle();
    if (buscarError) throw buscarError;
    if (!gastoActual) return res.status(404).json({ success: false, error: "No encontramos ese gasto." });
    const datos = { slug, descripcion: String(descripcion).trim(), categoria, monto: importe, fecha, tipo: esRecurrente ? "fijo" : tipo, recurrente: esRecurrente, recurrencia_hasta: null };
    let data;
    if (gastoActual.recurrente && fecha.slice(0, 7) > String(gastoActual.fecha).slice(0, 7)) {
      const [anio, mes] = fecha.slice(0, 7).split("-").map(Number);
      const finMesAnterior = new Date(Date.UTC(anio, mes - 1, 0)).toISOString().slice(0, 10);
      const { error: cerrarError } = await branchPanel.from(req, "finanzas_gastos").update({ recurrencia_hasta: finMesAnterior, updated_at: new Date().toISOString() }).eq("slug", slug).eq("id", req.params.id);
      if (cerrarError) throw cerrarError;
      const { data: nuevo, error } = await branchPanel.from(req, "finanzas_gastos").insert(datos).select("id").single();
      if (error) throw error;
      data = nuevo;
    } else {
      const { data: actualizado, error } = await branchPanel.from(req, "finanzas_gastos").update({ ...datos, updated_at: new Date().toISOString() }).eq("slug", slug).eq("id", req.params.id).select("id").maybeSingle();
      if (error) throw error;
      data = actualizado;
    }
    if (!data) return res.status(404).json({ success: false, error: "No encontramos ese gasto." });
    res.json({ success: true });
  } catch (e) { console.error("Error actualizando gasto:", e.message); res.status(500).json({ success: false, error: "No se pudo actualizar el gasto." }); }
});

app.delete("/finanzas/:slug/gastos/:id", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const { data: gastoActual, error: buscarError } = await branchPanel.from(req, "finanzas_gastos").select("id, fecha, recurrente").eq("slug", slug).eq("id", req.params.id).maybeSingle();
    if (buscarError) throw buscarError;
    if (!gastoActual) return res.status(404).json({ success: false, error: "No encontramos ese gasto." });
    const desdeMes = String(req.query.desde || "");
    let data;
    if (gastoActual.recurrente && /^\d{4}-\d{2}$/.test(desdeMes) && desdeMes > String(gastoActual.fecha).slice(0, 7)) {
      const [anio, mes] = desdeMes.split("-").map(Number);
      const finMesAnterior = new Date(Date.UTC(anio, mes - 1, 0)).toISOString().slice(0, 10);
      const { data: cerrado, error } = await branchPanel.from(req, "finanzas_gastos").update({ recurrencia_hasta: finMesAnterior, updated_at: new Date().toISOString() }).eq("slug", slug).eq("id", req.params.id).select("id").maybeSingle();
      if (error) throw error;
      data = cerrado;
    } else {
      const { data: borrado, error } = await branchPanel.from(req, "finanzas_gastos").delete().eq("slug", slug).eq("id", req.params.id).select("id").maybeSingle();
      if (error) throw error;
      data = borrado;
    }
    if (!data) return res.status(404).json({ success: false, error: "No encontramos ese gasto." });
    res.json({ success: true });
  } catch (e) { console.error("Error eliminando gasto:", e.message); res.status(500).json({ success: false, error: "No se pudo eliminar el gasto." }); }
});

// ══════════════════════════════════════════════════════════════
// ADMIN STATS
// GET /admin-stats/:slug
// ══════════════════════════════════════════════════════════════
async function sincronizarCobroAutomatico(req, slug) {
  if (await completarCobrosPorDefecto({ supabase, branchPanel, req, slug, fecha: fechaArgentinaISO() })) invalidateCache(slug);
}

function ajusteCompletarTurno(turno, slug, alcance) {
  return ajusteDeCajaAlCompletar(supabase, turno, {
    slug, fecha: promoHoyArgentina(), alcance, ahora: new Date(),
  });
}

function ajusteAnularTurno(turno, slug, entrada, alcance) {
  return ajusteDeCajaAlAnular(supabase, turno, entrada, { slug, fecha: fechaArgentinaISO(), alcance, ahora: new Date() });
}

registerAnalysis({ app, supabase, ajusteCompletarTurno, ajusteAnularTurno, sincronizarCobroAutomatico, requireAuth, cleanSlug, fechaArgentinaISO, sumarDiasISO,
  obtenerIntervalosDia, calcularServiciosMasPedidos, esFechaAgenda, UUID_REGEX, invalidateCache });

app.get("/admin/analisis/:slug", requireAuth, async (req, res) => {
  const slug = cleanSlug(req.params.slug);
  if (req.auth.rol === "empleado") return res.sendStatus(403);
  const hoy = fechaArgentinaISO();
  const desde = sumarDiasISO(hoy, -90);
  const hasta = sumarDiasISO(hoy, 6);
  try {
    const turnosPromise = (async () => {
      const filas = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from("turnos")
          .select("id,fecha,hora,estado,consumidor_id,email,telefono,servicio_id,duracion_reservada,sucursal_id")
          .eq("slug", slug).gte("fecha", desde).lte("fecha", hasta)
          .in("estado", ["confirmado", "pendiente"]).order("id").range(offset, offset + 499);
        if (error) throw error;
        filas.push(...data);
        if (data.length < 500) return filas;
      }
    })();
    const [negocio, servicios, turnos] = await Promise.all([
      supabase.from("usuarios").select("horarios,excepciones,duracion_turno").eq("slug", slug).single(),
      supabase.from("servicios").select("id,duracion").eq("slug", slug),
      turnosPromise,
    ]);
    if (negocio.error || servicios.error) throw negocio.error || servicios.error;

    const duraciones = new Map(servicios.data.map(servicio => [servicio.id, servicio.duracion]));
    const dias = Array.from({ length: 7 }, (_, indice) => {
      const fecha = sumarDiasISO(hoy, indice);
      const intervalos = obtenerIntervalosDia(negocio.data.horarios, negocio.data.excepciones, fecha) || [];
      const turnosDia = turnos.filter(turno => turno.fecha === fecha && !turno.sucursal_id);
      const disponibles = new Uint8Array(1440);
      const ocupados = new Uint8Array(1440);
      for (const [inicio, fin] of intervalos) disponibles.fill(1, inicio, fin);
      for (const turno of turnosDia) {
        const [hora, minuto] = turno.hora.split(":").map(Number);
        const inicio = hora * 60 + minuto;
        const duracion = turno.duracion_reservada || duraciones.get(turno.servicio_id) || negocio.data.duracion_turno || 30;
        ocupados.fill(1, inicio, inicio + duracion);
      }
      const franjas = Array.from({ length: 24 }, (_, hora) => {
        let disponible = 0;
        let ocupado = 0;
        for (let minuto = hora * 60; minuto < (hora + 1) * 60; minuto++) {
          disponible += disponibles[minuto];
          ocupado += disponibles[minuto] * ocupados[minuto];
        }
        return { disponible, ocupado };
      });
      return { fecha, franjas };
    });

    const confirmados = turnos.filter(turno => turno.estado === "confirmado" && turno.fecha < hoy);
    const fechasPorCliente = new Map();
    let sinIdentificar = 0;
    for (const turno of confirmados) {
      const telefono = turno.telefono?.replace(/\D/g, "");
      const correo = turno.email?.trim().toLowerCase();
      const clave = correo ? "email:" + correo : telefono ? "tel:" + telefono : turno.consumidor_id ? "id:" + turno.consumidor_id : "";
      if (!clave) {
        sinIdentificar++;
        continue;
      }
      if (!fechasPorCliente.has(clave)) fechasPorCliente.set(clave, new Set());
      fechasPorCliente.get(clave).add(turno.fecha);
    }
    let elegibles = 0;
    let volvieron = 0;
    for (const fechas of fechasPorCliente.values()) {
      const [primera, segunda] = [...fechas].sort();
      const limite = sumarDiasISO(primera, 30);
      if (limite >= hoy) continue;
      elegibles++;
      if (segunda && segunda <= limite) volvieron++;
    }
    res.json({ success: true, dias, retorno: { elegibles, volvieron, sinIdentificar } });
  } catch (error) {
    console.error("Error calculando análisis:", error.message);
    res.status(500).json({ success: false, error: "No pudimos calcular el análisis." });
  }
});

app.get("/admin-stats/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    await sincronizarCobroAutomatico(req, slug);
    const now = Date.now();
    if (!req.sucursalAdmin && globalCache[slug] && now - globalCache[slug].timestamp < CACHE_DURATION) {
      return res.json(globalCache[slug].data);
    }

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("id, slug, business_name, nombre_persona, apellido, email, activo, plan, metodo_pago, porcentaje_sena, duracion_turno, capacidad_por_turno, horarios, excepciones, mp_access_token, estado_suscripcion, fecha_vencimiento, agenda_sin_pagos")
      .eq("slug", slug).maybeSingle();
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    const agendaSinPagos = mediosOfflinePermitidos(user) && user.agenda_sin_pagos === true;

    const ahoraArg   = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" }));
    const anioActual = ahoraArg.getFullYear();
    const mesActual  = ahoraArg.getMonth() + 1;
    const diaHoyNum  = ahoraArg.getDate();
    const hoyISO     = `${anioActual}-${String(mesActual).padStart(2, "0")}-${String(diaHoyNum).padStart(2, "0")}`;
    const inicioMes  = `${anioActual}-${String(mesActual).padStart(2, "0")}-01`;
    const inicioMesSiguiente = sumarDiasISO(inicioMes, 32).slice(0, 8) + "01";
    const finMesActual = sumarDiasISO(inicioMesSiguiente, -1);

    // Rango del mes anterior, usado para comparar tendencias (turnos y clientes nuevos vs mes pasado).
    const mesAnteriorRef        = new Date(anioActual, mesActual - 2, 1);
    const inicioMesAnterior     = `${mesAnteriorRef.getFullYear()}-${String(mesAnteriorRef.getMonth() + 1).padStart(2, "0")}-01`;
    const finMesAnteriorRef     = new Date(anioActual, mesActual - 1, 0);
    const diaLimiteMesAnterior = Math.min(diaHoyNum, finMesAnteriorRef.getDate());
    const finMesAnteriorComparable = `${inicioMesAnterior.slice(0, 8)}${String(diaLimiteMesAnterior).padStart(2, "0")}`;
    const inicioMesAnteriorDate = new Date(inicioMesAnterior + "T00:00:00");
    const finMesAnteriorDate    = new Date(finMesAnteriorComparable + "T23:59:59");
    const finMesActualDate      = new Date(hoyISO + "T23:59:59");

    const desde90 = new Date(ahoraArg); desde90.setDate(desde90.getDate() - 90);
    const hasta7  = new Date(ahoraArg); hasta7.setDate(hasta7.getDate() + 7);
    const cobroTurnoPromise = cargarCobroTurno(supabase, slug);
    const resumenTurnosRango = async (desde, hasta) => {
      const turnosRango = [];
      for (let pagina = 0; pagina < 50; pagina++) {
        const { data, error } = await branchPanel.from(req, "turnos")
          .select("id, estado, servicio_nombre," + camposIngreso + "," + camposCobroConComisiones)
          .eq("slug", slug).gte("fecha", desde).lte("fecha", hasta)
          .order("id", { ascending: true })
          .range(pagina * 1000, pagina * 1000 + 999);
        if (error) throw error;
        turnosRango.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      const calcularCobro = await cobroTurnoPromise;
      const visitas = turnosRango.filter(t => esTurnoAtendido(t, calcularCobro(t)));
      const conReserva = turnosRango.filter(t => esTurnoContable(t) && t.estado !== "cancelado");
      return {
        turnos: conReserva.length,
        ingresos: turnosRango.filter(esTurnoContable).reduce((total, t) => total + montoDelTurno(t), 0) / 100,
        serviciosMasPedidos: calcularServiciosMasPedidos(visitas),
        ventasPorMes: Object.entries(turnosRango.filter(esTurnoContable).reduce((meses, t) => {
          const mes = String(t.fecha || "").slice(0, 7);
          meses[mes] = (meses[mes] || 0) + montoDelTurno(t) / 100;
          return meses;
        }, {})).map(([label, volumen]) => ({ label, volumen })),
        diasConMasTurnos: calcularDiasConMasTurnos(visitas),
      };
    };
    const rangosCmp = rangosComparativos(hoyISO);
    rangosCmp.semana.actual.hasta = hoyISO;
    rangosCmp.semana.anterior.hasta = sumarDiasISO(hoyISO, -7);
    const ultimoDiaAnioAnterior = numeroMesDias(anioActual - 1, mesActual);
    const fechaComparableAnio = `${anioActual - 1}-${hoyISO.slice(5, 8)}${String(Math.min(diaHoyNum, ultimoDiaAnioAnterior)).padStart(2, "0")}`;
    rangosCmp.anio = {
      actual: { desde: anioActual + "-01-01", hasta: hoyISO },
      anterior: { desde: (anioActual - 1) + "-01-01", hasta: fechaComparableAnio },
    };
    const hastaIngresos = [rangosCmp.anio.actual.hasta, rangosCmp.semana.actual.hasta, sumarDiasISO(hoyISO, 6)].sort().at(-1);
    const cargarTurnosIngresos = async () => {
      const filas = [];
      const pagina = 1000;
      for (let offset = 0; ; offset += pagina) {
        const { data, error } = await branchPanel.from(req, "turnos")
          .select("id,estado," + camposIngreso + "," + camposCobroTurno)
          .eq("slug", slug).gte("fecha", rangosCmp.anio.anterior.desde).lte("fecha", hastaIngresos)
          .order("id").range(offset, offset + pagina - 1);
        if (error) throw error;
        filas.push(...data);
        if (data.length < pagina) return filas;
      }
    };
    // Estas lecturas usan el mismo alcance ya autorizado y no dependen unas
    // de otras. Una sola tanda evita sumar un viaje a la base por cada widget.
    const [
      { data: turnosMes }, { data: serviciosNegocio }, { count: turnosMesAnteriorTotal },
      turnosPago, todosLosTurnos, { data: referidosPropios }, cobroTurno,
      mesActualResumen, mesAnteriorResumen, semActualResumen, semAnteriorResumen, anioActualResumen, anioAnteriorResumen, mesCompletoResumen,
    ] = await Promise.all([
      branchPanel.from(req, "turnos").select("*")
        // Contar también las reservas futuras ya agendadas en el mes actual.
        .eq("slug", slug).gte("fecha", inicioMes).lte("fecha", finMesActual).neq("estado", "cancelado")
        .order("fecha", { ascending: true }).order("hora", { ascending: true }),
      branchPanel.from(req, "servicios").select("id, duracion")
        .eq("slug", slug).eq("activo", "true"),
      branchPanel.from(req, "turnos").select("id", { count: "exact", head: true })
        .eq("slug", slug).gte("fecha", inicioMesAnterior).lte("fecha", finMesAnteriorComparable)
        .not("estado", "in", "(cancelado,pendiente)"),
      cargarTurnosIngresos(),
      leerPaginas(() => branchPanel.from(req, "turnos")
        .select("id,consumidor_id,telefono,email,estado,fecha_pago,tipo_cobro,servicio_nombre," + camposIngreso + "," + camposCobroTurno)
        .eq("slug", slug)),
      req.sucursalAdmin ? Promise.resolve({ data: [] }) : supabase.from("referidos")
        .select("grupo_nro, premio_entregado_at").eq("referidor_slug", slug),
      cobroTurnoPromise,
      ...[rangosCmp.mes.actual, rangosCmp.mes.anterior, rangosCmp.semana.actual, rangosCmp.semana.anterior, rangosCmp.anio.actual, rangosCmp.anio.anterior,
        { desde: inicioMes, hasta: finMesActual }]
        .map(({ desde, hasta }) => resumenTurnosRango(desde, hasta)),
    ]);

    const turnosData          = turnosMes || [];
    const duracionPorServicio = Object.fromEntries(
      (serviciosNegocio || []).map((s) => [s.id, s.duracion])
    );

    // FIX-METRICA: los turnos "pendiente" (transferencia/efectivo sin aprobar todavía)
    // no se cuentan en las métricas del panel (turnosHoy, turnosMes, el gráfico por semana
    // y la comparación con el mes anterior). Solo cuentan una vez que el negocio los aprueba
    // (pasan a "confirmado") o se completan. turnosData sigue con TODOS los estados no
    // cancelados porque turnosLista / turnosHoyDetalle sí necesitan mostrar los pendientes
    // (el negocio los tiene que ver para poder aprobarlos o rechazarlos).
    const turnosParaMetricas = turnosData.filter((t) => t.estado !== "pendiente");

    const turnosHoy      = turnosParaMetricas.filter((t) => t.fecha === hoyISO).length;
    const turnosMesTotal = turnosParaMetricas.length;

    const semanas = { "Sem 1": 0, "Sem 2": 0, "Sem 3": 0, "Sem 4": 0 };
    turnosParaMetricas.forEach((t) => {
      const dia = parseInt(t.fecha.split("-")[2]);
      if      (dia <= 7)  semanas["Sem 1"]++;
      else if (dia <= 14) semanas["Sem 2"]++;
      else if (dia <= 21) semanas["Sem 3"]++;
      else                semanas["Sem 4"]++;
    });

    const turnosLista = turnosData.map((t) => ({
      id:             t.id,
      nombre:         t.nombre,
      apellido:       t.apellido || null,
      telefono:       t.telefono,
      email:          t.email,
      fecha:          t.fecha,
      hora:           (t.hora || "").slice(0, 5),
      servicio:       t.servicio_nombre,
      precio_cobrado: t.precio_cobrado || 0,
      monto_pagado:   t.monto_pagado   || 0,
      monto_pendiente_local: saldoDelTurno(t) / 100,
      tipo_cobro:     t.tipo_cobro || null,
      porcentaje_sena: t.porcentaje_sena || null,
      pago_estado:    t.pago_estado    || "sin_pago",
      metodo_pago:    t.metodo_pago    || "none",
      estado:         t.estado,
      notas:          t.notas || null,
      duracion:       (t.servicio_id && duracionPorServicio[t.servicio_id])
                        ? duracionPorServicio[t.servicio_id]
                        : (user.duracion_turno || 30),
    })).reverse();

const turnosHoyDetalle = turnosData
    .filter((t) => t.fecha === hoyISO)
    .sort((a, b) => (a.hora || "").localeCompare(b.hora || ""))
    .map((t) => ({
        id:             t.id,
        nombre:         t.nombre,
        hora:           (t.hora || "").slice(0, 5),
        servicio:       t.servicio_nombre,
        estado:         t.estado,
        pago_estado:    t.pago_estado    || "sin_pago",
        metodo_pago:    t.metodo_pago    || "none",
        precio_cobrado: t.precio_cobrado || 0,
        monto_pagado:   t.monto_pagado   || 0,
        monto_pendiente_local: saldoDelTurno(t) / 100,
        tipo_cobro:     t.tipo_cobro || null,
    }));

    // Inicio muestra cobros efectivos por la fecha del movimiento, como Caja.
    // Los turnos, atenciones y ticket promedio conservan su fecha de servicio.
    const movimientos = (todosLosTurnos || []).flatMap(movimientosCobrosRegistrados)
      .filter(movimiento => Date.parse(movimiento.momento) <= now);
    const metricas = agruparPagos(movimientos);
    const mesKey    = `${anioActual}-${String(mesActual).padStart(2, "0")}`;
    const pagosHoy  = metricas.porDia[hoyISO] || { volumen: 0, cantidad: 0, aprobado: 0, pendiente: 0, rechazado: 0 };
    const pagosMes  = metricas.porMes.find((m) => m.label === mesKey) || { volumen: 0, cantidad: 0 };

    const proximosDias = generarRangoDias(hoyISO, 7).map((fecha) => ({
      fecha, ...(metricas.porDia[fecha] || { volumen: 0, cantidad: 0, aprobado: 0, pendiente: 0, rechazado: 0 }),
    }));

    const visitasReales = todosLosTurnos.filter(t => t.fecha <= hoyISO && esTurnoAtendido(t, cobroTurno(t)));
    const primeraVezPorCliente = Object.create(null);
    const conteoPorCliente = Object.create(null);
    const activosEsteMes = new Set();
    for (const visita of visitasIdentificadas(visitasReales)) {
      const { identificador, fecha } = visita;
      primeraVezPorCliente[identificador] ??= fecha;
      conteoPorCliente[identificador] = (conteoPorCliente[identificador] || 0) + 1;
      if (fecha >= inicioMes) activosEsteMes.add(identificador);
    }
    const clientesUnicos = new Set(Object.keys(conteoPorCliente));
    const primerasFechas = Object.values(primeraVezPorCliente);
    const clientesNuevosMes = primerasFechas.filter(fecha => fecha >= inicioMes).length;
    const clientesNuevosMesAnterior = primerasFechas.filter(fecha => fecha >= inicioMesAnterior && fecha <= finMesAnteriorComparable).length;
    const clientesRecurrentes = [...activosEsteMes].filter(id => primeraVezPorCliente[id] < inicioMes).length;
    const clientesFrecuentes = Object.values(conteoPorCliente).filter(total => total >= 3).length;
    let clientesFieles = 0; // 5 o más turnos históricos: logro "Cliente fiel"
    Object.values(conteoPorCliente).forEach((cantidad) => {
      if (cantidad >= 5) clientesFieles++;
    });

    // ── "Tus logros" (panel > Inicio): a diferencia de turnosMes/turnosHoy
    // (que son del mes/día en curso y se reinician solos), estos salen de
    // TODO el historial del negocio, para que un logro ganado no se "pierda"
    // al cambiar el mes o el día. Se excluyen pendientes, mismo criterio de
    // "turno contable" que el resto del panel.
    const turnosLogros      = (todosLosTurnos || []).filter(t => t.fecha <= hoyISO && esTurnoContable(t) && t.estado !== "cancelado");
    const turnosHistoricos  = turnosLogros.length;

    const turnosPorDia = {};
    turnosLogros.forEach((t) => {
      turnosPorDia[t.fecha] = (turnosPorDia[t.fecha] || 0) + 1;
    });
    const maxTurnosPorDia = Object.values(turnosPorDia).reduce((max, n) => Math.max(max, n), 0);

    const diasSemanaConTurno = new Set(
      turnosLogros.map((t) => new Date(`${t.fecha}T12:00:00`).getDay())
    ).size; // 0 a 7: cuántos días distintos de la semana tuvieron al menos un turno

    const facturacionHistorica = (todosLosTurnos || []).filter(t => t.fecha <= hoyISO && esTurnoContable(t)).reduce((total, turno) => total + cobroTurno(turno).bruto, 0) / 100;

    // Programa de afiliados: ¿ya completó al menos un grupo de referidos
    // (los 3 invitados llegaron a los turnos mínimos y cobraron el premio)?
    // Lectura liviana (sin recalcular ni entregar premios, eso lo hace
    // evaluarGrupoReferidos); alcanza con mirar si algún grupo ya quedó
    // completo en su momento.
    let programaAfiliadosCompleto = false;
    if (referidosPropios && referidosPropios.length) {
      const gruposPorNro = {};
      referidosPropios.forEach((r) => {
        (gruposPorNro[r.grupo_nro] || (gruposPorNro[r.grupo_nro] = [])).push(r);
      });
      programaAfiliadosCompleto = Object.values(gruposPorNro).some(
        (miembros) => miembros.length >= REFERIDOS_GRUPO_SIZE && miembros.every((m) => m.premio_entregado_at)
      );
    }

    // El panel grafica ingresos de los últimos 7/30 días y arma un sparkline: si
    // solo se mandaba el mes en curso, en los primeros días del mes todo lo
    // anterior llegaba en cero. Se cubre el mes actual O los últimos 30 días,
    // lo que sea más largo.
    const hace29 = new Date(hoyISO + "T12:00:00");
    hace29.setDate(hace29.getDate() - 29);
    const hace29ISO    = hace29.toISOString().split("T")[0];
    const inicioVentas = hace29ISO < inicioMes ? hace29ISO : inicioMes;
    const finVentas = finMesActual > rangosCmp.semana.actual.hasta ? finMesActual : rangosCmp.semana.actual.hasta;
    const diasVentas = Math.round((Date.parse(finVentas) - Date.parse(inicioVentas)) / 86400000) + 1;

    const pagosPorDia = {};
    generarRangoDias(inicioVentas, diasVentas).forEach((d) => {
      pagosPorDia[d] = metricas.porDia[d] || { volumen: 0, cantidad: 0, aprobado: 0, pendiente: 0, rechazado: 0 };
    });

    const diasRestantes      = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estadoSuscripcion  = user.estado_suscripcion || "trial";
    const suscripcionVencida = diasRestantes !== null && diasRestantes <= 0;

    // Widgets del dashboard nuevo. Servicios: solo turnos del mes que cuentan
    // como métrica (sin cancelados ni pendientes). Días recurrentes: historial
    // completo de cada cliente, porque para saber si "volvió" hay que ver
    // sus turnos anteriores, no solo los de este mes.
    // Comparativas mes / semana contra el mismo tramo del período anterior.
    //  · turnos: mismo criterio que turnosMes (sin cancelados ni pendientes).
    //    COUNT en la base, así no depende del tope de 1000 filas.
    //  · ingresos: movimientos de Caja por fecha efectiva de cobro.
    //  · clientes_nuevos: su primer turno histórico cae dentro del tramo
    //    (fecha en horario de Argentina).
    const nuevosRango = (desde, hasta) =>
      primerasFechas.filter(fecha => fecha >= desde && fecha <= hasta).length;
    const armarTramo = ({ desde, hasta }, resumen) => {
      const filas = turnosPago.filter(t => t.fecha >= desde && t.fecha <= hasta);
      const atendidos = visitasReales.filter(t => t.fecha >= desde && t.fecha <= hasta);
      return {
        desde, hasta,
        turnos: filas.filter(t => !["cancelado", "pendiente"].includes(t.estado)).length,
        clientes_nuevos: nuevosRango(desde, hasta),
        ingresos: importeCobrosRango(metricas.porDia, desde, hasta),
        ticket: ticketPromedioAtendidos(atendidos),
        serviciosMasPedidos: resumen.serviciosMasPedidos,
      };
    };

    const comparativas = {
      mes:    { actual: armarTramo(rangosCmp.mes.actual, mesActualResumen), anterior: armarTramo(rangosCmp.mes.anterior, mesAnteriorResumen) },
      semana: { actual: armarTramo(rangosCmp.semana.actual, semActualResumen), anterior: armarTramo(rangosCmp.semana.anterior, semAnteriorResumen) },
      anio: { actual: armarTramo(rangosCmp.anio.actual, anioActualResumen), anterior: armarTramo(rangosCmp.anio.anterior, anioAnteriorResumen) },
    };

    const serviciosMasPedidos = calcularServiciosMasPedidos(visitasReales.filter(t => t.fecha >= inicioMes));
    const diasRecurrentes     = calcularDiasRecurrentes(visitasReales);
    const diasConMasTurnos = calcularDiasConMasTurnos(turnosPago.filter(t => t.fecha >= inicioMes && t.fecha <= finMesActual && !["cancelado", "pendiente"].includes(t.estado)));

    const finalData = {
      turnosHoy, turnosMes: turnosMesTotal, turnosMesAnterior: turnosMesAnteriorTotal || 0, turnosHoyDetalle,
      chartData: Object.keys(semanas).map((k) => ({ label: k, turnos: semanas[k] })),
      turnosLista,
      totalClientes:             clientesUnicos.size,
      clientesNuevos:            clientesNuevosMes,
      clientesNuevosMesAnterior: clientesNuevosMesAnterior,
      clientesRecurrentes:       clientesRecurrentes,
      clientesFrecuentes:        clientesFrecuentes,
      // Histórico de todos los tiempos, usado por "Tus logros" en Inicio
      // (a diferencia de los campos de arriba, estos nunca se reinician).
      logros: {
        turnosHistoricos,
        clientesFieles,
        maxTurnosPorDia,
        diasSemanaConTurno,
        facturacionHistorica,
        facturacionMeta:        LOGRO_FACTURACION_META_ARS,
        programaAfiliadosCompleto,
      },
      serviciosMasPedidos,
      diasRecurrentes,
      diasConMasTurnos,
      comparativas,
      fecha_ingresos: hoyISO,
      ventas: {
        volumenTotal:   metricas.volumenTotal,
        volumenHoy:     pagosHoy.volumen,
        volumenMes:     pagosMes.volumen  || 0,
        ticketPromedio: ticketPromedioAtendidos(visitasReales),
        cantidadTotal:  metricas.cantidadTotal,
        cantidadHoy:    pagosHoy.cantidad,
        cantidadMes:    pagosMes.cantidad || 0,
        estados: { aprobado: metricas.porEstado.aprobado || 0, pendiente: metricas.porEstado.pendiente || 0, rechazado: metricas.porEstado.rechazado || 0 },
      },
      ventasPorDia: pagosPorDia,
      ventasPorSem: metricas.porSemana,
      ventasPorMes: metricas.porMes,
      ventasPorMesAnio: metricas.porMes.filter(m => m.label.startsWith(String(anioActual) + "-")),
      proximosDias,
      horarios: user.horarios,
      config: {
        plan:                user.plan                || "gratis",
        duracion:            user.duracion_turno      || 30,
        capacidad_por_turno: user.capacidad_por_turno || 1,
        metodo_pago:         user.metodo_pago         || "none",
        agenda_sin_pagos:    agendaSinPagos,
        porcentaje_sena:     user.porcentaje_sena     || 30,
        mp_status:           user.mp_access_token ? "Conectado" : "Desconectado",
        excepciones:         user.excepciones         || [],
      },
      suscripcion: {
        estado:            suscripcionVencida ? "suspendido" : estadoSuscripcion,
        fecha_vencimiento: user.fecha_vencimiento,
        dias_restantes:    diasRestantes,
        alerta:            diasRestantes !== null && diasRestantes <= 5 && diasRestantes > 0,
        vencida:           suscripcionVencida,
        precio_renovacion: precioMensualPlan(user.plan),
      },
      businessName:   user.business_name,
      nombre_persona: user.nombre_persona,
      apellido:       user.apellido || "",
      slug:           user.slug,
      plan:           user.plan || "gratis",
    };

    if (req.sucursalAdmin) {
      finalData.businessName = `${user.business_name} · ${req.sucursalAdmin.nombre}`;
      finalData.nombre_persona = req.empleado.nombre;
      finalData.apellido = req.empleado.apellido || "";
      finalData.suscripcion = { estado: "activo", alerta: false, vencida: false };
    } else globalCache[slug] = { timestamp: now, data: finalData };
    res.json(finalData);
  } catch (e) {
    console.error("Error en /admin-stats:", e.message, e.stack);
    res.status(500).json({ success: false, error: "Error al procesar estadísticas." });
  }
});

// ══════════════════════════════════════════════════════════════
// RENDIMIENTO POR INTEGRANTE DEL EQUIPO — Solo plan Básico
// Permite a negocios con varios profesionales (ej. barberías) ver
// cuántos turnos hizo cada integrante y cuánto facturó, filtrado
// por día / semana / mes. Reutiliza el mismo criterio de "turno
// contable" que /admin-stats: se excluyen los cancelados y los
// pendientes de aprobación (transferencia/efectivo sin confirmar),
// porque todavía no representan trabajo realizado ni cobrado.
// ══════════════════════════════════════════════════════════════
const PERIODOS_RENDIMIENTO = ["dia", "semana", "mes"];

// Rango de fechas (ISO, ambos inclusivos) de "hoy" / esta semana (lunes a
// domingo) / este mes, según el horario de Argentina. Lo comparten
// /admin/rendimiento-equipo y /admin/rendimiento-equipo-resumen.
function rangoPeriodoArg(periodo) {
  const ahoraArg = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" }));
  const fmtISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  if (periodo === "dia") {
    const hoy = fmtISO(ahoraArg);
    return { desde: hoy, hasta: hoy };
  }
  if (periodo === "semana") {
    const diaSemana   = ahoraArg.getDay(); // 0 = domingo
    const offsetLunes = diaSemana === 0 ? -6 : 1 - diaSemana;
    const lunes   = new Date(ahoraArg); lunes.setDate(ahoraArg.getDate() + offsetLunes);
    const domingo = new Date(lunes);    domingo.setDate(lunes.getDate() + 6);
    return { desde: fmtISO(lunes), hasta: fmtISO(domingo) };
  }
  const primerDia = new Date(ahoraArg.getFullYear(), ahoraArg.getMonth(), 1);
  const ultimoDia = new Date(ahoraArg.getFullYear(), ahoraArg.getMonth() + 1, 0);
  return { desde: fmtISO(primerDia), hasta: fmtISO(ultimoDia) };
}

app.get("/admin/rendimiento-equipo/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    const { equipo_id } = req.query;
    if (!equipo_id || !UUID_REGEX.test(equipo_id)) {
      return res.status(400).json({ success: false, error: "equipo_id inválido." });
    }

    const PERIODOS_VALIDOS = ["dia", "semana", "mes"];
    const periodo = PERIODOS_VALIDOS.includes(req.query.periodo) ? req.query.periodo : "dia";

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("plan").eq("slug", slug).maybeSingle();
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    if (!planTieneFuncionesPremium(user.plan)) {
      return res.status(403).json({
        success: false,
        error: "premium_required",
        mensaje: "El rendimiento por integrante es una función Básico.",
      });
    }

    const { data: integrante, error: equipoError } = await branchPanel.from(req, "equipo")
      .select("id, nombre").eq("id", equipo_id).eq("slug", slug).maybeSingle();
    if (equipoError) throw equipoError;
    if (!integrante) return res.status(404).json({ success: false, error: "Integrante no encontrado." });

    await sincronizarCobroAutomatico(req, slug);
    const { desde, hasta } = periodo === "mes" && req.query.hasta === "hoy"
      ? rangosComparativos(fechaArgentinaISO()).mes.actual : rangoPeriodoArg(periodo);

    const [{ data: userConfig }, { data: servicios }] = await Promise.all([
      supabase.from("usuarios").select("duracion_turno").eq("slug", slug).maybeSingle(),
      branchPanel.from(req, "servicios").select("id, duracion").eq("slug", slug),
    ]);
    const duracionPorServicio = new Map((servicios || []).map((s) => [s.id, Number(s.duracion) || 0]));
    const duracionDefault = Number(userConfig?.duracion_turno) || 30;

    const turnosPeriodo = await leerPaginas(() => branchPanel.from(req, "turnos")
      .select("id, estado, servicio_nombre, nombre, apellido," + camposIngreso + "," + camposCobroConComisiones)
      .eq("slug", slug).eq("equipo_id", equipo_id)
      .gte("fecha", desde).lte("fecha", hasta));
    const cobroTurno = crearCobroTurno(servicios || [], duracionDefault);
    const resumen = resumenFinanciero(turnosPeriodo, cobroTurno, { duracionPorServicio, duracionDefault });
    const detalle = turnosPeriodo.filter(t => {
      const cobro = cobroFinanciero(t, cobroTurno);
      return esTurnoAtendido(t, cobro) || cobro.bruto || cobro.mp || cobro.turnits;
    }).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora));

    res.json({
      success: true,
      integrante: { id: integrante.id, nombre: integrante.nombre },
      periodo,
      desde,
      hasta,
      cantidadTurnos: resumen.atendidos,
      facturacion: resumen.bruto / 100,
      ingresoNeto: resumen.neto / 100,
      minutosTrabajados: resumen.minutosTrabajados,
      detalle: detalle.map((t) => ({
        id:       t.id,
        fecha:    t.fecha,
        hora:     (t.hora || "").slice(0, 5),
        cliente:  [t.nombre, t.apellido].filter(Boolean).join(" "),
        servicio: t.servicio_nombre,
        monto:    cobroFinanciero(t, cobroTurno).bruto / 100,
        duracion: esTurnoAtendido(t, cobroTurno(t)) ? minutosReservados(t, duracionPorServicio.get(t.servicio_id), duracionDefault) : 0,
        estado:   t.estado,
      })),
    });
  } catch (e) {
    console.error("Error en /admin/rendimiento-equipo:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener el rendimiento del integrante." });
  }
});

// ══════════════════════════════════════════════════════════════
// RENDIMIENTO DEL EQUIPO — RESUMEN DE TODOS LOS INTEGRANTES (Básico)
// GET /admin/rendimiento-equipo-resumen/:slug?periodo=dia|semana|mes
//
// Lo consume el panel lateral del dashboard ("Rendimiento por profesional").
// Devuelve una fila por cada integrante ACTIVO (también los que no tuvieron
// actividad en el período: el panel los muestra como "Sin actividad") y los
// totales. Mismo criterio de "turno contable" que /admin-stats y
// /admin/rendimiento-equipo: sin cancelados ni pendientes de aprobación.
//
// Los turnos sin profesional asignado (ej. negocios de una sola persona, donde
// el widget salta el paso "elegir profesional", o turnos cargados a mano) no se
// le atribuyen a nadie: no suman a ningún integrante ni a `totales` (así los
// porcentajes de la barra del panel cierran contra el total mostrado) y se
// informan aparte en `sin_asignar`.
// ══════════════════════════════════════════════════════════════
app.get("/admin/rendimiento-equipo-resumen/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    // El panel arranca en "mes" si no se elige otro período.
    const periodo = PERIODOS_RENDIMIENTO.includes(req.query.periodo) ? req.query.periodo : "mes";

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("plan").eq("slug", slug).maybeSingle();
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    if (!planTieneFuncionesPremium(user.plan)) {
      return res.status(403).json({
        success: false,
        error: "premium_required",
        mensaje: "El rendimiento por integrante es una función Básico.",
      });
    }

    await sincronizarCobroAutomatico(req, slug);
    const { desde, hasta } = periodo === "mes" && req.query.hasta === "hoy"
      ? rangosComparativos(fechaArgentinaISO()).mes.actual : rangoPeriodoArg(periodo);

    const { data: equipo, error: equipoError } = await branchPanel.from(req, "equipo")
      .select("id, nombre, apellido, rol")
      .eq("slug", slug).eq("activo", true)
      .order("es_dueño", { ascending: false }).order("created_at", { ascending: true });
    if (equipoError) throw equipoError;

    // PostgREST corta en 1000 filas por consulta: se pagina para que un mes de
    // un negocio grande con varios profesionales no quede truncado.
    const turnos = [];
    for (let pagina = 0; pagina < 50; pagina++) {
      const { data: lote, error: turnosError } = await branchPanel.from(req, "turnos")
        .select("id, equipo_id, estado," + camposIngreso + "," + camposCobroConComisiones)
        .eq("slug", slug).gte("fecha", desde).lte("fecha", hasta)
        .order("id", { ascending: true })
        .range(pagina * 1000, pagina * 1000 + 999);
      if (turnosError) throw turnosError;
      turnos.push(...(lote || []));
      if (!lote || lote.length < 1000) break;
    }

    const calcularCobro = await cargarCobroTurno(supabase, slug);
    const acumulado = new Map((equipo || []).map(m => [m.id, { turnos: 0, brutoCentavos: 0, netoCentavos: 0, brutoAtendido: 0 }]));
    const sinAsignar = { turnos: 0, brutoCentavos: 0, netoCentavos: 0, brutoAtendido: 0 };

    turnos.forEach(t => {
      const cobro = cobroFinanciero(t, calcularCobro);
      const atendido = esTurnoAtendido(t, cobro);
      const destino = acumulado.get(t.equipo_id) || sinAsignar;
      destino.turnos += Number(atendido);
      destino.brutoCentavos += cobro.bruto;
      destino.netoCentavos += cobro.neto;
      if (atendido) destino.brutoAtendido += cobro.bruto;
    });

    const integrantes = (equipo || []).map((m) => {
      const a = acumulado.get(m.id);
      return {
        id: m.id, nombre: m.nombre, apellido: m.apellido || null, rol: m.rol,
        turnos: a.turnos,
        facturacion: a.brutoCentavos / 100,
        ingresoNeto: a.netoCentavos / 100,
        ticket_promedio: a.turnos > 0 ? a.brutoAtendido / 100 / a.turnos : 0,
      };
    }).sort((x, y) => y.facturacion - x.facturacion || y.turnos - x.turnos);   // sort estable: empates conservan el orden dueño -> antigüedad

    const totalTurnos      = integrantes.reduce((acc, m) => acc + m.turnos, sinAsignar.turnos);
    const totalFacturacion = (sinAsignar.brutoCentavos + [...acumulado.values()].reduce((acc, m) => acc + m.brutoCentavos, 0)) / 100;
    const totalNeto = (sinAsignar.netoCentavos + [...acumulado.values()].reduce((acc, m) => acc + m.netoCentavos, 0)) / 100;
    const totalBrutoAtendido = (sinAsignar.brutoAtendido + [...acumulado.values()].reduce((acc, m) => acc + m.brutoAtendido, 0)) / 100;

    res.json({
      success: true,
      periodo, desde, hasta,
      integrantes,
      totales: {
        turnos: totalTurnos,
        facturacion: totalFacturacion,
        ingresoNeto: totalNeto,
        ticket_promedio: totalTurnos > 0 ? totalBrutoAtendido / totalTurnos : 0,
      },
      sin_asignar: { turnos: sinAsignar.turnos, facturacion: sinAsignar.brutoCentavos / 100, ingresoNeto: sinAsignar.netoCentavos / 100 },
    });
  } catch (e) {
    console.error("Error en /admin/rendimiento-equipo-resumen:", e.message);
    res.status(500).json({ success: false, error: "Error al obtener el resumen del equipo." });
  }
});

// ══════════════════════════════════════════════════════════════
// INGRESOS NETOS POR INTEGRANTE
// GET /admin/equipo/:id/neto?periodo=dia|semana|mes
//
// Lo consume TeamManager (formulario de edición del miembro, debajo de
// "Servicios que ofrece"). Mismo criterio de "turno contable" que el resto
// del rendimiento (sin cancelados ni pendientes de aprobación).
//
//   bruto  = importe contabilizado de los turnos
//   neto   = bruto - comision_mp - comision_plataforma
//
// Las comisiones son las REALES que devolvió Mercado Pago en cada pago
// (fee_details, guardadas en turnos.comision_mp / comision_plataforma), así que
// ya reflejan el plazo de acreditación que tenga configurado cada negocio.
// Los turnos en efectivo / transferencia no tienen comisión (neto = bruto).
// Los turnos de MP anteriores a este cambio no tienen comisión guardada: se
// cuentan sin descuento y se informan en `turnos_sin_comision`.
//
// Requiere (correr ANTES de desplegar este archivo):
//   alter table turnos
//     add column if not exists comision_mp numeric(12,2),
//     add column if not exists comision_plataforma numeric(12,2);
// ══════════════════════════════════════════════════════════════
app.get("/admin/equipo/:id/neto", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) return res.status(400).json({ success: false, error: "Integrante inválido." });

    const periodo = PERIODOS_RENDIMIENTO.includes(req.query.periodo) ? req.query.periodo : "mes";

    const { data: miembro, error: miembroError } = await branchPanel.from(req, "equipo")
      .select("id, slug").eq("id", id).maybeSingle();
    if (miembroError) throw miembroError;
    // Mismo criterio que DELETE /admin/equipo/:id/servicios: no revelar si existe en otro negocio.
    if (!miembro || (req.auth.rol !== "superadmin" && miembro.slug !== req.auth.slug)) {
      return res.status(404).json({ success: false, error: "Integrante no encontrado." });
    }

    await sincronizarCobroAutomatico(req, miembro.slug);
    const { desde, hasta } = rangoPeriodoArg(periodo);

    const turnos = [];
    for (let pagina = 0; pagina < 20; pagina++) {
      const { data: lote, error: turnosError } = await branchPanel.from(req, "turnos")
        .select("id,estado,turnits_comisiones(importe,estado)," + camposIngreso + "," + camposCobroTurno)
        .eq("slug", miembro.slug).eq("equipo_id", id)
        .gte("fecha", desde).lte("fecha", hasta)
        .order("id", { ascending: true })
        .range(pagina * 1000, pagina * 1000 + 999);
      if (turnosError) throw turnosError;
      turnos.push(...(lote || []));
      if (!lote || lote.length < 1000) break;
    }

    const cobroTurno = await cargarCobroTurno(supabase, miembro.slug);
    const resumen = resumenFinanciero(turnos, cobroTurno);

    res.json({
      success: true,
      periodo, desde, hasta,
      turnos: resumen.atendidos,
      bruto: resumen.bruto / 100,
      comision_mp: resumen.mp / 100,
      comision_plataforma: resumen.turnits / 100,
      neto: resumen.neto / 100,
      turnos_sin_comision: resumen.sinComisionMp,
    });
  } catch (e) {
    console.error("Error en /admin/equipo/:id/neto:", e.message);
    res.status(500).json({ success: false, error: "Error al calcular los ingresos netos." });
  }
});

// ══════════════════════════════════════════════════════════════
// SUPERADMIN — CRUD DE NEGOCIOS
// ══════════════════════════════════════════════════════════════
app.post("/superadmin/negocios", requireAdminKey, async (req, res) => {
  try {
    const { nombre_persona, apellido, email, telefono, business_name, password, plan = "gratis" } = req.body;
    if (!nombre_persona || !email || !password || !business_name) {
      return res.status(400).json({ success: false, error: "Faltan campos obligatorios." });
    }
    if (!validateEmail(email))       return res.status(400).json({ success: false, error: "Email inválido." });
    if (!validatePassword(password)) return res.status(400).json({ success: false, error: PASSWORD_ERROR });

    const planFinal         = PLANES_VALIDOS.includes(plan) ? plan : "gratis";
    const slug              = await generarSlugUnico(business_name.trim());
    const hashedPassword    = await bcrypt.hash(String(password), BCRYPT_ROUNDS);
    const fechaVencimiento  = planTieneFuncionesPremium(planFinal) ? calcularVencimiento(DIAS_PRUEBA) : null;
    const estadoSuscripcion = planTieneFuncionesPremium(planFinal) ? "trial" : "activo";

    const { data, error } = await supabase.from("usuarios").insert([{
      nombre_persona: nombre_persona.trim(), apellido: apellido?.trim() || "",
      email: email.trim().toLowerCase(), telefono: telefono ? cleanPhone(telefono) : null,
      business_name: business_name.trim(), slug, password: hashedPassword,
      plan: planFinal,
      // FIX-UX: mismo default que en el alta pública — "total" en vez de
      // "none", para no nacer sin cobro online (ver /registro/verificar).
      metodo_pago: "total", porcentaje_sena: 30, excepciones: [],
      activo: "true", estado_suscripcion: estadoSuscripcion, fecha_vencimiento: fechaVencimiento,
    }]).select("id, slug, business_name, plan, email, nombre_persona, apellido, estado_suscripcion, fecha_vencimiento").single();

    if (error) {
      if (error.code === "23505") return res.status(409).json({ success: false, error: "El email ya está registrado." });
      throw error;
    }
    res.status(201).json({ success: true, negocio: data, panel_url: `${PANEL_URL}/${slug}` });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo crear el negocio." });
  }
});

// FIX: middleware cambiado de requireAdminKey a requireSuperadmin
// para poder usar esta ruta también con el JWT del panel /internal,
// no solo con la x-api-key.
app.get("/superadmin/negocios", requireSuperadmin, async (req, res) => {
  try {
    const { data, error } = await supabase.from("usuarios")
      .select("id, slug, business_name, nombre_persona, apellido, email, telefono, activo, plan, metodo_pago, mp_access_token, estado_suscripcion, fecha_vencimiento, created_at")
      .order("business_name", { ascending: true });
    if (error) throw error;
    const negocios = (data || []).map((u) => ({
      id: u.id, slug: u.slug, business_name: u.business_name,
      nombre_persona: u.nombre_persona, apellido: u.apellido,
      email: u.email, telefono: u.telefono,
      activo: isActivo(u.activo), plan: u.plan || "gratis",
      metodo_pago: u.metodo_pago, tiene_mp: !!u.mp_access_token,
      estado_suscripcion: u.estado_suscripcion || "trial",
      fecha_vencimiento:  u.fecha_vencimiento,
      dias_restantes: u.fecha_vencimiento ? diasHastaVencer(u.fecha_vencimiento) : null,
      creado: u.created_at,
    }));
    res.json({ success: true, negocios, total: negocios.length });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener negocios." });
  }
});

// GET /superadmin/candidatos-vip — ranking para elegir a quién darle el plan Premium.
// Combina recaudación histórica (turnos con pago aprobado) y antigüedad.
//   ?orden=combinado|recaudacion|antiguedad   ?limite=25   ?incluir_vip=true
// Para asignarlo: PUT /superadmin/negocios/:slug con { "plan": "premium" }.
app.get("/superadmin/candidatos-vip", requireSuperadmin, async (req, res) => {
  try {
    const orden      = ["combinado", "recaudacion", "antiguedad"].includes(req.query.orden) ? req.query.orden : "combinado";
    const limite     = Math.min(Math.max(parseInt(req.query.limite, 10) || 25, 1), 100);
    const incluirVip = req.query.incluir_vip === "true";

    const filas = [];
    for (let pagina = 0; pagina < 20; pagina++) {
      const { data, error } = await supabase.from("turnits_vip_candidatos")
        .select("slug, business_name, email, plan, created_at, recaudacion_total, turnos_confirmados")
        .order("slug", { ascending: true })
        .range(pagina * 1000, pagina * 1000 + 999);
      if (error) throw error;
      filas.push(...(data || []));
      if (!data || data.length < 1000) break;
    }

    const base = filas.map((f) => ({
      ...f,
      recaudacion_total:  Number(f.recaudacion_total || 0),
      turnos_confirmados: Number(f.turnos_confirmados || 0),
    }));
    const porRecaudacion = [...base].sort((a, b) => b.recaudacion_total - a.recaudacion_total);
    const porAntiguedad  = [...base].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const rankRec = new Map(porRecaudacion.map((f, i) => [f.slug, i + 1]));
    const rankAnt = new Map(porAntiguedad.map((f, i) => [f.slug, i + 1]));

    let lista = base.map((f) => ({
      ...f,
      ranking_recaudacion: rankRec.get(f.slug),
      ranking_antiguedad:  rankAnt.get(f.slug),
      puntaje:             rankRec.get(f.slug) + rankAnt.get(f.slug), // menor = mejor
    }));
    if (!incluirVip) lista = lista.filter((f) => f.plan !== "premium");

    lista.sort((a, b) => {
      if (orden === "recaudacion") return a.ranking_recaudacion - b.ranking_recaudacion;
      if (orden === "antiguedad")  return a.ranking_antiguedad - b.ranking_antiguedad;
      return (a.puntaje - b.puntaje) || (b.recaudacion_total - a.recaudacion_total);
    });

    res.json({ success: true, orden, total: lista.length, candidatos: lista.slice(0, limite) });
  } catch (e) {
    console.error("Error GET /superadmin/candidatos-vip:", e.message);
    res.status(500).json({ success: false, error: "No se pudo armar el ranking de candidatos Premium." });
  }
});

app.put("/superadmin/negocios/:slug", requireAdminKey, async (req, res) => {
  try {
    const slug    = cleanSlug(req.params.slug);
    const allowed = ["nombre_persona", "apellido", "email", "telefono", "business_name", "duracion_turno", "capacidad_por_turno", "estado_suscripcion", "fecha_vencimiento"];
    const update  = {};
    allowed.forEach((key) => { if (req.body[key] !== undefined) update[key] = req.body[key]; });
    if (req.body.activo   !== undefined) update.activo = req.body.activo === true || req.body.activo === "true" ? "true" : "false";
    if (req.body.plan     !== undefined) update.plan   = PLANES_VALIDOS.includes(req.body.plan) ? req.body.plan : "gratis";
    if (req.body.password)               update.password = await bcrypt.hash(String(req.body.password), BCRYPT_ROUNDS);
    if (req.body.sumar_dias && !isNaN(parseInt(req.body.sumar_dias))) {
      const { data: actual } = await supabase.from("usuarios").select("fecha_vencimiento").eq("slug", slug).maybeSingle();
      const base = actual?.fecha_vencimiento && new Date(actual.fecha_vencimiento) > new Date() ? actual.fecha_vencimiento : null;
      update.fecha_vencimiento  = calcularVencimiento(parseInt(req.body.sumar_dias), base);
      update.estado_suscripcion = "activo";
    }
    // Premium es un plan más: puede tener fecha de vencimiento (fecha_vencimiento
    // o sumar_dias en este mismo PUT). Si no se manda ninguna, queda sin
    // vencimiento (null). Nunca es prueba ni promo de referidos.
    if (update.plan === "premium") {
      update.estado_suscripcion = "activo";
      update.premium_promo      = false;
      const mandoFecha = req.body.fecha_vencimiento !== undefined || (req.body.sumar_dias && !isNaN(parseInt(req.body.sumar_dias)));
      if (!mandoFecha) update.fecha_vencimiento = null;
    }
    const { error } = await supabase.from("usuarios").update(update).eq("slug", slug);
    if (error) throw error;
    invalidateCache(slug);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo actualizar el negocio." });
  }
});

app.delete("/superadmin/negocios/:slug", requireAdminKey, async (req, res) => {
  const slug = cleanSlug(req.params.slug);
  try {
    await borrarNegocioCompleto(slug);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
// SUPERADMIN — ADMINS (login separado para el panel /internal)
// POST /superadmin/admins — crear un usuario admin. Correr una
// sola vez por admin (o cuando sumes uno nuevo), a mano con curl,
// protegido con la x-api-key (ADMIN_SECRET).
// ══════════════════════════════════════════════════════════════
app.post("/superadmin/admins", requireAdminKey, async (req, res) => {
  try {
    const { email, password, nombre } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, error: "Faltan email y password." });
    if (!validateEmail(email)) return res.status(400).json({ success: false, error: "Email inválido." });
    if (!validatePassword(password)) return res.status(400).json({ success: false, error: PASSWORD_ERROR });

    const hash = await bcrypt.hash(String(password), BCRYPT_ROUNDS);
    const { data, error } = await supabase.from("admins").insert([{
      email: email.trim().toLowerCase(), password: hash, nombre: nombre?.trim() || null,
    }]).select("id, email, nombre").single();

    if (error) {
      if (error.code === "23505") return res.status(409).json({ success: false, error: "Ya existe un admin con ese email." });
      throw error;
    }
    res.status(201).json({ success: true, admin: data });
  } catch (e) {
    res.status(500).json({ success: false, error: "No se pudo crear el admin." });
  }
});

// ══════════════════════════════════════════════════════════════
// INTERNAL — Panel de administración global (todos los negocios)
// Requiere JWT de superadmin (login por /login con cuenta de
// "admins") o x-api-key.
// ══════════════════════════════════════════════════════════════

const legacyPlanPayments = new Map();

async function lookupLegacyPlanPayment({ payment_id, slug }) {
  if (!MP_PLATFORM_TOKEN || !/^\d+$/.test(payment_id)) return null;
  const cached = legacyPlanPayments.get(payment_id);
  if (cached && cached.slug === slug && cached.until > Date.now()) return cached.payment;

  let payment = null;
  try {
    const response = await fetch("https://api.mercadopago.com/v1/payments/" + payment_id, {
      headers: { Authorization: "Bearer " + MP_PLATFORM_TOKEN },
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const remote = await response.json();
      const metadata = remote.metadata || {};
      const amount = Number(remote.transaction_amount);
      const plan = metadata.plan || "basico";
      if (String(remote.id) === payment_id && remote.status === "approved" && remote.currency_id === "ARS"
          && metadata.tipo === "renovacion_associe" && cleanSlug(metadata.slug || "") === slug
          && ["basico", "premium"].includes(plan) && Number.isFinite(amount) && amount > 0) {
        payment = { importe: amount, plan };
      }
    }
  } catch {
    // Legacy reconciliation can be retried without blocking the dashboard.
  }
  if (legacyPlanPayments.size >= 100) legacyPlanPayments.delete(legacyPlanPayments.keys().next().value);
  legacyPlanPayments.set(payment_id, { slug, payment, until: Date.now() + 300000 });
  return payment;
}

app.get("/internal/metricas", requireSuperadmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const days = Number(req.query.days ?? 30);
  const { desde } = req.query;
  const hoy = fechaArgentinaISO();
  if (![0, 7, 30, 90].includes(days) || (desde !== undefined &&
      (typeof desde !== "string" || !esFechaAgenda(desde) || desde > hoy || desde < sumarDiasISO(hoy, -1095))))
    return res.status(400).json({ success: false, error: "Período inválido." });
  try {
    res.json({ success: true, metrics: await loadInternalMetrics(supabase, days, new Date(), lookupLegacyPlanPayment, desde) });
  } catch (error) {
    console.error("Turnits / métricas internas:", error.code || error.name);
    res.status(503).json({ success: false, error: "No se pudieron cargar las métricas internas." });
  }
});

app.get("/internal/resumen", requireSuperadmin, async (req, res) => {
  try {
    const hoyISO = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" })).toISOString().split("T")[0];

    const [{ count: totalNegocios }, { count: negociosActivos }, { count: negociosPremium },
           { count: turnosHoy }, { data: registrosHoy }, { data: ultimosNegocios }] = await Promise.all([
      supabase.from("usuarios").select("id", { count: "exact", head: true }),
      supabase.from("usuarios").select("id", { count: "exact", head: true }).eq("activo", "true"),
      supabase.from("usuarios").select("id", { count: "exact", head: true }).eq("plan", "basico"),
      supabase.from("turnos").select("id", { count: "exact", head: true }).eq("fecha", hoyISO).neq("estado", "cancelado"),
      supabase.from("usuarios").select("id").gte("created_at", hoyISO),
      supabase.from("usuarios").select("slug, business_name, plan, created_at").order("created_at", { ascending: false }).limit(10),
    ]);

    const { count: negociosVip } = await supabase.from("usuarios").select("id", { count: "exact", head: true }).eq("plan", "premium");

    res.json({
      success: true,
      resumen: {
        total_negocios:   totalNegocios   || 0,
        negocios_activos: negociosActivos || 0,
        negocios_premium: negociosPremium || 0,
        negocios_vip:     negociosVip     || 0,
        turnos_hoy:       turnosHoy       || 0,
        registros_hoy:    registrosHoy?.length || 0,
        ultimos_negocios: ultimosNegocios || [],
      },
    });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener el resumen." });
  }
});

// GET /internal/turnos-hoy — reservas de hoy, de todos los negocios
app.get("/internal/turnos-hoy", requireSuperadmin, async (req, res) => {
  try {
    const hoyISO = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" })).toISOString().split("T")[0];
    const { data, error } = await supabase.from("turnos")
      .select("id, slug, nombre, apellido, hora, servicio_nombre, precio_cobrado, estado, pago_estado, metodo_pago")
      .eq("fecha", hoyISO).neq("estado", "cancelado")
      .order("slug", { ascending: true }).order("hora", { ascending: true });
    if (error) throw error;
    res.json({ success: true, fecha: hoyISO, turnos: data || [] });
  } catch (e) {
    res.status(500).json({ success: false, error: "Error al obtener los turnos de hoy." });
  }
});

// ══════════════════════════════════════════════════════════════
// AUTH — Recuperación de contraseña
// ══════════════════════════════════════════════════════════════
app.post("/auth/forgot-password", limiterAuth, async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    if (!email || !validateEmail(email))
      return res.status(400).json({ success: false, error: "Email inválido." });
    if (!process.env.RESEND_API_KEY)
      return res.status(503).json({ success: false, error: "El correo no está disponible ahora. Volvé a intentar." });

    const { data: user } = await supabase
      .from("usuarios").select("id, nombre_persona, email")
      .eq("email", email).maybeSingle();

    if (!user) {
      const { data: miembro } = await supabase.from("equipo")
        .select("id, slug, nombre, apellido, login_email, activo, es_dueño")
        .eq("login_email", email).eq("es_dueño", false).maybeSingle();
      if (!miembro || !isActivo(miembro.activo))
        return res.json({ success: true, message: "Si el email existe, vas a recibir un enlace." });
      const token = crypto.randomUUID();
      const expiry = new Date(Date.now() + 1000 * 60 * 30);
      await supabase.from("equipo").update({
        login_reset_token: token,
        login_reset_token_expiry: expiry.toISOString(),
      }).eq("id", miembro.id);
      const resetUrl = `${WEB_URL}/cambiar-contraseña?token=${token}`;
      await sendAccountEmail({
        to: miembro.login_email, name: `${miembro.nombre}${miembro.apellido ? ` ${miembro.apellido}` : ""}`,
        subject: "Cambiá tu contraseña de Turnits", intro: "Recibimos una solicitud para cambiar tu contraseña.",
        action: "Cambiar contraseña", url: resetUrl, expiry: "El enlace vence en 30 minutos.",
        idempotencyKey: `password-reset/${token}`,
      });
      return res.json({ success: true, message: "Si el email existe, vas a recibir un enlace." });
    }

    const token  = crypto.randomUUID();
    const expiry = new Date(Date.now() + 1000 * 60 * 30);

    await supabase.from("usuarios").update({
      reset_token:        token,
      reset_token_expiry: expiry.toISOString(),
    }).eq("id", user.id);

    const resetUrl = `${WEB_URL}/cambiar-contraseña?token=${token}`;

    await sendAccountEmail({
      to: user.email, name: user.nombre_persona,
      subject: "Cambiá tu contraseña de Turnits", intro: "Recibimos una solicitud para cambiar tu contraseña.",
      action: "Cambiar contraseña", url: resetUrl, expiry: "El enlace vence en 30 minutos.",
      idempotencyKey: `password-reset/${token}`,
    });

    res.json({ success: true, message: "Si el email existe, vas a recibir un enlace." });
  } catch (e) {
    console.error("Error enviando recuperación de contraseña:", e.message);
    res.status(503).json({ success: false, error: "No pudimos enviar el correo. Volvé a intentar." });
  }
});

app.post("/auth/reset-password", limiterAuth, async (req, res) => {
  try {
    const { token, new_password } = req.body;
    if (!token || !new_password)
      return res.status(400).json({ success: false, error: "Faltan token y nueva contraseña." });
    if (!validatePassword(new_password))
      return res.status(400).json({ success: false, error: PASSWORD_ERROR });

    const { data: user } = await supabase
      .from("usuarios").select("id, reset_token_expiry")
      .eq("reset_token", token).maybeSingle();

    const hash = await bcrypt.hash(String(new_password), BCRYPT_ROUNDS);
    if (user) {
      if (new Date(user.reset_token_expiry) < new Date())
        return res.status(400).json({ success: false, error: "El token expiró. Solicitá uno nuevo." });
      await supabase.from("usuarios").update({ password: hash, reset_token: null, reset_token_expiry: null }).eq("id", user.id);
    } else {
      const { data: miembro } = await supabase.from("equipo")
        .select("id, login_reset_token_expiry, activo, es_dueño")
        .eq("login_reset_token", token).eq("es_dueño", false).maybeSingle();
      if (!miembro)
        return res.status(400).json({ success: false, error: "Token inválido o ya usado." });
      if (!isActivo(miembro.activo))
        return res.status(403).json({ success: false, error: "Este acceso fue desactivado por el titular." });
      if (!miembro.login_reset_token_expiry || new Date(miembro.login_reset_token_expiry) < new Date())
        return res.status(400).json({ success: false, error: "El token expiró. Solicitá uno nuevo." });
      const { error: actualizarError } = await supabase.from("equipo").update({
        login_password: hash,
        login_activado: true,
        login_reset_token: null,
        login_reset_token_expiry: null,
      }).eq("id", miembro.id);
      if (actualizarError) throw actualizarError;
    }

    res.json({ success: true, message: "Contraseña actualizada correctamente." });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.post("/auth/send-verification", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.auth.slug);
    const { data: user } = await supabase
      .from("usuarios").select("id, email, nombre_persona, email_verificado")
      .eq("slug", slug).maybeSingle();

    if (!user) return res.status(404).json({ success: false, error: "Usuario no encontrado." });
    if (user.email_verificado) return res.json({ success: true, message: "El email ya está verificado." });

    const token = crypto.randomUUID();
    await supabase.from("usuarios").update({ verificacion_token: token }).eq("id", user.id);

    const verificarUrl = `${API_URL}/auth/verify-email?token=${token}`;
    await sendNotificationEmail({ action: "verificarEmail", email: user.email, nombre: user.nombre_persona, verificarUrl });

    res.json({ success: true, message: "Email de verificación enviado." });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get("/auth/verify-email", async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.redirect(`${PANEL_URL}?status=verificacion_error`);

    const { data: user } = await supabase
      .from("usuarios").select("id, slug")
      .eq("verificacion_token", token).maybeSingle();

    if (!user) return res.redirect(`${PANEL_URL}?status=verificacion_error`);

    await supabase.from("usuarios").update({ email_verificado: true, verificacion_token: null }).eq("id", user.id);
    invalidateCache(user.slug);
    res.redirect(`${PANEL_URL}/${user.slug}?status=verificacion_ok`);
  } catch (e) {
    res.redirect(`${PANEL_URL}?status=verificacion_error`);
  }
});

// El correo de acceso cambia únicamente después de verificar la nueva dirección.
app.post("/cuenta/:slug/cambiar-email", requireAuth, limiterAuth, async (req, res) => {
  if (req.auth.rol && req.auth.rol !== "owner") return res.status(403).json({ success: false, error: "Solo el titular puede cambiar el correo." });
  const newEmail = String(req.body?.email || "").trim().toLowerCase();
  if (newEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return res.status(400).json({ success: false, error: "Ingresá un correo válido." });
  if (!process.env.RESEND_API_KEY) return res.status(503).json({ success: false, error: "El correo de verificación no está disponible ahora." });
  try {
    const slug = cleanSlug(req.params.slug);
    const { data: user, error: userError } = await supabase.from("usuarios").select("id,email,nombre_persona").eq("slug", slug).single();
    if (userError || !user) return res.status(404).json({ success: false, error: "Cuenta no encontrada." });
    if (user.email?.toLowerCase() === newEmail) return res.status(400).json({ success: false, error: "Ese ya es tu correo de acceso." });
    const [business, consumer, member, admin, pending] = await Promise.all([
      supabase.from("usuarios").select("id").ilike("email", newEmail).maybeSingle(),
      supabase.from("consumidores").select("id").ilike("email", newEmail).maybeSingle(),
      supabase.from("equipo").select("id").ilike("login_email", newEmail).maybeSingle(),
      supabase.from("admins").select("id").ilike("email", newEmail).maybeSingle(),
      supabase.from("account_email_changes").select("created_at").eq("usuario_id", user.id).maybeSingle(),
    ]);
    if (business.error || consumer.error || member.error || admin.error || pending.error) throw business.error || consumer.error || member.error || admin.error || pending.error;
    if (business.data || consumer.data || member.data || admin.data) return res.status(409).json({ success: false, error: "Ese correo ya está en uso." });
    if (pending.data && Date.now() - Date.parse(pending.data.created_at) < 60000) return res.status(429).json({ success: false, error: "Esperá un minuto antes de pedir otro enlace." });
    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const { error: saveError } = await supabase.from("account_email_changes").upsert({ usuario_id: user.id, new_email: newEmail, token_hash: tokenHash, expires_at: new Date(Date.now() + 3600000).toISOString(), created_at: new Date().toISOString() }, { onConflict: "usuario_id" });
    if (saveError) throw saveError;
    const verificarUrl = `${API_URL}/auth/confirm-email-change?token=${token}`;
    await sendAccountEmail({
      to: newEmail, name: user.nombre_persona,
      subject: "Confirmá tu nuevo correo de Turnits", intro: "Recibimos una solicitud para cambiar el correo de acceso a tu cuenta.",
      action: "Confirmar correo", url: verificarUrl, expiry: "El enlace vence en una hora. Tu correo actual seguirá activo hasta que confirmes el nuevo.",
      idempotencyKey: `email-change/${tokenHash}`,
    });
    res.set("Cache-Control", "no-store").json({ success: true, message: "Te enviamos un enlace al nuevo correo. Vence en una hora." });
  } catch (error) {
    console.error("Error solicitando cambio de correo:", error.message);
    res.status(503).json({ success: false, error: "No pudimos enviar el enlace. Volvé a intentar." });
  }
});

app.get("/auth/confirm-email-change", async (req, res) => {
  const destination = (status) => `${WEB_URL}/app/cuenta?seccion=datos&email=${status}`;
  const token = String(req.query.token || "");
  if (!/^[a-f0-9]{64}$/.test(token)) return res.redirect(destination("error"));
  try {
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const { data: change, error } = await supabase.from("account_email_changes").select("usuario_id,new_email,expires_at").eq("token_hash", hash).maybeSingle();
    if (error || !change || Date.parse(change.expires_at) < Date.now()) return res.redirect(destination("error"));
    const { data: user, error: userError } = await supabase.from("usuarios").select("slug").eq("id", change.usuario_id).single();
    if (userError || !user) return res.redirect(destination("error"));
    const { error: updateError } = await supabase.from("usuarios").update({ email: change.new_email, email_verificado: true }).eq("id", change.usuario_id);
    if (updateError) return res.redirect(destination("error"));
    await supabase.from("account_email_changes").delete().eq("usuario_id", change.usuario_id);
    invalidateCache(user.slug);
    return res.redirect(destination("ok"));
  } catch (error) {
    console.error("Error confirmando cambio de correo:", error.message);
    return res.redirect(destination("error"));
  }
});

app.get("/auth/reset-token-info", async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(400).json({ success: false, error: "Token requerido." });

    const { data: user } = await supabase
      .from("usuarios").select("slug, nombre_persona, reset_token_expiry")
      .eq("reset_token", token).maybeSingle();

    if (user) {
      if (new Date(user.reset_token_expiry) < new Date())
        return res.status(400).json({ success: false, error: "El token expiró." });
      return res.json({ success: true, slug: user.slug, nombre: user.nombre_persona, tipo: "owner" });
    }
    const { data: miembro } = await supabase.from("equipo")
      .select("slug, nombre, apellido, login_reset_token_expiry, activo, es_dueño")
      .eq("login_reset_token", token).eq("es_dueño", false).maybeSingle();
    if (!miembro || !isActivo(miembro.activo))
      return res.status(400).json({ success: false, error: "Token inválido o ya usado." });
    if (!miembro.login_reset_token_expiry || new Date(miembro.login_reset_token_expiry) < new Date())
      return res.status(400).json({ success: false, error: "El token expiró." });
    res.json({ success: true, slug: miembro.slug, nombre: `${miembro.nombre}${miembro.apellido ? ` ${miembro.apellido}` : ""}`, tipo: "empleado" });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
// PAGOS — Mercado Pago
// POST /api/create-preference
// ══════════════════════════════════════════════════════════════

// Tarjetas: la clave pública pertenece a la aplicación de Turnits, no al vendedor.
app.get("/api/card-config", (_req,res)=>res.json({enabled:!!(process.env.MP_TURNERO_PUBLIC_KEY && process.env.JWT_SECRET)}));

const cardPaymentLocks = new Set();
function cardProviderDiagnostic(httpStatus, response) {
  // Sólo identificadores del proveedor y nombres de campos: nunca el token,
  // número de tarjeta, CVV, email, documento ni la respuesta completa de MP.
  const safeCode = value => {
    if (typeof value !== "string" && typeof value !== "number") return null;
    const code = String(value).trim();
    if (/^(?:\d{1,6}|[a-z][a-z0-9_]{0,63})$/i.test(code) && !/app_usr|bearer|test_/i.test(code)) return code;
    return null;
  };
  const causes = Array.isArray(response?.cause) ? response.cause.slice(0,8) : [];
  const codes = causes.map(cause => safeCode(cause?.code)).filter(Boolean);
  const errorCode = safeCode(response?.error) || "provider_error";
  const descriptions = [response?.message, ...causes.map(cause => cause?.description)]
    .filter(value => typeof value === "string").join(" ").toLowerCase();
  const fields = ["application_fee", "marketplace_fee", "public_key", "access_token", "token", "payer", "collector", "payment_method_id", "issuer_id", "installments", "transaction_amount", "notification_url", "metadata", "external_reference"]
    .filter(field => descriptions.includes(field));
  return {http_status:httpStatus,error_code:errorCode,cause_codes:codes,fields,
    reference:`MP-${httpStatus}-${codes[0] || errorCode}`};
}
function verifyCardSession(value) {
  return jwt.verify(value, process.env.JWT_SECRET + ":card-checkout", {algorithms:["HS256"], audience:"turnits-card"});
}
const browseCheckoutLocks=new Set();
async function crearCheckoutOffer(t,ctx,cardCheckout) {
 if(ctx.config.agenda_sin_pagos)throw Object.assign(new Error('Los cobros están desactivados.'),{publicMessage:'El negocio desactivó los cobros. Esta oferta ya no está disponible.',status:409});
 if(cardCheckout)throw Object.assign(new Error('Usá Mercado Pago para completar el pago de esta oferta.'),{publicMessage:'Pagá esta oferta desde Mercado Pago, donde también podés usar tu tarjeta.',status:400});
 if(browseCheckoutLocks.has(t.id))throw Object.assign(new Error('Pago en preparación.'),{publicMessage:'Estamos preparando tu pago. Esperá unos segundos.',status:409});
 browseCheckoutLocks.add(t.id);
 try {
  const {user,member,config}=ctx;
  const token=usaCuentaMpPersonal(member)?await obtenerTokenMpVigenteEquipo(t.slug,member.id,member):await obtenerTokenMpVigente(t.slug,user);
  if(!token)throw new Error('Mercado Pago no conectado.');
  let {data:pending,error:pe}=await supabase.from('pagos_pendientes').select('*').eq('browse_turno_id',t.id).maybeSingle();if(pe)throw pe;
  if(pending && ['nombre','apellido','telefono','email'].some(key=>pending[key]!==t[key])){
   const contact={nombre:t.nombre,apellido:t.apellido,telefono:t.telefono,email:t.email};
   const {error}=await supabase.from('pagos_pendientes').update(contact).eq('id',pending.id);if(error)throw error;
   pending={...pending,...contact};
  }
  if(pending?.browse_payment_url)return {success:true,payment_url:pending.browse_payment_url,monto:Number(t.precio_cobrado)};
  if(!pending){const inserted=await supabase.from('pagos_pendientes').insert({slug:t.slug,nombre:t.nombre,apellido:t.apellido,telefono:t.telefono,email:t.email,fecha:t.fecha,hora:t.hora,servicio_id:t.servicio_id,servicio_nombre:t.servicio_nombre,equipo_id:t.equipo_id,equipo_nombre:t.equipo_nombre,precio_servicio:Number(t.precio_cobrado),metodo_pago:'total',monto:Number(t.precio_cobrado),extras:[],monto_extras:0,estado:'pendiente',consumidor_id:t.consumidor_id,browse_turno_id:t.id,duracion_reservada:t.duracion_reservada}).select('*').single();if(inserted.error)throw inserted.error;pending=inserted.data;}
  const fee=planCobraComision(user.plan,user.estado_suscripcion)?calcularComisionTurnits(Number(t.precio_cobrado),user.plan,user.estado_suscripcion):0;
  const body={items:[{title:`${t.servicio_nombre} · Turnits Offer`,unit_price:Number(t.precio_cobrado),quantity:1,currency_id:'ARS'}],payer:{name:t.nombre,email:t.email,...(t.apellido?{surname:t.apellido}:{})},external_reference:pending.id,metadata:{slug:t.slug,browse_turno_id:t.id},notification_url:`${API_URL}/webhook/mp`,back_urls:{success:receiptAccess.url(SUCCESS_URL,{slug:t.slug,turnoId:t.id}),pending:receiptAccess.url(PENDIENTE_URL,{slug:t.slug,turnoId:t.id}),failure:receiptAccess.url(ERROR_URL,{slug:t.slug,turnoId:t.id})},auto_return:'approved',expires:true,expiration_date_to:new Date(t.browse_cierre).toISOString(),...(fee>0?{marketplace_fee:fee}:{})};
  const pref=await new Preference(new MercadoPagoConfig({accessToken:token})).create({body,requestOptions:{idempotencyKey:`offer-${t.id}`}});
  const {error:saveError}=await supabase.from('pagos_pendientes').update({preference_id:pref.id,browse_payment_url:pref.init_point}).eq('id',pending.id);if(saveError)throw saveError;
  return {success:true,payment_url:pref.init_point,monto:Number(t.precio_cobrado)};
 }finally{browseCheckoutLocks.delete(t.id)}
}
async function cardContext(session) {
  const {data:pending,error}=await supabase.from("pagos_pendientes").select("*").eq("id",session.pending_id).maybeSingle();
  if(error)throw error;
  if(!pending || pending.slug!==session.slug || Number(pending.monto)!==session.amount)throw new Error("Sesión de pago inválida.");
  const {data:user}=await supabase.from("usuarios").select("*").eq("slug",pending.slug).maybeSingle();
  if(!user)throw new Error("El negocio ya no está disponible.");
  if(user.modo_agenda === "presupuesto")throw new Error("Este negocio coordina sus servicios mediante presupuesto.");
  let member=null;
  if(pending.equipo_id){const {data}=await supabase.from("equipo").select("*").eq("id",pending.equipo_id).eq("slug",pending.slug).maybeSingle();member=data;}
  const config=configNegocioParaEquipo(user,member);
  const token=config.mp_access_token && (usaCuentaMpPersonal(member) ? await obtenerTokenMpVigenteEquipo(pending.slug,member.id,member) : await obtenerTokenMpVigente(pending.slug,user));
  if(!token)throw new Error("El negocio debe reconectar Mercado Pago.");
  return {pending,user,member,config,token};
}
async function findCardPayment(ctx) {
  const url=ctx.pending.payment_id
    ? "https://api.mercadopago.com/v1/payments/"+encodeURIComponent(ctx.pending.payment_id)
    : "https://api.mercadopago.com/v1/payments/search?external_reference="+encodeURIComponent(ctx.pending.id)+"&sort=date_created&criteria=desc";
  const response=await fetch(url,{headers:{Authorization:"Bearer "+ctx.token}});
  if(!response.ok)throw new Error("No pudimos consultar el estado del pago. Intentá nuevamente.");
  const data=await response.json();
  return ctx.pending.payment_id ? data : data.results?.[0] || null;
}
// MP can deliver old rejected/pending webhooks after an approved event.
// Never replace the first confirmed payment identity with an older attempt.
async function actualizarPagoPendienteReserva(id,paymentId,estado) {
  if(!id)return;
  const {error}=await supabase.from("pagos_pendientes").update({payment_id:String(paymentId),estado})
    .eq("id",id).neq("estado","aprobado");
  if(error)throw error;
}
async function finishCardPayment(ctx,pay,res) {
  if(!pay || pay.external_reference!==ctx.pending.id || Number(pay.transaction_amount)!==Number(ctx.pending.monto) || pay.currency_id!=="ARS")
    return res.status(409).json({error:"No pudimos verificar el pago."});
  if(!["credit_card","debit_card","prepaid_card"].includes(pay.payment_type_id))return res.status(409).json({error:"Medio de pago inválido."});
  const state=pay.status==="approved"?"aprobado":["pending","in_process","authorized","in_mediation"].includes(pay.status)?"pendiente":"rechazado";
  if(state!=="aprobado")await actualizarPagoPendienteReserva(ctx.pending.id,pay.id,state);
  if(state==="aprobado") {
    let mpFee=null,appFee=null;
    if(Array.isArray(pay.fee_details)) {
      mpFee=0;appFee=0;
      for(const f of pay.fee_details){if(f.fee_payer==="payer")continue;if(f.type==="application_fee")appFee+=Number(f.amount||0);else mpFee+=Number(f.amount||0);}
    }
    try {
      await procesarPagoConfirmado({...ctx.pending,stock_pago_id:ctx.pending.id,tipo_cobro:ctx.pending.metodo_pago,payment_id:pay.id,estado:state,moneda:"ARS",comision_mp:mpFee,comision_plataforma:appFee});
    } catch (error) {
      if (!errorStockProductos(error) || !await devolverPagoSinStock(ctx.token, pay.id, ctx.pending.id)) throw error;
      return res.json({status:"rejected",message:"Se agotó un producto de la reserva. Solicitamos la devolución de tu pago."});
    }
    await actualizarPagoPendienteReserva(ctx.pending.id,pay.id,state);
    const {data:turno,error:turnoError}=await supabase.from("turnos").select("id").eq("payment_id",String(pay.id)).eq("slug",ctx.pending.slug).maybeSingle();
    if(turnoError)throw turnoError;
    if(turno)return res.json({status:"approved",success_url:receiptAccess.url(SUCCESS_URL,{slug:ctx.pending.slug,turnoId:turno.id})});
    return res.json({status:"review",message:"El pago fue aprobado, pero la reserva requiere revisión del negocio. No vuelvas a pagar."});
  }
  if(state==="pendiente")return res.json({status:"pending",message:"Mercado Pago está revisando tu pago. No vuelvas a pagar."});
  if(pay.status==="rejected"){
    const detail=cardRejectionDetail(pay);
    console.warn("MP card rejected:", JSON.stringify({payment_id:detail.paymentId,status_detail:detail.code}));
    return res.json({status:"rejected",message:detail.message});
  }
  return res.json({status:"rejected",message:"El pago no se completó. Revisá su estado en Mercado Pago antes de volver a pagar."});
}
app.post("/api/card-payment",limiterBooking,async(req,res)=>{
  let lock, attempted=false;
  try {
    let session;
    try{session=verifyCardSession(req.body.checkout_token);}catch{return res.status(401).json({error:"La sesión de pago venció. Volvé a confirmar tus datos."});}
    if(cardPaymentLocks.has(session.pending_id))return res.status(409).json({error:"El pago ya se está procesando. Esperá unos segundos."});
    lock=session.pending_id;
    cardPaymentLocks.add(lock);
    const ctx=await cardContext(session);
    const existing=await findCardPayment(ctx);
    if(existing){attempted=true;return await finishCardPayment(ctx,existing,res);}
    if(ctx.pending.stock_vence_at && Date.parse(ctx.pending.stock_vence_at) <= Date.now())return res.status(409).json({status:"not_charged",error:"Venció el plazo de pago. Volvé a elegir los productos."});
    if(ctx.config.agenda_sin_pagos)return res.status(409).json({status:"not_charged",error:"El negocio desactivó los cobros. Volvé a la agenda para reservar sin pago."});
    const card=req.body.card || {};
    if(typeof card.token!=="string" || card.token.length>300 || !/^[a-zA-Z0-9_-]+$/.test(card.token) || typeof card.payment_method_id!=="string" || !Number.isInteger(Number(card.installments)) || Number(card.installments)<1 || Number(card.installments)>48 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(card.payer?.email || ""))
      return res.status(400).json({status:"not_charged",error:"Revisá los datos de la tarjeta y el email."});
    // Verificamos el tipo de medio en MP; el importe y la comisión nunca vienen del navegador.
    const methodsRes=await fetch("https://api.mercadopago.com/v1/payment_methods",{headers:{Authorization:"Bearer "+ctx.token}});
    if(!methodsRes.ok)throw new Error("No pudimos verificar la tarjeta.");
    const methods=await methodsRes.json();
    if(!methods.some(m=>m.id===card.payment_method_id && ["credit_card","debit_card","prepaid_card"].includes(m.payment_type_id)))return res.status(400).json({status:"not_charged",error:"Elegí una tarjeta de crédito o débito válida."});
    if(!horaDentroDeIntervalos(ctx.config.horarios,ctx.config.excepciones,ctx.pending.fecha,ctx.pending.hora) || !cumpleAnticipacionReserva(ctx.pending.fecha,ctx.pending.hora,ctx.config.anticipacion_minutos))return res.status(409).json({status:"not_charged",error:"Ese horario ya no está disponible. Volvé a elegir el turno."});
    const debt=await validarReservasPorComisiones(ctx.pending.slug);
    if(!debt.permitido || ctx.user.estado_suscripcion==="suspendido" || (ctx.user.fecha_vencimiento && diasHastaVencer(ctx.user.fecha_vencimiento)<=0))return res.status(403).json({status:"not_charged",error:"La agenda está pausada temporalmente."});
    await promoDisponibilidad(ctx.pending.slug,ctx.pending.fecha,ctx.pending.hora,ctx.pending.promocion || null,ctx.config,ctx.member,ctx.pending.servicio_id);
    const body={token:card.token,payment_method_id:card.payment_method_id,installments:Number(card.installments),transaction_amount:session.amount,
      description:ctx.pending.servicio_nombre || "Reserva Turnits",external_reference:ctx.pending.id,notification_url:API_URL+"/webhook/mp",
      payer:{email:card.payer.email.trim().toLowerCase(),...(card.payer.identification ? {identification:{type:String(card.payer.identification.type || "").slice(0,20),number:String(card.payer.identification.number || "").slice(0,30)}}:{})},
      ...(card.issuer_id ? {issuer_id:String(card.issuer_id).slice(0,40)}:{}),...(session.fee>0?{application_fee:session.fee}:{}),metadata:{...ctx.pending,card_checkout:true}};
    attempted=true;
    const response=await fetch("https://api.mercadopago.com/v1/payments",{method:"POST",headers:{Authorization:"Bearer "+ctx.token,"Content-Type":"application/json","X-Idempotency-Key":ctx.pending.id},body:JSON.stringify(body)});
    const pay=await response.json();
    if(!response.ok) {
      const diagnostic = cardProviderDiagnostic(response.status,pay);
      console.error("❌ MP card-payment:", JSON.stringify({slug:ctx.pending.slug,pending_id:ctx.pending.id,...diagnostic}));
      const feeConnectionRejected = response.status===400 && !pay?.id && (diagnostic.cause_codes.includes("2059") || diagnostic.error_code==="2059");
      return res.status(response.status>=500?503:400).json({status:feeConnectionRejected?"not_charged":"unknown",reference:diagnostic.reference,
        error:feeConnectionRejected
          ? `Mercado Pago no habilitó el reparto de comisión con la cuenta conectada a este negocio. Contactá al negocio para revisar la conexión de cobros. El cobro no se inició. Referencia: ${diagnostic.reference}.`
          : response.status>=500
          ? `No pudimos confirmar el resultado. Referencia: ${diagnostic.reference}. Consultá el estado antes de volver a pagar.`
          : `Mercado Pago no aceptó la solicitud de pago. Referencia: ${diagnostic.reference}. Consultá el estado antes de volver a pagar.`});
    }
    return await finishCardPayment(ctx,pay,res);
  }catch{return res.status(attempted?503:400).json({status:attempted?"unknown":"not_charged",error:attempted?"No pudimos confirmar el resultado. Consultá el estado antes de volver a pagar.":"No se inició el cobro. Volvé a elegir el turno y revisá la conexión del negocio."});}
  finally{if(lock)cardPaymentLocks.delete(lock);}
});
app.post("/api/card-payment/status",limiterBooking,async(req,res)=>{
  try {
    const session=verifyCardSession(req.body.checkout_token);
    const ctx=await cardContext(session),pay=await findCardPayment(ctx);
    if(!pay)return res.json({status:"not_found",message:"Todavía no recibimos un pago. Podés volver a consultar su estado."});
    return await finishCardPayment(ctx,pay,res);
  }catch{return res.status(400).json({error:"No pudimos consultar el pago. Contactá al negocio antes de volver a pagar."});}
});

// A basket has one payment record and several appointments. Prices, staff and
// availability are resolved again on the server; the client never sets totals.
async function prepararReservaGrupo(req, { tickets = false } = {}) {
  const slug = cleanSlug(req.body?.slug || "");
  const requested = req.body?.reservas;
  if (!slug || !Array.isArray(requested) || requested.length < 1 || requested.length > 8)
    throw promoError("Elegí entre 1 y 8 turnos para reservar.");
  const nombre = String(req.body?.nombre || "").trim();
  const telefono = cleanPhone(String(req.body?.telefono || ""));
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (nombre.length < 2 || nombre.length > 80 || !validatePhone(telefono) || (email && !validateEmail(email)))
    throw promoError("Revisá los datos de contacto antes de continuar.");
  const {data:user,error:ue}=await supabase.from("usuarios").select("*").eq("slug",slug).maybeSingle();
  if(ue)throw ue;
  if(!user || !isActivo(user.activo))throw promoError("El negocio ya no está disponible.");
  const diasRestantes=user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
  if(user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0))throw promoError("La agenda está pausada.");
  if(await agendaPausadaPorComisiones(slug,user.plan))throw promoError("La agenda está pausada por un saldo pendiente.");
  const items=[];
  const activeBranches = await sucursalesApp.sedesActivas(slug, user);
  let baseConfig=null, sellerId=null;
  for(const input of requested) {
    const servicioId=String(input?.servicio_id || "");
    const equipoId=String(input?.equipo_id || "");
    const fecha=String(input?.fecha || "");
    const hora=String(input?.hora || "").slice(0,5);
    if(!UUID_REGEX.test(servicioId) || (equipoId && !UUID_REGEX.test(equipoId)) ||
       !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}$/.test(hora))
      throw promoError("Revisá el servicio, profesional, día y hora de cada turno.");
    let empleado=null;
    if(equipoId){
      const {data,error}=await supabase.from("equipo").select("*").eq("slug",slug).eq("id",equipoId).eq("activo",true).maybeSingle();
      if(error)throw error;
      if(!data)throw promoError("Un profesional ya no está disponible.");
      empleado=data;
      const {data:assignment,error:ae}=await supabase.from("servicio_equipo").select("id").eq("servicio_id",servicioId).eq("equipo_id",equipoId).maybeSingle();
      if(ae)throw ae;
      if(!assignment)throw promoError("Un profesional ya no ofrece el servicio elegido.");
    }
    const config=configNegocioParaEquipo(user,empleado);
    const branch = sedeDelDia(empleado, fecha);
    if ((input?.sucursal_id && input.sucursal_id !== branch) || !activeBranches.has(branch))
      throw promoError("Un profesional no atiende en la sucursal elegida para esa fecha.");
    const itemSeller=usaCuentaMpPersonal(empleado) ? empleado.id : "negocio";
    if(sellerId !== null && itemSeller !== sellerId)throw promoError("Estos profesionales cobran en cuentas distintas. Reservalos por separado.");
    sellerId=itemSeller;
    if(baseConfig && (config.metodo_pago !== baseConfig.metodo_pago ||
       config.agenda_sin_pagos !== baseConfig.agenda_sin_pagos ||
       config.porcentaje_sena !== baseConfig.porcentaje_sena))
      throw promoError("Estos turnos tienen condiciones de pago distintas. Reservalos por separado.");
    baseConfig=config;
    if(!horaDentroDeIntervalos(config.horarios,config.excepciones,fecha,hora) ||
       !cumpleAnticipacionReserva(fecha,hora,config.anticipacion_minutos))
      throw promoError("Un horario ya no está disponible. Elegí otro.");
    const {data:raw,error:se}=await supabase.from("servicios").select("*").eq("slug",slug).eq("id",servicioId).maybeSingle();
    if(se)throw se;
    if(!raw || !isActivo(raw.activo))throw promoError("Un servicio ya no está disponible.");
    const service=await aplicarVarianteServicio(slug,servicioId,empleado?.id,raw);
    const promo=await resolverPromoBooking(slug,input?.promocion_id,servicioId,fecha,empleado?.id);
    await promoDisponibilidad(slug,fecha,hora,promo,config,empleado,servicioId);
    const price=Math.round(Number(promo?.precio_final ?? service.precio ?? 0)*100)/100;
    if(!Number.isFinite(price) || price<0)throw promoError("El precio de un servicio no es válido.");
    items.push({servicio_id:servicioId,servicio_nombre:promo?.nombre || service.nombre,equipo_id:empleado?.id || null,
      es_dueno:empleado?.es_dueño === true, sucursal_id:branch === "principal" ? null : branch,
      equipo_nombre:empleado ? `${empleado.nombre}${empleado.apellido ? " " + empleado.apellido : ""}` : null,
      fecha,hora,duracion:Number(promo?.duracion || service.duracion || config.duracion_turno || 30),
      capacidad:Number(promo?.capacidad || service.capacidad || config.capacidad_por_turno || 1),
      precio:price,promocion:promo || null,
      extras:promo?.extras || [],monto_extras:promo?.montoExtras || 0});
  }
  // Check the basket itself for collisions before any payment is opened.
  const minute=h=>Number(h.slice(0,2))*60+Number(h.slice(3,5));
  for(let a=0;a<items.length;a++)for(let b=0;b<a;b++){
    const x=items[a],y=items[b];
    if(x.fecha===y.fecha && (x.equipo_id===y.equipo_id || (x.es_dueno && !y.equipo_id) || (y.es_dueno && !x.equipo_id)) && minute(x.hora)<minute(y.hora)+y.duracion && minute(y.hora)<minute(x.hora)+x.duracion)
      throw promoError("Dos turnos del carrito se superponen. Elegí otro horario.");
  }
  const today=promoHoyArgentina();
  const [byPhone,byEmail]=await Promise.all([
    supabase.from("turnos").select("id").eq("slug",slug).gte("fecha",today).neq("estado","cancelado").eq("telefono",telefono).limit(1),
    email ? supabase.from("turnos").select("id").eq("slug",slug).gte("fecha",today).neq("estado","cancelado").eq("email",email).limit(1) : Promise.resolve({data:[]})
  ]);
  if(byPhone.error || byEmail.error)throw byPhone.error || byEmail.error;
  if(byPhone.data?.length || byEmail.data?.length)throw promoError("Ya tenés un turno activo con este negocio.");
  if(!tickets && !mediosOfflinePermitidos(user) && !baseConfig?.mp_access_token)
    throw promoError("El negocio debe conectar Mercado Pago para recibir reservas.");
  return {slug,user,items,config:baseConfig,sellerId,nombre,telefono,email,
    apellido:String(req.body?.apellido || "").trim().slice(0,80),total:Math.round(items.reduce((n,i)=>n+i.precio,0)*100)/100};
}

async function guardarGrupoPendiente(group,monto) {
  const first=group.items[0];
  const {data,error}=await supabase.from("pagos_pendientes").insert({
    slug:group.slug,nombre:group.nombre,apellido:group.apellido,telefono:group.telefono,email:group.email,
    fecha:first.fecha,hora:first.hora,servicio_id:first.servicio_id,servicio_nombre:first.servicio_nombre,
    equipo_id:first.equipo_id,equipo_nombre:first.equipo_nombre,precio_servicio:group.total,
    metodo_pago:group.config.metodo_pago,monto,estado:"pendiente",reserva_items:group.items,
    consumidor_id:group.consumidorId || null
  }).select("id").single();
  if(error)throw error;
  return data.id;
}

async function notificarReservaGrupo(slug,ids,paid,amount) {
  const {data:turnos,error}=await supabase.from("turnos").select("*").in("id",ids).order("grupo_reserva_orden");
  if(error)throw error;
  const {data:user}=await supabase.from("usuarios").select("email,business_name").eq("slug",slug).maybeSingle();
  for(const turno of turnos || []) {
    enviarMailTurno({adminEmail:user?.email,emailCliente:turno.email || "",nombreCliente:turno.nombre,
      fechaHora:`${turno.fecha} ${turno.hora}`,slug,servicio:turno.servicio_nombre || "",
      profesional:turno.equipo_nombre || "",precioTotal:Number(turno.precio_cobrado || 0),
      montoOnline:Number(turno.monto_pagado || 0),metodoPago:paid ? "mercadopago" : "none",
      tipoCobro:paid ? turno.tipo_cobro : null,extras:[],
      reprogramarUrl:armarReprogramarUrl(turno.id,turno.gestion_token,slug)});
  }
  crearNotificacion({slug,tipo:paid ? "pago_aprobado" : "turno_nuevo",titulo:`${(turnos || []).length} turnos reservados`,
    mensaje:`${turnos?.[0]?.nombre || "Un cliente"} reservó ${(turnos || []).length} turnos${paid ? ` y pagó $${amount}` : ""}.`,
    data:{turno_id:ids[0],seccion:"agenda"}});
}

app.post("/turnos/reservar-grupo",limiterBooking,async(req,res)=>{
  try{
    const group=await prepararReservaGrupo(req);
    if(!group.config.agenda_sin_pagos && (group.config.metodo_pago === "sena" || group.config.metodo_pago === "total") && group.total>0)
      return res.status(409).json({success:false,error:"Estos turnos requieren un pago para confirmarse."});
    group.consumidorId=await consumidorReserva(req);
    const pendingId=await guardarGrupoPendiente(group,0);
    const {data,error}=await supabase.rpc("confirmar_reserva_grupo",{p_pending_id:pendingId,p_payment_id:null,p_paid:false});
    if(error)throw error;
    await supabase.from("pagos_pendientes").update({estado:"aprobado"}).eq("id",pendingId);
    notificarReservaGrupo(group.slug,data,false,0).catch(e=>console.error("Aviso de grupo:",e.message));
    invalidateCache(group.slug);
    return res.json({success:true,turno_ids:data,comprobante_url:receiptAccess.url(SUCCESS_URL,{slug:group.slug,turnoId:data[0]})});
  }catch(e){const cupo=isBookingCapacityConflict(e)||e.code==="P0001"&&/horario.*(?:disponible|reservado)/i.test(e.message||"");return res.status(cupo?409:e.promoValidacion?400:500).json({success:false,error:cupo?"Un horario del carrito ya no está disponible.":e.promoValidacion?e.message:"No se pudo confirmar el grupo de reservas."});}
});

app.post("/membresias/:slug/canjear-grupo", limiterBooking, async (req, res) => {
  try {
    const consumidorId = await consumidorReserva(req);
    if (!consumidorId) return res.status(401).json({ success: false, error: "Iniciá sesión con tu cuenta de cliente." });
    const { reservas, nombre, apellido, telefono } = req.body || {};
    if (!Array.isArray(reservas) || reservas.some(item => !UUID_REGEX.test(item?.periodo_id || "") || item?.promocion_id)) {
      throw promoError("Elegí un ticket de servicio para cada turno del carrito.");
    }
    const customer = await consumerAccounts.findById(consumidorId);
    const group = await prepararReservaGrupo({ body: { slug: req.params.slug, reservas, nombre, apellido, telefono, email: customer.email } }, { tickets: true });
    group.consumidorId = consumidorId;
    group.total = 0;
    group.items = group.items.map(item => ({ ...item, precio: 0, canje_membresia: true }));
    const pendingId = await guardarGrupoPendiente(group, 0);
    const { data: ids, error } = await supabase.rpc("confirmar_grupo_con_tickets", {
      p_pending_id: pendingId, p_periodos: reservas.map(item => item.periodo_id),
    });
    if (error) throw error;
    notificarReservaGrupo(group.slug, ids, false, 0).catch(error => console.error("Aviso canje múltiple:", error.code || error.name));
    invalidateCache(group.slug);
    res.json({ success: true, comprobante_url: receiptAccess.url(SUCCESS_URL, { slug: group.slug, turnoId: ids[0] }) });
  } catch (error) {
    const conflict = error.promoValidacion || error.code === "P0001";
    if (!conflict && !error.status) console.error("Canje múltiple:", error.code || error.name);
    res.status(error.status || (conflict ? 409 : 500)).json({
      success: false, error: conflict || error.status === 401 ? error.message : "No se pudieron confirmar los turnos con tickets.",
    });
  }
});

app.post("/membresias/:slug/canjear", limiterBooking, async (req, res) => {
  let pendingId;
  let paymentOpened = false;
  let confirmed = false;
  try {
    const consumidorId = await consumidorReserva(req);
    if (!consumidorId) return res.status(401).json({ success: false, error: "Iniciá sesión con tu cuenta de cliente." });
    const slug = cleanSlug(req.params.slug);
    const { periodo_id, servicio_id, equipo_id, fecha, hora, sucursal_id, extra_ids, extra_cantidades, tickets_servicio, tickets_productos } = req.body || {};
    if (!UUID_REGEX.test(periodo_id || "") || typeof tickets_servicio !== "boolean" ||
        !tickets_productos || typeof tickets_productos !== "object" || Array.isArray(tickets_productos) ||
        (!tickets_servicio && !Object.keys(tickets_productos).length)) throw promoError("Elegí al menos un ticket para canjear.");
    const customer = await consumerAccounts.findById(consumidorId);
    const group = await prepararReservaGrupo({ body: {
      slug, nombre: req.body.nombre, apellido: req.body.apellido, telefono: req.body.telefono,
      email: customer.email, reservas: [{ servicio_id, equipo_id, fecha, hora, sucursal_id }],
    } }, { tickets: true });
    group.consumidorId = consumidorId;
    const item = group.items[0];
    const { extras } = await resolverExtras(slug, item.servicio_id, extra_ids, extra_cantidades, item.equipo_id);
    const redeemed = Object.entries(tickets_productos);
    if (redeemed.some(([id, units]) =>
      !Number.isInteger(units) || units < 1 || units > (extras.find(extra => extra.id === id)?.cantidad ?? 0)
    ) || (Array.isArray(extra_ids) && new Set(extra_ids).size !== extras.length)) throw promoError("Revisá los productos elegidos.");
    item.extras = extras.map(extra => {
      const tickets = tickets_productos[extra.id] ?? 0;
      return { ...extra, tickets, precio: Math.round(extra.precio_unitario * (extra.cantidad - tickets) * 100) / 100 };
    });
    item.monto_extras = item.extras.reduce((sum, extra) => sum + extra.precio, 0);
    item.precio = Math.round(((tickets_servicio ? 0 : item.precio) + item.monto_extras) * 100) / 100;
    item.canje_membresia = true;
    group.total = item.precio;
    let token;
    if (group.total > 0) {
      const ctx = group.sellerId === "negocio" ? { user: group.user, member: null } : await quoteGatewayContext(slug, group.sellerId);
      try { token = await quoteGatewayToken(ctx); }
      catch { throw promoError("El negocio debe conectar Mercado Pago para cobrar el saldo."); }
    }
    // La parte cubierta no integra el cobro ni la base de la comisión.
    group.config = { ...group.config, metodo_pago: "total" };
    pendingId = await guardarGrupoPendiente(group, group.total);
    const { error } = await supabase.rpc("reservar_tickets_membresia", {
      p_periodo_id: periodo_id, p_pending_id: pendingId, p_usa_servicio: tickets_servicio, p_productos: tickets_productos,
    });
    if (error) {
      if (error.code === "P0001") throw promoError(error.message);
      throw error;
    }

    if (group.total === 0) {
      const { data: ids, error: bookingError } = await supabase.rpc("confirmar_reserva_grupo", {
        p_pending_id: pendingId, p_payment_id: null, p_paid: false,
      });
      if (bookingError) {
        if (bookingError.code === "P0001") throw promoError(bookingError.message);
        throw bookingError;
      }
      confirmed = true;
      await supabase.from("pagos_pendientes").update({ estado: "aprobado" }).eq("id", pendingId);
      notificarReservaGrupo(slug, ids, false, 0).catch(error => console.error("Aviso canje:", error.code || error.name));
      invalidateCache(slug);
      return res.json({ success: true, comprobante_url: receiptAccess.url(SUCCESS_URL, { slug, turnoId: ids[0] }) });
    }
    const fee = planCobraComision(group.user.plan, group.user.estado_suscripcion)
      ? calcularComisionTurnits(group.total, group.user.plan, group.user.estado_suscripcion) : 0;
    const preference = await new Preference(new MercadoPagoConfig({ accessToken: token })).create({
      body: {
        items: [{ title: `Saldo del turno · ${item.servicio_nombre}`, unit_price: group.total, quantity: 1, currency_id: "ARS" }],
        payer: { email: group.email, name: group.nombre }, external_reference: pendingId,
        metadata: { slug, tipo: "canje_membresia" }, notification_url: `${API_URL}/webhook/mp?membresia_reserva=${pendingId}`,
        back_urls: {
          success: receiptAccess.url(SUCCESS_URL, { slug, pendingId }),
          pending: receiptAccess.url(PENDIENTE_URL, { slug, pendingId }),
          failure: receiptAccess.url(ERROR_URL, { slug, pendingId }),
        },
        expires: true, expiration_date_to: new Date(Date.now() + 15 * 60_000).toISOString(), auto_return: "approved",
        ...(fee > 0 ? { marketplace_fee: fee } : {}),
      },
      requestOptions: { idempotencyKey: pendingId },
    });
    paymentOpened = true;
    await supabase.from("pagos_pendientes").update({ preference_id: preference.id }).eq("id", pendingId);
    return res.json({ success: true, payment_url: preference.init_point, monto: group.total });
  } catch (error) {
    if (!paymentOpened && !confirmed && pendingId) {
      await supabase.from("membresia_canje").update({ devuelto_at: new Date().toISOString() }).eq("pago_pendiente_id", pendingId).is("turno_id", null);
    }
    if (!error.promoValidacion && !error.status) console.error("Canje de membresía:", error.code || error.name);
    return res.status(error.status || (error.promoValidacion ? 409 : 500)).json({
      success: false, error: error.promoValidacion || error.status === 401 ? error.message : "No pudimos confirmar el canje. Revisá tus tickets.",
    });
  }
});

app.post("/api/create-group-preference",limiterBooking,async(req,res)=>{
  try{
    const group=await prepararReservaGrupo(req);
    if(group.config.agenda_sin_pagos || !["sena","total"].includes(group.config.metodo_pago) || group.total<=0)
      return res.status(409).json({success:false,error:"Estos turnos no necesitan un pago online."});
    let token;
    if(group.sellerId === "negocio")token=await obtenerTokenMpVigente(group.slug,group.user);
    else {
      const {data:seller,error:se}=await supabase.from("equipo").select("id,mp_access_token,mp_refresh_token,mp_token_expires_at").eq("slug",group.slug).eq("id",group.sellerId).maybeSingle();
      if(se)throw se;
      token=seller ? await obtenerTokenMpVigenteEquipo(group.slug,group.sellerId,seller) : null;
    }
    if(!token)throw promoError("El negocio debe reconectar Mercado Pago.");
    const amount=group.config.metodo_pago === "sena" ? Math.round(group.total*(group.config.porcentaje_sena || 30)/100) : group.total;
    group.consumidorId=await consumidorReserva(req);
    const pendingId=await guardarGrupoPendiente(group,amount);
    const fee=planCobraComision(group.user.plan,group.user.estado_suscripcion)
      ? calcularComisionTurnits(amount,group.user.plan,group.user.estado_suscripcion) : 0;
    const client=new MercadoPagoConfig({accessToken:token});
    const pref=new Preference(client);
    const body={items:[{title:`${group.items.length} turnos en ${group.user.business_name}`,unit_price:amount,quantity:1,currency_id:"ARS"}],
      payer:{name:group.nombre,...(group.apellido ? {surname:group.apellido} : {}),...(group.email ? {email:group.email} : {}),phone:{number:group.telefono}},
      external_reference:pendingId,metadata:{slug:group.slug},notification_url:`${API_URL}/webhook/mp`,
      back_urls:{success:receiptAccess.url(SUCCESS_URL,{slug:group.slug,pendingId}),failure:receiptAccess.url(ERROR_URL,{slug:group.slug,pendingId}),pending:receiptAccess.url(PENDIENTE_URL,{slug:group.slug,pendingId})},auto_return:"approved"};
    if(fee>0)body.marketplace_fee=fee;
    const response=await pref.create({body});
    await supabase.from("pagos_pendientes").update({preference_id:response.id}).eq("id",pendingId);
    return res.json({success:true,payment_url:response.init_point,monto:amount});
  }catch(e){console.error("Error en pago grupal:",e.message);return res.status(e.promoValidacion ? 400 : 500).json({success:false,error:e.promoValidacion ? e.message : "No se pudo iniciar el pago de los turnos."});}
});

app.post("/api/create-preference", limiterBooking, async (req, res) => {
  if(req.body?.browse_offer_id)return res.status(409).json({success:false,error:"Continuá desde el pago de la oferta en la agenda."});
  console.log("📥 create-preference:", JSON.stringify({
    slug: req.body?.slug,
    fecha: req.body?.fecha,
    hora: req.body?.hora,
    servicio_id: req.body?.servicio_id || null,
  }));
  try {
    const { nombre, telefono, email, fecha, hora, slug, servicio_id, apellido, extra_ids, equipo_id } = req.body;
    const slugClean = cleanSlug(slug || "");
    if (!nombre || !telefono || !fecha || !hora || !slugClean) {
      return res.status(400).json({ success: false, error: "Faltan datos requeridos." });
    }

    const { data: user, error: userError } = await supabase.from("usuarios").select("*").eq("slug", slugClean).maybeSingle();
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    let empleadoReserva = null;
    if (equipo_id && UUID_REGEX.test(equipo_id)) {
      const { data: miembro, error: miembroError } = await supabase.from("equipo")
        .select("id, nombre, apellido, es_dueño, activo, sucursal_id, sucursales_ids, horarios, excepciones, anticipacion_minutos, metodo_pago, porcentaje_sena, acepta_transferencia, acepta_efectivo, datos_bancarios, agenda_sin_pagos, mp_access_token, mp_refresh_token, mp_token_expires_at, mp_public_key, puede_configurar_horarios, puede_recibir_pagos_personales")
        .eq("id", equipo_id).eq("slug", slugClean).eq("activo", true).maybeSingle();
      if (miembroError) throw miembroError;
      if (!miembro) return res.status(400).json({ success: false, error: "Profesional inválido." });
      empleadoReserva = miembro;
    }
    const sedeReserva = sedeDelDia(empleadoReserva, fecha);
    if ((req.body?.sucursal_id && req.body.sucursal_id !== sedeReserva) || !(await sucursalesApp.sedesActivas(slugClean, user)).has(sedeReserva))
      return res.status(409).json({ success: false, error: "El profesional no atiende en esa sucursal para la fecha elegida." });
    const configReserva = configNegocioParaEquipo(user, empleadoReserva);
    if (!horaDentroDeIntervalos(configReserva.horarios, configReserva.excepciones, fecha, hora))
      return res.status(400).json({ success: false, error: "Ese horario ya no está disponible para este profesional." });
    if (!cumpleAnticipacionReserva(fecha, hora, configReserva.anticipacion_minutos)) {
      return res.status(400).json({ success: false, codigo: "anticipacion_minima", error: "Este turno debe reservarse con más anticipación. Elegí otro horario." });
    }

    const estadoComisiones = await validarReservasPorComisiones(slugClean);
    if (!estadoComisiones.permitido) {
      return res.status(403).json({ success: false, error: estadoComisiones.codigo, message: "La agenda está pausada por un saldo pendiente de Turnits. El negocio puede regularizarlo desde Comisiones y deudas." });
    }

    const diasRestantes  = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const estaSuspendido = user.estado_suscripcion === "suspendido" || (diasRestantes !== null && diasRestantes <= 0);
    if (estaSuspendido) return res.status(403).json({ success: false, error: "Este servicio está pausado temporalmente." });

    let precioServicio = 0, nombreServicio = "Reserva";
    if (servicio_id) {
      const { data: srvBase, error: srvError } = await supabase.from("servicios").select("id, slug, nombre, descripcion, precio, orden").eq("id", servicio_id).eq("slug", slugClean).maybeSingle();
      if (srvError) throw srvError;
      const srv = await aplicarVarianteServicio(slugClean, servicio_id, empleadoReserva?.id, srvBase);
      if (srv) { precioServicio = Number(srv.precio || 0); nombreServicio = srv.nombre; }
    }

    const equipoIdValido = empleadoReserva?.id || null;
    const equipoNombre = empleadoReserva ? `${empleadoReserva.nombre}${empleadoReserva.apellido ? " " + empleadoReserva.apellido : ""}` : null;

    let { extras: extrasResueltos, montoExtras } = await resolverExtras(slugClean, servicio_id || null, extra_ids, req.body.extra_cantidades, equipo_id || null);
    let promoReserva=null;
    try {
      promoReserva=await resolverPromoBooking(slugClean,req.body.promocion_id,servicio_id,fecha,empleadoReserva?.id,{phone:telefono,email,time:hora,online:true});
      if(promoReserva && (!Number.isFinite(Number(req.body.promocion_precio)) || Math.abs(Number(req.body.promocion_precio)-promoReserva.precio_final)>0.005))throw promoError('El precio de la promo cambió. Volvé a elegirla para ver el precio actualizado.');
      await promoDisponibilidad(slugClean,fecha,hora,promoReserva,configReserva,empleadoReserva,servicio_id);
      if(promoReserva){
        const incluidos=new Set(promoReserva.extras.map(e=>e.id));
        extrasResueltos=extrasResueltos.filter(e=>!incluidos.has(e.id));
        montoExtras=extrasResueltos.reduce((sum,e)=>sum+Number(e.precio || 0),0)+promoReserva.montoExtras;
        extrasResueltos=[...promoReserva.extras,...extrasResueltos];
        precioServicio=promoReserva.precioServicio;nombreServicio=promoReserva.nombre;
        
      }
    }catch(e){if(e.promoValidacion)return res.status(400).json({success:false,error:e.message});throw e;}

    const esTrialPremium = user.plan === "basico" && user.estado_suscripcion === "trial";
    const metodo    = configReserva.metodo_pago || "none";
    const debePagar = !configReserva.agenda_sin_pagos && (metodo === "sena" || metodo === "total");
    if (!debePagar || (precioServicio <= 0 && montoExtras <= 0)) return res.json({ isFree: true, agenda_sin_pagos: configReserva.agenda_sin_pagos === true });

    // 👇 FIX: la seña se calcula sobre (servicio + extras), no solo sobre el servicio
    const baseCalculo = precioServicio + montoExtras;
    const montoACobrar = metodo === "sena"
      ? Math.round(baseCalculo * (configReserva.porcentaje_sena || 30) / 100)
      : baseCalculo;
    const conceptoPago = metodo === "sena" ? `Seña ${configReserva.porcentaje_sena || 30}%` : "Total";

// Cualquier trial cobra el fee Gratis. Fuera del trial se aplica el fee del plan.
const fee = planCobraComision(user.plan, user.estado_suscripcion)
  ? calcularComisionTurnits(montoACobrar, user.plan, user.estado_suscripcion)
  : 0;

    if (configReserva.mp_access_token) {
      try {
        const tokenVigente = usaCuentaMpPersonal(empleadoReserva)
          ? await obtenerTokenMpVigenteEquipo(slugClean, empleadoReserva.id, empleadoReserva)
          : await obtenerTokenMpVigente(slugClean, user);
        if (!tokenVigente) {
          return res.status(500).json({ success: false, error: "No se pudo validar la conexión con Mercado Pago. Reconectá tu cuenta desde el panel." });
        }

        const metaPendiente = {
          slug: slugClean,
          consumidor_id: await consumidorReserva(req),
          nombre, telefono: cleanPhone(telefono), email: email || "",
          apellido: apellido || "", fecha, hora,
          servicio_id: servicio_id || null, servicio_nombre: nombreServicio,
          equipo_id: equipoIdValido, equipo_nombre: equipoNombre,
          ...(promoReserva ? {promocion:promoReserva,duracion_reservada:promoReserva.duracion} : {}),
          precio_servicio: precioServicio, metodo_pago: metodo, monto: montoACobrar,
          extras: extrasResueltos, monto_extras: montoExtras,
          estado: "pendiente",
        };

        let pendiente;
        if(promoReserva?.personal_id){
          const {data:prior,error}=await supabase.from("pagos_pendientes").select("*").eq("slug",slugClean).contains("promocion",{personal_id:promoReserva.personal_id}).maybeSingle();
          if(error)throw error;
          if(prior){
            if(prior.fecha!==fecha || prior.hora.slice(0,5)!==hora || prior.servicio_id!==servicio_id || prior.equipo_id!==equipoIdValido || Number(prior.monto)!==montoACobrar || prior.promocion.canal!==(req.body.card_checkout ? "tarjeta":"mp"))return res.status(409).json({error:"Retomá el horario y el medio de pago que elegiste al iniciar el pago."});
            if(prior.stock_vence_at && Date.parse(prior.stock_vence_at) <= Date.now())return res.status(409).json({error:"Venció el plazo de pago. Volvé a consultar la disponibilidad del producto."});
            if(prior.browse_payment_url)return res.json({payment_url:prior.browse_payment_url,monto:montoACobrar,fee,pasarela:"mercadopago"});
            pendiente=prior;
          }
          promoReserva.canal=req.body.card_checkout ? "tarjeta":"mp";
        }
        if(!pendiente){
          const result=await supabase.from("pagos_pendientes").insert([metaPendiente]).select("id,stock_vence_at").single();
          if(result.error)throw result.error;
          pendiente=result.data;
        }

        if(req.body.card_checkout === true) {
          if(!process.env.MP_TURNERO_PUBLIC_KEY || !process.env.JWT_SECRET)return res.status(503).json({error:"El pago con tarjeta todavía no está configurado."});
          const checkoutToken=jwt.sign({pending_id:pendiente.id,slug:slugClean,amount:montoACobrar,fee},process.env.JWT_SECRET+":card-checkout",{algorithm:"HS256",audience:"turnits-card",expiresIn:"2h"});
          return res.json({card_checkout:true,checkout_token:checkoutToken,public_key:process.env.MP_TURNERO_PUBLIC_KEY,monto:montoACobrar});
        }
        const client = new MercadoPagoConfig({ accessToken: tokenVigente });
        const pref   = new Preference(client);

        // 👇 FIX: un solo ítem con el monto ya prorrateado, evita que la suma
        // de items (que es lo que MP realmente cobra) se descuadre del total
        const nombresExtras = extrasResueltos.map((e) => e.nombre).join(", ");
        const tituloItem = extrasResueltos.length
          ? `${nombreServicio} + ${nombresExtras} (${conceptoPago}): ${fecha} - ${hora}hs`
          : `${nombreServicio} (${conceptoPago}): ${fecha} - ${hora}hs`;

        const descripcionServicio = extrasResueltos.length
          ? `${nombreServicio} + ${nombresExtras}`
          : nombreServicio;
        const descripcionItem = metodo === "sena"
          ? `Seña del ${configReserva.porcentaje_sena || 30}% para reservar ${descripcionServicio} el ${fecha} a las ${hora} hs. Saldo restante a pagar al negocio: $${Math.max(baseCalculo - montoACobrar, 0)}.`
          : `Pago total de ${descripcionServicio}, con turno para el ${fecha} a las ${hora} hs.`;

        const items = [
          { title: tituloItem, description: descripcionItem, unit_price: montoACobrar, quantity: 1, currency_id: "ARS" },
        ];

        // Mercado Pago recomienda enviar los datos reales del comprador
        // disponibles en el formulario. El teléfono llega internacionalizado
        // desde BookingFlow (por ejemplo, +549...), así que se conserva como
        // número completo y no se inventa un código de área.
        const payer = {
          name: nombre.trim(),
          ...(apellido?.trim() ? { surname: apellido.trim() } : {}),
          ...(email?.trim() ? { email: email.trim().toLowerCase() } : {}),
          phone: { number: cleanPhone(telefono) },
        };

        const prefBody = {
          items,
          payer,
          metadata: metaPendiente,
          external_reference: pendiente.id,
          ...vencimientoStock(pendiente.stock_vence_at),
          notification_url: `${API_URL}/webhook/mp`,
          back_urls: { success: receiptAccess.url(SUCCESS_URL, {slug:slugClean,pendingId:pendiente.id}), failure: receiptAccess.url(ERROR_URL, {slug:slugClean,pendingId:pendiente.id}), pending: receiptAccess.url(PENDIENTE_URL, {slug:slugClean,pendingId:pendiente.id}) },
          auto_return: "approved",
        };
        if (fee > 0) prefBody.marketplace_fee = fee;
        const response = await pref.create({ body: prefBody, ...(promoReserva?.personal_id ? {requestOptions:{idempotencyKey:pendiente.id}} : {}) });

        await supabase.from("pagos_pendientes").update({ preference_id: response.id, ...(promoReserva?.personal_id ? {browse_payment_url:response.init_point} : {}) }).eq("id", pendiente.id);

        console.log(`💰 Preference creada: monto=${montoACobrar} fee=${fee} slug=${slugClean} ref=${pendiente.id}`);
        return res.json({ payment_url: response.init_point, monto: montoACobrar, fee, pasarela: "mercadopago" });
      } catch (e) {
        // FIX-SEC: no loguear el objeto de error completo del SDK de MP:
        // suele incluir la request original, que lleva el Authorization
        // header con el access_token del negocio. Solo el mensaje.
        console.error("❌ MP error:", e?.message || e);
        return res.status(errorStockProductos(e) ? 409 : 500).json({ success: false, error: e?.message || "Error con MercadoPago." });
      }
    }

    res.status(400).json({ success: false, error: "Sin pasarela de pago configurada." });
  } catch (e) {
    console.error("❌ Error general:", e?.message);
    res.status(500).json({ success: false, error: e?.message || "Error interno." });
  }
});

// ══════════════════════════════════════════════════════════════
// RENOVACIÓN
// ══════════════════════════════════════════════════════════════
app.get("/renovacion/info/:slug", async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    const { data: user, error } = await supabase.from("usuarios")
      .select("slug, business_name, nombre_persona, plan, estado_suscripcion, fecha_vencimiento")
      .eq("slug", slug).maybeSingle();

    if (error) throw error;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const diasRestantes      = user.fecha_vencimiento ? diasHastaVencer(user.fecha_vencimiento) : null;
    const suscripcionVencida = diasRestantes !== null && diasRestantes <= 0;

    res.json({
      success: true, slug: user.slug, business_name: user.business_name,
      nombre_persona: user.nombre_persona, plan: user.plan || "gratis",
      plan_nombre: user.plan === "premium" ? "Premium" : user.plan === "basico" ? "Básico" : "Gratis",
      estado: suscripcionVencida ? "suspendido" : (user.estado_suscripcion || "activo"),
      fecha_vencimiento: user.fecha_vencimiento, dias_restantes: diasRestantes,
      vencida: suscripcionVencida, precio_renovacion: precioMensualPlan(user.plan),
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// Compras del panel: precios y duración siempre calculados por el servidor.
function condicionesCompraPlan(plan, periodo = "mensual") {
  if (!["basico", "premium"].includes(plan) || !["mensual", "anual"].includes(periodo)) throw new Error("Elegí un plan y período válidos.");
  const mensual = precioMensualPlan(plan);
  return { plan, periodo, dias: periodo === "anual" ? 365 : 30, importe: periodo === "anual" ? Math.round(mensual * 12 * 67 / 100) : mensual };
}
async function usuarioCompraPlan(slug) {
  const {data,error} = await supabase.from("usuarios").select("id,slug,email,nombre_persona,apellido,business_name,plan,estado_suscripcion,fecha_vencimiento").eq("slug",slug).maybeSingle();
  if(error)throw error;
  if(!data)throw new Error("Negocio no encontrado.");
  return data;
}
const hasAutomaticPlanRenewal = registerPlanRenewals({
  app, db: supabase, fetch, requireAuth, limiter: limiterAuth,
  userBySlug: (slug) => usuarioCompraPlan(cleanSlug(slug)),
  planPrice: precioMensualPlan, panelUrl: PANEL_URL, invalidateCache,
  notify: (slug) => crearNotificacion({
    slug, tipo: "sistema", titulo: "No se aprobó la renovación",
    mensaje: "Revisá tu medio de pago en Mercado Pago y el estado de la suscripción desde Mi plan.",
    data: { seccion: "pagos" },
  }),
});
// Preferences usa distintas firmas de update según la versión del SDK.
// Enviar JSON explícito evita que se omita el cuerpo al cambiar de medio.
async function solicitarPreferenciaPlan(body, id) {
  const response=await fetch(`https://api.mercadopago.com/checkout/preferences${id ? "/"+encodeURIComponent(id) : ""}`,{
    method:id ? "PUT" : "POST",
    headers:{Authorization:`Bearer ${MP_PLATFORM_TOKEN}`,"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(25000)
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok || !data) {
    console.error("Mercado Pago / preferencias de planes:", {operacion:id?"actualizar":"crear",status:response.status});
    throw new Error(id ? "No se pudo cerrar el enlace de Mercado Pago. Volvé a intentar cambiar de método." : "No se pudo preparar el checkout de Mercado Pago. Volvé a intentar.");
  }
  if(!id && (!data.id || typeof data.init_point!=="string"))throw new Error("Mercado Pago no devolvió el enlace de pago. Volvé a intentar.");
  return data;
}
function compraParaPanel(c, email) {
  return {id:c.id,plan:c.plan,periodo:c.periodo,dias:c.dias,monto:c.importe,medio:c.medio,status:c.estado,email,
    public_key:c.medio==="tarjeta" ? (process.env.MP_PLATFORM_PUBLIC_KEY || process.env.MP_TURNERO_PUBLIC_KEY) : undefined,payment_url:c.medio==="mercadopago" && !isFreshPlanCheckout(c) ? null : c.payment_url,
    programada:c.estado==="approved" && !!c.fecha_inicio_programada && !c.fecha_activada,
    fecha_inicio:c.fecha_inicio_programada || null};
}
registerPlatformCheckout({app,db:supabase,requireAuth,userBySlug:usuarioCompraPlan,planView:compraParaPanel,
  publicKey:process.env.MP_PLATFORM_PUBLIC_KEY || process.env.MP_TURNERO_PUBLIC_KEY,paymentToken:MP_PLATFORM_TOKEN,planVencido});
async function compraDelTitular(req) {
  const slug=cleanSlug(req.params.slug);
  const user=await usuarioCompraPlan(slug);
  const {data,error}=await supabase.from("compras_planes").select("*").eq("id",req.params.id).eq("usuario_id",user.id).maybeSingle();
  if(error)throw error;
  if(!data)throw new Error("Compra no encontrada.");
  return {user,compra:data};
}
async function leerPagoCompra(c) {
  const url=c.payment_id ? `https://api.mercadopago.com/v1/payments/${encodeURIComponent(c.payment_id)}` :
    `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(c.id)}&sort=date_created&criteria=desc`;
  const response=await fetch(url,{headers:{Authorization:`Bearer ${MP_PLATFORM_TOKEN}`},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error("No se pudo consultar Mercado Pago.");
  const data=await response.json();
  if(c.payment_id){
    if(String(data?.id) !== String(c.payment_id))throw new Error("El pago no coincide con la compra.");
    return data;
  }
  const results=Array.isArray(data.results)?data.results:[];
  return results.find(p=>p.status==="approved") || results.find(p=>["pending","in_process","authorized"].includes(p.status)) || results[0] || null;
}
async function resultadoCompraPlan(c, pay) {
  if (!pay && c.estado === "cancelled") return {success:true,status:"cancelled"};
  if(!pay) {
    if(c.medio==="mercadopago") {
      const {error}=await supabase.from("compras_planes").update({estado:"nuevo"}).eq("id",c.id).in("estado",["nuevo","pending","unknown"]).is("fecha_activada",null);
      if(error)throw error;
      return {success:true,status:"nuevo"};
    }
    return {success:true,status:c.estado==="nuevo"?"nuevo":"unknown"};
  }
  if(!matchesPlanPurchase(pay,c))
    throw new Error("El pago no coincide con la compra.");
  if(pay.status==="approved") {
    const activation=await procesarRenovacion(pay);
    if(!activation)throw new Error("El pago está aprobado, pero falta activar el plan. Consultá nuevamente o contactá a soporte.");
    return {success:true,status:"approved",plan:c.plan,fecha_vencimiento:activation.fecha_vencimiento,
      programada:!!activation.programada,fecha_inicio:activation.fecha_inicio || null,
      message:activation.programada?"Pago aprobado. El nuevo plan empezará cuando termine el actual.":"Pago aprobado. Tu plan ya está activo."};
  }
  const status=["rejected","cancelled","refunded","charged_back"].includes(pay.status)?pay.status:"pending";
  const {error}=await supabase.from("compras_planes").update({estado:status,payment_id:String(pay.id)}).eq("id",c.id).is("fecha_activada",null);
  if(error)throw error;
  if(status==="rejected") {
    const detail=cardRejectionDetail(pay);
    console.warn("MP plan rejected:", JSON.stringify({payment_id:detail.paymentId,status_detail:detail.code}));
    return {success:true,status,message:detail.message};
  }
  return {success:true,status,message:status==="pending"?"Mercado Pago está revisando el pago. Tu plan se activará cuando se apruebe.":"El pago no se aprobó. Podés volver a elegir un medio de pago."};
}
async function cerrarCheckoutPlanSinPago(compra) {
  return expireUnusedPlanCheckout(compra, {
    readPayment: leerPagoCompra,
    reconcilePayment: resultadoCompraPlan,
    async expirePreference(preferenceId) {
      const now = Date.now();
      await solicitarPreferenciaPlan({
        expires:true,
        expiration_date_from:new Date(now - 86400000).toISOString(),
        expiration_date_to:new Date(now - 1000).toISOString(),
      }, preferenceId);
    },
    async markCancelled(purchase) {
      const {data,error}=await supabase.from("compras_planes").update({estado:"cancelled"})
        .eq("id",purchase.id).in("estado",["nuevo","pending","unknown"]).is("fecha_activada",null).select("id");
      if(error)throw error;
      return Boolean(data?.length);
    },
  });
}

app.get("/suscripcion/:slug", requireAuth, async(req,res)=>{
  try {
    const u=await usuarioCompraPlan(cleanSlug(req.params.slug));
    const {data:miembros,error:teamError}=await supabase.from("equipo").select("id,nombre,apellido,created_at").eq("slug",u.slug).eq("es_dueño",false).order("created_at",{ascending:true,nullsFirst:false}).order("id",{ascending:true});
    if(teamError)throw teamError;
    const reducciones=Object.fromEntries([["gratis",0],["basico",2],["premium",null]].map(([plan,limite])=>[plan,{miembros_a_eliminar:limite===null?[]:(miembros || []).slice(limite).map(m=>({id:m.id,nombre:[m.nombre,m.apellido].filter(Boolean).join(" ")}))}]));
    const {data:compra,error}=await supabase.from("compras_planes").select("*").eq("usuario_id",u.id).in("estado",["nuevo","procesando","pending","unknown"]).maybeSingle();
    if(error)throw error;
    let retomada=compra;
    if(!retomada && req.query?.retorno==="1") {
      const {data:ultima,error:ultimoError}=await supabase.from("compras_planes").select("*").eq("usuario_id",u.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
      if(ultimoError)throw ultimoError;
      retomada=ultima;
    }
    const { data: scheduled, error: scheduleError } = await supabase.from("plan_cancelaciones_programadas").select("plan,fecha_fin").eq("usuario_id",u.id).maybeSingle();
    if(scheduleError)throw scheduleError;
    const {data:programada,error:scheduledChangeError}=await supabase.from("compras_planes")
      .select("plan,periodo,fecha_inicio_programada").eq("usuario_id",u.id)
      .eq("estado","approved").is("fecha_activada",null)
      .not("fecha_inicio_programada","is",null).maybeSingle();
    if(scheduledChangeError)throw scheduledChangeError;
    const {data:regalo,error:regaloError}=await supabase.from("premios_basico_pendientes")
      .select("dias").eq("usuario_id",u.id).maybeSingle();
    if(regaloError)throw regaloError;
    res.json({success:true,plan:u.plan,estado:u.estado_suscripcion,fecha_vencimiento:u.fecha_vencimiento,vencida:planVencido(u),premio_basico:regalo,cancelacion_programada:scheduled,
      tarjeta_disponible:!!((process.env.MP_PLATFORM_PUBLIC_KEY || process.env.MP_TURNERO_PUBLIC_KEY) && MP_PLATFORM_TOKEN),
      compra:retomada?compraParaPanel(retomada,u.email):null,
      cambio_programado:programada?{plan:programada.plan,periodo:programada.periodo,fecha_inicio:programada.fecha_inicio_programada}:null,reducciones});
  }catch(e){res.status(500).json({success:false,error:"No se pudo cargar la suscripción. Revisá la instalación del servidor y la base de datos."});}
});
app.post("/suscripcion/:slug/compra", limiterAuth, requireAuth, async(req,res)=>{
  try {
    if(!MP_PLATFORM_TOKEN)throw new Error("Los pagos de planes todavía no están configurados.");
    const slug=cleanSlug(req.params.slug),u=await usuarioCompraPlan(slug);
    const oferta=condicionesCompraPlan(req.body?.plan,req.body?.periodo || "mensual");
    const medio=req.body?.medio;
    if(!["tarjeta","mercadopago"].includes(medio))throw new Error("Elegí un medio de pago.");
    if(medio==="tarjeta" && !(process.env.MP_PLATFORM_PUBLIC_KEY || process.env.MP_TURNERO_PUBLIC_KEY))throw new Error("El pago con tarjeta no está configurado.");
    const {data:abierta,error:openError}=await supabase.from("compras_planes").select("*").eq("usuario_id",u.id).in("estado",["nuevo","procesando","pending","unknown"]).maybeSingle();
    if(openError)throw openError;
    if(abierta) {
      const fresh = isFreshPlanCheckout(abierta);
      const canClose = abierta.medio === "mercadopago" && ["nuevo","pending","unknown"].includes(abierta.estado);
      const sameOffer = abierta.plan === oferta.plan && abierta.periodo === oferta.periodo && abierta.medio === medio;
      if (canClose && fresh && sameOffer && abierta.estado === "nuevo" && !abierta.payment_id && abierta.payment_url) {
        const payment = await leerPagoCompra(abierta);
        if (!payment && isFreshPlanCheckout(abierta)) return res.json({success:true,compra:compraParaPanel(abierta,u.email)});
        if (["approved","pending","in_process","authorized"].includes(payment?.status)) {
          await resultadoCompraPlan(abierta,payment);
          return res.status(409).json({success:false,error:"Ya se inició un pago para este plan. Consultá su estado antes de continuar."});
        }
        if (!await cerrarCheckoutPlanSinPago(abierta)) {
          return res.status(409).json({success:false,error:"El pago anterior cambió de estado. Volvé a intentar."});
        }
      } else if (!canClose || (fresh && !abierta.preference_id) || !await cerrarCheckoutPlanSinPago(abierta)) {
        return res.status(409).json({success:false,error:"Hay un pago anterior en curso o en preparación. Revisá su estado antes de continuar."});
      }
    }
    const {data:programada,error:scheduledError}=await supabase.from("compras_planes").select("id")
      .eq("usuario_id",u.id).eq("estado","approved").is("fecha_activada",null)
      .not("fecha_inicio_programada","is",null).maybeSingle();
    if(scheduledError)throw scheduledError;
    if(programada)return res.status(409).json({success:false,error:"Ya tenés un cambio de plan pago y programado. Esperá a que comience antes de comprar otro."});
    if(await hasAutomaticPlanRenewal(u.id)) return res.status(409).json({success:false,error:"Tu suscripción cambió. Volvé a elegir el plan."});
    const {data:c,error}=await supabase.from("compras_planes").insert({usuario_id:u.id,slug,...oferta,medio}).select("*").single();
    if(error)throw error;
    if(medio==="mercadopago") {
      try {
        const importe=Number(c.importe);
        if(!Number.isSafeInteger(importe) || importe<=0)throw new Error("El importe del plan no es válido.");
        const response=await solicitarPreferenciaPlan({
          items:[{title:`Turnits — Plan ${nombrePlan(c.plan)} ${c.periodo}`,unit_price:importe,quantity:1,currency_id:"ARS"}],
          payer:{email:u.email},external_reference:c.id,
          expires:true,expiration_date_from:new Date(c.created_at).toISOString(),expiration_date_to:new Date(planCheckoutExpiration(c.created_at)).toISOString(),
          metadata:{tipo:"renovacion_associe",compra_id:c.id,user_id:u.id,slug,plan:c.plan,periodo:c.periodo,precio_ars:importe},
          notification_url:`${API_URL}/webhook/renovacion`,
          back_urls:req.body?.origen==="checkout" ? checkoutReturnUrls(WEB_URL,c.id,"plan",req.body?.origen_checkout) : {success:`${PANEL_URL}/${slug}?status=renovacion_ok`,failure:`${PANEL_URL}/${slug}?status=renovacion_cancel`,pending:`${PANEL_URL}/${slug}?status=renovacion_pending`},auto_return:"approved"
        });
        const {error:saveError}=await supabase.from("compras_planes").update({preference_id:response.id,payment_url:response.init_point,estado:"nuevo"}).eq("id",c.id);
        if(saveError)throw saveError;
        c.payment_url=response.init_point;c.estado="nuevo";
      }catch(e){await supabase.from("compras_planes").update({estado:"cancelled"}).eq("id",c.id);throw e;}
    }
    res.json({success:true,compra:compraParaPanel(c,u.email)});
  }catch(e){res.status(400).json({success:false,error:e.code==="23505"?"Hay otra compra en curso. Volvé a abrir Planes para consultarla.":e.message || "No se pudo preparar el pago."});}
});
app.post("/suscripcion/:slug/compra/:id/cancelar", requireAuth, async(req,res)=>{
  try {
    const {compra}=await compraDelTitular(req);
    if(compra.medio==="mercadopago" && ["nuevo","pending","unknown"].includes(compra.estado)) {
      if(!await cerrarCheckoutPlanSinPago(compra)) {
        return res.status(409).json({success:false,error:"El pago se inició o cambió de estado. Consultá su estado antes de continuar."});
      }
      return res.json({success:true});
    }
    const {data,error}=await supabase.from("compras_planes").update({estado:"cancelled"}).eq("id",compra.id).eq("estado","nuevo").select("id");
    if(error)throw error;
    if(!data?.length)return res.status(409).json({success:false,error:"El pago ya se inició; primero consultá su estado."});
    res.json({success:true});
  }catch(e){res.status(400).json({success:false,error:e.message});}
});
app.get("/suscripcion/:slug/compra/:id/estado", requireAuth, async(req,res)=>{
  try {
    const {compra}=await compraDelTitular(req);
    if(compra.estado==="nuevo" && compra.medio!=="mercadopago")return res.json({success:true,status:"nuevo"});
    res.json(await resultadoCompraPlan(compra,await leerPagoCompra(compra)));
  }catch(e){res.status(503).json({success:false,status:"unknown",error:e.message || "No se pudo confirmar el pago."});}
});
app.post("/suscripcion/:slug/compra/:id/pagar", limiterAuth, requireAuth, async(req,res)=>{
  let compra;
  try {
    ({compra}=await compraDelTitular(req));
    if(compra.medio!=="tarjeta")throw new Error("Esta compra utiliza el checkout de Mercado Pago.");
    if(compra.estado!=="nuevo")return res.json(await resultadoCompraPlan(compra,await leerPagoCompra(compra)));
    const card=req.body?.card;
    if(typeof card?.token!=="string" || !/^[a-zA-Z0-9_-]{1,300}$/.test(card.token) || typeof card.payment_method_id!=="string" ||
      Number(card.installments)!==1 || !validateEmail(card.payer?.email || ""))
      return res.status(400).json({success:false,status:"nuevo",error:"Revisá los datos de la tarjeta. Esta compra se realiza en un solo pago."});
    const methodsRes=await fetch("https://api.mercadopago.com/v1/payment_methods",{headers:{Authorization:`Bearer ${MP_PLATFORM_TOKEN}`},signal:AbortSignal.timeout(20000)});
    if(!methodsRes.ok)throw new Error("No se pudieron verificar los medios de pago.");
    const methods=await methodsRes.json();
    if(!methods.some(m=>m.id===card.payment_method_id && validPlanCardType(m.payment_type_id)))
      return res.status(400).json({success:false,status:"nuevo",error:"Elegí una tarjeta de crédito, débito o prepaga aceptada."});
    const {data:claim,error}=await supabase.from("compras_planes").update({estado:"procesando"}).eq("id",compra.id).eq("estado","nuevo").select("id");
    if(error)throw error;
    if(!claim?.length)return res.status(409).json({success:false,status:"unknown",error:"Hay un pago en curso. Consultá su estado."});
    compra.estado="procesando";
    const body={transaction_amount:compra.importe,token:card.token,payment_method_id:card.payment_method_id,installments:Number(card.installments),
      ...(card.issuer_id?{issuer_id:String(card.issuer_id)}:{}),
      payer:{email:card.payer.email,...(card.payer.identification?{identification:{type:String(card.payer.identification.type || "").slice(0,20),number:String(card.payer.identification.number || "").slice(0,30)}}:{})},
      description:`Turnits — Plan ${nombrePlan(compra.plan)} ${compra.periodo}`,external_reference:compra.id,
      metadata:{tipo:"renovacion_associe",compra_id:compra.id,user_id:compra.usuario_id,slug:compra.slug,plan:compra.plan,precio_ars:compra.importe},notification_url:`${API_URL}/webhook/renovacion`};
    const response=await fetch("https://api.mercadopago.com/v1/payments",{method:"POST",headers:{Authorization:`Bearer ${MP_PLATFORM_TOKEN}`,"Content-Type":"application/json","X-Idempotency-Key":compra.id},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    const pay=await response.json();
    if(!response.ok) {
      if(response.status>=400 && response.status<500 && ![408,409,429].includes(response.status) && !pay.id) {
        const {error:rejectError}=await supabase.from("compras_planes").update({estado:"rejected"}).eq("id",compra.id).is("fecha_activada",null);
        if(rejectError)throw rejectError;
        const detail=cardRejectionDetail(pay);
        console.warn("MP plan request rejected:", JSON.stringify({payment_id:detail.paymentId,status_detail:detail.code,http_status:response.status}));
        return res.json({success:true,status:"rejected",message:"Mercado Pago no aceptó esta solicitud. Revisá los datos o elegí otro medio de pago."});
      }
      throw new Error("Mercado Pago no confirmó el resultado. Consultá el estado antes de repetir el pago.");
    }
    // Validate and reconcile the response before persisting its payment ID. If this
    // fails, keep the checkout unknown and search by its unique external reference.
    res.json(await resultadoCompraPlan(compra,pay));
  }catch(e){
    if(compra?.estado==="procesando")await supabase.from("compras_planes").update({estado:"unknown"}).eq("id",compra.id).is("fecha_activada",null);
    res.status(503).json({success:false,status:compra?.estado==="nuevo"?"nuevo":"unknown",error:e.message || "No se pudo confirmar el pago. Consultá su estado."});
  }
});

app.post("/renovacion/checkout/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });
    if (!MP_PLATFORM_TOKEN) return res.status(500).json({ success: false, error: "Pasarela de renovación no configurada." });

    const { data: user, error } = await supabase.from("usuarios")
      .select("id, email, nombre_persona, apellido, business_name, plan, fecha_vencimiento")
      .eq("slug", slug).maybeSingle();

    if (error) throw error;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });
    const { data: bajaProgramada, error: bajaError } = await supabase.from("plan_cancelaciones_programadas").select("usuario_id").eq("usuario_id", user.id).maybeSingle();
    if (bajaError) throw bajaError;
    if (bajaProgramada) return res.status(409).json({ success: false, error: "La baja al vencimiento ya está programada. No se iniciará otro cobro." });
    const planCompra = req.body?.plan || (user.plan === "premium" ? "premium" : "basico");
    if (await hasAutomaticPlanRenewal(user.id)) return res.status(409).json({ success: false, error: "Gestioná primero la renovación automática desde Mi plan." });
    if (!["basico", "premium"].includes(planCompra)) return res.status(400).json({ success: false, error: "Elegí Básico o Premium." });
    const precio = precioMensualPlan(planCompra);

    const client   = new MercadoPagoConfig({ accessToken: MP_PLATFORM_TOKEN });
    const pref     = new Preference(client);
    const response = await pref.create({ body: {
      items: [{ title: `Turnits — Suscripción ${nombrePlan(planCompra)} (${user.business_name})`, unit_price: precio, quantity: 1, currency_id: "ARS" }],
      payer: { email: user.email, name: `${user.nombre_persona || ""} ${user.apellido || ""}`.trim() },
      metadata: { tipo: "renovacion_associe", slug, user_id: user.id, plan: planCompra, precio_ars: precio },
      notification_url: `${API_URL}/webhook/renovacion`,
      back_urls: { success: RENOVACION_SUCCESS, failure: RENOVACION_CANCEL, pending: RENOVACION_CANCEL },
      auto_return: "approved",
    }});

    res.json({ success: true, payment_url: response.init_point, monto: precio, plan: planCompra });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.post("/renovacion/downgrade/:slug", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    const { data: user, error: fetchError } = await supabase.from("usuarios")
      .select("id, slug, plan").eq("slug", slug).maybeSingle();

    if (fetchError) throw fetchError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    if (user.plan === "gratis") {
      return res.json({ success: true, plan: "gratis", mensaje: "Tu cuenta ya está en Plan Gratis." });
    }
    const { data: bajaProgramada, error: bajaError } = await supabase.from("plan_cancelaciones_programadas").select("usuario_id").eq("usuario_id", user.id).maybeSingle();
    if (bajaError) throw bajaError;
    if (bajaProgramada) return res.status(409).json({ success: false, error: "Tu baja al vencimiento ya está programada. El plan seguirá activo hasta entonces." });
    if (await hasAutomaticPlanRenewal(user.id)) return res.status(409).json({ success: false, error: "Tu suscripción cambió. Volvé a elegir el plan." });

    // El ajuste de límites y el cambio de plan se confirman juntos.
    const { error: updateError } = await supabase.rpc("reducir_plan_gratis",{p_usuario_id:user.id,p_slug:slug});

    if (updateError) throw updateError;
    invalidateCache(slug);
    console.log(`⬇️  Downgrade a gratis: ${slug}`);
    res.json({ success: true, plan: "gratis", mensaje: "Plan cambiado a gratuito correctamente." });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
// CUENTA — Eliminar cuenta (la pide el propio dueño desde el panel)
// POST /cuenta/eliminar/:slug   body: { password }
//
// Borra el negocio y todo lo que cuelga de él (borrarNegocioCompleto, el
// mismo helper que usa DELETE /superadmin/negocios/:slug).
// Es IRREVERSIBLE, así que además del JWT pide la contraseña de nuevo
// (un panel abierto en una compu compartida no alcanza) y reusa el
// bloqueo por intentos fallidos del login.
//
// Se deja a propósito la tabla "renovaciones_procesadas": es el registro
// de pagos ya acreditados y sirve de comprobante / idempotencia.
// ══════════════════════════════════════════════════════════════
app.post("/cuenta/eliminar/:slug", limiterAuth, requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.params.slug);
    if (!slug) return res.status(400).json({ success: false, error: "Slug inválido." });

    // requireAuth ya verificó que el token sea de este negocio. Los
    // superadmin tienen su propia ruta (DELETE /superadmin/negocios/:slug).
    if (req.auth.rol === "superadmin") {
      return res.status(403).json({ success: false, error: "No autorizado para eliminar esta cuenta." });
    }

    const password = req.body?.password;
    if (!password) return res.status(400).json({ success: false, error: "Ingresá tu contraseña para confirmar." });

    const estadoBloqueo = chequearBloqueoLogin(slug);
    if (estadoBloqueo.bloqueado) {
      return res.status(429).json({
        success: false,
        error: `Demasiados intentos fallidos. Probá de nuevo en ${estadoBloqueo.minutosRestantes} minuto(s).`,
      });
    }

    const { data: user, error: userError } = await supabase.from("usuarios")
      .select("id, slug, password").eq("slug", slug).maybeSingle();
    if (userError) throw userError;
    if (!user) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const passwordOk = await verificarPassword(password, user.password, user.id);
    if (!passwordOk) {
      registrarIntentoFallidoLogin(slug);
      // 403 (no 401) para que el panel no lo confunda con "sesión expirada".
      return res.status(403).json({ success: false, error: "Contraseña incorrecta." });
    }
    limpiarIntentosLogin(slug);

    await borrarNegocioCompleto(slug);
    console.log(`🗑️  Cuenta eliminada por su dueño: ${slug}`);
    res.json({ success: true });
  } catch (e) {
    console.error("❌ Error eliminando cuenta:", e?.message || e);
    res.status(500).json({ success: false, error: "No se pudo eliminar la cuenta. Probá de nuevo." });
  }
});

// ══════════════════════════════════════════════════════════════
// SEGURIDAD DE CREDENCIALES DE MERCADO PAGO
//
// FIX-SEC: antes se guardaba el access_token de cada negocio en texto
// plano en la tabla "usuarios" y, peor, la respuesta CRUDA de MP
// (incluyendo access_token, refresh_token y public_key) se mandaba
// entera a los logs con console.log. Cualquiera con acceso a los logs
// de Render (o a un export/backup de la base) podía leer las claves
// de cobro de TODOS los negocios conectados.
//
// Ahora:
//  1) El access_token y el refresh_token se cifran (AES-256-GCM) antes
//     de guardarse, con MP_TOKEN_ENC_KEY (nunca viaja a los logs).
//  2) Se guarda también el refresh_token y la fecha de expiración
//     (MP los tokens de OAuth expiran a los 180 días). Antes el
//     refresh_token se descartaba -> pasados los 180 días el cobro
//     con MP se rompía solo y el negocio tenía que reconectar todo
//     a mano, sin aviso previo.
//  3) Antes de usar el token para cobrar, si está por vencer, se
//     renueva solo contra MP y se vuelve a guardar cifrado.
// ══════════════════════════════════════════════════════════════
function encryptMpSecret(plainText) {
  if (!plainText) return null;
  if (!MP_TOKEN_ENC_KEY) throw new Error("MP_TOKEN_ENC_KEY no configurada; se bloquea el guardado inseguro de credenciales.");
  const key = crypto.createHash("sha256").update(MP_TOKEN_ENC_KEY).digest();
  const iv  = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // formato: enc:v1:<iv>:<authTag>:<ciphertext>  (todo en base64)
  return `enc:v1:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

function decryptMpSecret(storedValue) {
  if (!storedValue) return null;
  if (!MP_TOKEN_ENC_KEY) {
    console.error("❌ No se puede descifrar el token de MP: falta MP_TOKEN_ENC_KEY.");
    return null;
  }
  if (!storedValue.startsWith("enc:v1:")) return storedValue; // token legado: se cifra en obtenerTokenMpVigente
  try {
    const [, , ivB64, tagB64, dataB64] = storedValue.split(":");
    const key = crypto.createHash("sha256").update(MP_TOKEN_ENC_KEY).digest();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (e) {
    console.error("❌ Error descifrando token de MP:", e.message);
    return null;
  }
}

// Migra los tokens de filas creadas por versiones anteriores que los
// guardaban en texto plano. Solo registra cuántas filas migró, nunca valores.
async function migrarTokensMpLegados() {
  if (!MP_TOKEN_ENC_KEY) return;
  const pageSize = 200;
  let offset = 0;
  let migrados = 0;

  while (true) {
    const { data: usuarios, error } = await supabase.from("usuarios")
      .select("slug, mp_access_token, mp_refresh_token")
      .not("mp_access_token", "is", null)
      .order("slug", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) {
      console.error("❌ No se pudo revisar la migración de tokens MP:", error.message);
      return;
    }
    if (!usuarios?.length) break;

    for (const usuario of usuarios) {
      const update = {};
      if (usuario.mp_access_token && !String(usuario.mp_access_token).startsWith("enc:v1:")) {
        update.mp_access_token = encryptMpSecret(usuario.mp_access_token);
      }
      if (usuario.mp_refresh_token && !String(usuario.mp_refresh_token).startsWith("enc:v1:")) {
        update.mp_refresh_token = encryptMpSecret(usuario.mp_refresh_token);
      }
      if (!Object.keys(update).length) continue;

      const { error: updateError } = await supabase.from("usuarios")
        .update(update).eq("slug", usuario.slug);
      if (updateError) {
        console.error(`❌ No se pudo cifrar el token MP legado de ${usuario.slug}:`, updateError.message);
        continue;
      }
      migrados++;
    }

    if (usuarios.length < pageSize) break;
    offset += pageSize;
  }

  if (migrados) console.log(`🔐 Tokens MP legados migrados a cifrado: ${migrados} cuentas.`);
}

// Devuelve un access_token de MP listo para usar, renovándolo primero si
// está vencido o a menos de 15 días de vencer. Si no hace falta renovar,
// simplemente descifra y devuelve el que ya estaba guardado.
async function obtenerTokenMpVigente(slug, userRow) {
  const accessTokenPlano = decryptMpSecret(userRow.mp_access_token);
  if (!accessTokenPlano) return null;

  // Migra de forma transparente credenciales de versiones anteriores que
  // quedaron en texto plano. Si no se puede persistir el cifrado, no se usa
  // el token para iniciar un cobro.
  const migracion = {};
  if (!String(userRow.mp_access_token).startsWith("enc:v1:")) {
    migracion.mp_access_token = encryptMpSecret(accessTokenPlano);
  }
  if (userRow.mp_refresh_token && !String(userRow.mp_refresh_token).startsWith("enc:v1:")) {
    migracion.mp_refresh_token = encryptMpSecret(decryptMpSecret(userRow.mp_refresh_token));
  }
  if (Object.keys(migracion).length) {
    const { error } = await supabase.from("usuarios").update(migracion).eq("slug", slug);
    if (error) {
      console.error(`❌ No se pudo migrar credenciales MP a cifrado para ${slug}:`, error.message);
      return null;
    }
    invalidateCache(slug);
  }

  const vencePronto = userRow.mp_token_expires_at
    ? new Date(userRow.mp_token_expires_at).getTime() - Date.now() < 15 * 24 * 60 * 60 * 1000
    : false;
  if (!vencePronto || !userRow.mp_refresh_token) return accessTokenPlano;

  const refreshTokenPlano = decryptMpSecret(userRow.mp_refresh_token);
  if (!refreshTokenPlano) return accessTokenPlano; // no podemos renovar, seguimos con el que hay

  try {
    const response = await fetch("https://api.mercadopago.com/oauth/token", {
      method: "POST", headers: { "Accept": "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.MP_TURNERO_CLIENT_ID,
        client_secret: process.env.MP_TURNERO_CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: refreshTokenPlano,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    if (!response.ok || !data.access_token) {
      const errorSeguro = String(data.error || "refresh_failed").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      console.error(`⚠️ No se pudo renovar el token de MP para ${slug}: ${errorSeguro || "refresh_failed"}`);
      return accessTokenPlano; // usamos el viejo mientras siga vivo
    }

    const expiresAt = data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null;
    const refreshed = {
      mp_access_token:     encryptMpSecret(data.access_token),
      mp_refresh_token:    encryptMpSecret(data.refresh_token || refreshTokenPlano),
      mp_token_expires_at: expiresAt,
    };
    const { error } = await supabase.from("usuarios").update(refreshed).eq("slug", slug);
    if (error) throw error;
    Object.assign(userRow, refreshed);
    invalidateCache(slug);

    console.log(`🔄 Token de MP renovado para ${slug} (vence: ${expiresAt || "sin dato"})`);
    return data.access_token;
  } catch (e) {
    console.error(`❌ Error renovando token de MP para ${slug}:`, e.message);
    return accessTokenPlano;
  }
}

async function obtenerTokenMpVigenteEquipo(slug, equipoId, row) {
  const accessTokenPlano = decryptMpSecret(row?.mp_access_token);
  if (!accessTokenPlano) return null;
  const migracion = {};
  if (!String(row.mp_access_token).startsWith("enc:v1:")) migracion.mp_access_token = encryptMpSecret(accessTokenPlano);
  if (row.mp_refresh_token && !String(row.mp_refresh_token).startsWith("enc:v1:"))
    migracion.mp_refresh_token = encryptMpSecret(decryptMpSecret(row.mp_refresh_token));
  if (Object.keys(migracion).length) {
    const { error } = await supabase.from("equipo").update(migracion).eq("id", equipoId).eq("slug", slug);
    if (error) return null;
  }
  const vencePronto = row.mp_token_expires_at && new Date(row.mp_token_expires_at).getTime() - Date.now() < 15 * 24 * 60 * 60 * 1000;
  const refreshTokenPlano = decryptMpSecret(row.mp_refresh_token);
  if (!vencePronto || !refreshTokenPlano) return accessTokenPlano;
  try {
    const response = await fetch("https://api.mercadopago.com/oauth/token", {
      method: "POST", headers: { "Accept": "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.MP_TURNERO_CLIENT_ID,
        client_secret: process.env.MP_TURNERO_CLIENT_SECRET,
        grant_type: "refresh_token", refresh_token: refreshTokenPlano,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    if (!response.ok || !data.access_token) return accessTokenPlano;
    const expiresAt = data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null;
    const { error } = await supabase.from("equipo").update({
      mp_access_token: encryptMpSecret(data.access_token),
      mp_refresh_token: encryptMpSecret(data.refresh_token || refreshTokenPlano),
      mp_token_expires_at: expiresAt,
    }).eq("id", equipoId).eq("slug", slug);
    if (error) throw error;
    invalidateCache(slug);
    return data.access_token;
  } catch (e) {
    console.error(`❌ Error renovando token MP del integrante ${equipoId}:`, e.message);
    return accessTokenPlano;
  }
}

// ══════════════════════════════════════════════════════════════
// OAUTH — Mercado Pago
// ══════════════════════════════════════════════════════════════

// El state de OAuth debe ser único, impredecible y verificable al volver
// desde Mercado Pago. Se firma con el secret de la aplicación para evitar
// que alguien cambie el slug y vincule una cuenta a otro negocio.
function crearMpOAuthState(slug, equipoId = null, returnTo = "pagos") {
  const payload = Buffer.from(JSON.stringify({
    slug,
    equipoId,
    returnTo: returnTo === "onboarding" ? "onboarding" : "pagos",
    issuedAt: Date.now(),
    nonce: crypto.randomBytes(24).toString("base64url"),
  })).toString("base64url");
  const signature = crypto.createHmac("sha256", process.env.MP_TURNERO_CLIENT_SECRET)
    .update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function leerMpOAuthState(state) {
  if (typeof state !== "string" || state.length > 2048 || !process.env.MP_TURNERO_CLIENT_SECRET) return null;
  const [payload, signature, extra] = state.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = crypto.createHmac("sha256", process.env.MP_TURNERO_CLIENT_SECRET)
    .update(payload).digest();
  let received;
  try { received = Buffer.from(signature, "base64url"); } catch { return null; }
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const age = Date.now() - Number(data.issuedAt);
    if (!data.slug || !data.nonce || !Number.isFinite(age) || age < 0 || age > 30 * 60 * 1000) return null;
    const slug = cleanSlug(data.slug);
    if (!slug || slug !== data.slug) return null;
    if (data.equipoId && !UUID_REGEX.test(data.equipoId)) return null;
    if (data.returnTo !== undefined && !["pagos", "onboarding"].includes(data.returnTo)) return null;
    return { slug, equipoId: data.equipoId || null, returnTo: data.returnTo || "pagos" };
  } catch { return null; }
}

function mpOAuthReturnUrl(oauthState, status, reason = "") {
  const params = new URLSearchParams({ status });
  if (oauthState.returnTo === "onboarding" && !oauthState.equipoId) params.set("onboarding", "mp");
  else params.set("seccion", "pagos");
  if (reason) params.set("reason", reason);
  return `${PANEL_URL}/${encodeURIComponent(oauthState.slug)}?${params}`;
}

// FIX-SEC (pedido del usuario): el frontend ya no arma la URL de
// autorización de MP a mano (eso obligaba a cargar el client_id como
// propiedad de Framer y mantenerlo sincronizado a mano con Render;
// justamente ESO causó el invalid_grant de hoy: quedó desactualizado
// después de rotar credenciales). El panel solicita la URL a esta ruta
// con su JWT; el backend valida el slug y la arma con el client_id que
// vive en una sola fuente de verdad: la env var de Render.
app.post("/mp/connect/:slug", requireAuth, (req, res) => {
  const slug = cleanSlug(req.params.slug);
  if (!slug) return res.status(400).send("Slug inválido.");
  if (!process.env.MP_TURNERO_CLIENT_ID || !process.env.MP_TURNERO_CLIENT_SECRET) {
    return res.status(500).send("Mercado Pago no está configurado correctamente en el servidor.");
  }
  const redirectUri = encodeURIComponent(`${API_URL}/oauth-callback`);
  // Marketplace autoriza los alcances configurados en la aplicación.
  // No forzar scope=offline_access: Mercado Pago documenta la autorización
  // del Marketplace sin ese query param y el intercambio devuelve los scopes
  // habilitados (incluidos pagos/escritura y offline si están autorizados).
  const state = encodeURIComponent(crearMpOAuthState(slug, null, req.body?.returnTo));
  const authUrl = `https://auth.mercadopago.com/authorization?client_id=${encodeURIComponent(process.env.MP_TURNERO_CLIENT_ID)}&response_type=code&platform_id=mp&state=${state}&redirect_uri=${redirectUri}`;
  res.json({ success: true, authorization_url: authUrl });
});

app.post("/empleado/:slug/mp/connect", requireAuth, (req, res) => {
  const slug = cleanSlug(req.params.slug);
  const miembro = req.empleado;
  if (!miembro || miembro.slug !== slug) return res.status(403).json({ success: false, error: "No autorizado." });
  if (!miembro.puede_recibir_pagos_personales) return res.status(403).json({ success: false, error: "El titular no habilitó la recepción de pagos en una cuenta personal." });
  if (!process.env.MP_TURNERO_CLIENT_ID || !process.env.MP_TURNERO_CLIENT_SECRET)
    return res.status(500).json({ success: false, error: "Mercado Pago no está configurado correctamente en el servidor." });
  const redirectUri = encodeURIComponent(`${API_URL}/oauth-callback`);
  const state = encodeURIComponent(crearMpOAuthState(slug, miembro.id));
  const authUrl = `https://auth.mercadopago.com/authorization?client_id=${encodeURIComponent(process.env.MP_TURNERO_CLIENT_ID)}&response_type=code&platform_id=mp&state=${state}&redirect_uri=${redirectUri}`;
  res.json({ success: true, authorization_url: authUrl });
});

app.get("/oauth-callback", async (req, res) => {
  const { code, state, error: oauthError } = req.query;
  const oauthState = leerMpOAuthState(state);
  if (!oauthState) {
    console.warn("⚠️ Callback OAuth de MP rechazado: state inválido o vencido.");
    return res.status(400).send("La solicitud de conexión venció o no es válida. Volvé al panel e intentá nuevamente.");
  }
  const { slug, equipoId } = oauthState;
  if (oauthError) {
    // MP puede devolver el error antes de emitir un authorization code.
    // Registrar solo el código de error, nunca query completa ni tokens.
    const errorSeguro = String(oauthError).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "authorization_denied";
    console.warn(`⚠️ OAuth MP denegado para ${slug}: ${errorSeguro}`);
    return res.redirect(mpOAuthReturnUrl(oauthState, "mp_error", errorSeguro));
  }
  if (typeof code !== "string" || !code) {
    console.warn(`⚠️ Callback OAuth de MP sin código para ${slug}.`);
    return res.redirect(mpOAuthReturnUrl(oauthState, "mp_error", "missing_code"));
  }
  try {
    const slugClean = slug;
    const response  = await fetch("https://api.mercadopago.com/oauth/token", {
      method: "POST", headers: { "Accept": "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: process.env.MP_TURNERO_CLIENT_ID, client_secret: process.env.MP_TURNERO_CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: `${API_URL}/oauth-callback`, state }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    // FIX-SEC: nunca loguear la respuesta completa (traía access_token y
    // refresh_token en texto plano). Solo dejamos rastro de si vino bien o mal.
    const tieneOfflineAccess = String(data.scope || "").split(/\s+/).includes("offline_access");
    const errorOAuthSeguro = String(data.error || "token_exchange_failed").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
    console.log(`🔑 OAuth MP para ${slugClean}: ${data.access_token ? "ok" : `error (${errorOAuthSeguro || "token_exchange_failed"})`} — refresh_token: ${data.refresh_token ? "sí" : "no"} — offline_access: ${tieneOfflineAccess ? "sí" : "no"}`);
    if (response.ok && data.access_token) {
      const expiresAt = data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null;

      // FIX-UX: conectar MP guardaba el token pero dejaba metodo_pago tal
      // cual estaba (por default "none"), entonces el negocio quedaba
      // "Conectado" en el panel pero sin cobrar realmente nada — confuso.
      // Si todavía no había elegido un método, lo activamos en "total"
      // (cobro completo) para que conectar ya implique poder cobrar.
      // Si ya tenía "sena" o "total" elegido de antes (ej: reconexión
      // porque venció el token), no lo tocamos.
      const updateMp = {
        mp_access_token:     encryptMpSecret(data.access_token),
        mp_refresh_token:    encryptMpSecret(data.refresh_token || null),
        mp_token_expires_at: expiresAt,
        mp_public_key:       data.public_key || null,
      };
      let updError;
      if (equipoId) {
        const { data: miembro, error: miembroError } = await supabase.from("equipo")
          .select("id, metodo_pago, puede_recibir_pagos_personales").eq("id", equipoId).eq("slug", slugClean).eq("es_dueño", false).maybeSingle();
        if (miembroError || !miembro) return res.redirect(mpOAuthReturnUrl(oauthState, "mp_error"));
        if (!miembro.puede_recibir_pagos_personales) return res.redirect(mpOAuthReturnUrl(oauthState, "mp_error", "permission"));
        if (!["sena", "total"].includes(miembro.metodo_pago)) updateMp.metodo_pago = "total";
        const result = await supabase.from("equipo").update(updateMp).eq("id", equipoId).eq("slug", slugClean);
        updError = result.error;
      } else {
        const { data: negocioPrevio, error: negocioError } = await supabase.from("usuarios")
          .select("metodo_pago").eq("slug", slugClean).maybeSingle();
        if (negocioError || !negocioPrevio) return res.redirect(mpOAuthReturnUrl(oauthState, "mp_error"));
        if (!["sena", "total"].includes(negocioPrevio.metodo_pago)) updateMp.metodo_pago = "total";
        const result = await supabase.from("usuarios").update(updateMp).eq("slug", slugClean);
        updError = result.error;
      }
      if (updError) { console.error("Error guardando token MP:", updError.message); return res.redirect(mpOAuthReturnUrl(oauthState, "mp_error")); }
      invalidateCache(slugClean);

      if (!equipoId) crearNotificacion({
        slug: slugClean,
        tipo: "sistema",
        titulo: "Mercado Pago conectado",
        mensaje: "Ya podés cobrar señas o el total de tus turnos desde el link de reserva.",
        // FIX: "sistema" es un tipo genérico y por default cae en "inicio",
        // pero este mensaje habla puntualmente de cobros → lleva a "pagos".
        data: { clave: "mp_conectado", seccion: "pagos" },
      });

      return res.redirect(mpOAuthReturnUrl(oauthState, "mp_success"));
    }
    res.redirect(mpOAuthReturnUrl(oauthState, "mp_error"));
  } catch (e) {
    res.redirect(mpOAuthReturnUrl(oauthState, "mp_error"));
  }
});

// ══════════════════════════════════════════════════════════════
// WEBHOOKS
// ══════════════════════════════════════════════════════════════
// FIX BUG: la firma de la función no traía "equipo_id" ni
// "equipo_nombre" en la desestructuración, pero el insert de abajo
// sí los usaba -> ReferenceError en cada pago aprobado por webhook.
// El emisor (webhook /webhook/mp) ya mandaba ambos campos bien;
// el problema estaba solo acá, en la función receptora.
// FIX-SEÑA: el parámetro que antes se llamaba "metodo_pago" en realidad
// venía cargando "sena" | "total" (el TIPO de cobro, no el canal). Esta
// función solo procesa pagos de Mercado Pago, así que el canal real es
// siempre "mercadopago"; lo que llega en tipo_cobro es lo que antes se
// guardaba (mal) en la columna metodo_pago del turno.
const procesarPagoEnSerie = serializarPorClave();
async function procesarPagoConfirmado(datos) {
  if (!datos.payment_id) throw new Error("Falta el identificador de pago.");
  return procesarPagoEnSerie(String(datos.payment_id), () => procesarPagoConfirmadoUnaVez(datos));
}
async function notificarRevisionPagoReserva({ slug,payment_id,monto,nombre,fecha,hora,origen,estado_pago,adminEmail }) {
  if (estado_pago && estado_pago !== "aprobado") return;
  const titulo=origen==="grupo"?"Pago grupal requiere atención":"Pago de reserva requiere atención";
  const fechaHora=origen==="grupo"?"varios turnos":fecha&&hora?`${fecha} ${hora}`:"horario de la reserva";
  // The review row MUST already be committed. The deterministic notification
  // is retried on a DB error and claims email/push delivery at most once.
  if (!adminEmail) {
    const {data:user,error}=await supabase.from("usuarios").select("email").eq("slug",slug).maybeSingle();
    if(error)throw error;
    if(!user)return; // durable review still exists for a deleted account
    adminEmail=user.email;
  }
  const nueva=await crearNotificacion({slug,tipo:"sistema",titulo,
    idempotencyId:idAlertaSobreventa(slug,payment_id),
    mensaje:`El pago de ${nombre?.trim() || "un cliente"} para ${fechaHora} se aprobó, pero la reserva requiere revisión. No vuelvas a cobrar y coordiná con el cliente.`,
    data:{fecha,hora,payment_id:String(payment_id),monto,seccion:"agenda"}});
  if(nueva && adminEmail)enviarMailConflictoTurno({adminEmail,nombreCliente:nombre?.trim()||"Cliente",fechaHora,slug,payment_id,monto});
  invalidateCache(slug);
}
async function actualizarRevisionPagoReserva(slug,paymentId,status) {
  if(!["refunded","charged_back"].includes(status))return;
  const {error}=await supabase.from("pagos_reserva_revision").update({
    estado_pago:status==="refunded"?"reembolsado":"contracargo",updated_at:new Date().toISOString()
  }).eq("payment_id",String(paymentId)).eq("slug",slug);
  if(error)throw error;
}

async function procesarPagoConfirmadoUnaVez({ stock_pago_id, pending_id, consumidor_id, browse_turno_id, estado_original, promocion, duracion_reservada, slug, nombre, apellido, telefono, email, fecha, hora, servicio_id, servicio_nombre, equipo_id, equipo_nombre, monto, moneda, tipo_cobro, precio_servicio, payment_id, estado, porcentaje_sena, extras, monto_extras, comision_mp, comision_plataforma }) {
  const pago=String(payment_id);
  const {data:turnoExistente,error:lookupError}=await supabase.from("turnos").select("id,slug").eq("payment_id",pago).maybeSingle();
  if(lookupError)throw lookupError;
  if(turnoExistente && turnoExistente.slug!==slug)throw Error("El pago pertenece a otro negocio.");
  if(["refunded","charged_back"].includes(estado_original)){
    if(turnoExistente){
      const {error}=await supabase.from("turnos").update({pago_estado:estado_original==="refunded"?"reembolsado":"contracargo"}).eq("id",turnoExistente.id).eq("slug",slug);
      if(error)throw error;
    }
    await actualizarRevisionPagoReserva(slug,pago,estado_original);
    return;
  }
  if(turnoExistente || estado!=="aprobado")return;
  if(!Number.isFinite(Number(monto)) || Number(monto)<0)throw Error("Importe de reserva inválido.");
  const {data:user,error:userError}=await supabase.from("usuarios").select("email,business_name,porcentaje_sena").eq("slug",slug).maybeSingle();
  if(userError)throw userError;
  const pendingId=pending_id||stock_pago_id||null;
  let result;
  if(browse_turno_id){
    const {data,error}=await supabase.rpc("confirmar_pago_offer_seguro",{
      p_slug:slug,p_turno_id:browse_turno_id,p_consumidor:consumidor_id||null,p_pending_id:pendingId,p_payment_id:pago,
      p_importe:Number(monto),p_moneda:moneda||"ARS",p_fee_mp:comision_mp??null,p_fee_plataforma:comision_plataforma??null
    });
    if(error)throw error;
    result=data;
  }else{
    const porcSena=porcentaje_sena||user?.porcentaje_sena||30;
    const fila={
      slug,nombre:nombre?.trim()||"Cliente",apellido:apellido?.trim()||null,
      telefono:cleanPhone(telefono?.toString()||"0"),email:email?.trim().toLowerCase()||null,
      fecha,hora,servicio_id:servicio_id||null,servicio_nombre:servicio_nombre||null,
      equipo_id:equipo_id||null,equipo_nombre:equipo_nombre||null,
      promocion:promocion||null,duracion_reservada:duracion_reservada?Number(duracion_reservada):promocion?.duracion||null,
      precio_cobrado:Number(precio_servicio||0)+Number(monto_extras||0),monto_pagado:Number(monto),
      extras:extras||[],stock_pago_id:stock_pago_id||null,monto_extras:monto_extras||0,
      porcentaje_sena:tipo_cobro==="sena"?porcSena:null,tipo_cobro:tipo_cobro||null,
      metodo_pago:"mercadopago",pago_estado:"aprobado",fecha_pago:new Date().toISOString(),
      comision_mp:comision_mp??null,comision_plataforma:comision_plataforma??null,
      moneda:moneda||"ARS",estado:"confirmado",payment_id:pago,consumidor_id:consumidor_id||null,tc_elegible:true
    };
    const {data,error}=await supabase.rpc("confirmar_pago_turno_seguro",{p_turno:fila,p_pending_id:pendingId});
    if(error)throw error;
    result=data;
  }
  if(result?.status==="review"){
    await notificarRevisionPagoReserva({slug,payment_id:pago,monto,nombre,fecha,hora,origen:browse_turno_id?"offer":"turno",estado_pago:result.estado_pago,adminEmail:user?.email});
    return;
  }
  if(result?.status==="duplicate")return;
  if(result?.status!=="inserted" || !result.id)throw Error("Confirmación de pago sin resultado válido.");
  // Only the transaction that inserted/confirmed this payment may emit the
  // normal booking notifications. Replays never send them a second time.
  const {data:turno,error:turnError}=await supabase.from("turnos").select("*").eq("id",result.id).eq("slug",slug).maybeSingle();
  if(turnError)throw turnError;
  if(!turno)throw Error("Turno confirmado no disponible.");
  if(user?.email)enviarMailTurno({adminEmail:user.email,emailCliente:turno.email||"",nombreCliente:turno.nombre||"Cliente",
    fechaHora:`${turno.fecha} ${turno.hora}`,slug,servicio:turno.servicio_nombre||"",profesional:turno.equipo_nombre||"",
    precioTotal:Number(turno.precio_cobrado||0),montoOnline:Number(monto||0),metodoPago:"mercadopago",tipoCobro:turno.tipo_cobro||null,
    extras:turno.extras||[],reprogramarUrl:armarReprogramarUrl(turno.id,turno.gestion_token,slug)});
  if(!browse_turno_id)enviarWhatsapp(turno.telefono,WHATSAPP_TEMPLATES.TURNO_NUEVO,[turno.nombre||"Cliente",user?.business_name||slug,turno.fecha,String(turno.hora).slice(0,5),turno.servicio_nombre||"turno"]).catch(e=>console.error("Error WhatsApp turno nuevo (pago):",e.message));
  crearNotificacion({slug,tipo:"pago_aprobado",titulo:browse_turno_id?"Turnits Offer reservada":"Turno pagado",
    mensaje:`${turno.nombre||"Un cliente"} pagó $${monto} para el ${turno.fecha} a las ${String(turno.hora).slice(0,5)}hs.`,
    data:{turno_id:turno.id,equipo_id:turno.equipo_id,fecha:turno.fecha,hora:turno.hora,monto}});
  invalidateCache(slug);
}

app.post("/webhook/mp", async (req, res) => {
  const { query, body } = req;
  let retryBooking=false;
  try {
    if (query.topic === "payment" || body.type === "payment") {
      const paymentId = query.id || body.data?.id;
      if (!paymentId) return res.sendStatus(200);

      const payRes  = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${MP_PLATFORM_TOKEN}` } });
      const platformData = await payRes.json().catch(()=>null);
      const platformVerified=payRes.ok && String(platformData?.id||"")===String(paymentId);
      // Some older seller callbacks are visible only with the merchant's
      // token. The inbound reference is merely a lookup hint in that case;
      // no booking is created before the seller response is independently verified.
      const payData=platformVerified?platformData:{};

      if (payData.metadata?.tipo === "comision_turnits") {
        const cobroId = String(payData.metadata?.comision_cobro_id || payData.external_reference || "");
        if (cobroId) {
          const { data: cobro } = await supabase.from("turnits_comision_cobros")
            .select("id, slug, estado, comision_ids, importe").eq("id", cobroId).maybeSingle();
          if (cobro) {
            const aprobado = payData.status === "approved" && Math.abs(Number(payData.transaction_amount || 0) - Number(cobro.importe || 0)) < 1;
            if (aprobado) {
              const ids = Array.isArray(cobro.comision_ids) ? cobro.comision_ids : [];
              let totalDescontado = 0;
              if (ids.length) {
                // Descuenta de la deuda solo lo que sigue pendiente (si alguna
                // comisión se anuló mientras tanto, no se marca como pagada).
                const { data: saldadas, error: comisionesError } = await supabase.from("turnits_comisiones")
                  .update({ estado: "pagada", paid_at: new Date().toISOString(), cobro_id: cobro.id })
                  .in("id", ids).eq("slug", cobro.slug).eq("estado", "pendiente")
                  .select("id, importe");
                if (comisionesError) throw comisionesError;
                totalDescontado = (saldadas || []).reduce((sum, r) => sum + Number(r.importe || 0), 0);
              }
              await supabase.from("turnits_comision_cobros")
                .update({ estado: "pagada", payment_id: String(paymentId), paid_at: new Date().toISOString() })
                .eq("id", cobro.id);
              // Cualquier otro cobro pendiente del negocio quedó desactualizado
              // (se pagó parte de lo que incluía): se descarta para que el
              // próximo "Pagar saldo" genere un preference con la deuda real.
              await supabase.from("turnits_comision_cobros")
                .update({ estado: "rechazada" })
                .eq("slug", cobro.slug).eq("estado", "pendiente").neq("id", cobro.id);
              if (totalDescontado + 1 < Number(cobro.importe || 0)) {
                console.warn(`⚠️ Pago de comisiones de ${cobro.slug} (payment ${paymentId}) por ${cobro.importe} pero solo se descontaron ${totalDescontado}: revisar saldo a favor / reintegro.`);
              }
              invalidateCache(cobro.slug);
              console.log(`✅ Saldo de comisiones Turnits pagado para ${cobro.slug}: ${cobro.importe}`);
            } else if (["rejected", "cancelled", "refunded", "charged_back"].includes(payData.status)) {
              await supabase.from("turnits_comision_cobros")
                .update({ estado: "rechazada", payment_id: String(paymentId) }).eq("id", cobro.id).eq("estado", "pendiente");
            }
          }
        }
        return res.sendStatus(200);
      }

      if (payData.metadata?.tipo === "renovacion_associe") { await procesarRenovacion(payData); return res.sendStatus(200); }

      // Only booking callbacks below should be retried on persistence failure.
      retryBooking=true;
      // 1) Intentar resolver por external_reference contra pagos_pendientes (fuente confiable)
      let pendiente = null;
      const verifiedExternalRef=platformVerified?String(payData.external_reference||""):"";
      const externalRef=verifiedExternalRef || body.external_reference || (UUID_REGEX.test(String(query.membresia_reserva||""))?query.membresia_reserva:null);
      if (externalRef) {
        if(UUID_REGEX.test(String(externalRef))){
          const { data,error } = await supabase.from("pagos_pendientes").select("*").eq("id", externalRef).maybeSingle();
          if(error)throw error;
          pendiente = data;
        }
      }

      // 2) Fallback a metadata si no hay pendiente (ej. pagos viejos antes de este fix)
      const slug = cleanSlug(pendiente?.slug || payData.metadata?.slug || "");
      if (!slug) {
        console.error(`⚠️ Webhook MP: no se pudo resolver el slug para payment ${paymentId}. external_reference=${externalRef}`);
        return res.sendStatus(platformVerified?200:503);
      }

      const { data: userNegocio,error: negocioError } = await supabase.from("usuarios")
        .select("email, mp_access_token, mp_refresh_token, mp_token_expires_at").eq("slug", slug).maybeSingle();
      if(negocioError)throw negocioError;

      // 3) Releer el pago con el token del vendedor para confirmar estado/monto reales
      let finalPayData = platformVerified?payData:null;
      let leidoConTokenVendedor = false;
      let tokenVendedor = null;
      if (pendiente?.equipo_id) {
        const { data: integrante } = await supabase.from("equipo")
          .select("id, mp_access_token, mp_refresh_token, mp_token_expires_at, puede_recibir_pagos_personales")
          .eq("id", pendiente.equipo_id).eq("slug", slug).maybeSingle();
        if (integrante?.mp_access_token && (!pendiente.reserva_items?.[0]?.canje_membresia || usaCuentaMpPersonal(integrante)))
          tokenVendedor = await obtenerTokenMpVigenteEquipo(slug, integrante.id, integrante);
      }
      if (!tokenVendedor && userNegocio) tokenVendedor = await obtenerTokenMpVigente(slug, userNegocio);
      if (tokenVendedor) {
        try {
          const vendorRes  = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${tokenVendedor}` } });
          const vendorData = await vendorRes.json().catch(()=>null);
          if(vendorRes.ok && String(vendorData?.id||"")===String(paymentId)){
            finalPayData=vendorData;leidoConTokenVendedor=true;
          }
        } catch (e) {
          console.error("No se pudo releer el pago con token del vendedor, se usa data de plataforma:", e.message);
        }
      }

      if(!finalPayData)return res.sendStatus(503);
      const refConfirmado=String(finalPayData.external_reference||verifiedExternalRef||"");
      if(verifiedExternalRef && refConfirmado && verifiedExternalRef!==refConfirmado)
        throw Error("La referencia del pago no coincide.");
      const slugVerificado=cleanSlug(finalPayData.metadata?.slug||"");
      if(slugVerificado && slugVerificado!==slug)throw Error("El pago pertenece a otro negocio.");
      // In particular, query.membresia_reserva and body.external_reference
      // cannot select an arbitrary pending checkout. On a genuine approved
      // seller payment without an exact verified link retain a review entry.
      if(pendiente && refConfirmado!==String(pendiente.id)){
        if(finalPayData.status!=="approved")return res.sendStatus(200);
        if(!leidoConTokenVendedor && !slugVerificado)return res.sendStatus(503);
        const importe=Number(finalPayData.transaction_amount);
        if(!Number.isFinite(importe)||importe<0)throw Error("Importe de reserva no verificado.");
        const {data:review,error}=await supabase.rpc("registrar_pago_reserva_revision",{
          p_slug:slug,p_payment_id:String(paymentId),p_pending_id:null,p_importe:importe,p_moneda:finalPayData.currency_id||"ARS",
          p_origen:Array.isArray(pendiente.reserva_items)?"grupo":pendiente.browse_turno_id?"offer":"turno",
          p_motivo:"referencia_no_verificada",p_fecha:null,p_hora:null,p_equipo:null
        });
        if(error)throw error;
        if(review?.status==="review")await notificarRevisionPagoReserva({slug,payment_id:paymentId,monto:importe,origen:Array.isArray(pendiente.reserva_items)?"grupo":"turno",estado_pago:review.estado_pago,adminEmail:userNegocio?.email});
        return res.sendStatus(200);
      }
      const meta   = pendiente || finalPayData.metadata || {};
      const estado = finalPayData.status === "approved" ? "aprobado" : finalPayData.status === "pending" ? "pendiente" : "rechazado";
      if(finalPayData.status==="rejected" && ["credit_card","debit_card","prepaid_card"].includes(finalPayData.payment_type_id)){
        const detail=cardRejectionDetail(finalPayData);
        console.warn("MP card webhook rejected:", JSON.stringify({payment_id:detail.paymentId,status_detail:detail.code}));
      }

      // Comisiones que se le descuentan al negocio (para mostrar ingresos NETOS).
      // Solo se guardan si el pago se leyó con el token del vendedor: con el token
      // de la plataforma MP puede no devolver la comisión de procesamiento y
      // quedaría un neto inflado. Sin dato -> null (el panel lo avisa).
      // fee_payer "payer" (ej. financiación al cliente) no lo paga el negocio.
      let comisionMp = null, comisionPlataforma = null;
      if (leidoConTokenVendedor && Array.isArray(finalPayData.fee_details)) {
        comisionMp = 0; comisionPlataforma = 0;
        for (const f of finalPayData.fee_details) {
          if (f?.fee_payer === "payer") continue;
          const monto = Number(f?.amount || 0);
          if (f?.type === "application_fee") comisionPlataforma += monto;
          else comisionMp += monto;
        }
        comisionMp = Math.round(comisionMp * 100) / 100;
        comisionPlataforma = Math.round(comisionPlataforma * 100) / 100;
      }

      const montoVerificado=Number(finalPayData.transaction_amount);
      const monedaVerificada=finalPayData.currency_id||"ARS";
      if(estado==="aprobado" && (!Number.isFinite(montoVerificado)||montoVerificado<0))throw Error("Importe de reserva no verificado.");
      const origenPago=Array.isArray(meta.reserva_items)?"grupo":pendiente?.browse_turno_id?"offer":"turno";
      if(estado==="aprobado" && pendiente && (Math.abs(montoVerificado-Number(pendiente.monto))>.005 || monedaVerificada!=="ARS")){
        const {data:review,error}=await supabase.rpc("registrar_pago_reserva_revision",{
          p_slug:slug,p_payment_id:String(paymentId),p_pending_id:pendiente.id,p_importe:montoVerificado,p_moneda:monedaVerificada,
          p_origen:origenPago,p_motivo:"importe_no_coincide",p_fecha:meta.fecha||null,p_hora:meta.hora||null,p_equipo:meta.equipo_id||null
        });
        if(error)throw error;
        if(review?.status==="review")await notificarRevisionPagoReserva({slug,payment_id:paymentId,monto:montoVerificado,nombre:meta.nombre,fecha:meta.fecha,hora:meta.hora,origen:origenPago,estado_pago:review.estado_pago,adminEmail:userNegocio?.email});
        await actualizarPagoPendienteReserva(pendiente.id,paymentId,estado);
        return res.sendStatus(200);
      }
      if(Array.isArray(meta.reserva_items)) {
        if(["refunded","charged_back"].includes(finalPayData.status)) {
          // A different payment attempt for the same pending group may
          // have been refunded; only the payment owning its group may mark it.
          const {data:pagado,error:lookupError}=await supabase.from("turnos").select("grupo_reserva_id").eq("payment_id",String(paymentId)).eq("slug",slug).maybeSingle();
          if(lookupError)throw lookupError;
          if(pagado?.grupo_reserva_id){
            const {error}=await supabase.from("turnos").update({pago_estado:finalPayData.status==="refunded"?"reembolsado":"contracargo"}).eq("grupo_reserva_id",pagado.grupo_reserva_id).eq("slug",slug);
            if(error)throw error;
          }
          await actualizarRevisionPagoReserva(slug,paymentId,finalPayData.status);
          return res.sendStatus(200);
        }
        if(estado==="aprobado"){
          const {data:result,error:groupError}=await supabase.rpc("confirmar_reserva_grupo_pago_seguro",{
            p_pending_id:pendiente?.id||null,p_slug:slug,p_payment_id:String(paymentId),p_importe:montoVerificado,p_moneda:monedaVerificada
          });
          if(groupError)throw groupError;
          if(result?.status==="review"){
            await notificarRevisionPagoReserva({slug,payment_id:paymentId,monto:montoVerificado,nombre:meta.nombre,origen:"grupo",estado_pago:result.estado_pago,adminEmail:userNegocio?.email});
          }else if(result?.status==="inserted" && result.ids?.length){
            invalidateCache(slug);
            notificarReservaGrupo(slug,result.ids,true,montoVerificado).catch(e=>console.error("Aviso de grupo:",e.message));
          }else if(result?.status!=="duplicate")throw Error("Confirmación de grupo sin resultado válido.");
        }
        if(pendiente?.id)await actualizarPagoPendienteReserva(pendiente.id,paymentId,estado);
        return res.sendStatus(200);
      }

      try {
        await procesarPagoConfirmado({
  pending_id: pendiente?.id || null,
  stock_pago_id: pendiente?.id || null,
  consumidor_id: pendiente?.consumidor_id || null,
  browse_turno_id: pendiente?.browse_turno_id || null,
  estado_original: finalPayData.status,
  slug,
  nombre:           meta.nombre,
  apellido:         meta.apellido || null,
  telefono:         meta.telefono,
  email:            meta.email,
  fecha:            meta.fecha,
  hora:             meta.hora,
  servicio_id:      meta.servicio_id || null,
  servicio_nombre:  meta.servicio_nombre || null,
  equipo_id:        meta.equipo_id || null,
  equipo_nombre:    meta.equipo_nombre || null,
  monto:            estado==="aprobado"?montoVerificado:Number(finalPayData.transaction_amount||0),
  moneda:           finalPayData.currency_id || "ARS",
  // meta.metodo_pago viene seteado por /api/create-preference como
  // "sena" | "total" (nunca "mercadopago" en sí) -> es el tipo de cobro.
  tipo_cobro:       meta.metodo_pago === "sena" || meta.metodo_pago === "total" ? meta.metodo_pago : null,
  promocion: meta.promocion || null,
  duracion_reservada: meta.duracion_reservada || null,
  precio_servicio:  meta.precio_servicio || null,
  payment_id:       paymentId,
  estado,
  extras: meta.extras || [],
  monto_extras: meta.monto_extras || 0,
  comision_mp: comisionMp,
          comision_plataforma: comisionPlataforma
        });

      } catch (error) {
        if (!errorStockProductos(error) || estado !== "aprobado") throw error;
        try { return res.sendStatus(leidoConTokenVendedor && await devolverPagoSinStock(tokenVendedor,paymentId,pendiente?.id) ? 200 : 503); }
        catch (refundError) { console.error("Devolución por stock:",refundError.message);return res.sendStatus(503); }
      }

      if(pendiente)await actualizarPagoPendienteReserva(pendiente.id,paymentId,estado);
    }
    res.sendStatus(200);
  } catch (e) {
    console.error("Error en /webhook/mp:", e.message);
    res.sendStatus(retryBooking ? 503 : 200);
  }
});

async function procesarRenovacion(payData) {
  if(payData.status!=="approved" || !isLivePlanPayment(payData))return null;
  let slug=cleanSlug(payData.metadata?.slug || ""),planCompra=payData.metadata?.plan || "basico",dias=30,compra=null;
  let precioEsperado=Number(payData.metadata?.precio_ars || precioMensualPlan(planCompra));
  if(payData.metadata?.compra_id) {
    const {data,error}=await supabase.from("compras_planes").select("*").eq("id",payData.metadata.compra_id).maybeSingle();
    if(error)throw error;
    if(!data || !matchesPlanPurchase(payData,data))throw new Error("Compra de suscripción inválida.");
    compra=data;slug=data.slug;planCompra=data.plan;dias=data.dias;precioEsperado=data.importe;
  }
  if(!slug || !["basico","premium"].includes(planCompra) || !Number.isFinite(precioEsperado) || precioEsperado<=0 || payData.currency_id!=="ARS" || Number(payData.transaction_amount)!==precioEsperado)
    throw new Error("El importe o la moneda de la suscripción no coincide.");
  const user=await usuarioCompraPlan(slug);
  if((payData.metadata?.user_id && payData.metadata.user_id!==user.id) || (compra && compra.usuario_id!==user.id))throw new Error("El pago pertenece a otra cuenta.");
  const {data:result,error}=await supabase.rpc("activar_compra_plan",{p_usuario_id:user.id,p_slug:slug,p_plan:planCompra,p_dias:dias,p_payment_id:String(payData.id),p_importe:precioEsperado,p_compra_id:compra?.id || null});
  if(error)throw error;
  invalidateCache(slug);
  if(result?.aplicada && result?.programada) {
    crearNotificacion({slug,tipo:"sistema",titulo:"Cambio de plan programado",
      mensaje:`Tu Plan ${nombrePlan(planCompra)} empezará el ${new Date(result.fecha_inicio + "T12:00:00-03:00").toLocaleDateString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})}. Hasta entonces conservás tu plan actual.`,
      data:{fecha_inicio:result.fecha_inicio,seccion:"pagos"}});
  } else if(result?.aplicada) {
    const nuevaFecha=result.fecha_vencimiento;
    if(user.email && emailEnabled)sendNotificationEmail({action:"renovacionAprobada",adminEmail:user.email,nombre:user.nombre_persona || "Cliente",slug,nuevaFecha}).catch(()=>{});
    crearNotificacion({slug,tipo:"sistema",titulo:"Plan activado",mensaje:`Tu Plan ${nombrePlan(planCompra)} ${compra?.periodo || "mensual"} está activo. Vence el ${new Date(nuevaFecha).toLocaleDateString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})}.`,data:{nuevaFecha,seccion:"pagos"}});
  }
  return result;
}

app.post("/webhook/renovacion", async (req, res) => {
  const { query, body } = req;
  try {
    if (query.topic === "payment" || body.type === "payment") {
      const paymentId = query.id || body.data?.id;
      if (!paymentId) return res.sendStatus(200);
      const payRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${MP_PLATFORM_TOKEN}` } });
      if (!payRes.ok) throw new Error("No se pudo verificar el pago de renovación.");
      await procesarRenovacion(await payRes.json());
    }
    res.sendStatus(200);
  } catch (e) {
    console.error("Error en /webhook/renovacion:", e.message);
    res.sendStatus(503);
  }
});

// ══════════════════════════════════════════════════════════════
// PROGRAMA DE REFERIDOS
// Cada integrante debe completar la meta con reservas pagadas que generaron comisión.
const REFERIDOS_GRUPO_SIZE  = parseInt(process.env.REFERIDOS_GRUPO_SIZE  || "3");
const REFERIDOS_TURNOS_MIN  = Math.max(75, parseInt(process.env.REFERIDOS_TURNOS_MIN, 10) || 0);
const REFERIDOS_DIAS_PREMIO = parseInt(process.env.REFERIDOS_DIAS_PREMIO || "30");
// Página de registro donde llega el invitado (tiene que leer ?ref= y mandarlo
// como "ref" a POST /registro/iniciar).

// Para pruebas: permite que el invitado use el mismo teléfono/email que quien lo invita.
// En producción dejar sin definir (evita que alguien se invite a sí mismo).
const REFERIDOS_PERMITIR_MISMO_CONTACTO = process.env.REFERIDOS_PERMITIR_MISMO_CONTACTO === "true";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O/1/I

function generarReferralCode() {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("");
}

function normalizarReferralCode(raw) {
  const c = String(raw || "").trim().toUpperCase();
  return /^[A-Z0-9]{6,12}$/.test(c) ? c : null;
}

app.post("/registro/referido/validar", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, message: { success: false, error: "Demasiadas solicitudes. Probá de nuevo en unos minutos." } }), async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const raw = req.body?.codigo;
  const codigo = typeof raw === "string" && raw.length <= 12 ? normalizarReferralCode(raw) : null;
  if (!codigo) return res.json({ valido: false });
  try {
    const { data, error } = await supabase.from("usuarios").select("id")
      .eq("referral_code", codigo).maybeSingle();
    if (error) throw error;
    return res.json({ valido: Boolean(data) });
  } catch (error) {
    console.error("Error validando referido:", error.code || error.name);
    return res.status(503).json({ error: "No pudimos comprobar el código. Volvé a intentar." });
  }
});

async function asegurarReferralCode(slug) {
  const { data: u, error } = await supabase.from("usuarios")
    .select("referral_code").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!u) return null;
  if (u.referral_code) return u.referral_code;

  for (let i = 0; i < 5; i++) {
    const { error: upErr } = await supabase.from("usuarios")
      .update({ referral_code: generarReferralCode() })
      .eq("slug", slug).is("referral_code", null);
    if (!upErr) break;
    if (upErr.code !== "23505") throw upErr; // 23505 = código repetido, reintenta
  }
  const { data: u2 } = await supabase.from("usuarios")
    .select("referral_code").eq("slug", slug).maybeSingle();
  return u2?.referral_code || null;
}

async function contarReservasReferidos(slug, emailDueno, telefonoDueno, ahora = Date.now()) {
  const emailD = String(emailDueno || "").trim().toLowerCase();
  const telD = telefonoDueno ? cleanPhone(String(telefonoDueno)) : "";
  const hoy = new Date(ahora).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  let cumplidas = 0;
  const pagina = 250;
  for (let offset = 0; cumplidas < REFERIDOS_TURNOS_MIN; offset += pagina) {
    const { data, error } = await supabase.from("turnos")
      .select("id,estado,fecha,hora,duracion_reservada,email,telefono,metodo_pago,pago_estado,payment_id,monto_pagado,comision_plataforma,turnits_comisiones(importe,estado)")
      .eq("slug", slug).in("estado", ["confirmado", "completado"])
      .lte("fecha", hoy)
      .or("ausente.is.null,ausente.eq.false")
      .order("fecha").order("id").range(offset, offset + pagina - 1);
    if (error) throw error;
    for (const turno of data) {
      const email = String(turno.email || "").trim().toLowerCase();
      const tel = turno.telefono ? cleanPhone(String(turno.telefono)) : "";
      if ((emailD && email === emailD) || (telD && tel === telD)) continue;
      const cargoOnline = turno.metodo_pago === "mercadopago" && turno.pago_estado === "aprobado" &&
        turno.payment_id && Number(turno.monto_pagado) > 0 && Number(turno.comision_plataforma) > 0;
      const cargos = turno.turnits_comisiones;
      const comisiones = Array.isArray(cargos) ? cargos : cargos ? [cargos] : [];
      const cargoEnCuenta = comisiones.some(cargo => cargo.estado !== "anulada" && Number(cargo.importe) > 0);
      if (!cargoOnline && !cargoEnCuenta) continue;
      if (finTurno(turno) <= ahora) cumplidas++;
    }
    if (data.length < pagina) break;
  }
  return cumplidas;
}

// Estado de un grupo: [{ slug, turnos, completo, premio_entregado }]
// La barra y la entrega del premio usan las mismas reservas elegibles.
async function progresoGrupoReferidos(referidorSlug, grupoNro) {
  const { data: miembros, error } = await supabase.from("referidos")
    .select("invitado_slug, premio_entregado_at, created_at")
    .eq("referidor_slug", referidorSlug).eq("grupo_nro", grupoNro)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const detalle = [];
  for (const m of miembros || []) {
    const { data: u } = await supabase.from("usuarios")
      .select("slug, email, telefono, business_name").eq("slug", m.invitado_slug).maybeSingle();
    if (!u) continue;
    const cumplidas = m.premio_entregado_at
      ? REFERIDOS_TURNOS_MIN
      : await contarReservasReferidos(u.slug, u.email, u.telefono);
    detalle.push({
      slug: u.slug,
      negocio: u.business_name || null,
      registrado_at: m.created_at,
      turnos: Math.min(cumplidas, REFERIDOS_TURNOS_MIN),
      completo: cumplidas >= REFERIDOS_TURNOS_MIN,
      premio_entregado: !!m.premio_entregado_at,
    });
  }
  return detalle;
}

async function evaluarGrupoReferidos(referidorSlug, grupoNro) {
  const detalle  = await progresoGrupoReferidos(referidorSlug, grupoNro);
  const completo = detalle.length >= REFERIDOS_GRUPO_SIZE && detalle.every((d) => d.completo);
  if (!completo) return { completo: false, detalle, entregados: [] };

  const entregados = [];
  for (const d of detalle) {
    if (d.premio_entregado) continue;
    const { data: premio, error } = await supabase.rpc("adjudicar_referido", {
      p_slug: d.slug, p_dias: REFERIDOS_DIAS_PREMIO,
    });
    if (error) throw error;
    if (!premio) continue;
    d.premio_entregado = true;
    entregados.push(d.slug);
    invalidateCache(d.slug);
    crearNotificacion({
      slug: d.slug, tipo: "sistema", titulo: "¡Ganaste Básico por referidos!",
      mensaje: premio.reservado
        ? "Guardamos " + REFERIDOS_DIAS_PREMIO + " días de Básico. Si programás la baja de Premium, se activan al finalizar. Si vence por falta de pago, podés renovar o canjear el regalo."
        : "Tu Básico gratis vence el " + premio.fecha + ".",
      data: { nuevaFecha: premio.fecha || null, seccion: "pagos", clave: "referidos_premio" },
    });
  }
  return { completo: true, detalle, entregados };
}

// Se llama al verificar el registro: si vino con un código válido, lo asigna a un grupo.
async function registrarReferido(nuevo, pendiente) {
  const code = normalizarReferralCode(pendiente?.referral_code);
  if (!code) return;

  const { data: referidor, error: refErr } = await supabase.from("usuarios")
    .select("slug, email, telefono").eq("referral_code", code).maybeSingle();
  if (refErr) throw refErr;
  if (!referidor) {
    console.log(`⚠️  Referido ignorado: no existe ningún negocio con el código ${code} (${nuevo.slug})`);
    return;
  }
  if (referidor.slug === nuevo.slug) return;

  const mismoEmail = referidor.email && nuevo.email &&
    String(referidor.email).toLowerCase() === String(nuevo.email).toLowerCase();
  const mismoTel = referidor.telefono && pendiente.telefono &&
    cleanPhone(String(referidor.telefono)) === cleanPhone(String(pendiente.telefono));
  if ((mismoEmail || mismoTel) && !REFERIDOS_PERMITIR_MISMO_CONTACTO) {
    console.log(`⚠️  Referido descartado: ${nuevo.slug} usa el mismo ${mismoTel ? "teléfono" : "email"} que el referidor ${referidor.slug}. (Para pruebas: REFERIDOS_PERMITIR_MISMO_CONTACTO=true)`);
    return;
  }

  const { data: ultimo, error: ultErr } = await supabase.from("referidos")
    .select("grupo_nro").eq("referidor_slug", referidor.slug)
    .order("grupo_nro", { ascending: false }).limit(1).maybeSingle();
  if (ultErr) throw ultErr; // p. ej. la tabla "referidos" no existe: correr la migración
  let grupoNro = ultimo?.grupo_nro || 1;
  if (ultimo) {
    const { count } = await supabase.from("referidos")
      .select("id", { count: "exact", head: true })
      .eq("referidor_slug", referidor.slug).eq("grupo_nro", grupoNro);
    if ((count || 0) >= REFERIDOS_GRUPO_SIZE) grupoNro += 1;
  }

  const { error } = await supabase.from("referidos").insert([{
    referidor_slug: referidor.slug, invitado_slug: nuevo.slug, grupo_nro: grupoNro,
  }]);
  if (error) throw error;

  crearNotificacion({
    slug: referidor.slug,
    tipo: "sistema",
    titulo: "Se sumó un negocio con tu código",
    mensaje: "Alguien se registró en Turnits con tu código de referidos. Mirá el avance en Crecer.",
    data: { clave: "referido_nuevo", seccion: "inicio" },
  });
  crearNotificacion({
    slug: nuevo.slug,
    tipo: "sistema",
    titulo: "Tenés 1 mes de Básico en juego",
    mensaje: `Cuando los ${REFERIDOS_GRUPO_SIZE} negocios de tu grupo completen ${REFERIDOS_TURNOS_MIN} turnos (manuales o reservados) que generen comisión para Turnits, cada uno gana ${REFERIDOS_DIAS_PREMIO} días de Básico.`,
    data: { clave: "referido_bienvenida", seccion: "inicio" },
  });
  console.log(`🤝 Referido: ${nuevo.slug} → ${referidor.slug} (grupo ${grupoNro})`);
}

// GET /referidos/:slug — datos para la tarjeta del panel
app.get("/referidos/:slug", requireAuth, async (req, res) => {
  try {
    const slug   = cleanSlug(req.params.slug);
    const codigo = await asegurarReferralCode(slug);
    if (!codigo) return res.status(404).json({ success: false, error: "Negocio no encontrado." });

    const etiquetar = (detalle) => detalle.map((d, i) => ({
      label: d.slug === slug ? "Tu negocio" : `Negocio ${i + 1}`,
      turnos: d.turnos,
      completo: d.completo,
      propio: d.slug === slug,
    }));

    // 1) Como invitado: el grupo al que pertenece
    let comoInvitado = null;
    const { data: miRef, error: miRefErr } = await supabase.from("referidos")
      .select("referidor_slug, grupo_nro").eq("invitado_slug", slug).maybeSingle();
    if (miRefErr) throw miRefErr;
    if (miRef) {
      const g = await evaluarGrupoReferidos(miRef.referidor_slug, miRef.grupo_nro);
      const yo = g.detalle.find((d) => d.slug === slug);
      comoInvitado = {
        completo: g.completo,
        faltan_invitados: Math.max(0, REFERIDOS_GRUPO_SIZE - g.detalle.length),
        premio_entregado: !!yo?.premio_entregado,
        miembros: etiquetar(g.detalle),
      };
    }

    // 2) Como referidor: sus grupos (los 12 más recientes)
    const { data: invitados, error: invErr } = await supabase.from("referidos")
      .select("grupo_nro").eq("referidor_slug", slug);
    if (invErr) throw invErr;
    const nros = [...new Set((invitados || []).map((r) => r.grupo_nro))].sort((a, b) => b - a).slice(0, 12);
    const grupos = [];
    for (const nro of nros) {
      const g = await evaluarGrupoReferidos(slug, nro);
      grupos.push({
        nro,
        completo: g.completo,
        faltan_invitados: Math.max(0, REFERIDOS_GRUPO_SIZE - g.detalle.length),
        premio_entregado: g.detalle.length > 0 && g.detalle.every((d) => d.premio_entregado),
        miembros: g.detalle.map((d, i) => ({ label: d.negocio || `Negocio ${i + 1}`, turnos: d.turnos, completo: d.completo, propio: false, registrado_at: d.registrado_at })),
      });
    }

    res.json({
      success: true,
      codigo,
      reglas: { grupo: REFERIDOS_GRUPO_SIZE, turnos_min: REFERIDOS_TURNOS_MIN, dias_premio: REFERIDOS_DIAS_PREMIO },
      como_invitado: comoInvitado,
      total_invitados: (invitados || []).length,
      resumen: {
        registrados: (invitados || []).length,
        con_turnos:  grupos.reduce((n, g) => n + g.miembros.filter((m) => m.turnos > 0).length, 0),
        completaron: grupos.reduce((n, g) => n + g.miembros.filter((m) => m.completo).length, 0),
      },
      grupos,
    });
  } catch (e) {
    console.error("Error en GET /referidos:", e.message);
    res.status(500).json({ success: false, error: "No se pudo cargar el programa de referidos." });
  }
});

// CRON — evalúa todos los grupos con premios pendientes (1 vez por día alcanza).
app.get("/cron/referidos", requireAdminKey, async (req, res) => {
  try {
    const { data: pend, error } = await supabase.from("referidos")
      .select("referidor_slug, grupo_nro").is("premio_entregado_at", null);
    if (error) throw error;

    const claves = [...new Set((pend || []).map((r) => `${r.referidor_slug}|${r.grupo_nro}`))];
    const entregados = [];
    for (const k of claves) {
      const [ref, nro] = k.split("|");
      try {
        const r = await evaluarGrupoReferidos(ref, parseInt(nro));
        entregados.push(...r.entregados);
      } catch (e) {
        console.error(`Cron referidos: falló el grupo ${k}:`, e.message);
      }
    }
    res.json({ success: true, grupos_revisados: claves.length, premios_entregados: entregados });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
// CRON — Verificación de vencimientos
// ══════════════════════════════════════════════════════════════
app.get("/cron/check-vencimientos", requireAdminKey, async (req, res) => {
  try {
    const hoyISO = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" })).toISOString().split("T")[0];
    const { data: bajasPendientes, error: bajasError } = await supabase.from("plan_cancelaciones_programadas").select("usuario_id").lt("fecha_fin", hoyISO);
    if (bajasError) throw bajasError;
    const bajasAplicadas = [];
    for (const baja of bajasPendientes || []) {
      try {
        const { data: applied, error } = await supabase.rpc("finalizar_cancelacion_plan", { p_usuario_id: baja.usuario_id });
        if (error) throw error;
        if (applied) {
          bajasAplicadas.push(baja.usuario_id);
          const { data: cuenta } = await supabase.from("usuarios").select("slug").eq("id", baja.usuario_id).maybeSingle();
          if (cuenta?.slug) invalidateCache(cuenta.slug);
        }
      } catch (error) { console.error("No se pudo finalizar una baja programada:", error.message); }
    }

    const { data: vencidos, error } = await supabase.from("usuarios")
      .select("id, slug, premium_promo, plan").eq("activo", "true").neq("estado_suscripcion", "suspendido")
      .not("fecha_vencimiento", "is", null).lt("fecha_vencimiento", hoyISO);
    if (error) throw error;

    // REFERIDOS: quien tenía Básico solo por el mes de regalo vuelve al plan
    // gratis (igual que /renovacion/downgrade) en vez de quedar suspendido.
    // Las suscripciones mensuales vencidas se suspenden y pueden renovarse.
    const promoVencidos = (vencidos || []).filter((u) => u.premium_promo).map((u) => u.slug);
    if (promoVencidos.length > 0) {
      await supabase.from("usuarios").update({
        plan: "gratis", estado_suscripcion: "activo", fecha_vencimiento: null,
        metodo_pago: "total",
        premium_promo: false,
      }).in("slug", promoVencidos).eq("premium_promo",true).lt("fecha_vencimiento",hoyISO);
      promoVencidos.forEach((s) => invalidateCache(s));
    }

    const slugs = (vencidos || []).filter((u) => !u.premium_promo).map((u) => u.slug);
    if (slugs.length > 0) {
      await supabase.from("usuarios").update({ estado_suscripcion: "suspendido" }).in("slug", slugs).lt("fecha_vencimiento", hoyISO);
      slugs.forEach((s) => invalidateCache(s));
    }

    const { data: reactivables } = await supabase.from("usuarios")
      .select("id, slug").eq("activo", "true").eq("estado_suscripcion", "suspendido")
      .not("fecha_vencimiento", "is", null).gte("fecha_vencimiento", hoyISO);
    const slugsReactivar = (reactivables || []).map((u) => u.slug);
    if (slugsReactivar.length > 0) {
      await supabase.from("usuarios").update({ estado_suscripcion: "activo" }).in("slug", slugsReactivar);
      slugsReactivar.forEach((s) => invalidateCache(s));
    }

    const { data: porVencer } = await supabase.from("usuarios")
      .select("slug, fecha_vencimiento, plan").eq("activo", "true").eq("estado_suscripcion", "activo")
      .not("fecha_vencimiento", "is", null);

    const avisados = [];
    for (const u of (porVencer || [])) {
      const dias = diasHastaVencer(u.fecha_vencimiento);
      if (dias === 5 || dias === 1) {
        await crearNotificacion({
          slug: u.slug,
          tipo: "vencimiento",
          titulo: esPlanVip(u.plan) ? "Tu plan Premium está por vencer" : "Tu suscripción está por vencer",
          mensaje: esPlanVip(u.plan)
            ? (dias === 1 ? "Tu plan Premium vence mañana. Renová para mantener el acceso." : "Tu plan Premium vence en 5 días. Podés renovarlo desde el panel.")
            : dias === 1
              ? "Tu plan Básico vence mañana. Renová para no perder acceso al panel."
              : "Tu plan Básico vence en 5 días. Renová cuando quieras desde el panel.",
          data: { fecha_vencimiento: u.fecha_vencimiento, dias_restantes: dias },
        });
        avisados.push(u.slug);
      }
    }

    res.json({ success: true, fecha: hoyISO, bajas_programadas_aplicadas: bajasAplicadas.length, suspendidos: slugs, reactivados: slugsReactivar, avisados_vencimiento: avisados });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
// Recordatorios por email cuatro horas antes de los turnos confirmados.
// ══════════════════════════════════════════════════════════════
const remindersEnabled = process.env.RENDER === "true" && process.env.IS_PULL_REQUEST !== "true" && process.env.APP_ENV !== "staging" && !!process.env.RESEND_API_KEY;
const bookingReminders = createBookingReminders({ supabase, webUrl: WEB_URL, rescheduleUrl: armarReprogramarUrl, enabled: remindersEnabled });
app.get("/cron/recordatorios-turno", requireAdminKey, async (_req, res) => {
  try { res.json(await bookingReminders()); }
  catch {
    console.error("No se pudo ejecutar el recordatorio de turnos.");
    res.status(500).json({ success: false, error: "No se pudieron procesar los recordatorios." });
  }
});

// ══════════════════════════════════════════════════════════════
// WEB PUSH — endpoints para el panel (componente de Framer)
// ══════════════════════════════════════════════════════════════

// El panel pide la clave pública para poder suscribirse (PushManager.subscribe
// necesita la applicationServerKey en formato Uint8Array derivado de esto).
app.all("/push/ios-device", requireAuth, async (req, res) => {
  if (!["POST", "DELETE"].includes(req.method)) return res.sendStatus(405);
  const { slug, rol } = req.auth;
  if (!slug) return res.sendStatus(403);
  const token = req.body?.token;
  if (typeof token !== "string" || !/^(?:[a-f0-9]{2}){16,128}$/.test(token)) {
    return res.status(400).json({ success: false, error: "Registro iOS inválido." });
  }

  const equipoId = rol === "empleado" ? req.empleado.id : null;
  const table = supabase.from("ios_push_devices");
  const deletion = () => {
    const query = table.delete().eq("token", token).eq("slug", slug);
    return equipoId ? query.eq("equipo_id", equipoId) : query.is("equipo_id", null);
  };
  const { error } = await (req.method === "DELETE" ? deletion() : table.upsert({
    token, slug, equipo_id: equipoId, updated_at: new Date().toISOString(),
  }, { onConflict: "token" }));
  if (error) {
    console.error("Error guardando registro APNs:", error.message);
    return res.status(500).json({ success: false, error: "No se pudo actualizar el registro iOS." });
  }
  res.json({ success: true });
});

app.get("/push/vapid-public-key", (req, res) => {
  if (!VAPID_PUBLIC_KEY) return res.status(503).json({ success: false, error: "Web Push no configurado." });
  res.json({ success: true, publicKey: VAPID_PUBLIC_KEY });
});

// Guarda (o actualiza, si el mismo endpoint ya existía) la suscripción
// que devuelve PushManager.subscribe() en el navegador del dueño.
app.post("/push/subscribe", requireAuth, async (req, res) => {
  try {
    const slug = cleanSlug(req.body?.slug || req.auth?.slug || "");
    const { subscription } = req.body;
    if (!slug) return res.status(400).json({ success: false, error: "Falta el slug." });
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return res.status(400).json({ success: false, error: "Suscripción inválida." });
    }

    const { error } = await supabase.from("push_subscriptions").upsert([{
      slug,
      equipo_id: req.auth?.rol === "empleado" ? req.empleado.id : null,
      endpoint: subscription.endpoint,
      p256dh:   subscription.keys.p256dh,
      auth:     subscription.keys.auth,
    }], { onConflict: "endpoint" });
    if (error) throw error;

    res.json({ success: true });
  } catch (e) {
    console.error("Error en /push/subscribe:", e.message);
    res.status(500).json({ success: false, error: "No se pudo guardar la suscripción." });
  }
});

// El panel la llama cuando el usuario desactiva las notificaciones
// desde la UI (o antes de re-suscribirse, para limpiar duplicados).
app.delete("/push/subscribe", requireAuth, async (req, res) => {
  try {
    const { endpoint } = req.body;
    if (!endpoint) return res.status(400).json({ success: false, error: "Falta el endpoint." });
    let eliminar = supabase.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("slug", req.auth?.slug);
    eliminar = req.auth?.rol === "empleado"
      ? eliminar.eq("equipo_id", req.empleado.id)
      : eliminar.is("equipo_id", null);
    const { error } = await eliminar;
    if (error) throw error;
    res.json({ success: true });
  } catch (e) {
    console.error("Error en DELETE /push/subscribe:", e.message);
    res.status(500).json({ success: false, error: "No se pudo eliminar la suscripción." });
  }
});

registerPanelNotifications({ app, supabase, requireAuth, cleanSlug, tituloNotificacionLimpio });

// ══════════════════════════════════════════════════════════════
// CRON — Generar tips para negocios existentes
// ══════════════════════════════════════════════════════════════
app.get("/cron/generar-tips", requireAdminKey, async (req, res) => {
  try {
    const { data: negocios, error } = await supabase.from("usuarios")
      .select("slug").eq("activo", "true");
    if (error) throw error;

    for (const n of (negocios || [])) {
      await generarTips(n.slug);
    }
    res.json({ success: true, procesados: (negocios || []).length });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ══════════════════════════════════════════════════════════════
// 404 Y ERROR HANDLER
// ══════════════════════════════════════════════════════════════
app.use((req, res) => {
  // No reflejar query strings: pueden contener códigos temporales OAuth u
  // otros datos de un flujo de autenticación.
  res.status(404).json({ success: false, error: "Ruta no encontrada.", path: req.path });
});
app.use((err, req, res, _next) => {
  console.error("Error no manejado:", err.message);
  res.status(500).json({ success: false, error: "Error interno del servidor." });
});

// ══════════════════════════════════════════════════════════════
// ARRANQUE
// ══════════════════════════════════════════════════════════════
const PORT = process.env.PORT || 10000;
const whatsappOk = !!(WHATSAPP_TOKEN && WHATSAPP_PHONE_NUMBER_ID);
const webpushOk  = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
app.listen(PORT, () => {
  if (remindersEnabled) {
    console.info("Recordatorios de turnos por email programados cuatro horas antes del horario.");
    const runReminders = () => bookingReminders().then(result => {
      if (result.enviados || result.fallidos) console.info("Recordatorios de turno por email:", result);
    }).catch(() => console.error("No se pudieron procesar los recordatorios de turno por email."));
    setInterval(runReminders, 60_000).unref();
    void runReminders();
  }
  console.log(`
  ╔═══════════════════════════════════════════════╗
  ║   Turnits API v13.12                           ║
  ║   WhatsApp:  ${whatsappOk ? "✅ configurado" : "❌ sin configurar"}           ║
  ║   Web Push:  ${webpushOk  ? "✅ configurado" : "❌ sin configurar"}           ║
  ║   APNs:      ${apnsConfigured() ? "✅ configurado" : "❌ sin configurar"}           ║
  ║   Puerto: ${PORT}                              ║
  ╚═══════════════════════════════════════════════╝
  `);
  if (MP_TOKEN_ENC_KEY) {
    migrarTokensMpLegados().catch((e) => {
      console.error("❌ Falló la migración de tokens MP legados:", e?.message || "error");
    });
  } else {
    console.error("❌ MP_TOKEN_ENC_KEY no configurada: no se podrán guardar ni descifrar credenciales de Mercado Pago.");
  }
});

export default app;
