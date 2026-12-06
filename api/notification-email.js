import { sendAccountEmail } from "./account-email.js";

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const amount = value => money.format(Number(value));
const bookingDetails = data => [
  data.slug && `Agenda: ${data.slug}`,
  data.nombreCliente && `Cliente: ${data.nombreCliente}`,
  data.fechaHora && `Fecha y hora: ${data.fechaHora}`,
  data.servicio && `Servicio: ${data.servicio}`,
  data.profesional && `Profesional: ${data.profesional}`,
  data.precioTotal != null && `Total: ${amount(data.precioTotal)}`,
  data.montoOnline > 0 && `Pagado en línea: ${amount(data.montoOnline)}`,
  data.montoEsperado != null && `Importe esperado: ${amount(data.montoEsperado)}`,
  data.metodoPago && data.metodoPago !== "none" && `Medio de pago: ${data.metodoPago}`,
  data.tipoCobro && `Tipo de cobro: ${data.tipoCobro === "sena" ? "Seña" : data.tipoCobro}`,
  ...((Array.isArray(data.extras) ? data.extras : []).map(extra => `Adicional: ${extra.nombre} (${amount(extra.precio)})`)),
].filter(Boolean).join("\n");

const notifications = {
  turnoLiberado: d => ({
    to: d.emailCliente, subject: "Se liberó un turno",
    intro: `Hay un turno disponible el ${d.fecha} en ${d.businessName || d.slug}.`,
    action: "Ver disponibilidad", url: `https://turnits.com/${encodeURIComponent(d.slug)}`,
  }),
  newAppointmentEmail: d => ({
    to: d.adminEmail, subject: "Nueva reserva", intro: bookingDetails(d),
    action: "Ver agenda", url: d.panelUrl,
  }),
  newAppointmentEmailCliente: d => ({
    to: d.emailCliente, subject: "Tu turno está confirmado", intro: bookingDetails(d),
    action: "Gestionar mi turno", url: d.reprogramarUrl,
  }),
  turnoConflicto: d => ({
    to: d.adminEmail, subject: "Un pago requiere tu atención",
    intro: `${d.nombreCliente} pagó ${amount(d.monto)} por el turno de ${d.fechaHora}, pero el horario ya estaba ocupado. ID de pago: ${d.payment_id}.`,
    action: "Abrir panel", url: d.panelUrl,
  }),
  bienvenida: d => ({
    to: d.adminEmail, subject: "¡Te damos la bienvenida a Turnits!",
    intro: "Configurá tus servicios y horarios para empezar a recibir reservas.",
    expiry: d.dias_prueba ? `Tu prueba dura ${d.dias_prueba} días.` : "",
    action: "Abrir mi panel", url: d.panel_url,
  }),
  verificarCodigo: d => ({
    to: d.email, subject: "Verificá tu correo en Turnits", code: d.codigo,
    intro: "Ingresá este código para verificar tu correo.", section: "SEGURIDAD DE TU CUENTA",
    note: "No compartas este código.",
  }),
  turnoPendienteAprobacion: d => ({
    to: d.adminEmail, subject: "Tenés un turno pendiente de aprobación", intro: bookingDetails(d),
    action: "Revisar turno", url: d.panelUrl,
  }),
  reprogramacionSolicitada: d => ({
    to: d.adminEmail, subject: "Solicitud de reprogramación",
    intro: `Un cliente pidió mover su turno del ${d.fechaActual} al ${d.fechaPropuesta}.`,
    action: "Revisar solicitud", url: d.panelUrl,
  }),
  reprogramacionRechazada: d => ({
    to: d.emailCliente, subject: "Tu turno mantiene su horario",
    intro: `No se aprobó la reprogramación. Tu turno en ${d.slug} sigue confirmado para el ${d.fechaActual}.`,
  }),
  reprogramacionAprobada: d => ({
    to: d.emailCliente, subject: "Tu turno fue reprogramado",
    intro: `El nuevo horario de tu turno${d.servicio ? ` de ${d.servicio}` : ""} en ${d.slug} es el ${d.fechaNueva}.`,
  }),
  teamInvitation: d => ({
    to: d.email, subject: "Te invitaron a un equipo en Turnits",
    intro: `Te invitaron a integrar el equipo de ${d.businessName}. Creá tu contraseña para acceder al panel.`,
    action: "Crear contraseña", url: d.resetUrl,
  }),
  verificarEmail: d => ({
    to: d.email, subject: "Verificá tu correo en Turnits", intro: "Confirmá tu dirección de correo.",
    action: "Verificar correo", url: d.verificarUrl, section: "SEGURIDAD DE TU CUENTA",
  }),
  renovacionAprobada: d => ({
    to: d.adminEmail, subject: "Tu plan de Turnits está activo",
    intro: `El plan de la agenda ${d.slug} está activo hasta el ${d.nuevaFecha}.`,
  }),
};

export async function sendNotificationEmail(data) {
  const build = Object.hasOwn(notifications, data.action) && notifications[data.action];
  if (!build) throw new Error(`Unknown email notification: ${data.action}`);
  const message = build(data);
  if (!message.to) return;
  return sendAccountEmail({
    name: data.nombre || (message.to === data.emailCliente ? data.nombreCliente : undefined),
    section: "NOTIFICACIONES DE TURNITS",
    note: "",
    ...message,
  });
}
