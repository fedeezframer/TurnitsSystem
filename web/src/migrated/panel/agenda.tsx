import { ClienteManual, datosCliente, HorasManuales, SugerenciasClienteManual, useSugerenciasClienteManual, type CampoClienteManual } from "./TurnoManualRapido"
import { payloadNombreCliente, type ClienteAgenda } from "./cliente-agenda"
import { manualPhoneNumber, ManualPhoneField } from "./TurnoManualTelefono"
import { ManualProductPicker, ManualServicePicker } from "./TurnoManualCatalogo"
import { importeParcial, recibidoVacio, TurnoManualPago } from "./TurnoManualPago"
import { medioCobroEtiqueta, pagoManualPayload } from "./finance-display"
import { CobroTurno, type EstadoCobro } from "./CobroTurno"
import { confirmarCobroAnulado, type CobroAlAnular } from "./ConfirmarCobroAnulado"
import { useAgendaMembershipPayments } from "./membership-payment-review"
import { CopiarLinkReprogramacion, AgendaFechaFiltro, AgendaPanel_Layout, AgendaReservaDetalle, AgendaTurnos, type Turno, accionesTurno, finAgendaTurno, useAgendaClock } from "./agenda-dias"
import { confirmDeletion } from "../../components/confirmDeletion"
import { BackButton } from "../../components/BackButton"
import LoadingRunner, { InlineLoading } from "../../components/LoadingRunner"
import { ComprobantePanel } from "./ComprobantePanel"
import whatsappLogo from "../../components/whatsapp-icon.svg"
import { validInternationalPhone, validNationalPhone } from "../../shared/phone-policy.js"
import { appConfig } from "../../config"
import { useBranchAdmin } from "../../components/BranchAdmin"
import * as React from "react"
import {
    useState,
    useEffect,
    useRef,
    useCallback,
    useLayoutEffect,
} from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { fetchPanelRead } from "../../shared/panel-requests"
import "./agenda-manual.css"
import './perfil.css'
import { AgendaPanel_useContainerWidth, AgendaPanel_getSlug, AgendaPanel_getToken, AgendaPanel_filtrarPasados, AgendaPanel_esPendienteAprobacion, AgendaPanel_hoyISO, AgendaPanel_cleanTel, AgendaPanel_formatFecha, AgendaPanel_wrapperBase, AgendaPanel_mockDias, AgendaPanel_globalCSS, AgendaPanel_FONT_BODY, AgendaPanel_SURFACE, AgendaPanel_HAIRLINE, AgendaPanel_INK, AgendaPanel_FONT_DISPLAY, AgendaPanel_SLATE, AgendaPanel_tieneExtras, AgendaPanel_GHOST, AgendaPanel_extrasLabel, AgendaPanel_metodoPagoLabel, AgendaPanel_formatMonto, AgendaPanel_estadoPagoLabel, AgendaPanel_labelStyle, AgendaPanel_inputStyle, AgendaPanel_tieneReprogramacionPendiente, AgendaPanel_faltaProfesional, AgendaPanel_formatFechaParts } from "./common"

function reprogramacionVencida(modal: any, ahora = Date.now()) {
    const propuesta = modal?.turno?.reprogramacion_pendiente
    if (!propuesta) return false
    const instante = (fecha: string, hora: string) => Date.parse(`${fecha}T${String(hora || "").slice(0, 5)}:00-03:00`)
    return instante(modal.fecha, modal.turno.hora) <= ahora
        || instante(propuesta.fecha_propuesta, propuesta.hora_propuesta) <= ahora
}

type ResumenCobro = { cobrado_centavos: number; computado_centavos: number; estado_cobro: EstadoCobro | null; cobro_estimado?: boolean; medio_cobro?: string | null }

async function registrarAsistencia(baseUrl: string, slug: string, token: string, id: string, ausente: boolean, completado = false, cobro_final?: CobroAlAnular, turnoEsperado?: { fecha: string; hora: string; estado: string }) {
    const url = baseUrl.replace(/\/+$/, "") + "/admin/turnos/" + encodeURIComponent(slug) + "/" + encodeURIComponent(id) + "/asistencia"
    const response = await fetch(url, {
        method: "PUT", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ ausente, completado, cobro_final, turnoEsperado }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.success) throw Error(data?.error || "No pudimos actualizar la asistencia.")
    return data.cobro as ResumenCobro | undefined
}

const avisoImporte = new Intl.NumberFormat("es-AR", { style:"currency", currency:"ARS", minimumFractionDigits:0, maximumFractionDigits:2 })

function AgendaPanel(props: any) {
    const branchAdmin = useBranchAdmin()
    const ahora = useAgendaClock()
    const {
        baseUrl = appConfig.apiUrl,
        accentColor = "#22c55e",
        colorPendiente = "#F59E0B",
        colorReprogramacion = "#3B82F6",
        colorSinProfesional = "#8B5CF6",
        iconoReprogramacion,
        columnasDias = 2,
        vista = "calendario",
        turnoInicial,
        empleado,
        style,
    } = props

    const esEmpleado = Boolean(empleado)
    const puedeGestionarTurnos = !esEmpleado || empleado?.puedeCrear === true
    // The server already scopes employee agendas; keep the controls scoped too.
    const puedeGestionarTurno = (turno: Turno) => puedeGestionarTurnos && (!esEmpleado || String(turno.equipo_id) === String(empleado.id))
    const slugAgenda = () => empleado?.slug || AgendaPanel_getSlug()
    const tokenAgenda = () => empleado?.token || AgendaPanel_getToken()
    const calendario = vista === "calendario"
    const membershipPayments = useAgendaMembershipPayments(baseUrl, !calendario && !branchAdmin && !esEmpleado)
    const containerRef = React.useRef<HTMLDivElement>(null)
    const containerWidth = AgendaPanel_useContainerWidth(containerRef)

    // Breakpoints basados en el contenedor, no en window
    const isMobile = containerWidth < 480
    const isTablet = containerWidth >= 480 && containerWidth < 700

    // En mobile mostramos todo en columna (Hoy arriba, días abajo)
    // En tablet/desktop mantenemos layout horizontal
    const colsDias = isMobile
        ? 1
        : isTablet
          ? Math.min(columnasDias, 2)
          : columnasDias
    const hoyWidth = isMobile ? "100%" : isTablet ? 160 : 180

    const [fechaConsulta, setFechaConsulta] = useState("")
    const [today,setToday] = React.useState(AgendaPanel_hoyISO)
    const [historial, setHistorial] = React.useState(false)
    const [dias, setDias] = React.useState<any[]>([])
    const [sucursales,setSucursales]=React.useState<any[]>([])
    const [sucursalFiltro,setSucursalFiltro]=React.useState('todas')
    const [principalNombre,setPrincipalNombre]=React.useState('Sede principal')
    React.useEffect(()=>{if(branchAdmin || esEmpleado)return;let alive=true;const slug=slugAgenda(),token=tokenAgenda();if(slug && token)fetch(`${baseUrl.replace(/\/+$/,'')}/admin/sucursales/${slug}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(alive && d?.premium && d?.habilitado){setSucursales(d.sucursales || []);setPrincipalNombre(d.principal?.nombre || 'Sede principal')}}).catch(()=>{});return()=>{alive=false}},[baseUrl,branchAdmin,esEmpleado]);
    const agendaRequestId = React.useRef(0)
    const [loading, setLoading] = React.useState(true)
    const [error, setError] = React.useState("")
    const [modal, setModal] = React.useState<any>(null)
    const abiertoPorEnlace = React.useRef<string>()
    React.useEffect(() => {
        if (!turnoInicial) { abiertoPorEnlace.current = undefined; return }
        if (abiertoPorEnlace.current === turnoInicial) return
        for (const dia of dias) {
            const turno = dia.turnos.find((item: { id: string }) => item.id === turnoInicial)
            if (!turno) continue
            abiertoPorEnlace.current = turnoInicial
            abrirTurno(turno, dia.fecha)
            break
        }
    }, [turnoInicial, dias])
    const [reprogramacionExpirada, setReprogramacionExpirada] = React.useState(false)
    React.useEffect(() => {
        if (!modal?.turno?.reprogramacion_pendiente) return
        const actualizar = () => setReprogramacionExpirada(reprogramacionVencida(modal))
        actualizar()
        const timer = window.setInterval(actualizar, 1000)
        return () => window.clearInterval(timer)
    }, [modal])
    const [cancelando, setCancelando] = React.useState(false)
    const [cancelOk, setCancelOk] = React.useState(false)
    const [cancelError, setCancelError] = React.useState("")
    const [accionTurno, setAccionTurno] = useState<{ id?: string; mensaje?: string; error?: boolean }>({})

    // ─── NUEVO: alta manual de turnos (los que se acuerdan por fuera
    // de la app: WhatsApp, en persona, teléfono). Solo nombre, día,
    // hora y servicio. Pega contra POST /admin/turnos/manual.
    const [servicios, setServicios] = React.useState<any[]>([])
    const [serviciosCargando, setServiciosCargando] = React.useState(false)
    const serviciosRequest = useRef(0)

    // ─── NUEVO: equipo del negocio, para poder asignar/reasignar el
    // profesional de un turno directo desde el modal de la agenda
    // (por ejemplo, turnos donde el cliente eligió "Cualquiera" al
    // reservar y quedaron sin profesional asignado). Solo tiene
    // sentido mostrar el selector si hay más de un integrante.
    const [equipo, setEquipo] = React.useState<any[]>([])
    const [asignandoProfesional, setAsignandoProfesional] =
        React.useState(false)
    const [asignarProfesionalError, setAsignarProfesionalError] =
        React.useState("")
    // Se usa tanto para el selector del modal como para resaltar, en
    // las cards de la agenda, los turnos ya aprobados sin profesional.
    // No aplica si el negocio tiene un solo integrante.
    const resaltarSinProfesional = equipo.length > 1

    const [nuevo, setNuevo] = React.useState<any>(null)
    const borradorTurno = useRef<typeof nuevo>(null)
    const [porcentajeSena, setPorcentajeSena] = useState(30)
    const dialogoNuevo = useRef<HTMLDialogElement>(null)
    const [permiteCorreo, setPermiteCorreo] = useState<boolean | null>(null)
    const [nuevoGuardando, setNuevoGuardando] = React.useState(false)
    const [nuevoError, setNuevoError] = React.useState("")
    const [nuevoOk, setNuevoOk] = React.useState(false)
    const [contactoAbierto, setContactoAbierto] = useState(false)
    const contactoId = React.useId()
    const nombreClienteId = React.useId()
    const [campoCliente, setCampoCliente] = useState<CampoClienteManual | null>(null)
    const clientesUrl = esEmpleado || !nuevo ? "" : baseUrl.replace(/\/+$/, "") + "/admin/clientes/" + encodeURIComponent(slugAgenda())


    const [gestionUrl, setGestionUrl] = useState("")
    const [linkCopiado, setLinkCopiado] = useState(false)
    const nuevoGuardandoRef = React.useRef(false)

    // ─── estado de comprobante + aprobación de pago manual ─────
    const [comprobante, setComprobante] = React.useState<{
        url: string
        loading: boolean
        error: string
    }>({ url: "", loading: false, error: "" })
    const [aprobando, setAprobando] = React.useState(false)
    const [aprobarOk, setAprobarOk] = React.useState(false)
    const [aprobarError, setAprobarError] = React.useState("")

    // ─── NUEVO: estado de aprobación/rechazo de REPROGRAMACIÓN ──
    // (distinto del bloque de arriba: esto resuelve la solicitud
    // de cambio de fecha/hora, no el pago del turno)
    const [reprogramando, setReprogramando] = React.useState(false)
    const [reprogramandoAccion, setReprogramandoAccion] = React.useState("")
    const [reprogramarOk, setReprogramarOk] = React.useState<
        "" | "aprobada" | "rechazada"
    >("")
    const [reprogramarError, setReprogramarError] = React.useState("")
    // NUEVO: guard sincrónico contra doble clic/doble submit. El estado
    // `reprogramando` de arriba solo se refleja en el DOM después de un
    // re-render, así que un doble clic muy rápido podía disparar la
    // función dos veces: la primera resolvía la solicitud, la segunda
    // pegaba contra un id que ya no estaba "pendiente" → el backend
    // respondía "Solicitud no encontrada o ya resuelta." Un ref se lee
    // y escribe al toque, sin esperar al render, así que corta el
    // segundo intento antes de que llegue a hacer fetch.
    const reprogramandoRef = React.useRef(false)
    const aprobandoRef = React.useRef(false)
    const cancelandoRef = React.useRef(false)

    const fetchAgenda = React.useCallback(async () => {
        const requestId = ++agendaRequestId.current
        const slug = slugAgenda()
        const token = tokenAgenda()
        if (!slug || !token) {
            setError("Sin sesión.")
            setLoading(false)
            return
        }
        const api = baseUrl.replace(/\/+$/, "")
        try {
            const params = new URLSearchParams()
            let turnoPendiente: string | undefined
            try { turnoPendiente = sessionStorage.getItem("turnits.otturn.created_turn_id") || undefined } catch {}
            const turnoFoco = turnoPendiente || turnoInicial
            if (historial) params.set("historial", "1")
            if (!calendario || fechaConsulta) {
                params.set("vista", "turnos")
                params.set("estados", "1")
            }
            if (fechaConsulta && !turnoPendiente) params.set("fecha", fechaConsulta)
            if (turnoFoco) params.set("turno_id", turnoFoco)
            const res = await fetch(api + "/agenda/" + encodeURIComponent(slug) + (params.size ? "?" + params : ""), {
                headers: { Authorization: `Bearer ${token}` },
                cache: "no-store",
            })
            if (res.status === 401 || res.status === 403) {
                if (requestId === agendaRequestId.current) {
                    if (esEmpleado) { setDias([]); setModal(null) }
                    setError(res.status === 401 ? "Sesión expirada." : "No tenés acceso a esta agenda.")
                    setLoading(false)
                }
                return
            }
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data = await res.json()
            if (data.success && requestId === agendaRequestId.current) {
                setToday(data.hoy || AgendaPanel_hoyISO())
                const diasActualizados = data.dias || []
                if (turnoPendiente && diasActualizados.some((dia: any) => dia.turnos?.some((turno: any) => turno.id === turnoPendiente))) {
                    setFechaConsulta("")
                    try { if (sessionStorage.getItem("turnits.otturn.created_turn_id") === turnoPendiente) sessionStorage.removeItem("turnits.otturn.created_turn_id") } catch {}
                }
                setDias(diasActualizados)
                setModal((actual: any) => {
                    if (!actual) return actual
                    const dia = diasActualizados.find((item: any) =>
                        esEmpleado ? item.turnos.some((turno: Turno) => turno.id === actual.turno.id) : item.fecha === actual.fecha)
                    const turno = dia?.turnos.find((item: Turno) => item.id === actual.turno.id)
                    return turno ? { ...actual, fecha: dia.fecha, turno } : esEmpleado ? null : actual
                })
                setError("")
            }
        } catch {
            if (requestId === agendaRequestId.current)
                setError("Error de conexión.")
        } finally {
            if (requestId === agendaRequestId.current) setLoading(false)
        }
    }, [baseUrl, calendario, historial, fechaConsulta, turnoInicial, empleado?.id, empleado?.slug, empleado?.token])

    React.useEffect(() => {
        if (false) {
            setLoading(false)
            return
        }
        let retries = 0
        const tryInit = () => {
            if (slugAgenda() && tokenAgenda()) {
                fetchAgenda()
                return
            }
            if (++retries >= 10) {
                setError("Sin sesión.")
                setLoading(false)
                return
            }
            setTimeout(tryInit, 300)
        }
        tryInit()
    }, [fetchAgenda])

    // ─── Equipo del negocio (para el selector de "asignar profesional"
    // en el modal). No es crítico para ver la agenda, así que un error
    // acá no bloquea nada: el selector simplemente no aparece.
    React.useEffect(() => {
        if (esEmpleado) return
        const slug = slugAgenda()
        const token = tokenAgenda()
        if (!slug || !token) return
        const api = baseUrl.replace(/\/+$/, "")
        fetch(`${api}/admin/equipo/${slug}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-cache",
        })
            .then((r) => r.json())
            .then((data) => {
                const lista = (data?.equipo || []).filter(
                    (m: any) => m.activo !== false
                )
                setEquipo(lista)
            })
            .catch(() => {})
    }, [baseUrl, calendario, esEmpleado])

    React.useEffect(() => {
        const refrescar = () => {
            if (document.visibilityState !== "hidden") fetchAgenda()
        }
        const intervalo = setInterval(refrescar, 20_000)

        window.addEventListener("pageshow", refrescar)
        window.addEventListener("turno_actualizado", refrescar)
        document.addEventListener("visibilitychange", refrescar)
        return () => {
            clearInterval(intervalo)

            window.removeEventListener("pageshow", refrescar)
            window.removeEventListener("turno_actualizado", refrescar)
            document.removeEventListener("visibilitychange", refrescar)
        }
    }, [fetchAgenda])

    // La URL temporal del comprobante se pide al abrir una reserva por transferencia.
    React.useEffect(() => {
        setAprobarOk(false)
        setAprobarError("")
        setComprobante({ url: "", loading: false, error: "" })
        setReprogramarOk("")
        setReprogramarError("")
        setAsignarProfesionalError("")

        if (modal?.turno.metodo_pago !== "transferencia" || modal.turno.tiene_comprobante === false) return
        const slug = encodeURIComponent(slugAgenda())
        const token = tokenAgenda()
        const api = baseUrl.replace(/\/+$/, "")
        const controller = new AbortController()

        setComprobante({ url: "", loading: true, error: "" })
        fetch(
            `${api}/${esEmpleado ? "empleado/" + slug : "admin"}/turnos/${encodeURIComponent(modal.turno.id)}/comprobante?slug=${slug}`,
            { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
        ).then(async response => {
            const data = await response.json()
            if (!response.ok || !data.success || !data.url) throw Error(data.error || "No se pudo cargar el comprobante.")
            if (!controller.signal.aborted) setComprobante({ url: data.url, loading: false, error: "" })
        }).catch(error => {
            if (!controller.signal.aborted) setComprobante({ url: "", loading: false, error: error.message || "No se pudo cargar el comprobante." })
        })

        return () => controller.abort()
    }, [modal?.turno.id, modal?.turno.metodo_pago, baseUrl])

    // ─── Al abrir/cerrar el overlay del turno, avisamos al menú
    // rápido de teléfono (override withMenuSlideOut) mediante el
    // evento "framer-trigger" con detail.event = "agenda-menu" |
    // "agenda-menu-close" — nombre exclusivo para no chocar con el
    // evento "menu" que abre el menú grande en otro lado.
    React.useEffect(() => {
        if (typeof window === "undefined") return
        ;(window as any).__turnitsAgendaModalAbierto = !!(modal || nuevo)
        window.dispatchEvent(
            new CustomEvent("framer-trigger", {
                detail: {
                    event: modal || nuevo ? "agenda-menu" : "agenda-menu-close",
                },
            })
        )
        return () => {
            ;(window as any).__turnitsAgendaModalAbierto = false
        }
    }, [modal, nuevo])

    const cancelarTurno = async (id: string, cobro_final?: CobroAlAnular, turnoEsperado?: { fecha: string; hora: string; estado: string }) => {
        const slug = slugAgenda()
        const token = tokenAgenda()
        const api = baseUrl.replace(/\/+$/, "")
        const res = await fetch(api + "/turnos/" + encodeURIComponent(id), {
            method: "PUT",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify({ estado: "cancelado", slug, cobro_final, turnoEsperado }),
        })
        const data = await res.json().catch(() => null)
        if (!res.ok || !data?.success) throw Error(data?.error || "No se pudo cancelar el turno.")
        const cambios = { ...data.cobro, estado: "cancelado", gestion_url: null, reprogramacion_pendiente: null }
        if (!calendario) setModal((actual: any) => actual?.turno.id === id ? {
            ...actual, turno: { ...actual.turno, ...cambios },
        } : actual)
        setDias(anteriores => anteriores.map(dia => ({
            ...dia, turnos: dia.turnos.flatMap((turno: Turno) => {
                if (turno.id !== id) return [turno]
                return calendario && !fechaConsulta ? [] : [{ ...turno, ...cambios }]
            }),
        })).filter(dia => dia.turnos.length))
        window.dispatchEvent(new CustomEvent("turno_actualizado", { detail: { id } }))
    }

    const handleCancelar = async () => {
        if (!modal || cancelandoRef.current || !puedeRevisarPago) return
        const permiso = accionesTurno(modal.turno, modal.fecha, !branchAdmin)
        if (!permiso.cancelar) { setCancelError(permiso.motivo); return }
        const id = modal.turno.id
        cancelandoRef.current = true
        setCancelando(true)
        setCancelError("")
        try {
            await cancelarTurno(id, undefined, { fecha: modal.fecha, hora: modal.turno.hora, estado: modal.turno.estado })
            setCancelOk(true)
            setTimeout(() => {
                setModal((actual: any) => actual?.turno.id === id ? null : actual)
                setCancelOk(false)
            }, 1400)
        } catch (error) {
            setCancelError(error instanceof Error ? error.message : "No se pudo cancelar el turno.")
        } finally {
            setCancelando(false)
            cancelandoRef.current = false
        }
    }

    // ─── Asignar/reasignar el profesional de un turno (PUT /turnos/:id
    // con equipo_id). Pensado sobre todo para turnos que llegaron sin
    // profesional asignado porque el cliente eligió "Cualquiera" al
    // reservar: el dueño lo puede repartir a mano acá.
    const handleAsignarProfesional = async (equipoIdElegido: string) => {
        if (!modal || esEmpleado || !puedeRevisarPago) return
        if (false) return
        setAsignandoProfesional(true)
        setAsignarProfesionalError("")
        const slug = slugAgenda()
        const token = tokenAgenda()
        const api = baseUrl.replace(/\/+$/, "")
        try {
            const res = await fetch(`${api}/turnos/${modal.turno.id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ equipo_id: equipoIdElegido, slug }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                const equipoIdNuevo = data.turno?.equipo_id ?? equipoIdElegido
                const equipoNombreNuevo =
                    data.turno?.equipo_nombre ||
                    equipo.find((m: any) => m.id === equipoIdElegido)?.nombre ||
                    ""
                setDias((prev) =>
                    prev.map((d) => ({
                        ...d,
                        turnos: d.turnos.map((t: any) =>
                            t.id === modal.turno.id
                                ? {
                                      ...t,
                                      equipo_id: equipoIdNuevo,
                                      equipo_nombre: equipoNombreNuevo,
                                  }
                                : t
                        ),
                    }))
                )
                window.dispatchEvent(
                    new CustomEvent("turno_actualizado", {
                        detail: { id: modal.turno.id },
                    })
                )
                setModal((prev: any) =>
                    prev
                        ? {
                              ...prev,
                              turno: {
                                  ...prev.turno,
                                  equipo_id: equipoIdNuevo,
                                  equipo_nombre: equipoNombreNuevo,
                              },
                          }
                        : prev
                )
            } else {
                setAsignarProfesionalError(
                    data.error || "No se pudo asignar el profesional."
                )
            }
        } catch {
            setAsignarProfesionalError("Error de conexión.")
        } finally {
            setAsignandoProfesional(false)
        }
    }

    // ─── Aprobar turno pendiente (transferencia/efectivo). El
    // backend (PUT /turnos/:id) ya se encarga de marcar el pago
    // como aprobado y avisar al cliente por mail/WhatsApp si
    // corresponde — acá solo reflejamos el cambio en la UI.
    const handleAprobar = async () => {
        if (!modal || !puedeRevisarPago) return
        if (false) return
        if (aprobandoRef.current) return
        aprobandoRef.current = true
        setAprobando(true)
        setAprobarError("")
        const slug = slugAgenda()
        const token = tokenAgenda()
        const api = baseUrl.replace(/\/+$/, "")
        try {
            const res = await fetch(`${api}/turnos/${modal.turno.id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ estado: "confirmado", slug }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setAprobarOk(true)
                setDias((prev) =>
                    prev.map((d) => ({
                        ...d,
                        turnos: d.turnos.map((t: any) =>
                            t.id === modal.turno.id
                                ? {
                                      ...t,
                                      estado: "confirmado",
                                      pago_estado:
                                          data.turno?.pago_estado ??
                                          t.pago_estado,
                                      monto_pagado:
                                          data.turno?.monto_pagado ??
                                          t.monto_pagado,
                                  }
                                : t
                        ),
                    }))
                )
                setModal((prev: any) =>
                    prev
                        ? {
                              ...prev,
                              turno: {
                                  ...prev.turno,
                                  estado: "confirmado",
                                  pago_estado:
                                      data.turno?.pago_estado ?? "aprobado",
                                  monto_pagado:
                                      data.turno?.monto_pagado ??
                                      prev.turno.monto_pagado,
                              },
                          }
                        : prev
                )
                window.dispatchEvent(
                    new CustomEvent("turno_actualizado", {
                        detail: { id: modal.turno.id },
                    })
                )
                fetchAgenda()
                setTimeout(() => {
                    setModal(null)
                    setAprobarOk(false)
                }, 1400)
            } else {
                setAprobarError(data.error || "No se pudo aprobar el turno.")
            }
        } catch {
            setAprobarError("Error de conexión.")
        } finally {
            setAprobando(false)
            aprobandoRef.current = false
        }
    }

    // ─── NUEVO: aprobar o rechazar una solicitud de reprogramación.
    // Pega contra PUT /admin/reprogramaciones/:id (id de la SOLICITUD,
    // no del turno). Si se aprueba, el turno puede cambiar de fecha
    // (y por lo tanto de card en el layout), así que en vez de
    // parchear el estado local a mano, volvemos a pedir toda la
    // agenda — es la forma más simple de no desincronizarnos.
    const handleReprogramacion = async (accion: "aprobar" | "rechazar") => {
        if (!modal?.turno?.reprogramacion_pendiente) return
        if (accion === "aprobar" && reprogramacionVencida(modal)) {
            setReprogramacionExpirada(true)
            return
        }
        if (reprogramandoRef.current) return
        reprogramandoRef.current = true
        setReprogramando(true)
        setReprogramandoAccion(accion)
        setReprogramarError("")
        const slug = slugAgenda()
        const token = tokenAgenda()
        const api = baseUrl.replace(/\/+$/, "")
        try {
            const res = await fetch(
                `${api}/admin/reprogramaciones/${modal.turno.reprogramacion_pendiente.id}`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ slug, accion }),
                }
            )
            const data = await res.json()
            if (res.ok && data.success) {
                setReprogramarOk(
                    accion === "aprobar" ? "aprobada" : "rechazada"
                )
                window.dispatchEvent(
                    new CustomEvent("turno_actualizado", {
                        detail: { id: modal.turno.id },
                    })
                )
                fetchAgenda()
                setTimeout(() => {
                    setModal(null)
                    setReprogramarOk("")
                }, 1400)
            } else {
                setReprogramarError(
                    data.error || "No se pudo procesar la solicitud."
                )
            }
        } catch {
            setReprogramarError("Error de conexión.")
        } finally {
            setReprogramando(false)
            setReprogramandoAccion("")
            reprogramandoRef.current = false
        }
    }

    // ─── NUEVO: alta manual ────────────────────────────────────
    const [falloServicios, setFalloServicios] = useState(false)
    const fetchServicios = React.useCallback(async (equipoId = "") => {
        const slug = slugAgenda()
        if (!slug) return
        setFalloServicios(false)
        const request = ++serviciosRequest.current
        setServiciosCargando(true)
        setServicios([])
        const api = baseUrl.replace(/\/+$/, "")
        try {
            const path = branchAdmin && !equipoId ? "admin/servicios" : "servicios"
            const query = equipoId ? "?equipo_id=" + encodeURIComponent(equipoId) : ""
            const res = await fetch(`${api}/${path}/${slug}${query}`, {
                ...(branchAdmin ? {headers:{Authorization:`Bearer ${tokenAgenda()}`}} : {}),
                cache: "no-cache",
            })
            const data = await res.json()
            if (!res.ok || !data.success || !Array.isArray(data.servicios)) throw Error("Servicios no disponibles")
            if (request === serviciosRequest.current) {
                const disponibles = (data.servicios || []).filter((service: any) => service.activo !== false && service.activo !== "false")
                setServicios(disponibles)
                setNuevo((prev: any) => {
                    if (!prev) return prev
                    if (disponibles.length === 1 && !prev.servicio_id) return { ...prev, servicio_id: disponibles[0].id }
                    if (!prev.servicio_id || disponibles.some((service: any) => service.id === prev.servicio_id)) return prev
                    return { ...prev, servicio_id: "" }
                })
            }
        } catch {
            if (request === serviciosRequest.current) setFalloServicios(true)
        } finally {
            if (request === serviciosRequest.current) setServiciosCargando(false)
        }
    }, [baseUrl,branchAdmin])

    const consultaCliente = (() => {
        if (!nuevo || nuevo.clienteElegido || !campoCliente) return undefined
        if (campoCliente === "telefono") {
            const valor = contactoAbierto ? manualPhoneNumber(nuevo.telefono) : ""
            return valor ? { campo: campoCliente, valor } : undefined
        }
        const valor = (campoCliente === "email" ? nuevo.email : [nuevo.nombre, nuevo.apellido].filter(Boolean).join(" ")).trim().toLowerCase()
        if (campoCliente === "email") {
            return contactoAbierto && permiteCorreo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor) ? { campo: campoCliente, valor } : undefined
        }
        return valor.length >= 2 ? { campo: campoCliente, valor } : undefined
    })()
    const sugerenciasCliente = useSugerenciasClienteManual(clientesUrl, clientesUrl ? tokenAgenda() : "", consultaCliente)

    const seleccionarClienteManual = (cliente?: ClienteAgenda) => {
        const datos = datosCliente(cliente)
        setNuevo((actual: any) => actual ? { ...actual, ...datos } : actual)
        setCampoCliente(null)
        setNuevoError("")
        if (datos.revisarTelefono) setContactoAbierto(true)
        document.getElementById(nombreClienteId)?.focus({ preventScroll: true })
    }

    const abrirNuevo = (fechaElegida?: string) => {
        if (dialogoNuevo.current?.open || (esEmpleado && !empleado.puedeCrear)) return
        setPermiteCorreo(null)
        setGestionUrl("")
        setLinkCopiado(false)
        const slug = slugAgenda()
        const token = tokenAgenda()
        if (slug && token) {
            fetchPanelRead(baseUrl.replace(/\/+$/, "") + (esEmpleado ? "/empleado/" + encodeURIComponent(slug) + "/config" : "/settings/" + slug), {
                headers: { Authorization: "Bearer " + token },
            }).then(response => response.ok ? response.json() : null).then(data => {
                setPorcentajeSena(Number(data?.settings?.porcentaje_sena) || 30)
                setPermiteCorreo(["basico", "premium"].includes(data?.settings?.plan))
            }).catch(() => setPermiteCorreo(false))
        } else setPermiteCorreo(false)
        setNuevoError("")
        setNuevoOk(false)
        const guardado = borradorTurno.current
        const cliente = typeof props.registroRapido === "object" ? props.registroRapido : undefined
        const datos = guardado || datosCliente(cliente)
        setCampoCliente(null)
        setContactoAbierto(Boolean(datos.revisarTelefono || (datos.telefono.digits && !manualPhoneNumber(datos.telefono))))
        setNuevo(guardado ? { ...guardado, fecha: fechaElegida || guardado.fecha } : {
            solicitud_id: crypto.randomUUID(),
            recibido: recibidoVacio,
            duracion_minutos: "",
            ...datos,
            fecha: fechaElegida || fechaConsulta || today,
            hora: "",
            servicio_id: "",
            extra_cantidades: {},
            monto_extras: 0,
            equipo_id: empleado?.id || branchAdmin?.equipo_id || "",
        })
        fetchServicios(borradorTurno.current?.equipo_id ?? empleado?.id ?? branchAdmin?.equipo_id ?? "")
    }

    React.useEffect(() => {
        if (!props.registroRapido || loading || error || nuevo || calendario || esEmpleado) return
        props.onRegistroAbierto?.()
        abrirNuevo(today)
    }, [props.registroRapido, loading, error, nuevo, calendario, esEmpleado, today])

    useLayoutEffect(() => {
        const dialog = dialogoNuevo.current
        if (nuevo && dialog && !dialog.open) dialog.showModal()
    }, [nuevo])

    const cerrarNuevo = () => {
        if (nuevoGuardandoRef.current) return
        borradorTurno.current = nuevoOk ? null : nuevo
        dialogoNuevo.current?.close()
        setNuevo(null)
        setNuevoError("")
        setNuevoOk(false)
    }

    // Al tocar cualquier campo se limpia el aviso de conflicto/error
    const setCampoNuevo = (campo: string, valor: unknown) => {
        setNuevo((prev: any) => {
            if (!prev) return prev
            const cambios = campo === "servicio_id" || campo === "equipo_id" ? { duracion_minutos: "" } : {}
            return { ...prev, ...cambios, [campo]: valor }
        })
        if (campo === "equipo_id" && typeof valor === "string") fetchServicios(valor)
        setNuevoError("")
    }

    const servicioElegido = servicios.find(servicio => servicio.id === nuevo?.servicio_id)
    const duracionVariable = !!servicioElegido?.duracion_variable
    const precioManual = Number(servicioElegido?.precio || 0) + (nuevo?.monto_extras || 0)

    const totalCentavos = Math.round(precioManual * 100)
    const pagoManual = nuevo && totalCentavos > 0 ? nuevo.recibido : recibidoVacio
    const anticipo = importeParcial(pagoManual, precioManual, porcentajeSena)
    const recibido = pagoManual.modo === "total" ? totalCentavos : anticipo ?? 0
    const parcialInvalido = anticipo !== null && (anticipo <= 0 || anticipo >= totalCentavos)
    const resumenFecha = nuevo?.fecha ? new Date(nuevo.fecha + "T12:00:00Z").toLocaleDateString("es-AR", {
        weekday:"short", day:"numeric", month:"short", timeZone:"UTC"
    }) : ""
    const handleCrearManual = async () => {
        if (!nuevo) return
        if (serviciosCargando || falloServicios || permiteCorreo === null || nuevoGuardandoRef.current || nuevoOk) return
        if (parcialInvalido) {
            setNuevoError("Revisá el importe. Debe ser mayor a cero y menor al total. Para cobrar todo elegí Pago completo.")
            return
        }

        if ((!permiteCorreo || nuevo.nombre.trim()) && nuevo.nombre.trim().length < 2) {
            setNuevoError("Ingresá el nombre del cliente.")
            return
        }
        if (!nuevo.fecha) {
            setNuevoError("Elegí el día.")
            return
        }
        if (!nuevo.hora) {
            setNuevoError("Elegí la hora.")
            return
        }
        if (nuevo.servicio_id ? !servicios.some(service => service.id === nuevo.servicio_id) : servicios.length > 0) {
            setNuevoError("Elegí un servicio.")
            return
        }

        const telefono = manualPhoneNumber(nuevo.telefono)
        if (nuevo.telefono.digits && !telefono) {
            setContactoAbierto(true)
            setNuevoError("Revisá el teléfono y el país seleccionado.")
            return
        }

        nuevoGuardandoRef.current = true
        setNuevoGuardando(true)
        setNuevoError("")
        const slug = slugAgenda()
        const token = tokenAgenda()
        const api = baseUrl.replace(/\/+$/, "")
        try {
            const res = await fetch(`${api}/admin/turnos/manual`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    slug,
                    solicitud_id: nuevo.solicitud_id,
                    ...payloadNombreCliente(nuevo),
                    telefono,
                    ...(permiteCorreo && { email: nuevo.email.trim() }),
                    fecha: nuevo.fecha,
                    hora: nuevo.hora,
                    ...pagoManualPayload(pagoManual, anticipo),
                    servicio_id: nuevo.servicio_id || null,
                    duracion_minutos: duracionVariable ? Number(nuevo.duracion_minutos) : undefined,
                    extra_ids: Object.keys(nuevo.extra_cantidades),
                    extra_cantidades: nuevo.extra_cantidades,
                    equipo_id: nuevo.equipo_id || null,
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                borradorTurno.current = null
                setNuevoOk(true)
                setGestionUrl(data.gestion_url || "")
                if (fechaConsulta || (!calendario && Date.parse(nuevo.fecha + "T" + nuevo.hora + ":00-03:00") <= Date.now())) {
                    setFechaConsulta(nuevo.fecha)
                }
                window.dispatchEvent(
                    new CustomEvent("turno_actualizado", {
                        detail: { id: data.turno_id },
                    })
                )
            } else {
                setNuevoError(data.codigo === "sin_creditos"
                    ? "Revisá tu saldo en el menú de la cuenta para registrar otro turno manual."
                    : data.error || "No se pudo agendar el turno.")
            }
        } catch {
            setNuevoError("No pudimos confirmar el registro. Revisá la conexión y reintentá sin cerrar el formulario.")
        } finally {
            setNuevoGuardando(false)
            nuevoGuardandoRef.current = false
        }
    }

    if (loading && !nuevo)
        return <AgendaPanel_SkeletonAgenda accentColor={accentColor} colsDias={colsDias} isMobile={isMobile} />

    if (error && !nuevo)
        return (
            <div
                ref={containerRef}
                style={{
                    ...AgendaPanel_wrapperBase,
                    ...style,
                    justifyContent: "center",
                    alignItems: "center",
                }}
            >
                <div style={{ textAlign: "center" }}>
                    <div
                        style={{ fontSize: 26, marginBottom: 8, opacity: 0.5 }}
                    ></div>
                    <span
                        style={{
                            fontSize: 13,
                            color: "#ef4444",
                            fontFamily: AgendaPanel_FONT_BODY,
                        }}
                    >
                        {error}
                    </span>
                </div>
                <style>{AgendaPanel_globalCSS}</style>
            </div>
        )

    const puedeRevisarPago = !esEmpleado || (modal?.turno.estado === "pendiente" && ["transferencia", "efectivo"].includes(modal.turno.metodo_pago))
    const modalPendiente = modal && puedeRevisarPago
        ? AgendaPanel_esPendienteAprobacion(modal.turno)
        : false
    const modalReprogramacion = modal && !esEmpleado
        ? modal.turno.reprogramacion_pendiente
        : null
    const cambioVencido = reprogramacionExpirada || reprogramacionVencida(modal)

    const modalEquipoNombre = modal?.turno?.equipo_nombre || ""
    // El selector de "asignar profesional" solo se muestra para turnos
    // que llegaron SIN profesional asignado (el cliente eligió
    // "Cualquiera" al reservar) y el negocio tiene más de un
    // integrante entre quienes elegir. Un turno donde el cliente ya
    // eligió un profesional puntual no se puede reasignar desde acá.
    const mostrarAsignarProfesional =
        modal && !esEmpleado && resaltarSinProfesional && !modal.turno.equipo_id

    // Turno cargado a mano: no tiene teléfono ni email (las reservas
    // por la app siempre traen teléfono).
    const modalManual = !!modal && !modal.turno.telefono && !modal.turno.email

    const cobro = modal && typeof modal.turno.cobrado_centavos === "number" && <CobroTurno
        key={modal.turno.id} id={modal.turno.id} api={baseUrl.replace(/\/+$/, "")}
        slug={slugAgenda()} token={tokenAgenda()} precio={modal.turno.precio_cobrado}
        medioInicial={modal.turno.medio_cobro ?? modal.turno.metodo_pago}
        cobrado={modal.turno.cobrado_centavos} computado={modal.turno.computado_centavos} estado={modal.turno.estado_cobro} estimado={modal.turno.cobro_estimado} verificado={modal.turno.metodo_pago === "mercadopago" && modal.turno.pago_estado === "aprobado" ? Math.round(Number(modal.turno.monto_pagado || 0) * 100) : 0} porcentaje={Number(modal.turno.porcentaje_sena) || porcentajeSena}
        editable={puedeGestionarTurno(modal.turno) && !calendario && ["confirmado", "completado", "no_asistio", "cancelado"].includes(modal.turno.estado)}
        anulada={modal.turno.ausente || ["cancelado", "no_asistio"].includes(modal.turno.estado)}
        finalizado={modal.turno.estado === "completado" || (modal.turno.estado === "confirmado" && ahora >= finAgendaTurno(modal.turno, modal.fecha))}
        onCobro={(cobrado_centavos, computado_centavos, estado_cobro, medio_cobro) => {
            const id = modal.turno.id
            const cambios = { cobrado_centavos, computado_centavos, estado_cobro, cobro_estimado: false, ...(medio_cobro !== undefined && { medio_cobro }) }
            setModal((actual: any) => actual?.turno.id === id ? { ...actual, turno: { ...actual.turno, ...cambios } } : actual)
            setDias(actual => actual.map(dia => ({ ...dia, turnos: dia.turnos.map((turno: Turno) =>
                turno.id === id ? { ...turno, ...cambios } : turno) })))
            window.dispatchEvent(new CustomEvent("turno_actualizado", { detail: { id } }))
        }} />

    const permisosModal = modal && accionesTurno(modal.turno, modal.fecha, !branchAdmin)

    function actualizarAsistencia(id: string, ausente: boolean, completado: boolean, cobro?: ResumenCobro) {
        const cambios = { ...cobro, ausente, estado: ausente ? "no_asistio" : completado ? "completado" : "confirmado" }
        setModal((actual: any) => actual?.turno.id === id ? { ...actual, turno: { ...actual.turno, ...cambios } } : actual)
        setDias(actual => actual.map(dia => ({ ...dia, turnos: dia.turnos.map((turno: Turno) =>
            turno.id === id ? { ...turno, ...cambios } : turno) })))
        window.dispatchEvent(new CustomEvent("turno_actualizado", { detail: { id } }))
    }

    async function ejecutarAccion(turno: Turno, fecha: string, accion: "asistencia" | "cancelar" | "completar" | "ausente") {
        if (cancelandoRef.current || !puedeGestionarTurno(turno)) return
        // Pending offline reservations are handled by their existing approval dialog.
        if (esEmpleado && !["confirmado", "completado", "no_asistio"].includes(turno.estado || "")) return
        const permiso = accionesTurno(turno, fecha, !branchAdmin)
        if (!(accion === "cancelar" ? permiso.cancelar : permiso.asistencia)) { setAccionTurno({ mensaje: permiso.motivo, error: true }); return }
        cancelandoRef.current = true
        setAccionTurno({ id: turno.id })
        try {
            if (accion === "cancelar") {
                const requiereCobro = ["confirmado", "completado", "no_asistio"].includes(turno.estado || "")
                const cobroFinal = requiereCobro ? await confirmarCobroAnulado(turno, "cancelar", porcentajeSena) : undefined
                if (requiereCobro ? !cobroFinal : !await confirmDeletion("El turno pasará a Cancelados.", "Cancelar turno", "¿Cancelar este turno?")) {
                    setAccionTurno({})
                    return
                }
                await cancelarTurno(turno.id, cobroFinal || undefined, { fecha, hora: turno.hora, estado: turno.estado || "" })
                setAccionTurno({ mensaje: "Turno cancelado." })
            } else {
                const completado = accion === "completar"
                const ausente = accion === "ausente" || (accion === "asistencia" && !turno.ausente && turno.estado !== "no_asistio")
                const cobroFinal = ausente ? await confirmarCobroAnulado(turno, "ausente", porcentajeSena) : undefined
                if (ausente && !cobroFinal) { setAccionTurno({}); return }
                const cobroActualizado = await registrarAsistencia(baseUrl, slugAgenda(), tokenAgenda(), turno.id, ausente, completado, cobroFinal || undefined, { fecha, hora: turno.hora, estado: turno.estado || "" })
                actualizarAsistencia(turno.id, ausente, completado, cobroActualizado)
                setAccionTurno({ mensaje: ausente ? "Turno marcado como ausente." : completado ? "Turno completado." : "Ausencia quitada." })
            }
        } catch (error) {
            setAccionTurno({ mensaje: error instanceof Error ? error.message : "No pudimos actualizar el turno.", error: true })
        } finally {
            cancelandoRef.current = false
        }
    }

    const estadoModal = !modal ? null : modal.turno.estado === "cancelado" ? "cancelar"
        : modal.turno.ausente || modal.turno.estado === "no_asistio" ? "ausente"
        : modal.turno.estado === "completado" || (modal.turno.estado === "confirmado" && ahora >= finAgendaTurno(modal.turno, modal.fecha))
            ? "completar" : null
    const asistencia = modal && ahora >= finAgendaTurno(modal.turno, modal.fecha) && <div className="agenda-turn-status" role="group" aria-label="Estado del turno">
        {([["completar", "Completo"], ["ausente", "Ausente"], ["cancelar", "Cancelado"]] as const).map(([accion, etiqueta]) => (
            <button key={accion} type="button" data-status={accion} aria-pressed={estadoModal === accion}
                disabled={Boolean(accionTurno.id) || (accion === "cancelar" ? !permisosModal.cancelar : !permisosModal.asistencia)
                    || (accion === "ausente" && estadoModal === "ausente") || (accion === "completar" && modal.turno.estado === "completado" && !modal.turno.ausente)}
                onClick={() => void ejecutarAccion(modal.turno, modal.fecha, accion)}>{etiqueta}</button>
        ))}
        {accionTurno.error && <p role="alert">{accionTurno.mensaje}</p>}
    </div>

    const estadoYCobro = modal && <>
        {puedeGestionarTurno(modal.turno) && (!esEmpleado || modal.turno.estado !== "pendiente") && asistencia}
        {cobro || <dl className="agenda-reservation-facts">
            <div><dt>Importe del turno</dt><dd>{AgendaPanel_formatMonto(modal.turno.precio_cobrado)}</dd></div>
            <div><dt>Importe recibido</dt><dd>{AgendaPanel_formatMonto(modal.turno.monto_pagado)}</dd></div>
            <div><dt>Estado del pago</dt><dd>{AgendaPanel_estadoPagoLabel(modal.turno.pago_estado)}</dd></div>
        </dl>}
    </>
    const reprogramacionLink = modal?.turno.gestion_url && <CopiarLinkReprogramacion key={modal.turno.id} url={modal.turno.gestion_url} />
    const comprobanteTurno = modal && <ComprobantePanel etiqueta="Comprobante" turno={{ ...modal.turno, fecha: modal.fecha, slug: slugAgenda(), servicio_nombre: modal.turno.servicio }} />
    const telefono = String(modal?.turno.telefono || "").trim().replace(/^00/, "+")
    const digitos = telefono.replace(/\D/g, "")
    const numeroWhatsapp = !telefono.startsWith("+") && validNationalPhone(digitos, "AR") ? "54" + digitos : digitos
    const whatsapp = modal && validInternationalPhone(numeroWhatsapp) && <a className="agenda-whatsapp-button"
        href={`https://wa.me/${numeroWhatsapp}?text=${encodeURIComponent(`Hola ${modal.turno.nombre}! Te escribo por tu turno del ${AgendaPanel_formatFecha(modal.fecha)} a las ${modal.turno.hora} hs.`)}`}
        target="_blank" rel="noopener noreferrer"><AgendaPanel_WhatsAppIcon /> Contactar por WhatsApp</a>

    const selectorSucursal = sucursales.length > 0 && <div className="agenda-actions">
        <label className="negocio-field">
            Sucursal
            <select value={sucursalFiltro} onChange={event => setSucursalFiltro(event.target.value)}>
                <option value="todas">Todas las sucursales</option>
                <option value="principal">{principalNombre}</option>
                {sucursales.map(s => <option key={s.id} value={s.id}>{s.nombre}{!s.activo ? " · Pausada" : ""}</option>)}
            </select>
        </label>
    </div>

    const diasDeConsulta = fechaConsulta ? dias.filter(dia => dia.fecha === fechaConsulta) : dias
    const diasVisibles = sucursalFiltro === "todas" ? diasDeConsulta : diasDeConsulta.map(dia => ({
        ...dia,
        turnos: dia.turnos.filter(turno => (turno.sucursal_id || "principal") === sucursalFiltro),
    }))
    function abrirTurno(turno: any, fecha: string) {
        setCancelOk(false)
        setCancelError("")
        setComprobante({ url: "", loading: turno.metodo_pago === "transferencia" && turno.tiene_comprobante !== false, error: "" })
        setModal({ turno, fecha })
    }

    return (
        <>
            {!fechaConsulta && turnoInicial && !dias.some(dia => dia.turnos.some((turno: { id: string }) => turno.id === turnoInicial)) &&
                <p role="status">El turno seleccionado ya no está disponible.</p>}
            {selectorSucursal}
            {calendario && !fechaConsulta && <div className="svc-toolbar agenda-calendar-filters">
                <AgendaFechaFiltro fecha={fechaConsulta} onFecha={setFechaConsulta} />
            </div>}
            <div
                ref={containerRef}
                className="agenda-board" style={style}
            >
                {calendario && !fechaConsulta
                    ? <AgendaPanel_Layout dias={diasVisibles} today={today} onTurnoClick={abrirTurno} onCrear={esEmpleado && !empleado.puedeCrear ? undefined : abrirNuevo} />
                    : <AgendaTurnos historial={historial} onHistorial={setHistorial} dias={diasVisibles} onTurnoClick={abrirTurno} onCreateTurno={esEmpleado && !empleado.puedeCrear ? undefined : () => abrirNuevo(fechaConsulta || undefined)} membership={membershipPayments} includeMembership={!esEmpleado && !calendario && sucursalFiltro === "todas"} soloProximos={!calendario}
                        fechaConsulta={fechaConsulta} onFechaConsulta={setFechaConsulta} accion={accionTurno} asistenciaHabilitada={!branchAdmin}
                        puedeAccionarTurno={esEmpleado ? (turno: Turno) => puedeGestionarTurno(turno) && ["confirmado", "completado", "no_asistio"].includes(turno.estado || "") : undefined}
                        onAccion={calendario || !puedeGestionarTurnos ? undefined : ejecutarAccion} />}
                <style>{AgendaPanel_globalCSS}</style>
            </div>

            {modal && ((calendario && !(esEmpleado && modalPendiente)) || modal.turno.estado === "cancelado") && <AgendaReservaDetalle turno={modal.turno} fecha={modal.fecha}
                comprobante={comprobante} estadoYCobro={estadoYCobro} whatsapp={whatsapp} onClose={() => setModal(null)} />}

            {/* MODAL */}
            {createPortal(<AnimatePresence>
                {modal && (!calendario || (esEmpleado && modalPendiente)) && modal.turno.estado !== "cancelado" && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => {
                            setModal(null)
                            setCancelOk(false)
                            setCancelError("")
                            setAprobarOk(false)
                            setAprobarError("")
                            setReprogramarOk("")
                            setReprogramarError("")
                        }}
                        style={{
                            position: "fixed",
                            inset: 0,
                            background: "rgba(18,19,26,0.4)",
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "center",
                            zIndex: 10020,
                            backdropFilter: "blur(3px)",
                            padding: "max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom))",
                            boxSizing: "border-box",
                        }}
                    >
                        <motion.div
                            className="agenda-turno-modal"
                            role="dialog"
                            aria-modal="true"
                            aria-label="Detalle del turno"
                            initial={{ opacity: 0, scale: 0.94, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.94, y: 10 }}
                            transition={{
                                type: "spring",
                                stiffness: 320,
                                damping: 26,
                            }}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                                background: AgendaPanel_SURFACE,
                                borderRadius: 22,
                                padding: isMobile
                                    ? "24px 20px 20px"
                                    : "22px 24px 20px",
                                width: isMobile ? "100%" : "min(92vw, 820px)",
                                maxWidth: isMobile ? 360 : 820,
                                boxSizing: "border-box",
                                maxHeight: "calc(100dvh - max(16px, env(safe-area-inset-top)) - max(16px, env(safe-area-inset-bottom)))",
                                overscrollBehavior: "contain",
                                overflowY: "auto",
                                boxShadow: "0 18px 50px rgba(18,19,26,0.14)",
                                border: `1px solid ${AgendaPanel_HAIRLINE}`,
                                fontFamily: AgendaPanel_FONT_BODY,
                            }}
                        >
                            <div className="agenda-turno-back"><BackButton onClick={() => setModal(null)} aria-label="Volver" /></div>
                            {modalManual ? (
                                <div style={{ display: "grid", gap: 13 }}>
                                    <div className="agenda-turno-heading"
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            gap: 10,
                                        }}
                                    >
                                        <div
                                            style={{
                                                fontSize: 11,
                                                color: accentColor,
                                                fontWeight: 750,
                                                textTransform: "uppercase",
                                                letterSpacing: "0.06em",
                                            }}
                                        >
                                            Turno manual
                                        </div>
                                    </div>
                                    <div
                                        style={{
                                            fontSize: 21,
                                            fontWeight: 750,
                                            color: AgendaPanel_INK,
                                        }}
                                    >
                                        {modal.turno.nombre}
                                        {modal.turno.apellido
                                            ? ` ${modal.turno.apellido}`
                                            : ""}
                                    </div>
                                    <AgendaPanel_InfoRow
                                        label="Fecha"
                                        value={AgendaPanel_formatFecha(
                                            modal.fecha
                                        )}
                                    />
                                    <AgendaPanel_InfoRow
                                        label="Servicio"
                                        value={
                                            modal.turno.servicio ||
                                            "Sin servicio"
                                        }
                                    />
                                    {estadoYCobro}
                                    <AgendaPanel_InfoRow label={modal.turno.cobro_estimado ? "Medio de pago estimado" : "Medio de pago"} value={medioCobroEtiqueta(modal.turno)} />
                                    {reprogramacionLink}
                                    {comprobanteTurno}
                                </div>
                            ) : (
                                <div className="agenda-turno-details">
                                    <div style={{ marginBottom: 16 }}>
                                        <div className="agenda-turno-heading"
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                gap: 8,
                                                marginBottom: 8,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    fontSize: 11,
                                                    color: accentColor,
                                                    fontWeight: 700,
                                                    textTransform: "uppercase",
                                                    letterSpacing: "0.08em",
                                                    fontFamily:
                                                        AgendaPanel_FONT_DISPLAY,
                                                }}
                                            >
                                                {AgendaPanel_formatFecha(
                                                    modal.fecha
                                                )}{" "}
                                                · {modal.turno.hora}hs
                                            </div>
                                            <div
                                                style={{
                                                    display: "flex",
                                                    gap: 6,
                                                    flexWrap: "wrap",
                                                    justifyContent: "flex-end",
                                                }}
                                            >
                                                {modalReprogramacion && (
                                                    <span
                                                        style={{
                                                            fontSize: 10,
                                                            fontWeight: 700,
                                                            color: colorReprogramacion,
                                                            background: `${colorReprogramacion}20`,
                                                            padding: "3px 9px",
                                                            borderRadius: 20,
                                                            fontFamily:
                                                                AgendaPanel_FONT_DISPLAY,
                                                            textTransform:
                                                                "uppercase",
                                                            letterSpacing:
                                                                "0.04em",
                                                            whiteSpace:
                                                                "nowrap",
                                                        }}
                                                    >
                                                        Reprogramación
                                                    </span>
                                                )}
                                                {modalPendiente && (
                                                    <span
                                                        style={{
                                                            fontSize: 10,
                                                            fontWeight: 700,
                                                            color: colorPendiente,
                                                            background: `${colorPendiente}20`,
                                                            padding: "3px 9px",
                                                            borderRadius: 20,
                                                            fontFamily:
                                                                AgendaPanel_FONT_DISPLAY,
                                                            textTransform:
                                                                "uppercase",
                                                            letterSpacing:
                                                                "0.04em",
                                                            whiteSpace:
                                                                "nowrap",
                                                        }}
                                                    >
                                                        Pendiente
                                                    </span>
                                                )}
                                                {modalManual && (
                                                    <span
                                                        style={{
                                                            fontSize: 10,
                                                            fontWeight: 700,
                                                            color: AgendaPanel_SLATE,
                                                            background: `${AgendaPanel_SLATE}18`,
                                                            padding: "3px 9px",
                                                            borderRadius: 20,
                                                            fontFamily:
                                                                AgendaPanel_FONT_DISPLAY,
                                                            textTransform:
                                                                "uppercase",
                                                            letterSpacing:
                                                                "0.04em",
                                                            whiteSpace:
                                                                "nowrap",
                                                        }}
                                                    >
                                                        Manual
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div
                                            style={{
                                                fontSize: isMobile ? 19 : 21,
                                                fontWeight: 700,
                                                color: AgendaPanel_INK,
                                                letterSpacing: "-0.4px",
                                                fontFamily:
                                                    AgendaPanel_FONT_DISPLAY,
                                            }}
                                        >
                                            {modal.turno.nombre}
                                            {modal.turno.apellido
                                                ? ` ${modal.turno.apellido}`
                                                : ""}
                                        </div>
                                        {modal.turno.telefono && (
                                            <div
                                                style={{
                                                    fontSize: 13,
                                                    color: AgendaPanel_SLATE,
                                                    marginTop: 6,
                                                }}
                                            >
                                                +54{" "}
                                                {AgendaPanel_cleanTel(
                                                    modal.turno.telefono
                                                )}
                                            </div>
                                        )}
                                        {modal.turno.email && (
                                            <div
                                                style={{
                                                    fontSize: 12,
                                                    color: "#9A9A94",
                                                    marginTop: 2,
                                                }}
                                            >
                                                {modal.turno.email}
                                            </div>
                                        )}
                                        {mostrarAsignarProfesional ? (
                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: 6,
                                                    marginTop: 10,
                                                    padding: "10px 12px",
                                                    borderRadius: 12,
                                                    background:
                                                        modalEquipoNombre
                                                            ? `${accentColor}10`
                                                            : "#FEF3C7",
                                                    border: modalEquipoNombre
                                                        ? `1px solid ${accentColor}25`
                                                        : "1px solid #FCD34D",
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent:
                                                            "space-between",
                                                        gap: 8,
                                                    }}
                                                >
                                                    <span
                                                        style={{
                                                            fontSize: 11,
                                                            fontWeight: 800,
                                                            color: modalEquipoNombre
                                                                ? accentColor
                                                                : "#B45309",
                                                            textTransform:
                                                                "uppercase",
                                                            letterSpacing:
                                                                "0.05em",
                                                        }}
                                                    >
                                                        Profesional
                                                    </span>
                                                    {!modalEquipoNombre && (
                                                        <span
                                                            style={{
                                                                fontSize: 11,
                                                                color: "#B45309",
                                                                fontWeight: 600,
                                                            }}
                                                        >
                                                            Sin asignar · elegí
                                                            a cualquiera
                                                        </span>
                                                    )}
                                                </div>
                                                <select
                                                    value={
                                                        modal.turno.equipo_id ||
                                                        ""
                                                    }
                                                    disabled={
                                                        asignandoProfesional
                                                    }
                                                    onChange={(e) => {
                                                        if (e.target.value)
                                                            handleAsignarProfesional(
                                                                e.target.value
                                                            )
                                                    }}
                                                    style={{
                                                        fontSize: 14,
                                                        fontWeight: 700,
                                                        color: AgendaPanel_INK,
                                                        padding: "7px 8px",
                                                        borderRadius: 8,
                                                        border: `1px solid ${AgendaPanel_HAIRLINE}`,
                                                        background: "#fff",
                                                        cursor: asignandoProfesional
                                                            ? "wait"
                                                            : "pointer",
                                                    }}
                                                >
                                                    <option value="" disabled>
                                                        {asignandoProfesional
                                                            ? "Asignando…"
                                                            : "Elegí un profesional"}
                                                    </option>
                                                    {equipo.map((m: any) => (
                                                        <option
                                                            key={m.id}
                                                            value={m.id}
                                                        >
                                                            {m.nombre}
                                                            {m.apellido
                                                                ? ` ${m.apellido}`
                                                                : ""}
                                                        </option>
                                                    ))}
                                                </select>
                                                {asignarProfesionalError && (
                                                    <span
                                                        style={{
                                                            fontSize: 11.5,
                                                            color: "#DC2626",
                                                        }}
                                                    >
                                                        {
                                                            asignarProfesionalError
                                                        }
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            modalEquipoNombre && (
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        alignItems: "center",
                                                        gap: 8,
                                                        marginTop: 10,
                                                        padding: "10px 12px",
                                                        borderRadius: 12,
                                                        background: `${accentColor}10`,
                                                        border: `1px solid ${accentColor}25`,
                                                    }}
                                                >
                                                    <span
                                                        style={{
                                                            fontSize: 11,
                                                            fontWeight: 800,
                                                            color: accentColor,
                                                            textTransform:
                                                                "uppercase",
                                                            letterSpacing:
                                                                "0.05em",
                                                        }}
                                                    >
                                                        Profesional
                                                    </span>
                                                    <span
                                                        style={{
                                                            fontSize: 14,
                                                            fontWeight: 700,
                                                            color: AgendaPanel_INK,
                                                        }}
                                                    >
                                                        {modalEquipoNombre}
                                                    </span>
                                                </div>
                                            )
                                        )}

                                        {(modal.turno.servicio ||
                                            AgendaPanel_tieneExtras(
                                                modal.turno.extras
                                            )) && (
                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexWrap: "wrap",
                                                    gap: 6,
                                                    marginTop: 10,
                                                }}
                                            >
                                                {modal.turno.servicio && (
                                                    <span
                                                        style={{
                                                            display:
                                                                "inline-block",
                                                            fontSize: 11,
                                                            fontWeight: 600,
                                                            color: accentColor,
                                                            background: `${accentColor}14`,
                                                            padding: "3px 11px",
                                                            borderRadius: 20,
                                                        }}
                                                    >
                                                        {modal.turno.servicio}
                                                    </span>
                                                )}
                                                {AgendaPanel_tieneExtras(
                                                    modal.turno.extras
                                                ) && (
                                                    <span
                                                        style={{
                                                            display:
                                                                "inline-block",
                                                            fontSize: 11,
                                                            fontWeight: 600,
                                                            color: AgendaPanel_INK,
                                                            background:
                                                                AgendaPanel_GHOST,
                                                            border: `1px solid ${AgendaPanel_HAIRLINE}`,
                                                            padding: "3px 11px",
                                                            borderRadius: 20,
                                                        }}
                                                    >
                                                        +{" "}
                                                        {AgendaPanel_extrasLabel(
                                                            modal.turno.extras
                                                        )}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {estadoYCobro}
                                    <dl className="agenda-reservation-facts"><div><dt>{modal.turno.cobro_estimado ? "Medio de pago estimado" : "Medio de pago"}</dt><dd>{medioCobroEtiqueta(modal.turno)}</dd></div></dl>
                                    {reprogramacionLink}
                                    {comprobanteTurno}

                                    {/* Comprobante de transferencia — signed URL
                                de corta duración, nunca URL pública. */}
                                    {modal.turno.metodo_pago ===
                                            "transferencia" && modal.turno.tiene_comprobante !== false && (
                                            <div style={{ marginBottom: 14 }}>
                                                <div
                                                    style={{
                                                        fontSize: 11,
                                                        fontWeight: 700,
                                                        color: "#9A9A94",
                                                        textTransform:
                                                            "uppercase",
                                                        letterSpacing: "0.06em",
                                                        marginBottom: 8,
                                                    }}
                                                >
                                                    Comprobante
                                                </div>
                                                {comprobante.loading && (
                                                    <InlineLoading label="Cargando comprobante…" />
                                                )}
                                                {!comprobante.loading &&
                                                    comprobante.error && (
                                                        <div
                                                            style={{
                                                                fontSize: 12,
                                                                color: "#EF4444",
                                                                background:
                                                                    "#FEF2F2",
                                                                border: "1px solid #FECACA",
                                                                borderRadius: 10,
                                                                padding:
                                                                    "10px 12px",
                                                            }}
                                                        >
                                                            {comprobante.error}
                                                        </div>
                                                    )}
                                                {!comprobante.loading &&
                                                    comprobante.url && (
                                                        <a
                                                            href={
                                                                comprobante.url
                                                            }
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                        >
                                                            <img
                                                                src={
                                                                    comprobante.url
                                                                }
                                                                alt="Comprobante de transferencia"
                                                                style={{
                                                                    width: "100%",
                                                                    maxHeight: 220,
                                                                    objectFit:
                                                                        "contain",
                                                                    borderRadius: 12,
                                                                    border: `1px solid ${AgendaPanel_HAIRLINE}`,
                                                                    background:
                                                                        "#FAFAF8",
                                                                    cursor: "zoom-in",
                                                                    display:
                                                                        "block",
                                                                }}
                                                            />
                                                        </a>
                                                    )}
                                            </div>
                                        )}

                                    {/* NUEVO: bloque de solicitud de reprogramación.
                                Independiente del flujo de pago — un turno
                                puede tener reprogramación pendiente esté o
                                no pendiente de aprobación de pago. */}
                                    {modalReprogramacion && (
                                        <div
                                            style={{
                                                background: `${colorReprogramacion}12`,
                                                border: `1px solid ${colorReprogramacion}30`,
                                                borderRadius: 12,
                                                padding: "12px 14px",
                                                marginBottom: 14,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    fontSize: 11,
                                                    fontWeight: 700,
                                                    color: colorReprogramacion,
                                                    textTransform: "uppercase",
                                                    letterSpacing: "0.06em",
                                                    marginBottom: 6,
                                                }}
                                            >
                                                {cambioVencido ? "Solicitud vencida" : "Pide reprogramar"}
                                            </div>
                                            <div
                                                style={{
                                                    fontSize: 13,
                                                    color: AgendaPanel_INK,
                                                    marginBottom: reprogramarOk
                                                        ? 0
                                                        : 10,
                                                }}
                                            >
                                                Nueva fecha propuesta:{" "}
                                                <strong>
                                                    {AgendaPanel_formatFecha(
                                                        modalReprogramacion.fecha_propuesta
                                                    )}{" "}
                                                    ·{" "}
                                                    {
                                                        modalReprogramacion.hora_propuesta
                                                    }
                                                    hs
                                                </strong>
                                            </div>

                                            {cambioVencido && !reprogramarOk && <p style={{ fontSize: 12, margin: "0 0 10px", color: AgendaPanel_SLATE }}>El turno original o el horario propuesto ya pasó.</p>}
                                            {reprogramarOk ? (
                                                <div
                                                    style={{
                                                        fontSize: 12.5,
                                                        fontWeight: 600,
                                                        color:
                                                            reprogramarOk ===
                                                            "aprobada"
                                                                ? "#22c55e"
                                                                : "#EF4444",
                                                    }}
                                                >
                                                    {reprogramarOk ===
                                                    "aprobada"
                                                        ? "Reprogramación aprobada"
                                                        : "Reprogramación rechazada"}
                                                </div>
                                            ) : (
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        gap: 8,
                                                    }}
                                                >
                                                    <button
                                                        onClick={() =>
                                                            handleReprogramacion(
                                                                "aprobar"
                                                            )
                                                        }
                                                        disabled={reprogramando || cambioVencido}
                                                        style={{
                                                            flex: 1,
                                                            padding: "9px 10px",
                                                            borderRadius: 10,
                                                            border: "none",
                                                            cursor: cambioVencido ? "not-allowed" : reprogramando
                                                                ? "wait"
                                                                : "pointer",
                                                            background:
                                                                colorReprogramacion,
                                                            color: "#fff",
                                                            fontSize: 12.5,
                                                            fontWeight: 700,
                                                            fontFamily:
                                                                AgendaPanel_FONT_BODY,
                                                            opacity:
                                                                cambioVencido || (reprogramando &&
                                                                reprogramandoAccion !==
                                                                    "aprobar")
                                                                    ? 0.35
                                                                    : 1,
                                                        }}
                                                    >
                                                        {reprogramando &&
                                                        reprogramandoAccion ===
                                                            "aprobar"
                                                            ? "Confirmando…"
                                                            : "Aprobar cambio"}
                                                    </button>
                                                    <button
                                                        onClick={() =>
                                                            handleReprogramacion(
                                                                "rechazar"
                                                            )
                                                        }
                                                        disabled={reprogramando}
                                                        style={{
                                                            flex: 1,
                                                            padding: "9px 10px",
                                                            borderRadius: 10,
                                                            cursor: reprogramando
                                                                ? "wait"
                                                                : "pointer",
                                                            background:
                                                                "#FEF2F2",
                                                            border: "1px solid #FECACA",
                                                            color: "#EF4444",
                                                            fontSize: 12.5,
                                                            fontWeight: 700,
                                                            fontFamily:
                                                                AgendaPanel_FONT_BODY,
                                                            opacity:
                                                                reprogramando &&
                                                                reprogramandoAccion !==
                                                                    "rechazar"
                                                                    ? 0.35
                                                                    : 1,
                                                        }}
                                                    >
                                                        {reprogramando &&
                                                        reprogramandoAccion ===
                                                            "rechazar"
                                                            ? "Rechazando…"
                                                            : "Rechazar cambio"}
                                                    </button>
                                                </div>
                                            )}
                                            {reprogramarError && (
                                                <div
                                                    style={{
                                                        fontSize: 11.5,
                                                        color: "#EF4444",
                                                        marginTop: 8,
                                                    }}
                                                >
                                                    {reprogramarError}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div
                                        style={{
                                            height: 1,
                                            background: AgendaPanel_HAIRLINE,
                                            marginBottom: 16,
                                        }}
                                    />

                                    {cancelOk ? (
                                        <motion.div
                                            initial={{ opacity: 0, y: 4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            style={{
                                                textAlign: "center",
                                                padding: "10px 0",
                                            }}
                                        >
                                            <div
                                                style={{
                                                    fontSize: 22,
                                                    marginBottom: 6,
                                                    color: "#EF4444",
                                                }}
                                            ></div>
                                            <div
                                                style={{
                                                    fontSize: 14,
                                                    fontWeight: 600,
                                                    color: "#EF4444",
                                                }}
                                            >
                                                {modalPendiente
                                                    ? "Turno rechazado"
                                                    : "Turno cancelado"}
                                            </div>
                                        </motion.div>
                                    ) : aprobarOk ? (
                                        <motion.div
                                            initial={{ opacity: 0, y: 4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            style={{
                                                textAlign: "center",
                                                padding: "10px 0",
                                            }}
                                        >
                                            <div
                                                style={{
                                                    fontSize: 22,
                                                    marginBottom: 6,
                                                    color: "#22c55e",
                                                }}
                                            ></div>
                                            <div
                                                style={{
                                                    fontSize: 14,
                                                    fontWeight: 600,
                                                    color: "#22c55e",
                                                }}
                                            >
                                                Turno aprobado
                                            </div>
                                        </motion.div>
                                    ) : (
                                        <div
                                            style={{
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: 8,
                                            }}
                                        >
                                            {modalPendiente ? (
                                                <>
                                                    <button
                                                        onClick={handleAprobar}
                                                        disabled={aprobando}
                                                        style={{
                                                            display: "flex",
                                                            alignItems:
                                                                "center",
                                                            justifyContent:
                                                                "center",
                                                            gap: 8,
                                                            padding: isMobile
                                                                ? "14px 16px"
                                                                : "12px 16px",
                                                            borderRadius: 13,
                                                            border: "none",
                                                            cursor: aprobando
                                                                ? "wait"
                                                                : "pointer",
                                                            background:
                                                                "#22c55e",
                                                            color: "#fff",
                                                            fontSize: isMobile
                                                                ? 15
                                                                : 14,
                                                            fontWeight: 700,
                                                            fontFamily:
                                                                AgendaPanel_FONT_BODY,
                                                            opacity: aprobando
                                                                ? 0.7
                                                                : 1,
                                                        }}
                                                    >
                                                        {aprobando
                                                            ? "Aprobando…"
                                                            : "Aprobar turno"}
                                                    </button>
                                                    <button
                                                        onClick={handleCancelar}
                                                        disabled={cancelando || !permisosModal.cancelar}
                                                        title={permisosModal.motivo || undefined}
                                                        style={{
                                                            display: "flex",
                                                            alignItems:
                                                                "center",
                                                            justifyContent:
                                                                "center",
                                                            gap: 8,
                                                            padding: isMobile
                                                                ? "14px 16px"
                                                                : "12px 16px",
                                                            borderRadius: 13,
                                                            cursor: cancelando
                                                                ? "wait"
                                                                : "pointer",
                                                            background:
                                                                "#FEF2F2",
                                                            border: "1px solid #FECACA",
                                                            color: "#EF4444",
                                                            fontSize: isMobile
                                                                ? 15
                                                                : 14,
                                                            fontWeight: 700,
                                                            fontFamily:
                                                                AgendaPanel_FONT_BODY,
                                                            opacity: cancelando
                                                                ? 0.7
                                                                : 1,
                                                        }}
                                                    >
                                                        {cancelando
                                                            ? "Cancelando…"
                                                            : "Rechazar turno"}
                                                    </button>
                                                </>
                                            ) : null}
                                            {(cancelError !== "" ||
                                                aprobarError !== "") && (
                                                <div
                                                    style={{
                                                        fontSize: 12,
                                                        color: "#EF4444",
                                                        textAlign: "center",
                                                        padding: "4px 0",
                                                    }}
                                                >
                                                    {aprobarError ||
                                                        cancelError}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                            {whatsapp}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>, document.body)}

            <dialog ref={dialogoNuevo} className="agenda-manual-dialog" aria-labelledby="agenda-manual-title"
                onCancel={event => { event.preventDefault(); cerrarNuevo() }}
                onClick={event => { if (event.target === event.currentTarget) cerrarNuevo() }}>
                {nuevo && <form className="agenda-manual-content" onSubmit={event => {
                    event.preventDefault()
                    handleCrearManual()
                }}>
                    <header>
                        <h2 id="agenda-manual-title">{nuevoOk ? "Turno agendado" : "Registrar turno"}</h2>
                        <BackButton onClick={cerrarNuevo} aria-label="Cerrar" />
                    </header>
                    {nuevoOk ? <>
                        <p role="status"><strong>{resumenFecha} · {nuevo.hora}</strong><br />{[[nuevo.nombre, nuevo.apellido].filter(Boolean).join(" "), servicios.find(s => s.id === nuevo.servicio_id)?.nombre].filter(Boolean).join(" · ")}</p>
                        <button type="button" className="manual-done" onClick={cerrarNuevo}>{calendario ? "Volver al calendario" : "Volver a turnos"}</button>
                        <button type="button" className="manual-done" onClick={() => {
                            const fecha = nuevo.fecha
                            cerrarNuevo()
                            abrirNuevo(fecha)
                        }}>+ Otro turno</button>
                        {gestionUrl && <label style={AgendaPanel_labelStyle}>
                            Enlace para que el cliente gestione su turno
                            <input readOnly value={gestionUrl} style={AgendaPanel_inputStyle} onFocus={event => event.currentTarget.select()} />
                        </label>}
                        {gestionUrl && navigator.clipboard && <button type="button" className="agenda-manual-submit"
                            style={{ background: "#1b6b1a" }} onClick={() => {
                                navigator.clipboard.writeText(gestionUrl).then(() => setLinkCopiado(true)).catch(() => {
                                    dialogoNuevo.current?.querySelector("input")?.select()
                                })
                            }}>{linkCopiado ? "Enlace copiado" : "Copiar enlace"}</button>}
                    </> : <>
                        <fieldset disabled={nuevoGuardando} className="agenda-manual-fields">
                            <ClienteManual id={nombreClienteId} nombre={nuevo.nombre} apellido={nuevo.apellido || ""} elegido={nuevo.clienteElegido}
                                opcional={permiteCorreo === true} buscar={!!clientesUrl}
                                onNombre={nombre => {
                                    setCampoCliente("nombre")
                                    if (nuevo.clienteElegido) setNuevo({ ...nuevo, ...datosCliente(), nombre, apellido: nuevo.apellido })
                                    else setCampoNuevo("nombre", nombre)
                                }}
                                onApellido={apellido => {
                                    setCampoCliente("nombre")
                                    if (nuevo.clienteElegido) setNuevo({ ...nuevo, ...datosCliente(), nombre: nuevo.nombre, apellido })
                                    else setCampoNuevo("apellido", apellido)
                                }}
                                onCambiar={() => seleccionarClienteManual()} />
                            {consultaCliente?.campo === "nombre" &&
                                <SugerenciasClienteManual {...sugerenciasCliente} onSeleccion={seleccionarClienteManual} />}
                            {nuevo.revisarTelefono && <small role="alert">Revisá el teléfono de la ficha. No se pudo completar automáticamente.</small>}
                            {!esEmpleado && equipo.length > 0 && <label style={AgendaPanel_labelStyle}>
                                Profesional
                                <select value={nuevo.equipo_id} style={AgendaPanel_inputStyle}
                                    onChange={event => setCampoNuevo("equipo_id", event.target.value)}>
                                    <option value="">Sin asignar</option>
                                    {equipo.map(miembro => <option key={miembro.id} value={miembro.id}>
                                        {[miembro.nombre, miembro.apellido].filter(Boolean).join(" ")}
                                    </option>)}
                                </select>
                            </label>}
                            {serviciosCargando && <small role="status">Buscando servicios…</small>}
                            {falloServicios && <div role="alert">No pudimos cargar los servicios. <button type="button" className="manual-done" onClick={() => fetchServicios(nuevo.equipo_id)}>Reintentar</button></div>}

                            {servicios.length > 0 && <ManualServicePicker services={servicios} value={nuevo.servicio_id}
                                onChange={id => setCampoNuevo("servicio_id", id)} />}
                            <div className="agenda-manual-date panel-date-time-row">
                                <label style={AgendaPanel_labelStyle}>
                                    Fecha
                                    <input required type="date" value={nuevo.fecha} style={AgendaPanel_inputStyle}
                                        onChange={event => setCampoNuevo("fecha", event.target.value)} />
                                </label>
                                <label style={AgendaPanel_labelStyle}>
                                    Hora
                                    <input required type="time" value={nuevo.hora} style={AgendaPanel_inputStyle}
                                        onChange={event => setCampoNuevo("hora", event.target.value)} />
                                </label>
                            </div>
                            <HorasManuales fecha={nuevo.fecha} hora={nuevo.hora}
                                url={baseUrl.replace(/\/+$/, "") + "/slots-disponibles/" + encodeURIComponent(slugAgenda())}
                                sugerir={!serviciosCargando && !falloServicios && nuevo.fecha >= today && !duracionVariable && (!!servicioElegido || !servicios.length)}
                                equipo={nuevo.equipo_id} servicio={nuevo.servicio_id}
                                minutos={Number(duracionVariable ? nuevo.duracion_minutos : servicioElegido?.duracion)}
                                onHora={hora => setCampoNuevo("hora", hora)} />
                            <ManualProductPicker
                                url={baseUrl.replace(/\/+$/, "") + (esEmpleado ? "/empleado/" + encodeURIComponent(slugAgenda()) + "/extras" : "/admin/extras/" + slugAgenda())}
                                token={tokenAgenda()}
                                professionalId={nuevo.equipo_id}
                                value={nuevo.extra_cantidades}
                                onChange={(ids, total) => {
                                    setCampoNuevo("extra_cantidades", ids)
                                    setCampoNuevo("monto_extras", total)
                                }}
                            />
                            {duracionVariable && <label style={AgendaPanel_labelStyle}>Duración del turno (minutos)
                                    <input required type="number" min={1} max={1440} step={1} inputMode="numeric"
                                        value={nuevo.duracion_minutos} onChange={event => setCampoNuevo("duracion_minutos", event.target.value)} style={AgendaPanel_inputStyle} />
                                </label>}
                            <TurnoManualPago pago={pagoManual} disabled={precioManual <= 0}
                                total={precioManual} porcentaje={porcentajeSena} onChange={pago => setCampoNuevo("recibido", pago)} />

                            <div className="manual-contact">
                                <button type="button" className="manual-contact-toggle" aria-expanded={contactoAbierto}
                                    aria-controls={contactoId} onClick={() => setContactoAbierto(abierto => !abierto)}>
                                    <span className="manual-contact-icon" aria-hidden="true">
                                        <svg viewBox="0 0 16 16" fill="none" width="16" height="16">
                                            <path d="M4 8h8" />
                                            <path className="manual-contact-icon-stem" d="M8 4v8" />
                                        </svg>
                                    </span>
                                    <span>{contactoAbierto ? "Ocultar otros datos" : "Agregar otros datos"}</span>
                                </button>
                                {!contactoAbierto && [manualPhoneNumber(nuevo.telefono), permiteCorreo && nuevo.email].some(Boolean) &&
                                    <small className="manual-contact-preview">
                                        {[manualPhoneNumber(nuevo.telefono), permiteCorreo && nuevo.email].filter(Boolean).join(" · ")}
                                    </small>}
                                <div id={contactoId} className="manual-contact-panel" data-open={contactoAbierto}
                                    aria-hidden={!contactoAbierto} {...(!contactoAbierto ? { inert: "" } : {})}>
                                    <div className="manual-contact-clip">
                                        <div className="manual-contact-fields">
                                            <ManualPhoneField value={nuevo.telefono} onChange={value => {
                                                setCampoCliente("telefono")
                                                setCampoNuevo("telefono", value)
                                                setNuevo((actual: any) => actual ? { ...actual, revisarTelefono:false, clienteElegido:false } : actual)
                                            }} />
                                            {consultaCliente?.campo === "telefono" &&
                                                <SugerenciasClienteManual {...sugerenciasCliente} onSeleccion={seleccionarClienteManual} />}
                                            {permiteCorreo && <label style={AgendaPanel_labelStyle}>
                                                Correo (opcional)
                                                <input type="email" value={nuevo.email} maxLength={254} style={AgendaPanel_inputStyle}
                                                    onInvalid={() => setContactoAbierto(true)}
                                                    onChange={event => {
                                                        setCampoCliente("email")
                                                        setCampoNuevo("email", event.target.value)
                                                        setNuevo((actual: any) => actual ? { ...actual, clienteElegido:false } : actual)
                                                    }} />
                                            </label>}
                                            {consultaCliente?.campo === "email" &&
                                                <SugerenciasClienteManual {...sugerenciasCliente} onSeleccion={seleccionarClienteManual} />}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {!manualPhoneNumber(nuevo.telefono) && !(permiteCorreo && nuevo.email) &&
                                <small className="manual-link-note">Para encontrar este turno en Clientes, agregá {permiteCorreo ? "teléfono o correo" : "un teléfono"}.</small>}
                        </fieldset>
                        {precioManual > 0 && !falloServicios && !serviciosCargando && <div className="manual-total" aria-live="polite">
                            <span>Total <strong>{avisoImporte.format(precioManual)}</strong></span>
                            <span>Recibido <strong>{parcialInvalido ? "—" : avisoImporte.format(recibido / 100)}</strong></span>
                            <span>{pagoManual.modo === "automatico" ? "Al finalizar" : "Saldo"} <strong>{pagoManual.modo === "automatico" ? "Pago completo" : parcialInvalido ? "—" : avisoImporte.format((totalCentavos - recibido) / 100)}</strong></span>
                        </div>}
                        <div className="agenda-manual-actions">
                            {nuevoError && <p className="agenda-manual-error" role="alert">{nuevoError}</p>}
                            <button className="agenda-manual-submit" type="submit" disabled={nuevoGuardando || permiteCorreo === null || serviciosCargando || falloServicios}
                                style={{ background: "#1b6b1a" }}>
                                {nuevoGuardando ? "Agendando…" : nuevo.fecha && nuevo.hora ? "Agendar · " + resumenFecha + " · " + nuevo.hora : "Agendar turno"}
                            </button>
                        </div>
                    </>}
                </form>}
            </dialog>
        </>
    )
}

function AgendaPanel_InfoRow({ label, value, highlight, color }: any) {
    return (
        <div
            style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12.5,
            }}
        >
            <span style={{ color: "#9A9A94" }}>{label}</span>
            <span
                style={{
                    color: highlight ? color : AgendaPanel_INK,
                    fontWeight: 600,
                }}
            >
                {value}
            </span>
        </div>
    )
}

function AgendaPanel_CalendarTurno({
    turno,
    accentColor,
    colorPendiente,
    colorReprogramacion,
    isMobile,
    onClick,
}: any) {
    const pendiente = AgendaPanel_esPendienteAprobacion(turno)
    const reprogramacion = AgendaPanel_tieneReprogramacionPendiente(turno)
    const color = reprogramacion
        ? colorReprogramacion
        : pendiente
          ? colorPendiente
          : accentColor

    return (
        <div
            role="button"
            tabIndex={0}
            onClick={onClick}
            onKeyDown={(event: any) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault()
                    onClick()
                }
            }}
            style={{
                minWidth: 0,
                padding: isMobile ? "6px 7px" : "7px 8px",
                borderRadius: 9,
                background: `${color}12`,
                border: `1px solid ${color}30`,
                cursor: "pointer",
                outline: "none",
            }}
        >
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    minWidth: 0,
                }}
            >
                <span
                    style={{
                        width: 5,
                        height: 5,
                        borderRadius: "50%",
                        background: color,
                        flexShrink: 0,
                    }}
                />
                <span
                    style={{
                        fontFamily: AgendaPanel_FONT_DISPLAY,
                        fontSize: isMobile ? 10 : 11,
                        fontWeight: 800,
                        color: AgendaPanel_INK,
                        fontVariantNumeric: "tabular-nums",
                        whiteSpace: "nowrap",
                    }}
                >
                    {turno.hora}
                </span>
            </div>
            <div
                style={{
                    marginTop: 2,
                    fontSize: isMobile ? 10 : 11,
                    fontWeight: 700,
                    color: AgendaPanel_INK,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                }}
            >
                {`${turno.nombre || "Cliente"}${turno.apellido ? ` ${turno.apellido}` : ""}`}
            </div>
            <div
                style={{
                    marginTop: 2,
                    fontSize: 9,
                    color: AgendaPanel_SLATE,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                }}
            >
                {turno.servicio || "Turno"}
            </div>
        </div>
    )
}

function AgendaPanel_DiaCard({
    dia,
    span,
    accentColor,
    colorPendiente,
    colorReprogramacion,
    isMobile,
    onTurnoClick,
}: any) {
    const { dia: numero, semana } = AgendaPanel_formatFechaParts(dia.fecha)
    const pendientesCount = dia.turnos.filter(
        AgendaPanel_esPendienteAprobacion
    ).length
    const reprogCount = dia.turnos.filter(
        AgendaPanel_tieneReprogramacionPendiente
    ).length

    return (
        <div
            style={{
                gridColumn: `span ${span}`,
                background: AgendaPanel_SURFACE,
                borderRadius: isMobile ? 14 : 16,
                border: `1px solid ${AgendaPanel_HAIRLINE}`,
                padding: isMobile ? "12px 12px" : "16px 16px",
                display: "flex",
                flexDirection: "column",
                gap: 0,
            }}
        >
            <div
                style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 8,
                    marginBottom: isMobile ? 8 : 12,
                    flexWrap: "wrap",
                }}
            >
                <span
                    style={{
                        fontFamily: AgendaPanel_FONT_DISPLAY,
                        fontSize: isMobile ? 22 : 26,
                        fontWeight: 700,
                        color: AgendaPanel_INK,
                        letterSpacing: "-0.5px",
                        lineHeight: 1,
                    }}
                >
                    {numero}
                </span>
                <span
                    style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: AgendaPanel_SLATE,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                    }}
                >
                    {semana}
                </span>
                {reprogCount > 0 && (
                    <span
                        style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: colorReprogramacion,
                            background: `${colorReprogramacion}1A`,
                            padding: "2px 8px",
                            borderRadius: 20,
                            fontFamily: AgendaPanel_FONT_DISPLAY,
                        }}
                    >
                        {reprogCount} reprog.
                    </span>
                )}
                {pendientesCount > 0 && (
                    <span
                        style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: colorPendiente,
                            background: `${colorPendiente}1A`,
                            padding: "2px 8px",
                            borderRadius: 20,
                            fontFamily: AgendaPanel_FONT_DISPLAY,
                        }}
                    >
                        {pendientesCount} pend.
                    </span>
                )}
                <span
                    style={{
                        marginLeft: "auto",
                        fontSize: 11,
                        color: "#B7B6B0",
                        fontFamily: AgendaPanel_FONT_DISPLAY,
                        fontVariantNumeric: "tabular-nums",
                    }}
                >
                    {dia.turnos.length}{" "}
                    {dia.turnos.length === 1 ? "cita" : "citas"}
                </span>
            </div>

            <AgendaPanel_TimelineList
                turnos={dia.turnos}
                accentColor={accentColor}
                colorPendiente={colorPendiente}
                colorReprogramacion={colorReprogramacion}
                isMobile={isMobile}
                onItemClick={onTurnoClick}
            />
        </div>
    )
}

function AgendaPanel_TimelineList({
    turnos,
    accentColor,
    colorPendiente,
    colorReprogramacion,
    isMobile,
    onItemClick,
}: any) {
    return (
        <div style={{ display: "flex", flexDirection: "column" }}>
            {turnos.map((t: any, i: number) => (
                <AgendaPanel_TurnoRow
                    key={t.id}
                    turno={t}
                    accentColor={accentColor}
                    colorPendiente={colorPendiente}
                    colorReprogramacion={colorReprogramacion}
                    isMobile={isMobile}
                    isFirst={i === 0}
                    isLast={i === turnos.length - 1}
                    onClick={() => onItemClick(t)}
                />
            ))}
        </div>
    )
}

function AgendaPanel_TurnoRow({
    turno,
    accentColor,
    colorPendiente,
    colorReprogramacion,
    isMobile,
    isFirst,
    isLast,
    onClick,
}: any) {
    const [hover, setHover] = React.useState(false)
    const railWidth = isMobile ? 18 : 16
    const pendiente = AgendaPanel_esPendienteAprobacion(turno)
    const reprogramacion = AgendaPanel_tieneReprogramacionPendiente(turno)
    // Prioridad visual: pago pendiente > reprogramación pedida > normal
    const nodeColor = pendiente
        ? colorPendiente
        : reprogramacion
          ? colorReprogramacion
          : accentColor
    const destacado = pendiente || reprogramacion

    return (
        <div
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onClick={onClick}
            style={{
                display: "flex",
                alignItems: "stretch",
                cursor: "pointer",
                borderRadius: 8,
                background: destacado
                    ? hover
                        ? `${nodeColor}1F`
                        : `${nodeColor}12`
                    : hover
                      ? `${accentColor}09`
                      : "transparent",
                border: "1px solid transparent",
                transition: "background 0.15s",
            }}
        >
            {/* Rail: hilo + nodo */}
            <div
                style={{
                    width: railWidth,
                    flexShrink: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                }}
            >
                <div
                    style={{
                        flex: 1,
                        width: 1,
                        background: isFirst
                            ? "transparent"
                            : AgendaPanel_HAIRLINE,
                    }}
                />
                <motion.div
                    animate={{
                        background:
                            hover || destacado
                                ? nodeColor
                                : AgendaPanel_SURFACE,
                        borderColor:
                            hover || destacado
                                ? nodeColor
                                : AgendaPanel_HAIRLINE,
                    }}
                    transition={{ duration: 0.15 }}
                    style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        border: "1.5px solid",
                        flexShrink: 0,
                        margin: isMobile ? "8px 0" : "6px 0",
                    }}
                />
                <div
                    style={{
                        flex: 1,
                        width: 1,
                        background: isLast
                            ? "transparent"
                            : AgendaPanel_HAIRLINE,
                    }}
                />
            </div>

            {/* Contenido */}
            <div
                style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: isMobile ? "8px 8px 8px 2px" : "6px 8px 6px 2px",
                    minHeight: isMobile ? 20 : "auto",
                }}
            >
                <div
                    style={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: 8,
                        flexWrap: "wrap",
                        rowGap: 4,
                    }}
                >
                    <span
                        style={{
                            fontFamily: AgendaPanel_FONT_DISPLAY,
                            fontSize: isMobile ? 13 : 12.5,
                            fontWeight: 500,
                            color:
                                hover || destacado
                                    ? nodeColor
                                    : AgendaPanel_SLATE,
                            fontVariantNumeric: "tabular-nums",
                            minWidth: isMobile ? 40 : 36,
                            transition: "color 0.15s",
                        }}
                    >
                        {turno.hora}
                    </span>
                    <span
                        style={{
                            fontSize: isMobile ? 14 : 13,
                            fontWeight: 500,
                            color: AgendaPanel_INK,
                            fontFamily: AgendaPanel_FONT_BODY,
                        }}
                    >
                        {turno.nombre}
                    </span>
                    {pendiente && (
                        <span
                            style={{
                                fontSize: 9.5,
                                fontWeight: 700,
                                color: colorPendiente,
                                background: `${colorPendiente}22`,
                                padding: "2px 7px",
                                borderRadius: 20,
                                textTransform: "uppercase",
                                letterSpacing: "0.04em",
                                fontFamily: AgendaPanel_FONT_DISPLAY,
                                whiteSpace: "nowrap",
                            }}
                        >
                            {AgendaPanel_metodoPagoLabel(turno.metodo_pago)}
                        </span>
                    )}
                    {reprogramacion && (
                        <span
                            style={{
                                fontSize: 9.5,
                                fontWeight: 700,
                                color: colorReprogramacion,
                                background: `${colorReprogramacion}22`,
                                padding: "2px 7px",
                                borderRadius: 20,
                                textTransform: "uppercase",
                                letterSpacing: "0.04em",
                                fontFamily: AgendaPanel_FONT_DISPLAY,
                                whiteSpace: "nowrap",
                            }}
                        >
                            Reprogramación
                        </span>
                    )}
                </div>
                <motion.span
                    animate={{
                        x: hover ? 2 : 0,
                        opacity: hover ? 1 : 0,
                    }}
                    transition={{ duration: 0.15 }}
                    style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: destacado ? nodeColor : accentColor,
                        display: "inline-block",
                    }}
                ></motion.span>
            </div>
        </div>
    )
}

function AgendaPanel_SkeletonAgenda({ accentColor, colsDias, isMobile }: any) { return <LoadingRunner label="Cargando agenda…" /> }

function AgendaPanel_Skel({ width, height, style = {} }: any) {
    return (
        <div
            style={{
                width,
                height,
                borderRadius: 6,
                background:
                    "linear-gradient(90deg,#F1F0EC 25%,#E9E8E3 50%,#F1F0EC 75%)",
                backgroundSize: "200% 100%",
                animation: "shimmer 1.4s infinite",
                ...style,
            }}
        />
    )
}

function AgendaPanel_WhatsAppIcon() {
    return (
        <img src={whatsappLogo} width="18" height="18" alt="" aria-hidden="true" style={{ filter: "brightness(0) invert(1)" }} />
    )
}

export { AgendaPanel, AgendaPanel_InfoRow, AgendaPanel_Layout, AgendaPanel_CalendarTurno, AgendaPanel_DiaCard, AgendaPanel_TimelineList, AgendaPanel_TurnoRow, AgendaPanel_SkeletonAgenda, AgendaPanel_Skel, AgendaPanel_WhatsAppIcon }
