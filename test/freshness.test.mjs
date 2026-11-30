/**
 * Freshness audit (2026-11-30): what the Admin shows as a price is Core's, and master data the estimate reads
 * cannot outlive an edit by more than a few minutes.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CACHE_TTL } from "../src/lib/localCache.ts";

const src = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("rooms / pricing rules / configs are never browser-cached and live ≤ 5 min in localStorage", () => {
  for (const rel of ["../src/app/api/rooms/route.ts", "../src/app/api/pricing-rules/route.ts", "../src/app/api/configs/route.ts"]) {
    assert.match(src(rel), /"private, no-store"/, rel);
    assert.doesNotMatch(src(rel), /max-age/, rel);
  }
  for (const k of ["ROOMS", "PRICING_RULES", "CONFIGS"]) {
    assert.ok(CACHE_TTL[k] > 0 && CACHE_TTL[k] <= 300, k);
  }
});

test("booking form totals come from Core (calendar date prices included); the hold form anchors on the hold's Core price", () => {
  const form = src("../src/components/bookings/BookingForm.tsx");
  assert.match(form, /useCoreRoomPrice\(/);
  assert.match(form, /corePrice\?\.subtotal \?\?/);
  const hold = src("../src/components/bookings/checkout/HoldBookingFormStep.tsx");
  assert.match(hold, /hold\.status === "active" \? hold\.quotedTotalPrice : hold\.quotedBasePrice \+ estimatedExtras/);
  assert.doesNotMatch(hold, /finalPricing\?\.totalPrice \?\? hold\.quotedTotalPrice/);
  const hook = src("../src/lib/useCoreRoomPrice.ts");
  assert.match(hook, /cache: "no-store"/);
  assert.match(hook, /\/api\/availability\/search/);
});

test("price writes that set absolute values retry once on a Core timeout (a repeat is a no-op)", () => {
  assert.match(src("../src/app/api/room-rates/route.ts"), /maxAttempts: 2/);
  assert.match(src("../src/app/api/rate-overrides/route.ts"), /maxAttempts: 2/);
});
