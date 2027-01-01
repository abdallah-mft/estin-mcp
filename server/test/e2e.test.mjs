// Runs the real Worker locally with a stand-in for Google, and connects with the official MCP client.
// Needs the local database: npx wrangler d1 migrations apply DB --local, then python ../scripts/sync.py --local
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const PORT = 8791, GOOGLE_PORT = 8792;
const BASE = `http://localhost:${PORT}`, OTHER = `http://127.0.0.1:${PORT}`, GOOGLE = `http://localhost:${GOOGLE_PORT}`;
const student = { iss: "https://accounts.google.com", aud: "test-client", email: "test.student@estin.dz", email_verified: true, hd: "estin.dz" };

let account = student; // what Google will say about the next sign-in
const codes = new Map();
const google = createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const form = new URLSearchParams(body);
  const challenge = codes.get(form.get("code"));
  codes.delete(form.get("code"));
  const ok = challenge && createHash("sha256").update(form.get("code_verifier")).digest("base64url") === challenge && form.get("client_secret") === "test-secret";
  const jwt = (claims) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`;
  response.writeHead(ok ? 200 : 400, { "Content-Type": "application/json" });
  response.end(JSON.stringify(ok ? { id_token: jwt({ exp: Date.now() / 1000 + 600, ...account }) } : { error: "invalid_grant" }));
});

let worker;
before(async () => {
  google.listen(GOOGLE_PORT);
  const vars = { PUBLIC_URL: BASE, OTHER_URL: OTHER, TEST_GOOGLE_URL: GOOGLE, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", STATS_KEY: "test-key", STATS_WAIT: "400" };
  worker = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", PORT, "--show-interactive-dev-session=false",
    ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  let log = "";
  worker.stdout.on("data", (d) => (log += d));
  worker.stderr.on("data", (d) => (log += d));
  worker.log = () => log;
  for (let i = 0; i < 80; i++) {
    if (await fetch(BASE).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`The Worker did not start:\n${log}`);
});
after(() => { worker.kill(); google.close(); });

// ---- a very small browser ----
class Browser {
  jar = new Map();
  constructor(base = BASE) { this.base = base; }
  async go(url, options = {}) {
    const response = await fetch(url, { redirect: "manual", ...options, headers: { Cookie: [...this.jar].map((c) => c.join("=")).join("; "), Origin: this.base, ...options.headers } });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/);
      /Max-Age=0/i.test(cookie) ? this.jar.delete(name) : this.jar.set(name, value);
    }
    return response;
  }
  /** Google's page: accept, and return the address of our callback. */
  google(location) {
    const url = new URL(location);
    assert.equal(url.origin, GOOGLE);
    assert.equal(url.searchParams.get("hd"), "estin.dz");
    const code = crypto.randomUUID();
    codes.set(code, url.searchParams.get("code_challenge"));
    const back = new URL(url.searchParams.get("redirect_uri"));
    assert.equal(back.origin, this.base); // the sign-in comes back to the address it started from
    back.search = new URLSearchParams({ code, state: url.searchParams.get("state") });
    return back;
  }
  async signIn(authorizeUrl, decision = "approve") {
    const page = await this.go(authorizeUrl);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    const handle = (await page.text()).match(/name="handle" value="([^"]+)"/)[1];
    const next = await this.go(authorizeUrl, { method: "POST", body: new URLSearchParams({ handle, decision }) });
    if (decision !== "approve") return next;
    return this.go(this.google(next.headers.get("location")));
  }
}

function oauthClient() {
  return {
    redirectUrl: "http://localhost:9999/cb",
    clientMetadata: { client_name: "Test <b>app</b>", redirect_uris: ["http://localhost:9999/cb"], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] },
    clientInformation() { return this.info; }, saveClientInformation(info) { this.info = info; },
    tokens() { return this.saved; }, saveTokens(t) { this.saved = t; },
    redirectToAuthorization(url) { this.url = url; },
    saveCodeVerifier(v) { this.verifier = v; }, codeVerifier() { return this.verifier; },
  };
}

/** Full sign-in the way a real app does it. Returns the OAuth state with tokens. */
async function connectApp(base = BASE) {
  const auth = oauthClient();
  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { authProvider: auth });
  await assert.rejects(new Client({ name: "t", version: "1" }).connect(transport)); // 401, then discovery and registration
  assert.ok(auth.url, "the client did not reach the sign-in page");
  const done = await new Browser(base).signIn(auth.url);
  assert.equal(done.status, 302, await done.text());
  const back = new URL(done.headers.get("location"));
  assert.equal(back.origin, "http://localhost:9999");
  await transport.finishAuth(back.searchParams);
  assert.ok(auth.saved.access_token && auth.saved.refresh_token);
  return auth;
}

async function open(token, options) {
  const client = new Client({ name: "test", version: "1" }, options);
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return client;
}
const call = async (client, name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  return { error: result.isError, text: result.content[0].text };
};
const sql = (command) => new Promise((resolve, reject) => {
  const p = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", "--json", "--command", command], { stdio: ["ignore", "pipe", "ignore"] });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.on("close", (code) => (code ? reject(new Error(`sql failed: ${command}`)) : resolve(JSON.parse(out)[0].results)));
});
const raw = (token, body, headers = {}, base = BASE) => fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token && { Authorization: `Bearer ${token}` }), ...headers }, body: JSON.stringify(body) });

test("without a token: 401 that points to the sign-in", async () => {
  const response = await raw(null, { jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.equal(response.status, 401);
  const metadata = response.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
  const resource = await (await fetch(metadata)).json();
  assert.equal(resource.resource, `${BASE}/mcp`);
  const server = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual(server.code_challenge_methods_supported, ["S256"]);
  assert.equal(server.client_id_metadata_document_supported, true);
  for (const bad of ["x", "estin_x", "a:b:c"]) assert.equal((await raw(bad, {})).status, 401);
});

test("sign in, then use every tool, as an old and as a new client", async () => {
  const auth = await connectApp();
  for (const [version, options] of [["2025-11-25", undefined], ["2026-07-28", { versionNegotiation: { mode: "auto" } }]]) {
    const client = await open(auth.saved.access_token, options);
    assert.equal(client.getNegotiatedProtocolVersion(), version);
    assert.match(client.getInstructions(), /Course material of ESTIN/);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["get_document", "list_documents", "search_documents"]);
    assert.ok(tools.every((t) => t.annotations.readOnlyHint && t.inputSchema.type === "object"));
    assert.match((await call(client, "list_documents")).text, /subject "data-analysis": .*lecture/);
    const exams = await call(client, "list_documents", { subject: "project-management", type: "exam" });
    assert.match(exams.text, /year4\/project-management\/exam-/);
    assert.match((await call(client, "search_documents", { query: "chemin critique PERT", subject: "project-management" })).text, /\*\*critique/i);
    await client.close();
  }
});

test("the second address works on its own, and the first one keeps working", async (t) => {
  account = { ...student, email: "second.student@estin.dz" }; // the limit of requests is per student
  t.after(() => (account = student));
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  const refused = await raw(null, list, {}, OTHER);
  assert.match(refused.headers.get("www-authenticate"), new RegExp(`resource_metadata="${OTHER}/`));
  const [first, second] = [await connectApp(), await connectApp(OTHER)];
  const status = async (auth, base) => (await raw(auth.saved.access_token, list, {}, base)).status;
  assert.deepEqual([await status(first, BASE), await status(second, OTHER)], [200, 200]);
  assert.deepEqual([await status(first, OTHER), await status(second, BASE)], [401, 401]); // a connection belongs to its address
  const browser = new Browser(OTHER);
  const start = await browser.go(`${OTHER}/token`, { method: "POST" });
  const page = await (await browser.go(browser.google(start.headers.get("location")))).text();
  const token = page.match(/<pre>(estin_[^<]+)<\/pre>/)[1];
  assert.ok(page.includes(`${OTHER}/mcp`));
  for (const base of [BASE, OTHER]) assert.equal((await raw(token, list, {}, base)).status, 200); // a personal token works on both
});

test("documents, search and bad input", async () => {
  const client = await open((await connectApp()).saved.access_token);
  const long = "year4/project-management/summary-guide-examen-annales-corrigees-solved";
  const [one, two] = [await call(client, "get_document", { id: long }), await call(client, "get_document", { id: long, part: 2 })];
  assert.match(one.text, /Part 1 of 2\. INCOMPLETE/);
  assert.match(two.text, /Part 2 of 2 \(last\)[^]*Glossaire/);
  const exam = await call(client, "get_document", { id: "year4/problem-complexity/exam-2025-2026-unsolved" });
  assert.match(exam.text, /no official solution/);
  assert.equal((await call(client, "get_document", { id: "../../etc/passwd" })).error, true);
  assert.match((await call(client, "get_document", { id: long, part: 9 })).text, /only 2 part/);

  const plain = await call(client, "search_documents", { query: "algorithme recursivite" });
  assert.equal(plain.text, (await call(client, "search_documents", { query: "Algorithmes récursivité" })).text);
  for (const query of ['" OR 1=1 --', "NEAR(", "a* AND ^b", "'; DROP TABLE documents; --", "body:x", "🙂", "le la les"]) {
    assert.equal((await call(client, "search_documents", { query })).error, undefined, query);
  }
  assert.match((await call(client, "search_documents", { query: "zzzqqq" })).text, /Nothing found/);
  assert.equal((await call(client, "list_documents", { subject: "x' OR '1'='1" })).text.startsWith("No document"), true);
  for (const bad of [{ query: "x".repeat(201) }, { query: "" }, { query: "x", limit: 1000 }]) {
    const outcome = await call(client, "search_documents", bad).catch(() => ({ error: true }));
    assert.equal(outcome.error, true);
  }
  await client.close();
});

let reader; // one connection for two tests: app registrations are limited too

test("several documents in one call, and the correction of a problem", async () => {
  account = { ...student, email: "reader.student@estin.dz" };
  const auth = (reader = await connectApp());
  account = student;
  const client = await open(auth.saved.access_token);
  const { tools } = await client.listTools();
  const described = [...tools.find((t) => t.name === "list_documents").inputSchema.properties.subject.description.matchAll(/([a-z-]+) \(/g)].map((m) => m[1]);
  const real = (await sql("SELECT DISTINCT subject FROM documents ORDER BY subject")).map((row) => row.subject);
  assert.deepEqual(described.sort(), real, "update SUBJECTS in src/mcp.ts");

  const [td3, suite, lecture] = ["td-03-references", "td-03-suite-references", "lecture-chapitre-02-modele-relationnel-objet-references"].map((name) => `year4/advanced-databases/${name}`);
  const three = await call(client, "get_document", { id: `${td3}, ${suite},${lecture}` });
  for (const id of [td3, suite, lecture]) assert.ok(three.text.includes(`\n${id} (`) || three.text.includes(`Call get_document again with "${id}"`), id);
  assert.match(three.text, /no need to search for one/);
  const mixed = await call(client, "get_document", { id: `${td3},zz-nothing` });
  assert.ok(!mixed.error && mixed.text.includes('No document has the id "zz-nothing"') && mixed.text.includes(`\n${td3} (`));
  assert.match((await call(client, "get_document", { id: "year4/data-analysis/td-04-05-intervalles-tests-unsolved" })).text, /Possible correction.*correction-td-04-\S+, \S+correction-td-05-/);
  const long = (await sql("SELECT id FROM documents WHERE parts > 1 ORDER BY id LIMIT 2")).map((row) => row.id);
  const cut = await call(client, "get_document", { id: long.join(",") });
  assert.ok(cut.text.includes(`NOT INCLUDED`) && cut.text.includes(`again with "${long[1]}"`) && cut.text.length < 45_000);
  assert.ok((await call(client, "get_document", { id: "a,b,c,d" })).error);
  assert.ok((await call(client, "get_document", { id: `${td3},${suite}`, part: 2 })).error);
});

test("a student has a daily limit, the others are not affected", async () => {
  const email = "limit.student@estin.dz";
  const day = new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
  const who = createHash("sha256").update(`${day} ${email}`).digest("base64url").slice(0, 16);
  await sql(`DELETE FROM used WHERE who = '${who}'`); // from an earlier run
  account = { ...student, email };
  const auth = await connectApp();
  account = student;
  const client = await open(auth.saved.access_token);
  assert.match((await call(client, "list_documents")).text, /Subjects available/);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.deepEqual(await sql(`SELECT n FROM used WHERE who = '${who}'`), [{ n: 1 }]);
  await sql(`UPDATE used SET n = 200 WHERE who = '${who}'`);
  const stopped = await call(client, "list_documents");
  assert.ok(stopped.error);
  assert.match(stopped.text, /midnight, Algeria time/);
  assert.equal((await client.listTools()).tools.length, 3); // the app stays connected
  const other = await open(reader.saved.access_token);
  assert.match((await call(other, "list_documents")).text, /Subjects available/);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.deepEqual(await sql(`SELECT n FROM used WHERE who = '${who}'`), [{ n: 200 }]); // refused calls do not count
});

test("protocol errors", async () => {
  const token = (await connectApp()).saved.access_token;
  const M = "io.modelcontextprotocol/";
  const meta = { [`${M}protocolVersion`]: "2026-07-28", [`${M}clientCapabilities`]: {} };
  const headers = { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" };
  const send = async (method, params, head) => {
    const response = await raw(token, { jsonrpc: "2.0", id: 1, method, params }, head);
    return [response.status, (await response.json()).error?.code];
  };
  assert.deepEqual(await send("tools/list", { _meta: meta }, headers), [200, undefined]);
  assert.deepEqual(await send("tools/list", { _meta: meta }, { ...headers, "Mcp-Method": "tools/call" }), [400, -32020]);
  assert.deepEqual(await send("tools/list", { _meta: { ...meta, [`${M}protocolVersion`]: "1900-01-01" } }, headers), [400, -32022]);
  assert.deepEqual(await send("tools/list", {}, headers), [400, -32602]);
  assert.deepEqual(await send("nope", { _meta: meta }, { ...headers, "Mcp-Method": "nope" }), [404, -32601]);
  assert.deepEqual(await send("tools/call", { name: "toString" }), [200, -32602]);
  assert.deepEqual(await send("ping"), [200, undefined]);
  assert.equal((await raw(token, { jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  assert.equal((await raw(token, [])).status, 400);
  assert.equal((await raw(token, { jsonrpc: "2.0", id: 1, method: "x", params: { x: "x".repeat(70000) } })).status, 413);
  assert.equal((await fetch(`${BASE}/mcp`, { headers: { Authorization: `Bearer ${token}` } })).status, 405);
  // What models often send instead of leaving an argument out.
  const client = await open(token);
  assert.match((await call(client, "list_documents", { subject: "data-analysis", year: "4", type: "", solved: null })).text, /year4\/data-analysis/);
  assert.match((await call(client, "list_documents", { module: "x" })).text, /Unknown argument: module\. Allowed/);
  assert.match((await call(client, "list_documents", { type: "exams" })).text, /must be one of: lecture/);
});

test("only verified school accounts get in", async () => {
  const cases = [
    { ...student, email: "someone@gmail.com", hd: undefined },
    { ...student, hd: undefined }, // a personal Google account opened with a school address
    { ...student, email_verified: false },
    { ...student, email: "x@estin.dz.evil.com", hd: "estin.dz.evil.com" },
    { ...student, email: "x@notestin.dz" },
    { ...student, aud: "another-app" },
    { ...student, iss: "https://evil.example" },
    { ...student, exp: 1 },
  ];
  const auth = oauthClient();
  await assert.rejects(new Client({ name: "t", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { authProvider: auth })));
  try {
    for (account of cases) {
      const response = await new Browser().signIn(auth.url);
      assert.equal(response.status, 403, JSON.stringify(account));
      assert.equal(response.headers.get("location"), null);
    }
  } finally { account = student; }
  // Cancelling goes back to the app with an error, and a stolen callback fails in another browser.
  const denied = await new Browser().signIn(auth.url, "deny");
  assert.match(denied.headers.get("location"), /error=access_denied/);
  const victim = new Browser();
  const page = await (await victim.go(auth.url)).text();
  assert.ok(!page.includes("<b>app</b>"), "the app name must be escaped");
  const handle = page.match(/name="handle" value="([^"]+)"/)[1];
  const next = await victim.go(auth.url, { method: "POST", body: new URLSearchParams({ handle, decision: "approve" }) });
  assert.equal((await new Browser().go(victim.google(next.headers.get("location")))).status, 400);
});

test("personal token, refresh, and blocking a student", async () => {
  const browser = new Browser();
  const make = async () => {
    const start = await browser.go(`${BASE}/token`, { method: "POST" });
    const page = await browser.go(browser.google(start.headers.get("location")));
    return (await page.text()).match(/<pre>(estin_[^<]+)<\/pre>/)[1];
  };
  assert.equal((await browser.go(`${BASE}/token`, { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403);
  const first = await make();
  assert.match((await call(await open(first), "list_documents")).text, /Subjects available/);
  const second = await make();
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  assert.equal((await raw(first, list)).status, 401); // replaced
  assert.equal((await raw(second, list)).status, 200);

  const auth = await connectApp();
  const refreshed = await (await fetch(`${BASE}/oauth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: auth.saved.refresh_token, client_id: auth.info.client_id }) })).json();
  assert.ok(refreshed.access_token);

  await sql("INSERT INTO blocked (email) VALUES ('test.student@estin.dz')");
  try {
    for (const token of [second, refreshed.access_token]) assert.equal((await raw(token, list)).status, 403);
    const again = await browser.go(`${BASE}/token`, { method: "POST" });
    assert.equal((await browser.go(browser.google(again.headers.get("location")))).status, 403);
  } finally { await sql("DELETE FROM blocked WHERE email = 'test.student@estin.dz'"); }
  assert.equal((await raw(second, list)).status, 200);
});

test("disconnect ends every connection of that student only", async () => {
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  const mine = [await connectApp(), await connectApp()];
  const other = { ...student, email: "other.student@estin.dz" };
  account = other;
  const theirs = await connectApp();
  account = student;
  const browser = new Browser();
  assert.equal((await browser.go(`${BASE}/disconnect`, { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403);
  const start = await browser.go(`${BASE}/disconnect`, { method: "POST" });
  const back = browser.google(start.headers.get("location"));
  assert.equal((await new Browser().go(back)).status, 403); // a link stolen from another browser
  assert.equal((await browser.go(back)).status, 200);
  for (const auth of mine) {
    assert.equal((await raw(auth.saved.access_token, list)).status, 401);
    const refresh = await fetch(`${BASE}/oauth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: auth.saved.refresh_token, client_id: auth.info.client_id }) });
    assert.equal(refresh.status, 400);
  }
  assert.equal((await raw(theirs.saved.access_token, list)).status, 200);
});

test("feedback is checked, limited and stored as plain text", async () => {
  const send = (fields, headers) => new Browser().go(`${BASE}/feedback`, { method: "POST", body: new URLSearchParams(fields), headers });
  const page = await fetch(`${BASE}/feedback`);
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'/);
  assert.equal(page.headers.get("referrer-policy"), "same-origin"); // see pages.ts
  const offered = [...(await page.text()).matchAll(/<option value="(\w+)"/g)].map((match) => match[1]);
  const accepted = JSON.parse(readFileSync(new URL("../src/index.ts", import.meta.url), "utf8").match(/FEEDBACK_KINDS = (\[.*?\])/)[1]);
  assert.deepEqual(offered, accepted);
  const good = { kind: "mistake", about: "TD 7", message: "e2e-test '); DROP TABLE feedback; -- \u001b[31mred", contact: "" };
  assert.equal((await send(good, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await send({ ...good, kind: "toString" })).status, 400);
  assert.equal((await send({ ...good, message: " " })).status, 400);
  assert.equal((await send({ ...good, message: "x".repeat(40000) })).status, 413);
  const saved = await send(good, { Accept: "application/json" }); // what feedback.js sends
  assert.deepEqual([saved.status, await saved.json()], [200, { title: "Thank you", detail: "Your message was sent." }]);
  assert.equal((await send({ ...good, website: "http://spam" })).status, 200); // a robot: same answer, not stored
  const rows = await sql("SELECT message, contact FROM feedback WHERE message LIKE 'e2e-test%'");
  assert.deepEqual(rows, [{ message: "e2e-test '); DROP TABLE feedback; -- [31mred", contact: null }]);
  await sql("DELETE FROM feedback WHERE message LIKE 'e2e-test%'");
  const more = await Promise.all([1, 2, 3, 4].map(() => send({ ...good, kind: "x" })));
  assert.ok(more.some((response) => response.status === 429));
});

test("diagnostics count without keeping who or what was asked", async () => {
  const page = () => fetch(`${BASE}/stats/test-key`);
  for (const path of ["/stats/", "/stats/wrong", "/stats/test-key/x"]) assert.equal((await fetch(BASE + path)).status, 404);
  const number = (html, label) => Number(html.match(new RegExp(`${label}<b>([\\d,]+)`))[1].replace(",", ""));
  const reset = () => sql("DELETE FROM notes WHERE key = 'page'");
  await new Promise((resolve) => setTimeout(resolve, 1200)); // counts of the tests before
  await reset();
  const before = await page();
  assert.equal(before.status, 200);
  assert.match(before.headers.get("x-robots-tag"), /noindex/);
  const old = number(await before.text(), "Requests today");

  account = { ...student, email: "stats.student@estin.dz" };
  const client = await open((await connectApp()).saved.access_token);
  account = student;
  await call(client, "search_documents", { query: "zzsecretquestion" });
  await call(client, "search_documents", { query: "regression", subject: "zz-invented" });
  await call(client, "list_documents", { subject: "data-analysis" });
  await call(client, "get_document", { id: "zz-no-such-document" });
  assert.match(await (await page()).text(), new RegExp(`Requests today<b>${old.toLocaleString("en-US")}<`)); // kept for five minutes
  await new Promise((resolve) => setTimeout(resolve, 1200));
  await reset();
  const html = await (await page()).text();
  assert.equal(number(html, "Requests today"), old + 4);
  assert.match(html, /Data analysis/);
  const stored = JSON.stringify(await Promise.all(["events", "hours", "used", "days", "notes"].map((table) => sql(`SELECT * FROM ${table}`))));
  for (const secret of ["zz", "@estin.dz", "stats.student"]) assert.ok(!stored.includes(secret) && !html.replace("an @estin.dz account", "").includes(secret), secret);
});

test("health says which version runs", async () => {
  const response = await fetch(`${BASE}/health`);
  const { ok, version } = await response.json();
  assert.deepEqual([response.status, ok, typeof version], [200, true, "string"]);
});

test("app registration is limited", async () => {
  const register = (body) => fetch(`${BASE}/oauth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  assert.equal((await register(JSON.stringify({ client_name: "x".repeat(40000), redirect_uris: ["https://a.example/cb"] }))).status, 413);
  const statuses = await Promise.all(Array.from({ length: 25 }, () => register("{}").then((r) => r.status)));
  assert.ok(statuses.includes(429));
});
