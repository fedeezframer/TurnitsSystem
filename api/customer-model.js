import { cobroFinanciero, esTurnoAtendido } from "./finance-model.js";

// All panels use the same identity (a consumer id, normalized email, or
// normalized Argentine/international telephone). Do not infer identity from
// a name: two walk-in customers can share that name.
export function clavesCliente(t) {
  const email = typeof t.email === "string" ? t.email.trim().toLowerCase() : "";
  const telefono = typeof t.telefono === "string" ? t.telefono.replace(/\D/g, "").replace(/^549(?=\d{10}$)|^54(?=\d{10}$)/, "") : "";
  return [t.consumidor_id && "id:" + t.consumidor_id, email && "email:" + email,
    telefono.length >= 7 && "tel:" + telefono].filter(Boolean);
}
const cronologico = (a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")) ||
  String(a.hora || "").localeCompare(String(b.hora || "")) || String(a.id || "").localeCompare(String(b.id || ""));

export function identificarTurnos(turnos) {
  const alias = new Map(), identificados = [];
  function raiz(clave) {
    while (alias.has(clave)) clave = alias.get(clave);
    return clave;
  }
  for (const turno of [...turnos].sort(cronologico)) {
    const claves = clavesCliente(turno);
    if (!claves.length) continue;
    const id = raiz(claves[0]);
    for (const clave of claves.slice(1)) {
      const otro = raiz(clave);
      if (otro !== id) alias.set(otro, id);
    }
    identificados.push({ turno, identificador: id });
  }
  return identificados.map(item => ({ ...item, identificador: raiz(item.identificador) }));
}

// A reservation can be booked without becoming a visit. A retained
// deposit is real revenue even if the customer did not attend.
export function resumenClientes(turnos, calcularCobro) {
  const agrupados = new Map();
  for (const { turno: fila, identificador } of identificarTurnos(turnos)) {
    const cliente = agrupados.get(identificador) || { identificador, visitas: [], turnos: 0, pendientes: 0, cobrado: 0,
      ultimaReserva: null, ultimoContacto: null, contactoCompleto: null, ultimaAtencion: null };
    const cobro = cobroFinanciero(fila, calcularCobro);
    cliente.cobrado += cobro.bruto;
    if (fila.estado === "pendiente") cliente.pendientes++;
    else if (fila.estado !== "cancelado") cliente.turnos++;
    // Chronological iteration yields the latest relevant row for the display.
    if (fila.estado !== "pendiente" && (fila.estado !== "cancelado" || cobro.bruto > 0)) {
      cliente.ultimaReserva = fila;
      if (fila.telefono || fila.email) cliente.ultimoContacto = fila;
      // Offer links must use contact information actually present on one
      // booking row; don't combine email and phone from different records.
      if (fila.telefono && fila.email) cliente.contactoCompleto = fila;
    }
    if (esTurnoAtendido(fila, cobro)) {
      cliente.visitas.push(fila);
      cliente.ultimaAtencion = fila;
    }
    agrupados.set(identificador, cliente);
  }
  return [...agrupados.values()];
}

export function clienteEmpleado(cliente) {
  const t = cliente.ultimaAtencion;
  const contacto = [...cliente.visitas].reverse().find(fila => fila.telefono || fila.email) || t;
  return {
    nombre: [t.nombre, t.apellido].filter(Boolean).join(" ") || "Cliente",
    telefono: contacto.telefono || null,
    email: contacto.email || null,
    ultimoTurno: t.fecha + "T" + String(t.hora || "").slice(0,5),
    cantidadTurnos: cliente.visitas.length,
    fecha: t.fecha,
    servicio: t.servicio_nombre || null,
  };
}
