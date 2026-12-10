-- PTN-P partner login security (dev admin-db via migrations; production's legacy `everyinn-admin` DB:
-- ops/partner_security_prod.sql, owner approval).
--
-- 1. staff.session_epoch: copied into every JWT (`epoch`). Partner-guarded routes re-read the row and compare;
--    logout (POST /api/partner/logout) and locking / re-saving the account (scripts/upsert-staff.mjs) bump it,
--    so every JWT issued before is dead at once (the JWT itself lives 24 h).
-- 2. partner_auth_events: append-only login security log (login ok / fail / locked / rate-limited, logout, epoch
--    bump). Never a raw phone or IP: phone_hash / ip_hash = HMAC-SHA256 (pepper = JWT_SECRET), UA ≤ 120 chars.
--    Keep 180 days.
-- 3. login_counters: failed logins per login phone (key_hash = HMAC of the normalized phone), fixed 1-hour window,
--    10 failures → locked until the window ends.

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
