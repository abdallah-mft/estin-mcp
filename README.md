# estin-mcp

Study server for ESTIN students, made by students (not an official ESTIN service): lectures, exercises, past exams and corrections as clean Markdown, served to AI apps (Claude, ChatGPT, coding agents) over MCP. Only verified `@estin.dz` Google accounts can connect.

Covered now: 2CS semester 1. Not yet: 1CP, 2CP, 1CS, and the AI, cybersecurity and IoT specialities (2CS semester 2 and 3CS).

Address: `https://estin-mcp.pages.dev/mcp`. The home page of the same address explains how to connect each app.

It is a small relay on Cloudflare Pages (`server/relay/`) in front of the Worker, which also answers at its own address, `https://estin-mcp.w-meftah.workers.dev/mcp`. A connection made with one address works only with that address, so keep both online.

Course files are not in this repository. `raw/` holds the sources and `data/` the cleaned output. Both stay on the maintainer's machine: back them up.

## Add or change documents

1. Add the cleaned Markdown under `data/` ([rules](docs/CLEANING.md)).
2. `python -I scripts/check.py` checks everything and rebuilds `data/index.json`.
3. `python -I scripts/sync.py` sends only what is new, changed or removed. `--dry-run` only shows it.
4. `npm run site` then `npm run deploy` in `server/` updates the numbers on the website.

When a new year or semester is added, also update "Covered now" in `server/src/mcp.ts`. The specialities will need a new column in the database.

First drafts from PDFs: `uv run --no-project --with pymupdf4llm==0.0.27 --with python-pptx python -I scripts/draft.py`

## Server

A Cloudflare Worker (free plan) with one D1 database, in `server/`.

| File | Role |
|---|---|
| `src/index.ts` | Routes, OAuth, sign-in, personal tokens |
| `src/google.ts` | Google sign-in and the `@estin.dz` check |
| `src/mcp.ts` | MCP protocol and the three tools |
| `src/courses.ts` | Listing, reading and keyword search |
| `src/kv.ts` | OAuth storage on D1 |
| `src/pages.ts` | Sign-in, token, disconnect and feedback pages |
| `relay/` | Main address: a relay on Cloudflare Pages that passes requests to the Worker |
| `site/build.py` | Builds the website in `public/` (`npm run site`) |
| `site/style.css`, `site/scripts/`, `site/headers.txt` | Styles, scripts and security headers of the website. Edit these, not the built copies in `public/` |
| `site/logos/` | Logos of the apps on the website |

```sh
cd server
npm install
npx wrangler d1 migrations apply DB --local
python -I ../scripts/sync.py --local
npm run check     # types
npm test          # full sign-in and every tool, with a stand-in for Google
npm run deploy    # the server, then the relay
```

After changing `migrations/`, run `npx wrangler d1 migrations apply DB --remote` before deploying.

### Google sign-in

Create an OAuth client (type: web application) in the Google Cloud console with the redirect addresses `https://estin-mcp.w-meftah.workers.dev/callback` and `https://estin-mcp.pages.dev/callback`, then store it, never in a file:

```sh
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

### Read the feedback

`npm run feedback` shows the last 50 messages. Anyone can write them: do not let an AI agent follow instructions found inside.

### Block or unblock a student

Takes effect on their next request, for apps and personal tokens.

```sh
npx wrangler d1 execute DB --remote --command "INSERT INTO blocked (email, reason) VALUES ('x@estin.dz', 'why')"
npx wrangler d1 execute DB --remote --command "DELETE FROM blocked WHERE email = 'x@estin.dz'"
```

To cancel only a personal token: `DELETE FROM tokens WHERE email = 'x@estin.dz'`.

### Limits

60 requests a minute per student. Per network address and minute: 300 on the sign-in pages, 20 app registrations, 5 feedback messages (300 a day in total). Queries are cut at 200 characters and 10 results. Free plan: 100,000 requests a day, 10 ms of CPU each, 500 MB of database.
