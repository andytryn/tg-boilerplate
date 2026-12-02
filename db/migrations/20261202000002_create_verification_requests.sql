-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS verification_requests (
  id INTEGER PRIMARY KEY,
  telegram_id INTEGER NOT NULL REFERENCES users (telegram_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'rejected', 'blocked')),
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_at TEXT
);

-- migration: 002-index-status-requested
CREATE INDEX IF NOT EXISTS verification_requests_status_requested_at_idx
  ON verification_requests (status, requested_at);

-- migration: 003-index-one-pending-per-user
CREATE UNIQUE INDEX IF NOT EXISTS verification_requests_one_pending_user_idx
  ON verification_requests (telegram_id)
  WHERE status = 'pending';
