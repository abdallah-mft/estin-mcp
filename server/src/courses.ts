/** Course queries. Every value from a client is bound, never put into the SQL text. */

export type Filters = {
  year?: number;
  semester?: number;
  subject?: string;
  type?: string;
  solved?: boolean;
  exam_year?: string;
};

type Doc = {
  id: string;
  title: string;
  year: number;
  semester: number;
  subject: string;
  type: string;
  solved: number | null;
  exam_year: string | null;
  language: string;
  parts: number;
};

function where(filters: Filters) {
  const sql: string[] = [];
  const values: (string | number)[] = [];
  for (const column of ["year", "semester", "subject", "type", "solved", "exam_year"] as const) {
    const value = filters[column];
    if (value === undefined) continue;
    sql.push(` AND d.${column} = ?`);
    values.push(typeof value === "boolean" ? Number(value) : value);
  }
  return { sql: sql.join(""), values };
}

function describe(doc: Doc) {
  const facts = [doc.type];
  if (doc.solved !== null) facts.push(doc.solved ? "solved" : "unsolved");
  if (doc.exam_year) facts.push(doc.exam_year);
  if (doc.parts > 1) facts.push(`${doc.parts} parts`);
  return facts.join(", ");
}

/** Answers that mean nothing was found. */
export const NOTHING = {
  list: "No document matches. Call list_documents with no filter to see the subjects.",
  words: "The query has no searchable word.",
  search: "Nothing found. Most documents are in French: try French keywords, or fewer words.",
};

/** With no filter: the subjects. With filters: the matching documents. */
export async function list(db: D1Database, filters: Filters, offset: number) {
  const { sql, values } = where(filters);
  if (!values.length) {
    const { results } = await db
      .prepare(
        "SELECT year, semester, subject, type, COUNT(*) AS n FROM documents GROUP BY year, semester, subject, type ORDER BY year, semester, subject, type",
      )
      .all<{ year: number; semester: number; subject: string; type: string; n: number }>();
    const subjects = new Map<string, string[]>();
    for (const row of results) {
      const key = `year ${row.year}, semester ${row.semester}, subject "${row.subject}"`;
      subjects.set(key, [...(subjects.get(key) ?? []), `${row.n} ${row.type}`]);
    }
    const lines = [...subjects].map(([key, counts]) => `- ${key}: ${counts.join(", ")}`);
    return `Subjects available. Call list_documents again with a subject to see its documents.\n${lines.join("\n")}`;
  }

  const size = 100;
  const { results } = await db
    .prepare(`SELECT * FROM documents d WHERE 1${sql} ORDER BY year, semester, subject, type, id LIMIT ? OFFSET ?`)
    .bind(...values, size + 1, offset)
    .all<Doc>();
  if (!results.length) return NOTHING.list;
  const lines = results.slice(0, size).map((doc) => `- ${doc.id}\n  ${doc.title} (${describe(doc)})`);
  if (results.length > size) lines.push(`More documents: call again with offset ${offset + size}.`);
  return lines.join("\n");
}

export async function get(db: D1Database, id: string, part: number) {
  const [docs, pages] = await db.batch<unknown>([
    db.prepare("SELECT * FROM documents WHERE id = ?").bind(id),
    db.prepare("SELECT page, body FROM pages WHERE doc_id = ? AND part = ? ORDER BY id").bind(id, part),
  ]);
  const doc = docs.results[0] as Doc | undefined;
  if (!doc) return null;
  if (part > doc.parts) return `This document has only ${doc.parts} part(s).`;

  const header = [`# ${doc.title}`, `${doc.id} (${describe(doc)}, subject ${doc.subject}, year ${doc.year})`];
  if (doc.solved === 0) header.push("Problem statement only: this file has no official solution.");
  if (doc.parts > 1) {
    header.push(
      part < doc.parts
        ? `Part ${part} of ${doc.parts}. INCOMPLETE: call get_document again with part ${part + 1} for the rest.`
        : `Part ${part} of ${doc.parts} (last).`,
    );
  }
  const body = (pages.results as { page: number; body: string }[]).map((p) => `[page ${p.page}]\n${p.body}`);
  return `${header.join("\n")}\n\n${body.join("\n\n")}`;
}

// Words that carry no meaning in a search. Written without accents, like the terms they are compared to.
const STOP = new Set(
  ("a an and are de des du et en est for from how in is l la le les of on ou par pour que qui sur the to un une " +
    "what with avec dans comment quel quelle quels quelles d au aux").split(" "),
);

/** Turns free text into quoted prefix terms, so no input can be read as FTS syntax. */
export function terms(query: string) {
  const words = query.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const kept = [...new Set(words)].filter((word) => !STOP.has(word)).slice(0, 12);
  // "matrices" also finds "matrice", "reseaux" also finds "reseau".
  return kept.map((word) => (word.length > 4 ? `"${word.replace(/[sx]$/, "")}"*` : `"${word}"`));
}

type Hit = Doc & { page: number; part: number; snippet: string };

export async function search(db: D1Database, query: string, filters: Filters, limit: number) {
  const words = terms(query);
  if (!words.length) return NOTHING.words;
  const { sql, values } = where(filters);
  // The best pages are chosen inside the index, and only those are joined. Joining first read about
  // 4,300 rows for a broad search instead of 150, and the free plan allows 5 million a day.
  // The "+" keeps the index in charge: without it, SQLite could run the search once per page.
  const inside = sql && ` AND +rowid IN (SELECT p.id FROM pages p JOIN documents d ON d.id = p.doc_id WHERE 1${sql})`;
  const run = async (match: string) =>
    (
      await db
        .prepare(
          `SELECT d.*, p.page, p.part, f.snippet
           FROM (SELECT rowid, rank, snippet(pages_fts, 1, '**', '**', ' ... ', 50) AS snippet FROM pages_fts
                 WHERE pages_fts MATCH ? AND rank MATCH 'bm25(3.0, 1.0)'${inside} ORDER BY rank LIMIT ?) f
           JOIN pages p ON p.id = f.rowid JOIN documents d ON d.id = p.doc_id ORDER BY f.rank`,
        )
        .bind(match, ...values, limit * 10) // extra rows, because pages of one document are limited below
        .all<Hit>()
    ).results;

  // Pages with every word first, then pages with some of them. At most two pages per document.
  const hits: Hit[] = [];
  const add = (found: Hit[]) => {
    for (const hit of found) {
      if (hits.length >= limit) return;
      const same = hits.filter((h) => h.id === hit.id);
      if (same.length < 2 && !same.some((h) => h.page === hit.page)) hits.push(hit);
    }
  };
  add(await run(words.join(" AND ")));
  if (hits.length < limit && words.length > 1) add(await run(words.join(" OR ")));
  if (!hits.length) return NOTHING.search;

  return hits
    .map((hit) => {
      const where = `page ${hit.page}${hit.parts > 1 ? `, part ${hit.part}` : ""}`;
      return `## ${hit.title}\n${hit.id} (${describe(hit)}), ${where}\n${hit.snippet}`;
    })
    .join("\n\n");
}
