"use client";
/**
 * React side of `modalSlot.ts`: one shared slot for the whole tab, so two global popups never stack.
 * `useModalSlot(id, wanted)` → true while this popup may render.
 */
import { useEffect, useSyncExternalStore } from "react";
import { EMPTY_SLOT, holdsSlot, releaseSlot, requestSlot, type SlotState } from "./modalSlot.ts";

let state: SlotState = EMPTY_SLOT;
const listeners = new Set<() => void>();

function set(next: SlotState): void {
  if (next === state) return;
  state = next;
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useModalSlot(id: string, wanted: boolean): boolean {
  useEffect(() => {
    set(wanted ? requestSlot(state, id) : releaseSlot(state, id));
    return () => {
      set(releaseSlot(state, id));
    };
  }, [id, wanted]);
  return useSyncExternalStore(
    subscribe,
    () => holdsSlot(state, id),
    () => false,
  );
}
