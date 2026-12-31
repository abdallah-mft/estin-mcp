CREATE TABLE feedback (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  kind TEXT NOT NULL,
  about TEXT,
  message TEXT NOT NULL,
  contact TEXT
);
CREATE INDEX feedback_at ON feedback (at);
