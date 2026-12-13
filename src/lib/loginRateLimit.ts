/**
 * Login burst guard (prod release 2026-12): Workers Rate Limiting binding LOGIN_RL, 10 attempts / 60 s per client IP,
 * in front of the per-login lockout (10 failures / hour, partnerSecurity.ts). Keyed by IP only (never the phone).
 * Fails open when the binding is missing (local `next dev`) or errors: the per-login lockout still applies.
 */
export interface RateLimiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export const LOGIN_RATE_LIMITED = { error: "Bạn thử đăng nhập quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại.", code: "RATE_LIMITED" } as const;

/** true = allowed. No IP (should not happen behind Cloudflare) → one shared bucket, still limited. */
export async function loginAllowed(limiter: RateLimiter | undefined | null, ip: string | null): Promise<boolean> {
  if (!limiter) return true;
  try {
    const { success } = await limiter.limit({ key: `login:${ip ?? "unknown"}` });
    return success;
  } catch {
    return true;
  }
}

/** The LOGIN_RL binding from the Workers env (undefined outside Workers). */
export async function loginLimiter(): Promise<RateLimiter | undefined> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return (env as unknown as { LOGIN_RL?: RateLimiter }).LOGIN_RL;
  } catch {
    return undefined;
  }
}
