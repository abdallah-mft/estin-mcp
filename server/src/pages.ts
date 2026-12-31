import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { DOMAIN } from "./env";

export const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// The pages of the sign-in. The website itself is in public/, and shares these colors.
const STYLE = `
@font-face{font-family:Anybody;src:url(/fonts/Anybody.woff2) format("woff2");font-weight:100 900;font-stretch:50% 150%;font-display:swap}
@font-face{font-family:Hanken;src:url(/fonts/HankenGrotesk.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{color-scheme:light;--ink:#25115c;--purple:#5636c2;--pink:#f58cc2;--yellow:#ffdd45;--cream:#f7f0e1}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;background:var(--pink);color:var(--ink);font:500 1.08rem/1.5 Hanken,system-ui,sans-serif;display:grid;place-items:center;padding:1.25rem}
main{width:min(32rem,100%);background:var(--cream);border-radius:28px;padding:clamp(1.5rem,5vw,2.5rem)}
.mark{display:block;width:4.5rem;margin:0 0 1rem}
h1{font:900 clamp(1.8rem,1.4rem + 2vw,2.4rem)/1.02 Anybody,system-ui,sans-serif;font-stretch:90%;color:var(--purple);margin:0 0 1rem;text-wrap:balance;overflow-wrap:anywhere}
p{margin:0 0 1rem}.soft{font-size:1rem}
code,pre{font:500 .95rem/1.5 ui-monospace,Consolas,monospace}
pre,.box{background:var(--yellow);border-radius:14px;padding:.8rem 1rem;margin:0 0 1rem;white-space:pre-wrap;overflow-wrap:anywhere}
pre{user-select:all}
button{min-height:50px;font:800 1.1rem/1.1 Hanken,system-ui,sans-serif;padding:.6rem 1.4rem;border-radius:14px;border:0;background:transparent;color:var(--ink);cursor:pointer;box-shadow:inset 0 0 0 3px var(--ink)}
button.main{background:var(--purple);color:var(--cream);box-shadow:none}
button:hover{background:var(--yellow)}button.main:hover{background:var(--ink)}
:focus-visible{outline:4px solid var(--ink);outline-offset:3px}
.row{display:flex;gap:.7rem;flex-wrap:wrap}a{color:var(--purple);font-weight:700}
label{display:block;font-weight:700;margin:0 0 1rem}label small{font-size:1rem;font-weight:500}
input,select,textarea{display:block;width:100%;margin-top:.3rem;min-height:48px;padding:.6rem .8rem;font:500 1.08rem/1.4 Hanken,system-ui,sans-serif;color:var(--ink);background:#fff;border:3px solid var(--ink);border-radius:12px}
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
