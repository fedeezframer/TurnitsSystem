import type { SeccionId } from "../migrated/panel/common"

export type CatalogView = "servicios" | "extras" | "promociones" | "suscripciones" | "offers"
export type ScheduleView = "weekly" | "exceptions"
const sections: SeccionId[] = ["inicio", "agenda", "servicios", "clientes", "consultas", "horarios", "pagos", "finanzas", "analisis", "temas", "equipo", "perfil"]
const branchSections: SeccionId[] = ["inicio", "agenda", "servicios", "clientes", "horarios", "finanzas", "equipo"]

export function readPanelSection(params: URLSearchParams, branch: boolean): SeccionId {
    const section = params.get("seccion") as SeccionId
    if (!branch && params.get("onboarding") !== "mp" && (section === "pagos" || ["mp_success", "mp_error"].includes(params.get("status") || ""))) return "pagos"
    if (section === "pagos" && params.get("onboarding") === "mp") return "inicio"
    return (branch ? branchSections : sections).includes(section) ? section : "inicio"
}

export function readCatalogView(value: string | null | undefined, branch = false): CatalogView {
    const allowed = branch ? ["servicios", "extras", "promociones"] : ["servicios", "extras", "promociones", "suscripciones", "offers"]
    return allowed.includes(value || "") ? value as CatalogView : "servicios"
}

export function readScheduleView(value: string | null | undefined): ScheduleView {
    return value === "exceptions" ? "exceptions" : "weekly"
}

export type EmployeeSection = "inicio" | "servicios" | "agenda" | "horarios" | "pagos" | "equipo"
export function readEmployeeSection(params: URLSearchParams): EmployeeSection {
    if (["mp_success", "mp_error"].includes(params.get("status") || "")) return "pagos"
    const section = params.get("seccion") as EmployeeSection
    return ["inicio", "servicios", "agenda", "horarios", "pagos", "equipo"].includes(section) ? section : "inicio"
}
