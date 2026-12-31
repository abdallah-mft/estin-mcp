import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { DOMAIN } from "./env";

export const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// The pages of the sign-in. The website itself is in public/, and shares these colors.
const STYLE = `
@font-face{font-family:"Darker Grotesque";src:url(/fonts/DarkerGrotesque.woff2) format("woff2");font-weight:300 900;font-display:swap}
:root{color-scheme:dark;--night:#0b090d;--coat:#1a151d;--line:#57485c;--text:#eadbd0;--violet:#a48bc9;--skin:#dcaf97}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;background:var(--night);color:var(--text);font:600 1.35rem/1.25 "Darker Grotesque",system-ui,sans-serif;display:grid;place-items:center;padding:1.25rem}
main{width:min(33rem,100%);background:var(--coat);border:2px solid var(--line);border-radius:5px 12px 5px 12px;padding:clamp(1.4rem,5vw,2.4rem);text-align:center}
.mark{display:block;width:3.4rem;margin:0 auto 1.1rem}
h1{font-size:clamp(1.8rem,1.5rem + 1.6vw,2.3rem);line-height:1.08;font-weight:900;margin:0 0 .8rem;text-wrap:balance;overflow-wrap:anywhere}
p{margin:0 0 1rem;text-wrap:pretty}
code,pre{font:500 .92rem/1.5 ui-monospace,Consolas,monospace}
pre,.box{background:var(--night);border-radius:3px 8px 3px 8px;padding:.8rem 1rem;margin:0 0 1rem;white-space:pre-wrap;overflow-wrap:anywhere}
pre{user-select:all;text-align:left}
button{min-height:50px;font:800 1.25rem/1.1 "Darker Grotesque",system-ui,sans-serif;padding:.3rem 1.4rem .45rem;border-radius:3px 8px 3px 8px;border:2px solid var(--line);background:transparent;color:var(--text);cursor:pointer}
button:hover{border-color:var(--violet)}button.main{background:var(--skin);border-color:var(--skin);color:var(--night)}button.main:hover{background:var(--text);border-color:var(--text)}
:focus-visible{outline:3px solid var(--violet);outline-offset:3px}
.row{display:flex;gap:.7rem;flex-wrap:wrap;justify-content:center}a{color:inherit;font-weight:700}
label{display:block;font-weight:700;margin:0 0 1rem;text-align:left}label small{font-size:1.1rem;font-weight:500}
input,select,textarea{display:block;width:100%;margin-top:.25rem;min-height:48px;padding:.4rem .8rem .5rem;font:600 1.3rem/1.3 "Darker Grotesque",system-ui,sans-serif;color:var(--text);background:var(--night);border:2px solid var(--line);border-radius:3px 8px 3px 8px}
textarea{min-height:9rem;resize:vertical}.trap{position:absolute;left:-99rem}`;

export function page(title: string, body: string, options: { status?: number; headers?: Headers } = {}) {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  // Not "no-referrer": browsers would then send "Origin: null" with our own forms, which are refused.
  headers.set("Referrer-Policy", "same-origin");
  headers.set("X-Content-Type-Options", "nosniff");
  // No form-action: browsers apply it to redirects too, and the sign-in ends at the student's app.
  headers.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "no-store");
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><link rel="icon" href="/icon.svg"><style>${STYLE}</style><main><a href="/" aria-label="ESTIN courses"><img class="mark" src="/icon.svg" alt=""></a>${body}</main></html>`,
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

export const disconnectStart = () =>
  page(
    "Disconnect",
    `<h1>Disconnect everything</h1>
<p>This ends the access of every app you connected with your @${DOMAIN} account, and cancels your token.</p>
<p>Sign in so we know it is you.</p>
<form method="post"><button class="main">Disconnect with Google</button></form>`,
  );

export const FEEDBACK_KINDS = {
  mistake: "A mistake in a course or exam",
  missing: "A missing document",
  files: "I have files to share",
  problem: "Something does not work",
  idea: "An idea",
};

export const feedback = () =>
  page(
    "Feedback",
    `<h1>Tell us</h1>
<form method="post"><label>What is it about?<select name="kind" required>${Object.entries(FEEDBACK_KINDS)
      .map(([value, label]) => `<option value="${value}">${label}</option>`)
      .join("")}</select></label>
<label>Course or document <small>(optional)</small><input name="about" maxlength="200"></label>
<label>Message<textarea name="message" required minlength="5" maxlength="2000"></textarea></label>
<label>How to reach you <small>(optional)</small><input name="contact" maxlength="100"></label>
<div class="trap" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
<button class="main">Send</button></form>`,
  );
