<p align="center"><a href="https://estin-mcp.pages.dev"><img src="docs/images/banner.png" alt="ESTIN inside your AI. No more PDF uploads." width="100%"></a></p>

ESTIN lectures, TDs, TPs, past exams and corrections, inside Claude, ChatGPT and coding agents. 100% free, open source, read-only.

## Start here

1. Open **[estin-mcp.pages.dev](https://estin-mcp.pages.dev)** and copy the address.
2. Add it as a custom connector (MCP server) in your AI app. The website has the steps for each app.
3. Sign in with your `@estin.dz` Google account.

```
https://estin-mcp.pages.dev/mcp
```

| <img src="docs/images/copy.png" alt="Copy one address"> | <img src="docs/images/sign-in.png" alt="Choose your school account. It never sees your password."> |
|---|---|
| **Copy the address** | **Sign in with your school account** |

## Then just ask

> Solve BDDA TD 2, exercise 1.
>
> Donne-moi le dernier examen de conduite de projet avec le barème.
>
> Write me a mock exam for problem complexity.

| <img src="docs/images/exercise.png" alt="ChatGPT finds BDDA TD 2, exercise 1, and explains the answer"> | <img src="docs/images/exam.png" alt="The last project management exam, with the marking"> |
|---|---|
| **The exact exercise, explained** | **Past exams, with the professor's marking** |
| <img src="docs/images/mock-exam.png" alt="A mock exam written from the 2025 and 2026 exams"> | <img src="docs/images/documents.png" alt="120 documents: lectures, TDs, TPs, exams and corrections"> |
| **A mock exam in the same style** | **120 documents it can read** |

The pictures are simplified drawings of the real apps.

## What it covers

- **Now:** 2CS semester 1, up to date for 2026/2027. Advanced Databases, Cloud Computing, Data Analysis, Data Science, Problem Complexity, Project Management, Software Engineering and Technical English.
- **Not yet:** 1CP, 2CP, 1CS, and the AI, cybersecurity and IoT specialities (2CS semester 2 and 3CS). [Have files to share?](https://estin-mcp.pages.dev/#feedback)

## Works with

Claude, ChatGPT, Grok, Mistral, Perplexity, Claude Code, Codex, Cursor, VS Code, OpenCode and Antigravity, and other apps that accept remote MCP servers.

## How it works

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/map-dark.png"><img src="docs/images/map-light.png" alt="Your AI sends a search to the relay on Cloudflare Pages, which passes it to the server, a Cloudflare Worker. The server checks the key and reads the D1 database. Google is used only for the sign-in. Courses are prepared on our computer."></picture>

- **It can only read.** It gets no access to your email, Drive or Elearn.
- **It never sees your password.** Google confirms your `@estin.dz` account, then your app gets its own key. [Disconnect every app](https://estin-mcp.pages.dev/disconnect) when you want.
- **Your questions are not kept.** The server keeps your school address with your connection, to manage access. It also counts how often each app, module and document is used, without names. Your AI provider has its own rules.
- **An AI can be wrong.** Check important answers, and [tell us](https://estin-mcp.pages.dev/#feedback) about mistakes.

Setup, commands and maintenance are in the **[guide](docs/GUIDE.md)**.

Want your own Elearn files, deadlines and grades in your agent? See **[estin-elearn](https://github.com/abdallah-mft/estin-elearn-mcp)**.

---

Made by [Meftah Wassim Abdallah](https://abdallah-mft.github.io/Portfolio/). A student project, not an official ESTIN service. The code is under the [MIT license](LICENSE). Course documents belong to their authors and are not in this repository. Fonts are under the SIL Open Font License, and logos belong to their owners.
