/**
 * PC-1: pure helpers of the promotion "Loại trừ" UI (blackout dates by calendar, weekday × booking-type matrix).
 * Kept free of React so node tests import them.
 */
import type { BookingType } from "@/types";
import type { PromotionExclusionRule } from "@/types/promotions";

export const WEEK = [
  { val: 1, label: "T2" },
  { val: 2, label: "T3" },
  { val: 3, label: "T4" },
  { val: 4, label: "T5" },
  { val: 5, label: "T6" },
  { val: 6, label: "T7" },
  { val: 0, label: "CN" },
];
export const EXCLUSION_TYPES: { id: BookingType; label: string }[] = [
  { id: "hourly", label: "Combo giờ" },
  { id: "overnight", label: "Qua đêm" },
  { id: "dayuse", label: "Theo ngày" },
  { id: "custom", label: "Tuỳ chỉnh" },
];
export const DAY_LABEL: Record<number, string> = Object.fromEntries(WEEK.map((d) => [d.val, d.label]));
const TYPE_LABEL: Record<string, string> = Object.fromEntries(EXCLUSION_TYPES.map((t) => [t.id, t.label]));

/** "2026-12-24" → "24/12/2026" */
export const fmtDate = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
const addDay = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Every date from `from` to `to` inclusive (max 120 days). */
export function dateRange(from: string, to: string): string[] {
  if (!from) return [];
  const end = to && to >= from ? to : from;
  const out: string[] = [];
  for (let d = from; d <= end && out.length < 120; d = addDay(d)) out.push(d);
  return out;
}

/** Consecutive dates grouped for display: 24/12 – 26/12 · 01/01. */
export function groupRuns(dates: string[]): { from: string; to: string }[] {
  const sorted = [...new Set(dates)].sort();
  const runs: { from: string; to: string }[] = [];
  for (const d of sorted) {
    const last = runs[runs.length - 1];
    if (last && addDay(last.to) === d) last.to = d;
    else runs.push({ from: d, to: d });
  }
  return runs;
}

/** Rules ⇄ the set of "day:type" cells. */
export function cellsOf(rules: PromotionExclusionRule[]): Set<string> {
  const s = new Set<string>();
  for (const r of rules) for (const d of r.days) for (const t of r.bookingTypes.length ? r.bookingTypes : EXCLUSION_TYPES.map((x) => x.id)) s.add(`${d}:${t}`);
  return s;
}
export function rulesOf(cells: Set<string>): PromotionExclusionRule[] {
  return WEEK.map((d) => ({ days: [d.val], bookingTypes: EXCLUSION_TYPES.map((t) => t.id).filter((t) => cells.has(`${d.val}:${t}`)) })).filter((r) => r.bookingTypes.length > 0);
}

/** "CN: Combo giờ · T6: Theo ngày" */
export function exclusionSummary(rules: PromotionExclusionRule[] | undefined): string {
  return (rules ?? [])
    .flatMap((r) => r.days.map((d) => `${DAY_LABEL[d] ?? d}: ${(r.bookingTypes.length ? r.bookingTypes : EXCLUSION_TYPES.map((t) => t.id)).map((t) => TYPE_LABEL[t] ?? t).join(", ")}`))
    .join(" · ");
}

