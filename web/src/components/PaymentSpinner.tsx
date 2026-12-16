import "./PaymentSpinner.css"

export function PaymentSpinner({ label, size = 24 }: { label: string; size?: number }) {
  return <span role="status" aria-label={label} className="turnits-payment-spinner">
    <img src="/assets/mingcute_loading-line.svg" alt="" width={size} height={size} />
  </span>
}
