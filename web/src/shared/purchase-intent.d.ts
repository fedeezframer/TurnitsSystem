export type PurchaseSelection = { tipo: "plan"; plan: "basico" | "premium"; periodo: "mensual" | "anual" } | { tipo: "creditos"; creditos: 50 | 125 | 250 };
export type PurchaseLoginIntent = { nonce: string; selection: PurchaseSelection };
type StorageOptions = { storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">; now?: number; nonce?: string };
export function validPurchaseSelection(value: unknown): PurchaseSelection | null;
export function purchaseCatalogPath(selection?: unknown): string;
export function beginPurchaseLogin(selection: unknown, options?: StorageOptions): string;
export function readPurchaseLogin(search: string, options?: StorageOptions): PurchaseLoginIntent | null;
export function clearPurchaseLogin(intent: PurchaseLoginIntent, options?: StorageOptions): void;
export function rememberPurchaseNotice(notice: string, options?: StorageOptions): void;
export function takePurchaseNotice(options?: StorageOptions): string;
export function preparePurchaseAfterLogin(options: {
    selection: PurchaseSelection; api: string; slug: string; token: string;
    checkoutPath: (id: string, tipo: "plan" | "creditos", origen?: string) => string;
    request?: typeof fetch;
}): Promise<{ path: string; notice: string }>;
export function resumePurchaseLogin(options: { search: string; owner: boolean; api: string; slug: string; token: string; checkoutPath: (id: string, tipo: "plan" | "creditos", origen?: string) => string; request?: typeof fetch }): Promise<string>;
