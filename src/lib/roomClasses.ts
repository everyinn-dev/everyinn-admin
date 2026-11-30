/**
 * MP-3: one registry for room-class labels and colours (was a Haven/Signature ternary in ~15 files, so any third
 * class silently rendered as one of the two). premier = Every Inn Cầm Bá Thước (prop-02).
 * Tailwind classes are written out in full so the JIT keeps them.
 */
import type { RoomClass } from "@/types";

export interface RoomClassMeta {
  label: string;
  /** badge on cards / headers, e.g. "✨ SIGNATURE" */
  tag: string;
  /** short descriptor used in room pickers */
  hint: string;
  badge: string;
  softBadge: string;
  dot: string;
  cardBorder: string;
  cardHeader: string;
  activeButton: string;
}

export const ROOM_CLASS_ORDER: RoomClass[] = ["premier", "signature", "haven"];

export const ROOM_CLASS_META: Record<RoomClass, RoomClassMeta> = {
  premier: {
    label: "Premier",
    tag: "👑 PREMIER",
    hint: "Studio 35–40 m², có bếp",
    badge: "bg-rose-100 text-rose-900 border-rose-300",
    softBadge: "bg-rose-50 text-rose-800 border-rose-200",
    dot: "bg-rose-500",
    cardBorder: "border-rose-200/90 hover:border-rose-400",
    cardHeader: "bg-gradient-to-r from-rose-50/80 via-amber-50/30 to-white border-rose-100",
    activeButton: "bg-rose-600 text-white border-rose-600",
  },
  signature: {
    label: "Signature",
    tag: "✨ SIGNATURE",
    hint: "Bồn tắm",
    badge: "bg-purple-100 text-purple-900 border-purple-300",
    softBadge: "bg-purple-50 text-purple-800 border-purple-200",
    dot: "bg-purple-500",
    cardBorder: "border-purple-200/90 hover:border-purple-400",
    cardHeader: "bg-gradient-to-r from-purple-50/80 via-indigo-50/40 to-white border-purple-100",
    activeButton: "bg-purple-600 text-white border-purple-600",
  },
  haven: {
    label: "Haven",
    tag: "🌿 HAVEN",
    hint: "Ban công",
    badge: "bg-sky-100 text-sky-900 border-sky-300",
    softBadge: "bg-sky-50 text-sky-800 border-sky-200",
    dot: "bg-sky-500",
    cardBorder: "border-sky-200/90 hover:border-sky-400",
    cardHeader: "bg-gradient-to-r from-sky-50/80 via-emerald-50/30 to-white border-sky-100",
    activeButton: "bg-sky-600 text-white border-sky-600",
  },
};

const UNKNOWN: RoomClassMeta = {
  label: "Khác",
  tag: "PHÒNG",
  hint: "",
  badge: "bg-slate-100 text-slate-800 border-slate-300",
  softBadge: "bg-slate-50 text-slate-700 border-slate-200",
  dot: "bg-slate-400",
  cardBorder: "border-slate-200 hover:border-slate-400",
  cardHeader: "bg-slate-50 border-slate-100",
  activeButton: "bg-slate-700 text-white border-slate-700",
};

/** Never throws: an unknown class (newer Core) renders neutral instead of pretending to be Haven. */
export function classMeta(c: string | null | undefined): RoomClassMeta {
  return (c && (ROOM_CLASS_META as Record<string, RoomClassMeta>)[c]) || UNKNOWN;
}

export const classLabel = (c: string | null | undefined): string => classMeta(c).label;

export const isRoomClass = (c: unknown): c is RoomClass => typeof c === "string" && c in ROOM_CLASS_META;

/** Branch names for the selector / labels (Booking Core properties). */
export const BRANCH_SHORT: Record<string, string> = {
  "prop-01": "Phan Xích Long",
  "prop-02": "Cầm Bá Thước",
};
export const branchLabel = (propertyId: string | null | undefined, fallback = ""): string =>
  (propertyId && BRANCH_SHORT[propertyId]) || fallback || propertyId || "";
