/**
 * HK-1 server helpers: the Admin accounts that may be assigned (role 'housekeeping'), and the name lookup the BFF
 * does before writing to Booking Core (Core keeps only id + name snapshot).
 */
import { getDb } from "@/lib/db";
import { BffInputError } from "@/lib/partnerBff";

export interface HousekeeperAccount {
  id: number;
  name: string;
  login: string;
  isActive: boolean;
}

/** All hourly housekeeper accounts (inactive ones too, for old reports). Index: idx_staff_role_active. */
export async function listHousekeepers(): Promise<HousekeeperAccount[]> {
  const db = await getDb();
  const { results } = await db
    .prepare("SELECT id, full_name, phone, is_active FROM staff WHERE role = 'housekeeping' ORDER BY is_active DESC, full_name LIMIT 200")
    .all<{ id: number; full_name: string; phone: string; is_active: number }>();
  return results.map((r) => ({ id: r.id, name: r.full_name, login: r.phone, isActive: r.is_active === 1 }));
}

/** The active housekeeper with this id, or a 400 (assigning a receptionist / a locked account is refused here). */
export async function requireHousekeeper(id: number): Promise<{ id: number; name: string }> {
  const db = await getDb();
  const row = await db
    .prepare("SELECT id, full_name FROM staff WHERE id = ? AND role = 'housekeeping' AND is_active = 1 LIMIT 1")
    .bind(id)
    .first<{ id: number; full_name: string }>();
  if (!row) throw new BffInputError("Người dọn không tồn tại hoặc đã bị khoá.");
  return { id: row.id, name: row.full_name };
}

/** { housekeeperId, housekeeperName } for Core; null id stays null (unassign). */
export async function housekeeperFields(id: number | null): Promise<{ housekeeperId: number | null; housekeeperName?: string }> {
  if (id === null) return { housekeeperId: null };
  const hk = await requireHousekeeper(id);
  return { housekeeperId: hk.id, housekeeperName: hk.name };
}
