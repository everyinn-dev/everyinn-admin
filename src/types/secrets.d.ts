/**
 * Worker secrets (`wrangler secret put`) — `wrangler types` (env.d.ts) only lists bindings/vars it can see, so
 * secrets are declared here by interface merging. Values are never committed.
 */
interface CloudflareEnv {
  /** PTN-P: HMAC key of the partner assertion; same value in booking-core(-dev) and agent-core(-dev), not the landing. */
  PARTNER_ASSERTION_KEY?: string;
}
