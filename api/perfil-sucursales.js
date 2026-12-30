import { publicLinkPages } from "./public-link-pages.js";
import crypto from "node:crypto";
import { filtrarEquipoDeSede, sedeDelDia, sedesDelProfesional } from "./schedule-branches.js";
import {
  SOCIAL_LINKS,
  normalizarEnlaceRed,
} from "../web/src/shared/socials.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const faltaSchemaSucursales = (e) =>
  ["42P01", "42703", "PGRST204", "PGRST205", "PGRST202", "42883"].includes(
    e?.code,
  );
export function validarPerfil(body) {
  const limits = {
    nombre: 100,
    descripcion: 1500,
    categoria: 80,
    direccion: 200,
    ciudad: 100,
    provincia: 100,
    telefono_publico: 30,
    instagram: 250,
    sitio_web: 300,
  };
  const data = {};
  for (const [key, max] of Object.entries(limits)) {
    if (typeof body[key] !== "string" || body[key].trim().length > max)
      throw new Error("Revisá los campos del perfil.");
    data[key] = body[key].trim();
  }
  if (!data.nombre) throw new Error("Escribí el nombre del negocio.");
  if (
    data.telefono_publico &&
    !/^[+\d\s()\-]{5,30}$/.test(data.telefono_publico)
  )
    throw new Error("Revisá el teléfono público.");
  data.instagram = normalizarEnlaceRed("instagram", data.instagram);
  if (data.instagram.length > 250)
    throw new Error("Revisá el enlace de Instagram.");
  if (body.redes_sociales !== undefined) {
    if (
      !body.redes_sociales ||
      typeof body.redes_sociales !== "object" ||
      Array.isArray(body.redes_sociales) ||
      Object.keys(body.redes_sociales).some(
        (key) =>
          !SOCIAL_LINKS.some((red) => red.key === key && key !== "instagram"),
      )
    )
      throw new Error("Revisá los enlaces de redes sociales.");
    data.redes_sociales = Object.fromEntries(
      Object.entries(body.redes_sociales)
        .map(([key, value]) => [key, normalizarEnlaceRed(key, value)])
        .filter(([, value]) => value),
    );
  }
  if (data.sitio_web) {
    const u = new URL(data.sitio_web);
    if (u.protocol !== "https:" || u.username || u.password)
      throw new Error("El sitio web debe comenzar con https://.");
  }
  if (typeof body.publicado !== "boolean" || !Array.isArray(body.fotos))
    throw new Error("Revisá la publicación y las fotos.");
  data.publicado = body.publicado;
  data.fotos = [...new Set(body.fotos)];
  if (body.publicaciones !== undefined) {
    if (!body.publicaciones || typeof body.publicaciones !== "object" || Array.isArray(body.publicaciones))
      throw new Error("Revisá las publicaciones.");
    data.publicaciones = {};
    for (const [url, post] of Object.entries(body.publicaciones)) {
      if (!data.fotos.includes(url) || !post || typeof post !== "object" || Array.isArray(post) ||
          typeof post.descripcion !== "string" || post.descripcion.length > 1500 ||
          typeof post.servicio_id !== "string" || (post.servicio_id && !UUID.test(post.servicio_id)) ||
          typeof post.servicio_nombre !== "string" || post.servicio_nombre.length > 120 ||
          ![post.encuadre_x ?? 50, post.encuadre_y ?? 50].every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100) ||
          typeof (post.zoom ?? 1) !== "number" || !Number.isFinite(post.zoom ?? 1) || (post.zoom ?? 1) < 1 || (post.zoom ?? 1) > 2)
        throw new Error("Revisá las publicaciones.");
      data.publicaciones[url] = {
        descripcion: post.descripcion.trim(),
        servicio_id: post.servicio_id,
        servicio_nombre: post.servicio_nombre.trim(),
        encuadre_x: post.encuadre_x ?? 50,
        encuadre_y: post.encuadre_y ?? 50,
        zoom: post.zoom ?? 1,
      };
    }
  }
  for (const key of ["foto_perfil_url", "banner_url"]) {
    if (!Object.hasOwn(body, key)) continue;
    if (typeof body[key] !== "string") throw new Error("Imagen inválida.");
    data[key] = body[key].trim();
  }
  for (const photo of [
    ...data.fotos,
    data.foto_perfil_url,
    data.banner_url,
  ].filter((p) => p !== undefined && p !== "")) {
    if (typeof photo !== "string") throw new Error("Foto inválida.");
    const u = new URL(photo);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      photo.length > 1200
    )
      throw new Error("Foto inválida.");
  }
  return data;
}
export function crearSucursales({
  app,
  supabase,
  requireAuth,
  cleanSlug,
  isActivo,
  invalidateCache,
  multer,
}) {
  const asyncRoute = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      const schema = faltaSchemaSucursales(e);
      res.status(schema ? 409 : e.status || 500).json({
        success: false,
        codigo: schema ? "instalar_perfil_sucursales" : undefined,
        error: schema
          ? /publicaciones/i.test(`${e.message || ""} ${e.details || ""}`)
            ? "Falta aplicar la actualización de Publicaciones en la base de datos."
            : "Falta instalar la actualización de Perfil y Sucursales en la base de datos."
          : e.publicMessage ||
            "No se pudo completar el cambio. Volvé a intentarlo.",
      });
    }
  };
  const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), { status, publicMessage: message });
  };
  const premium = (user) =>
    user?.plan === "premium" &&
    isActivo(user.activo) &&
    user.estado_suscripcion !== "suspendido" &&
    (!user.fecha_vencimiento || new Date(user.fecha_vencimiento) > new Date());
  const negocio = async (slug) => {
    const { data, error } = await supabase
      .from("usuarios")
      .select(
        "slug,business_name,logo_url,plan,tema,activo,estado_suscripcion,fecha_vencimiento",
      )
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;
    if (!data) fail("Negocio no encontrado.", 404);
    return data;
  };
  const leerPerfil = async (slug, publico = false) => {
    const campos = publico
      ? "nombre,descripcion,categoria,direccion,ciudad,provincia,telefono_publico,instagram,sitio_web,fotos,publicaciones"
      : "*";
    const consultar = (columnas) => {
      let q = supabase
        .from("negocio_perfiles")
        .select(columnas)
        .eq("slug", slug);
      if (publico) q = q.eq("publicado", true);
      return q.maybeSingle();
    };
    let result = await consultar(
        campos + ",redes_sociales,foto_perfil_url,banner_url,titulos_fotos",
      ),
      redes_habilitadas = true,
      imagenes_habilitadas = true;
    if (result.error && faltaSchemaSucursales(result.error)) {
      result = await consultar(campos + ",redes_sociales,foto_perfil_url,banner_url");
    }
    if (result.error && faltaSchemaSucursales(result.error)) {
      imagenes_habilitadas = false;
      result = await consultar(campos + ",redes_sociales");
    }
    if (result.error && faltaSchemaSucursales(result.error)) {
      redes_habilitadas = false;
      result = await consultar(campos);
    }
    return { ...result, redes_habilitadas, imagenes_habilitadas };
  };
  app.get("/public-link/:kind/:slug", publicLinkPages({
    async loadPublicBusiness(slug, kind) {
      const user = await negocio(slug);
      if (!isActivo(user.activo)) return null;
      const { data: profile, error } = await leerPerfil(slug, true);
      if (error && !faltaSchemaSucursales(error)) throw error;
      if (!profile && kind === "perfil") return null;
      return { profile, businessName: user.business_name };
    },
  }));

  const rows = async (slug) => {
    let [{ data: sucursales, error }, { data: equipo, error: ee }] =
      await Promise.all([
        supabase
          .from("sucursales")
          .select(
            "id,nombre,direccion,activo,admin_equipo_id,created_at,es_principal,latitud,longitud",
          )
          .eq("slug", slug)
          .order("created_at"),
        supabase
          .from("equipo")
          .select(
            "id,nombre,apellido,foto_url,color,activo,es_dueño,sucursal_id,sucursales_ids,login_email,login_activado",
          )
          .eq("slug", slug)
          .order("created_at"),
      ]);
    let mapa_habilitado = !error;
    if (error && faltaSchemaSucursales(error)) {
      const legacy = await supabase
        .from("sucursales")
        .select("id,nombre,direccion,activo,admin_equipo_id,created_at")
        .eq("slug", slug)
        .order("created_at");
      sucursales = legacy.data;
      error = legacy.error;
      mapa_habilitado = false;
    }
    if (error || ee) throw error || ee;
    const principal = (sucursales || []).find((s) => s.es_principal);
    return {
      sucursales: (sucursales || []).filter((s) => !s.es_principal),
      equipo: equipo || [],
      mapa_habilitado,
      principal: principal
        ? { ...principal, registro_id: principal.id, id: "principal" }
        : {
            id: "principal",
            nombre: "Sede principal",
            direccion: "",
            activo: true,
            admin_equipo_id: null,
            latitud: null,
            longitud: null,
          },
    };
  };
  async function contarReservasPorSede(slug, data) {
    const fotos = await supabase.from("sucursales").select("id,foto_archivo").eq("slug", slug);
    if (fotos.error && !faltaSchemaSucursales(fotos.error)) throw fotos.error;
    data.fotos_habilitadas = !fotos.error && data.mapa_habilitado;
    const porSede = new Map((fotos.data || []).map(f => [f.id, f.foto_archivo]));
    // El turno conserva la sede que tenía al agendarse aunque se mueva al profesional.
    await Promise.all([data.principal, ...data.sucursales].map(async sede => {
      const query = supabase.from("turnos").select("id", { count: "exact", head: true }).eq("slug", slug);
      const { count, error } = sede.id === "principal" ? await query.is("sucursal_id", null) : await query.eq("sucursal_id", sede.id);
      if (error) throw error;
      sede.reservas = count;
      const archivo = porSede.get(sede.registro_id || sede.id);
      sede.foto_url = archivo ? supabase.storage.from("logos").getPublicUrl(slug + "/perfil/" + archivo).data.publicUrl : null;
    }));
    return data;
  }
  const owner = (req, res, next) =>
    req.empleado
      ? res.status(403).json({
          success: false,
          error: "Sólo el dueño general puede modificar esta configuración.",
        })
      : next();
  const resolverAdmin = async (req) => {
    if (!req.empleado) return null;
    const slug = cleanSlug(req.params.slug || req.auth.slug),
      user = await negocio(slug);
    if (!premium(user)) return null;
    const { data, error } = await supabase
      .from("sucursales")
      .select("*")
      .eq("slug", slug)
      .eq("admin_equipo_id", req.empleado.id)
      .eq("activo", true)
      .maybeSingle();
    if (error) {
      if (faltaSchemaSucursales(error)) return null;
      throw error;
    }
    if (data && (req.empleado.sucursal_id || null) !== (data.es_principal ? null : data.id)) return null;
    return data?.es_principal
      ? { ...data, registro_id: data.id, id: "principal" }
      : data;
  };
  const idEquipoSede = (sucursal) =>
    sucursal.id === "principal" ? null : sucursal.id;
  const scopeSede = (query, sucursal) =>
    sucursal.id === "principal"
      ? query.is("sucursal_id", null)
      : query.eq("sucursal_id", sucursal.id);
  const equipoMiddleware = async (req, res, next) => {
    if (
      req.auth.rol !== "superadmin" &&
      [req.body?.slug, req.query?.slug].some(
        (slug) => slug && cleanSlug(slug) !== req.auth.slug,
      )
    )
      return res
        .status(403)
        .json({ success: false, error: "No autorizado para ese negocio." });
    if (!req.empleado) return next();
    try {
      const sucursal = await resolverAdmin(req);
      if (!sucursal)
        return res.status(403).json({
          success: false,
          error: "No tenés permiso para administrar esta sucursal.",
        });
      if (req.params.id) {
        const filtrar = req.method === "GET" ? (query, sede) => filtrarEquipoDeSede(query, sede.id) : scopeSede;
        const { data, error } = await filtrar(
          supabase
            .from("equipo")
            .select("id")
            .eq("id", req.params.id)
            .eq("slug", sucursal.slug),
          sucursal,
        )
          .eq("es_dueño", false)
          .maybeSingle();
        if (error) throw error;
        if (!data)
          return res.status(404).json({
            success: false,
            error: "Miembro no encontrado en tu sucursal.",
          });
      }
      req.sucursalAdmin = { ...req.sucursalAdmin, ...sucursal };
      next();
    } catch (e) {
      res.status(500).json({
        success: false,
        error: "No se pudo verificar el acceso a la sucursal.",
      });
    }
  };
  app.get(
    "/admin/perfil/:slug",
    requireAuth,
    owner,
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug),
        user = await negocio(slug);
      const { data, error, redes_habilitadas, imagenes_habilitadas } =
        await leerPerfil(slug);
      if (error && !faltaSchemaSucursales(error)) throw error;
      res.json({
        success: true,
        habilitado: !error,
        redes_habilitadas,
        imagenes_habilitadas,
        tema: ["basico", "premium"].includes(user.plan) ? user.tema || {} : {},
        logo_url: user.logo_url,
        perfil: data || {
          nombre: user.business_name || "",
          descripcion: "",
          categoria: "",
          direccion: "",
          ciudad: "",
          provincia: "",
          telefono_publico: "",
          instagram: "",
          sitio_web: "",
          redes_sociales: {},
          fotos: [],
          foto_perfil_url: user.logo_url || "",
          banner_url: "",
          publicado: false,
        },
      });
    }),
  );
  app.put(
    "/admin/perfil/:slug",
    requireAuth,
    owner,
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug);
      const user = await negocio(slug);
      let perfil;
      try {
        perfil = validarPerfil(req.body || {});
      } catch (e) {
        fail(e.message);
      }
      const existente = await leerPerfil(slug);
      if (existente.error) throw existente.error;
      if (!existente.redes_habilitadas) {
        if (Object.keys(perfil.redes_sociales || {}).length)
          fail(
            "Falta instalar la actualización de redes sociales del perfil.",
            409,
          );
        delete perfil.redes_sociales;
      } else if (!Object.hasOwn(perfil, "redes_sociales"))
        perfil.redes_sociales = existente.data?.redes_sociales || {};
      for (const key of ["foto_perfil_url", "banner_url"]) {
        if (!existente.imagenes_habilitadas) {
          if (perfil[key])
            fail(
              "Falta instalar la actualización de imágenes del perfil.",
              409,
            );
          delete perfil[key];
        } else if (!Object.hasOwn(perfil, key))
          perfil[key] = existente.data
            ? existente.data[key] || ""
            : key === "foto_perfil_url"
              ? user.logo_url || ""
              : "";
      }
      if (!existente.imagenes_habilitadas && perfil.fotos.length > 8)
        fail(
          "Falta instalar la actualización de imágenes para ampliar la galería.",
          409,
        );
      if (perfil.publicaciones) {
        const ids = [...new Set(Object.values(perfil.publicaciones).map((post) => post.servicio_id).filter(Boolean))];
        if (ids.length) {
          const { data: services, error: servicesError } = await supabase.from("servicios")
            .select("id,nombre").eq("slug", slug).in("id", ids);
          if (servicesError) throw servicesError;
          if (services.length !== ids.length) fail("Elegí servicios de este negocio.");
          const names = new Map(services.map((service) => [service.id, service.nombre]));
          for (const post of Object.values(perfil.publicaciones))
            post.servicio_nombre = post.servicio_id ? names.get(post.servicio_id) : "";
        }
      }
      // Sólo fotos subidas por este negocio al bucket público; nunca datos de la cuenta.
      const prefix = supabase.storage
        .from("logos")
        .getPublicUrl(`${slug}/perfil/`).data.publicUrl;
      if (
        [...perfil.fotos, perfil.banner_url]
          .filter(Boolean)
          .some(
            (url) =>
              !url.startsWith(prefix) || url.slice(prefix.length).includes("/"),
          )
      )
        fail("Subí las fotos desde este perfil.");
      if (
        perfil.foto_perfil_url &&
        perfil.foto_perfil_url !== user.logo_url &&
        (!perfil.foto_perfil_url.startsWith(prefix) ||
          perfil.foto_perfil_url.slice(prefix.length).includes("/"))
      )
        fail("Subí la foto desde este perfil.");
      const { data, error } = await supabase
        .from("negocio_perfiles")
        .upsert({ slug, ...perfil, updated_at: new Date().toISOString() })
        .select("*")
        .single();
      if (error) throw error;
      invalidateCache(slug);
      res.json({ success: true, perfil: data });
    }),
  );
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  }).single("foto");
  app.post(
    "/admin/perfil/:slug/foto",
    requireAuth,
    owner,
    (req, res, next) =>
      upload(req, res, (e) =>
        e
          ? res.status(400).json({
              success: false,
              error: "Usá una imagen JPG, PNG o WebP de hasta 3 MB.",
            })
          : next(),
      ),
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug),
        b = req.file?.buffer;
      if (!b) fail("Elegí una foto.");
      const type = b.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
        ? "jpg"
        : b
              .subarray(0, 8)
              .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? "png"
          : b.toString("ascii", 0, 4) === "RIFF" &&
              b.toString("ascii", 8, 12) === "WEBP"
            ? "webp"
            : null;
      if (!type) fail("Usá una imagen JPG, PNG o WebP.");
      const { error: pe } = await supabase
        .from("negocio_perfiles")
        .select("slug")
        .eq("slug", slug)
        .limit(1);
      if (pe) throw pe;
      const path = `${slug}/perfil/${crypto.randomUUID()}.${type}`;
      const { error } = await supabase.storage.from("logos").upload(path, b, {
        contentType: type === "jpg" ? "image/jpeg" : `image/${type}`,
        upsert: false,
      });
      if (error) throw error;
      res.json({
        success: true,
        url: supabase.storage.from("logos").getPublicUrl(path).data.publicUrl,
      });
    }),
  );
  app.get(
    "/perfil/:slug",
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug),
        user = await negocio(slug);
      if (!isActivo(user.activo)) fail("Perfil no disponible.", 404);
      const { data, error } = await leerPerfil(slug, true);
      if (error && !faltaSchemaSucursales(error)) throw error;
      if (!data) fail("Perfil no publicado.", 404);
      res.json({
        success: true,
        perfil: {
          ...data,
          slug,
          tema: ["basico", "premium"].includes(user.plan)
            ? user.tema || {}
            : {},
        },
      });
    }),
  );
  app.get(
    "/admin/sucursales/:slug",
    requireAuth,
    owner,
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug),
        user = await negocio(slug);
      let data;
      try {
        data = await contarReservasPorSede(slug, await rows(slug));
      } catch (e) {
        if (!faltaSchemaSucursales(e)) throw e;
        return res.json({
          success: true,
          habilitado: false,
          premium: premium(user),
          sucursales: [],
          equipo: [],
        });
      }
      res.json({
        success: true,
        habilitado: true,
        premium: premium(user),
        ...data,
      });
    }),
  );
  app.put(
    "/admin/sucursales/:slug",
    requireAuth,
    owner,
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug);
      const esPremium = premium(await negocio(slug));
      if (!esPremium && req.body?.id !== "principal")
        fail("Sucursales requiere Premium vigente.", 403);
      const b = req.body || {};
      if (!esPremium && b.id !== "principal")
        fail("Las sucursales adicionales requieren Premium vigente.", 403);
      if (
        (b.id !== null && b.id !== "principal" && !UUID.test(b.id)) ||
        typeof b.nombre !== "string" ||
        !b.nombre.trim() ||
        b.nombre.trim().length > 80 ||
        typeof b.direccion !== "string" ||
        b.direccion.length > 200 ||
        typeof b.activo !== "boolean" ||
        !Array.isArray(b.miembros) ||
        b.miembros.length > 500 ||
        b.miembros.some((id) => !UUID.test(id)) ||
        (b.admin_equipo_id !== null && !UUID.test(b.admin_equipo_id))
      )
        fail("Revisá el nombre, la dirección y los miembros de la sucursal.");
      if (b.admin_equipo_id && !b.miembros.includes(b.admin_equipo_id))
        fail("El encargado debe estar asignado a la sucursal.");
      if (!esPremium) {
        const current = await rows(slug);
        const members = current.equipo.filter((e) => sedesDelProfesional(e).includes("principal")).map((e) => e.id);
        if (b.nombre !== "Local" || b.activo !== current.principal.activo ||
            b.admin_equipo_id !== current.principal.admin_equipo_id ||
            b.miembros.length !== members.length || b.miembros.some((id) => !members.includes(id)))
          fail("Sólo podés editar la ubicación de tu local.", 403);
      }
      const mapa =
        Object.hasOwn(b, "latitud") ||
        Object.hasOwn(b, "longitud") ||
        b.id === "principal";
      if (
        mapa &&
        !(
          (b.latitud === null && b.longitud === null) ||
          (typeof b.latitud === "number" &&
            Number.isFinite(b.latitud) &&
            Math.abs(b.latitud) <= 90 &&
            typeof b.longitud === "number" &&
            Number.isFinite(b.longitud) &&
            Math.abs(b.longitud) <= 180)
        )
      )
        fail(
          "Marcá una ubicación válida en el mapa o quitá ambas coordenadas.",
        );
      if (!esPremium) {
        const { data: principal, error: lookupError } = await supabase
          .from("sucursales")
          .select("id")
          .eq("slug", slug)
          .eq("es_principal", true)
          .maybeSingle();
        if (lookupError) throw lookupError;
        const fields = {
          nombre: principal ? undefined : "Local",
          direccion: b.direccion.trim(),
          latitud: b.latitud,
          longitud: b.longitud,
          updated_at: new Date().toISOString(),
        };
        const operation = principal
          ? supabase.from("sucursales").update({ direccion: fields.direccion, latitud: fields.latitud, longitud: fields.longitud, updated_at: fields.updated_at }).eq("id", principal.id).eq("slug", slug).eq("es_principal", true)
          : supabase.from("sucursales").insert({ slug, es_principal: true, activo: true, ...fields });
        const { error: saveError } = await operation;
        if (saveError) throw saveError;
        invalidateCache(slug);
        return res.json({ success: true, ...(await rows(slug)) });
      }
      if (b.id && b.id !== "principal") {
        const { data: existing, error: existingError } = await supabase
          .from("sucursales")
          .select("*")
          .eq("slug", slug)
          .eq("id", b.id)
          .maybeSingle();
        if (existingError) throw existingError;
        if (!existing || existing.es_principal)
          fail("Sucursal no encontrada.", 404);
      }
      if (!esPremium) {
        const current = await rows(slug);
        const location = {
          nombre: "Local",
          direccion: b.direccion.trim(),
          latitud: b.latitud,
          longitud: b.longitud,
        };
        const result = current.principal.registro_id
          ? await supabase.from("sucursales").update(location).eq("slug", slug).eq("id", current.principal.registro_id).eq("es_principal", true)
          : await supabase.from("sucursales").insert({ slug, ...location, activo: true, es_principal: true });
        if (result.error) throw result.error;
        invalidateCache(slug);
        return res.json({ success: true, ...(await contarReservasPorSede(slug, await rows(slug))) });
      }
      const incluyeFoto = Object.hasOwn(b, "foto_url");
      let fotoArchivo = null;
      if (incluyeFoto && b.foto_url !== null) {
        const prefix = supabase.storage.from("logos").getPublicUrl(slug + "/perfil/").data.publicUrl;
        if (typeof b.foto_url !== "string" || !b.foto_url.startsWith(prefix)) fail("Elegí una imagen de este negocio.");
        fotoArchivo = b.foto_url.slice(prefix.length);
        if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fotoArchivo)) fail("Imagen inválida.");
      }
      const { data, error } = await supabase.rpc(
        incluyeFoto ? "guardar_sucursal_con_foto" : mapa ? "guardar_sucursal_mapa" : "guardar_sucursal",
        {
          p_slug: slug,
          p_id: b.id === "principal" ? null : b.id,
          p_nombre: b.nombre.trim(),
          p_direccion: b.direccion.trim(),
          p_activo: b.activo,
          p_admin: b.admin_equipo_id,
          p_miembros: [...new Set(b.miembros)],
          ...(incluyeFoto ? { p_foto_archivo: fotoArchivo } : {}),
          ...(mapa || incluyeFoto
            ? {
                p_principal: b.id === "principal",
                p_latitud: b.latitud,
                p_longitud: b.longitud,
              }
            : {}),
        },
      );
      if (error) {
        if (faltaSchemaSucursales(error)) throw error;
        if (error.code === "23505")
          fail("Ya existe una sucursal con ese nombre o ese encargado.");
        if (error.code === "P0001") fail(error.message);
        throw error;
      }
      invalidateCache(slug);
      res.json({ success: true, id: data, ...(await contarReservasPorSede(slug, await rows(slug))) });
    }),
  );
  app.delete(
    "/admin/sucursales/:slug/:id",
    requireAuth,
    owner,
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug),
        id = req.params.id;
      if (!premium(await negocio(slug)))
        fail("Sucursales requiere Premium vigente.", 403);
      if (!UUID.test(id)) fail("Sucursal no encontrada.", 404);
      const { data, error } = await supabase
        .from("sucursales")
        .delete()
        .eq("slug", slug)
        .eq("id", id)
        .eq("es_principal", false)
        .select("id")
        .maybeSingle();
      if (error?.code === "23503")
        fail("No se puede eliminar: todavía tiene profesionales o turnos asociados.", 409);
      if (error) throw error;
      if (!data) fail("Sucursal no encontrada.", 404);
      invalidateCache(slug);
      res.json({ success: true, id: data.id });
    }),
  );
  // Se devuelve sólo la asignación pública, nunca correos de acceso ni permisos.
  app.get(
    "/sucursales/:slug",
    asyncRoute(async (req, res) => {
      const slug = cleanSlug(req.params.slug),
        user = await negocio(slug);
      if (!isActivo(user.activo)) fail("Negocio no disponible.", 404);
      let data;
      try {
        data = await rows(slug);
      } catch (e) {
        if (!faltaSchemaSucursales(e)) throw e;
        return res.json({ success: true, sucursales: [] });
      }
      if (!data.sucursales.length && !data.principal.registro_id)
        return res.json({ success: true, sucursales: [] });
      const publicas = [
        ...(data.principal.activo ? [data.principal] : []),
        ...(premium(user) ? data.sucursales.filter((s) => s.activo) : []),
      ];
      const fotos = await supabase.from("sucursales").select("id,foto_archivo").eq("slug", slug);
      if (fotos.error && !faltaSchemaSucursales(fotos.error)) throw fotos.error;
      const fotosPorId = new Map((fotos.data || []).map(s => [s.id, s.foto_archivo]));
      res.json({
        success: true,
        sucursales: publicas.map(
          ({ id, registro_id, nombre, direccion, latitud, longitud }) => ({
            id,
            nombre,
            direccion,
            latitud: latitud ?? null,
            longitud: longitud ?? null,
            foto_url: fotosPorId.get(registro_id || id)
              ? supabase.storage.from("logos").getPublicUrl(slug + "/perfil/" + fotosPorId.get(registro_id || id)).data.publicUrl
              : null,
            equipo_ids: data.equipo
              .filter(
                (e) =>
                  isActivo(e.activo) && sedesDelProfesional(e).includes(id),
              )
              .map((e) => e.id),
          }),
        ),
      });
    }),
  );
  app.get(
    "/empleado/:slug/sucursal",
    requireAuth,
    asyncRoute(async (req, res) => {
      const sucursal = await resolverAdmin(req);
      if (!sucursal)
        return res.json({
          success: true,
          sucursal: null,
          equipo: [],
          turnos: [],
        });
      const [{ data: equipo, error }, { data: turnos, error: te }] =
        await Promise.all([
          filtrarEquipoDeSede(
            supabase
              .from("equipo")
              .select(
                "id,nombre,apellido,color,foto_url,activo,login_activado,es_dueño",
              )
              .eq("slug", sucursal.slug),
            sucursal.id,
          ).order("created_at"),
          scopeSede(
            supabase
              .from("turnos")
              .select(
                "id,fecha,hora,nombre,apellido,servicio_nombre,equipo_nombre,equipo_id,estado,metodo_pago,pago_estado",
              )
              .eq("slug", sucursal.slug),
            sucursal,
          )
            .gte(
              "fecha",
              new Date().toLocaleDateString("en-CA", {
                timeZone: "America/Argentina/Buenos_Aires",
              }),
            )
            .neq("estado", "cancelado")
            .order("fecha")
            .order("hora")
            .limit(500),
        ]);
      if (error || te) throw error || te;
      res.json({
        success: true,
        sucursal,
        equipo: equipo || [],
        turnos: turnos || [],
      });
    }),
  );
  const puedeGestionarTurno = async (req, turno) => {
    if (turno.equipo_id === req.empleado?.id) return true;
    const branch = await resolverAdmin(req);
    if (!branch) return false;
    const { data, error } = await supabase
      .from("turnos")
      .select("sucursal_id")
      .eq("id", turno.id)
      .eq("slug", branch.slug)
      .maybeSingle();
    if (error) throw error;
    return !!data && (data.sucursal_id || "principal") === branch.id;
  };
  const filtroEquipoPublico = async (slug, equipo) => {
    const user = await negocio(slug);
    let data;
    try {
      data = await rows(slug);
    } catch (e) {
      if (faltaSchemaSucursales(e)) return equipo;
      throw e;
    }
    const activas = new Set(
      premium(user)
        ? data.sucursales.filter((s) => s.activo).map((s) => s.id)
        : [],
    );
    const permitidos = new Set(
      data.equipo
        .filter((e) => sedesDelProfesional(e).some(id =>
          id === "principal" ? !premium(user) || data.principal.activo : activas.has(id)))
        .map((e) => e.id),
    );
    return equipo.filter((e) => permitidos.has(e.id));
  };
  const sedesActivas = async (slug, user) => {
    if (!premium(user)) return new Set(["principal"]);
    const { data, error } = await supabase.from("sucursales")
      .select("id,es_principal,activo").eq("slug", slug);
    if (error && faltaSchemaSucursales(error)) return new Set(["principal"]);
    if (error) throw error;
    const principales = (data || []).find(s => s.es_principal);
    return new Set([
      ...(!principales || principales.activo ? ["principal"] : []),
      ...(data || []).filter(s => !s.es_principal && s.activo).map(s => s.id),
    ]);
  };
  const sedesParaHorarios = async (slug, miembro) => {
    const { data, error } = await supabase.from("sucursales")
      .select("id,nombre,es_principal").eq("slug", slug).order("nombre");
    if (error && faltaSchemaSucursales(error)) return [];
    if (error) throw error;
    const nombres = new Map((data || []).map(s => [s.es_principal ? "principal" : s.id, s.nombre]));
    const predeterminada = miembro.sucursal_id || "principal";
    return sedesDelProfesional(miembro).map(id => ({
      id, nombre: nombres.get(id) ?? "Sede principal", predeterminada: id === predeterminada,
    }));
  };
  const validarEquipoReserva = async (slug, id, fecha, sucursalId) => {
    const user = await negocio(slug);
    const activas = await sedesActivas(slug, user);
    let miembro = null;
    if (id && UUID.test(id)) {
      const { data, error } = await supabase.from("equipo")
        .select("sucursal_id,sucursales_ids,horarios,excepciones,puede_configurar_horarios")
        .eq("slug", slug).eq("id", id).eq("activo", true).maybeSingle();
      if (error && faltaSchemaSucursales(error)) return;
      if (error) throw error;
      if (!data) fail("El profesional no está disponible.");
      miembro = data;
    }
    if (fecha) {
      const sede = sedeDelDia(miembro, fecha);
      if ((sucursalId && sucursalId !== sede) || !activas.has(sede))
        fail("El profesional no atiende en esa sucursal para la fecha elegida.", 409);
    } else if (!sedesDelProfesional(miembro).some(id => activas.has(id))) {
      fail("El profesional o su sucursal no está disponible para nuevas reservas.", 409);
    }
  };
  return {
    equipoMiddleware,
    sedesActivas,
    sedesParaHorarios,
    puedeGestionarTurno,
    filtroEquipoPublico,
    resolverAdmin,
    validarEquipoReserva,
    idEquipoSede,
  };
}
