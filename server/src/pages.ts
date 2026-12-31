import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { DOMAIN } from "./env";

export const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// The pages of the sign-in. The website itself is in public/, and shares these colors.
const STYLE = `
@font-face{font-family:Grenze;src:url(/fonts/Grenze.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{color-scheme:light;--ink:#17110d;--paper:#e8c394;--light:#f6e2c2}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;background:linear-gradient(#17110de0,#17110de0),url(/art/grain.webp) center/800px;color:var(--ink);font:500 1.3rem/1.35 Grenze,Georgia,serif;display:grid;place-items:center;padding:1.25rem}
main{width:min(33rem,100%);background:var(--paper);border:6px solid var(--ink);border-radius:7px 12px 6px 13px;padding:clamp(1.4rem,5vw,2.4rem)}
.mark{display:block;width:5.5rem;margin:-.4rem 0 .6rem -.4rem}
h1{font-size:clamp(2rem,1.6rem + 2vw,2.7rem);line-height:1.02;font-weight:900;margin:0 0 .8rem;text-wrap:balance;overflow-wrap:anywhere}
p{margin:0 0 1rem}
code,pre{font:500 .95rem/1.5 ui-monospace,Consolas,monospace}
pre,.box{background:var(--light);border-radius:5px 9px 4px 10px;padding:.8rem 1rem;margin:0 0 1rem;white-space:pre-wrap;overflow-wrap:anywhere}
pre{user-select:all}
button{min-height:52px;font:800 1.35rem/1.1 Grenze,Georgia,serif;padding:.4rem 1.4rem .55rem;border-radius:5px 9px 4px 10px;border:4px solid var(--ink);background:transparent;color:var(--ink);cursor:pointer}
button:hover{background:var(--light)}button.main{background:var(--ink);color:var(--paper)}button.main:hover{background:#45342a}
:focus-visible{outline:4px solid var(--ink);outline-offset:3px}
.row{display:flex;gap:.7rem;flex-wrap:wrap}a{color:inherit;font-weight:700}
label{display:block;font-weight:700;margin:0 0 1rem}label small{font-size:1.15rem;font-weight:500}
input,select,textarea{display:block;width:100%;margin-top:.25rem;min-height:48px;padding:.4rem .8rem .5rem;font:500 1.3rem/1.35 Grenze,Georgia,serif;color:var(--ink);background:var(--light);border:4px solid var(--ink);border-radius:5px 9px 4px 10px}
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
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><link rel="icon" href="/art/icon.png"><style>${STYLE}</style><main><a href="/" aria-label="ESTIN courses"><img class="mark" src="/art/icon.png" alt=""></a>${body}</main></html>`,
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
