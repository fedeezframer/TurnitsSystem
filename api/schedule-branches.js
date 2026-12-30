const dias = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

export function sedesDelProfesional(miembro) {
  return miembro?.sucursales_ids?.length ? miembro.sucursales_ids : [miembro?.sucursal_id || "principal"];
}

export function sedeDelDia(miembro, fecha) {
  const sedeBase = miembro?.sucursal_id || "principal";
  if (!miembro?.puede_configurar_horarios || !fecha) return sedeBase;
  const dia = dias[new Date(fecha + "T12:00:00Z").getUTCDay()];
  const excepciones = Array.isArray(miembro.excepciones) ? miembro.excepciones : [];
  const excepcion = excepciones.find(exc => exc?.fecha === fecha && exc.type === "custom");
  const sede = excepcion?.sucursal_id ?? miembro.horarios?.[dia]?.sucursal_id;
  return sedesDelProfesional(miembro).includes(sede) ? sede : sedeBase;
}

export function filtrarEquipoDeSede(query, sede) {
  const anterior = sede === "principal" ? "sucursal_id.is.null" : "sucursal_id.eq." + sede;
  return query.or("sucursales_ids.cs.{" + sede + "},and(sucursales_ids.is.null," + anterior + ")");
}
