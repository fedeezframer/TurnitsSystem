import type { CapacitorConfig } from "@capacitor/cli"

const config: CapacitorConfig = {
  appId: "com.turnits.business",
  appName: "Turnits",
  webDir: "dist",
  server: { androidScheme: "https" },
  plugins: { CapacitorHttp: { enabled: true } },
}

export default config
