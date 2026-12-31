import {
  AuthorizationError,
  CimdFetchError,
  OAuthProvider,
  authorizationErrorRedirect,
} from "@cloudflare/workers-oauth-provider";
import { env as globalEnv } from "cloudflare:workers";
import { type Env, type Props, SCOPE } from "./env";
import { Refused, random, sha256, signInUrl, verifiedEmail } from "./google";
import { d1kv, deleteExpired } from "./kv";
import { handle } from "./mcp";
import * as pages from "./pages";

const URL_BASE = (globalEnv as unknown as Env).PUBLIC_URL;
const RESOURCE = `${URL_BASE}/mcp`;
const TOKEN_DAYS = 180;
const DAY = 86400;

const redirect = (location: string, headers = new Headers()) => {
  headers.set("Location", location);
  return new Response(null, { status: 302, headers });
};

const isBlocked = async (db: D1Database, email: string) =>
  (await db.prepare("SELECT 1 FROM blocked WHERE email = ?").bind(email).first()) !== null;

/** Runs for /mcp, after the token has been checked. */
const api = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const { email } = (ctx as ExecutionContext & { props: Props }).props;
    // Checked on every request, so blocking a student takes effect at once.
    if (await isBlocked(env.DB, email)) return Response.json({ error: "This account was blocked." }, { status: 403 });
    if (!(await env.USER_LIMIT.limit({ key: email })).success) {
      return Response.json({ error: "Too many requests. Wait a minute." }, { status: 429, headers: { "Retry-After": "60" } });
    }
    return handle(request, env.DB);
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

async function callback(request: Request, env: Env) {
  const params = new URL(request.url).searchParams;
  if (params.get("state")?.startsWith("token.")) return finishToken(request, env, params);

  const { request: original, data, headers } = await env.OAUTH_PROVIDER.finishUpstream<{ verifier: string }>(request);
  const code = params.get("code");
  if (!code) return redirect(authorizationErrorRedirect(original, "access_denied"), headers);

  const email = await verifiedEmail(env, code, data.verifier);
  if (await isBlocked(env.DB, email)) throw new Refused("This account was blocked.");
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: original,
    userId: await sha256(email), // the user id is part of each token, so it is not the address itself
    metadata: {},
    scope: [SCOPE],
    props: { email } satisfies Props,
  });
  return redirect(redirectTo, headers);
}

const TOKEN_COOKIE = "__Host-estin-token";

async function startToken(request: Request, env: Env) {
  if (request.headers.get("Origin") !== URL_BASE) return pages.message("Try again", "Open the token page and use its button.", 403);
  const state = `token.${random()}`;
  const verifier = random();
  const headers = new Headers({
    "Set-Cookie": `${TOKEN_COOKIE}=${state}~${verifier}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
  });
  return redirect(await signInUrl(env, state, verifier), headers);
}

async function finishToken(request: Request, env: Env, params: URLSearchParams) {
  const cookie = request.headers.get("Cookie")?.match(new RegExp(`(?:^|; )${TOKEN_COOKIE}=([^;]+)`))?.[1] ?? "";
  const [state, verifier] = cookie.split("~");
  if (!verifier || state !== params.get("state")) throw new Refused("This page expired. Open the token page again.");
  const code = params.get("code");
  if (!code) throw new Refused("The sign-in was cancelled.");

  const email = await verifiedEmail(env, code, verifier);
  if (await isBlocked(env.DB, email)) throw new Refused("This account was blocked.");
  const token = `estin_${random()}`;
  await env.DB.prepare("INSERT OR REPLACE INTO tokens (hash, email, expires) VALUES (?, ?, ?)")
    .bind(await sha256(token), email, Math.floor(Date.now() / 1000) + TOKEN_DAYS * DAY)
    .run();
  const headers = new Headers({ "Set-Cookie": `${TOKEN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
  return pages.tokenDone(token, URL_BASE, headers);
}

const site = {
  async fetch(request: Request, env: Env) {
    const { pathname } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    try {
      if (route === "GET /") return pages.home(URL_BASE);
      if (route === "GET /authorize" || route === "POST /authorize") return await authorize(request, env);
      if (route === "GET /callback") return await callback(request, env);
      if (route === "GET /token") return pages.tokenStart();
      if (route === "POST /token") return await startToken(request, env);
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

const provider = new OAuthProvider<Env>({
  apiRoute: "/mcp",
  apiHandler: api as never,
  defaultHandler: site as never,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  clientRegistrationEndpoint: "/oauth/register", // for apps that do not support client metadata documents yet
  clientIdMetadataDocumentEnabled: true,
  scopesSupported: [SCOPE],
  requiredScopes: [SCOPE],
  resourceMetadata: { resource: RESOURCE, authorization_servers: [URL_BASE], resource_name: "ESTIN courses" },
  accessTokenTTL: 8 * 3600,
  refreshTokenIdleTTL: 90 * DAY,
  resolveExternalToken: async ({ token, env }) => {
    if (!token.startsWith("estin_")) return null;
    const row = await (env as Env).DB.prepare("SELECT email FROM tokens WHERE hash = ? AND expires > ?")
      .bind(await sha256(token), Math.floor(Date.now() / 1000))
      .first<{ email: string }>();
    return row && { props: { email: row.email } satisfies Props, audience: RESOURCE };
  },
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const { pathname } = new URL(request.url);
    if (pathname !== "/mcp" && pathname !== "/") {
      const ip = request.headers.get("CF-Connecting-IP") ?? "local";
      if (!(await env.IP_LIMIT.limit({ key: ip })).success) {
        return new Response("Too many requests. Wait a minute.", { status: 429, headers: { "Retry-After": "60" } });
      }
    }
    return provider.fetch(request, { ...env, OAUTH_KV: d1kv(env.DB) } as Env, ctx);
  },
  async scheduled(_event: ScheduledController, env: Env) {
    await deleteExpired(env.DB);
  },
} satisfies ExportedHandler<Env>;
