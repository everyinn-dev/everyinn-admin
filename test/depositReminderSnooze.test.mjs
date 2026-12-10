import test from "node:test";
import assert from "node:assert/strict";
import {
  depositSnoozeKey,
  makeDepositSnooze,
  parseDepositSnooze,
  shouldShowDepositReminder,
} from "../src/lib/depositReminderSnooze.ts";

const NOW = 1_800_000_000_000;

test("deposit snooze: hides the same set until it runs out, then shows again", () => {
  const snooze = makeDepositSnooze(["B1", "B2"], 15, NOW);
  assert.equal(shouldShowDepositReminder({ ids: ["B1", "B2"], snooze, now: NOW + 60_000 }), false);
  assert.equal(shouldShowDepositReminder({ ids: ["B2"], snooze, now: NOW + 14 * 60_000 }), false);
  assert.equal(shouldShowDepositReminder({ ids: ["B1", "B2"], snooze, now: NOW + 15 * 60_000 }), true);
});

test("deposit snooze: a booking not in the snoozed set shows the popup anyway", () => {
  const snooze = makeDepositSnooze(["B1"], 60, NOW);
  assert.equal(shouldShowDepositReminder({ ids: ["B1", "B3"], snooze, now: NOW + 60_000 }), true);
});

test("deposit snooze: no reminders never shows; no snooze shows", () => {
  assert.equal(shouldShowDepositReminder({ ids: [], snooze: null, now: NOW }), false);
  assert.equal(shouldShowDepositReminder({ ids: ["B1"], snooze: null, now: NOW }), true);
});

test("deposit snooze: survives a JSON round trip (reload) and rejects junk", () => {
  const snooze = makeDepositSnooze(["B1", "B1", "B2"], 60, NOW);
  assert.deepEqual(parseDepositSnooze(JSON.stringify(snooze)), { until: NOW + 3_600_000, ids: ["B1", "B2"] });
  assert.equal(parseDepositSnooze(null), null);
  assert.equal(parseDepositSnooze("not json"), null);
  assert.equal(parseDepositSnooze("1800000000000"), null);
  assert.equal(parseDepositSnooze(JSON.stringify({ until: "x", ids: [] })), null);
});

test("deposit snooze: key is per staff member", () => {
  assert.notEqual(depositSnoozeKey(1), depositSnoozeKey(2));
  assert.equal(depositSnoozeKey(null), depositSnoozeKey(undefined));
});
