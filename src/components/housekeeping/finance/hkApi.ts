"use client";
/**
 * HK-1 owner screen: GET helper + one writer per screen. Every user action gets one Idempotency-Key, reused when the
 * same action (same body) is retried after a network error / 5xx; a definitive answer (2xx or 4xx) frees it, so the
 * next identical action (e.g. a second 1-hour corridor entry) is a new write, not a replay.
 */
import { useCallback, useRef } from "react";
import { apiFetch } from "@/lib/apiClient";
import { resolveIntentKey, type IntentKey } from "@/lib/intentKey";
import { errorText } from "@/lib/housekeepingAdmin";

export interface HkResult<T> {
  ok: boolean;
  status: number;
  body: T | null;
  /** Vietnamese message for a failure ("" when ok). */
  message: string;
}

async function read<T>(res: Response, fallback: string): Promise<HkResult<T>> {
  const body = (await res.json().catch(() => null)) as T | null;
  return { ok: res.ok, status: res.status, body, message: res.ok ? "" : errorText(body, fallback) };
}

export async function hkGet<T>(url: string, fallback = "Không tải được dữ liệu housekeeping."): Promise<HkResult<T>> {
  try {
    return await read<T>(await apiFetch(url, { cache: "no-store" }), fallback);
  } catch {
    return { ok: false, status: 0, body: null, message: "Không thể kết nối máy chủ. Vui lòng thử lại." };
  }
}

export function useHkWriter() {
  const intents = useRef<Record<string, IntentKey | null>>({});
  return useCallback(async <T>(action: string, url: string, method: "POST" | "PUT" | "PATCH", payload: unknown, fallback = "Không lưu được, vui lòng thử lại."): Promise<HkResult<T>> => {
    const body = JSON.stringify(payload);
    const intent = resolveIntentKey(intents.current[action] ?? null, `${url}|${body}`, () => `adm.hk-${action}.${crypto.randomUUID()}`);
    intents.current[action] = intent;
    try {
      const res = await apiFetch(url, { method, headers: { "Content-Type": "application/json", "Idempotency-Key": intent.key }, body });
      const out = await read<T>(res, fallback);
      if (res.status < 500) intents.current[action] = null; // definitive answer: the next action is a new intent
      return out;
    } catch {
      return { ok: false, status: 0, body: null, message: "Không thể kết nối máy chủ. Vui lòng thử lại." };
    }
  }, []);
}

export const fieldCls =
  "rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-50 disabled:text-slate-400";
export const labelCls = "text-[11px] font-bold text-slate-500 uppercase tracking-wider";
