-- PTN-1: roles become data. `staff.role` references `staff_roles(code)` instead of a CHECK list, so a new role
-- (kế toán, buồng phòng, OTA…) is one INSERT here plus one line in src/lib/rbac.ts — no table rebuild next time.
-- `is_staff` = uses the staff Admin app (staff pickers list only these).
-- Applies to the dev admin-db only (admin-db-dev). Production's legacy `everyinn-admin` DB has no role CHECK:
-- see ops/partner_prod.sql (owner approval).

CREATE TABLE IF NOT EXISTS staff_roles (
  code     TEXT PRIMARY KEY,
  label    TEXT NOT NULL,
  is_staff INTEGER NOT NULL CHECK (is_staff IN (0, 1))
);
INSERT OR IGNORE INTO staff_roles (code, label, is_staff) VALUES
  ('manager', 'Quản lý', 1),
  ('receptionist', 'Lễ tân', 1),
  ('partner', 'Đối tác', 0);

-- Rebuild `staff` (SQLite cannot drop a CHECK in place). staff_sessions references staff(id): the FK check is
-- deferred to the end of the migration's transaction, when `staff` exists again with the same ids.
PRAGMA defer_foreign_keys = on;

CREATE TABLE staff_new (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  phone         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'receptionist' REFERENCES staff_roles(code),
  is_active     INTEGER NOT NULL DEFAULT 1,
  last_login_at TEXT,
  created_at    TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now'))
);
INSERT INTO staff_new (id, phone, password_hash, full_name, role, is_active, last_login_at, created_at, updated_at)
  SELECT id, phone, password_hash, full_name, role, is_active, last_login_at, created_at, updated_at FROM staff;
DROP TABLE staff;
ALTER TABLE staff_new RENAME TO staff;
CREATE INDEX IF NOT EXISTS idx_staff_role_active ON staff (role, is_active);

PRAGMA defer_foreign_keys = off;
