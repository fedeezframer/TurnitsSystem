import test from "node:test";
import assert from "node:assert/strict";
import { ocupacion } from "./analysis.js";

test("occupancy includes this Saturday, combines branches and excludes the following week", () => {
  const turno = { fecha: "2026-12-12", estado: "confirmado", duracion_reservada: 30 };
  const datos = {
    turnos: [
      { ...turno, hora: "17:00", sucursal_id: "principal-id" },
      { ...turno, hora: "17:30" },
      { ...turno, hora: "17:00", sucursal_id: "otra-sede" },
      { ...turno, hora: "17:30", sucursal_id: "otra-sede" },
      { ...turno, hora: "17:00", fecha: "2026-12-19" },
      { ...turno, hora: "17:00", fecha: "2026-12-05", estado: "cancelado" },
    ],
    negocio: { horarios: {}, duracion_turno: 30 },
    sucursales: [{ id: "principal-id", activo: true, es_principal: true }, { id: "otra-sede", activo: true }],
    equipo: [{ sucursal_id: "otra-sede", horarios: {}, excepciones: [] }],
    duraciones: new Map(),
    hasta: "2026-12-14",
    sumarDiasISO: (fecha, dias) => new Date(Date.parse(fecha) + dias * 86400000).toISOString().slice(0, 10),
    obtenerIntervalosDia: (_, __, fecha) => new Date(fecha).getUTCDay() === 6 ? [[1020, 1080]] : [],
  };
  const sabados = desde => ocupacion({ ...datos, desde }).find(franja => franja.hora === 17).dias[5];
  assert.deepEqual(sabados("2026-12-01"), { disponible: 240, ocupado: 120 });
  assert.deepEqual(sabados("2026-12-07"), { disponible: 120, ocupado: 120 });
  datos.equipo.push({ id: "p1" }, { id: "p2" });
  assert.deepEqual(sabados("2026-12-07"), { disponible: 180, ocupado: 120 });
});

test("the current month includes only booked dates beyond today", () => {
  const datos = {
    negocio: { horarios: {} }, sucursales: [], equipo: [], duraciones: new Map(),
    desde: "2026-12-01", hoy: "2026-12-11", hasta: "2027-01-01",
    sumarDiasISO: (fecha, dias) => new Date(Date.parse(fecha) + dias * 86400000).toISOString().slice(0, 10),
    obtenerIntervalosDia: (_, __, fecha) => [5, 6].includes(new Date(fecha).getUTCDay()) ? [[1020, 1080]] : [],
    turnos: [{ fecha: "2026-12-12", estado: "confirmado", hora: "17:10", duracion_reservada: 40 }],
  };
  const franja = ocupacion(datos).find(h => h.hora === 17);
  assert.deepEqual(franja.dias[4], { disponible: 120, ocupado: 0 });
  assert.deepEqual(franja.dias[5], { disponible: 120, ocupado: 40 });
  assert.equal(ocupacion({ ...datos, turnos: [] }).find(h => h.hora === 17).dias[5].disponible, 60);
});
