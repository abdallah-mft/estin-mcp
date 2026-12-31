"""Build public/index.html and icon.svg: python -I server/site/build.py

Run it after adding documents: the chart counts them from data/index.json.
All drawings are plain shapes that live here.
"""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "server" / "public"
URL = "https://estin-mcp.w-meftah.workers.dev/mcp"
PORTFOLIO = "https://abdallah-mft.github.io/Portfolio/"
ELEARN = "https://estin-elearn.w-meftah.workers.dev"

# One 100 x 100 tile per subject: name, background, drawing. The order is the order in the bubble.
TILES = {
    "cloud-computing": ("Cloud Computing", "orange", '<g class="cream"><circle cx="37" cy="55" r="17"/><circle cx="56" cy="44" r="21"/><circle cx="71" cy="58" r="14"/><rect x="37" y="52" width="34" height="20"/></g>'),
    "data-analysis": ("Data Analysis", "yellow", '<path class="s-purple" d="M18 80 82 22"/><g class="purple"><circle cx="30" cy="54" r="6"/><circle cx="42" cy="70" r="6"/><circle cx="50" cy="36" r="6"/><circle cx="63" cy="55" r="6"/><circle cx="70" cy="20" r="6"/><circle cx="82" cy="42" r="6"/></g>'),
    "data-science": ("Data Science", "green", '<path class="cream" d="M12 78C36 78 34 22 50 22S64 78 88 78Z"/>'),
    "problem-complexity": ("Problem Complexity", "pink", '<path class="s-ink" d="M50 24 28 50 18 77M28 50 40 77M50 24 72 50 60 77M72 50 82 77"/><g class="ink"><circle cx="50" cy="24" r="9"/><circle cx="28" cy="50" r="8"/><circle cx="72" cy="50" r="8"/><circle cx="18" cy="77" r="7"/><circle cx="40" cy="77" r="7"/><circle cx="60" cy="77" r="7"/><circle cx="82" cy="77" r="7"/></g>'),
    "project-management": ("Project Management", "cream", '<rect class="purple" x="16" y="22" width="36" height="13" rx="3"/><rect class="orange" x="34" y="44" width="34" height="13" rx="3"/><rect class="green" x="54" y="66" width="30" height="13" rx="3"/>'),
    "advanced-databases": ("Advanced Databases", "pink", '<g class="purple"><path d="M24 30v42c0 7 12 12 26 12s26-5 26-12V30Z"/></g><ellipse class="yellow" cx="50" cy="30" rx="26" ry="11"/><path class="s-pink" d="M24 48c0 7 12 12 26 12s26-5 26-12M24 65c0 7 12 12 26 12s26-5 26-12"/>'),
    "software-engineering": ("Software Engineering", "orange", '<path class="s-ink" d="M50 42v16M29 68V58h42v10"/><g class="ink"><rect x="34" y="18" width="32" height="25" rx="3"/><rect x="14" y="65" width="30" height="20" rx="3"/><rect x="56" y="65" width="30" height="20" rx="3"/></g>'),
    "technical-english": ("Technical English", "green", '<path class="yellow" d="M20 54V38c0-10 7-16 17-16v9c-5 0-8 3-8 8h9v15ZM55 54V38c0-10 7-16 17-16v9c-5 0-8 3-8 8h9v15Z"/><rect class="yellow" x="20" y="67" width="53" height="9" rx="2"/>'),
}


def tile(subject: str, attributes: str = "") -> str:
    _, color, art = TILES[subject]
    return f'<g {attributes}><rect class="{color}" width="100" height="100" rx="12"/>{art}</g>'


def small(subject: str) -> str:
    return f'<svg class="tile" viewBox="0 0 100 100" aria-hidden="true">{tile(subject)}</svg>'


# The mascot is the AI: a speech bubble that holds the courses.
BODY = "M90 20H430a70 70 0 0 1 70 70V356a70 70 0 0 1-70 70H226L118 512V426H90a70 70 0 0 1-70-70V90A70 70 0 0 1 90 20Z"
EYES = ('<g class="open"><circle class="cream" cx="196" cy="106" r="42"/><circle class="cream" cx="324" cy="106" r="42"/>'
        '<g class="pupils"><circle class="ink" cx="196" cy="120" r="20"/><circle class="ink" cx="324" cy="120" r="20"/></g></g>'
        '<path class="shut" d="M156 108q40 34 80 0M284 108q40 34 80 0"/>')


def bubble(extra: str = "") -> str:
    tiles = "".join(
        f'<g transform="translate({52 + (i % 4) * 106} {190 + (i // 4) * 106}) scale(.98)">{tile(s, f"""class="in-tile" style="--i:{i}" """)}</g>'
        for i, s in enumerate(TILES))
    return f'<svg class="bubble {extra}" viewBox="0 0 520 520" aria-hidden="true"><g class="hop"><path class="purple" d="{BODY}"/>{EYES}{tiles}</g></svg>'


# ---- chart: one shape per document ----
KINDS = {  # type: (one, many, drawing on a 24 x 24 grid)
    "lecture": ("lecture", "lectures", '<rect class="yellow" x="1" y="1" width="22" height="22" rx="3"/>'),
    "td": ("TD", "TDs", '<circle class="pink" cx="12" cy="12" r="11"/>'),
    "tp": ("TP", "TPs", '<path class="green" d="M1 1a22 22 0 0 1 22 22H1Z"/>'),
    "exam": ("exam", "exams", '<path class="orange" d="M12 1 24 23H0Z"/>'),
    "correction": ("correction", "corrections", '<path class="cream" d="M12 0 24 12 12 24 0 12Z"/>'),
    "other": ("other", "others", '<path class="cream" d="M1 18a11 11 0 0 1 22 0Z"/>'),
}


def shape(kind: str) -> str:
    return f'<svg viewBox="0 0 24 24" aria-hidden="true">{KINDS[kind][2]}</svg>'


def chart(documents) -> str:
    rows = []
    counts = {s: Counter(d["type"] if d["type"] in KINDS else "other" for d in documents if d["subject"] == s) for s in TILES}
    for subject, count in sorted(counts.items(), key=lambda row: -row[1].total()):
        said = ", ".join(f"{count[k]} {KINDS[k][count[k] > 1]}" for k in KINDS if count[k])
        shapes = "".join(shape(k) * count[k] for k in KINDS)
        rows.append(f'<li>{small(subject)}<h3>{TILES[subject][0]}</h3><p class="sr">{said}</p><span class="shapes" aria-hidden="true">{shapes}</span><b>{count.total()}</b></li>')
    total = sum(counts.values(), Counter())
    legend = "".join(f"<li>{shape(k)}{total[k]} {KINDS[k][total[k] > 1]}</li>" for k in KINDS if total[k])
    return f'<ul class="legend">{legend}</ul><ul class="chart">{"".join(rows)}</ul>'


# ---- what is covered ----
LANES = ("AI", "Cybersecurity", "IoT")  # specialities, from 2CS semester 2


def coverage(documents) -> str:
    ready = {(d["year"], d["semester"]) for d in documents}
    count = Counter(d["year"] for d in documents)

    def cell(kind: str, name: str, year: int, done: bool) -> str:
        state = f"{count[year]} documents" if done else "Not yet"
        return f'<li class="{kind}{" ready" if done else ""}"><b>{name}</b><span>{state}</span></li>'

    cells = [cell("whole", name, year, any(y == year for y, _ in ready)) for year, name in ((1, "1CP"), (2, "2CP"), (3, "1CS"))]
    cells.append(cell("whole", "2CS<br>semester 1", 4, (4, 1) in ready))
    # Row by row on wide screens, year by year for screen readers and phones.
    cells += [cell(f"lane c{column} r{row}", f"{name}<br>{lane}", 0, False)
              for column, name in ((5, "2CS semester 2"), (6, "3CS")) for row, lane in enumerate(LANES, 1)]
    return f'<ul class="map">{"".join(cells)}</ul>'


# ---- animated demo (demo.js plays it) ----
BAR = '<div class="bar"><i></i><i></i><i></i><span>{}</span></div>'
CHECK = '<svg class="check" viewBox="0 0 48 48"><path pathLength="1" d="M9 26 20 37 40 12"/></svg>'
SOURCE = '<p class="source">{}</p>'

TREE = ('<svg viewBox="0 0 420 200"><g class="lv"><rect class="purple" x="10" y="8" width="400" height="40" rx="6"/></g>'
        '<g class="lv"><rect class="pink" x="10" y="56" width="196" height="40" rx="6"/><rect class="pink" x="214" y="56" width="196" height="40" rx="6"/></g>'
        '<g class="lv">' + "".join(f'<rect class="orange" x="{10 + i * 102}" y="104" width="94" height="40" rx="6"/>' for i in range(4)) + '</g>'
        '<g class="lv">' + "".join(f'<rect class="green" x="{10 + i * 51}" y="152" width="43" height="40" rx="6"/>' for i in range(8)) + '</g></svg>')


def paper(color: str, title: str, body: str, extra: str) -> str:
    return (f'<svg class="paper {extra}" viewBox="0 0 230 290"><rect class="{color}" width="230" height="290" rx="12"/>'
            f'<text x="20" y="42">{title}</text>{body}</svg>')


LINES = "".join(f'<rect class="ink" opacity=".22" x="20" y="{y}" width="{w}" height="9" rx="4"/>' for y, w in ((64, 190), (82, 160), (100, 176), (202, 190), (220, 140), (238, 170)))
GANTT = '<rect class="purple" x="20" y="124" width="74" height="16" rx="4"/><rect class="orange" x="64" y="146" width="84" height="16" rx="4"/><rect class="green" x="128" y="168" width="82" height="16" rx="4"/>'
MARKS = "".join(f'<path class="s-tick" pathLength="1" d="M22 {y}l10 11 19-24"/><rect class="ink" opacity=".4" x="66" y="{y - 6}" width="{w}" height="9" rx="4"/>' for y, w in ((84, 140), (132, 110), (180, 128), (228, 96)))
POINTS = ((52, 168), (84, 126), (104, 158), (136, 112), (160, 128), (190, 82), (214, 104), (246, 62), (268, 80), (300, 34))
SCATTER = ('<svg viewBox="0 0 350 210"><path class="axes" d="M24 8V188H342"/><path class="main-axis" pathLength="1" d="M36 178 322 24"/>'
           + "".join(f'<circle class="pt" style="--i:{i}" cx="{x}" cy="{y}" r="9"/>' for i, (x, y) in enumerate(POINTS)) + '</svg>')

STEPS = (("Copy", "Copy the server address."), ("Add", "Add it as a connector in your AI app."),
         ("Sign in", "Sign in with your @estin.dz account."), ("Ask", "Ask about any course, TD, TP or exam."))
NAV = "".join(f'<button type="button">{name}</button>' for name, _ in STEPS)
PLAIN = "".join(f"<li>{text}</li>" for _, text in STEPS)

DEMO = f"""<ol class="plain">{PLAIN}</ol>
    <div id="demo" class="demo" role="group" aria-label="Animated demo" hidden>
      <div class="demo-top">
        <div class="steps-nav">{NAV}</div>
        <div class="controls">
          <button type="button" class="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="bars-icon" d="M5 3h5v18H5ZM14 3h5v18h-5Z"/><path class="play-icon" d="M6 2 21 12 6 22Z"/></svg><span>Pause</span></button>
          <button type="button" class="sound" aria-pressed="false"><svg viewBox="0 0 30 24" aria-hidden="true"><path d="M2 8h6l7-6v20l-7-6H2Z"/><path class="waves" d="M19 8q3 4 0 8M23 4q7 8 0 16"/><path class="mute" d="M20 8l8 8M28 8l-8 8"/></svg><span>Sound off</span></button>
        </div>
      </div>
      <div class="stage" data-tone="yellow" aria-hidden="true">
        <div class="side"><p class="say">Copy one address.</p><div class="bot-box">{bubble()}</div></div>
        <div class="screen">
          <div class="pane p-copy"><p class="big-address">{URL.removeprefix("https://").replace("/mcp", "<wbr>/mcp")}</p><span class="btn do-copy">Copy the address</span></div>
          <div class="pane p-app win">{BAR.format("Your AI app")}<div class="in">
            <h3>Add a connector</h3>
            <div class="field"><span>Name</span><p class="f-name"><code>ESTIN courses</code></p></div>
            <div class="field"><span>Server address</span><p class="f-url"><code>{URL.replace("workers.dev", "<wbr>workers.dev")}</code></p></div>
            <span class="btn do-add">Add</span></div></div>
          <div class="pane p-web win">{BAR.format("Your browser")}<div class="in">
            <div class="view v-consent"><h3>Connect to ESTIN courses?</h3><p>It can read the course material. It cannot change anything.</p><span class="btn do-continue">Continue with Google</span></div>
            <div class="view v-account"><h3>Choose an account</h3><div class="account do-account"><i>S</i><span>Your school account<em>you@estin.dz</em></span></div></div>
            <div class="view v-done">{CHECK}<h3>Connected</h3></div></div></div>
          <div class="pane p-ask">
            <div class="asks"><span data-answer="sort">Explain the complexity of merge sort</span><span data-answer="exam">Give me last year's project management exam</span><span data-answer="pca">Check my PCA exercise</span></div>
            <div class="results">
              <div class="result sort"><div class="art">{TREE}</div><div><h3>n work per level, log n levels</h3><p class="formula">T(n) = 2T(n/2) + n, so &Theta;(n log n)</p>{SOURCE.format("Problem Complexity, chapter 2, page 11")}</div></div>
              <div class="result exam"><div class="papers">{paper("cream", "Examen", LINES + GANTT, "one")}{paper("yellow", "Correction", MARKS, "two")}</div><div><h3>The exam, with the professor's marking</h3>{SOURCE.format("Project Management, 2025-2026")}</div></div>
              <div class="result pca"><div class="art">{SCATTER}</div><div><h3>Your first axis is right</h3>{SOURCE.format("Data Analysis, TD 7 and its correction")}</div></div>
            </div></div>
        </div>
        <svg class="hint" viewBox="0 0 40 48"><path d="M5 3 36 27 21 29 29 44 21 47 14 32 4 42Z"/></svg>
      </div>
      <p class="fine">Demo with sample answers.</p>
    </div>"""


def head(title: str, description: str = "") -> str:
    meta = f'<meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}">' if description else ""
    return (f'<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>{meta}'
            '<meta name="theme-color" content="#F58CC2"><link rel="icon" href="/icon.svg"><link rel="preload" href="/fonts/Anybody.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css"></head>\n')


def main():
    documents = json.loads((ROOT / "data" / "index.json").read_text(encoding="utf-8"))
    unknown = {d["subject"] for d in documents} - set(TILES)
    if unknown:
        raise SystemExit(f"Add a tile in TILES for: {', '.join(sorted(unknown))}")
    command = f"claude mcp add --transport http estin {URL}"
    page = head("ESTIN courses, inside your AI", "Connect Claude, ChatGPT or your coding agent to ESTIN lectures, TDs, TPs, past exams and corrections.") + f"""<body>
<header class="hero"><div class="wrap">
  <div class="pitch">
    <h1>ESTIN courses, inside your AI</h1>
    <p class="lead">Claude, ChatGPT or your coding agent can read our lectures, TDs, TPs and past exams, and answer the way our professors teach.</p>
    <div class="address" data-copy-box><p id="address">{URL}</p><button class="btn" type="button" data-copy="address">Copy the address</button></div>
    <p class="status" role="status">Then <a href="#connect">add it to your app</a>. Free, with your @estin.dz account.</p>
  </div>
  {bubble("hero-bubble")}
</div></header>
<main>
<section class="how wrap"><h2>Copy, add, sign in, ask</h2>
    {DEMO}
</section>
<section class="inside"><div class="wrap"><h2>2CS semester 1 is ready</h2><p>The other years and the specialities are not covered yet. <a href="/feedback">Have files to share?</a></p>
{coverage(documents)}
<h3 class="count">{len(documents)} documents, one shape each</h3>
{chart(documents)}</div></section>
<section class="connect wrap" id="connect"><h2>Connect your app</h2>
  <div class="apps">
    <article class="orange"><h3>Claude</h3><p>Web, desktop and phone. Works on the Free plan.</p><ol><li>On the web, open <a href="https://claude.ai/customize/connectors">Connectors</a>, then Add, then Add custom connector.</li><li>Paste the address and click Continue.</li><li>Connect, and sign in with your school account.</li></ol></article>
    <article class="green"><h3>ChatGPT</h3><p>On the web.</p><ol><li>Open <a href="https://chatgpt.com/plugins">Plugins</a>, click the plus button, then Add custom MCP server.</li><li>Enter a name, paste the address as the Server URL, and choose OAuth.</li><li>Create it as a plugin, install it, and sign in.</li><li>In a chat, type @ and pick it.</li></ol></article>
    <article class="yellow" data-copy-box><h3>Claude Code</h3><p>Run this in a terminal, then type <code>/mcp</code> to sign in.</p><pre id="command">{command}</pre><button class="btn" type="button" data-copy="command">Copy the command</button></article>
    <article class="pink"><h3>Cursor, VS Code, OpenCode and others</h3><p>Add a remote (HTTP) MCP server with the address above. The sign-in page opens by itself.</p><p>If your app cannot open it, <a href="/token">create a token</a>.</p></article>
  </div>
</section>
<section class="facts" id="security"><div class="wrap"><h2>Security</h2><dl>
  <div><dt>Only ESTIN students</dt><dd>Google confirms your @estin.dz account. The server never sees your password.</dd></div>
  <div><dt>It can only read courses</dt><dd>It cannot change anything, and it gets no access to your email, Drive or Elearn.</dd></div>
  <div><dt>Your questions are not kept</dt><dd>The server keeps your school address with your connection, to manage access.</dd></div>
  <div><dt>Leave when you want</dt><dd><a href="/disconnect">Disconnect every app</a> and cancel your token.</dd></div>
</dl></div></section>
<section class="tell"><div class="wrap"><div><h2>Something wrong or missing?</h2><p>An AI can be wrong, and so can a course. Tell us, so we can fix it.</p></div><a class="btn" href="/feedback">Send feedback</a></div></section>
</main>
<footer><div class="wrap"><a href="{PORTFOLIO}">Portfolio</a><a href="{ELEARN}">estin-elearn</a><a href="/feedback">Feedback</a><a href="/token">Access token</a><a href="/disconnect">Disconnect</a></div></footer>
<script src="/copy.js" defer></script><script src="/demo.js" defer></script>
</body></html>
"""
    (OUT / "index.html").write_text(page, encoding="utf-8", newline="\n")
    (OUT / "icon.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 520"><path fill="#5636C2" d="{BODY}"/><g fill="#F7F0E1"><circle cx="180" cy="200" r="66"/><circle cx="340" cy="200" r="66"/></g>'
        '<g fill="#25115C"><circle cx="180" cy="216" r="32"/><circle cx="340" cy="216" r="32"/></g><path fill="#FFDD45" d="M90 310H200V390H90Z"/><path fill="#F58CC2" d="M205 310H315V390H205Z"/><path fill="#F58F3C" d="M320 310H430V390H320Z"/></svg>\n',
        encoding="utf-8", newline="\n")
    print(f"Built {OUT / 'index.html'} with {len(documents)} documents")


main()
