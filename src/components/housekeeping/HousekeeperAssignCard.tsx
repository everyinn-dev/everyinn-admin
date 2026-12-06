"use client";

/**
 * HK-1 "🧹 Người dọn" row of the booking drawer. Staff with `housekeeping.view` see the assigned hourly housekeeper;
 * a manager (`housekeeping.manage`) picks one from the active housekeeper accounts (or "Chưa phân công").
 * PUT /api/bookings/:id/housekeeping with expectedVersion = booking.housekeepingVersion; 409 → warning + refetch.
 * Cancelled / no-show bookings are not cleaned (not counted), so the select is disabled for them.
 */
import React, { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/apiClient";
import { isVersionConflict, type BffError } from "@/lib/bookingClosure";
import type { HousekeeperAccount, HousekeepingTask } from "@/lib/housekeeping";
import { newIntentKey } from "@/components/partner/intentKey";
import type { HousekeeperChip } from "@/types";

export interface HousekeeperAssignCardProps {
  bookingId: string;
  status: string;
  housekeeper: HousekeeperChip | null | undefined;
  /** undefined until the booking detail is loaded */
  housekeepingVersion: number | undefined;
  canManage: boolean;
  onAssigned: (next: { housekeeper: HousekeeperChip | null; housekeepingVersion: number }) => void;
  /** reload the booking (after a conflict) */
  onRefetch: () => Promise<void> | void;
}

/** One fetch of the housekeeper list per page load (shared by every drawer open). */
let housekeepersCache: Promise<HousekeeperAccount[]> | null = null;
function loadHousekeepers(): Promise<HousekeeperAccount[]> {
  if (!housekeepersCache) {
    housekeepersCache = apiFetch("/api/housekeeping/housekeepers", { cache: "no-store" })
      .then(async (res) => (res.ok ? (((await res.json()) as { housekeepers?: HousekeeperAccount[] }).housekeepers ?? []) : Promise.reject(new Error(String(res.status)))))
      .catch((err) => {
        housekeepersCache = null;
        throw err;
      });
  }
  return housekeepersCache;
}

export const HousekeeperAssignCard: React.FC<HousekeeperAssignCardProps> = ({ bookingId, status, housekeeper, housekeepingVersion, canManage, onAssigned, onRefetch }) => {
  const toast = useToast();
  const [accounts, setAccounts] = useState<HousekeeperAccount[] | null>(null);
  const [saving, setSaving] = useState(false);
  // one Idempotency-Key per user intent (same target) so a retry of the same choice is a replay
  const intentRef = useRef<{ target: string; key: string } | null>(null);

  useEffect(() => {
    if (!canManage) return;
    let alive = true;
    loadHousekeepers()
      .then((list) => alive && setAccounts(list))
      .catch(() => alive && setAccounts([]));
    return () => {
      alive = false;
    };
  }, [canManage]);

  const inactive = status === "cancelled" || status === "no_show";
  const name = housekeeper ? (housekeeper.name ?? `#${housekeeper.id}`) : null;

  const assign = async (raw: string) => {
    if (housekeepingVersion === undefined) {
      await onRefetch();
      return;
    }
    const housekeeperId = raw === "" ? null : Number(raw);
    if ((housekeeper?.id ?? null) === housekeeperId) return;
    const target = `${bookingId}:${housekeeperId ?? "none"}:${housekeepingVersion}`;
    if (intentRef.current?.target !== target) intentRef.current = { target, key: newIntentKey("hk-assign") };
    setSaving(true);
    try {
      const res = await apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/housekeeping`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Idempotency-Key": intentRef.current.key },
        body: JSON.stringify({ expectedVersion: housekeepingVersion, housekeeperId }),
      });
      const data = (await res.json().catch(() => ({}))) as BffError & { task?: HousekeepingTask };
      if (!res.ok) {
        if (isVersionConflict(res.status, data)) {
          toast.warning("Người dọn của đơn này vừa được thay đổi. Đã tải lại dữ liệu mới nhất.", "Xung đột dữ liệu");
        } else {
          toast.error(data.error || "Không phân công được người dọn.", "Người dọn");
        }
        if (res.status === 409) await onRefetch();
        return;
      }
      intentRef.current = null;
      const task = data.task;
      const next = {
        housekeeper: task ? task.housekeeper : housekeeperId === null ? null : { id: housekeeperId, name: accounts?.find((a) => a.id === housekeeperId)?.name ?? null },
        housekeepingVersion: task?.assignmentVersion ?? housekeepingVersion + 1,
      };
      onAssigned(next);
      toast.success(next.housekeeper ? `Đã giao cho ${next.housekeeper.name ?? `#${next.housekeeper.id}`}.` : "Đã bỏ phân công người dọn.", "Người dọn");
    } catch {
      toast.error("Mất kết nối. Vui lòng thử lại.", "Người dọn");
    } finally {
      setSaving(false);
    }
  };

  if (!canManage && !housekeeper) return null;

  const options = (accounts ?? []).filter((a) => a.isActive || a.id === housekeeper?.id);

  return (
    <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">🧹 Người dọn</div>
        {!canManage && <div className="mt-0.5 text-sm font-bold text-emerald-700 truncate">{name}</div>}
        {canManage && inactive && <div className="mt-0.5 text-[11px] text-slate-500">Đơn đã huỷ / không đến — lần dọn không được tính.</div>}
      </div>
      {canManage && (
        <select
          aria-label="Chọn người dọn"
          value={housekeeper?.id != null ? String(housekeeper.id) : ""}
          disabled={saving || inactive || accounts === null}
          onChange={(e) => assign(e.target.value)}
          className="min-h-10 max-w-[60%] rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-50 disabled:text-slate-500 cursor-pointer"
        >
          <option value="">— Chưa phân công —</option>
          {housekeeper && !options.some((a) => a.id === housekeeper.id) && <option value={String(housekeeper.id)}>{name}</option>}
          {options.map((a) => (
            <option key={a.id} value={String(a.id)}>
              {a.name}
              {a.isActive ? "" : " (đã khoá)"}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};
