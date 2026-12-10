import { fetchPanelRead } from "../../shared/panel-requests"

export const creditosActualizados = "creditos_actualizados"

export type Paquete = { creditos: number; precio_ars: number }
export type Creditos = {
    saldo: { incluidos: number; adicionales: number; cupo: number }
    paquetes: Paquete[]
    compra_disponible: boolean
    ultima_compra?: { creditos: number } | null
}

export function creditosUrl(baseUrl: string, slug: string) {
    return baseUrl.replace(/\/+$/, "") + "/admin/creditos/" + encodeURIComponent(slug)
}

export async function cargarCreditos(baseUrl: string, slug: string, token: string, signal?: AbortSignal): Promise<Creditos> {
    const response = await fetchPanelRead(creditosUrl(baseUrl, slug), {
        headers: { Authorization: "Bearer " + token }, cache: "no-store", signal,
    })
    if (!response.ok) throw Error("No pudimos consultar el saldo.")
    return response.json()
}
