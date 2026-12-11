"use client";
/**
 * HK-1 "Giờ phát sinh": extra hourly work (dọn hành lang, phụ giúp, khác) the owner adds per housekeeper and day.
 * 0,5–12 h in steps of 0,5; always counted at the rate of that day. Edit / delete need the entry version (409 → reload).
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { EXTRA_KIND_OPTIONS, formatHours, formatVnd, monthLabel, shiftMonth, vnDayLabel, vnToday } from "@/lib/housekeeping";
import type { ExtraHours, ExtraKind, HousekeeperAccount } from "@/lib/housekeeping";
import { hoursToMinutes, minutesToHoursInput, monthBounds } from "@/lib/housekeepingAdmin";
import { fieldCls, hkGet, labelCls, useHkWriter } from "./hkApi";

interface Draft {
  housekeeperId: string;
  workDate: string;
  hours: string;
  kind: ExtraKind;
  note: string;
}

const draftError = (d: Draft, needHk: boolean): string | null => {
  if (needHk && !d.housekeeperId) return "Vui lòng chọn người dọn.";
  if (!d.workDate) return "Vui lòng chọn ngày làm.";
  if (hoursToMinutes(d.hours) === null) return "Số giờ từ 0,5 đến 12, theo bước 0,5 giờ.";
  if (d.kind === "other" && !d.note.trim()) return "Loại “Khác” cần ghi chú công việc.";
  return null;
};

export const HousekeepingExtrasTab: React.FC<{ housekeepers: HousekeeperAccount[] }> = ({ housekeepers }) => {
  const toast = useToast();
  const write = useHkWriter();
  const today = useMemo(() => vnToday(), []);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [hkFilter, setHkFilter] = useState("all");
  const [entries, setEntries] = useState<ExtraHours[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useMemo(() => housekeepers.filter((h) => h.isActive), [housekeepers]);

  const blank = useCallback(
    (): Draft => ({ housekeeperId: hkFilter !== "all" ? hkFilter : "", workDate: today.startsWith(month) ? today : `${month}-01`, hours: "1", kind: "corridor", note: "" }),
    [hkFilter, month, today],
  );
  const [form, setForm] = useState<Draft>(blank);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<{ id: string; draft: Draft } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  useEffect(() => {
    setForm((f) => ({ ...blank(), housekeeperId: f.housekeeperId || blank().housekeeperId, kind: f.kind }));
  }, [blank]);

  const load = useCallback(async () => {
    setLoading(true);
    const { from, to } = monthBounds(month);
    const q = new URLSearchParams({ from, to, housekeeperId: hkFilter });
    const r = await hkGet<{ entries: ExtraHours[] }>(`/api/housekeeping/extra-hours?${q}`, "Không tải được giờ phát sinh.");
    setLoading(false);
    if (!r.ok || !r.body) {
      setError(r.message);
      return;
    }
    setError(null);
    setEntries([...r.body.entries].sort((a, b) => b.workDate.localeCompare(a.workDate) || b.createdAt.localeCompare(a.createdAt)));
  }, [month, hkFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const onConflict = (message: string) => {
    toast.warning(message || "Mục này vừa được sửa bởi người khác — đã tải lại.", "Dữ liệu đã thay đổi");
    setEditing(null);
    setConfirmDelete(null);
    void load();
  };

  const create = async () => {
    const err = draftError(form, true);
    if (err) {
      toast.warning(err);
      return;
    }
    setSaving(true);
    const r = await write<{ entry: ExtraHours }>("extra-create", "/api/housekeeping/extra-hours", "POST", {
      housekeeperId: Number(form.housekeeperId),
      workDate: form.workDate,
      minutes: hoursToMinutes(form.hours),
      kind: form.kind,
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
    });
    setSaving(false);
    if (r.ok) {
      toast.success(`Đã thêm ${formatHours(hoursToMinutes(form.hours) ?? 0)} phát sinh.`);
      setForm((f) => ({ ...f, hours: "1", note: "" }));
      if (form.workDate.startsWith(month)) void load();
      else toast.info(`Mục mới thuộc ${monthLabel(form.workDate.slice(0, 7))} — chuyển tháng để xem.`);
      return;
    }
    toast.error(r.message);
  };

  const saveEdit = async (entry: ExtraHours) => {
    if (!editing) return;
    const err = draftError(editing.draft, false);
    if (err) {
      toast.warning(err);
      return;
    }
    setRowBusy(entry.id);
    const d = editing.draft;
    const r = await write<{ entry: ExtraHours }>(`extra-edit.${entry.id}`, `/api/housekeeping/extra-hours/${encodeURIComponent(entry.id)}`, "PATCH", {
      expectedVersion: entry.version,
      workDate: d.workDate,
      minutes: hoursToMinutes(d.hours),
      kind: d.kind,
      note: d.note.trim() || null,
    });
    setRowBusy(null);
    if (r.ok) {
      toast.success("Đã cập nhật giờ phát sinh.");
      setEditing(null);
      void load();
    } else if (r.status === 409) onConflict(r.message);
    else toast.error(r.message);
  };

  const remove = async (entry: ExtraHours) => {
    setRowBusy(entry.id);
    const r = await write(`extra-delete.${entry.id}`, `/api/housekeeping/extra-hours/${encodeURIComponent(entry.id)}/delete`, "POST", { expectedVersion: entry.version });
    setRowBusy(null);
    if (r.ok) {
      toast.success("Đã xoá mục giờ phát sinh.");
      setConfirmDelete(null);
      setEntries((list) => list?.filter((e) => e.id !== entry.id) ?? list);
    } else if (r.status === 409) onConflict(r.message);
    else toast.error(r.message);
  };

  const totals = useMemo(
    () => (entries ?? []).reduce((acc, e) => ({ minutes: acc.minutes + e.minutes, amount: acc.amount + (e.amount ?? 0) }), { minutes: 0, amount: 0 }),
    [entries],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-col gap-1">
          <span className={labelCls}>Tháng</span>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" aria-label="Tháng trước" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
              ‹
            </Button>
            <input type="month" className={fieldCls} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <Button size="sm" variant="outline" aria-label="Tháng sau" onClick={() => setMonth((m) => shiftMonth(m, 1))}>
              ›
            </Button>
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className={labelCls}>Người dọn</span>
          <select className={fieldCls} value={hkFilter} onChange={(e) => setHkFilter(e.target.value)}>
            <option value="all">Tất cả</option>
            {housekeepers.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
                {h.isActive ? "" : " (đã khoá)"}
              </option>
            ))}
          </select>
        </label>
        <Button size="sm" variant="secondary" onClick={() => void load()} isLoading={loading}>
          Làm mới
        </Button>
      </div>

      {/* Add */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
        <p className="text-sm font-bold text-emerald-900">➕ Thêm giờ phát sinh</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Người dọn</span>
            <select className={fieldCls} value={form.housekeeperId} onChange={(e) => setForm({ ...form, housekeeperId: e.target.value })}>
              <option value="">— Chọn —</option>
              {active.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Ngày làm</span>
            <input type="date" className={fieldCls} value={form.workDate} onChange={(e) => setForm({ ...form, workDate: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Số giờ</span>
            <HoursInput value={form.hours} onChange={(hours) => setForm({ ...form, hours })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Loại công việc</span>
            <select className={fieldCls} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as ExtraKind })}>
              {EXTRA_KIND_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Ghi chú{form.kind === "other" ? " *" : ""}</span>
            <input
              className={fieldCls}
              maxLength={300}
              value={form.note}
              placeholder={form.kind === "other" ? "Bắt buộc với loại Khác" : "Không bắt buộc"}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </label>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Tính theo đơn giá của ngày làm. Dùng mục này cả khi phòng của đơn huỷ / không đến vẫn được dọn.</p>
          <Button size="sm" onClick={() => void create()} isLoading={saving} disabled={active.length === 0}>
            Thêm
          </Button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <div className="relative rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-x-auto">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2">
          <p className="text-sm font-bold text-slate-800">{monthLabel(month)}</p>
          <p className="text-xs text-slate-600 tabular-nums">
            {entries?.length ?? 0} mục · {formatHours(totals.minutes)} · {formatVnd(totals.amount)}
          </p>
        </div>
        {loading && !entries && (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        )}
        {entries && entries.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">Chưa có giờ phát sinh trong tháng này.</p>}
        {entries && entries.length > 0 && (
          <table className="min-w-full text-sm">
            <thead className="text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr className="border-b border-slate-100">
                <th className="px-4 py-2">Ngày</th>
                <th className="px-4 py-2">Người dọn</th>
                <th className="px-4 py-2">Loại</th>
                <th className="px-4 py-2 text-right">Số giờ</th>
                <th className="px-4 py-2 text-right">Thành tiền</th>
                <th className="px-4 py-2">Ghi chú</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((e) =>
                editing?.id === e.id ? (
                  <tr key={e.id} className="bg-emerald-50/40 align-top">
                    <td className="px-4 py-2">
                      <input type="date" className={fieldCls} value={editing.draft.workDate} onChange={(ev) => setEditing({ id: e.id, draft: { ...editing.draft, workDate: ev.target.value } })} />
                    </td>
                    <td className="px-4 py-2 text-slate-700">{e.housekeeper.name ?? `#${e.housekeeper.id}`}</td>
                    <td className="px-4 py-2">
                      <select className={fieldCls} value={editing.draft.kind} onChange={(ev) => setEditing({ id: e.id, draft: { ...editing.draft, kind: ev.target.value as ExtraKind } })}>
                        {EXTRA_KIND_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <HoursInput value={editing.draft.hours} onChange={(hours) => setEditing({ id: e.id, draft: { ...editing.draft, hours } })} />
                    </td>
                    <td className="px-4 py-2 text-right text-slate-400">—</td>
                    <td className="px-4 py-2">
                      <input className={`${fieldCls} w-full`} maxLength={300} value={editing.draft.note} onChange={(ev) => setEditing({ id: e.id, draft: { ...editing.draft, note: ev.target.value } })} />
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-right">
                      <Button size="sm" onClick={() => void saveEdit(e)} isLoading={rowBusy === e.id}>
                        Lưu
                      </Button>{" "}
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Huỷ
                      </Button>
                    </td>
                  </tr>
                ) : (
                  <tr key={e.id}>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-800">{vnDayLabel(e.workDate)}</td>
                    <td className="px-4 py-2 text-slate-800">{e.housekeeper.name ?? `#${e.housekeeper.id}`}</td>
                    <td className="px-4 py-2 text-slate-600">{e.kindLabel}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatHours(e.minutes)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{e.amount !== undefined ? formatVnd(e.amount) : "—"}</td>
                    <td className="px-4 py-2 text-slate-500">
                      {e.note ?? ""}
                      <span className="block text-[10px] text-slate-400">Nhập bởi {e.createdBy.name ?? `#${e.createdBy.id}`}</span>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-right">
                      {confirmDelete === e.id ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="text-xs text-rose-700">Xoá mục này?</span>
                          <Button size="sm" variant="danger" onClick={() => void remove(e)} isLoading={rowBusy === e.id}>
                            Xoá
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                            Không
                          </Button>
                        </span>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setConfirmDelete(null);
                              setEditing({ id: e.id, draft: { housekeeperId: String(e.housekeeper.id), workDate: e.workDate, hours: minutesToHoursInput(e.minutes), kind: e.kind, note: e.note ?? "" } });
                            }}
                          >
                            Sửa
                          </Button>{" "}
                          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(e.id)}>
                            Xoá
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
        {loading && entries && <div className="absolute inset-x-0 top-0 h-0.5 bg-emerald-500/70 animate-pulse" />}
      </div>
    </div>
  );
};

/** 0,5–12 h, steps of 0,5 (typed with comma or dot). */
const HoursInput: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const invalid = value !== "" && hoursToMinutes(value) === null;
  const step = (delta: number) => {
    const m = hoursToMinutes(value) ?? 60;
    onChange(minutesToHoursInput(Math.min(720, Math.max(30, m + delta))));
  };
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="Giảm 0,5 giờ" className="h-10 w-10 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" onClick={() => step(-30)}>
        −
      </button>
      <input
        inputMode="decimal"
        aria-invalid={invalid}
        className={`${fieldCls} w-16 text-center tabular-nums ${invalid ? "border-rose-400 ring-1 ring-rose-300" : ""}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" aria-label="Tăng 0,5 giờ" className="h-10 w-10 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" onClick={() => step(30)}>
        +
      </button>
      <span className="text-xs text-slate-500">giờ</span>
    </div>
  );
};
