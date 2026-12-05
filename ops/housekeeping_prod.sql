-- HK-1 production (legacy `everyinn-admin` D1). OWNER APPROVAL REQUIRED before running.
-- The legacy `staff.role` column has no CHECK, so housekeeper accounts need no schema change. This only records the
-- role in the catalogue created by ops/partner_prod.sql. Safe to re-run.
--   npx wrangler d1 execute DB --env="" --remote --file ops/housekeeping_prod.sql
CREATE TABLE IF NOT EXISTS staff_roles (
  code     TEXT PRIMARY KEY,
  label    TEXT NOT NULL,
  is_staff INTEGER NOT NULL CHECK (is_staff IN (0, 1))
);
INSERT OR IGNORE INTO staff_roles (code, label, is_staff) VALUES ('housekeeping', 'Housekeeping', 0);
-- Then: booking-core migration 0028 on prod, wrangler.jsonc HOUSEKEEPING_ENABLED = "true" (prod scope), and create
-- each hourly housekeeper with scripts/upsert-staff.mjs --login <name> --role housekeeping (password set by the owner).
