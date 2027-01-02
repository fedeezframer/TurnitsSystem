import { useEffect, useId, useRef, useState } from "react"
import { BackButton } from "../../components/BackButton"
import { createPortal } from "react-dom"
import { cargarCreditos, creditosActualizados, creditosUrl, tomarPrecargaCreditos, type Creditos, type CompraCreditos, type Paquete } from "./creditos-saldo"
import { loadBookingMpSdk } from "../../shared/booking-mp-sdk.js"
import { appConfig } from "../../config"
import { platformCheckoutPath } from "../../shared/platform-checkout-path"

import "./creditos-cuenta.css"

const pesos = new Intl.NumberFormat("es-AR", {
    style: "currency", currency: "ARS", maximumFractionDigits: 0,
})

const precioUnitario = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 })

const paquetesIniciales = [
    { creditos: 50, precio_ars: 9200 },
    { creditos: 125, precio_ars: 16700 },
    { creditos: 250, precio_ars: 29300 },
]

function CreditoCardBrick({ compra, onSubmit }: { compra: CompraCreditos; onSubmit: (card: any)=>Promise<void> }) {
    const id = useRef("tn-credit-card-" + Math.random().toString(36).slice(2))
    const callback = useRef(onSubmit)
    callback.current = onSubmit
    const [ready, setReady] = useState(false)
    const [slow, setSlow] = useState(false)
    const [error, setError] = useState("")
    const [retry, setRetry] = useState(0)
    const sending = useRef(false)
    useEffect(() => {
        let cancelled = false, mounted = false, controller: any
        setReady(false); setSlow(false); setError("")
        const slowTimer = window.setTimeout(() => { if (!cancelled && !mounted) setSlow(true) }, 8000)
        const deadline = window.setTimeout(() => { if (!cancelled && !mounted) setError("El formulario está tardando demasiado. Reintentá o elegí Mercado Pago.") }, 25000)
        const clear = () => { window.clearTimeout(slowTimer); window.clearTimeout(deadline) }
        loadBookingMpSdk().then(async () => {
            if (cancelled) return
            const mp = new (window as any).MercadoPago(compra.public_key, { locale: "es-AR" })
            const instance = await mp.bricks().create("cardPayment", id.current, {
                initialization: { amount: Number(compra.monto), payer: { email: compra.email } },
                customization: { paymentMethods: { minInstallments: 1, maxInstallments: 1 },
                    visual: { hideFormTitle: true, style: { theme: "default", customVariables: { baseColor: "#196b1f", borderRadiusMedium: "12px" } } } },
                callbacks: {
                    onReady: () => { if (!cancelled) { mounted = true; clear(); setReady(true); setError(""); setSlow(false) } },
                    onError: () => { if (!cancelled) { if (!mounted) { clear(); setError("No pudimos cargar el formulario seguro.") } else setError("Revisá los datos de la tarjeta.") } },
                    onSubmit: async (card: any) => {
                        if (cancelled || sending.current) throw new Error("El pago está en curso.")
                        sending.current = true
                        setError("")
                        try { await callback.current(card) } finally { sending.current = false }
                    },
                },
            })
            if (cancelled) void instance.unmount(); else controller = instance
        }).catch(() => { if (!cancelled) { clear(); setError("No pudimos abrir el formulario seguro.") } })
        return () => { cancelled = true; clear(); if (controller) Promise.resolve(controller.unmount()).catch(() => {}) }
    }, [compra.id, compra.monto, compra.public_key, compra.email, retry])
    return <div>
        {!ready && !error && <p role="status">{slow ? "Mercado Pago está demorando en cargar…" : "Cargando formulario seguro…"}</p>}
        {error && <p role="status">{error}</p>}
        {!ready && error && <button type="button" className="turnits-creditos-buy" onClick={() => setRetry(n => n + 1)}>Reintentar formulario</button>}
        <div id={id.current} />
        <p style={{ fontSize: 12, color: "#64748b" }}>Pago procesado por Mercado Pago. Turnits no guarda el número de tarjeta ni el CVV.</p>
    </div>
}

export default function CreditosCuenta({ baseUrl, slug, token, onClose, catalogPage = false, purchaseAllowed = true, onGuestSelect }: {
    baseUrl: string; slug: string; token: string; onClose?: () => void; catalogPage?: boolean; purchaseAllowed?: boolean; onGuestSelect?: (creditos: number) => void
}) {
    const titulo = useId()
    const inline = !onClose
    const guest = !slug && !token && Boolean(onGuestSelect) && !appConfig.nativeBusinessApp
    const checkoutOrigin = catalogPage ? "planes" : inline ? "cuenta" : "agenda"
    const [datos, setDatos] = useState<Creditos>()
    const [compra, setCompra] = useState<number>()
    const [elegido, setElegido] = useState<Paquete>()
    const [checkout, setCheckout] = useState<CompraCreditos>()
    const [pagoBusy, setPagoBusy] = useState(false)
    const [aviso, setAviso] = useState("")
    const [error, setError] = useState("")
    const dialogo = useRef<HTMLDialogElement>(null)
    const bloqueado = useRef(false)
    const url = creditosUrl(baseUrl, slug)

    useEffect(() => {
        if (!inline) dialogo.current?.showModal()
    }, [inline])

    useEffect(() => {
        if (!slug || !token) return
        const controller = new AbortController()
        const headers = { Authorization: "Bearer " + token }
        const params = new URLSearchParams(window.location.search)
        const id = params.get("compra_creditos")
        let timer: number | undefined
        const cargar = async (anticipada?: Promise<Creditos>) => {
            const saldo = await (anticipada ?? cargarCreditos(baseUrl, slug, token, controller.signal))
            if (!controller.signal.aborted) { setDatos(saldo); if (saldo.compra_activa) setCheckout(current => current ?? saldo.compra_activa ?? undefined) }
        }
        const consultarCompra = async (intento: number) => {
            try {
                const response = await fetch(url + "/compra/" + encodeURIComponent(id || ""), {
                    headers, cache: "no-store", signal: controller.signal,
                })
                if (!response.ok) throw Error()
                const data = await response.json()
                if (data.estado === "acreditada") {
                    setAviso("Se acreditaron " + data.creditos + " créditos.")
                    setCheckout(undefined); setElegido(undefined)
                    await cargar()
                    if (!controller.signal.aborted) window.dispatchEvent(new Event(creditosActualizados))
                } else if (data.estado === "revocada") {
                    setAviso("El pago fue revertido.")
                } else {
                    setAviso("El saldo se actualiza cuando Mercado Pago confirma el pago.")
                    if (intento < 8) timer = window.setTimeout(() => void consultarCompra(intento + 1), 3000)
                }
            } catch {
                if (!controller.signal.aborted) setAviso("No pudimos consultar el pago. Volvé a abrir Créditos para revisar el saldo.")
            }
        }
        const anticipada = window.location.hash === "#creditos" ? tomarPrecargaCreditos(baseUrl, slug, token) : undefined
        void cargar(anticipada)
            .catch(() => { if (!controller.signal.aborted) setError("No pudimos consultar el saldo.") })
            .then(() => {
                if (!controller.signal.aborted && id && params.get("estado_creditos") !== "cancelada") void consultarCompra(1)
            })
        return () => {
            controller.abort()
            window.clearTimeout(timer)
        }
    }, [baseUrl, url, slug, token])

    async function comprar(creditos: number, medio: "mercadopago" | "tarjeta") {
        if (!appConfig.nativeBusinessApp && checkout?.id) {window.location.assign(platformCheckoutPath(checkout.id,"creditos",checkoutOrigin));return}
        if (bloqueado.current || !purchaseAllowed || !datos?.compra_disponible) return
        bloqueado.current = true
        setCompra(creditos)
        setError("")
        try {
            const response = await fetch(url + "/compra", {
                method: "POST",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ creditos, medio, ...(!appConfig.nativeBusinessApp ? {origen:"checkout",origen_checkout:checkoutOrigin} : inline ? { origen:"cuenta" } : {}) }),
            })
            const data = await response.json()
            if (data.compra) setCheckout(data.compra)
            if (!response.ok) throw Error(data.error)
            if (!appConfig.nativeBusinessApp && data.compra?.id) {window.location.assign(platformCheckoutPath(data.compra.id,"creditos",checkoutOrigin));return}
            if (medio === "mercadopago") {
                const destino = new URL(data.url || data.compra?.payment_url)
                if (destino.protocol !== "https:" || destino.hostname !== "www.mercadopago.com.ar") throw Error()
                window.location.assign(destino.href)
            } else if (!data.compra?.public_key) throw Error("No pudimos preparar el formulario de tarjeta.")
        } catch (err) {
            setError(err instanceof Error && err.message ? err.message : "No pudimos abrir el pago.")
            // A timeout may still have created a purchase. Resume it instead of issuing another.
            void cargarCreditos(baseUrl,slug,token).then(saldo => { setDatos(saldo); if(saldo.compra_activa) setCheckout(saldo.compra_activa) }).catch(()=>{})
        } finally {
            setCompra(undefined)
            bloqueado.current = false
        }
    }

    useEffect(() => {
        if (elegido && datos?.tarjeta_disponible) void loadBookingMpSdk().catch(()=>{})
    }, [elegido, datos?.tarjeta_disponible])

    async function aplicarResultado(data: any) {
        if (data.estado === "acreditada" || data.status === "approved") {
            setAviso("Se acreditaron " + data.creditos + " créditos.")
            setCheckout(undefined); setElegido(undefined)
            try { const saldo = await cargarCreditos(baseUrl, slug, token); setDatos(saldo); window.dispatchEvent(new Event(creditosActualizados)) }
            catch { setAviso("Pago aprobado. Volvé a abrir Créditos para ver tu saldo actualizado.") }
        } else {
            setCheckout(current => current ? {...current, status: data.status || "unknown"} : current)
            setAviso(data.message || (data.status === "nuevo" ? "" : data.status === "rejected" ? "No se aprobó el pago. Podés elegir otro medio." : "Consultá el estado antes de volver a pagar."))
        }
    }
    async function consultarEstado(id: string) {
        const response=await fetch(url+"/compra/"+encodeURIComponent(id),{headers:{Authorization:"Bearer "+token},cache:"no-store"})
        const data=await response.json()
        if(!response.ok)throw Error(data.error || "No pudimos confirmar el pago.")
        await aplicarResultado(data)
    }
    useEffect(() => {
        if(!checkout || !["procesando","pending","unknown"].includes(checkout.status))return
        let running=false, stopped=false
        const id=checkout.id
        const check=async()=>{if(stopped||running||bloqueado.current)return;running=true;try{await consultarEstado(id)}catch{}finally{running=false}}
        void check()
        const timer=window.setInterval(check,5000)
        return ()=>{stopped=true;window.clearInterval(timer)}
    }, [checkout?.id, checkout?.status, url, token])

    async function pagarTarjeta(card: any) {
        if(!checkout || checkout.status!=="nuevo" || bloqueado.current)throw Error("Consultá el estado antes de volver a pagar.")
        bloqueado.current=true;setPagoBusy(true);setError("");setAviso("")
        try{
            const response=await fetch(url+"/compra/"+encodeURIComponent(checkout.id)+"/pagar",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({card})})
            const data=await response.json()
            if(!response.ok){
                setCheckout(current=>current?{...current,status:data.status||"unknown"}:current)
                setError(data.error||"No pudimos confirmar el pago.");throw Error(data.error||"Pago no confirmado.")
            }
            await aplicarResultado(data)
        }catch(error){
            if(!(error instanceof Error && error.message))setError("No pudimos confirmar el resultado.")
            // On a transport failure the server may already have received the token.
            if(error instanceof TypeError || error instanceof SyntaxError){setCheckout(current=>current?{...current,status:"unknown"}:current);setError("No pudimos confirmar el resultado. Consultá el estado antes de volver a pagar.")}
            throw error
        }finally{bloqueado.current=false;setPagoBusy(false)}
    }
    async function volver() {
        if(bloqueado.current||pagoBusy)return
        if(!checkout){setElegido(undefined);return}
        bloqueado.current=true;setPagoBusy(true);setError("")
        try{
            if(!["approved","rejected","cancelled","refunded","charged_back"].includes(checkout.status)){
                const response=await fetch(url+"/compra/"+encodeURIComponent(checkout.id)+"/cancelar",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:"{}"})
                const data=await response.json()
                if(!response.ok)throw Error(data.error||"Consultá el estado antes de volver a pagar.")
            }
            setCheckout(undefined);setElegido(undefined);setAviso("")
        }catch(err){setError(err instanceof Error?err.message:"No pudimos cerrar el pago.")}
        finally{bloqueado.current=false;setPagoBusy(false)}
    }
    const metodoActivo = checkout?.medio
    const terminal = checkout && ["rejected","cancelled","refunded","charged_back"].includes(checkout.status)
    const enCurso = checkout && ["procesando","pending","unknown"].includes(checkout.status)
    const resumen = checkout && !appConfig.nativeBusinessApp ? <section style={{display:"grid",gap:12}}><strong>{checkout.creditos} créditos · {pesos.format(checkout.monto)}</strong><p>Consultá o completá tu compra en el checkout.</p><a className="turnits-creditos-buy" href={platformCheckoutPath(checkout.id,"creditos",checkoutOrigin)}>Continuar compra</a></section> : checkout ? <section style={{display:"grid",gap:12}}>
        <strong>{checkout.creditos} créditos · {pesos.format(checkout.monto)}</strong>
        {metodoActivo==="tarjeta" && checkout.status==="nuevo" && checkout.public_key && <CreditoCardBrick compra={checkout} onSubmit={pagarTarjeta}/>}
        {metodoActivo==="mercadopago" && checkout.status==="nuevo" && checkout.payment_url && <a className="turnits-creditos-buy" href={checkout.payment_url}>Continuar a Mercado Pago</a>}
        {pagoBusy && <p role="status">Procesando…</p>}
        {(enCurso || metodoActivo==="mercadopago") && <button type="button" className="turnits-creditos-buy" disabled={pagoBusy} onClick={()=>void consultarEstado(checkout.id).catch(e=>setError(e.message))}>Consultar estado del pago</button>}
        {(terminal || checkout.status==="nuevo") && <button type="button" className="turnits-creditos-buy" disabled={pagoBusy} onClick={()=>void volver()}>Volver al checkout</button>}
    </section> : elegido ? <section style={{display:"grid",gap:12}}>
        <strong>{elegido.creditos} créditos · {pesos.format(elegido.precio_ars)}</strong>
        <p>Elegí cómo querés pagar.</p>
        <button type="button" className="turnits-creditos-buy" disabled={compra!==undefined} onClick={()=>void comprar(elegido.creditos,"mercadopago")}>Mercado Pago</button>
        {datos?.tarjeta_disponible && <button type="button" className="turnits-creditos-buy" disabled={compra!==undefined} onClick={()=>void comprar(elegido.creditos,"tarjeta")}>Tarjeta de crédito o débito</button>}
        <button type="button" className="turnits-creditos-buy" disabled={compra!==undefined} onClick={()=>setElegido(undefined)}>Volver</button>
    </section> : null

    const paquetes = datos?.paquetes ?? paquetesIniciales
    const content = <div className="turnits-creditos-content">
        <header className="turnits-creditos-header">
            <div>
                <h2 id={titulo}>Créditos</h2>
                <p>Para registrar turnos manuales.</p>
            </div>
            {onClose && <BackButton onClick={onClose} aria-label="Cerrar créditos" />}
        </header>
        {!guest && <p className="turnits-creditos-saldo" aria-live="polite" aria-busy={!datos && !error}>
            <img src="/assets/account/akar-icons_ticket.svg" width="18" height="18" alt="" />
            <span>{datos ? <strong>{datos.saldo.incluidos + datos.saldo.adicionales}</strong> : error ? <strong>—</strong> : <span className="turnits-creditos-precio-pendiente" aria-hidden="true" />} créditos disponibles</span>
        </p>}
        {guest && <p>Elegí un paquete e ingresá como titular de tu negocio para completar la compra.</p>}
        {aviso && <p role="status">{aviso}</p>}
        {catalogPage && datos && !datos.compra_disponible && <p>La compra de créditos no está disponible para tu cuenta.</p>}
        {resumen}
        {(!resumen || (!appConfig.nativeBusinessApp && checkout)) && paquetes.length > 0 && <ul className="turnits-creditos-paquetes" aria-label="Paquetes de créditos" aria-busy={!guest && !datos && !error}>
            {paquetes.map(paquete => {
                const ultimaCompra = paquete.creditos === datos?.ultima_compra?.creditos
                const recomendado = paquete.creditos === 125 && !ultimaCompra
                return <li key={paquete.creditos} data-recomendado={recomendado} data-ultima-compra={ultimaCompra}>
                    {(ultimaCompra || recomendado) && <span className="turnits-creditos-destacado">
                        {ultimaCompra ? "Última compra" : "Recomendado"}
                    </span>}
                    <div className="turnits-creditos-paquete">
                        <h3>{paquete.creditos} créditos</h3>
                        <strong>{pesos.format(paquete.precio_ars)}</strong>
                        <small>{precioUnitario.format(paquete.precio_ars / paquete.creditos)} por crédito</small>
                    </div>
                    <button className="turnits-creditos-buy" type="button" disabled={!guest && (!datos?.compra_disponible || !purchaseAllowed || compra !== undefined)}
                        data-procesando={compra === paquete.creditos} aria-busy={compra === paquete.creditos}
                        onClick={() => {if(guest)onGuestSelect?.(paquete.creditos);else if(appConfig.nativeBusinessApp)setElegido(paquete);else void comprar(paquete.creditos,datos?.tarjeta_disponible?"tarjeta":"mercadopago")}} aria-label={"Comprar " + paquete.creditos + " créditos"}>
                        Comprar
                    </button>
                </li>
            })}
        </ul>}
        {error && <p role="alert">{error}</p>}
    </div>

    if (inline) return <section id="creditos" tabIndex={-1} className="turnits-creditos-inline" aria-labelledby={titulo}>{content}</section>

    return createPortal(
        <dialog ref={dialogo} className="turnits-creditos-dialog" aria-labelledby={titulo}
            onCancel={event => { event.preventDefault(); onClose() }}
            onClick={event => { if (event.target === event.currentTarget) onClose() }}>
            {content}
        </dialog>, document.body
    )
}
