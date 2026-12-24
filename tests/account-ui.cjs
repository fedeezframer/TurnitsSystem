const assert = require("node:assert/strict")
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || "playwright")
const base = process.env.ACCOUNT_TEST_URL || "http://127.0.0.1:4189"
const token = "eyJhbGciOiJub25lIn0." + Buffer.from(JSON.stringify({ slug: "demo", rol: "owner", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url") + ".test"

;(async () => {
  const browser = await chromium.launch({ headless: true, channel: "msedge" })
  const context = await browser.newContext({ reducedMotion: "reduce" })
  let expired = false, rejected = false, paused = false, cancelled = false
  const preferences = { notifications: { enabled: true, bookings: true, recommendations: true, system: true }, appearance: { theme: "light", large_text: false, font: "system", high_contrast: false } }
  const settings = { nombre_persona: "Ana", apellido: "Pérez", telefono: "+54 351 211 2007", business_name: "Demo", mp_status: "Conectado", acepta_transferencia: true, acepta_efectivo: false }
  const writes = []
  await context.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.hostname !== "negosocio.onrender.com") return route.continue()
    if (req.method() !== "GET") writes.push(url.pathname)
    if (url.pathname === "/suscripcion/demo/automatica/cancelar" && req.method() === "POST") cancelled = true
    const plan = { success: true, plan: "basico", estado: expired ? "suspendido" : "activo", fecha_vencimiento: "2026-12-04T00:00:00Z", vencida: expired, compra: null }
    let body = { success: true }
    if (url.pathname === "/verify-session") body = { active: true, rol: "owner", slug: "demo", email: "owner@example.com", nombre_persona: "Ana", business_name: "Demo", plan: "basico", suscripcion: { estado: plan.estado, vencida: expired, vencimiento_en: Date.parse(plan.fecha_vencimiento) } }
    if (url.pathname === "/settings/demo") {
      if (req.method() === "PUT") Object.assign(settings, req.postDataJSON())
      body = { success: true, settings }
    }
    if (url.pathname === "/cuenta/demo/preferencias") {
      if (req.method() === "PUT") {
        const { section, values } = req.postDataJSON()
        if (section === "appearance" && Object.hasOwn(values, "theme")) await new Promise(resolve => setTimeout(resolve, 800))
        Object.assign(preferences[section], values)
      }
      body = { success: true, ...preferences }
    }
    if (url.pathname === "/cuenta/demo/conexiones") body = { success: true, mercadopago: true, whatsapp: true, google: false }
    if (url.pathname === "/cuenta/demo/uso-plan") body = { success: true, uso: { miembros: 2, clientes: 43, tema_personalizado: true, medios: { mercadopago: true, transferencia: true, efectivo: false } } }
    if (url.pathname === "/cuenta/demo/facturacion") body = { success: true, periodo: url.searchParams.get("mes"), servicios: { mercadopago: 150000, transferencia: 10000, efectivo: 5000 } }
    if (url.pathname === "/auth/forgot-password") body = { success: true, message: "Si el email existe, vas a recibir un enlace." }
    if (url.pathname === "/suscripcion/demo") body = plan
    if (url.pathname === "/suscripcion/demo/automatica") body = { success: true, disponible: true, suscripcion: cancelled ? null : { estado: paused ? "paused" : "authorized", siguiente_cobro: "2026-12-04T00:00:00Z", ultimo_estado_pago: rejected ? "rejected" : "approved" } }
    if (url.pathname === "/finanzas/demo") body = { success: true, periodo: url.searchParams.get("mes"), summary: { ingresosBrutos: 150000, comisionesMercadoPago: 3000, comisionesTurnits: 1000 } }
    if (url.pathname === "/planes") body = { success: true, planes: [{ id: "gratis", nombre: "Gratis", precio_mensual: 0, miembros_adicionales: 0, clientes_visibles: 10, temas: false, pagos_directos: false }, { id: "basico", nombre: "Básico", precio_mensual: 19900, miembros_adicionales: 2, clientes_visibles: 50, temas: true, pagos_directos: true }, { id: "premium", nombre: "Premium", precio_mensual: 29900, miembros_adicionales: null, clientes_visibles: null, temas: true, pagos_directos: true }] }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    await page.goto(base + "/app/cuenta")
    await page.waitForURL(/\/login/)
    assert.match(page.url(), /volver=/)
    await context.addInitScript(value => { try { localStorage.setItem("access_token", value) } catch {} }, token)
    for (const width of [375, 390, 768, 1280, 1366, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(base + "/app/cuenta")
      if (width < 720) {
        await page.getByRole("navigation", { name: "Configuración de cuenta" }).waitFor()
        assert.equal(await page.getByRole("heading", { name: "Tus datos" }).isVisible(), false)
        const back = await page.getByRole("button", { name: "Volver al panel" }).boundingBox()
        assert(back && back.x > width - 70, "el botón global queda arriba a la derecha")
        if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/menu-" + width + ".png", fullPage: true })
        if (width === 375) {
          await page.getByRole("button", { name: "Volver al panel" }).click()
          await page.waitForURL(/\/panel\/demo/)
          await page.goto(base + "/app/cuenta")
        }
        await page.getByRole("button", { name: "Tus datos" }).click()
        assert.equal(await page.getByRole("navigation", { name: "Configuración de cuenta" }).isVisible(), false)
      }
      await page.getByRole("heading", { name: "Tus datos" }).waitFor()
      if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/datos-" + width + ".png", fullPage: true })
      await page.getByText("Ana Pérez").waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      if (width < 720) await page.getByRole("button", { name: "Volver al menú de Cuenta" }).click()
      if (width < 720) assert.equal(await page.getByRole("navigation", { name: "Configuración de cuenta" }).isVisible(), true)
      await page.getByRole("button", { name: "Facturación" }).click()
      await page.getByText("$150.000").waitFor()
      if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/facturacion-" + width + ".png", fullPage: true })
      if (width < 720) await page.getByRole("button", { name: "Volver al menú de Cuenta" }).click()
      await page.getByRole("button", { name: "Notificaciones" }).click()
      await page.getByRole("switch", { name: "Notificaciones de reservas" }).waitFor()
      if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/notificaciones-" + width + ".png", fullPage: true })
      if (width < 720) await page.getByRole("button", { name: "Volver al menú de Cuenta" }).click()
      await page.getByRole("button", { name: "Conexiones" }).click()
      await page.getByText("✓ Vinculado").first().waitFor()
      if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/conexiones-" + width + ".png", fullPage: true })
      if (width < 720) await page.getByRole("button", { name: "Volver al menú de Cuenta" }).click()
      await page.getByRole("button", { name: "Seguridad" }).click()
      await page.getByRole("button", { name: /Cambiar/ }).waitFor()
      if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/seguridad-" + width + ".png", fullPage: true })
      if (width < 720) await page.getByRole("button", { name: "Volver al menú de Cuenta" }).click()
      await page.getByRole("button", { name: "Tu plan" }).click()
      await page.getByText("Débito automático: Activo").waitFor()
      await page.getByText("$19.900 /mes").waitFor()
      await page.getByText(/Clientes visibles: 43 de 50 permitidos/).waitFor()
      await page.getByText(/33 clientes dejarían de estar visibles/).waitFor()
      if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/plan-" + width + ".png", fullPage: true })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
    await page.getByRole("button", { name: "Seguridad" }).click()
    await page.getByRole("button", { name: "Cambiar contraseña" }).click()
    await page.getByText("Revisá tu correo para cambiar la contraseña.").waitFor()
    assert.equal(writes.includes("/auth/forgot-password"), true)
    await page.getByRole("button", { name: "Tus datos" }).click()
    await page.getByRole("button", { name: "Editar nombre personal" }).click()
    assert.equal(await page.getByRole("textbox", { name: "Nombre", exact: true }).locator("xpath=ancestor::*[@data-account-row]").count(), 1)
    await page.getByRole("textbox", { name: "Nombre", exact: true }).fill("Ana María")
    await page.getByRole("button", { name: "Guardar" }).click()
    await page.getByText("Ana María Pérez").waitFor()
    await page.getByRole("button", { name: "Editar correo electrónico" }).click()
    assert.equal(await page.getByRole("textbox", { name: "Nuevo correo" }).locator("xpath=ancestor::*[@data-account-row]").count(), 1)
    await page.getByRole("textbox", { name: "Nuevo correo" }).fill("nuevo@example.com")
    await page.getByRole("button", { name: "Enviar enlace" }).click()
    await page.getByText(/Revisá el nuevo correo/).waitFor()
    assert.equal(writes.includes("/cuenta/demo/cambiar-email"), true)
    await page.getByRole("button", { name: "Notificaciones" }).click()
    await page.getByRole("switch", { name: "Notificaciones de reservas" }).click()
    await page.getByRole("switch", { name: "Notificaciones de reservas" }).and(page.locator('[aria-checked="false"]')).waitFor()
    await page.reload()
    assert.equal(await page.getByRole("switch", { name: "Notificaciones de reservas" }).getAttribute("aria-checked"), "false")
    await page.getByRole("button", { name: "Apariencia" }).click()
    await page.getByRole("switch", { name: "Modo oscuro" }).click()
    assert.equal(await page.evaluate(() => document.documentElement.dataset.turnitsUiTheme), "dark")
    if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/apariencia-dark-1280.png", fullPage: true })
    await page.goto(base + "/panel/demo")
    await page.waitForFunction(() => document.documentElement.dataset.turnitsUiPage === "panel")
    await page.locator(".turnits-panel-content").waitFor()
    if (process.env.ACCOUNT_SCREENSHOTS) { await page.waitForTimeout(1800); await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/panel-dark-1280.png", fullPage: true }) }
    assert.notEqual(await page.locator(".turnits-panel-content").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(0, 0, 0)")
    assert.equal(await page.locator("#root").evaluate(node => getComputedStyle(node).filter), "none")
    await page.goto(base + "/app/cuenta?seccion=apariencia")
    await page.getByRole("switch", { name: "Aumento de letras" }).waitFor()
    await page.getByRole("switch", { name: "Aumento de letras" }).click()
    await page.getByRole("combobox", { name: "Fuente" }).selectOption("serif")
    await page.getByRole("switch", { name: "Contraste alto" }).click()
    if (process.env.ACCOUNT_SCREENSHOTS) await page.screenshot({ path: process.env.ACCOUNT_SCREENSHOTS + "/apariencia-1280.png", fullPage: true })
    await page.reload()
    await page.getByRole("switch", { name: "Contraste alto" }).waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.dataset.turnitsUiTheme), "dark")
    await page.getByRole("button", { name: "Tu plan" }).click()
    await page.getByRole("button", { name: "Cancelar suscripción" }).click()
    await page.getByRole("heading", { name: "Suscripción de Mercado Pago" }).waitFor()
    await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === "/suscripcion/demo/automatica/cancelar"),
      page.getByRole("button", { name: "Cancelar suscripción" }).last().click(),
    ])
    assert.equal(writes.includes("/suscripcion/demo/automatica/cancelar"), true)
    await page.getByText("Débito automático: Activo").waitFor({ state: "hidden" })
    cancelled = false
    rejected = true
    await page.reload()
    await page.getByText(/Mercado Pago rechazó el último cobro/).waitFor()
    paused = true
    await page.reload()
    await page.getByText("Débito automático: Pausado").waitFor()
    cancelled = true
    await page.reload()
    await page.getByRole("button", { name: "Cancelar suscripción" }).click()
    await page.getByText(/Este plan no tiene débito automático/).waitFor()
    await page.getByRole("button", { name: "Cerrar planes" }).click()
    cancelled = false
    expired = true
    await page.reload()
    await page.getByText(/La agenda está pausada/).waitFor()
    await page.getByRole("button", { name: "Renovar o pasar a Gratis" }).click()
    await page.getByText(/Un plan para cada etapa|Plan Básico/).first().waitFor()
    assert.equal(writes.some(path => /pagar|eliminar/.test(path)), false)
    await page.goto(base + "/renovar")
    await page.waitForURL(/\/app\/cuenta\?seccion=plan/)
    console.log("Cuenta: sesión ausente, desktop/mobile, plan activo/vencido, débito activo/pausado y rechazo simulados.")
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
