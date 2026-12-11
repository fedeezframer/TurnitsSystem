import { appConfig } from "../config"
import { selectStoredSession } from "./session-startup"

const storageKey = "turnits.ios-push-token"
let nativePush: { register(): Promise<{ authorized: boolean; token?: string }> } | undefined

function changeRegistration(method: "POST" | "DELETE", sessionToken: string, deviceToken: string) {
    return fetch(`${appConfig.apiUrl}/push/ios-device`, {
        method,
        headers: { Authorization: `Bearer ${sessionToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ token: deviceToken }),
        signal: AbortSignal.timeout(5000),
    })
}

export async function registerNativePush() {
    if (!appConfig.nativeBusinessApp) return
    const { Capacitor, registerPlugin } = await import("@capacitor/core")
    if (Capacitor.getPlatform() !== "ios") return
    const session = selectStoredSession()
    if (!session) return
    nativePush ??= registerPlugin<NonNullable<typeof nativePush>>("TurnitsPush")
    const registration = await nativePush.register()
    if (selectStoredSession()?.token !== session.token) return
    const previous = localStorage.getItem(storageKey)
    if (previous && previous !== registration.token) {
        await changeRegistration("DELETE", session.token, previous)
    }
    if (!registration.authorized || !registration.token) return
    localStorage.setItem(storageKey, registration.token)
    const response = await changeRegistration("POST", session.token, registration.token)
    if (!response.ok) throw new Error("No se pudo registrar el dispositivo para notificaciones.")
}

export function removeNativePush() {
    if (!appConfig.nativeBusinessApp) return
    const session = selectStoredSession()
    const token = localStorage.getItem(storageKey)
    if (!session || !token) return
    return import("@capacitor/core").then(({ Capacitor }) => {
        if (Capacitor.getPlatform() === "ios") return changeRegistration("DELETE", session.token, token).then(() => undefined)
    })
}
