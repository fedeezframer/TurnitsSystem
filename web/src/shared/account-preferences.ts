import type { StoredSession } from "./session-startup"

export type Notifications = { enabled: boolean; bookings: boolean; recommendations: boolean; system: boolean }
export type Appearance = { theme: "light" | "dark"; large_text: boolean; font: "system" | "sans" | "serif"; high_contrast: boolean }
export type AccountPreferences = { notifications: Notifications; appearance: Appearance }
export const defaultPreferences: AccountPreferences = {
  notifications: { enabled: true, bookings: true, recommendations: true, system: true },
  appearance: { theme: "light", large_text: false, font: "system", high_contrast: false },
}
const appearanceKey = "turnits:appearance"
export function storedAccountAppearance(): Appearance {
  try {
    const value = JSON.parse(localStorage.getItem(appearanceKey) || "null")
    if (value && (value.theme === "light" || value.theme === "dark")) return { ...defaultPreferences.appearance, ...value }
  } catch { /* Invalid local preference; use the server value when it arrives. */ }
  return defaultPreferences.appearance
}

export function applyAccountAppearance(appearance: Appearance, page: "account" | "panel" | "" = "") {
  const root = document.documentElement
  root.dataset.turnitsUiTheme = page === "panel" || page === "account" ? "light" : appearance.theme
  root.dataset.turnitsUiFont = appearance.font
  root.dataset.turnitsUiLargeText = String(appearance.large_text)
  root.dataset.turnitsUiHighContrast = String(appearance.high_contrast)
  root.dataset.turnitsUiPage = page
  try { localStorage.setItem(appearanceKey, JSON.stringify(appearance)) } catch { /* Browser storage may be unavailable. */ }
}

export async function fetchAccountPreferences(apiUrl: string, session: StoredSession, signal?: AbortSignal): Promise<AccountPreferences> {
  const response = await fetch(`${apiUrl}/cuenta/${encodeURIComponent(session.slug)}/preferencias`, {
    headers: { Authorization: `Bearer ${session.token}` }, cache: "no-store", signal,
  })
  const data = await response.json()
  if (!response.ok || !data.success) throw new Error(data.error || "No pudimos cargar las preferencias.")
  return { notifications: { ...defaultPreferences.notifications, ...data.notifications }, appearance: { ...defaultPreferences.appearance, ...data.appearance } }
}

export async function saveAccountPreference(apiUrl: string, session: StoredSession, section: keyof AccountPreferences, key: string, value: boolean | string): Promise<AccountPreferences> {
  const response = await fetch(`${apiUrl}/cuenta/${encodeURIComponent(session.slug)}/preferencias`, {
    method: "PUT", headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ section, values: { [key]: value } }),
  })
  const data = await response.json()
  if (!response.ok || !data.success) throw new Error(data.error || "No pudimos guardar la preferencia.")
  return { notifications: { ...defaultPreferences.notifications, ...data.notifications }, appearance: { ...defaultPreferences.appearance, ...data.appearance } }
}
