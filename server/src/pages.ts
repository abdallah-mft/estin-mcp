import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { DOMAIN } from "./env";

export const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const STYLE = `
:root{color-scheme:light dark;--ink:#1d1a16;--paper:#fff8ee;--card:#fff;--accent:#e8590c;--on:#fff;--soft:#6b6258;--line:#e7dccb}
@media (prefers-color-scheme:dark){:root{--ink:#f6efe4;--paper:#1b1815;--card:#26221d;--accent:#ff8a3d;--on:#1b1815;--soft:#b5aa9b;--line:#3d362e}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.55 system-ui,sans-serif}
main{max-width:42rem;margin:0 auto;padding:3rem 1.25rem}
main.narrow{max-width:28rem;padding-top:12vh}
h1{font-size:2rem;line-height:1.15;margin:0 0 1rem;text-wrap:balance}
h2{font-size:1.2rem;margin:2.2rem 0 .5rem}
p,ol,ul{margin:0 0 1rem}ol,ul{padding-left:1.3rem}li{margin:.3rem 0}
.soft{color:var(--soft);font-size:.95rem}
code,pre{font:.92rem/1.5 ui-monospace,Consolas,monospace}
pre,.box{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:.8rem 1rem;overflow-x:auto;margin:0 0 1rem}
pre{user-select:all}
button{font:600 1rem system-ui,sans-serif;padding:.75rem 1.3rem;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}
button.main{background:var(--accent);border-color:var(--accent);color:var(--on)}
button:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.row{display:flex;gap:.7rem;flex-wrap:wrap}a{color:var(--accent)}`;

export function page(title: string, body: string, options: { status?: number; headers?: Headers; narrow?: boolean } = {}) {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");
  if (!headers.has("Content-Security-Policy")) headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "no-store");
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>${STYLE}</style><main${options.narrow === false ? "" : ' class="narrow"'}>${body}</main></html>`,
    { status: options.status ?? 200, headers },
  );
}

export const message = (title: string, detail: string, status: number, headers?: Headers) =>
  page(title, `<h1>${escape(title)}</h1><p>${escape(detail)}</p>`, { status, headers });

export function consent(details: ConsentDescription, handle: string, headers: Headers) {
  const name = escape(details.clientName);
  const publisher = details.clientDomain
    ? `Published by <strong>${escape(details.clientDomain)}</strong>.`
    : "This app registered itself, so its name is not verified.";
  const local = details.redirectIsLoopback
    ? "<p><strong>This sends access to an app on your own computer.</strong> Continue only if you just started this from it.</p>"
    : "";
  return page(
    `Connect ${details.clientName}`,
    `<h1>Connect ${name} to ESTIN courses?</h1>
<p>${publisher} Access goes to <strong>${escape(details.redirectHost)}</strong>.</p>${local}
<div class="box">It will be able to read lectures, exercises and past exams. It cannot change anything, and it gets no access to your email or Google account.</div>
<form method="post"><input type="hidden" name="handle" value="${escape(handle)}">
<div class="row"><button class="main" name="decision" value="approve">Continue with Google</button><button name="decision" value="deny">Cancel</button></div></form>
<p class="soft" style="margin-top:1.2rem">Use your @${DOMAIN} account.</p>`,
    { headers },
  );
}

export const tokenStart = () =>
  page(
    "Access token",
    `<h1>Token for agents without a browser</h1>
<p>Most apps do not need this: they open the sign-in page themselves. Use a token only when yours cannot.</p>
<p>Creating a new token cancels your previous one. It works for 180 days.</p>
<form method="post"><button class="main">Create a token with Google</button></form>`,
  );

export const tokenDone = (token: string, url: string, headers: Headers) =>
  page(
    "Your token",
    `<h1>Your token</h1><p>Copy it now. It is shown only once.</p><pre>${escape(token)}</pre>
<p>Server address:</p><pre>${escape(url)}/mcp</pre><p>Header to send:</p><pre>Authorization: Bearer ${escape(token)}</pre>
<p class="soft">Treat it like a password. If it leaks, create a new one: the old one stops working at once.</p>`,
    { headers },
  );

export const home = (url: string) =>
  page(
    "ESTIN courses for your AI",
    `<h1>ESTIN courses, inside your AI</h1>
<p>Connect once. Your AI can then read our lectures, exercises, past exams and corrections, and answer the way our professors teach.</p>
<p>Address to add:</p><pre>${escape(url)}/mcp</pre>
<h2>Claude (web, desktop, phone)</h2>
<ol><li>On the web, open <a href="https://claude.ai/customize/connectors">Connectors</a>, then Add, then Add custom connector.</li><li>Paste the address and click Continue.</li><li>Connect, and sign in with your @${DOMAIN} account.</li></ol>
<p class="soft">Works on the Free plan, which allows one custom connector.</p>
<h2>ChatGPT (web)</h2>
<ol><li>Open <a href="https://chatgpt.com/plugins">Plugins</a>, click the plus button, then Add custom MCP server.</li><li>Enter a name, paste the address as the Server URL, and choose OAuth.</li><li>Create it as a plugin, install it, and sign in with your @${DOMAIN} account.</li><li>In a chat, type <code>@</code> and pick it.</li></ol>
<h2>Claude Code</h2><pre>claude mcp add --transport http estin ${escape(url)}/mcp</pre><p>Then type <code>/mcp</code> to sign in.</p>
<h2>Cursor, VS Code, OpenCode and others</h2><p>Add a remote (HTTP) MCP server with the address above. If your app cannot open a sign-in page, <a href="/token">create a token</a>.</p>
<h2>Then ask</h2>
<ul><li>Explain chapter 2 of Problem Complexity with the professor's method.</li><li>Give me the 2025-2026 project management exam, then check my answers.</li><li>Which PERT exercises came up in past exams?</li></ul>
<p class="soft">Read-only. For ESTIN students: only @${DOMAIN} accounts can connect. We keep your school address with your connection so access can be managed, and nothing about your questions. Made by students, not an official ESTIN service.</p>`,
    { narrow: false, headers: new Headers({ "Cache-Control": "public, max-age=300" }) },
  );
