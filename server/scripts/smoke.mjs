// Is the live server working? Checks what every app needs, without signing in.
//   node scripts/smoke.mjs            both live addresses, three tries
import { pathToFileURL } from "node:url";

export const ADDRESSES = ["https://estin-mcp.pages.dev", "https://estin-mcp.w-meftah.workers.dev"];

/** Returns what is wrong, or nothing. With a version, also checks that this version is the one that answers. */
export async function problems(base, version) {
  const get = (path, options) => fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(15000), ...options });
  const checks = {
    "website": async () => (await (await get("/")).text()).includes("https://estin-mcp.pages.dev/mcp"),
    "database and search": async () => {
      const health = await (await get("/health")).json();
      return health.ok && (!version || health.version === version);
    },
    "apps are asked to sign in": async () => {
      const response = await get("/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
      return response.status === 401 && response.headers.get("WWW-Authenticate")?.includes(`resource_metadata="${base}/`);
    },
    "sign-in details for apps": async () => (await (await get("/.well-known/oauth-authorization-server")).json()).issuer.startsWith(base),
    "pages of the server": async () => (await get("/token")).status === 200,
  };
  const results = await Promise.all(Object.entries(checks).map(async ([name, check]) => {
    try { return (await check()) ? null : `${base}: ${name}`; } catch (error) { return `${base}: ${name} (${error.message})`; }
  }));
  return results.filter(Boolean);
}

/** Tries again before saying that something is broken: one lost request is not an outage. */
export async function check(addresses, { version, tries = 3, pause = 20000 } = {}) {
  for (let i = 1; ; i++) {
    const wrong = (await Promise.all(addresses.map((base) => problems(base, version)))).flat();
    if (!wrong.length || i === tries) return wrong;
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const wrong = await check(ADDRESSES);
  console.log(wrong.length ? `Not working:\n${wrong.join("\n")}` : "Everything works.");
  process.exitCode = wrong.length ? 1 : 0;
}
