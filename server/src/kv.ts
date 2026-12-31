/**
 * The part of the Workers KV API that the OAuth library uses, on top of D1.
 * Free KV allows 1,000 writes a day (roughly 160 sign-ins) and can take a minute to
 * show a deletion everywhere. D1 allows 100,000 writes and is consistent.
 */
const now = () => Math.floor(Date.now() / 1000);

type PutOptions = { expirationTtl?: number; expiration?: number; metadata?: unknown };
type ListOptions = { prefix?: string; limit?: number; cursor?: string };

export function d1kv(db: D1Database): KVNamespace {
  const kv = {
    async get(key: string, options?: { type?: string } | string) {
      const row = await db
        .prepare("SELECT value FROM oauth_kv WHERE key = ? AND (expires IS NULL OR expires > ?)")
        .bind(key, now())
        .first<{ value: string }>();
      if (!row) return null;
      const type = typeof options === "string" ? options : options?.type;
      return type === "json" ? JSON.parse(row.value) : row.value;
    },

    async put(key: string, value: string, options: PutOptions = {}) {
      const expires = options.expiration ?? (options.expirationTtl ? now() + options.expirationTtl : null);
      const metadata = options.metadata === undefined ? null : JSON.stringify(options.metadata);
      await db
        .prepare("INSERT OR REPLACE INTO oauth_kv (key, value, metadata, expires) VALUES (?, ?, ?, ?)")
        .bind(key, value, metadata, expires)
        .run();
    },

    async delete(key: string) {
      await db.prepare("DELETE FROM oauth_kv WHERE key = ?").bind(key).run();
    },

    async list({ prefix = "", limit = 1000, cursor = "" }: ListOptions = {}) {
      // The cursor is the last key returned. A range on the primary key, so no table scan.
      const { results } = await db
        .prepare(
          "SELECT key, metadata, expires FROM oauth_kv WHERE key >= ?1 AND key < ?2 AND key > ?3 AND (expires IS NULL OR expires > ?4) ORDER BY key LIMIT ?5",
        )
        .bind(prefix, prefix + "\u{10FFFF}", cursor, now(), limit + 1)
        .all<{ key: string; metadata: string | null; expires: number | null }>();
      const more = results.length > limit;
      const keys = results.slice(0, limit).map((row) => ({
        name: row.key,
        ...(row.expires && { expiration: row.expires }),
        ...(row.metadata && { metadata: JSON.parse(row.metadata) }),
      }));
      return more
        ? { keys, list_complete: false, cursor: keys[keys.length - 1].name }
        : { keys, list_complete: true };
    },
  };
  return kv as unknown as KVNamespace;
}

export async function deleteExpired(db: D1Database) {
  await db.batch([
    db.prepare("DELETE FROM oauth_kv WHERE expires < ?").bind(now()),
    db.prepare("DELETE FROM tokens WHERE expires < ?").bind(now()),
  ]);
}
