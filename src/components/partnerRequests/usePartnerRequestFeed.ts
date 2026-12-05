"use client";
/**
 * PTN-5 one shared poll of the open partner requests for the whole tab (Topbar bell, manager popup, the
 * "Yêu cầu từ partner (N)" tab label): ETag/304, adaptive 20 → 40 → 60 s, only while the tab is visible
 * (same pattern as src/app/dashboard/page.tsx). Polls only while at least one component uses it.
 */
import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/apiClient";
import type { BookingRequestList } from "@/lib/partnerRequests";

const BASE_MS = 20_000;
const FOCUS_COOLDOWN_MS = 15_000;

let snapshot: BookingRequestList | null = null;
let etag: string | null = null;
let users = 0;
let intervalMs = BASE_MS;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastFetchAt = 0;
let inflight: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

/** One GET; true = 304 (nothing changed). */
function fetchOnce(): Promise<boolean> {
  if (inflight) return inflight;
  inflight = (async () => {
    lastFetchAt = Date.now();
    try {
      const res = await apiFetch("/api/partner-requests?status=open", {
        headers: etag ? { "If-None-Match": etag } : undefined,
        cache: "no-store",
      });
      if (res.status === 304) return true;
      if (!res.ok) return true;
      const data = (await res.json()) as BookingRequestList;
      etag = res.headers.get("ETag");
      snapshot = data;
      emit();
      return false;
    } catch {
      return true; // network hiccup during background polling: keep the last list
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

function schedule(): void {
  if (timer) clearTimeout(timer);
  if (users === 0) return;
  timer = setTimeout(async () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      const unchanged = await fetchOnce();
      intervalMs = unchanged ? (intervalMs < 40_000 ? 40_000 : 60_000) : BASE_MS;
    }
    schedule();
  }, intervalMs);
}

function onActive(): void {
  if (document.visibilityState !== "visible" || Date.now() - lastFetchAt < FOCUS_COOLDOWN_MS) return;
  void refreshPartnerRequestFeed();
}

function start(): void {
  intervalMs = BASE_MS;
  void fetchOnce();
  schedule();
  document.addEventListener("visibilitychange", onActive);
  window.addEventListener("focus", onActive);
}

function stop(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  document.removeEventListener("visibilitychange", onActive);
  window.removeEventListener("focus", onActive);
  // the next user (maybe another staff after a re-login) starts from a clean list
  snapshot = null;
  etag = null;
  emit();
}

/** Fetch now and go back to the 20 s cadence (after an approve / reject / edit). */
export async function refreshPartnerRequestFeed(): Promise<void> {
  intervalMs = BASE_MS;
  await fetchOnce();
  schedule();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The open-request list (null until the first answer, or when `enabled` is false for this role). */
export function usePartnerRequestFeed(enabled: boolean): BookingRequestList | null {
  useEffect(() => {
    if (!enabled) return;
    users += 1;
    if (users === 1) start();
    return () => {
      users -= 1;
      if (users === 0) stop();
    };
  }, [enabled]);
  const data = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => null,
  );
  return enabled ? data : null;
}
