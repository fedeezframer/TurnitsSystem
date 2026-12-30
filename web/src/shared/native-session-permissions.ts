import { Capacitor, registerPlugin } from "@capacitor/core"

const FirstSessionPermissions = registerPlugin<{
    request(): Promise<void>
}>("FirstSessionPermissions")

export async function requestFirstSessionPermissions() {
    if (Capacitor.getPlatform() !== "ios") return

    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    try {
        await FirstSessionPermissions.request()
    } catch (error) {
        console.warn("No se pudieron solicitar los permisos de iOS.", error)
    }
}
