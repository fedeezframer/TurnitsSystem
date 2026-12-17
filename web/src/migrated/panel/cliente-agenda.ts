export type ClienteAgenda = {
    bookingId: string
    nombre: string
    apellido?: string
    telefono?: string
    email?: string
    ultimaVisita?: string
    intervalo?: number
    turnos: number
    total: number
}

export const nombreCliente = (c: ClienteAgenda) =>
    [c.nombre, c.apellido].filter(v => v && v !== "—").join(" ").trim()

function normalizar(valor: string) {
    return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
}

export function coincideCliente(c: ClienteAgenda, consulta: string) {
    const texto = normalizar(consulta)
    if (!texto) return true
    if (/^[+()\d\s.-]+$/.test(texto)) {
        const numero = texto.replace(/\D/g, "")
        return !!numero && !!c.telefono?.replace(/\D/g, "").includes(numero)
    }
    const campos = normalizar(nombreCliente(c) + " " + (c.email || ""))
    return texto.split(/\s+/).every(palabra => campos.includes(palabra))
}

export function clientesVisibles(clientes: ClienteAgenda[], plan: string) {
    const limite = plan === "premium" ? Infinity : plan === "basico" ? 50 : 10
    return clientes.slice(0, limite).map(c => limite === 10 ? { ...c, telefono: undefined, email: undefined } : c)
}
