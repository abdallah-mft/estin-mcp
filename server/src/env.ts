import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

export interface Env {
  DB: D1Database;
  USER_LIMIT: RateLimit;
  IP_LIMIT: RateLimit;
  REGISTER_LIMIT: RateLimit;
  FEEDBACK_LIMIT: RateLimit;
  /** The address of the current request: PUBLIC_URL from the configuration, or OTHER_URL. */
  PUBLIC_URL: string;
  /** The Worker's own address, used before the relay existed. Apps connected to it keep working. */
  OTHER_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** The secret end of the diagnostics address, /stats/<key>. Without it, the page does not exist. */
  STATS_KEY?: string;
  /** Optional, for the "Free plan" part of the diagnostics: a token that can only read analytics. */
  CF_ANALYTICS_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  DATABASE_ID: string;
  VERSION: WorkerVersionMetadata;
  /** Only in tests: ms before counts are written. */
  STATS_WAIT?: string;
  /** Set only in local tests, to replace Google with a stand-in. */
  TEST_GOOGLE_URL?: string;
  OAUTH_PROVIDER: OAuthHelpers;
}

/** "app" is missing in connections made before it existed. */
export type Props = { email: string; app?: string };

export const SCOPE = "courses:read";
export const DOMAIN = "estin.dz";
