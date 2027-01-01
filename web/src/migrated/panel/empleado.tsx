import { useSearchParams } from "react-router"
import { readEmployeeSection, readCatalogView, readScheduleView, type EmployeeSection } from "../../shared/panel-navigation"
import CobrosNegocio from "./cobros-negocio"
import { seccionesPagos, type VistaPagos } from "./secciones-pagos"
import { AgendaPanel } from "./agenda"
import PanelEmptyState from "../../components/PanelEmptyState"
import { confirmDeletion } from "../../components/confirmDeletion"
import { ServiciosManager, HorariosConfig, ExcepcionesConfig, SucursalEmpleado } from "./section-components"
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
import { motion } from "framer-motion"
import { SeccionHeader, MenuFooter_cerrarSesion, NAV_ITEMS, TurnitsDashboard_money } from "./common"
import { MenuFooterMiembro, NotificacionesFlotantes } from "./cuenta"
import { TurnitsBetaInstallPrompt, TurnitsGlobalSaveBar, QrFlotante } from "./interfaz"
import { AmbientOrbs, BrandMark, NavButton, NavSubmenu, NavSubsection, MobilePanelMenu, BottomNavIcon, BottomNavMore } from "./navigation"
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
    const [searchParams, setSearchParams] = useSearchParams()
    const tabElegida = readEmployeeSection(searchParams)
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
        if (!data || tabElegida === tab) return
        setSearchParams(previous => {
            const next = new URLSearchParams(previous)
            for (const key of ["seccion", "vista", "turno_id", "status", "reason"]) next.delete(key)
            return next
        }, { replace: true })
    }, [data, tab, tabElegida, setSearchParams])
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
    const [menuExpandido, setMenuExpandido] = React.useState<string | null>(() => readEmployeeSection(searchParams))
    const [vistaCatalogo, setVistaCatalogo] = React.useState<"servicios" | "extras" | "promociones">(() => readCatalogView(searchParams.get("vista"), true) as "servicios" | "extras" | "promociones")
    const [vistaHorarios, setVistaHorarios] = React.useState<"weekly" | "exceptions">(() => readScheduleView(searchParams.get("vista")))
    const [vistaPagos, setVistaPagos] = React.useState<VistaPagos>(() => seccionesPagos.find(item => item.id !== "costos" && item.id === searchParams.get("vista"))?.id || "metodos")
    const [vistaAgenda, setVistaAgenda] = React.useState<"calendario" | "turnos">(() => searchParams.get("vista") === "calendario" ? "calendario" : "turnos")
    React.useEffect(() => {
        const view = searchParams.get("vista")
        if (tabElegida === "agenda") setVistaAgenda(view === "calendario" ? "calendario" : "turnos")
        if (tabElegida === "servicios") setVistaCatalogo(readCatalogView(view, true) as "servicios" | "extras" | "promociones")
        if (tabElegida === "horarios") setVistaHorarios(readScheduleView(view))
        if (tabElegida === "pagos") setVistaPagos(seccionesPagos.find(item => item.id !== "costos" && item.id === view)?.id || "metodos")
    }, [searchParams, tabElegida])
    const rootRef = React.useRef<HTMLDivElement>(null)
    const summaryRequest = React.useRef(0)
    const summaryAbort = React.useRef<AbortController | null>(null)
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
        const request = ++summaryRequest.current
        summaryAbort.current?.abort()
        const controller = new AbortController()
        summaryAbort.current = controller
        try {
            const res = await fetch(
                `${api}/empleado/${encodeURIComponent(slug)}/resumen`,
                { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal }
            )
            const body = await res.json().catch(() => ({}))
            if (controller.signal.aborted || request !== summaryRequest.current) return
            if (!res.ok || !body.success) {
                if ([401, 403].includes(res.status)) setData(null)
                throw new Error(body.error || "No se pudo cargar tu panel.")
            }
            setData(body)
            setError("")
        } catch (e: any) {
            if (!controller.signal.aborted && request === summaryRequest.current)
                setError(e.message || "No se pudo cargar tu panel.")
        } finally {
            if (!controller.signal.aborted && request === summaryRequest.current) setLoading(false)
        }
    }, [api, slug, token])

    // Los permisos pueden cambiar mientras el empleado mantiene la sesión
    // abierta. Volver a consultar el perfil al navegar hace visible el cambio
    // al entrar a cada sección, sin reiniciar la app ni esperar al polling.
    const navegarA = (
        seccion: EmployeeSection, vista?: string, turnoId?: string
    ) => {
        if (!secciones[seccion]) return
        setMenuExpandido(seccion)
        const views = { agenda: vistaAgenda, servicios: vistaCatalogo, horarios: vistaHorarios, pagos: vistaPagos }
        setSearchParams(previous => {
            const next = new URLSearchParams(previous)
            if (seccion === "inicio") next.delete("seccion")
            else next.set("seccion", seccion)
            const nextView = vista || views[seccion as keyof typeof views]
            if (nextView) next.set("vista", nextView)
            else next.delete("vista")
            next.delete("turno_id")
            if (seccion === "agenda" && turnoId) next.set("turno_id", turnoId)
            if (["mp_success", "mp_error"].includes(next.get("status") || "")) {
                next.delete("status")
                next.delete("reason")
            }
            return next
        }, { replace: true })
        void cargar()
    }

    React.useEffect(() => {
        const refrescar = () => {
            if (document.visibilityState === "hidden") return
            void cargar()
        }
        refrescar()
        const intervalo = window.setInterval(refrescar, 30_000)

        window.addEventListener("pageshow", refrescar)
        window.addEventListener("turno_actualizado", refrescar)
        document.addEventListener("visibilitychange", refrescar)
        return () => {
            ++summaryRequest.current
            summaryAbort.current?.abort()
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
    const submenu = {
        agenda: [
            { id: "calendario", label: "Calendario", icon: "/assets/panel-nav/agenda-calendar.svg", open: () => setVistaAgenda("calendario") },
            { id: "turnos", label: "Turnos", icon: "/assets/panel-nav/agenda-appointments.svg", open: () => setVistaAgenda("turnos") },
        ],
        servicios: [
            { id: "servicios", label: "Mis Servicios", icon: "/assets/panel-nav/ant-design_product-outlined.svg", open: () => setVistaCatalogo("servicios") },
            { id: "extras", label: "Productos", icon: "/assets/panel-nav/ix_product-management.svg", open: () => setVistaCatalogo("extras") },
            { id: "promociones", label: "Promociones", icon: "/assets/panel-nav/hugeicons_sale-tag-01.svg", open: () => setVistaCatalogo("promociones") },
        ],
        horarios: [
            { id: "weekly", label: "Horario semanal", icon: "/assets/panel-nav/hugeicons_time-quarter-02.svg", open: () => setVistaHorarios("weekly") },
            { id: "exceptions", label: "Excepciones laborales", icon: "/assets/panel-nav/fa7-regular_calendar-alt.svg", open: () => setVistaHorarios("exceptions") },
        ],
        pagos: seccionesPagos.filter(item => item.id !== "costos").map(item =>
            ({ id: item.id, label: item.titulo, icon: item.icono, open: () => setVistaPagos(item.id) })),
    }
    const vistas = { agenda: vistaAgenda, servicios: vistaCatalogo, horarios: vistaHorarios, pagos: vistaPagos }
    const renderNavItems = () => items.map(item => {
        const opciones = submenu[item.id as keyof typeof submenu]
        const abierto = menuExpandido === item.id
        const abrir = (vista?: string) => {
            navegarA(item.id as typeof tab, vista)
            setMenuMobileAbierto(false)
        }
        return <div key={item.id}>
            <NavButton item={item} active={tab === item.id} accentColor={accentColor} navIconos={navIconos}
                showChevron={!!opciones} chevronDown={abierto}
                onClick={opciones ? () => setMenuExpandido(abierto ? null : item.id) : () => abrir()} />
            {opciones && <NavSubmenu open={abierto}>
                {opciones.map(({ id, label, icon, open }) =>
                    <NavSubsection key={id} label={label} icon={icon} selected={tab === item.id && vistas[item.id as keyof typeof vistas] === id}
                        onClick={() => { open(); abrir(id) }} />)}
            </NavSubmenu>}
        </div>
    })
    const inicio = data?.inicio
    const inicioStats = React.useMemo(() => ({
        ...inicio?.stats,
        turnosMes: inicio?.turnos,
        ventas: { volumenMes: inicio?.ingresos },
        clientesNuevos: inicio?.clientes,
        comisionPromedio: inicio?.comision_promedio ?? inicio?.ticket_promedio ?? null,
    }), [inicio])
    const titulo = tab === "equipo" ? "Mi sucursal" : tab === "servicios" && vistaCatalogo === "servicios" ? "Servicios"
        : submenu[tab as keyof typeof submenu]?.find(item => item.id === vistas[tab as keyof typeof vistas])?.label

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
                        {renderNavItems()}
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
                    {titulo && tab !== "pagos" && <SeccionHeader title={titulo} isMobile={isMobile} />}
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
                    ) : !data ? (
                        <div style={{ textAlign: "center", padding: 24 }}>
                            <button type="button" onClick={() => void cargar()}>Reintentar</button>
                        </div>
                    ) : tab === "equipo" ? (
                        <SucursalEmpleado api={api} slug={slug} token={token}/>
                    ) : tab === "inicio" ? (
                        <TurnitsDashboard_Content
                            employee
                            stats={inicioStats}
                            accentColor={accentColor}
                            isMobile={isMobile}
                            onNavigate={() => navegarA("agenda", "turnos")}
                            ilustracionProximosTurnosVacio={props.ilustracionProximosTurnosVacio}
                        />
                    ) : tab === "agenda" ? (
                        <section aria-label="Mi agenda">
                            {data?.perfil?.id && <AgendaPanel key={vistaAgenda} baseUrl={api} accentColor={accentColor} vista={vistaAgenda} turnoInicial={searchParams.get("turno_id") || undefined}
                                empleado={{ id: data.perfil.id, slug, token, puedeCrear: puedeRegistrarTurnos }} />}
                        </section>
                    ) : tab === "servicios" ? (
                        <div style={{ display: "grid", gap: 10 }}>
                            <div id="catalog-save-slot" style={{position:"sticky",top:66,zIndex:30}} />
                            <ServiciosManager
                                baseUrl={api}
                                accentColor={accentColor}
                                employeeMode
                                employeeCanCreate={puedeServicios}
                                initialView={vistaCatalogo}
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
                        <div data-schedule-view={vistaHorarios}>
                            <HorariosConfig baseUrl={api} accentColor={accentColor} employeeMode mostrarBotonGuardar={false} />
                            <ExcepcionesConfig baseUrl={api} accentColor={accentColor} employeeMode />
                        </div>
                    ) : tab === "pagos" ? (
                        <CobrosNegocio vista={vistaPagos} baseUrl={api} iconos={iconos} isMobile={isMobile} employeeMode />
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
                                onClick={() => { setMenuExpandido("servicios"); setMenuMobileAbierto(true) }}
                                navIconos={navIconos}
                            />}
                            <BottomNavIcon
                                id="agenda"
                                active={tab === "agenda"}
                                accentColor={accentColor}
                                onClick={() => { setMenuExpandido("agenda"); setMenuMobileAbierto(true) }}
                                navIconos={navIconos}
                            />
                            <BottomNavMore
                                label="Más opciones"
                                onClick={() => setMenuMobileAbierto(true)}
                            />
                        </div>
                    </div>
                    <MobilePanelMenu open={menuMobileAbierto} onClose={() => setMenuMobileAbierto(false)}
                        logoImage={props.logoImage} logoText={props.logoText || "turnits"} accentColor={accentColor} footer={<FooterEmpleado mobile />}>
                        {renderNavItems()}
                    </MobilePanelMenu>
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
                onNavigate={(section, notification) => {
                    if (
                        [
                            "inicio",
                            "servicios",
                            "agenda",
                            "horarios",
                            "pagos",
                        ].includes(section)
                    )
                        navegarA(section as EmployeeSection, section === "agenda" ? "turnos" : undefined, section === "agenda" ? String(notification?.data?.turno_id || "") : undefined)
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
