/**
 * Counts what happens, for the diagnostics page. Only counts are kept: no question, name or address.
 * Counts wait a few seconds in memory and are written together, because the free plan allows 100,000 writes a day.
 */
import type { Env } from "./env";
import { sha256 } from "./google";

/** Tool calls a student can make in a day. One question takes about 2 to 5. Keeps one runaway AI from using the free plan of everybody. */
export const DAILY = 200;
const WAIT = 15_000; // ms. Longer means fewer writes, but a request can only go on for 30 seconds after its answer.
const KEEP_DAYS = 90;
const FRESH = 300; // seconds the calculated page is kept

/** Algeria is one hour ahead of UTC all year. */
const local = (time = Date.now()) => new Date(time + 3600_000).toISOString();
export const today = () => local().slice(0, 10);
const daysAgo = (n: number) => local(Date.now() - n * 86400_000).slice(0, 10);

// An app chooses its own name, so only known names are kept. The first match wins.
const APPS: [RegExp, string][] = [
  [/claude[-_ ]?code/i, "Claude Code"], [/claude|anthropic/i, "Claude"], [/codex/i, "Codex"], [/openai|chatgpt/i, "ChatGPT"],
  [/cursor/i, "Cursor"], [/opencode/i, "OpenCode"], [/antigravity/i, "Antigravity"], [/vscode|visual studio code/i, "VS Code"],
  [/gemini/i, "Gemini"], [/grok|x\.ai/i, "Grok"], [/mistral/i, "Mistral"], [/perplexity/i, "Perplexity"],
];
export const appName = (text: string) => APPS.find(([pattern]) => pattern.test(text))?.[1] ?? "Other";

/** A student on one day: a hash, so the address is not in the counts. */
export const who = async (email: string, day: string) => (await sha256(`${day} ${email}`)).slice(0, 16);

export type Result = "ok" | "empty" | "mistake" | "failed" | "refused" | "limit";
type Event = { kind: string; app: string; what?: string[]; result: Result; ms?: number; email?: string };

const ALSO = "read-also";
let events = new Map<string, number>();
let hours = new Map<string, { n: number; failed: number; ms: number; slowest: number }>();
let used = new Map<string, number>();
let writing = 0; // when the next write was planned

export async function count(env: Env, { kind, app, what = [], result, ms, email }: Event) {
  const db = env.DB;
  const wait = Number(env.STATS_WAIT ?? WAIT);
  const now = local();
  const add = (map: Map<string, number>, ...key: string[]) => map.set(JSON.stringify(key), (map.get(JSON.stringify(key)) ?? 0) + 1);
  const day = now.slice(0, 10);
  add(events, day, kind, app, what[0] ?? "", result);
  // One call can read several documents. The others count as documents, not as calls.
  for (const other of what.slice(1)) add(events, day, ALSO, app, other, result);
  if (ms !== undefined) {
    const hour = `${now.slice(0, 10)} ${now.slice(11, 13)}`;
    const sum = hours.get(hour) ?? { n: 0, failed: 0, ms: 0, slowest: 0 };
    hours.set(hour, { n: sum.n + 1, failed: sum.failed + Number(result === "failed"), ms: sum.ms + ms, slowest: Math.max(sum.slowest, ms) });
  }
  if (email && result !== "limit") add(used, day, await who(email, day));

  if (Date.now() - writing < wait * 3) return; // another request will write these too
  writing = Date.now();
  await new Promise((resolve) => setTimeout(resolve, wait));
  const batch = [
    ...[...events].map(([key, n]) =>
      db.prepare("INSERT INTO events VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n").bind(...JSON.parse(key), n)),
    ...[...hours].map(([hour, h]) =>
      db.prepare("INSERT INTO hours VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n, failed = failed + excluded.failed, ms = ms + excluded.ms, slowest = MAX(slowest, excluded.slowest)")
        .bind(hour, h.n, h.failed, h.ms, h.slowest)),
    ...[...used].map(([key, n]) => db.prepare("INSERT INTO used VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n").bind(...JSON.parse(key), n)),
  ];
  events = new Map();
  hours = new Map();
  used = new Map();
  writing = 0;
  await db.batch(batch).catch((error) => console.error("counts were not saved:", error));
}

/** Each night: yesterday's students become a number, and old counts go. */
export async function tidy(db: D1Database) {
  const day = today();
  await db.batch([
    db.prepare("INSERT OR REPLACE INTO days SELECT day, COUNT(*) FROM used WHERE day < ? GROUP BY day").bind(day),
    db.prepare("DELETE FROM used WHERE day < ?").bind(day),
    db.prepare("DELETE FROM events WHERE day < ?").bind(daysAgo(KEEP_DAYS)),
    db.prepare("DELETE FROM hours WHERE hour < ?").bind(daysAgo(KEEP_DAYS)),
    db.prepare("INSERT OR REPLACE INTO notes VALUES ('cleanup', ?, '')").bind(Math.floor(Date.now() / 1000)),
  ]);
}

// ---- reading ----

type Row = { name: string; n: number };
export type Stats = {
  at: number;
  since: string | null;
  days: { day: string; n: number; students: number }[]; // the last 30, oldest first
  byHour: number[]; // requests in each hour of the day, last 30 days
  today: { n: number; ms: number; slowest: number };
  apps: Row[];
  subjects: Row[];
  tools: Row[];
  documents: Row[];
  results: Record<string, number>; // searches of the last 30 days
  signIns: Record<string, number>;
  connected: number;
  most: number; // calls of the busiest student today
  limited: number; // calls refused by the daily limit, last 30 days
  feedback: number;
  library: { documents: number; found: number };
  failures: number; // last 24 hours
  cleanup: number | null;
  plan: Plan | null;
};

const GROUPS = ["days", "hours", "apps", "tools", "subjects", "documents", "results", "signIns", "limit"] as const;
type Sums = Record<(typeof GROUPS)[number], Record<string, number>>;

/** Adds up the counts from one day to another, the last one not included. */
async function addUp(db: D1Database, from: string, to: string): Promise<Sums> {
  const [events, hours] = await db.batch([
    db.prepare("SELECT e.*, d.subject, d.title FROM events e LEFT JOIN documents d ON d.id = e.what WHERE e.day >= ? AND e.day < ?").bind(from, to),
    db.prepare("SELECT substr(hour, 12) AS hour, SUM(n) AS n FROM hours WHERE hour >= ? AND hour < ? GROUP BY 1").bind(from, to),
  ]);
  const sums = Object.fromEntries(GROUPS.map((group) => [group, {}])) as Sums;
  const add = (group: keyof Sums, name: string, n: number) => (sums[group][name] = (sums[group][name] ?? 0) + n);
  for (const e of events.results as { day: string; kind: string; app: string; what: string; result: string; n: number; subject: string | null; title: string | null }[]) {
    if (e.kind === "sign-in") {
      add("signIns", e.result, e.n);
      continue;
    }
    if (e.kind !== ALSO) {
      add("days", e.day, e.n);
      add("apps", e.app, e.n);
      add("tools", e.kind, e.n);
    }
    if (e.result === "limit") add("limit", "calls", e.n);
    if (e.kind === "search_documents") add("results", e.result, e.n);
    if (e.title) add("documents", `${e.title} (${e.subject!.replace(/-/g, " ")})`, e.n);
    const subject = e.subject ?? (e.kind === "get_document" || e.kind === ALSO ? "" : e.what); // a removed document has no subject any more
    if (subject) add("subjects", subject, e.n);
  }
  for (const { hour, n } of hours.results as { hour: string; n: number }[]) add("hours", String(Number(hour)), n);
  return sums;
}

/** The 29 finished days never change, so they are added up once a day. Only today is read each time. */
async function lastMonth(db: D1Database): Promise<Sums> {
  const day = today();
  const saved = await db.prepare("SELECT value FROM notes WHERE key = 'past'").first<{ value: string }>();
  let past: { day: string; sums: Sums } | null = saved && JSON.parse(saved.value);
  if (past?.day !== day) {
    past = { day, sums: await addUp(db, daysAgo(29), day) };
    await db.prepare("INSERT OR REPLACE INTO notes VALUES ('past', ?, ?)").bind(Math.floor(Date.now() / 1000), JSON.stringify(past)).run();
  }
  const now = await addUp(db, day, daysAgo(-1));
  for (const group of GROUPS) {
    const sums = (past!.sums[group] ??= {}); // missing in a row written by an older version
    for (const [name, n] of Object.entries(now[group])) sums[name] = (sums[name] ?? 0) + n;
  }
  return past!.sums;
}

async function calculate(env: Env): Promise<Stats> {
  const db = env.DB;
  const day = today();
  const sums = await lastMonth(db);
  const [people, now, hours, connected, feedback, documents, found, cleanup, since] = (
    await db.batch<any>([
      db.prepare("SELECT day, students FROM days WHERE day >= ?").bind(daysAgo(29)),
      db.prepare("SELECT COUNT(*) AS n, MAX(n) AS most FROM used WHERE day = ?").bind(day),
      db.prepare("SELECT hour, n, failed, ms, slowest FROM hours WHERE hour >= ?").bind(daysAgo(1)),
      // The key of a connection is grant:<student>:<connection>.
      db.prepare("SELECT (SELECT COUNT(DISTINCT substr(key, 7, instr(substr(key, 7), ':') - 1)) FROM oauth_kv WHERE key >= 'grant:' AND key < 'grant;' AND (expires IS NULL OR expires > unixepoch())) AS n"),
      db.prepare("SELECT COUNT(*) AS n FROM feedback WHERE at > datetime('now', '-30 days')"),
      db.prepare("SELECT COUNT(*) AS n FROM documents"),
      db.prepare("SELECT COUNT(*) AS n FROM (SELECT rowid FROM pages_fts WHERE pages_fts MATCH 'exercice' LIMIT 5)"),
      db.prepare("SELECT at FROM notes WHERE key = 'cleanup'"),
      db.prepare("SELECT MIN(hour) AS hour FROM hours"),
    ])
  ).map((result) => result.results);

  const top = (group: keyof Sums, limit: number) => Object.entries(sums[group]).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, limit);
  const students = new Map<string, number>(people.map((row) => [row.day, row.students]));
  students.set(day, now[0].n);
  const yesterday = `${daysAgo(1)} ${local().slice(11, 13)}`;
  const todays = hours.filter((row) => row.hour.startsWith(day));
  const sum = (rows: any[], field: string) => rows.reduce((total, row) => total + row[field], 0);
  return {
    at: Date.now(),
    since: since[0].hour?.slice(0, 10) ?? null,
    days: Array.from({ length: 30 }, (_, i) => daysAgo(29 - i)).map((d) => ({ day: d, n: sums.days[d] ?? 0, students: students.get(d) ?? 0 })),
    byHour: Array.from({ length: 24 }, (_, hour) => sums.hours[hour] ?? 0),
    today: { n: sum(todays, "n"), ms: sum(todays, "ms"), slowest: Math.max(0, ...todays.map((row) => row.slowest)) },
    apps: top("apps", 8),
    subjects: top("subjects", 8),
    tools: top("tools", 3),
    documents: top("documents", 8),
    results: sums.results,
    signIns: sums.signIns,
    connected: connected[0].n,
    most: now[0].most ?? 0,
    limited: sums.limit.calls ?? 0,
    feedback: feedback[0].n,
    library: { documents: documents[0].n, found: found[0].n },
    failures: sum(hours.filter((row) => row.hour > yesterday), "failed"),
    cleanup: cleanup[0]?.at ?? null,
    plan: await plan(env).catch((error) => (console.error("Cloudflare usage:", error), null)),
  };
}

/** The numbers, calculated at most once every five minutes, and how long the database took to answer now. */
export async function stats(env: Env): Promise<{ stats: Stats; ms: number }> {
  const start = Date.now();
  const saved = await env.DB.prepare("SELECT at, value FROM notes WHERE key = 'page'").first<{ at: number; value: string }>();
  const ms = Date.now() - start;
  if (saved && start / 1000 - saved.at < FRESH) return { stats: JSON.parse(saved.value), ms };
  const fresh = await calculate(env);
  await env.DB.prepare("INSERT OR REPLACE INTO notes VALUES ('page', ?, ?)").bind(Math.floor(start / 1000), JSON.stringify(fresh)).run();
  return { stats: fresh, ms };
}

// ---- the free plan, shared by every website of the Cloudflare account ----

export type Plan = { requests: [number, number]; reads: [number, number]; writes: [number, number]; errors: number; cpu: number };

/** Used today (the plan counts in UTC): [this service, the other websites]. Needs a token that can only read analytics. */
async function plan(env: Env): Promise<Plan | null> {
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) return null;
  const day = new Date().toISOString().slice(0, 10);
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `query ($account: string, $day: Date, $start: Time) { viewer { accounts(filter: { accountTag: $account }) {
        workers: workersInvocationsAdaptive(limit: 200, filter: { datetime_geq: $start }) { sum { requests errors } quantiles { cpuTimeP99 } dimensions { scriptName } }
        d1: d1AnalyticsAdaptiveGroups(limit: 200, filter: { date_geq: $day }) { sum { rowsRead rowsWritten } dimensions { databaseId } }
      } } }`,
      variables: { account: env.CF_ACCOUNT_ID, day, start: `${day}T00:00:00Z` },
    }),
  });
  const { data, errors } = await response.json<{ data?: any; errors?: { message: string }[] | null }>();
  if (!data || errors?.length) throw new Error(errors?.[0]?.message ?? `status ${response.status}`);
  const { workers, d1 } = data.viewer.accounts[0];
  const split = (rows: any[], ours: (row: any) => boolean, field: string): [number, number] => {
    const total = (mine: boolean) => rows.filter((row) => ours(row) === mine).reduce((sum, row) => sum + row.sum[field], 0);
    return [total(true), total(false)];
  };
  const server = (row: any) => row.dimensions.scriptName === "estin-mcp";
  const database = (row: any) => row.dimensions.databaseId === env.DATABASE_ID;
  return {
    requests: split(workers, server, "requests"),
    reads: split(d1, database, "rowsRead"),
    writes: split(d1, database, "rowsWritten"),
    errors: split(workers, server, "errors")[0],
    cpu: Math.max(0, ...workers.filter(server).map((row: any) => row.quantiles.cpuTimeP99)) / 1000,
  };
}
