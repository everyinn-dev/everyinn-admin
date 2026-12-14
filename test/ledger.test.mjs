import test from "node:test";
import assert from "node:assert/strict";
import { balanceOf, canReverse, planLedgerAction } from "../src/lib/ledger.ts";
import { balanceHint } from "../src/lib/editPricing.ts";

const NOW = Date.parse("2026-11-19T05:00:00Z");

test("ledger: a payment carries the method and WHEN the money moved (VN datetime-local → ISO) — B5", () => {
  const r = planLedgerAction({ action: "payment", amount: "500000", method: "bank_transfer", occurredAt: "2026-11-18T21:30", reason: " VCB " }, NOW);
  assert.deepEqual(r, { ok: true, kind: "entry", body: { entryType: "payment", amount: 500000, method: "bank_transfer", reason: "VCB", occurredAt: "2026-11-18T14:30:00.000Z" } });
  // no date → Core stamps "now"
  assert.deepEqual(planLedgerAction({ action: "payment", amount: 1000, method: "cash" }, NOW), { ok: true, kind: "entry", body: { entryType: "payment", amount: 1000, method: "cash" } });
});

test("ledger: invalid input is refused before reaching Core", () => {
  assert.equal(planLedgerAction({ action: "payment", amount: 0, method: "cash" }, NOW).ok, false);
  assert.equal(planLedgerAction({ action: "payment", amount: -5, method: "cash" }, NOW).ok, false);
  assert.equal(planLedgerAction({ action: "payment", amount: 5, method: "crypto" }, NOW).ok, false);
  assert.equal(planLedgerAction({ action: "payment", amount: 5, method: "cash", occurredAt: "2026-11-20T10:00" }, NOW).ok, false); // future
  assert.equal(planLedgerAction({ action: "refund", amount: 5, method: "cash" }, NOW).ok, false); // reason required
  assert.equal(planLedgerAction({ action: "adjustment", amount: -50000, method: "other" }, NOW).ok, false); // reason required
  assert.equal(planLedgerAction({ action: "reverse", entryId: "fin_1" }, NOW).ok, false); // reason required
  assert.equal(planLedgerAction({ action: "delete" }, NOW).ok, false);
});

test("ledger: refund, signed adjustment and reversal plans — B7", () => {
  const refund = planLedgerAction({ action: "refund", amount: 50000, method: "cash", reason: "Hoàn phần thu thừa" }, NOW);
  assert.equal(refund.ok && refund.kind === "entry" && refund.body.entryType, "refund");
  const adj = planLedgerAction({ action: "adjustment", amount: -50000, method: "other", reason: "Loyalty giảm sau khi thu" }, NOW);
  assert.equal(adj.ok && adj.kind === "entry" && adj.body.amount, -50000);
  assert.deepEqual(planLedgerAction({ action: "reverse", entryId: "fin_1", reason: "Ghi nhầm" }, NOW), { ok: true, kind: "reverse", entryId: "fin_1", body: { reason: "Ghi nhầm" } });
});

test("ledger: each entry reversible once; balance never hides an overpayment", () => {
  const e = (id, entryType, reversesEntryId = null) => ({ id, entryType, reversesEntryId });
  const all = [e("a", "payment"), e("b", "reversal", "a"), e("c", "refund")];
  assert.equal(canReverse(all[0], all), false); // already reversed
  assert.equal(canReverse(all[1], all), false); // a reversal
  assert.equal(canReverse(all[2], all), true);
  assert.deepEqual(balanceOf({ totalPrice: 256000, paidAmount: 306000, refundAmount: 0, status: "confirmed" }), { netReceived: 306000, due: 0, overpaid: 50000 });
  assert.deepEqual(balanceOf({ totalPrice: 500000, paidAmount: 200000, refundAmount: 0, status: "confirmed" }), { netReceived: 200000, due: 300000, overpaid: 0 });
  assert.deepEqual(balanceOf({ totalPrice: 500000, paidAmount: 200000, refundAmount: 0, status: "cancelled" }), { netReceived: 200000, due: 0, overpaid: 0 });
});

test("edit pricing: the balance hint follows the chosen mode — B6", () => {
  const opt = (total, balance) => ({ total, balance, basePrice: 0, holidaySurcharge: 0, extraGuestFee: 0, extraFee: 0, promotionDiscount: 0, loyaltyDiscount: 0, promotionDropped: false });
  const q = { bookingId: "x", currentTotal: 1000000, netReceived: 1000000, pastCheckout: false, keepAgreed: opt(1500000, 500000), currentRates: opt(900000, -100000), choiceRequired: true };
  assert.deepEqual(balanceHint(q, "keep_agreed"), { kind: "collect", amount: 500000 });
  assert.deepEqual(balanceHint(q, "current_rates"), { kind: "refund", amount: 100000 });
});

test("ledger: transfer to another booking — B10", async () => {
  const { entryLabel } = await import("../src/lib/ledger.ts");
  assert.deepEqual(planLedgerAction({ action: "transfer", toBookingId: " ei-20261110-e274 ", amount: "700000", reason: "Tạo lại đơn" }, NOW), {
    ok: true,
    kind: "transfer",
    body: { toBookingId: "EI-20261110-E274", amount: 700000, reason: "Tạo lại đơn", method: "other" },
  });
  assert.equal(planLedgerAction({ action: "transfer", toBookingId: "abc", amount: 1, reason: "x" }, NOW).ok, false);
  assert.equal(planLedgerAction({ action: "transfer", toBookingId: "EI-20261110-E274", amount: 0, reason: "x" }, NOW).ok, false);
  assert.equal(planLedgerAction({ action: "transfer", toBookingId: "EI-20261110-E274", amount: 5 }, NOW).ok, false); // reason required
  const out = { id: "o", entryType: "refund", amount: -700000, transferId: "trf_1", counterpartBookingId: "EI-B", reversesEntryId: null };
  const inn = { id: "i", entryType: "payment", amount: 700000, transferId: "trf_1", counterpartBookingId: "EI-A", reversesEntryId: null };
  assert.equal(entryLabel(out), "Chuyển sang đơn EI-B");
  assert.equal(entryLabel(inn), "Nhận từ đơn EI-A");
  assert.equal(canReverse(out, [out]), false); // legs are never reversed alone
});

test("charge + collect in one form: the payment is clamped to what is due after the charge and validated like any payment", async () => {
  const { planChargePayment } = await import("../src/lib/ledger.ts");
  const ok = planChargePayment({ amount: 60000, method: "cash" }, 60000, "+1 giờ", NOW);
  assert.deepEqual(ok, { kind: "pay", amount: 60000, body: { entryType: "payment", amount: 60000, method: "cash", reason: "Thu phụ phí: +1 giờ" } });
  // asked more than is due → only what is due
  assert.equal(planChargePayment({ amount: 90000, method: "bank_transfer" }, 60000, "x", NOW).amount, 60000);
  // nothing asked / nothing due / junk → nothing recorded, never an error
  assert.deepEqual(planChargePayment(undefined, 60000, "x", NOW), { kind: "none" });
  assert.deepEqual(planChargePayment({ amount: 0, method: "cash" }, 60000, "x", NOW), { kind: "none" });
  assert.deepEqual(planChargePayment({ amount: 50000, method: "cash" }, 0, "x", NOW), { kind: "none" });
  assert.deepEqual(planChargePayment({ amount: -5, method: "cash" }, 60000, "x", NOW), { kind: "none" });
  assert.deepEqual(planChargePayment("yes", 60000, "x", NOW), { kind: "none" });
  // an unknown method is refused (the charge stays; the drawer asks to record the payment again)
  assert.equal(planChargePayment({ amount: 50000, method: "crypto" }, 60000, "x", NOW).kind, "error");
  assert.equal(planChargePayment({ amount: 50000 }, 60000, "x", NOW).kind, "error");
});

test("settle with a price change: collect the INCREASE, refund the DECREASE, capped by what is due / held over", async () => {
  const { editSettlement } = await import("../src/lib/editPricing.ts");
  // paid in full 500k → edit to 560k: collect the 60k increase
  assert.deepEqual(editSettlement(500000, 560000, 500000), { collect: { available: true, defaultAmount: 60000, max: 60000 }, refund: { available: false, defaultAmount: 0, max: 0 } });
  // deposit booking (paid 200k of 500k) → 560k: default = the increase only, max = everything still due
  assert.deepEqual(editSettlement(500000, 560000, 200000).collect, { available: true, defaultAmount: 60000, max: 360000 });
  // paid in full 500k → edit to 400k: refund the 100k decrease
  assert.deepEqual(editSettlement(500000, 400000, 500000), { collect: { available: false, defaultAmount: 0, max: 0 }, refund: { available: true, defaultAmount: 100000, max: 100000 } });
  // paid only 200k → new total 150k: can refund at most the 50k held above the new value
  assert.deepEqual(editSettlement(500000, 150000, 200000).refund, { available: true, defaultAmount: 50000, max: 50000 });
  // price unchanged, or nothing due / nothing held over → nothing to settle
  assert.equal(editSettlement(500000, 500000, 500000).collect.available, false);
  assert.equal(editSettlement(500000, 500000, 700000).refund.available, false); // old overpayment is not this edit's business
  assert.equal(editSettlement(500000, 560000, 700000).collect.available, false); // already holds more than the new value
  assert.equal(editSettlement(500000, 400000, 300000).refund.available, false); // paid less than the new value
});

test("planSettlement: payment ≤ due, refund ≤ held over ≤ received; reason required for a refund; junk records nothing", async () => {
  const { planSettlement } = await import("../src/lib/ledger.ts");
  const after = { due: 60000, overpaid: 0, netReceived: 500000 };
  assert.deepEqual(planSettlement({ kind: "payment", amount: 60000, method: "cash" }, after, "Thu chênh lệch", NOW), { kind: "payment", amount: 60000, body: { entryType: "payment", amount: 60000, method: "cash", reason: "Thu chênh lệch" } });
  assert.equal(planSettlement({ kind: "payment", amount: 90000, method: "cash" }, after, "x", NOW).amount, 60000); // clamped to what is due
  const over = { due: 0, overpaid: 100000, netReceived: 500000 };
  const refund = planSettlement({ kind: "refund", amount: 150000, method: "bank_transfer" }, over, "Hoàn chênh lệch", NOW);
  assert.deepEqual(refund, { kind: "refund", amount: 100000, body: { entryType: "refund", amount: 100000, method: "bank_transfer", reason: "Hoàn chênh lệch" } });
  assert.equal(planSettlement({ kind: "refund", amount: 100000, method: "cash" }, { due: 0, overpaid: 100000, netReceived: 40000 }, "x", NOW).amount, 40000); // never above what was received
  for (const bad of [undefined, null, "x", {}, { kind: "transfer", amount: 5, method: "cash" }, { kind: "payment", amount: 0, method: "cash" }, { kind: "payment", amount: -3, method: "cash" }]) {
    assert.deepEqual(planSettlement(bad, after, "x", NOW), { kind: "none" });
  }
  assert.deepEqual(planSettlement({ kind: "refund", amount: 5000, method: "cash" }, over, "", NOW).kind, "error"); // refund needs a reason
  assert.equal(planSettlement({ kind: "payment", amount: 5000, method: "crypto" }, after, "x", NOW).kind, "error");
  assert.deepEqual(planSettlement({ kind: "payment", amount: 5000, method: "cash" }, { due: 0, overpaid: 0, netReceived: 0 }, "x", NOW), { kind: "none" }); // nothing due
});

test("owner 15/12: a price change that moves money needs an explicit choice — ghi ngay or để sau", async () => {
  const { editSettlement, pendingMoneyChoice } = await import("../src/lib/editPricing.ts");
  const up = editSettlement(500000, 560000, 500000);
  assert.equal(pendingMoneyChoice(up, { collectOn: false, refundOn: false, later: false }), "collect");
  assert.equal(pendingMoneyChoice(up, { collectOn: true, refundOn: false, later: false }), null);
  assert.equal(pendingMoneyChoice(up, { collectOn: false, refundOn: false, later: true }), null);
  const down = editSettlement(500000, 400000, 500000);
  assert.equal(pendingMoneyChoice(down, { collectOn: false, refundOn: false, later: false }), "refund");
  assert.equal(pendingMoneyChoice(down, { collectOn: false, refundOn: true, later: false }), null);
  // price down but the guest has paid less than the new price: nothing to refund, nothing to ask
  assert.equal(pendingMoneyChoice(editSettlement(500000, 400000, 100000), { collectOn: false, refundOn: false, later: false }), null);
  assert.equal(pendingMoneyChoice(null, { collectOn: false, refundOn: false, later: false }), null);
});
