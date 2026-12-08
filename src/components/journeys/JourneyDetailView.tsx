"use client";
/**
 * JRN-1 one booking journey (`/ops/journeys/[id]`, deep link of the Telegram stuck alert): header, codes with
 * links to the booking drawer / partner request, stuck reasons, then the step timeline (VN time). Error steps are
 * rose with the code and a Vietnamese explanation; the payload stays collapsed under "Chi tiết".
 * "📋 Sao chép gói trace" copies a plain-text pack (no phone beyond the last 4 digits, no messages / payloads).
 */
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import {
  LINK_LABEL,
  SERVICE_ICON,
  SERVICE_LABEL,
  STEP_STATUS_LABEL,
  STEP_STATUS_TONE,
  STUCK_REASON_LABEL,
  bookingHref,
  explainError,
  formatDuration,
  linkedIds,
  requestHref,
  staySummary,
  startedByLabel,
  tracePackText,
  vnClock,
  vnDay,
  vnFullStamp,
  type JourneyDetail,
} from "@/lib/journeys";
import { ChannelBadge, StatusBadge } from "./JourneyBadges";

type State = { id: string; detail: JourneyDetail | null; error: string | null; status: number };

const card = "p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2";
const cardTitle = "text-xs font-bold text-slate-500 uppercase tracking-wider";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const JourneyDetailView: React.FC<{ id: string }> = ({ id }) => {
  const toast = useToast();
  const [state, setState] = useState<State | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const loading = state?.id !== `${id}#${reloadTick}`;

  useEffect(() => {
    let alive = true;
    const key = `${id}#${reloadTick}`;
    apiFetch(`/api/journeys/${encodeURIComponent(id)}`)
      .then(async (res) => {
        if (!alive) return;
        if (!res.ok) {
          let error = `Lỗi ${res.status}`;
          try {
            error = ((await res.json()) as { error?: string }).error || error;
          } catch {
            /* keep the status text */
          }
          if (res.status === 404) error = "Không tìm thấy hành trình (sai mã hoặc đã quá 90 ngày).";
          if (alive) setState({ id: key, detail: null, error, status: res.status });
          return;
        }
        const detail = (await res.json()) as JourneyDetail;
        if (alive) setState({ id: key, detail, error: null, status: 200 });
      })
      .catch(() => {
        if (alive) setState({ id: key, detail: null, error: "Không tải được hành trình (mạng).", status: 0 });
      });
    return () => {
      alive = false;
    };
  }, [id, reloadTick]);

  const copy = useCallback(
    async (text: string, what: string) => {
      if (await copyText(text)) toast.success(`Đã sao chép ${what}.`, "Sao chép");
      else toast.warning("Trình duyệt không cho sao chép — hãy chọn và sao chép thủ công.", "Không sao chép được");
    },
    [toast],
  );

  const back = (
    <Link href="/ops/journeys" className="text-xs font-bold text-emerald-700 hover:underline">
      ← Tra cứu hành trình
    </Link>
  );

  if (loading && !state?.detail) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (!state?.detail) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-4">
        {back}
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-700">{state?.error ?? "Không tải được hành trình."}</div>
      </div>
    );
  }

  const d = state.detail;
  const j = d.journey;
  const bookingIds = linkedIds(d.links, "booking");
  const requestIds = linkedIds(d.links, "booking_request");
  const stay = staySummary(j);
  const otherLinks = d.links.filter((l) => l.entityType !== "booking" && l.entityType !== "booking_request");

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-2">
        {back}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {loading ? "Đang tải…" : "↻ Tải lại"}
          </button>
          <button
            type="button"
            onClick={() => copy(tracePackText(d), "gói trace")}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            📋 Sao chép gói trace
          </button>
        </div>
      </div>

      {/* Header */}
      <div className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copy(j.id, "mã hành trình")}
            className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 hover:bg-emerald-100"
            title="Sao chép mã"
          >
            🧭 {j.id} ⧉
          </button>
          <StatusBadge status={j.status} />
          <ChannelBadge channel={j.channel} />
          {j.errorCount > 0 && (
            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700">{j.errorCount} lỗi</span>
          )}
        </div>
        <h1 className="text-lg font-extrabold text-slate-900">{j.stageLabel ?? j.stage ?? "Hành trình đặt phòng"}</h1>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="text-slate-500">Bắt đầu</dt>
            <dd className="font-semibold text-slate-800">{vnFullStamp(j.startedAt)}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-slate-500">Kết thúc</dt>
            <dd className="font-semibold text-slate-800">{j.endedAt ? vnFullStamp(j.endedAt) : "Đang mở"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-slate-500">Người bắt đầu</dt>
            <dd className="font-semibold text-slate-800">{startedByLabel(j.startedBy)}</dd>
          </div>
          {(j.outcomeCode || j.outcomeNote) && (
            <div className="flex gap-2">
              <dt className="text-slate-500">Kết quả</dt>
              <dd className="font-semibold text-slate-800">
                {j.outcomeCode && <span className="font-mono text-xs">{j.outcomeCode}</span>}
                {j.outcomeNote && <span> — {j.outcomeNote}</span>}
              </dd>
            </div>
          )}
          {stay && (
            <div className="flex gap-2 sm:col-span-2">
              <dt className="text-slate-500">Lưu trú</dt>
              <dd className="font-semibold text-slate-800">{stay}</dd>
            </div>
          )}
        </dl>
      </div>

      {/* Codes and links */}
      <div className={card}>
        <p className={cardTitle}>Mã liên quan</p>
        <div className="flex flex-wrap gap-2 text-sm">
          {bookingIds.length > 0
            ? bookingIds.map((b) => (
                <Link key={b} href={bookingHref(b)} className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 font-mono font-bold text-emerald-800 hover:bg-emerald-100">
                  📄 {b === bookingIds[0] && j.bookingCode && j.bookingCode !== b ? `${j.bookingCode} (${b})` : b}
                </Link>
              ))
            : j.bookingCode && (
                <Link href={bookingHref(j.bookingCode)} className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 font-mono font-bold text-emerald-800 hover:bg-emerald-100">
                  📄 {j.bookingCode}
                </Link>
              )}
          {requestIds.length > 0
            ? requestIds.map((r) => (
                <Link key={r} href={requestHref(r)} className="px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 font-mono font-bold text-indigo-700 hover:bg-indigo-100">
                  🤝 {j.requestRef && requestIds.length === 1 ? j.requestRef : r}
                </Link>
              ))
            : j.requestRef && <span className="px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 font-mono font-bold text-indigo-700">🤝 {j.requestRef}</span>}
          {j.paymentRef && (
            <button type="button" onClick={() => copy(j.paymentRef!, "mã chuyển khoản")} className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-mono font-bold text-slate-700 hover:bg-slate-100">
              💳 {j.paymentRef} ⧉
            </button>
          )}
          {j.phoneLast4 && <span className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-mono text-slate-600">📞 ••{j.phoneLast4}</span>}
          {!bookingIds.length && !j.bookingCode && !requestIds.length && !j.requestRef && !j.paymentRef && !j.phoneLast4 && (
            <span className="text-xs text-slate-500">Chưa có mã đơn / yêu cầu / chuyển khoản.</span>
          )}
        </div>
        {otherLinks.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
            {otherLinks.map((l) => (
              <span key={`${l.entityType}:${l.entityId}`}>
                {LINK_LABEL[l.entityType] ?? l.entityType}: <span className="font-mono">{l.entityId}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Stuck reasons */}
      {d.stuckReasons.length > 0 && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-1.5">
          <p className="text-xs font-bold text-rose-700 uppercase tracking-wider">⚠️ Đang kẹt</p>
          <ul className="list-disc pl-5 text-sm text-rose-800 space-y-0.5">
            {d.stuckReasons.map((r) => (
              <li key={r}>{STUCK_REASON_LABEL[r] ?? r}</li>
            ))}
          </ul>
          {j.alertedAt && <p className="text-[11px] text-rose-600">Đã báo Telegram lúc {vnFullStamp(j.alertedAt)}.</p>}
        </div>
      )}

      {/* Timeline */}
      <div className={card}>
        <p className={cardTitle}>Các bước ({d.steps.length})</p>
        {d.steps.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có bước nào.</p>
        ) : (
          <ol className="relative border-l-2 border-slate-200 ml-2 space-y-3 pt-1">
            {d.steps.map((s) => {
              const isError = s.status === "error";
              const explanation = isError ? explainError(s.errorCode, s.message) : null;
              const duration = formatDuration(s.durationMs);
              return (
                <li key={s.id} className="ml-4">
                  <span
                    className={`absolute -left-[7px] mt-1.5 w-3 h-3 rounded-full border-2 border-white ${
                      isError ? "bg-rose-500" : s.status === "ok" ? "bg-emerald-500" : "bg-slate-400"
                    }`}
                  />
                  <div className={`p-3 rounded-xl border ${isError ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-slate-50/60"}`}>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-800 tabular-nums">{vnClock(s.at)}</span>
                      <span className="text-slate-400">{vnDay(s.at)}</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                        {SERVICE_ICON[s.service] ?? "•"} {SERVICE_LABEL[s.service] ?? s.service}
                      </span>
                      <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded border ${STEP_STATUS_TONE[s.status]}`}>{STEP_STATUS_LABEL[s.status]}</span>
                      {duration && <span className="text-slate-400">⏱ {duration}</span>}
                      {s.httpStatus && <span className="text-slate-400 font-mono">HTTP {s.httpStatus}</span>}
                    </div>
                    <p className={`mt-1 text-sm font-bold ${isError ? "text-rose-800" : "text-slate-800"}`}>
                      {s.label || s.step} <span className="font-mono text-[11px] font-normal text-slate-400">{s.step}</span>
                    </p>
                    {s.actor?.name && <p className="text-xs text-slate-500">bởi {s.actor.name}</p>}
                    {isError && (
                      <p className="mt-1 text-xs text-rose-700">
                        {s.errorCode && <span className="font-mono font-bold">{s.errorCode}</span>}
                        {s.errorCode && explanation ? " — " : ""}
                        {explanation}
                      </p>
                    )}
                    {!isError && s.message && <p className="mt-1 text-xs text-slate-600">{s.message}</p>}
                    {(s.payload || s.requestId) && (
                      <details className="mt-1.5">
                        <summary className="cursor-pointer text-[11px] font-bold text-slate-500 hover:text-slate-700">Chi tiết</summary>
                        {s.requestId && <p className="mt-1 text-[11px] text-slate-500 font-mono">requestId: {s.requestId}</p>}
                        {s.payload && (
                          <pre className="mt-1 max-h-64 overflow-auto rounded-lg bg-white border border-slate-200 p-2 text-[11px] text-slate-700 whitespace-pre-wrap break-all">
                            {JSON.stringify(s.payload, null, 2)}
                          </pre>
                        )}
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
};
