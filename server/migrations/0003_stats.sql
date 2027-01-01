-- Counts for the diagnostics page (src/stats.ts). Never a question, a name or an address.
-- Days and hours are in Algeria time.
CREATE TABLE events (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,   -- a tool, or "sign-in"
  app TEXT NOT NULL,    -- a name from the list in src/stats.ts, or "Other"
  what TEXT NOT NULL,   -- the document or subject, only when it exists
  result TEXT NOT NULL, -- ok, empty (nothing found), mistake (wrong arguments), failed (our fault) or refused
  n INTEGER NOT NULL,
  PRIMARY KEY (day, kind, app, what, result)
) WITHOUT ROWID;

CREATE TABLE hours (
  hour TEXT PRIMARY KEY, -- "2027-01-01 14"
  n INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  slowest INTEGER NOT NULL
) WITHOUT ROWID;

-- Who was active today, as a hash that changes every day. Each night it becomes a number in "days" and is deleted.
CREATE TABLE active (day TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY (day, who)) WITHOUT ROWID;
CREATE TABLE days (day TEXT PRIMARY KEY, students INTEGER NOT NULL) WITHOUT ROWID;

-- The last calculated page, and when the nightly cleanup ran.
CREATE TABLE notes (key TEXT PRIMARY KEY, at INTEGER NOT NULL, value TEXT NOT NULL) WITHOUT ROWID;
