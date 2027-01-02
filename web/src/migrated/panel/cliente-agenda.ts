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

// Keep structured names as supplied. Legacy single-field names may already
// contain both given names and surnames; never guess where to split them.
export function camposNombreCliente(c?: Pick<ClienteAgenda, "nombre" | "apellido">) {
    const limpiar = (value?: string) => {
        const nombre = (value || "").trim()
        return nombre === "—" ? "" : nombre.slice(0, 80)
    }
    return { nombre: limpiar(c?.nombre), apellido: limpiar(c?.apellido) }
}

export function payloadNombreCliente(c: Pick<ClienteAgenda, "nombre" | "apellido">) {
    const { nombre, apellido } = camposNombreCliente(c)
    return { nombre, ...(apellido ? { apellido } : {}) }
}

function normalizar(valor: string) {
    return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
}

export function coincideNombreCliente(c: ClienteAgenda, consulta: string) {
    const texto = normalizar(consulta)
    const nombre = normalizar(nombreCliente(c))
    return !!texto && !!nombre && texto.split(/\s+/).every(palabra => nombre.includes(palabra))
}

export function telefonoClienteConPrefijo(telefono?: string) {
    const digitos = (telefono || "").replace(/\D/g, "").replace(/^00/, "")
    return digitos ? "+" + digitos : ""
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
