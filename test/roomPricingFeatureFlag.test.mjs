/**
 * RP-3 — ROOM_PRICING_ENABLED mirrors AI_NAV_ENABLED: fail-closed, off in prod top-level vars, on in env.dev,
 * and carried to the client in the auth `features` payload.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getAdminFeatureFlags, isRoomPricingEnabled, setTestFeatureEnv } from "../src/lib/features.ts";

const resolve = (rel) => fileURLToPath(new URL(rel, import.meta.url));

/** Strips // and /* *\/ comments outside strings plus trailing commas (same as aiNavFeatureFlag.test.mjs). */
function stripJsonc(text) {
  let out = "";
  let inStr = false;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (inStr) {
      out += c;
      if (c === "\\") {
        out += next ?? "";
        i += 2;
        continue;
      }
      if (c === '"') inStr = false;
      i++;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      i++;
      continue;
    }
    if (c === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    out += c;
    i++;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

test("isRoomPricingEnabled is fail-closed unless ROOM_PRICING_ENABLED is 'true'", async () => {
  try {
    setTestFeatureEnv({});
    assert.equal(await isRoomPricingEnabled(), false);

    setTestFeatureEnv({ ROOM_PRICING_ENABLED: "1" });
    assert.equal(await isRoomPricingEnabled(), false);

    setTestFeatureEnv({ ROOM_PRICING_ENABLED: "false", AI_NAV_ENABLED: "true" });
    assert.deepEqual(await getAdminFeatureFlags(), { aiNavEnabled: true, roomPricingEnabled: false, partnerPortalEnabled: false, housekeepingEnabled: false });

    setTestFeatureEnv({ ROOM_PRICING_ENABLED: " TRUE " });
    assert.deepEqual(await getAdminFeatureFlags(), { aiNavEnabled: false, roomPricingEnabled: true, partnerPortalEnabled: false, housekeepingEnabled: false });
  } finally {
    setTestFeatureEnv(null);
  }
});

test("wrangler.jsonc: room pricing UI on in prod (D-12 go-live 2026-11-30) and in env.dev", () => {
  const cfg = JSON.parse(stripJsonc(readFileSync(resolve("../wrangler.jsonc"), "utf8")));
  assert.equal(cfg.vars?.ROOM_PRICING_ENABLED, "true");
  assert.equal(cfg.env?.dev?.vars?.ROOM_PRICING_ENABLED, "true");
});

test("auth routes and the staff identity cache carry roomPricingEnabled", () => {
  for (const rel of ["../src/app/api/auth/me/route.ts", "../src/app/api/auth/login/route.ts"]) {
    const src = readFileSync(resolve(rel), "utf8");
    assert.match(src, /features:\s*\{[^}]*roomPricingEnabled/s, `${rel} features payload`);
  }
  assert.match(readFileSync(resolve("../src/lib/localCache.ts"), "utf8"), /roomPricingEnabled\?: boolean/);
  assert.match(readFileSync(resolve("../src/components/layout/AdminShell.tsx"), "utf8"), /roomPricingEnabled: Boolean\(data\.features\?\.roomPricingEnabled/);
});
