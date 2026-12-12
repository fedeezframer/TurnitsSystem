import { CapacitorHttp, registerPlugin } from "@capacitor/core"

const GoogleSignIn = registerPlugin<{
    signIn(options: { nonce: string }): Promise<{ credential?: string; cancelled?: boolean }>
}>("TurnitsGoogleSignIn")

export async function signInWithGoogleOnIOS(apiUrl: string) {
    const url = apiUrl.replace(/\/+$/, "") + "/auth/ios/google"
    const headers = { "Content-Type": "application/json" }
    const challenge = await CapacitorHttp.post({
        url: url + "/challenge", headers, data: {}, connectTimeout: 12000, readTimeout: 12000,
    })
    const nonce = challenge.data?.nonce
    if (challenge.status !== 200 || typeof nonce !== "string") {
        throw new Error(challenge.data?.error || "No pudimos iniciar el acceso con Google.")
    }
    const { credential, cancelled } = await GoogleSignIn.signIn({ nonce })
    if (cancelled) return null
    if (!credential) throw new Error("Google no devolvió una credencial.")
    const response = await CapacitorHttp.post({
        url, headers, data: { credential, nonce, tipo_cuenta: "negocio" },
        connectTimeout: 12000, readTimeout: 12000,
    })
    return response.data
}
