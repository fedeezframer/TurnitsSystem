export function loadBookingMpSdk(): Promise<void>
export function createBookingMpSdkLoader(options: { browser: { MercadoPago?: unknown }; document: Document; setTimer: (fn: () => void, ms: number) => number; clearTimer: (timer: number) => void; timeoutMs?: number }): () => Promise<void>
