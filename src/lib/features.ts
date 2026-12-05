/**
 * Runtime feature flags backed by Cloudflare Worker `vars` (`wrangler.jsonc`).
 * Fail-closed (`false`) unless explicitly set to `"true"`.
 */
export interface AdminFeatureEnv {
  AI_NAV_ENABLED?: string;
  /** RP-3: per-room list price UI (calendar ✏️ / "Giá niêm yết" drawer, promotion room chips). */
  ROOM_PRICING_ENABLED?: string;
  /** PTN-2: partner accounts may log in and use /partner (dev on, prod off until the owner opens it). */
  PARTNER_PORTAL_ENABLED?: string;
  /** HK-1: hourly housekeeping (owner screen in Finance + housekeeper accounts). Dev on, prod off until the owner opens it. */
  HOUSEKEEPING_ENABLED?: string;
}

export interface AdminFeatureFlags {
  aiNavEnabled: boolean;
  roomPricingEnabled: boolean;
  partnerPortalEnabled: boolean;
  housekeepingEnabled: boolean;
}

let testFeatureEnv: AdminFeatureEnv | null = null;

/** Unit tests inject fake feature env vars without loading the OpenNext runtime. */
export function setTestFeatureEnv(env: AdminFeatureEnv | null): void {
  testFeatureEnv = env;
}

export function parseFeatureFlag(value: string | undefined | null): boolean {
  return typeof value === "string" && value.trim().toLowerCase() === "true";
}

async function readFeatureFlag(name: keyof AdminFeatureEnv): Promise<boolean> {
  if (testFeatureEnv) {
    return parseFeatureFlag(testFeatureEnv[name]);
  }
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const raw = (env as unknown as Record<string, string | undefined> | undefined)?.[name];
    if (raw !== undefined) return parseFeatureFlag(raw);
  } catch {
    // Non-Cloudflare runtime (Node tests / static build) falls back to process.env
  }
  return parseFeatureFlag(typeof process !== "undefined" ? process.env?.[name] : undefined);
}

export async function isAiNavEnabled(): Promise<boolean> {
  return readFeatureFlag("AI_NAV_ENABLED");
}

/** RP-3: UI flag only — prices still follow Booking Core's `room_pricing` switch. */
export async function isRoomPricingEnabled(): Promise<boolean> {
  return readFeatureFlag("ROOM_PRICING_ENABLED");
}

/** PTN-2: partner portal switch (fail-closed). Staff features for partner requests stay on either way. */
export async function isPartnerPortalEnabled(): Promise<boolean> {
  return readFeatureFlag("PARTNER_PORTAL_ENABLED");
}

/** HK-1: housekeeping switch (fail-closed) — housekeeper logins, /housekeeping, /finance/housekeeping. */
export async function isHousekeepingEnabled(): Promise<boolean> {
  return readFeatureFlag("HOUSEKEEPING_ENABLED");
}

export async function getAdminFeatureFlags(): Promise<AdminFeatureFlags> {
  return {
    aiNavEnabled: await isAiNavEnabled(),
    roomPricingEnabled: await isRoomPricingEnabled(),
    partnerPortalEnabled: await isPartnerPortalEnabled(),
    housekeepingEnabled: await isHousekeepingEnabled(),
  };
}

