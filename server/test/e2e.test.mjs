// Runs the real Worker locally with a stand-in for Google, and connects with the official MCP client.
// Needs the local database: npx wrangler d1 migrations apply DB --local, then python ../scripts/sync.py --local
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const PORT = 8791, GOOGLE_PORT = 8792;
const BASE = `http://localhost:${PORT}`, GOOGLE = `http://localhost:${GOOGLE_PORT}`;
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
  const vars = { PUBLIC_URL: BASE, TEST_GOOGLE_URL: GOOGLE, GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" };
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
  async go(url, options = {}) {
    const response = await fetch(url, { redirect: "manual", ...options, headers: { Cookie: [...this.jar].map((c) => c.join("=")).join("; "), Origin: BASE, ...options.headers } });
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
async function connectApp() {
  const auth = oauthClient();
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { authProvider: auth });
  await assert.rejects(new Client({ name: "t", version: "1" }).connect(transport)); // 401, then discovery and registration
  assert.ok(auth.url, "the client did not reach the sign-in page");
  const done = await new Browser().signIn(auth.url);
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
  const p = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", "--command", command], { stdio: "ignore" });
  p.on("exit", (code) => (code ? reject(new Error(`sql failed: ${command}`)) : resolve()));
});
const raw = (token, body, headers = {}) => fetch(`${BASE}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token && { Authorization: `Bearer ${token}` }), ...headers }, body: JSON.stringify(body) });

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
