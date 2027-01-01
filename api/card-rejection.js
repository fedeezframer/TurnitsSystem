// Only documented provider codes may enter diagnostic logs or public messages.
const reasons = Object.freeze({
  cc_rejected_bad_filled_card_number: "Revisá el número de la tarjeta.",
  cc_rejected_bad_filled_date: "Revisá el vencimiento de la tarjeta.",
  cc_rejected_bad_filled_other: "Revisá los datos del titular y de la tarjeta.",
  cc_rejected_bad_filled_security_code: "Revisá el código de seguridad.",
  cc_rejected_call_for_authorize: "Tu banco requiere autorización para esta operación. Comprobalo con el emisor antes de volver a pagar.",
  cc_rejected_card_disabled: "La tarjeta no está habilitada para esta operación. Consultá a tu banco o elegí otro medio de pago.",
  cc_rejected_duplicated_payment: "Mercado Pago detectó una posible operación duplicada. Revisá la actividad de tu cuenta antes de volver a pagar.",
  cc_rejected_high_risk: "Mercado Pago rechazó la operación. Elegí otro medio de pago.",
  rejected_high_risk: "Mercado Pago rechazó la operación. Elegí otro medio de pago.",
  cc_rejected_blacklist: "Mercado Pago no pudo procesar la operación. Elegí otro medio de pago.",
  cc_rejected_insufficient_amount: "La tarjeta no tiene saldo o límite suficiente. Elegí otro medio de pago.",
  cc_rejected_invalid_installments: "La tarjeta no admite las cuotas seleccionadas.",
  cc_rejected_max_attempts: "Se alcanzó el límite de intentos. No repitas el pago con esta tarjeta.",
  cc_rejected_other_reason: "El emisor rechazó el pago. Consultá a tu banco o elegí otro medio de pago.",
  cc_rejected_time_out: "Mercado Pago no recibió respuesta a tiempo. Revisá la actividad de tu cuenta antes de repetir el pago.",
  cc_rejected_3ds_challenge: "No se completó la verificación de seguridad del banco. Consultá con el emisor.",
  cc_rejected_3ds_mandatory: "El banco requiere una verificación de seguridad para esta operación. Elegí otro medio de pago.",
  cc_amount_rate_limit_exceeded: "La operación supera el límite permitido por el medio de pago.",
  rejected_insufficient_data: "Mercado Pago necesita más datos para procesar el pago.",
  rejected_by_bank: "El banco rechazó el pago. Consultá al emisor de la tarjeta.",
  rejected_by_regulations: "Mercado Pago no autorizó la operación. Contactá con el proveedor.",
  rejected_by_biz_rule: "Mercado Pago no autorizó la operación. Contactá con el proveedor.",
  rejected_other_reason: "Mercado Pago rechazó el pago. Consultá la actividad de tu cuenta.",
  insufficient_amount: "El importe no fue aceptado por Mercado Pago. Consultá al proveedor.",
  bank_error: "No se pudo procesar el pago con el banco. Consultá la operación antes de repetirla."
});
export function cardRejectionDetail(pay) {
  const code = typeof pay?.status_detail === "string" && Object.hasOwn(reasons, pay.status_detail)
    ? pay.status_detail : "unknown";
  const paymentId = /^\d{1,32}$/.test(String(pay?.id ?? "")) ? String(pay.id) : null;
  return {code, paymentId, message: reasons[code] || "Mercado Pago no aprobó el pago. Revisá la actividad de tu cuenta o elegí otro medio de pago."};
}
