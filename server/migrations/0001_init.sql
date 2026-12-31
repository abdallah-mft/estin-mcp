CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  year INTEGER NOT NULL,
  semester INTEGER NOT NULL,
  subject TEXT NOT NULL,
  type TEXT NOT NULL,
  solved INTEGER,
  exam_year TEXT,
  language TEXT NOT NULL,
  parts INTEGER NOT NULL,
  hash TEXT NOT NULL
);
CREATE INDEX documents_subject ON documents (year, semester, subject, type);

-- One row per source page. "part" groups pages into what get_document returns at once.
-- "keywords" is the title, subject, type and exam year, so searches can match them.
CREATE TABLE pages (
  id INTEGER PRIMARY KEY,
  doc_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  page INTEGER NOT NULL,
  keywords TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE INDEX pages_doc ON pages (doc_id, part);

CREATE VIRTUAL TABLE pages_fts USING fts5(
  keywords, body, content='pages', content_rowid='id', tokenize="unicode61 remove_diacritics 2"
);
CREATE TRIGGER pages_insert AFTER INSERT ON pages BEGIN
  INSERT INTO pages_fts (rowid, keywords, body) VALUES (new.id, new.keywords, new.body);
END;
CREATE TRIGGER pages_delete AFTER DELETE ON pages BEGIN
  INSERT INTO pages_fts (pages_fts, rowid, keywords, body) VALUES ('delete', old.id, old.keywords, old.body);
END;

-- Storage for the OAuth library (see src/kv.ts).
CREATE TABLE oauth_kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  metadata TEXT,
  expires INTEGER
) WITHOUT ROWID;

-- Personal access tokens for agents without browser sign-in. Only hashes are stored.
CREATE TABLE tokens (
  hash TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  expires INTEGER NOT NULL
);

CREATE TABLE blocked (
  email TEXT PRIMARY KEY,
  reason TEXT,
  at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
