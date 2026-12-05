/**
 * PTN-5 one-at-a-time slot for the global popups (DepositReminderModal, PartnerRequestsModal): a popup that wants
 * the screen asks for the slot; it shows only while it holds it, the others wait in FIFO order and get the slot as
 * soon as the holder lets go. Pure state transitions (Node-tested); `useModalSlot.ts` wires them into React.
 */
export interface SlotState {
  active: string | null;
  waiting: readonly string[];
}

export const EMPTY_SLOT: SlotState = { active: null, waiting: [] };

/** Ask for the slot: free → take it; already holding or waiting → unchanged; otherwise queue behind the others. */
export function requestSlot(state: SlotState, id: string): SlotState {
  if (state.active === id || state.waiting.includes(id)) return state;
  if (state.active === null) return { active: id, waiting: state.waiting };
  return { active: state.active, waiting: [...state.waiting, id] };
}

/** Let go (closed, or no longer wanted): the next waiting popup takes the slot. */
export function releaseSlot(state: SlotState, id: string): SlotState {
  if (state.active === id) {
    const [next = null, ...rest] = state.waiting;
    return { active: next, waiting: rest };
  }
  if (!state.waiting.includes(id)) return state;
  return { active: state.active, waiting: state.waiting.filter((w) => w !== id) };
}

export function holdsSlot(state: SlotState, id: string): boolean {
  return state.active === id;
}
