import { sedeDelDia, sedesDelProfesional } from "./schedule-branches.js";
import { esTurnoAtendido, minutosReservados } from "./finance-model.js";
import { edadTurno, ERROR_PLAZO_TURNO, PLAZO_TURNO_MS } from "./turno-plazo.js";
import { camposAjusteTurno, compararCobroOriginal, resumenCobroTurno, camposIngreso, camposCobroConComisiones, centavos, crearCobroTurno } from "./booking-income.js";

const visitasValidas = ["confirmado", "completado"];
const horaMin = hora => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const compararTurnos = (a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora);

export async function leerPaginas(consulta) {
  const filas = [];
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await consulta().order("id").range(inicio, inicio + 499);
    if (error) throw error;
    filas.push(...data);
    if (data.length < 500) return filas;
  }
}

function clavesCliente(t) {
  const email = t.email?.trim().toLowerCase();
  const telefono = t.telefono?.replace(/\D/g, "").replace(/^549(?=\d{10}$)|^54(?=\d{10}$)/, "");
  return [
    t.consumidor_id && "id:" + t.consumidor_id,
    email && "email:" + email,
    telefono?.length >= 7 && "tel:" + telefono,
  ].filter(Boolean);
}

export function visitasIdentificadas(turnos) {
  const alias = new Map();
  function raiz(clave) {
    while (alias.has(clave)) clave = alias.get(clave);
    return clave;
  }
  const identificadas = [];
  for (const turno of [...turnos].sort(compararTurnos)) {
    const claves = clavesCliente(turno);
    if (!claves.length) continue;
    const identificador = raiz(claves[0]);
    for (const clave of claves.slice(1)) {
      const otro = raiz(clave);
      if (otro !== identificador) alias.set(otro, identificador);
    }
    identificadas.push({ fecha: turno.fecha, identificador });
  }
  return identificadas.map(visita => ({ ...visita, identificador: raiz(visita.identificador) }));
}

function fidelizacion(visitas, historicas, desde, dias, finMes, sumarDiasISO) {
  const identificadas = visitasIdentificadas([...historicas, ...visitas]);
  const primera = new Map();
  const periodo = new Set();
  const clientesPorDia = new Map();
  const semanaPorDia = new Map();
  const semanas = [];
  for (const fecha of dias) {
    clientesPorDia.set(fecha, new Set());
    const diaSemana = new Date(fecha + "T12:00:00Z").getUTCDay();
    if (semanas.length === 0 || diaSemana === 1) {
      const domingo = sumarDiasISO(fecha, (7 - diaSemana) % 7);
      semanas.push({ fecha, hasta: domingo < finMes ? domingo : finMes, clientes: new Set() });
    }
    semanaPorDia.set(fecha, semanas.at(-1));
  }
  for (const visita of identificadas) {
    const id = visita.identificador;
    if (!primera.has(id)) primera.set(id, visita.fecha);
    if (visita.fecha >= desde) periodo.add(id);
    clientesPorDia.get(visita.fecha)?.add(id);
    semanaPorDia.get(visita.fecha)?.clientes.add(id);
  }
  const resumen = (clientes, comienza) => {
    let nuevos = 0;
    for (const id of clientes) if (primera.get(id) >= comienza) nuevos++;
    return { nuevos, recurrentes: clientes.size - nuevos };
  };
  return {
    ...resumen(periodo, desde),
    sinIdentificar: visitas.filter(t => t.fecha >= desde && !clavesCliente(t).length).length,
    evolucionDiaria: dias.map(fecha => ({ fecha, ...resumen(clientesPorDia.get(fecha), desde) })),
    evolucion: semanas.map(({ fecha, hasta, clientes }) => ({ fecha, hasta, ...resumen(clientes, desde) })),
  };
}

export function ocupacion({ turnos, negocio, sucursales, equipo, duraciones, desde, hasta, hoy, minutosHoy = 1440, sumarDiasISO, obtenerIntervalosDia }) {
  const franjas = Array.from({ length: 24 }, (_, hora) => ({
    hora, dias: Array.from({ length: 7 }, () => ({ disponible: 0, ocupado: 0 })),
  }));
  const principal = sucursales.find(sede => sede.es_principal)?.id;
  const sedes = new Map([["principal", []]]);
  for (const sede of sucursales) {
    if (!sede.es_principal && sede.activo) sedes.set(sede.id, []);
  }
  const porFecha = new Map();
  for (const turno of turnos) {
    if (!visitasValidas.includes(turno.estado) || turno.ausente) continue;
    if (!porFecha.has(turno.fecha)) porFecha.set(turno.fecha, []);
    porFecha.get(turno.fecha).push(turno);
  }
  for (let fecha = desde; fecha < hasta; fecha = sumarDiasISO(fecha, 1)) {
    if (hoy && fecha > hoy && !porFecha.has(fecha)) continue;
    const dia = (new Date(fecha + "T12:00:00Z").getUTCDay() + 6) % 7;
    const ordenados = [...(porFecha.get(fecha) || [])].sort((a, b) => Number(Boolean(b.equipo_id)) - Number(Boolean(a.equipo_id)));
    for (const [sede] of sedes) {
      const agendas = equipo.filter(miembro => sedeDelDia(miembro, fecha) === sede).map(miembro => ({
        id: miembro.id, horarios: miembro.horarios ?? negocio.horarios, excepciones: miembro.excepciones ?? negocio.excepciones,
      }));
      const turnosSede = ordenados.filter(t => (t.sucursal_id === principal ? "principal" : t.sucursal_id || "principal") === sede);
      if (!agendas.length && !turnosSede.length && (sede !== "principal" || equipo.some(miembro => sedesDelProfesional(miembro).includes("principal")))) continue;
      const carriles = (agendas.length ? agendas : [negocio]).map(agenda => {
        const disponible = new Uint8Array(1440);
        for (const [inicio, fin] of obtenerIntervalosDia(agenda.horarios, agenda.excepciones, fecha) || []) {
          disponible.fill(1, inicio, fin);
        }
        return { id: agenda.id, disponible, ocupado: new Uint8Array(1440) };
      });
      for (const turno of turnosSede) {
        const inicio = horaMin(turno.hora);
        const duracion = turno.duracion_reservada || duraciones.get(turno.servicio_id) || negocio.duracion_turno || 30;
        const fin = Math.min(1440, inicio + duracion);
        const carril = carriles.find(c => c.id && c.id === turno.equipo_id) ||
          carriles.find(c => c.disponible.subarray(inicio, fin).some(Boolean) && !c.ocupado.subarray(inicio, fin).some(Boolean));
        carril?.ocupado.fill(1, inicio, fin);
      }
      for (const { disponible, ocupado } of carriles) {
        const limiteMinutos = fecha === hoy ? minutosHoy : 1440;
        for (let minuto = 0; minuto < limiteMinutos; minuto++) {
          const celda = franjas[Math.floor(minuto / 60)].dias[dia];
          celda.disponible += disponible[minuto];
          celda.ocupado += disponible[minuto] * ocupado[minuto];
        }
      }
    }
  }
  return franjas.filter(franja => franja.dias.some(celda => celda.disponible));
}

function rendimiento(turnos, servicios, negocio) {
  const catalogo = new Map(servicios.map(servicio => [servicio.id, servicio]));
  const cobro = crearCobroTurno(servicios, negocio.duracion_turno);
  const margenes = new Map();
  for (const turno of turnos) {
    const servicio = catalogo.get(turno.servicio_id);
    if (servicio?.costo_por_turno == null) continue;
    const { neto, faltaComisionMp } = cobro(turno);
    if (!margenes.has(servicio.id)) margenes.set(servicio.id, { nombre: servicio.nombre, margen: 0, incompleto: false });
    const margen = margenes.get(servicio.id);
    margen.incompleto ||= faltaComisionMp;
    margen.margen += neto - centavos(servicio.costo_por_turno);
    margen.minutos = (margen.minutos || 0) + minutosReservados(turno, servicio.duracion, negocio.duracion_turno || 30);
  }
  const mejor = [...margenes.values()].filter(s => !s.incompleto)
    .sort((a, b) => b.margen - a.margen || a.nombre.localeCompare(b.nombre))[0];
  const porHora = [...margenes.values()].filter(s => !s.incompleto && s.minutos > 0)
    .map(s => ({ nombre: s.nombre, margen: Math.round(s.margen * 60 / s.minutos) }))
    .sort((a, b) => b.margen - a.margen || a.nombre.localeCompare(b.nombre))[0];
  return { mejor: mejor || null, porHora: porHora || null,
    conCostos: turnos.filter(t => catalogo.get(t.servicio_id)?.costo_por_turno != null).length, turnos: turnos.length };
}

export function registerAnalysis({ app, supabase, ajusteCompletarTurno, ajusteAnularTurno, sincronizarCobroAutomatico = async () => {}, requireAuth, cleanSlug, fechaArgentinaISO, sumarDiasISO,
  obtenerIntervalosDia, calcularServiciosMasPedidos, esFechaAgenda, UUID_REGEX, invalidateCache }) {
  const titular = (req, res, next) => req.auth.rol === "empleado" ? res.sendStatus(403) : next();
  const estados = ["confirmado", "completado", "cancelado", "pendiente", "no_asistio"];
  const nombre = t => [t.nombre, t.apellido].filter(Boolean).join(" ") || "Cliente";
  const servicioQuery = slug => supabase.from("servicios").select("id,nombre,duracion,analisis_costos_servicio(costo)").eq("slug", slug);

  app.get("/admin/analisis/:slug/resumen", requireAuth, titular, async (req, res) => {
    const slug = cleanSlug(req.params.slug);
    const hoy = fechaArgentinaISO();
    const mesActual = hoy.slice(0, 7);
    const mesSeleccionado = req.query.mes ?? mesActual;
    const desde = typeof mesSeleccionado === "string" ? mesSeleccionado + "-01" : "";
    if (!esFechaAgenda(desde) || mesSeleccionado > mesActual) {
      return res.status(400).json({ error: "Elegí un mes válido." });
    }
    const siguiente = sumarDiasISO(desde, 32).slice(0, 7) + "-01";
    const limite = siguiente <= hoy ? siguiente : sumarDiasISO(hoy, 1);
    const ahora = Date.now();
    const dias = [];
    for (let fecha = desde; fecha < limite; fecha = sumarDiasISO(fecha, 1)) dias.push(fecha);
    try {
      await sincronizarCobroAutomatico(req, slug);
      const [cuenta, listaServicios, turnos, historicas, sucursales, equipo] = await Promise.all([
        supabase.from("usuarios").select("horarios,excepciones,duracion_turno").eq("slug", slug).single(),
        leerPaginas(() => servicioQuery(slug)),
        leerPaginas(() => supabase.from("turnos").select("id,estado,consumidor_id,telefono,email,servicio_nombre,sucursal_id,equipo_id," + camposIngreso + "," + camposCobroConComisiones)
          .eq("slug", slug).in("estado", estados).gte("fecha", desde).lt("fecha", siguiente)),
        leerPaginas(() => supabase.from("turnos").select("id,fecha,hora,consumidor_id,telefono,email").eq("slug", slug)
          .in("estado", visitasValidas).eq("ausente", false).lt("fecha", desde)),
        leerPaginas(() => supabase.from("sucursales").select("id,activo,es_principal").eq("slug", slug)),
        leerPaginas(() => supabase.from("equipo").select("id,sucursal_id,sucursales_ids,puede_configurar_horarios,horarios,excepciones").eq("slug", slug).eq("activo", true)),
      ]);
      if (cuenta.error) throw cuenta.error;
      const negocio = cuenta.data;
      const servicios = listaServicios.map(({ analisis_costos_servicio, ...s }) => ({ ...s, costo_por_turno: analisis_costos_servicio?.costo ?? null }));
      const recientes = turnos.filter(t => t.fecha >= desde && (t.fecha < hoy || edadTurno(t.fecha, t.hora, ahora) >= 0));
      const calcularCobro = crearCobroTurno(servicios, negocio.duracion_turno || 30, ahora);
      const visitas = recientes.filter(t => esTurnoAtendido(t, calcularCobro(t)));
      const idsAtendidos = new Set(visitas.map(t => t.id));
      const resultados = { completadas: 0, canceladas: 0, ausentes: 0, pendientes: 0 };
      for (const t of recientes) {
        if (t.estado === "cancelado") resultados.canceladas++;
        else if (t.estado === "pendiente") resultados.pendientes++;
        else if (t.ausente || t.estado === "no_asistio") resultados.ausentes++;
        else if (idsAtendidos.has(t.id)) resultados.completadas++;
      }
      const duraciones = new Map(servicios.map(s => [s.id, s.duracion]));
      const horaLocal = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ahora);
      const datosOcupacion = { turnos, negocio, sucursales, equipo, duraciones, hasta: limite, hoy, minutosHoy: horaMin(horaLocal), sumarDiasISO, obtenerIntervalosDia };
      res.json({
        mes: mesSeleccionado, mesActual, desde, hasta: sumarDiasISO(limite, -1),
        ocupacion: ocupacion({ ...datosOcupacion, desde }),
        clientes: fidelizacion(visitas, historicas, desde, dias, sumarDiasISO(siguiente, -1), sumarDiasISO),
        servicios: {
          ranking: calcularServiciosMasPedidos(visitas),
          ...rendimiento(visitas, servicios, negocio),
        },
        catalogo: servicios.map(({ id, nombre, costo_por_turno }) => ({ id, nombre, costo: costo_por_turno })).sort((a,b) => a.nombre.localeCompare(b.nombre)),
        resultados,
      });
    } catch (error) {
      console.error("Error en análisis de reservas:", error.message);
      res.status(500).json({ error: "No pudimos cargar el análisis." });
    }
  });

  app.get("/admin/analisis/:slug/asistencia", requireAuth, titular, async (req, res) => {
    const { fecha } = req.query;
    if (!esFechaAgenda(fecha) || fecha > fechaArgentinaISO()) return res.status(400).json({ error: "Elegí hoy o un día anterior." });
    const slug = cleanSlug(req.params.slug);
    try {
      await sincronizarCobroAutomatico(req, slug);
      const filas = await leerPaginas(() => supabase.from("turnos").select("id,nombre,apellido,servicio_nombre,estado,porcentaje_sena,tipo_cobro," + camposIngreso + ",monto_pagado,pago_estado,metodo_pago")
        .eq("slug", slug).eq("fecha", fecha).in("estado", [...visitasValidas, "no_asistio"]));
      res.json({ turnos: filas.sort((a,b) => a.hora.localeCompare(b.hora))
        .map(t => ({ id: t.id, nombre: nombre(t), fecha: t.fecha, hora: t.hora.slice(0, 5), servicio: t.servicio_nombre,
          ausente: Boolean(t.ausente || t.estado === "no_asistio"), estado: t.estado, precio_cobrado: t.precio_cobrado, monto_pagado: t.monto_pagado,
          metodo_pago: t.metodo_pago, pago_estado: t.pago_estado, porcentaje_sena: t.porcentaje_sena, tipo_cobro: t.tipo_cobro, ...resumenCobroTurno(t) })) });
    } catch (error) {
      res.status(500).json({ error: "No pudimos cargar los turnos de ese día." });
    }
  });

  app.put("/admin/analisis/:slug/asistencia/:id", requireAuth, titular, async (req, res) => {
    const { id } = req.params;
    const { ausente, completado, cobro_final } = req.body || {};
    if (!UUID_REGEX.test(id) || typeof ausente !== "boolean") return res.sendStatus(400);
    const slug = cleanSlug(req.params.slug);
    const { data: turno, error: consultaError } = await supabase.from("turnos")
      .select("fecha,hora,estado,ausente,sucursal_id,porcentaje_sena,duracion_reservada," + camposAjusteTurno)
      .eq("slug", slug).eq("id", id).in("estado", [...visitasValidas, "no_asistio"]).maybeSingle();
    if (consultaError) return res.status(500).json({ error: "No pudimos consultar el turno." });
    if (!turno) return res.status(404).json({ error: "No encontramos un turno con asistencia editable." });
    const expected = req.body.turnoEsperado;
    if (expected && (expected.fecha !== turno.fecha || expected.hora !== turno.hora.slice(0, 5) || expected.estado !== turno.estado))
      return res.status(409).json({ success: false, error: "El turno cambió. Volvé a buscarlo antes de confirmar." });
    const edad = edadTurno(turno.fecha, turno.hora);
    if (!Number.isFinite(edad) || edad < 0) return res.status(409).json({ error: "El turno todavía no empezó." });
    if (edad >= PLAZO_TURNO_MS) return res.status(409).json({ error: ERROR_PLAZO_TURNO });
    if (ausente && Number(turno.precio_cobrado) > 0 && cobro_final === undefined)
      return res.status(400).json({ error: "Indicá cuánto se cobró antes de marcar la ausencia." });
    const estado = ausente ? "no_asistio" : completado === true ? "completado" : "confirmado";
    const cambiaEstado = estado === "completado" && (turno.ausente || turno.estado !== estado);
    const cambios = { ausente, estado };
    if (cobro_final !== undefined) {
      if (!ausente) return res.status(400).json({ error: "El ajuste corresponde a una ausencia." });
      try {
        const resultado = await ajusteAnularTurno(turno, slug, cobro_final);
        if (resultado.error) return res.status(resultado.status).json({ error: resultado.error });
        cambios.ajuste_cobro = resultado.ajuste;
      } catch { return res.status(500).json({ error: "No pudimos preparar el ajuste del cobro." }); }
    } else if (cambiaEstado) {
      try {
        const ajuste = await ajusteCompletarTurno(turno, slug);
        if (ajuste) cambios.ajuste_cobro = ajuste;
      } catch {
        return res.status(500).json({ error: "No pudimos preparar el ajuste del cobro." });
      }
    }
    const actualizar = supabase.from("turnos").update(cambios).eq("slug", slug)
      .eq("id", id).eq("fecha", turno.fecha).eq("hora", turno.hora).eq("estado", turno.estado);
    if (turno.ausente == null) actualizar.is("ausente", null);
    else actualizar.eq("ausente", turno.ausente);
    if (cambios.ajuste_cobro) compararCobroOriginal(actualizar, turno);
    const { data, error } = await actualizar.select("fecha,hora,estado,ausente,duracion_reservada," + camposAjusteTurno).maybeSingle();
    if (error) return res.status(500).json({ error: "No pudimos registrar la asistencia." });
    if (!data) return res.status(409).json({ error: "El turno cambió. Actualizá la agenda y volvé a intentar." });
    invalidateCache(slug);
    res.json({ success: true, cobro: resumenCobroTurno(data) });
  });

  app.get("/admin/servicios/:slug/:id/costo", requireAuth, titular, async (req, res) => {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) return res.sendStatus(400);
    const { data, error } = await servicioQuery(cleanSlug(req.params.slug)).eq("id", id).maybeSingle();
    if (error) return res.status(500).json({ error: "No pudimos consultar el costo." });
    if (!data) return res.sendStatus(404);
    res.json({ costo: data.analisis_costos_servicio?.costo ?? null });
  });

  app.put(["/admin/servicios/:slug/:id/costo", "/admin/analisis/:slug/costos/:id"], requireAuth, titular, async (req, res) => {
    const { id } = req.params;
    const { costo } = req.body || {};
    if (!UUID_REGEX.test(id) || (costo !== null && (typeof costo !== "number" || !Number.isFinite(costo) || costo < 0 || costo >= 1e10))) {
      return res.status(400).json({ error: "Ingresá un costo válido." });
    }
    const { data, error: servicioError } = await supabase.from("servicios").select("id")
      .eq("slug", cleanSlug(req.params.slug)).eq("id", id).maybeSingle();
    if (servicioError) return res.status(500).json({ error: "No pudimos consultar el servicio." });
    if (!data) return res.sendStatus(404);
    const { error } = await supabase.from("analisis_costos_servicio").upsert({ servicio_id: id, costo });
    if (error) return res.status(500).json({ error: "No pudimos guardar el costo." });
    res.json({ success: true });
  });
}
