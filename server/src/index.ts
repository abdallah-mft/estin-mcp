import {
  AuthorizationError,
  CimdFetchError,
  OAuthProvider,
  authorizationErrorRedirect,
} from "@cloudflare/workers-oauth-provider";
import { type Env, type Props, SCOPE } from "./env";
import { Refused, WrongAccount, random, sha256, signInUrl, verifiedEmail } from "./google";
import { d1kv, deleteExpired } from "./kv";
import { type Called, handle } from "./mcp";
import * as pages from "./pages";
import { DAILY, appName, count, tidy, today, who } from "./stats";
import { statsPage } from "./stats-page";

const TOKEN_DAYS = 180;
const DAY = 86400;
const MAX_FORM = 32 * 1024;

const redirect = (location: string, headers = new Headers()) => {
  headers.set("Location", location);
  return new Response(null, { status: 302, headers });
};

const clientIp = (request: Request) => request.headers.get("CF-Connecting-IP") ?? "local";
const tooMany = () => new Response("Too many requests. Wait a minute.", { status: 429, headers: { "Retry-After": "60" } });

const isBlocked = async (db: D1Database, email: string) =>
  (await db.prepare("SELECT 1 FROM blocked WHERE email = ?").bind(email).first()) !== null;

/** Runs for /mcp, after the token has been checked. */
const api = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const { email, app } = (ctx as ExecutionContext & { props: Props }).props;
    if (!(await env.USER_LIMIT.limit({ key: email })).success) {
      return Response.json({ error: "Too many requests. Wait a minute." }, { status: 429, headers: { "Retry-After": "60" } });
    }
    // The block list is checked on every request, so blocking a student takes effect at once. It is read, with
    // the calls of today, while the answer is prepared. A blocked student never gets that answer.
    const day = today();
    const access = env.DB.prepare("SELECT EXISTS (SELECT 1 FROM blocked WHERE email = ?) AS blocked, (SELECT n FROM used WHERE day = ? AND who = ?) AS used")
      .bind(email, day, await who(email, day))
      .first<{ blocked: number; used: number | null }>();
    const over = access.then((found) => (found?.used ?? 0) >= DAILY, () => false);
    let called: Called | undefined;
    const [found, answer] = await Promise.all([access, handle(request, env.DB, (call) => (called = call), over)]);
    if (found?.blocked) return Response.json({ error: "This account was blocked." }, { status: 403 });
    if (called) {
      const agent = appName(request.headers.get("User-Agent") ?? "");
      ctx.waitUntil(count(env, { ...called, app: agent === "Other" ? (app ?? agent) : agent, email }));
    }
    return answer;
  },
};

async function authorize(request: Request, env: Env) {
  const oauth = env.OAUTH_PROVIDER;
  if (request.method === "GET") {
    const wanted = await oauth.parseAuthRequest(request);
    const details = await oauth.describeConsent(wanted);
    const { handle, headers } = await oauth.beginConsent(wanted);
    return pages.consent(details, handle, headers);
  }
  const form = await request.formData();
  const handle = String(form.get("handle"));
  if (form.get("decision") !== "approve") {
    return new Response(null, { status: 302, headers: (await oauth.denyConsent(request, handle)).headers });
  }
  const approved = await oauth.approveConsent(request, handle, { scope: [SCOPE] });
  const verifier = random();
  const { state, headers } = await oauth.beginUpstream(approved.request, { data: { verifier }, headers: approved.headers });
  return redirect(await signInUrl(env, state, verifier), headers);
}

/** The school account that signed in. Counts it, and the accounts that are not from the school. */
async function signedIn(env: Env, ctx: ExecutionContext, app: string, code: string, verifier: string) {
  const counted = (result: "ok" | "refused") => ctx.waitUntil(count(env, { kind: "sign-in", app, result }));
  try {
    const email = await verifiedEmail(env, code, verifier);
    counted("ok");
    return email;
  } catch (error) {
    if (error instanceof WrongAccount) counted("refused");
    throw error;
  }
}

async function callback(request: Request, env: Env, ctx: ExecutionContext) {
  const params = new URL(request.url).searchParams;
  const direct = DIRECT.find((page) => params.get("state")?.startsWith(`${page}.`));
  if (direct) return finishDirect(request, env, ctx, direct, params);

  const { request: original, data, headers } = await env.OAUTH_PROVIDER.finishUpstream<{ verifier: string }>(request);
  const code = params.get("code");
  if (!code) return redirect(authorizationErrorRedirect(original, "access_denied"), headers);

  const app = appName(`${original.clientId} ${original.redirectUri}`);
  const email = await signedIn(env, ctx, app, code, data.verifier);
  if (await isBlocked(env.DB, email)) throw new Refused("This account was blocked.");
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: original,
    userId: await sha256(email), // the user id is part of each token, so it is not the address itself
    metadata: {},
    scope: [SCOPE],
    props: { email, app } satisfies Props,
  });
  return redirect(redirectTo, headers);
}

// Pages where a student signs in here directly, without an app: the state starts with the page's name.
const DIRECT = ["token", "disconnect"] as const;
type Direct = (typeof DIRECT)[number];
const DIRECT_COOKIE = "__Host-estin-direct";

async function startDirect(request: Request, env: Env, page: Direct) {
  if (request.headers.get("Origin") !== env.PUBLIC_URL) return pages.message("Try again", "Open the page again and use its button.", 403);
  const state = `${page}.${random()}`;
  const verifier = random();
  const headers = new Headers({
    "Set-Cookie": `${DIRECT_COOKIE}=${state}~${verifier}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
  });
  return redirect(await signInUrl(env, state, verifier), headers);
}

async function finishDirect(request: Request, env: Env, ctx: ExecutionContext, page: Direct, params: URLSearchParams) {
  const cookie = request.headers.get("Cookie")?.match(new RegExp(`(?:^|; )${DIRECT_COOKIE}=([^;]+)`))?.[1] ?? "";
  const [state, verifier] = cookie.split("~");
  if (!verifier || state !== params.get("state")) throw new Refused("This page expired. Open it again.");
  const code = params.get("code");
  if (!code) throw new Refused("The sign-in was cancelled.");

  const email = await signedIn(env, ctx, "Website", code, verifier);
  const headers = new Headers({ "Set-Cookie": `${DIRECT_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
  if (page === "disconnect") {
    await disconnect(env, email);
    return pages.message("Disconnected", "No app can use your account here any more. You can connect again whenever you want.", 200, headers);
  }
  if (await isBlocked(env.DB, email)) throw new Refused("This account was blocked.");
  const token = `estin_${random()}`;
  await env.DB.prepare("INSERT OR REPLACE INTO tokens (hash, email, expires) VALUES (?, ?, ?)")
    .bind(await sha256(token), email, Math.floor(Date.now() / 1000) + TOKEN_DAYS * DAY)
    .run();
  return pages.tokenDone(token, env.PUBLIC_URL, headers);
}

/** Ends every app connection of a student, and their personal token. */
async function disconnect(env: Env, email: string) {
  await env.DB.prepare("DELETE FROM tokens WHERE email = ?").bind(email).run();
  const userId = await sha256(email);
  let cursor: string | undefined;
  do {
    const page = await env.OAUTH_PROVIDER.listUserGrants(userId, { cursor });
    for (const grant of page.items) await env.OAUTH_PROVIDER.revokeGrant(grant.id, userId);
    cursor = page.cursor;
  } while (cursor);
}

const FEEDBACK_PER_DAY = 300; // keeps a flood from filling the database

const FEEDBACK_KINDS = ["mistake", "missing", "files", "problem", "idea"]; // the form is in site/build.py

async function saveFeedback(request: Request, env: Env) {
  // The form asks for JSON and stays on its page. Without JavaScript, the browser opens the answer as a page.
  const answer = (title: string, detail: string, status: number) =>
    request.headers.get("Accept") === "application/json" ? Response.json({ title, detail }, { status }) : pages.message(title, detail, status);
  if (request.headers.get("Origin") !== env.PUBLIC_URL) return answer("Try again", "Open the page again and use its button.", 403);
  if (!(await env.FEEDBACK_LIMIT.limit({ key: clientIp(request) })).success) {
    return answer("Too many messages", "Wait a minute, then send it again.", 429);
  }
  const form = await request.formData();
  // Control characters are removed because the messages are read in a terminal.
  const field = (name: string, max: number) =>
    String(form.get(name) ?? "").replace(/[\p{Cc}\p{Cf}]/gu, (char) => (char === "\n" ? char : "")).trim().slice(0, max);
  const kind = field("kind", 20);
  const message = field("message", 2000);
  if (!FEEDBACK_KINDS.includes(kind) || message.length < 5) {
    return answer("Nothing was sent", "Choose a subject and write a few words.", 400);
  }
  // Hidden from people: only robots fill it. They get the same answer.
  if (!field("website", 10)) {
    const saved = await env.DB.prepare(
      "INSERT INTO feedback (kind, about, message, contact) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM feedback WHERE at > datetime('now', '-1 day')) < ?",
    ).bind(kind, field("about", 200) || null, message, field("contact", 100) || null, FEEDBACK_PER_DAY).run();
    if (!saved.meta.changes) return answer("Not sent", "We received too many messages today. Please try tomorrow.", 503);
  }
  return answer("Thank you", "Your message was sent.", 200);
}

/** For scripts/smoke.mjs: is this version running, and can it read and search the courses? */
async function health(env: Env) {
  const found = await env.DB.batch([
    env.DB.prepare("SELECT id FROM documents LIMIT 1"),
    env.DB.prepare("SELECT rowid FROM pages_fts WHERE pages_fts MATCH 'exercice' LIMIT 1"),
  ]).then((results) => results.every((result) => result.results.length), (error) => (console.error("health:", error), false));
  return Response.json({ ok: found, version: env.VERSION.id }, { status: found ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

const site = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const { pathname } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    try {
      if (route === "GET /authorize" || route === "POST /authorize") return await authorize(request, env);
      if (route === "GET /callback") return await callback(request, env, ctx);
      if (route === "GET /token") return pages.tokenStart();
      if (route === "POST /token") return await startDirect(request, env, "token");
      if (route === "GET /disconnect") return pages.disconnectStart();
      if (route === "POST /disconnect") return await startDirect(request, env, "disconnect");
      if (route === "GET /feedback") return redirect("/#feedback");
      if (route === "POST /feedback") return await saveFeedback(request, env);
      if (route === "GET /health") return await health(env);
      if (env.STATS_KEY && route === `GET /stats/${env.STATS_KEY}`) return await statsPage(env);
      return pages.message("Page not found", "The server address ends with /mcp.", 404);
    } catch (error) {
      if (error instanceof AuthorizationError && error.redirectTo) return redirect(error.redirectTo);
      if (error instanceof AuthorizationError) return pages.message("This sign-in cannot continue", `${error.description} Start again from your app.`, 400);
      if (error instanceof CimdFetchError) return pages.message("This app could not be verified", "Start again from your app in a moment.", 400);
      if (error instanceof Refused) return pages.message("Not signed in", error.message, 403);
      throw error;
    }
  },
};

/** Sign-in for one address of the server: each app connection belongs to the address it was made with. */
const createProvider = (base: string) => new OAuthProvider<Env>({
  apiRoute: "/mcp",
  apiHandler: api as never,
  defaultHandler: site as never,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  clientRegistrationEndpoint: "/oauth/register", // for apps that do not support client metadata documents yet
  clientIdMetadataDocumentEnabled: true,
  scopesSupported: [SCOPE],
  requiredScopes: [SCOPE],
  resourceMetadata: { resource: `${base}/mcp`, authorization_servers: [base], resource_name: "ESTIN materials" },
  accessTokenTTL: 8 * 3600,
  refreshTokenIdleTTL: 90 * DAY,
  resolveExternalToken: async ({ token, env }) => {
    if (!token.startsWith("estin_")) return null;
    const row = await (env as Env).DB.prepare("SELECT email FROM tokens WHERE hash = ? AND expires > ?")
      .bind(await sha256(token), Math.floor(Date.now() / 1000))
      .first<{ email: string }>();
    return row && { props: { email: row.email } satisfies Props, audience: `${base}/mcp` };
  },
});

const providers = new Map<string, OAuthProvider<Env>>();
function providerFor(base: string) {
  let provider = providers.get(base);
  if (!provider) providers.set(base, (provider = createProvider(base)));
  return provider;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const { pathname, origin } = new URL(request.url);
    const base = origin === env.OTHER_URL ? env.OTHER_URL : env.PUBLIC_URL;
    if (pathname !== "/mcp") {
      if (!(await env.IP_LIMIT.limit({ key: clientIp(request) })).success) return tooMany();
      // These pages take short forms only. Without a limit, large bodies could fill the database.
      if (request.method === "POST") {
        const tooLarge = Number(request.headers.get("Content-Length") ?? 0) > MAX_FORM;
        const body = tooLarge ? null : await request.arrayBuffer(); // some clients send no length
        if (!body || body.byteLength > MAX_FORM) return new Response("Request too large", { status: 413 });
        request = new Request(request, { body });
      }
      if (pathname === "/oauth/register" && !(await env.REGISTER_LIMIT.limit({ key: clientIp(request) })).success) return tooMany();
    }
    return providerFor(base).fetch(request, { ...env, PUBLIC_URL: base, OAUTH_KV: d1kv(env.DB) } as Env, ctx);
  },
  async scheduled(_event: ScheduledController, env: Env) {
    await Promise.all([deleteExpired(env.DB), tidy(env.DB)]);
  },
} satisfies ExportedHandler<Env>;
