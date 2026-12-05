import test from "node:test";
import assert from "node:assert/strict";
import { EMPTY_SLOT, holdsSlot, releaseSlot, requestSlot } from "../src/lib/modalSlot.ts";
import { markSeen, parseSeen, parseSnooze, SEEN_CAP, shouldShowPartnerAlert } from "../src/lib/partnerRequestAlert.ts";

test("modal slot: first asker shows, the second waits, then takes over when the first closes", () => {
  let s = requestSlot(EMPTY_SLOT, "deposit");
  s = requestSlot(s, "partner");
  assert.equal(holdsSlot(s, "deposit"), true);
  assert.equal(holdsSlot(s, "partner"), false);
  s = releaseSlot(s, "deposit");
  assert.equal(holdsSlot(s, "partner"), true);
  assert.deepEqual(s.waiting, []);
});

test("modal slot: asking twice is a no-op; releasing a waiter keeps the holder", () => {
  let s = requestSlot(EMPTY_SLOT, "a");
  const again = requestSlot(s, "a");
  assert.equal(again, s);
  s = requestSlot(s, "b");
  assert.equal(requestSlot(s, "b"), s);
  s = releaseSlot(s, "b");
  assert.deepEqual(s, { active: "a", waiting: [] });
  assert.equal(releaseSlot(s, "zzz"), s);
});

test("modal slot: FIFO among waiters", () => {
  let s = requestSlot(EMPTY_SLOT, "a");
  s = requestSlot(s, "b");
  s = requestSlot(s, "c");
  s = releaseSlot(s, "a");
  assert.equal(s.active, "b");
  s = releaseSlot(s, "b");
  assert.equal(s.active, "c");
  s = releaseSlot(s, "c");
  assert.deepEqual(s, { active: null, waiting: [] });
});

test("partner alert: unseen id shows even while snoozed; seen ids wait for the snooze to end", () => {
  const now = 1_000_000;
  assert.equal(shouldShowPartnerAlert({ openIds: [], seenIds: [], snoozedUntil: null, now }), false);
  assert.equal(shouldShowPartnerAlert({ openIds: ["r1"], seenIds: [], snoozedUntil: now + 60_000, now }), true);
  assert.equal(shouldShowPartnerAlert({ openIds: ["r1"], seenIds: ["r1"], snoozedUntil: now + 60_000, now }), false);
  assert.equal(shouldShowPartnerAlert({ openIds: ["r1"], seenIds: ["r1"], snoozedUntil: now - 1, now }), true);
  assert.equal(shouldShowPartnerAlert({ openIds: ["r1"], seenIds: ["r1"], snoozedUntil: null, now }), false);
});

test("partner alert: seen list dedupes, caps and survives junk in localStorage", () => {
  assert.deepEqual(markSeen(["a"], ["a", "b"]), ["a", "b"]);
  const many = Array.from({ length: SEEN_CAP + 5 }, (_, i) => `r${i}`);
  assert.equal(markSeen([], many).length, SEEN_CAP);
  assert.equal(markSeen([], many).at(-1), `r${SEEN_CAP + 4}`);
  assert.deepEqual(parseSeen("not json"), []);
  assert.deepEqual(parseSeen('{"a":1}'), []);
  assert.deepEqual(parseSeen('["a",2,"b"]'), ["a", "b"]);
  assert.equal(parseSnooze(null), null);
  assert.equal(parseSnooze("abc"), null);
  assert.equal(parseSnooze("123"), 123);
});
