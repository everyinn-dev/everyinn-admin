/** Client Idempotency-Key for one user intent (matches the BFF's `^[A-Za-z0-9._:-]{8,128}$`). */
export function newIntentKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${rand}`;
}
