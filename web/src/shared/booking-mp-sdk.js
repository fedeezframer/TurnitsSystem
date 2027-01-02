// Load the official payment SDK only when checkout offers card payment.
// One in-flight request is shared between preloading and opening the form.
export function createBookingMpSdkLoader({ browser, document, setTimer, clearTimer, timeoutMs = 20000 }) {
    let inFlight = null
    return function load() {
        if (typeof browser.MercadoPago === "function") return Promise.resolve()
        if (inFlight) return inFlight
        let resolve, reject
        const pending = new Promise((ok, fail) => { resolve = ok; reject = fail })
        inFlight = pending
        const script = document.createElement("script")
        script.src = "https://sdk.mercadopago.com/js/v2"
        script.async = true
        let timer
        let finished = false
        function complete(error) {
            if (finished) return
            finished = true
            clearTimer(timer)
            script.onload = null
            script.onerror = null
            if (error) {
                script.remove()
                inFlight = null
                reject(error)
            } else {
                resolve()
            }
        }
        script.onload = () => complete(typeof browser.MercadoPago === "function" ? null : new Error("El SDK de Mercado Pago no se inicializó."))
        script.onerror = () => complete(new Error("No se pudo cargar el formulario de tarjeta."))
        timer = setTimer(() => complete(new Error("Mercado Pago está demorando demasiado en cargar.")), timeoutMs)
        try { document.head.appendChild(script) }
        catch (error) { complete(error) }
        return pending
    }
}
let browserLoader
export function loadBookingMpSdk() {
    browserLoader ??= createBookingMpSdkLoader({
        browser: window, document, setTimer: window.setTimeout.bind(window), clearTimer: window.clearTimeout.bind(window),
    })
    return browserLoader()
}
