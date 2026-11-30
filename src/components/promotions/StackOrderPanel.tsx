"use client";

/**
 * PC-1: order of the stackable promotions (the order they are added in; percentages are on the list price, so the
 * order only matters when the total hits the room price — the last ones are trimmed).
 */
import React, { useMemo, useState } from "react";
import type { Promotion } from "@/types/promotions";
import { useToast } from "../ui/Toast";

export function StackOrderPanel({ promotions, onSaved }: { promotions: Promotion[]; onSaved: () => void }) {
  const toast = useToast();
  const initial = useMemo(
    () => promotions.filter((p) => p.is_stackable === 1).sort((a, b) => (a.stack_priority ?? 100) - (b.stack_priority ?? 100) || a.name.localeCompare(b.name)),
    [promotions],
  );
  const [order, setOrder] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const ids = order ?? initial.map((p) => p.id);
  const byId = new Map(initial.map((p) => [p.id, p]));
  const list = ids.map((id) => byId.get(id)).filter((p): p is Promotion => !!p);
  const dirty = order !== null && order.join() !== initial.map((p) => p.id).join();
  if (initial.length === 0) return null;

  const move = (i: number, d: -1 | 1) => {
    const next = [...ids];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    setOrder(next);
  };
  const save = async () => {
    try {
      setSaving(true);
      const res = await fetch("/api/promotions/stack-order", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: ids }) });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Không lưu được thứ tự.");
      toast.success("Đã lưu thứ tự cộng dồn.", "Thành công");
      setOrder(null);
      onSaved();
    } catch (err: any) {
      toast.error(err.message, "Lỗi");
    } finally {
      setSaving(false);
    }
  };

  return (
    <details className="rounded-2xl bg-white border border-indigo-200 shadow-xs group" open={dirty || undefined}>
      <summary className="cursor-pointer list-none p-4 flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold text-indigo-900">➕ Thứ tự cộng dồn ({initial.length})</span>
        <span className="text-[11px] text-slate-500 group-open:hidden">Bấm để sắp xếp</span>
      </summary>
      <div className="px-4 pb-4 space-y-2">
        <p className="text-[11px] text-slate-500">
          Các ưu đãi cộng dồn áp được cho cùng kỳ ở sẽ cộng lại theo thứ tự này (mỗi ưu đãi tính trên giá niêm yết). Nếu tổng vượt giá phòng, các ưu đãi cuối bị cắt bớt.
        </p>
        <ol className="space-y-1.5">
          {list.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
              <span className="w-6 h-6 shrink-0 rounded-full bg-indigo-600 text-white text-[11px] font-black grid place-items-center">{i + 1}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-xs font-bold text-slate-900 truncate">{p.name}</span>
                <span className="block text-[11px] text-slate-500">
                  {p.discount_type === "percentage" ? `−${p.discount_value}%` : `−${p.discount_value.toLocaleString("vi-VN")}đ`}
                  {p.is_active !== 1 || p.campaign_active === false ? " · đang tắt" : ""}
                  {p.campaign_name ? ` · ${p.campaign_name}` : ""}
                </span>
              </span>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Đưa ${p.name} lên`} className="w-8 h-8 rounded-lg border border-slate-300 text-slate-700 disabled:opacity-30">
                ↑
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Đưa ${p.name} xuống`} className="w-8 h-8 rounded-lg border border-slate-300 text-slate-700 disabled:opacity-30">
                ↓
              </button>
            </li>
          ))}
        </ol>
        {dirty && (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOrder(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700">
              Huỷ
            </button>
            <button type="button" onClick={save} disabled={saving} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-50">
              {saving ? "Đang lưu…" : "Lưu thứ tự"}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
