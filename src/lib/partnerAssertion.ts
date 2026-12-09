/**
 * PTN-P partner assertion — SIGN ONLY (Admin is the issuer; Booking Core and agent-core verify with the same algorithm
 * in their own `src/lib/partnerAssertion.ts`). Spec: PTN-P §1.
 *
 *   token   = "v1." + payload + "." + sig
 *   payload = base64url(no padding) of UTF-8 JSON {"v":1,"pid":<int>,"name":"<string>","epoch":<int>,"iat":<s>,"exp":<s>,"aud":"ei-core"}
 *   sig     = base64url(no padding) HMAC-SHA256(key = UTF-8 PARTNER_ASSERTION_KEY, message = UTF-8 "v1." + payload)
 *   exp     = iat + 120
 *
 * Sent as header `x-ei-partner-assertion` on every Core call made with `x-ei-actor-role: partner`, and handed to the
 * landing by `GET /api/partner/me`. Never log a token. Pure (Web Crypto only) so node:test loads it.
 */

export const PARTNER_ASSERTION_HEADER = "x-ei-partner-assertion";
export const PARTNER_ASSERTION_TTL_SECONDS = 120;
export const PARTNER_ASSERTION_AUD = "ei-core";

export interface PartnerAssertionClaims {
  /** staff.id of the partner (= x-ei-actor-id) */
  pid: number;
  name: string;
  /** staff.session_epoch the JWT was checked against */
  epoch: number;
}

export interface SignedPartnerAssertion {
  token: string;
  iat: number;
  exp: number;
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signPartnerAssertion(
  claims: PartnerAssertionClaims,
  key: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<SignedPartnerAssertion> {
  if (!key) throw new Error("PARTNER_ASSERTION_KEY is not set");
  if (!Number.isSafeInteger(claims.pid) || claims.pid <= 0) throw new Error("invalid partner id");
  const iat = Math.floor(nowSec);
  const exp = iat + PARTNER_ASSERTION_TTL_SECONDS;
  const enc = new TextEncoder();
  // property order is part of the format (verifiers only re-HMAC the base64 text, but keep it stable anyway)
  const json = JSON.stringify({
    v: 1,
    pid: claims.pid,
    name: String(claims.name ?? ""),
    epoch: Number.isSafeInteger(claims.epoch) ? claims.epoch : 0,
    iat,
    exp,
    aud: PARTNER_ASSERTION_AUD,
  });
  const payload = b64url(enc.encode(json));
  const signingInput = `v1.${payload}`;
  const cryptoKey = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(signingInput)));
  return { token: `${signingInput}.${b64url(sig)}`, iat, exp };
}

let testKey: string | null | undefined;

/** Tests inject the key (undefined = read the env again). */
export function setTestPartnerAssertionKey(key: string | null | undefined): void {
  testKey = key;
}

/** Worker secret PARTNER_ASSERTION_KEY (Cloudflare env, or process.env locally), used byte-exact. Empty → null. */
export async function getPartnerAssertionKey(): Promise<string | null> {
  if (testKey !== undefined) return testKey || null;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const v = (env as CloudflareEnv | undefined)?.PARTNER_ASSERTION_KEY;
    if (v && v.trim()) return v; // exact bytes (verifiers use the value as-is)
  } catch {
    // local Node / static build
  }
  const local = typeof process !== "undefined" ? process.env?.PARTNER_ASSERTION_KEY : undefined;
  return local && local.trim() ? local : null;
}
