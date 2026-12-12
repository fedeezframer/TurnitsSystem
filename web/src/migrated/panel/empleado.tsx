import { AgendaPanel } from "./agenda"
import { OverlayFade } from "../../components/OverlayFade"
import PanelEmptyState from "../../components/PanelEmptyState"
import { confirmDeletion } from "../../components/confirmDeletion"
import { ServiciosManager, HorariosConfig, ExcepcionesConfig, MercadoPagoConexion, ConfigPagos, SucursalEmpleado } from "./section-components"
import LoadingRunner, { SectionLoadingBoundary } from "../../components/LoadingRunner"
import { appConfig } from "../../config"
import { useGlobalDiscardRevision } from "./common"
import * as React from "react"
import {
    useState,
    useEffect,
    useRef,
    useCallback,
    useLayoutEffect,
} from "react"
import { motion, AnimatePresence } from "framer-motion"
import { AgendaPanel_hoyISO, MenuFooter_cerrarSesion, NAV_ITEMS, TurnitsDashboard_money } from "./common"
import { MenuFooterMiembro, NotificacionesFlotantes } from "./cuenta"
import { TurnitsBetaInstallPrompt, TurnitsGlobalSaveBar, QrFlotante } from "./interfaz"
import { AmbientOrbs, BrandMark, NavButton, NavSubsection, BottomNavIcon, BottomNavMore } from "./navigation"
import { TurnitsDashboard_Content } from "./dashboard"
import "./design-refresh.css"

function TurnitsEmpleadoPanel({ props, slug }: { props: any; slug: string }) {
    const discardRevision = useGlobalDiscardRevision()
    const api = String(
        props.baseUrl || appConfig.apiUrl
    ).replace(/\/+$/, "")
    const accentColor = props.accentColor || "#22c55e"
    const imagenSrc = (value: any, depth = 0): string => {
        if (depth > 5 || value == null) return ""
        if (typeof value === "string") return value.trim()
        if (Array.isArray(value)) return imagenSrc(value[0], depth + 1)
        if (typeof value !== "object") return ""

        // Framer Image controls can hydrate as a URL string, {src}, nested
        // {src:{src}}, or an asset object depending on how the published
        // component is restored. Walk the known wrappers so employee icons
        // don't fall back to emoji after reopening the web app.
        for (const key of ["src", "url", "href", "image", "asset", "source"]) {
            const result = imagenSrc(value[key], depth + 1)
            if (result) return result
        }
        const srcSet =
            typeof value.srcSet === "string" ? value.srcSet : value.srcset
        if (typeof srcSet === "string" && srcSet.trim()) {
            const first = srcSet.split(",")[0]?.trim().split(/\s+/)[0]
            if (first) return first
        }
        return ""
    }
    const normalizarGrupoIconos = (group: any) =>
        Object.fromEntries(
            Object.entries(group || {}).map(([key, value]) => [
                key,
                imagenSrc(value),
            ])
        )
    const iconosGrupo = normalizarGrupoIconos(props.iconos)
    // Compatibilidad con propiedades de imagen planas de Framer y con el
    // objeto agrupado usado por el panel principal. Los nombres planos de
    // MercadoPagoConexion (logoMP/logoTransferencia/logoEfectivo) son los que
    // quedan guardados en algunas instancias publicadas.
    const iconos = {
        ...iconosGrupo,
        check: iconosGrupo.check || imagenSrc(props.iconoCheck),
        editar:
            iconosGrupo.editar ||
            imagenSrc(props.iconoEditar) ||
            imagenSrc(props.editar),
        eliminar:
            iconosGrupo.eliminar ||
            imagenSrc(props.iconoEliminar) ||
            imagenSrc(props.eliminar),
        servicioPlaceholder:
            iconosGrupo.servicioPlaceholder ||
            imagenSrc(props.iconoServicioPlaceholder),
        servicioForm:
            iconosGrupo.servicioForm || imagenSrc(props.iconoServicioForm),
        servicioVacio:
            iconosGrupo.servicioVacio || imagenSrc(props.iconoServicioVacio),
        logoMercadoPago:
            iconosGrupo.logoMercadoPago ||
            imagenSrc(props.logoMP) ||
            imagenSrc(props.logoMercadoPago) ||
            iconosGrupo.logoMP,
        logoTransferencia:
            iconosGrupo.logoTransferencia || imagenSrc(props.logoTransferencia),
        logoEfectivo: iconosGrupo.logoEfectivo || imagenSrc(props.logoEfectivo),
        soporte: iconosGrupo.soporte || imagenSrc(props.iconoSoporte),
        logout: iconosGrupo.logout || imagenSrc(props.iconoSalir),
    }
    const navIconos = normalizarGrupoIconos(props.navIconos)
    const iconosNotificaciones = normalizarGrupoIconos(
        props.iconosNotificaciones
    )
    const [tabElegida, setTab] = React.useState<
        "inicio" | "servicios" | "agenda" | "horarios" | "pagos" | "equipo"
    >(() => {
        const params = new URLSearchParams(window.location.search)
        return params.get("seccion") === "pagos" || ["mp_success", "mp_error"].includes(params.get("status") || "") ? "pagos" : "inicio"
    })
    const [data, setData] = React.useState<any>(null)
    const puedeHorarios = !!data?.perfil?.puede_configurar_horarios
    const puedePagos = !!data?.perfil?.puede_recibir_pagos_personales
    const puedeRegistrarTurnos = data?.perfil?.puede_registrar_turnos_manuales === true
    const puedeServicios = !!data?.perfil?.puede_crear_servicios
    const secciones = {
        inicio: true,
        agenda: true,
        servicios: puedeServicios,
        horarios: puedeHorarios,
        pagos: puedePagos,
        equipo: !!data?.sucursal_admin,
    }
    const tab = secciones[tabElegida] ? tabElegida : "inicio"
    React.useEffect(() => {
        if (data && tabElegida !== tab) setTab(tab)
    }, [data, tab, tabElegida])
    const [loading, setLoading] = React.useState(true)
    const [error, setError] = React.useState("")
    const [guardando, setGuardando] = React.useState(false)
    const [subiendoFoto, setSubiendoFoto] = React.useState(false)
    const [formAbierto, setFormAbierto] = React.useState(false)
    const [servicioEditando, setServicioEditando] = React.useState<any>(null)
    const [form, setForm] = React.useState({
        nombre: "",
        descripcion: "",
        duracion: "30",
        precio: "",
        capacidad: "1",
        imagen_url: "",
        orden: "0",
    })
    const [ancho, setAncho] = React.useState(1200)
    const [menuMobileAbierto, setMenuMobileAbierto] = React.useState(false)
    const [mostrarNotificaciones, setMostrarNotificaciones] =
        React.useState(false)
    const [menuAgendaAbierto, setMenuAgendaAbierto] = React.useState(false)
    const [vistaAgenda, setVistaAgenda] = React.useState<"calendario" | "turnos">("turnos")
    const rootRef = React.useRef<HTMLDivElement>(null)
    const isMobile = ancho < 860
    const token =
        typeof window !== "undefined"
            ? localStorage.getItem("access_token") ||
              localStorage.getItem("user_token") ||
              localStorage.getItem("token") ||
              localStorage.getItem("auth_token") ||
              localStorage.getItem("turnits_token") ||
              ""
            : ""

    React.useEffect(() => {
        const el = rootRef.current
        if (!el || typeof ResizeObserver === "undefined") return
        const ro = new ResizeObserver((entries) =>
            setAncho(entries[0]?.contentRect.width || 1200)
        )
        ro.observe(el)
        return () => ro.disconnect()
    }, [])

    const cargar = React.useCallback(async () => {
        setError("")
        const res = await fetch(
            `${api}/empleado/${encodeURIComponent(slug)}/resumen`,
            {
                headers: { Authorization: `Bearer ${token}` },
                cache: "no-store",
            }
        )
        const body = await res.json().catch(() => ({}))
        if (!res.ok || !body.success)
            throw new Error(body.error || "No se pudo cargar tu panel.")
        setData(body)
    }, [api, slug, token])

    // Los permisos pueden cambiar mientras el empleado mantiene la sesión
    // abierta. Volver a consultar el perfil al navegar hace visible el cambio
    // al entrar a cada sección, sin reiniciar la app ni esperar al polling.
    const navegarA = (
        seccion: "inicio" | "servicios" | "agenda" | "horarios" | "pagos" | "equipo"
    ) => {
        if (!secciones[seccion]) return
        setTab(seccion)
        cargar().catch((e: any) =>
            setError(e.message || "No se pudo actualizar tu panel.")
        )
    }

    React.useEffect(() => {
        let alive = true
        const refrescar = () => {
            if (document.visibilityState === "hidden") return
            cargar()
                .catch((e) => {
                    if (alive)
                        setError(e.message || "No se pudo cargar tu panel.")
                })
                .finally(() => {
                    if (alive) setLoading(false)
                })
        }
        refrescar()
        const intervalo = window.setInterval(refrescar, 30_000)

        window.addEventListener("pageshow", refrescar)
        window.addEventListener("turno_actualizado", refrescar)
        document.addEventListener("visibilitychange", refrescar)
        return () => {
            alive = false
            window.clearInterval(intervalo)

            window.removeEventListener("pageshow", refrescar)
            window.removeEventListener("turno_actualizado", refrescar)
            document.removeEventListener("visibilitychange", refrescar)
        }
    }, [cargar])

    const abrirNuevoServicio = () => {
        setServicioEditando(null)
        setForm({
            nombre: "",
            descripcion: "",
            duracion: "30",
            precio: "",
            capacidad: "1",
            imagen_url: "",
            orden: "0",
        })
        setFormAbierto(true)
    }
    const abrirEditarServicio = (s: any) => {
        setServicioEditando(s)
        setForm({
            nombre: s.nombre || "",
            descripcion: s.descripcion || "",
            duracion: String(s.duracion || 30),
            precio: String(s.precio ?? ""),
            capacidad: String(s.capacidad || 1),
            imagen_url: s.imagen_url || "",
            orden: String(s.orden ?? 0),
        })
        setFormAbierto(true)
    }
    const guardarServicio = async () => {
        setError("")
        if (!form.nombre.trim() || !form.precio) {
            setError("Completá el nombre y el precio del servicio.")
            return
        }
        setGuardando(true)
        try {
            const res = await fetch(
                `${api}/empleado/${encodeURIComponent(slug)}/servicios${servicioEditando ? `/${servicioEditando.id}` : ""}`,
                {
                    method: servicioEditando ? "PUT" : "POST",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify(
                        servicioEditando
                            ? {
                                  precio: Number(form.precio),
                                  imagen_url: form.imagen_url.trim() || null,
                                  orden: Number(form.orden),
                              }
                            : {
                                  ...form,
                                  duracion: Number(form.duracion),
                                  precio: Number(form.precio),
                                  capacidad: Number(form.capacidad),
                              }
                    ),
                }
            )
            const body = await res.json().catch(() => ({}))
            if (!res.ok || !body.success)
                throw new Error(body.error || "No se pudo guardar el servicio.")
            setFormAbierto(false)
            await cargar()
        } catch (e: any) {
            setError(e.message || "No se pudo guardar el servicio.")
        } finally {
            setGuardando(false)
        }
    }
    const subirFotoServicio = async (file?: File) => {
        if (!file) return
        setError("")
        setSubiendoFoto(true)
        try {
            const body = new FormData()
            body.append("imagen", file)
            const res = await fetch(`${api}/admin/servicios/upload-imagen`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
                body,
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.success || !data.url)
                throw new Error(data.error || "No se pudo subir la imagen.")
            setForm((f) => ({ ...f, imagen_url: data.url }))
        } catch (e: any) {
            setError(e.message || "No se pudo subir la imagen.")
        } finally {
            setSubiendoFoto(false)
        }
    }
    const quitarServicio = async (s: any) => {
        if (!await confirmDeletion(`Se quitará “${s.nombre}” de tus servicios.`, "Quitar servicio")) return
        setError("")
        try {
            const res = await fetch(
                `${api}/empleado/${encodeURIComponent(slug)}/servicios/${s.id}`,
                {
                    method: "DELETE",
                    headers: { Authorization: `Bearer ${token}` },
                }
            )
            const body = await res.json().catch(() => ({}))
            if (!res.ok || !body.success)
                throw new Error(body.error || "No se pudo quitar el servicio.")
            await cargar()
        } catch (e: any) {
            setError(e.message || "No se pudo quitar el servicio.")
        }
    }

    const salir = () =>
        MenuFooter_cerrarSesion(props.logoutUrl || "/login")
    const soporteUrl =
        props.soporteUrl ||
        "https://api.whatsapp.com/send/?phone=5493513087324&text&type=phone_number&app_absent=0"
    const nombreEmpleado = data?.perfil
        ? `${data.perfil.nombre || ""} ${data.perfil.apellido || ""}`.trim()
        : "Mi panel"
    const fotoEmpleado = data?.perfil?.foto_url
    const colorEmpleado = data?.perfil?.color || accentColor
    const FooterEmpleado = ({ mobile = false }: { mobile?: boolean }) => (
        <MenuFooterMiembro nombre={nombreEmpleado} fotoUrl={fotoEmpleado} color={colorEmpleado} iconos={iconos} soporteUrl={soporteUrl} onLogout={salir} mobile={mobile} />
    )
    const formatoFecha = (iso: string) => {
        if (!iso) return "Fecha sin definir"
        const [y, m, d] = iso.slice(0, 10).split("-").map(Number)
        return new Date(y, m - 1, d).toLocaleDateString("es-AR", {
            weekday: "short",
            day: "numeric",
            month: "short",
        })
    }
    const card: React.CSSProperties = {
        background: "var(--turnits-surface)",
        border: "1px solid var(--turnits-line)",
        borderRadius: 18,
        padding: 16,
        boxShadow: "0 2px 8px rgba(15,23,42,.04)",
    }
    const items = NAV_ITEMS.filter(item => secciones[item.id as keyof typeof secciones])
        .map(item => item.id === "equipo" ? { ...item, label: "Mi sucursal" } : item)
    const enlacesAgenda = [
        { id: "calendario", label: "Calendario", icon: "/assets/panel-nav/agenda-calendar.svg" },
        { id: "turnos", label: "Turnos", icon: "/assets/panel-nav/agenda-appointments.svg" },
    ] as const
    const submenuAgenda = () => enlacesAgenda.map(({id, label, icon}) =>
        <NavSubsection key={id} label={label} icon={icon} selected={tab === "agenda" && vistaAgenda === id}
            onClick={() => {
                setVistaAgenda(id)
                navegarA("agenda")
                setMenuMobileAbierto(false)
            }} />)
    const opcionesMobile = items.filter(item => !["inicio", "agenda", "servicios"].includes(item.id))
    const avisoSoloLectura: React.CSSProperties = {
        ...card,
        padding: "10px 14px",
        color: "#64748b",
        fontSize: 12,
        background: "#f1f3f5",
        borderColor: "#e2e5e9",
        boxShadow: "none",
    }
    const inicioStats = React.useMemo(() => {
        const inicio = data?.inicio
        const propios = (Array.isArray(data?.turnos) ? data.turnos : [])
            .filter((turno: any) => turno.estado !== "pendiente" && turno.estado !== "cancelado")
        const mes = AgendaPanel_hoyISO().slice(0, 7)
        const servicios = new Map<string, number>()
        for (const turno of propios) {
            if (turno.fecha?.startsWith(mes) && turno.servicio) {
                servicios.set(turno.servicio, (servicios.get(turno.servicio) || 0) + 1)
            }
        }
        const turnosDelMes = [...servicios.values()].reduce((total, cantidad) => total + cantidad, 0)
        return {
            ...inicio?.stats,
            turnosMes: inicio?.turnos,
            ventas: { volumenMes: inicio?.ingresos },
            clientesNuevos: inicio?.clientes,
            serviciosMasPedidos: [...servicios].sort((a, b) => b[1] - a[1]).map(([nombre, cantidad]) => ({
                nombre,
                porcentaje: cantidad / turnosDelMes * 100,
            })),
            clientesRecientes: [...propios].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
                .map(turno => ({ ...turno, nombre: turno.cliente })),
        }
    }, [data])
    const titulo = (
        {
            inicio: "Inicio",
            agenda: "Mi Agenda",
            servicios: "Mis Servicios",
            horarios: "Mis Horarios",
            pagos: "Mis Pagos",
            equipo: "Mi sucursal",
        } as any
    )[tab]

    return (
        <div
            ref={rootRef}
            className="turnits-root"
            style={{
                display: "flex",
                flexDirection: isMobile ? "column" : "row",
                width: "100%",
                minHeight: isMobile ? 0 : "100vh",
                height: isMobile ? "auto" : "100vh",
                overflow: isMobile ? "visible" : "hidden",
                background: "#f8fafc",
                color: "#172033",
                fontFamily: "'Inter Display', -apple-system, sans-serif",
                boxSizing: "border-box",
            }}
        >
            <TurnitsBetaInstallPrompt
                apiBaseUrl={api}
                accentColor={accentColor}
                logoImage={props.logoImage}
                logoText={props.logoText || "Turnits"}
                slug={slug}
            />
            {!isMobile && (
                <aside
                    className="turnits-sidebar"
                    style={
                        {
                            position: "relative",
                            width: "min(400px, 32vw)",
                            flexShrink: 0,
                            height: "100vh",
                            overflow: "hidden",
                            background: "#fcfffc",
                            borderRight: "1px solid var(--turnits-line)",
                            display: "flex",
                            flexDirection: "column",
                            padding: "26px 24px 22px",
                            boxSizing: "border-box",
                            "--accent": accentColor,
                        } as React.CSSProperties
                    }
                >
                    <div
                        style={{
                            position: "relative",
                            marginBottom: 30,
                            display: "flex",
                            justifyContent: "flex-start",
                        }}
                    >
                        <BrandMark
                            logoImage={props.logoImage}
                            logoText={props.logoText || "turnits"}
                        />
                    </div>
                    <nav
                        aria-label="Mi panel"
                        style={{
                            position: "relative",
                            display: "flex",
                            flexDirection: "column",
                            gap: 3,
                            flex: 1,
                        }}
                    >
                        {items.map((item) => item.id === "agenda" ? (
                            <div key={item.id}>
                                <NavButton item={item} active={tab === "agenda"} accentColor={accentColor} navIconos={navIconos}
                                    showChevron chevronDown={menuAgendaAbierto} onClick={() => setMenuAgendaAbierto(abierto => !abierto)} />
                                {menuAgendaAbierto && <div style={{ paddingLeft: 16 }}>{submenuAgenda()}</div>}
                            </div>
                        ) : (
                            <NavButton
                                key={item.id}
                                item={item}
                                active={tab === item.id}
                                accentColor={accentColor}
                                onClick={() => navegarA(item.id as any)}
                                navIconos={navIconos}
                            />
                        ))}
                    </nav>
                    <FooterEmpleado />
                </aside>
            )}
            <main
                key={discardRevision}
                className="turnits-panel-content"
                style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 0,
                    overflowY: isMobile ? "visible" : "auto",
                    padding: isMobile ? 0 : "28px 32px",
                    boxSizing: "border-box",
                }}
            >
                {isMobile && (
                    <div
                        className="turnits-mobile-topbar"
                        style={{
                            position: "sticky",
                            top: 0,
                            zIndex: 35,
                            minHeight: 62,
                            display: "flex",
                            alignItems: "center",
                            padding: "6px 16px",
                            background: "var(--turnits-surface)",
                            backdropFilter: "blur(14px)",
                            WebkitBackdropFilter: "blur(14px)",
                            borderBottom: "1px solid #eef1f6",
                            boxSizing: "border-box",
                        }}
                    >
                        <BrandMark
                            logoImage={props.logoImage}
                            logoText={props.logoText || "turnits"}
                            width={104}
                            height={48}
                        />
                    </div>
                )}
                <div
                    style={{
                        maxWidth: 1440,
                        margin: "0 auto",
                        padding: isMobile ? "16px 16px 112px" : 0,
                    }}
                >
                    {tab !== "inicio" && <div className="turnits-section-heading" style={{ margin: "6px 0 20px" }}>
                        <div
                            style={{
                                color: "#64748b",
                                fontSize: 12,
                                marginBottom: 4,
                            }}
                        >
                            Mi espacio de trabajo
                        </div>
                        <h1
                            className="turnits-section-heading-title"
                            style={{
                                fontSize: 28,
                                letterSpacing: "-.03em",
                                margin: 0,
                                fontWeight: 750,
                            }}
                        >
                            {titulo}
                        </h1>
                        <div
                            className="turnits-section-heading-subtitle"
                            style={{
                                color: "#8491a3",
                                fontSize: 13,
                                marginTop: 5,
                            }}
                        >
                            Hola
                            {data?.perfil?.nombre
                                ? `, ${data.perfil.nombre}`
                                : ""}
                            . Administrá tu agenda y tus servicios.
                        </div>
                    </div>}
                    {((tab === "horarios" && puedeHorarios) ||
                        (tab === "pagos" && puedePagos)) && (
                        <div
                            style={{
                                position: "sticky",
                                top: isMobile ? 66 : 20,
                                zIndex: 30,
                                display: "flex",
                                flexDirection: "column",
                                marginBottom: 12,
                                background: isMobile
                                    ? "rgba(248,250,252,.96)"
                                    : "rgba(248,250,252,.92)",
                                backdropFilter: "blur(10px)",
                                WebkitBackdropFilter: "blur(10px)",
                            }}
                        >
                            <TurnitsGlobalSaveBar
                                seccionActiva={tab}
                                accentColor={accentColor}
                                isMobile={isMobile}
                            />
                        </div>
                    )}
                    {error && (
                        <div
                            style={{
                                ...card,
                                borderColor: "#fecaca",
                                color: "#b91c1c",
                                marginBottom: 14,
                            }}
                        >
                            {error}
                        </div>
                    )}
                    <SectionLoadingBoundary key={tab}>
                    {loading ? (
                        <LoadingRunner card label="Cargando tu información…" />
                    ) : tab === "equipo" ? (
                        <SucursalEmpleado api={api} slug={slug} token={token}/>
                    ) : tab === "inicio" ? (
                        <TurnitsDashboard_Content
                            employee
                            stats={inicioStats}
                            accentColor={accentColor}
                            isMobile={isMobile}
                            onNavigate={() => navegarA("agenda")}
                            ilustracionProximosTurnosVacio={props.ilustracionProximosTurnosVacio}
                        />
                    ) : tab === "agenda" ? (
                        <section aria-label="Mi agenda">
                            {data?.perfil?.id && <AgendaPanel baseUrl={api} accentColor={accentColor} vista={vistaAgenda}
                                empleado={{ id: data.perfil.id, slug, token, puedeCrear: puedeRegistrarTurnos }} />}
                        </section>
                    ) : tab === "servicios" ? (
                        <div style={{ display: "grid", gap: 10 }}>
                            {!puedeServicios && (
                                <div style={avisoSoloLectura}>
                                    Vista de solo lectura. El titular administra
                                    los servicios; podés quitar un servicio de
                                    tu agenda con la X.
                                </div>
                            )}
                            <div id="catalog-save-slot" style={{position:"sticky",top:66,zIndex:30}} />
                            <ServiciosManager
                                baseUrl={api}
                                accentColor={accentColor}
                                employeeMode
                                employeeCanCreate={puedeServicios}
                                iconoPlaceholderUrl={iconos.servicioPlaceholder}
                                iconoFormUrl={iconos.servicioForm}
                                iconoVacioUrl={iconos.servicioVacio}
                                iconoCheck={iconos.check}
                                iconoEditar={iconos.editar}
                                iconoEliminar={iconos.eliminar}
                                style={{
                                    minHeight: 360,
                                    opacity: puedeServicios ? 1 : 0.62,
                                }}
                            />
                        </div>
                    ) : tab === "horarios" ? (
                        <div style={{ display: "grid", gap: 10 }}>
                            {!puedeHorarios && (
                                <div style={avisoSoloLectura}>
                                    Horarios y excepciones del negocio · solo
                                    lectura.
                                </div>
                            )}
                            <div
                                aria-disabled={!puedeHorarios}
                                style={{
                                    display: "grid",
                                    gap: 14,
                                    opacity: puedeHorarios ? 1 : 0.55,
                                    pointerEvents: puedeHorarios
                                        ? "auto"
                                        : "none",
                                    filter: puedeHorarios
                                        ? "none"
                                        : "grayscale(.18)",
                                }}
                            >
                                <HorariosConfig
                                    baseUrl={api}
                                    accentColor={accentColor}
                                    employeeMode
                                    mostrarBotonGuardar={false}
                                />
                                <ExcepcionesConfig
                                    baseUrl={api}
                                    accentColor={accentColor}
                                    employeeMode
                                />
                            </div>
                        </div>
                    ) : tab === "pagos" ? (
                        <div style={{ display: "grid", gap: 10 }}>
                            {!puedePagos && (
                                <div style={avisoSoloLectura}>
                                    Se muestran los medios de pago del negocio ·
                                    solo lectura.
                                </div>
                            )}
                            <div
                                aria-disabled={!puedePagos}
                                style={{
                                    display: "grid",
                                    gap: 14,
                                    opacity: puedePagos ? 1 : 0.55,
                                    pointerEvents: puedePagos ? "auto" : "none",
                                    filter: puedePagos
                                        ? "none"
                                        : "grayscale(.18)",
                                }}
                            >
                                <MercadoPagoConexion
                                    key={`mp-${puedePagos ? "editable" : "readonly"}`}
                                    baseUrl={api}
                                    employeeMode
                                    allowPersonalAccount={puedePagos}
                                    logoMP={iconos.logoMercadoPago}
                                    logoTransferencia={iconos.logoTransferencia}
                                    logoEfectivo={iconos.logoEfectivo}
                                    mpClientId={props.mpClientId}
                                />
                                <ConfigPagos
                                    key={`pagos-${puedePagos ? "editable" : "readonly"}`}
                                    baseUrl={api}
                                    accentColor={accentColor}
                                    employeeMode
                                    mpClientId={props.mpClientId}
                                />
                            </div>
                        </div>
                    ) : (
                        <section style={{ display: "grid", gap: 10 }}>
                            {(data?.clientes || []).length ? (
                                data.clientes.map((c: any, i: number) => (
                                    <article
                                        key={`${c.telefono || c.email || c.nombre}-${i}`}
                                        style={{
                                            ...card,
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            gap: 10,
                                        }}
                                    >
                                        <div>
                                            <div style={{ fontWeight: 700 }}>
                                                {c.nombre}
                                            </div>
                                            <div
                                                style={{
                                                    color: "#64748b",
                                                    fontSize: 12,
                                                    marginTop: 4,
                                                }}
                                            >
                                                {[c.telefono, c.email]
                                                    .filter(Boolean)
                                                    .join(" · ")}
                                            </div>
                                        </div>
                                        <div
                                            style={{
                                                color: "#8491a3",
                                                fontSize: 11,
                                                textAlign: "right",
                                            }}
                                        >
                                            {c.cantidadTurnos}{" "}
                                            {c.cantidadTurnos === 1
                                                ? "turno"
                                                : "turnos"}
                                            <br />
                                            Último:{" "}
                                            {formatoFecha(c.ultimoTurno)}
                                        </div>
                                    </article>
                                ))
                            ) : (
                                <div style={card}><PanelEmptyState>Todavía no tenés clientes registrados.</PanelEmptyState></div>
                            )}
                        </section>
                    )}
                    </SectionLoadingBoundary>
                </div>
            </main>
            {isMobile && (
                <>
                    <div
                        style={{
                            position: "fixed",
                            left: 0,
                            right: 0,
                            bottom: "calc(14px + env(safe-area-inset-bottom, 0px))",
                            display: "flex",
                            justifyContent: "center",
                            zIndex: 60,
                            pointerEvents: "none",
                        }}
                    >
                        <div
                            style={{
                                pointerEvents: "auto",
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                                background: "#fff",
                                borderRadius: 30,
                                padding: "8px 12px",
                                boxShadow:
                                    "0 10px 30px rgba(15,23,42,.18),0 2px 10px rgba(15,23,42,.08)",
                                border: "1px solid #eef1f6",
                            }}
                        >
                            <BottomNavIcon
                                id="inicio"
                                active={tab === "inicio"}
                                accentColor={accentColor}
                                onClick={() => navegarA("inicio")}
                                navIconos={navIconos}
                            />
                            {puedeServicios && <BottomNavIcon
                                id="servicios"
                                active={tab === "servicios"}
                                accentColor={accentColor}
                                onClick={() => navegarA("servicios")}
                                navIconos={navIconos}
                            />}
                            <BottomNavIcon
                                id="agenda"
                                active={tab === "agenda"}
                                accentColor={accentColor}
                                onClick={() => setMenuMobileAbierto(true)}
                                navIconos={navIconos}
                            />
                            <BottomNavMore
                                label={opcionesMobile.length ? "Más opciones" : "Cuenta"}
                                onClick={() => setMenuMobileAbierto(true)}
                            />
                        </div>
                    </div>
                    <AnimatePresence>
                        {menuMobileAbierto && (
                            <OverlayFade transition={undefined}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setMenuMobileAbierto(false)}
                                style={{
                                    position: "fixed",
                                    inset: 0,
                                    zIndex: 100,
                                    background: "rgba(15,23,42,.45)",
                                    display: "flex",
                                    alignItems: "flex-end",
                                }}
                            >
                                <motion.div
                                    initial={{ y: "100%" }}
                                    animate={{ y: 0 }}
                                    exit={{ y: "100%" }}
                                    transition={{
                                        type: "spring",
                                        stiffness: 340,
                                        damping: 34,
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    style={
                                        {
                                            width: "100%",
                                            maxHeight: "78svh",
                                            overflowY: "auto",
                                            position: "relative",
                                            background:
                                                "linear-gradient(180deg,#fbfcff 0%,#f6f7fb 100%)",
                                            borderTopLeftRadius: 24,
                                            borderTopRightRadius: 24,
                                            padding:
                                                "10px 18px calc(28px + env(safe-area-inset-bottom,0px))",
                                            boxSizing: "border-box",
                                            "--accent": accentColor,
                                        } as React.CSSProperties
                                    }
                                >
                                    <AmbientOrbs accentColor={accentColor} />
                                    <div
                                        style={{
                                            position: "relative",
                                            width: 40,
                                            height: 4,
                                            borderRadius: 2,
                                            background: "#e2e8f0",
                                            margin: "6px auto 18px",
                                        }}
                                    />
                                    <div
                                        style={{
                                            position: "relative",
                                            marginBottom: 16,
                                            paddingLeft: 4,
                                        }}
                                    >
                                        <BrandMark
                                            logoImage={props.logoImage}
                                            logoText={
                                                props.logoText || "turnits"
                                            }
                                            width={104}
                                            height={52}
                                        />
                                    </div>
                                    <div
                                        style={{
                                            position: "relative",
                                            display: "grid",
                                            gridTemplateColumns: "1fr 1fr",
                                            gap: 4,
                                        }}
                                    >
                                        {submenuAgenda()}
                                        {opcionesMobile.map((item) => (
                                            <NavButton
                                                key={item.id}
                                                item={item}
                                                active={tab === item.id}
                                                accentColor={accentColor}
                                                onClick={() => {
                                                    navegarA(item.id as any)
                                                    setMenuMobileAbierto(false)
                                                }}
                                                navIconos={navIconos}
                                            />
                                        ))}
                                    </div>
                                    <FooterEmpleado mobile />
                                </motion.div>
                            </OverlayFade>
                        )}
                    </AnimatePresence>
                </>
            )}
            <NotificacionesFlotantes
                baseUrl={api}
                accentColor={accentColor}
                isMobile={isMobile}
                abierto={mostrarNotificaciones}
                onToggle={() => setMostrarNotificaciones((v) => !v)}
                onClose={() => setMostrarNotificaciones(false)}
                iconosNotif={iconosNotificaciones}
                employeeMode
                qrSlot={
                    isMobile ? (
                        <QrFlotante
                            baseUrl={api}
                            accentColor={accentColor}
                            isMobile={isMobile}
                            inline
                            iconoPagosActivos={imagenSrc(
                                props.iconoPagosActivos
                            )}
                            iconoAgendaSinPagos={imagenSrc(
                                props.iconoAgendaSinPagos
                            )}
                        />
                    ) : null
                }
                onNavigate={(section) => {
                    if (
                        [
                            "inicio",
                            "servicios",
                            "agenda",
                            "horarios",
                            "pagos",
                        ].includes(section)
                    )
                        navegarA(section as any)
                    setMostrarNotificaciones(false)
                }}
            />
            {!isMobile && (
                <QrFlotante
                    baseUrl={api}
                    accentColor={accentColor}
                    isMobile={false}
                    iconoPagosActivos={imagenSrc(props.iconoPagosActivos)}
                    iconoAgendaSinPagos={imagenSrc(props.iconoAgendaSinPagos)}
                />
            )}
        </div>
    )
}

export { TurnitsEmpleadoPanel }
