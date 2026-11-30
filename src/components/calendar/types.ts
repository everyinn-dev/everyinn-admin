/** LSB-6 — Booking Core GET /calendar/matrix (contract schema CalendarMatrix). */
export type CalendarPlan = "combo3h" | "overnight" | "dayroom";
export type BlockType = "stop_sell" | "maintenance" | "owner_stay" | "deep_cleaning";

export interface CalendarRate {
  price: number | null;
  listPrice: number | null;
  /** RP-3: whose list price this is — the room's own (room pricing on) or its class's. Absent on an older Core. */
  listSource?: "room" | "class";
  override: { id: string; scope: "room" | "class"; note: string | null } | null;
}

export interface CalendarDay {
  date: string;
  bookable: boolean;
  rates: Record<CalendarPlan, CalendarRate>;
  /** coverage "full" = the date cannot be sold (block covers 12:00→24:00 VN); "partial" = shorter, price still valid. */
  closures: { id: string; blockType: BlockType; reason: string; from: string; to: string; version: number; coverage?: "full" | "partial" }[];
  bookings: number;
  holds: number;
  occupancyPct: number;
}

export interface CalendarRoom {
  id: string;
  name: string;
  roomNumber: string;
  propertyId?: string;
  roomClass: "haven" | "signature" | "premier";
  /** RP-3: list price shown for this room (its own price while room pricing is on) */
  listRates?: RoomListRates;
  /** RP-3: the class list price, for comparison */
  classRates?: RoomListRates;
  days: CalendarDay[];
}

/** RP-3: Booking Core RoomListRates — integers VND, null = no price for that plan. */
export type RoomListRates = Partial<Record<CalendarPlan, number | null>>;

export interface CalendarMatrix {
  from: string;
  to: string;
  today: string;
  bookingWindow: { maxAdvanceDays: number; maxDate: string };
  ratePlans: CalendarPlan[];
  blockTypes: { code: BlockType; label: string }[];
  /** RP-3: Booking Core booking_configs.room_pricing (false/absent = class prices) */
  roomPricing?: { enabled: boolean };
  rooms: CalendarRoom[];
}

/** a rectangle of the grid: rooms × consecutive dates */
export interface CalendarSelection {
  rooms: CalendarRoom[];
  from: string;
  to: string;
}

export const PLAN_LABEL: Record<CalendarPlan, string> = { overnight: "Qua đêm", combo3h: "Combo 3h", dayroom: "Theo ngày" };
export const CLASS_LABEL: Record<CalendarRoom["roomClass"], string> = { haven: "Haven", signature: "Signature", premier: "Premier" };
export const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const dm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
/** VN wall-clock (UTC+7, no DST) → ISO instant */
export const vnInstant = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+07:00`).toISOString();
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;
