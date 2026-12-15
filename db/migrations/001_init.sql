-- Every download, one row. Counts are aggregated on read.
CREATE TABLE IF NOT EXISTS downloads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT NOT NULL,
  version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS downloads_project ON downloads (project, version);

-- Bug reports, ideas and messages from the feedback form.
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('bug', 'idea', 'message')),
  message TEXT NOT NULL,
  contact TEXT,
  ip_hash TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS feedback_ip ON feedback (ip_hash, created_at);
