import { CapacitorHttp, registerPlugin } from "@capacitor/core"

const AppleSignIn = registerPlugin<{
    signIn(options: { nonce: string }): Promise<{
        credential?: string; authorizationCode?: string; cancelled?: boolean
    }>
}>("TurnitsAppleSignIn")

async function appleRequest(apiUrl: string, path: string, data: object, token?: string) {
    const url = apiUrl.replace(/\/+$/, "") + "/auth/ios/apple" + path
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (token) headers.Authorization = "Bearer " + token
    const response = await CapacitorHttp.post({
        url, headers, data, connectTimeout: 15000, readTimeout: 15000,
    })
    return response.data
}

export async function signInWithAppleOnIOS(apiUrl: string) {
    const challenge = await appleRequest(apiUrl, "/challenge", {})
    if (!challenge?.success || typeof challenge.nonce !== "string") {
        throw new Error(challenge?.error || "No pudimos iniciar el acceso con Apple.")
    }
    const nonce = challenge.nonce
    const { credential, authorizationCode, cancelled } = await AppleSignIn.signIn({ nonce })
    if (cancelled) return null
    if (!credential || !authorizationCode) throw new Error("Apple no devolvió una credencial.")
    return appleRequest(apiUrl, "", { nonce, credential, authorizationCode })
}

export async function linkAppleOnIOS(apiUrl: string, registrationTicket: string, token: string) {
    const result = await appleRequest(apiUrl, "/link", { registro_social: registrationTicket }, token)
    if (!result?.success) throw new Error(result?.error || "No pudimos vincular el acceso con Apple.")
}
