// Presentation only: the payment recorded by the API is authoritative.
// The default full-payment assumption may be shown for elapsed appointments,
// including a closed cash day, but never counted as actual cash on the client.
export function pagoPresentacion({ total, recibido, computado, estado, estimado = false, finalizado = false, anulado = false, porcentaje = 30 }) {
    const porDefecto = !anulado && total > recibido && (estimado || (!estado && finalizado))
    const importe = anulado ? recibido : porDefecto ? total : computado ?? recibido
    const tasa = porcentaje > 0 && porcentaje < 100 ? porcentaje : 30
    const sena = Math.round(total * tasa / 100)
    const tipo = estado ?? (importe <= 0 ? "sin_cobro" : importe >= total && total > 0 ? "total" : importe === sena ? "sena" : "otro")
    const etiqueta = porDefecto ? "Pago completo (estimado)" : tipo === "total" ? "Pago completo"
        : tipo === "sena" ? "Seña" : tipo === "otro" ? "Pago parcial" : finalizado && estado === "sin_cobro" && !anulado ? "Sin pago (fiado)" : "Sin pago"
    return { porDefecto, importe, tipo, etiqueta, saldo: Math.max(0, total - importe), sena }
}

export function participacionColaborador(miembro, servicio, porcentajes) {
    const key = JSON.stringify([miembro.id, servicio.nombre])
    const base = miembro.puede_recibir_pagos_personales === true ? 100 : miembro.comision_por_servicio
    const configurado = base != null ? Number(base) : null
    const override = Object.prototype.hasOwnProperty.call(porcentajes, key)
    const valor = override ? porcentajes[key] : configurado == null ? "" : String(configurado)
    if (valor === "") return { key, valor, importe: null }
    const porcentaje = Number(valor)
    if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) return { key, valor, importe: null }
    // The API rounds the commission per appointment. Reuse that exact sum
    // at the configured rate; custom estimates deliberately remain local.
    const importe = porcentaje === configurado && servicio.liquidacion_estimada != null
        ? Number(servicio.liquidacion_estimada)
        : Math.round(Math.max(0, servicio.neto) * porcentaje) / 100
    return { key, valor, importe }
}

export function pagoManualPayload(pago, anticipo) {
    return {
        medio_cobro: pago.modo === "automatico" ? undefined : pago.modo === "none" ? "none" : pago.medio,
        sena_centavos: anticipo,
        tipo_pago_manual: pago.modo === "none" ? "sin_cobro" : pago.modo,
    }
}

// The authoritative display medium represents the local payment or most recent
// adjustment; the original booking method remains untouched for MP/receipt checks.
export function medioCobroVisible(turno) {
    if (turno.estado_cobro === "sin_cobro" && !turno.cobro_estimado && Number(turno.cobrado_centavos ?? turno.importe ?? turno.monto_pagado ?? 0) <= 0) return null
    const medio = turno.medio_cobro ?? turno.metodo_pago
    return typeof medio === "string" && medio !== "none" && medio.trim() ? medio : null
}
export function medioCobroEtiqueta(turno) {
    const medio = medioCobroVisible(turno)
    return medio === "transferencia" ? "Transferencia" : medio === "efectivo" ? "Efectivo"
        : medio === "mercadopago" ? "Mercado Pago" : medio ? "Sin especificar" : "Sin cobro registrado"
}

// Preselect the actual known collection method for corrections. The default
// for a new/unpaid/estimated visit remains transferencia.
export function medioLocalPreferido(turno) {
    const medio = turno.medio_cobro ?? turno.metodo_pago
    return ["efectivo", "transferencia", "otros"].includes(medio) ? medio : "transferencia"
}
