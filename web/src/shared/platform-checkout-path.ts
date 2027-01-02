const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const tipos=new Set(["plan","creditos"])
const origenes=new Set(["planes","cuenta","agenda","panel"])

export function platformCheckoutPath(id: string, tipo: "plan"|"creditos", origen?: string) {
    if (!uuid.test(id) || !tipos.has(tipo)) throw new Error("Compra inválida.")
    const query=new URLSearchParams({tipo})
    if(origen && origenes.has(origen))query.set("origen",origen)
    return "/checkout/"+encodeURIComponent(id)+"?"+query
}

export function safeCheckoutReturn(path: string) {
    if(typeof path!=="string"||!path.startsWith("/checkout/"))return ""
    try{
        const url=new URL(path,"https://turnits.com")
        const id=url.pathname.split("/")[2]
        if(url.origin!=="https://turnits.com"||url.pathname!=="/checkout/"+id||!uuid.test(id))return ""
        const tipo=url.searchParams.get("tipo")
        const origen=url.searchParams.get("origen")
        const retorno=url.searchParams.get("retorno")
        if(tipo&&!tipos.has(tipo))return ""
        const q=new URLSearchParams()
        if(tipo)q.set("tipo",tipo)
        if(origen&&origenes.has(origen))q.set("origen",origen)
        if(retorno&&["aprobado","pendiente","cancelado"].includes(retorno))q.set("retorno",retorno)
        return url.pathname+(q.size?"?"+q:"")
    }catch{return ""}
}

export function checkoutBackPath(tipo: "plan"|"creditos", origen: string, slug: string) {
    if(origen==="planes")return tipo==="creditos"?"/planes#creditos":"/planes"
    if(origen==="agenda")return "/panel/"+encodeURIComponent(slug)+"?seccion=agenda&vista=turnos"
    if(origen==="panel")return "/panel/"+encodeURIComponent(slug)
    return tipo==="creditos"?"/app/cuenta?seccion=plan#creditos":"/app/cuenta?seccion=plan"
}
