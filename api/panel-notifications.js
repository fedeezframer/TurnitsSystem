// Notification content belongs to the business. Read/hide state belongs to the
// authenticated recipient (owner or employee), independently of their current role.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function panelNotificationScope(req, cleanSlug, employeeRoute = false) {
  const slug = req.auth?.slug;
  if (!slug || !["owner", "empleado"].includes(req.auth?.rol)) return null;
  // Auth already validates slug, but keep this boundary independent of any
  // alternate auth middleware or request-body recipient data.
  const supplied = [req.params?.slug, req.body?.slug, req.query?.slug]
    .filter(value => value != null && value !== "");
  if (supplied.some(value => typeof value !== "string" || cleanSlug(value) !== slug)) return null;
  if (req.auth.rol === "owner") {
    if (employeeRoute || req.empleado || req.sucursalAdmin) return null;
    return { p_slug: slug, p_employee: null, p_branch: null };
  }
  const employee = req.empleado;
  if (!employee || employee.slug !== slug || !UUID.test(employee.id) || String(employee.id) !== String(req.auth.equipoId)) return null;
  const branch = req.sucursalAdmin?.id || null;
  if (employeeRoute ? !!branch : !branch) return null;
  return { p_slug: slug, p_employee: employee.id, p_branch: branch };
}

export function registerPanelNotifications({ app, supabase, requireAuth, cleanSlug, tituloNotificacionLimpio }) {
  const endpoint = (employeeRoute, action) => async (req, res) => {
    const scope = panelNotificationScope(req, cleanSlug, employeeRoute);
    if (!scope) return res.status(403).json({ success: false, error: "No autorizado." });
    const id = req.params.id || null;
    if (id && !UUID.test(id)) return res.status(400).json({ success: false, error: "Notificación inválida." });
    try {
      const { data, error } = await supabase.rpc("panel_notificaciones_destinatario", {
        ...scope, p_action: action, p_id: id,
        p_count_only: action === "list" && req.query.no_leidas === "true",
      });
      if (error) throw error;
      if (!data || data.success !== true) {
        if (data?.code === "not_found")
          return res.status(404).json({ success: false, error: "Notificación no encontrada." });
        throw new Error("Respuesta inesperada del estado de notificaciones.");
      }
      if (Array.isArray(data.notificaciones)) {
        data.notificaciones = data.notificaciones.map(n => ({ ...n, titulo: tituloNotificacionLimpio(n.titulo) }));
      }
      return res.json(data);
    } catch (error) {
      console.error("Error en notificaciones de panel:", action, error.message);
      return res.status(500).json({ success: false, error: "No se pudo actualizar el estado de las notificaciones." });
    }
  };
  app.get("/notificaciones/:slug", requireAuth, endpoint(false, "list"));
  app.put("/notificaciones/:id/leida", requireAuth, endpoint(false, "read"));
  app.put("/notificaciones/:slug/leer-todas", requireAuth, endpoint(false, "read_all"));
  app.delete("/notificaciones/:id", requireAuth, endpoint(false, "hide"));
  app.get("/empleado/:slug/notificaciones", requireAuth, endpoint(true, "list"));
  app.put("/empleado/:slug/notificaciones/leer-todas", requireAuth, endpoint(true, "read_all"));
  app.put("/empleado/:slug/notificaciones/:id/leida", requireAuth, endpoint(true, "read"));
  app.delete("/empleado/:slug/notificaciones/:id", requireAuth, endpoint(true, "hide"));
}
