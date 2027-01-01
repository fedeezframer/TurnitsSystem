import { fetchPanelRead } from "../../shared/panel-requests"

export const creditosActualizados = "creditos_actualizados"

export type Paquete = { creditos: number; precio_ars: number }
export type CompraCreditos = { id: string; creditos: number; monto: number; medio: "tarjeta" | "mercadopago"; status: string; email?: string; public_key?: string; payment_url?: string | null }
export type Creditos = {
    saldo: { incluidos: number; adicionales: number; cupo: number }
    paquetes: Paquete[]
    compra_disponible: boolean
    tarjeta_disponible?: boolean
    compra_activa?: CompraCreditos | null
    ultima_compra?: { creditos: number } | null
}

export function creditosUrl(baseUrl: string, slug: string) {
    return baseUrl.replace(/\/+$/, "") + "/admin/creditos/" + encodeURIComponent(slug)
}

let precarga: { url: string; token: string; datos: Promise<Creditos> } | undefined

export function precargarCreditos(baseUrl: string, slug: string, token: string) {
    const url = creditosUrl(baseUrl, slug)
    if (precarga?.url === url && precarga.token === token) return
    const solicitud = { url, token, datos: cargarCreditos(baseUrl, slug, token, AbortSignal.timeout(8000)) }
    precarga = solicitud
    const descartar = () => { if (precarga === solicitud) precarga = undefined }
    void solicitud.datos.catch(descartar)
    window.setTimeout(descartar, 8000)
}

export function tomarPrecargaCreditos(baseUrl: string, slug: string, token: string) {
    if (precarga?.url !== creditosUrl(baseUrl, slug) || precarga.token !== token) return
    const datos = precarga.datos
    precarga = undefined
    return datos
}

export async function cargarCreditos(baseUrl: string, slug: string, token: string, signal?: AbortSignal): Promise<Creditos> {
    const response = await fetchPanelRead(creditosUrl(baseUrl, slug), {
        headers: { Authorization: "Bearer " + token }, cache: "no-store", signal,
    })
    if (!response.ok) throw Error("No pudimos consultar el saldo.")
    return response.json()
}
