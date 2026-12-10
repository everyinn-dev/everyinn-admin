-- PTN-P production (legacy `everyinn-admin` D1). OWNER APPROVAL REQUIRED before running; run ONCE (ALTER TABLE
-- ADD COLUMN fails if re-run). Must run BEFORE the PTN-P Admin build reaches main (portal logins read session_epoch).
--   npx wrangler d1 execute DB --env="" --remote --file ops/partner_security_prod.sql
-- Same statements as db/admin-db/0004_partner_security.sql.
ALTER TABLE staff ADD COLUMN session_epoch INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS partner_auth_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event      TEXT NOT NULL CHECK (event IN ('login_ok', 'login_fail', 'login_locked', 'rate_limited', 'logout', 'epoch_bump')),
  staff_id   INTEGER,
  phone_hash TEXT,
  ip_hash    TEXT,
  ua         TEXT CHECK (ua IS NULL OR length(ua) <= 120),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_partner_auth_events_staff ON partner_auth_events (staff_id, created_at);
CREATE INDEX IF NOT EXISTS idx_partner_auth_events_created ON partner_auth_events (created_at);

CREATE TABLE IF NOT EXISTS login_counters (
  key_hash     TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL, -- unix seconds
  count        INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
