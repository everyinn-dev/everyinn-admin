"use client";

/**
 * PC-3: create / edit a campaign ("Chiến dịch"). A campaign switches its promotions on / off and, when "Hiện trên
 * landing" is on, it IS the promotion card guests see:
 *  - title + content lines: written here (the lines are the card's lines on the landing);
 *  - detailed terms: listed by Booking Core from the promotions inside (never typed by hand), shown in the preview;
 *  - warnings: Core checks the wording against what it really charges ("giảm thêm" without stacking, a % nobody gives…).
 * Dates live on each promotion; the card shows "đến hết …" from them.
 */
import React, { useState } from "react";
import type { PromotionCampaign } from "@/types/promotions";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";

const MAX_LINES = 6;
const MAX_LEN = 120;
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function CampaignModal({
  isOpen,
  onClose,
  campaign,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  campaign: PromotionCampaign | null;
  onSaved: (saved?: PromotionCampaign) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [lines, setLines] = useState<string[]>([""]);
  const [isPublic, setIsPublic] = useState(true);
  const [sortOrder, setSortOrder] = useState("100");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const cur = isOpen ? `${campaign?.id ?? "new"}:${campaign?.version ?? 0}` : null;
  if (cur !== key) {
    setKey(cur);
    setName(campaign?.name ?? "");
    setLines(campaign?.contentLines?.length ? [...campaign.contentLines] : [""]);
    setIsPublic(campaign ? campaign.isPublic : true);
    setSortOrder(String(campaign?.sortOrder ?? 100));
    setDescription(campaign?.description ?? "");
    setIsActive(campaign?.isActive ?? true);
  }

  const cleanLines = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const display = campaign?.display;
  const suggested = campaign?.suggestedLines ?? [];
  const shownLines = cleanLines.length ? cleanLines : (display?.lines ?? []);
  const setLine = (i: number, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? v.slice(0, MAX_LEN) : l)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.warning("Vui lòng nhập tiêu đề chiến dịch.", "Thiếu tiêu đề");
    try {
      setSaving(true);
      const body = {
        name: name.trim(),
        contentLines: cleanLines,
        isPublic,
        sortOrder: Number(sortOrder) || 0,
        description: description.trim() || null,
        isActive,
        version: campaign?.version,
      };
      const res = await fetch(campaign ? `/api/promotions/campaigns/${campaign.id}` : "/api/promotions/campaigns", {
        method: campaign ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; campaign?: PromotionCampaign };
      if (!res.ok) throw new Error(data.error || "Không lưu được chiến dịch.");
      const saved = data.campaign;
      const warnings = saved?.warnings ?? [];
      onSaved(saved);
      if (warnings.length) {
        // stay open: the Admin sees what the card promises vs what Core charges
        toast.warning(`Đã lưu, còn ${warnings.length} cảnh báo cần xem.`, "Kiểm tra nội dung");
      } else {
        toast.success(
          isPublic && isActive ? "Đã lưu — khách thấy thẻ ưu đãi trên landing trong tối đa 1 phút." : campaign ? "Đã cập nhật chiến dịch." : "Đã tạo chiến dịch.",
          "Thành công",
        );
        onClose();
      }
    } catch (err: any) {
      toast.error(err.message, "Lỗi");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={campaign ? "Sửa chiến dịch" : "Tạo chiến dịch"} maxWidth="2xl">
      <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-5 text-slate-800">
        <div className="space-y-4">
          <Input label="Tiêu đề *" placeholder="VD: Ưu đãi cuối năm" value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} required />

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">Nội dung trên thẻ</label>
              {suggested.length > 0 && (
                <button type="button" onClick={() => setLines([...suggested])} className="text-[11px] font-bold text-emerald-700 hover:underline">
                  ✨ Dùng nội dung gợi ý
                </button>
              )}
            </div>
            <div className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={l}
                    onChange={(e) => setLine(i, e.target.value)}
                    placeholder={i === 0 ? "VD: Giảm 15% giá phòng · CN – T6" : "Dòng tiếp theo"}
                    aria-label={`Dòng nội dung ${i + 1}`}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className={`text-[10px] w-10 text-right ${l.length >= MAX_LEN ? "text-rose-600" : "text-slate-400"}`}>
                    {l.length}/{MAX_LEN}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [""]))}
                    aria-label={`Xoá dòng ${i + 1}`}
                    className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            {lines.length < MAX_LINES && (
              <button type="button" onClick={() => setLines((ls) => [...ls, ""])} className="mt-2 text-xs font-bold text-slate-700 hover:underline">
                + Thêm dòng
              </button>
            )}
            <p className="text-[11px] text-slate-500 mt-1.5">
              Tối đa {MAX_LINES} dòng. Để trống thì landing dùng nội dung gợi ý từ các ưu đãi. Điều khoản chi tiết do hệ thống tự liệt kê.
            </p>
          </div>

          <label className="flex items-start gap-2 text-xs font-bold text-slate-800">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="mt-0.5 w-4 h-4 rounded text-sky-600" />
            <span>
              🌐 Hiện trên landing
              <span className="block font-normal text-[11px] text-slate-500">Tắt = chỉ dùng nội bộ để gom và bật/tắt ưu đãi. Giá khách trả không phụ thuộc ô này.</span>
            </span>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="w-4 h-4 rounded text-emerald-600" />
            Đang bật (tắt = mọi ưu đãi trong chiến dịch ngừng áp dụng)
          </label>
          <div className="grid grid-cols-3 gap-3">
            <Input label="Thứ tự" type="number" min={0} max={1000} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
            <div className="col-span-2">
              <Input label="Ghi chú nội bộ" placeholder="Không hiện cho khách" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          </div>
        </div>

        {/* Preview: the card as guests will see it + the generated terms + Core's warnings */}
        <div className="space-y-3">
          <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">Xem trước trên landing</p>
          <div className={`rounded-2xl border p-4 flex gap-3 ${isPublic && isActive ? "border-amber-300 bg-gradient-to-br from-amber-50 to-rose-50" : "border-slate-200 bg-slate-50 opacity-70"}`}>
            {display?.headline && (
              <div className="shrink-0 w-16 h-16 rounded-xl bg-rose-600 text-white flex items-center justify-center text-lg font-black">{display.headline.text}</div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-rose-700">{name.trim() || "Tiêu đề chiến dịch"}</p>
              {shownLines.length ? (
                shownLines.map((l, i) => (
                  <p key={i} className={i === 0 ? "text-sm font-extrabold text-slate-900" : "text-xs text-slate-700"}>
                    {l}
                  </p>
                ))
              ) : (
                <p className="text-xs text-slate-500">Chưa có nội dung.</p>
              )}
              {display?.endDate && <p className="text-[11px] text-slate-600 mt-1">đến hết {dm(display.endDate)}</p>}
              <p className="text-[11px] font-bold text-sky-700 mt-1">Xem điều khoản ›</p>
            </div>
          </div>
          {!(isPublic && isActive) && <p className="text-[11px] text-slate-500">Thẻ đang ẩn (chiến dịch tắt hoặc không hiện trên landing).</p>}

          <div className="rounded-xl border border-slate-200 p-3 max-h-64 overflow-y-auto">
            <p className="text-xs font-bold text-slate-800 mb-1.5">Điều khoản chi tiết (tự động)</p>
            {!campaign ? (
              <p className="text-[11px] text-slate-500">Tạo chiến dịch rồi thêm ưu đãi vào: hệ thống tự liệt kê điều khoản từ thiết lập của từng ưu đãi.</p>
            ) : !display || display.promotions.length === 0 ? (
              <p className="text-[11px] text-slate-500">Chưa có ưu đãi công khai đang chạy trong chiến dịch.</p>
            ) : (
              <div className="space-y-2.5">
                {display.promotions.map((p) => (
                  <div key={p.id}>
                    <p className="text-xs font-bold text-slate-900">
                      {p.name} <span className="font-normal text-emerald-700">· {p.discountText}</span>
                    </p>
                    <ul className="list-disc pl-4 text-[11px] text-slate-700">
                      {p.terms.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                {display.generalTerms.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] text-slate-600 border-t border-slate-100 pt-2">
                    {display.generalTerms.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          {(campaign?.warnings?.length ?? 0) > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
              <p className="text-xs font-bold text-amber-900 mb-1">⚠️ Cần xem lại (theo bản đã lưu)</p>
              <ul className="list-disc pl-4 text-[11px] text-amber-900 space-y-0.5">
                {campaign!.warnings!.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="md:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-200">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Đóng
          </Button>
          <Button type="submit" variant="primary" isLoading={saving}>
            {campaign ? "Lưu" : "Tạo chiến dịch"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
