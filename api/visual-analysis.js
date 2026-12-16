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

export function ocupacion({ turnos, negocio, sucursales, equipo, duraciones, desde, hasta, hoy, minutosHoy = 1440,
  minutosTranscurridos, incluirPendientes = false, sumarDiasISO, obtenerIntervalosDia, configNegocioParaEquipo }) {
  const franjas = Array.from({ length: 24 }, (_, hora) => ({
    hora, dias: Array.from({ length: 7 }, () => ({ disponible: 0, ocupado: 0 })),
  }));
  const principal = sucursales.find(sede => sede.es_principal)?.id;
  const sedes = new Set(["principal"]);
  const diaria = [];
  for (const sede of sucursales) {
    if (!sede.es_principal && sede.activo) sedes.add(sede.id);
  }
  const porFecha = new Map();
  for (const turno of turnos) {
    if ((!visitasValidas.includes(turno.estado) && !(incluirPendientes && turno.estado === "pendiente")) || turno.ausente) continue;
    if (!porFecha.has(turno.fecha)) porFecha.set(turno.fecha, []);
    porFecha.get(turno.fecha).push(turno);
  }
  for (let fecha = desde; fecha < hasta; fecha = sumarDiasISO(fecha, 1)) {
    if (hoy && fecha > hoy && !porFecha.has(fecha)) continue;
    const dia = (new Date(fecha + "T12:00:00Z").getUTCDay() + 6) % 7;
    const ordenados = [...(porFecha.get(fecha) || [])].sort((a, b) => Number(Boolean(b.equipo_id)) - Number(Boolean(a.equipo_id)));
    const diaTotal = { fecha, disponible: 0, ocupado: 0 };
    if (minutosTranscurridos !== undefined) {
      diaTotal.libreRestante = 0;
      diaTotal.mayorHuecoRestante = 0;
    }
    for (const sede of sedes) {
      const agendas = equipo.filter(miembro => (miembro.sucursal_id === principal ? "principal" : miembro.sucursal_id || "principal") === sede).map(miembro => ({
        id: miembro.id, ...configNegocioParaEquipo(negocio, miembro),
      }));
      const turnosSede = ordenados.filter(t => (t.sucursal_id === principal ? "principal" : t.sucursal_id || "principal") === sede);
      if (!agendas.length && !turnosSede.length && (sede !== "principal" || equipo.some(miembro => (!miembro.sucursal_id || miembro.sucursal_id === principal)))) continue;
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
        let hueco = 0;
        for (let minuto = 0; minuto < limiteMinutos; minuto++) {
          const celda = franjas[Math.floor(minuto / 60)].dias[dia];
          celda.disponible += disponible[minuto];
          celda.ocupado += disponible[minuto] * ocupado[minuto];
          diaTotal.disponible += disponible[minuto];
          diaTotal.ocupado += disponible[minuto] * ocupado[minuto];
          if (minutosTranscurridos !== undefined && minuto >= minutosTranscurridos && disponible[minuto] && !ocupado[minuto]) {
            diaTotal.libreRestante++;
            diaTotal.mayorHuecoRestante = Math.max(diaTotal.mayorHuecoRestante, ++hueco);
          } else hueco = 0;
        }
      }
    }
    diaria.push(diaTotal);
  }
  return { franjas: franjas.filter(franja => franja.dias.some(celda => celda.disponible)), diaria };
}

export function registerVisualAnalysis({ app, supabase, requireAuth, cleanSlug, fechaArgentinaISO, sumarDiasISO,
  obtenerIntervalosDia, configNegocioParaEquipo, calcularDiasConMasTurnos, calcularServiciosMasPedidos, fechaISOValida }) {
  app.get("/admin/analisis/:slug/resumen", requireAuth, async (req, res) => {
    const slug = cleanSlug(req.params.slug);
    if (req.auth.rol === "empleado" || req.sucursalAdmin || req.auth.slug !== slug) return res.sendStatus(403);
    const hoy = fechaArgentinaISO();
    const soloHoy = req.query.periodo === "hoy";
    const mesActual = hoy.slice(0, 7);
    const mes = req.query.mes ?? mesActual;
    const desde = soloHoy ? hoy : typeof mes === "string" ? mes + "-01" : "";
    if (!fechaISOValida(desde) || mes > mesActual) {
      return res.status(400).json({ error: "Elegí un mes válido." });
    }
    const siguiente = soloHoy ? sumarDiasISO(hoy, 1) : sumarDiasISO(desde, 32).slice(0, 7) + "-01";
    const limite = siguiente <= hoy ? siguiente : sumarDiasISO(hoy, 1);
    const dias = [];
    for (let fecha = desde; fecha < limite; fecha = sumarDiasISO(fecha, 1)) dias.push(fecha);
    const horaLocal = new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(new Date());
    const minutosHoy = horaMin(horaLocal);

    try {
      const fechaReferencia = sumarDiasISO(hoy, -7);
      const [cuenta, servicios, turnos, historicas, sucursales, equipo, cobros, referencia] = await Promise.all([
        supabase.from("usuarios").select("horarios,excepciones,duracion_turno").eq("slug", slug).single(),
        leerPaginas(() => supabase.from("servicios").select("id,duracion").eq("slug", slug)),
        leerPaginas(() => supabase.from("turnos")
          .select("id,fecha,hora,estado,consumidor_id,telefono,email,servicio_id,servicio_nombre,duracion_reservada,sucursal_id,equipo_id" +
            (soloHoy ? ",nombre,apellido" : ""))
          .eq("slug", slug).gte("fecha", desde).lt("fecha", limite)),
        soloHoy ? [] : leerPaginas(() => supabase.from("turnos").select("id,fecha,hora,consumidor_id,telefono,email").eq("slug", slug)
          .in("estado", visitasValidas).lt("fecha", desde)),
        leerPaginas(() => supabase.from("sucursales").select("id,activo,es_principal").eq("slug", slug)),
        leerPaginas(() => supabase.from("equipo").select("id,sucursal_id,puede_configurar_horarios,horarios,excepciones")
          .eq("slug", slug).eq("activo", true)),
        soloHoy ? [] : leerPaginas(() => supabase.from("turnos").select("id,monto_pagado")
          .eq("slug", slug).eq("pago_estado", "aprobado")
          .gte("fecha_pago", desde + "T00:00:00-03:00").lt("fecha_pago", limite + "T00:00:00-03:00")),
        soloHoy ? supabase.from("turnos").select("id", { count: "exact", head: true })
          .eq("slug", slug).eq("fecha", fechaReferencia).in("estado", visitasValidas) : null,
      ]);
      if (cuenta.error) throw cuenta.error;
      const negocio = cuenta.data;
      const duraciones = new Map(servicios.map(servicio => [servicio.id, servicio.duracion]));
      const { franjas, diaria } = ocupacion({
        turnos, negocio, sucursales, equipo, duraciones, desde, hasta: limite,
        hoy, minutosHoy: soloHoy ? 1440 : minutosHoy, sumarDiasISO, obtenerIntervalosDia, configNegocioParaEquipo,
        minutosTranscurridos: soloHoy ? minutosHoy : undefined, incluirPendientes: soloHoy,
      });
      if (soloHoy) {
        const siguientes = turnos
          .filter(turno => ["confirmado", "pendiente"].includes(turno.estado) && horaMin(turno.hora) >= minutosHoy)
          .sort(compararTurnos)
          .map(turno => ({
            id: turno.id, hora: turno.hora.slice(0, 5), estado: turno.estado,
            cliente: [turno.nombre, turno.apellido].filter(Boolean).join(" "),
            servicio: turno.servicio_nombre,
            duracion: turno.duracion_reservada || duraciones.get(turno.servicio_id) || negocio.duracion_turno || 30,
          }));
        return res.json({
          ocupacionHoy: diaria[0],
          siguientes,
          carrera: referencia?.count == null ? null : {
            hoy: turnos.filter(turno => visitasValidas.includes(turno.estado)).length,
            anterior: referencia.count,
          },
        });
      }

      const registrados = turnos.filter(turno => turno.fecha < hoy || horaMin(turno.hora) <= minutosHoy);
      const visitas = registrados.filter(turno => turno.estado === "completado" || (
        turno.estado === "confirmado" && (turno.fecha < hoy ||
          horaMin(turno.hora) + (turno.duracion_reservada || duraciones.get(turno.servicio_id) || negocio.duracion_turno || 30) <= minutosHoy)
      ));
      res.json({
        mes, mesActual, desde, hasta: sumarDiasISO(limite, -1),
        cobrosRegistrados: cobros.reduce((total, turno) => total + Number(turno.monto_pagado || 0), 0),
        ocupacion: franjas,
        ocupacionDiaria: diaria,
        distribucionDias: calcularDiasConMasTurnos(registrados),
        clientes: fidelizacion(visitas, historicas, desde, dias, sumarDiasISO(siguiente, -1), sumarDiasISO),
        servicios: { ranking: calcularServiciosMasPedidos(visitas) },
        resultados: {
          completadas: visitas.length,
          canceladas: registrados.filter(turno => turno.estado === "cancelado").length,
          ausentes: registrados.filter(turno => turno.estado === "no_asistio").length,
          pendientes: registrados.filter(turno => turno.estado === "pendiente").length,
        },
      });
    } catch (error) {
      console.error("Error en análisis de staging:", error.message);
      res.status(500).json({ error: "No pudimos cargar el análisis." });
    }
  });
}
