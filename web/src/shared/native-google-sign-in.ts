import { CapacitorHttp, registerPlugin } from "@capacitor/core"

const GoogleSignIn = registerPlugin<{
    signIn(options: { nonce: string; serverClientId?: string }): Promise<{ credential?: string; cancelled?: boolean }>
}>("TurnitsGoogleSignIn")

async function signInNatively(apiUrl: string, platform: "ios" | "android", serverClientId?: string) {
    const url = apiUrl.replace(/\/+$/, "") + `/auth/${platform}/google`
    const headers = { "Content-Type": "application/json" }
    const challenge = await CapacitorHttp.post({
        url: url + "/challenge", headers, data: {}, connectTimeout: 12000, readTimeout: 12000,
    })
    const nonce = challenge.data?.nonce
    if (challenge.status !== 200 || typeof nonce !== "string") {
        throw new Error(challenge.data?.error || "No pudimos iniciar el acceso con Google.")
    }
    const { credential, cancelled } = await GoogleSignIn.signIn({ nonce, serverClientId })
    if (cancelled) return null
    if (!credential) throw new Error("Google no devolvió una credencial.")
    const response = await CapacitorHttp.post({
        url, headers, data: { credential, nonce, tipo_cuenta: "negocio" },
        connectTimeout: 12000, readTimeout: 12000,
    })
    return response.data
}

export function signInWithGoogleOnIOS(apiUrl: string) {
    return signInNatively(apiUrl, "ios")
}

export function signInWithGoogleOnAndroid(apiUrl: string, serverClientId: string) {
    return signInNatively(apiUrl, "android", serverClientId)
}
