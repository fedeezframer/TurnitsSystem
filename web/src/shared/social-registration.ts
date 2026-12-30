type SocialRegistration = {
    id: string
    provider: "apple" | "google"
    ticket: string
    email: string
    name: string
    surname: string
    expires: number
}

const storageKey = "turnits-social-registration"

export function readSocialRegistration(): SocialRegistration | null {
    const id = new URLSearchParams(window.location.search).get("vinculacion")
    if (!id) return null
    try {
        const data = JSON.parse(sessionStorage.getItem(storageKey) || "null") as SocialRegistration | null
        return data?.id === id && data.expires > Date.now() ? data : null
    } catch {
        return null
    }
}

export function startSocialRegistration(
    href: string, provider: SocialRegistration["provider"],
    result: { registro_social?: string; email?: string; nombre?: string; apellido?: string },
) {
    if (!result.registro_social) {
        window.location.assign(href)
        return
    }
    const data: SocialRegistration = {
        id: crypto.randomUUID(), provider, ticket: result.registro_social,
        email: result.email || "", name: result.nombre || "", surname: result.apellido || "",
        expires: Date.now() + 45 * 60 * 1000,
    }
    sessionStorage.setItem(storageKey, JSON.stringify(data))
    const target = new URL(href, window.location.origin)
    target.searchParams.set("vinculacion", data.id)
    window.location.assign(target.href)
}

export function clearSocialRegistration() {
    sessionStorage.removeItem(storageKey)
}
