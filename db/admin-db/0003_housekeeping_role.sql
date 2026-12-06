-- HK-1: hourly housekeepers log into Admin (role 'housekeeping', portal /housekeeping, read-only).
-- Thanks to PTN-1 (0002) a role is a catalogue row: no table rebuild.
INSERT OR IGNORE INTO staff_roles (code, label, is_staff) VALUES ('housekeeping', 'Housekeeping', 0);
