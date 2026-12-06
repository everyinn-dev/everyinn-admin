"use client";
/**
 * HK-1 "Phân công": cleanings (one per booking, 1 h right after checkout) by checkout day; the owner picks an hourly
 * housekeeper per row or for several rows at once. Overlaps are warned, never blocked. Booking Core decides the states.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { BRANCH_SHORT, branchLabel, classMeta } from "@/lib/roomClasses";
import { CLEANING_STATE_LABEL, CLEANING_STATE_TONE, addDays, groupByDay, vnDayLabel, vnTime, vnToday } from "@/lib/housekeeping";
import type { HousekeeperAccount, HousekeepingTask, HousekeepingTaskList } from "@/lib/housekeeping";
import {
  BOOKING_STATUS_LABEL,
  BOOKING_TYPE_LABEL,
  MAX_BULK,
  assignable,
  bulkOverlapWarning,
  conflictIds,
  overlapWarning,
  taskRangeError,
} from "@/lib/housekeepingAdmin";
import { fieldCls, hkGet, labelCls, useHkWriter } from "./hkApi";

const NONE = "none";

export const HousekeepingAssignTab: React.FC<{ housekeepers: HousekeeperAccount[] }> = ({ housekeepers }) => {
  const toast = useToast();
  const write = useHkWriter();
  const today = useMemo(() => vnToday(), []);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(() => addDays(today, 6));
  const [propertyId, setPropertyId] = useState("");
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [data, setData] = useState<HousekeepingTaskList | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkHk, setBulkHk] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const active = useMemo(() => housekeepers.filter((h) => h.isActive), [housekeepers]);
  const rangeError = taskRangeError(from, to);

  const load = useCallback(async () => {
    if (taskRangeError(from, to)) return;
    setLoading(true);
    const q = new URLSearchParams({ from, to });
    if (propertyId) q.set("propertyId", propertyId);
    if (unassignedOnly) q.set("unassigned", "1");
    const r = await hkGet<HousekeepingTaskList>(`/api/housekeeping/tasks?${q}`, "Không tải được danh sách ca dọn.");
    setLoading(false);
    if (!r.ok || !r.body) {
      setError(r.message);
      return;
    }
    setError(null);
    setData(r.body);
    setSelected((prev) => new Set([...prev].filter((id) => r.body!.tasks.some((t) => t.bookingId === id && assignable(t)))));
  }, [from, to, propertyId, unassignedOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const tasks = useMemo(() => data?.tasks ?? [], [data]);
  const days = useMemo(() => groupByDay(tasks), [tasks]);

  const replaceTasks = (updated: HousekeepingTask[]) =>
    setData((d) => {
      if (!d) return d;
      const byId = new Map(updated.map((t) => [t.bookingId, t]));
      const next = d.tasks.map((t) => byId.get(t.bookingId) ?? t);
      return {
        ...d,
        tasks: next,
        counts: {
          total: next.length,
          assigned: next.filter((t) => t.housekeeper !== null).length,
          unassigned: next.filter((t) => t.housekeeper === null && t.state !== "void").length,
        },
      };
    });

  const assignOne = async (task: HousekeepingTask, housekeeperId: number | null) => {
    if ((task.housekeeper?.id ?? null) === housekeeperId) return;
    const warning = housekeeperId !== null ? overlapWarning(tasks, housekeeperId, task) : null;
    setBusy((s) => new Set(s).add(task.bookingId));
    const r = await write<{ task: HousekeepingTask }>(
      `assign.${task.bookingId}`,
      `/api/bookings/${encodeURIComponent(task.bookingId)}/housekeeping`,
      "PUT",
      { expectedVersion: task.assignmentVersion, housekeeperId },
      "Không phân công được, vui lòng thử lại.",
    );
    setBusy((s) => {
      const n = new Set(s);
      n.delete(task.bookingId);
      return n;
    });
    if (r.ok && r.body?.task) {
      replaceTasks([r.body.task]);
      const room = task.room.roomNumber ?? task.room.name ?? "";
      toast.success(housekeeperId === null ? `Đã bỏ phân công phòng ${room}.` : `Đã giao phòng ${room} cho ${r.body.task.housekeeper?.name ?? "người dọn"}.`);
      if (warning) toast.warning(warning, "Trùng giờ dọn");
      return;
    }
    if (r.status === 409) {
      toast.warning(r.message || "Đơn vừa được cập nhật bởi người khác — đã tải lại.", "Dữ liệu đã thay đổi");
      void load();
      return;
    }
    toast.error(r.message);
  };

  const selectedTasks = useMemo(() => tasks.filter((t) => selected.has(t.bookingId)), [tasks, selected]);
  const bulkWarning = useMemo(() => {
    const id = Number(bulkHk);
    return bulkHk && bulkHk !== NONE && selectedTasks.length ? bulkOverlapWarning(tasks, id, selectedTasks) : null;
  }, [bulkHk, selectedTasks, tasks]);

  const toggle = (t: HousekeepingTask) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(t.bookingId)) n.delete(t.bookingId);
      else if (n.size >= MAX_BULK) toast.warning(`Chọn tối đa ${MAX_BULK} đơn mỗi lần.`);
      else n.add(t.bookingId);
      return n;
    });
  const toggleDay = (items: HousekeepingTask[]) => {
    const ids = items.filter(assignable).map((t) => t.bookingId);
    const allOn = ids.length > 0 && ids.every((id) => selected.has(id));
    setSelected((s) => {
      const n = new Set(s);
      if (allOn) ids.forEach((id) => n.delete(id));
      else {
        for (const id of ids) {
          if (n.size >= MAX_BULK) {
            toast.warning(`Chọn tối đa ${MAX_BULK} đơn mỗi lần.`);
            break;
          }
          n.add(id);
        }
      }
      return n;
    });
  };

  const bulkLabel = bulkHk === NONE ? "Bỏ phân công" : active.find((h) => String(h.id) === bulkHk)?.name ?? "…";
  const assignBulk = async () => {
    if (!bulkHk || selectedTasks.length === 0) return;
    const housekeeperId = bulkHk === NONE ? null : Number(bulkHk);
    setBulkBusy(true);
    const r = await write<{ tasks: HousekeepingTask[] }>(
      "assign-bulk",
      "/api/housekeeping/assignments",
      "POST",
      { items: selectedTasks.map((t) => ({ bookingId: t.bookingId, expectedVersion: t.assignmentVersion })), housekeeperId },
      "Không phân công được, vui lòng thử lại.",
    );
    setBulkBusy(false);
    if (r.ok && r.body?.tasks) {
      replaceTasks(r.body.tasks);
      setSelected(new Set());
      toast.success(housekeeperId === null ? `Đã bỏ phân công ${r.body.tasks.length} đơn.` : `Đã giao ${r.body.tasks.length} đơn cho ${bulkLabel}.`);
      if (bulkWarning) toast.warning(bulkWarning, "Trùng giờ dọn");
      return;
    }
    if (r.status === 409) {
      const n = conflictIds(r.body).length;
      toast.warning(`${r.message || "Một số đơn vừa thay đổi."}${n ? ` (${n} đơn)` : ""} Không đơn nào được lưu — đã tải lại, vui lòng chọn lại.`, "Dữ liệu đã thay đổi");
      setSelected(new Set());
      void load();
      return;
    }
    toast.error(r.message);
  };

  const counts = data?.counts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <label className="flex flex-col gap-1">
          <span className={labelCls}>Từ ngày</span>
          <input type="date" className={fieldCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelCls}>Đến ngày</span>
          <input type="date" className={fieldCls} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelCls}>Cơ sở</span>
          <select className={fieldCls} value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
            <option value="">Tất cả cơ sở</option>
            {Object.entries(BRANCH_SHORT).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 py-2 text-sm text-slate-700 cursor-pointer">
          <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={unassignedOnly} onChange={(e) => setUnassignedOnly(e.target.checked)} />
          Chỉ chưa phân công
        </label>
        <div className="flex gap-1.5">
          <Button size="sm" variant="outline" onClick={() => { setFrom(today); setTo(today); }}>
            Hôm nay
          </Button>
          <Button size="sm" variant="outline" onClick={() => { setFrom(today); setTo(addDays(today, 6)); }}>
            7 ngày tới
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void load()} isLoading={loading}>
            Làm mới
          </Button>
        </div>
      </div>

      {rangeError && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{rangeError}</div>}
      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {active.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Chưa có tài khoản housekeeping theo giờ nào đang hoạt động — tạo tài khoản (vai trò Housekeeping) trước khi phân công.
        </div>
      )}

      {counts && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <p className={labelCls}>Tổng ca dọn</p>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{counts.total}</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Đã phân công</p>
            <p className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">{counts.assigned}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Chưa phân công</p>
            <p className="mt-1 text-xl font-bold text-amber-900 tabular-nums">{counts.unassigned}</p>
          </div>
        </div>
      )}

      {selected.size > 0 && (
        <div className="sticky top-2 z-20 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 shadow-sm space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-emerald-900">Đã chọn {selected.size} đơn</span>
            <select aria-label="Người dọn cho các đơn đã chọn" className={fieldCls} value={bulkHk} onChange={(e) => setBulkHk(e.target.value)}>
              <option value="">— Chọn người dọn —</option>
              {active.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
              <option value={NONE}>— Bỏ phân công —</option>
            </select>
            <Button size="sm" onClick={() => void assignBulk()} disabled={!bulkHk} isLoading={bulkBusy}>
              {bulkHk === NONE ? `Bỏ phân công ${selected.size} đơn` : `Phân công ${selected.size} đơn cho ${bulkHk ? bulkLabel : "…"}`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Bỏ chọn
            </Button>
          </div>
          {bulkWarning && <p className="text-xs text-amber-800">⚠️ {bulkWarning}</p>}
        </div>
      )}

      <div className="relative space-y-4">
        {loading && !data && (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )}
        {data && days.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">
            {unassignedOnly ? "Không còn ca dọn nào chưa phân công trong khoảng ngày này." : "Không có ca dọn nào trong khoảng ngày này."}
          </div>
        )}
        {days.map(({ date, items }) => {
          const ids = items.filter(assignable).map((t) => t.bookingId);
          const allOn = ids.length > 0 && ids.every((id) => selected.has(id));
          return (
            <section key={date} className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
              <header className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2">
                <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                  <input type="checkbox" className="h-4 w-4 accent-emerald-600" disabled={ids.length === 0} checked={allOn} onChange={() => toggleDay(items)} />
                  {vnDayLabel(date)}
                  {date === today && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Hôm nay</span>}
                </label>
                <span className="text-xs text-slate-500">
                  {items.length} ca · {items.filter((t) => t.housekeeper === null && t.state !== "void").length} chưa phân công
                </span>
              </header>
              <ul className="divide-y divide-slate-100">
                {items.map((t) => (
                  <TaskRow
                    key={t.bookingId}
                    task={t}
                    tasks={tasks}
                    active={active}
                    checked={selected.has(t.bookingId)}
                    busy={busy.has(t.bookingId)}
                    onToggle={() => toggle(t)}
                    onAssign={(id) => void assignOne(t, id)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
        {loading && data && <div className="absolute inset-x-0 top-0 h-0.5 bg-emerald-500/70 animate-pulse" />}
      </div>
    </div>
  );
};

const TaskRow: React.FC<{
  task: HousekeepingTask;
  tasks: HousekeepingTask[];
  active: HousekeeperAccount[];
  checked: boolean;
  busy: boolean;
  onToggle: () => void;
  onAssign: (housekeeperId: number | null) => void;
}> = ({ task: t, tasks, active, checked, busy, onToggle, onAssign }) => {
  const canAssign = assignable(t);
  const hkId = t.housekeeper?.id ?? null;
  const warning = hkId !== null && canAssign ? overlapWarning(tasks, hkId, t) : null;
  // keep a removed / locked housekeeper visible in the select
  const options = hkId !== null && !active.some((h) => h.id === hkId) ? [...active, { id: hkId, name: t.housekeeper?.name ?? `#${hkId}`, login: "", isActive: false }] : active;
  return (
    <li className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center ${t.state === "void" ? "bg-slate-50/70" : ""}`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <input
          type="checkbox"
          aria-label={`Chọn phòng ${t.room.roomNumber ?? ""}`}
          className="mt-1 h-4 w-4 accent-emerald-600"
          disabled={!canAssign}
          checked={checked}
          onChange={onToggle}
        />
        <div className="min-w-0 space-y-0.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-semibold text-slate-900 tabular-nums">
              Trả {vnTime(t.checkoutAt)} → dọn {vnTime(t.cleanStartAt)}–{vnTime(t.cleanEndAt)}
            </span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${CLEANING_STATE_TONE[t.state]}`}>{CLEANING_STATE_LABEL[t.state]}</span>
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-slate-700">
            <span className={`h-2 w-2 rounded-full ${classMeta(t.room.roomClass).dot}`} />
            <span className="font-medium">
              {branchLabel(t.room.propertyId, t.room.propertyName ?? "")} · Phòng {t.room.roomNumber ?? t.room.name ?? t.room.id}
            </span>
            <span className="text-slate-400">·</span>
            <span>{BOOKING_TYPE_LABEL[t.bookingType] ?? t.bookingType}</span>
          </p>
          <p className="text-xs text-slate-500">
            {t.guestName ?? "Khách"} · {t.numGuests} khách · {BOOKING_STATUS_LABEL[t.bookingStatus] ?? t.bookingStatus}
          </p>
          {warning && <p className="text-xs text-amber-700">⚠️ {warning}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2 sm:w-64 sm:justify-end">
        {canAssign ? (
          <select
            aria-label={`Người dọn phòng ${t.room.roomNumber ?? ""}`}
            className={`${fieldCls} w-full sm:w-56 ${hkId === null ? "border-amber-300 bg-amber-50/50" : ""}`}
            value={hkId === null ? "" : String(hkId)}
            disabled={busy}
            onChange={(e) => onAssign(e.target.value === "" ? null : Number(e.target.value))}
          >
            <option value="">— Chưa phân công —</option>
            {options.map((h) => (
              <option key={h.id} value={h.id} disabled={!h.isActive}>
                {h.name}
                {h.isActive ? "" : " (đã khoá)"}
              </option>
            ))}
          </select>
        ) : hkId !== null ? (
          <>
            <span className="text-xs text-slate-500">🧹 {t.housekeeper?.name ?? `#${hkId}`} · không tính</span>
            <Button size="sm" variant="outline" isLoading={busy} onClick={() => onAssign(null)}>
              Bỏ phân công
            </Button>
          </>
        ) : (
          <span className="text-xs text-slate-400">Không cần dọn</span>
        )}
        {busy && canAssign && <Spinner />}
      </div>
    </li>
  );
};
