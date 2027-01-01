import { createHash } from "node:crypto";

// Both Card Payment and webhook processing share a per-payment queue.
// The DB unique index remains authoritative across processes.
export function serializarPorClave() {
  const trabajos = new Map();
  return async (clave, tarea) => {
    const anterior = trabajos.get(clave) || Promise.resolve();
    let liberar;
    const bloqueo = new Promise(resolve => { liberar = resolve; });
    trabajos.set(clave, bloqueo);
    await anterior;
    try { return await tarea(); }
    finally {
      liberar();
      if (trabajos.get(clave) === bloqueo) trabajos.delete(clave);
    }
  };
}

// The initial payment lookup may run before the first request commits.
// If capacity is full, reread payment ID before reporting a real conflict.
export async function verificarCupoPago({ leerCupo, buscarPago, capacidad }) {
  const count = await leerCupo();
  if (!Number.isInteger(count) || count < 0) throw new Error("No se pudo comprobar el cupo.");
  if (count < capacidad) return "disponible";
  return await buscarPago() ? "duplicado" : "lleno";
}

export function tituloNotificacionLimpio(titulo) {
  if (typeof titulo !== "string") return titulo;
  return titulo.replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]/gu, "").replace(/\s{2,}/g, " ").trim();
}

// Stable UUID backed by notificaciones_pkey, to avoid repeat push and email
// when multiple workers see a genuine conflict for the same payment.
export function idAlertaSobreventa(slug, paymentId) {
  const hex = createHash("sha256").update(JSON.stringify(["sobreventa", slug, String(paymentId)])).digest("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-8${hex.slice(17,20)}-${hex.slice(20,32)}`;
}
