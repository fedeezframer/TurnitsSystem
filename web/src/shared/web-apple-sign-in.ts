type AppleAuthorization = { authorization: { state: string; code: string; id_token: string } }
type AppleSDK = { auth: { init(options: Record<string, unknown>): void; signIn(): Promise<AppleAuthorization> } }
let loading: Promise<AppleSDK> | undefined
function loadSDK() {
    if (loading) return loading
    loading = new Promise<AppleSDK>((resolve, reject) => {
        const script = document.createElement("script")
        const fail = () => {
            clearTimeout(timeout)
            loading = undefined
            script.remove()
            reject(new Error("No pudimos cargar Apple. Volvé a intentar."))
        }
        const timeout = window.setTimeout(fail, 15000)
        script.src = "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/es_ES/appleid.auth.js"
        script.onload = () => {
            clearTimeout(timeout)
            const sdk = (window as Window & { AppleID?: AppleSDK }).AppleID
            if (sdk?.auth) resolve(sdk)
            else fail()
        }
        script.onerror = fail
        document.head.appendChild(script)
    })
    return loading
}

async function post(api: string, path: string, body: object, token?: string, route = "/auth/apple") {
    const response = await fetch(api.replace(/\/+$/, "") + route + path, {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(25000),
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
        body: JSON.stringify(body),
    })
    const result = await response.json()
    if (!result?.success && result?.code !== "apple_registration_required")
        throw new Error(result?.error || "No pudimos iniciar sesión con Apple.")
    return result
}

export async function prepareApple(api: string, androidNative = false) {
    const route = androidNative ? "/auth/android/apple" : "/auth/apple"
    const { clientId, redirectURI, nonce } = await post(api, "/challenge", {}, undefined, route)
    if (!clientId || !nonce || (androidNative ? redirectURI !== "https://turnits.com/login" : redirectURI !== location.origin + "/login")) throw new Error("Revisá la configuración de Apple.")
    const sdk = await loadSDK()
    return async () => {
        const state = crypto.randomUUID()
        sdk.auth.init({ clientId, redirectURI, nonce, state, scope: "name email", usePopup: true })
        let result: AppleAuthorization
        try { result = await sdk.auth.signIn() }
        catch (e) {
            if ((e as {error?: string})?.error === "popup_closed_by_user") return null
            throw e
        }
        const auth = result?.authorization
        if (!auth?.id_token || !auth.code || auth.state !== state) throw new Error("Apple no pudo confirmar la sesión.")
        return post(api, "", { credential: auth.id_token, authorizationCode: auth.code, nonce }, undefined, route)
    }
}

export async function linkAppleWeb(api: string, ticket: string, token: string, androidNative = false) {
    await post(api, "/link", { registro_social: ticket }, token, androidNative ? "/auth/android/apple" : "/auth/apple")
}
