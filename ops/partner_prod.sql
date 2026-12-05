-- PTN-1 production (legacy `everyinn-admin` D1). OWNER APPROVAL REQUIRED before running.
-- The legacy `staff.role` column has no CHECK, so a partner account needs no schema change; this only adds the
-- role catalogue for reference / future use and an index for the staff picker. Safe to re-run.
--   npx wrangler d1 execute DB --env="" --remote --file ops/partner_prod.sql
CREATE TABLE IF NOT EXISTS staff_roles (
  code     TEXT PRIMARY KEY,
  label    TEXT NOT NULL,
  is_staff INTEGER NOT NULL CHECK (is_staff IN (0, 1))
);
INSERT OR IGNORE INTO staff_roles (code, label, is_staff) VALUES
  ('manager', 'Quản lý', 1),
  ('receptionist', 'Lễ tân', 1),
  ('partner', 'Đối tác', 0);
CREATE INDEX IF NOT EXISTS idx_staff_role_active ON staff (role, is_active);
-- Then: wrangler.jsonc vars PARTNER_PORTAL_ENABLED = "true" (prod scope) and create the partner account with
-- scripts/upsert-staff.mjs --role partner (password set by the owner).
