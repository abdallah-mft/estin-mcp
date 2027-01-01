# Guide

How to run, change and maintain estin-mcp.

Course files are not in this repository. `raw/` holds the sources and `data/` the cleaned output. Both stay on the maintainer's machine: back them up.

## Add or change documents

1. Add the cleaned Markdown under `data/` ([rules](CLEANING.md)).
2. `python -I scripts/check.py` checks everything and rebuilds `data/index.json`.
3. `python -I scripts/sync.py` sends only what is new, changed or removed. `--dry-run` only shows it. A big change goes in small files, so students can keep working. If it stops halfway, run it again.
4. `npm run site` then `npm run deploy` in `server/` updates the numbers on the website.

When a new year or semester is added, also update "Covered now" and `SUBJECTS` in `server/src/mcp.ts`. Answers are kept in memory for 10 minutes, so a changed document can show its old text for that long. The specialities will need a new column in the database.

First drafts from PDFs: `uv run --no-project --with pymupdf4llm==0.0.27 --with python-pptx python -I scripts/draft.py`

## Server

A Cloudflare Worker (free plan) with one D1 database, in `server/`.

The relay (`server/relay/`) stands in front of the Worker, which also answers at `https://estin-mcp.w-meftah.workers.dev/mcp`. A connection made with one address works only with that address, so keep both online.

| File | Role |
|---|---|
| `src/index.ts` | Routes, OAuth, sign-in, personal tokens |
| `src/google.ts` | Google sign-in and the `@estin.dz` check |
| `src/mcp.ts` | MCP protocol and the three tools |
| `src/courses.ts` | Listing, reading and keyword search |
| `src/stats.ts`, `src/stats-page.ts` | Counts and the diagnostics page |
| `scripts/` | Safe deploy and live check |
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
npm run deploy    # see below
npm run live      # is the live server working?
```

### Update without breaking it

`npm run deploy` runs the types and tests, applies new migrations, puts the new version online and checks it at both addresses. If the server does not work, it puts the old version back. It prints the command to go back later. Students stay connected, because sign-ins are in the database.

- **Migrations only add.** The old version must still work with the new database, because it keeps running during a deploy and comes back after a failed one. To remove a column, first deploy code that does not use it.
- **Keep both addresses and the three tool names.** Apps that are already connected use them.
- `.github/workflows/watch.yml` checks the live server every two hours, and GitHub sends an email when it does not work. GitHub pauses it after 60 days without a commit: turn it on again in the Actions tab.

### Diagnostics

A page with the state of the server, the number of students, and what is used. It is at `/stats/<key>`, and anyone with the link can see it. To set or change the key:

```sh
npx wrangler secret put STATS_KEY
```

It only counts. A count names a document or subject only when it exists, so nothing a student typed is kept. To count students and apply the daily limit, the server keeps a hash of the address and its number of calls for one day. At night it becomes a number and is deleted. Counts are kept for 90 days.

To also see how much of the free plan the whole account uses, create a Cloudflare API token with only the permission Account, Account Analytics, Read. Then run `npx wrangler secret put CF_ANALYTICS_TOKEN`, and `npx wrangler secret put CF_ACCOUNT_ID` with the account id.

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

60 requests a minute and 200 tool calls a day per student (`DAILY` in `server/src/stats.ts`). At the daily limit, the AI is told to stop and to tell the student when it works again. Per network address and minute: 300 on the sign-in pages, 20 app registrations, 5 feedback messages (300 a day in total). Queries are cut at 200 characters and 10 results. Free plan: 100,000 requests a day, 10 ms of CPU each, 500 MB of database, and a day 5 million rows read and 100,000 written. Counts are written together every 15 seconds to stay below that.

One tool call uses about 2 requests, because apps also send protocol messages. So the free plan holds about 40,000 tool calls a day. Do not open a second Cloudflare account to get more: the [terms](https://www.cloudflare.com/terms/) forbid going around usage limits, and both accounts could be closed. The paid Workers plan is 5 dollars a month for 10 million requests.
