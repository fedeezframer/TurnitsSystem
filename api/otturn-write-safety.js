import { createHash } from "node:crypto";
import { montoDelTurno } from "./booking-income.js";

export function manualBookingFingerprint(body, { slug, actor, equipoId, sucursalId, forzar }) {
  const sorted = value => {
    if (Array.isArray(value)) return value.map(sorted);
    if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])]));
    return value;
  };
  const payload = {
    slug, actor, equipo_id: equipoId || null, sucursal_id: sucursalId || null, forzar,
    nombre: typeof body.nombre === "string" ? body.nombre.trim() : "",
    apellido: typeof body.apellido === "string" ? body.apellido.trim().slice(0,80) : "",
    telefono: typeof body.telefono === "string" ? body.telefono.trim() : "",
    email: typeof body.email === "string" ? body.email.trim().toLowerCase() : "",
    fecha: body.fecha, hora: body.hora, servicio_id: body.servicio_id || null,
    duracion_minutos: body.duracion_minutos ?? null,
    extra_ids: Array.isArray(body.extra_ids) ? [...new Set(body.extra_ids)].sort() : body.extra_ids ?? [],
    extra_cantidades: body.extra_cantidades ?? {},
    tipo_pago_manual: body.tipo_pago_manual ?? null, medio_cobro: body.medio_cobro ?? null,
    sena_centavos: body.sena_centavos ?? null, precio_esperado: body.precio_esperado ?? null,
  };
  return createHash("sha256").update(JSON.stringify(sorted(payload))).digest("hex");
}

export function moveProposalArgs(input, slug, apply) {
  return {
    p_slug: slug, p_id: input.id, p_solicitud: input.solicitud_id,
    p_original_fecha: input.originalFecha, p_original_hora: input.originalHora,
    p_original_equipo: input.originalEquipo, p_original_sucursal: input.originalSucursal,
    p_original_estado: input.originalEstado, p_original_servicio: input.originalServicio, p_original_duracion: input.originalDuracion,
    p_fecha: input.fecha, p_hora: input.hora,
    p_aplicar: apply,
  };
}
export function moveProposalMatches(turno, input) {
  return turno.fecha === input.originalFecha && String(turno.hora).slice(0,5) === input.originalHora &&
    (turno.equipo_id ?? null) === input.originalEquipo && (turno.sucursal_id ?? null) === input.originalSucursal &&
    turno.estado === input.originalEstado && (turno.servicio_id ?? null) === input.originalServicio && (turno.duracion_reservada ?? null) === input.originalDuracion;
}

const SNAPSHOT_FIELDS = ["ausente","equipo_id","sucursal_id","precio_cobrado","monto_pagado","pago_estado","metodo_pago","ajuste_cobro","fecha_pago","duracion_reservada","servicio_id"];
const stableJSON = value => {
  if (Array.isArray(value)) return value.map(stableJSON);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stableJSON(value[k])]));
  return value;
};
const normalizeSnapshot = (key,value) => {
  if (key === "pago_estado") return value || "sin_pago";
  if (key === "metodo_pago") return value || "none";
  if (value == null) return ["precio_cobrado","monto_pagado"].includes(key) ? 0 : null;
  if (["precio_cobrado","monto_pagado","duracion_reservada"].includes(key))
    return typeof value === "number" || (typeof value === "string" && value.trim() !== "") ? Number(value) : NaN;
  if (key === "fecha_pago") return Date.parse(value);
  if (key === "ajuste_cobro") return JSON.stringify(stableJSON(value));
  return value;
};
export function bookingSnapshotMatches(turno, expected) {
  if (expected == null) return true;
  if (typeof expected !== "object" || Array.isArray(expected)) return false;
  if (expected.fecha !== turno.fecha || expected.hora !== String(turno.hora).slice(0,5) || expected.estado !== turno.estado) return false;
  if (Object.hasOwn(expected,"cobrado_centavos") && (!Number.isSafeInteger(expected.cobrado_centavos) || expected.cobrado_centavos !== montoDelTurno(turno))) return false;
  for (const key of SNAPSHOT_FIELDS) {
    if (Object.hasOwn(expected,key) && normalizeSnapshot(key,expected[key]) !== normalizeSnapshot(key,turno[key])) return false;
  }
  return true;
}
// Close the read-to-write gap even for same-time payment or assignment edits.
export function preserveBookingSnapshot(query, turno) {
  for (const key of ["estado","fecha","hora",...SNAPSHOT_FIELDS]) {
    if (turno[key] == null) query.is(key,null);
    else query.eq(key,key==="ajuste_cobro"?JSON.stringify(turno[key]):turno[key]);
  }
  return query;
}

export function isBookingCapacityConflict(error) {
  return error?.code === "P0001" && /(?:horario ya fue reservado|horario ya está ocupado|horario ya no está disponible)/i.test(error.message || "");
}
