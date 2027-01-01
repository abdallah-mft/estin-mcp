-- How many requests each student made today, for the daily limit. "who" is a hash that changes every day,
-- and the rows are deleted at night. Replaces "active", which a later migration can drop.
CREATE TABLE used (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who)) WITHOUT ROWID;
INSERT INTO used SELECT day, who, 1 FROM active;
