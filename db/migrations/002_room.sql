-- Objects placed in the shelf room. src is a model URL or builtin:<name>.
CREATE TABLE IF NOT EXISTS room_objects (
  id TEXT PRIMARY KEY,
  src TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  px REAL NOT NULL, py REAL NOT NULL, pz REAL NOT NULL,
  rx REAL NOT NULL DEFAULT 0, ry REAL NOT NULL DEFAULT 0, rz REAL NOT NULL DEFAULT 0,
  scale REAL NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Marks that the room was saved at least once, so an empty room stays empty
CREATE TABLE IF NOT EXISTS room_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
