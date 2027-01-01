// The existing manual-credit permission also enables attendance and local
// collection corrections on the employee's own appointments, not business cash.
export function empleadoLimitado(req) {
  return req.auth?.rol === "empleado" && !req.sucursalAdmin;
}

export function permisoGestionTurnosPropios(req) {
  return empleadoLimitado(req) && Boolean(req.empleado?.id) &&
    req.empleado.slug === req.auth.slug &&
    String(req.empleado.id) === String(req.auth.equipoId) &&
    req.empleado.puede_registrar_turnos_manuales === true;
}

// Narrow allowlist: do not grant access to Finanzas lists, cash closing,
// deposits, balance, or other administrative routes.
export function rutaGestionTurnoPropio(req) {
  if (!permisoGestionTurnosPropios(req) || req.method !== "PUT") return false;
  if (req.route?.path === "/admin/turnos/:slug/:id/asistencia") return true;
  return req.route?.path === "/finanzas/:slug/caja/:id" && req.body?.editar_estado === true;
}

export function limitarTurnoPropio(query, req) {
  if (!empleadoLimitado(req)) return query;
  if (!req.empleado?.id || req.empleado.slug !== req.auth.slug ||
      String(req.empleado.id) !== String(req.auth.equipoId)) {
    throw new Error("Perfil de empleado inválido.");
  }
  return query.eq("equipo_id", req.empleado.id);
}

export function preservarSucursalTurnoPropio(query, req, turno) {
  if (!empleadoLimitado(req)) return query;
  return turno.sucursal_id == null ? query.is("sucursal_id", null) : query.eq("sucursal_id", turno.sucursal_id);
}

// The pre-existing ability to accept/reject pending offline reservations
// remains independent. Only the expanded permission permits cancellation of
// confirmed/attended/absent appointments; attendance uses its own endpoint.
export function accionTurnoPropioPermitida(req, turno, cambios) {
  if (!empleadoLimitado(req)) return true;
  if (!turno || String(turno.equipo_id) !== String(req.empleado?.id) ||
      turno.slug !== req.auth.slug || cambios.notas !== undefined || cambios.equipo_id !== undefined) return false;
  if (turno.estado === "pendiente") {
    return ["confirmado", "cancelado"].includes(cambios.estado) &&
      ["transferencia", "efectivo"].includes(turno.metodo_pago) &&
      cambios.cobro_final === undefined;
  }
  return permisoGestionTurnosPropios(req) && cambios.estado === "cancelado" &&
    ["confirmado", "completado", "no_asistio"].includes(turno.estado);
}
