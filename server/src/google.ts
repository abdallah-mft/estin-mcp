import { DOMAIN, type Env } from "./env";

const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export const sha256 = async (value: string) =>
  base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

const callback = (env: Env) => `${env.PUBLIC_URL}/callback`;

/** A sign-in that must be refused, with a message the student can read. */
export class Refused extends Error {}
/** Google confirmed the account, but it is not from the school. */
export class WrongAccount extends Refused {}

export async function signInUrl(env: Env, state: string, verifier: string) {
  if (!env.GOOGLE_CLIENT_ID) throw new Refused("Sign-in is not set up yet. Come back soon.");
  const url = new URL(env.TEST_GOOGLE_URL ? `${env.TEST_GOOGLE_URL}/auth` : "https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: callback(env),
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: "S256",
    hd: DOMAIN, // only a hint for Google's page: the real check is in verifiedEmail
    prompt: "select_account",
  }).toString();
  return url.toString();
}

/** Exchanges Google's code and returns the address, only if it is a verified school account. */
export async function verifiedEmail(env: Env, code: string, verifier: string) {
  const response = await fetch(env.TEST_GOOGLE_URL ? `${env.TEST_GOOGLE_URL}/token` : "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callback(env),
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
    }),
  });
  if (!response.ok) {
    console.error("Google token endpoint answered", response.status);
    throw new Refused("Google did not confirm the sign-in. Please try again.");
  }
  // The token comes straight from Google over HTTPS, so its signature needs no separate check
  // (OpenID Connect Core 3.1.3.7, point 6).
  const { id_token } = await response.json<{ id_token: string }>();
  const claims = decode(id_token);
  const email = String(claims.email ?? "").toLowerCase();
  const fromGoogle = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!fromGoogle || claims.aud !== env.GOOGLE_CLIENT_ID || !(Number(claims.exp) * 1000 > Date.now())) {
    throw new Refused("Google's answer was not valid. Please try again.");
  }
  // "hd" is set by Google only for accounts managed by the school.
  if (claims.email_verified !== true || claims.hd !== DOMAIN || !email.endsWith(`@${DOMAIN}`)) {
    throw new WrongAccount(`Only @${DOMAIN} accounts can sign in. Start again and choose your school account.`);
  }
  return email;
}

function decode(jwt: string): Record<string, unknown> {
  const payload = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))));
}
