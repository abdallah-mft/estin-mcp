import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

export interface Env {
  DB: D1Database;
  USER_LIMIT: RateLimit;
  IP_LIMIT: RateLimit;
  REGISTER_LIMIT: RateLimit;
  FEEDBACK_LIMIT: RateLimit;
  /** The address of the current request: PUBLIC_URL from the configuration, or OTHER_URL. */
  PUBLIC_URL: string;
  /** A second address of the same server. Apps connected to either one keep working. */
  OTHER_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** Set only in local tests, to replace Google with a stand-in. */
  TEST_GOOGLE_URL?: string;
  OAUTH_PROVIDER: OAuthHelpers;
}

export type Props = { email: string };

export const SCOPE = "courses:read";
export const DOMAIN = "estin.dz";
