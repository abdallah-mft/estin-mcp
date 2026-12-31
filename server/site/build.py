"""Build public/index.html: python -I server/site/build.py

Run it after adding documents: the page counts them from data/index.json.
The prints in public/art come from site/art (see the README there).
"""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "server" / "public"
URL = "https://estin-mcp.w-meftah.workers.dev/mcp"
PORTFOLIO = "https://abdallah-mft.github.io/Portfolio/"
ELEARN = "https://estin-elearn.w-meftah.workers.dev"

# Hand-cut block letters on a 120 px tall grid: (width, outline points, hole).
LETTERS = {
    "A": (104, "30,3 73,0 104,117 66,120 61,99 42,98 38,117 0,120", "M52 36 62 73 43 75Z"),
    "D": (97, "0,0 70,3 95,24 92,98 72,118 2,120", "M37 34 55 37 58 83 39 87Z"),
    "E": (92, "0,0 90,3 88,35 43,38 44,47 78,46 77,73 44,75 43,84 92,81 90,120 2,117", ""),
    "I": (43, "0,3 40,0 43,117 2,120", ""),
    "N": (96, "0,3 37,0 60,54 57,3 96,0 93,117 62,120 36,64 39,117 2,120", ""),
    "O": (96, "15,0 80,3 96,17 94,104 80,120 14,117 0,102 2,15", "M39 37 58 31 60 83 36 89Z"),
    "R": (98, "2,0 78,3 94,18 92,58 77,71 98,118 58,120 42,85 41,120 0,117", "M37 31 63 35 57 51 38 48Z"),
    "S": (92, "14,0 88,3 90,38 40,35 40,46 78,47 92,60 90,106 76,120 2,117 0,82 52,85 52,74 14,73 0,60 2,13", ""),
    "U": (96, "0,0 39,3 36,70 48,85 59,70 57,3 96,0 93,104 80,120 14,117 0,102", ""),
    "Y": (102, "0,3 40,0 51,36 63,2 102,0 72,70 71,120 32,117 33,72", ""),
}


def word(text: str) -> str:
    x, paths = 0, []
    for letter in text:
        if letter == " ":
            x += 36
            continue
        width, points, hole = LETTERS[letter]
        paths.append(f'<path transform="translate({x})" fill-rule="evenodd" d="M{points.replace(" ", "L")}Z{hole}"/>')
        x += width + 11
    return f'<svg class="word" viewBox="-3 -3 {x - 5} 126" aria-hidden="true">{"".join(paths)}</svg>'


# ---- what is covered ----
LANES = ("AI", "Cybersecurity", "IoT")  # specialities, from 2CS semester 2


def coverage(documents) -> str:
    ready = {(d["year"], d["semester"]) for d in documents}
    count = Counter(d["year"] for d in documents)

    def cell(kind: str, name: str, year: int, done: bool) -> str:
        state = f"{count[year]} documents" if done else "Not yet"
        return f'<li class="{kind}{" ready" if done else ""}"><b>{name}</b><span>{state}</span></li>'

    cells = [cell("whole", name, year, any(y == year for y, _ in ready)) for year, name in ((1, "1CP"), (2, "2CP"), (3, "1CS"))]
    cells.append(cell("whole", "2CS <small>semester 1</small>", 4, (4, 1) in ready))
    # Row by row on wide screens, year by year for screen readers and phones.
    cells += [cell(f"lane c{column} r{row}", f"{name}<br>{lane}", 0, False)
              for column, name in ((5, "2CS semester 2"), (6, "3CS")) for row, lane in enumerate(LANES, 1)]
    return f'<ul class="map">{"".join(cells)}</ul>'


# ---- modules ----
KINDS = {"lecture": ("lecture", "lectures"), "td": ("TD", "TDs"), "tp": ("TP", "TPs"), "exam": ("exam", "exams"),
         "correction": ("correction", "corrections"), "other": ("other", "others")}


def modules(documents) -> str:
    rows = []
    for subject, total in Counter(d["subject"] for d in documents).most_common():
        count = Counter(d["type"] if d["type"] in KINDS else "other" for d in documents if d["subject"] == subject)
        said = ", ".join(f"{count[k]} {KINDS[k][count[k] > 1]}" for k in KINDS if count[k])
        rows.append(f"<li><b>{total}</b><h3>{subject.replace('-', ' ').title()}</h3><p>{said}</p></li>")
    return f'<ul class="modules">{"".join(rows)}</ul>'


# ---- animated demo (demo.js plays it) ----
def art(name: str, width: int, height: int, extra: str = "") -> str:
    return f'<img src="/art/{name}.webp" width="{width}" height="{height}" alt=""{extra}>'


BAR = '<div class="bar"><i></i><i></i><i></i><span>{}</span></div>'
CHECK = '<svg class="check" viewBox="0 0 48 48"><path pathLength="1" d="M9 26 20 37 40 12"/></svg>'
SOURCE = '<p class="source">{}</p>'
TREE = '<svg viewBox="0 0 420 200">' + "".join(
    '<g class="lv">' + "".join(f'<rect x="{10 + i * (408 / n):.0f}" y="{8 + row * 49}" width="{408 / n - 8:.0f}" height="38"/>' for i in range(n)) + "</g>"
    for row, n in enumerate((1, 2, 4, 8))) + "</svg>"


def paper(title: str, body: str, extra: str) -> str:
    return (f'<svg class="paper {extra}" viewBox="0 0 230 290"><path class="leaf" d="M4 5 224 3 227 285 5 287Z"/>'
            f'<text x="20" y="44">{title}</text>{body}</svg>')


LINES = "".join(f'<rect x="20" y="{y}" width="{w}" height="7"/>' for y, w in ((64, 190), (82, 160), (100, 176), (202, 190), (220, 140), (238, 170)))
GANTT = '<rect x="20" y="124" width="74" height="15"/><rect x="64" y="146" width="84" height="15"/><rect x="128" y="168" width="82" height="15"/>'
MARKS = "".join(f'<path class="tick" pathLength="1" d="M22 {y}l10 11 19-24"/><rect x="66" y="{y - 6}" width="{w}" height="7"/>' for y, w in ((84, 140), (132, 110), (180, 128), (228, 96)))
POINTS = ((52, 168), (84, 126), (104, 158), (136, 112), (160, 128), (190, 82), (214, 104), (246, 62), (268, 80), (300, 34))
SCATTER = ('<svg viewBox="0 0 350 210"><path class="axes" d="M24 8V188H342"/><path class="main-axis" pathLength="1" d="M36 178 322 24"/>'
           + "".join(f'<circle class="pt" style="--i:{i}" cx="{x}" cy="{y}" r="8"/>' for i, (x, y) in enumerate(POINTS)) + "</svg>")

STEPS = (("Copy", "Copy the server address."), ("Add", "Add it as a connector in your AI app."),
         ("Sign in", "Sign in with your @estin.dz account."), ("Ask", "Ask about any course, TD, TP or exam."))
NAV = "".join(f'<button type="button">{i}. {name}</button>' for i, (name, _) in enumerate(STEPS, 1))
PLAIN = "".join(f"<li>{text}</li>" for _, text in STEPS)
LAZY = ' loading="lazy"'

DEMO = f"""<ol class="plain">{PLAIN}</ol>
    <div id="demo" class="demo" role="group" aria-label="Animated demo" hidden>
      <div class="demo-top">
        <div class="steps-nav">{NAV}</div>
        <div class="controls">
          <button type="button" class="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="bars-icon" d="M5 3h5v18H5ZM14 3h5v18h-5Z"/><path class="play-icon" d="M6 2 21 12 6 22Z"/></svg><span>Pause</span></button>
          <button type="button" class="sound" aria-pressed="false"><svg viewBox="0 0 30 24" aria-hidden="true"><path d="M2 8h6l7-6v20l-7-6H2Z"/><path class="waves" d="M19 8q3 4 0 8M23 4q7 8 0 16"/><path class="mute" d="M20 8l8 8M28 8l-8 8"/></svg><span>Sound off</span></button>
        </div>
      </div>
      <div class="stage cut" aria-hidden="true">
        <div class="side" data-pose="give"><p class="say">Copy one address.</p><div class="bot-box">{art("give", 900, 707, ' class="give"')}{art("reader", 900, 975, ' class="reader"')}{art("away", 900, 792, ' class="away"')}</div></div>
        <div class="screen">
          <div class="pane p-copy"><p class="big-address">{URL.removeprefix("https://").replace("w-meftah", "<wbr>w-meftah").replace("/mcp", "<wbr>/mcp")}</p><span class="btn do-copy">Copy the address</span></div>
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
              <div class="result exam"><div class="papers">{paper("Examen", LINES + GANTT, "one")}{paper("Correction", MARKS, "two")}</div><div><h3>The exam, with the professor's marking</h3>{SOURCE.format("Project Management, 2025-2026")}</div></div>
              <div class="result pca"><div class="art">{SCATTER}</div><div><h3>Your first axis is right</h3>{SOURCE.format("Data Analysis, TD 7 and its correction")}</div></div>
            </div></div>
        </div>
        {paper("", LINES + GANTT, "flyer")}
        <svg class="hint" viewBox="0 0 40 48"><path d="M5 3 36 27 21 29 29 44 21 47 14 32 4 42Z"/></svg>
      </div>
      <p class="fine">Demo with sample answers.</p>
    </div>"""

# Moves the edge of a frame a little, like a knife that slips. Text is never distorted.
FILTER = '<svg class="defs" aria-hidden="true"><filter id="cut" x="-3%" y="-3%" width="106%" height="106%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="7" xChannelSelector="R" yChannelSelector="G"/></filter></svg>'


def head(title: str, description: str) -> str:
    return (f'<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>'
            f'<meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}">'
            '<meta name="theme-color" content="#E8C394"><link rel="icon" href="/art/icon.png"><link rel="preload" href="/fonts/Grenze.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css"></head>\n')


def main():
    documents = json.loads((ROOT / "data" / "index.json").read_text(encoding="utf-8"))
    subjects = len({d["subject"] for d in documents})
    command = f"claude mcp add --transport http estin {URL}"
    page = head("ESTIN courses, inside your AI", "Connect Claude, ChatGPT or your coding agent to ESTIN lectures, TDs, TPs, past exams and corrections.") + f"""<body>{FILTER}
<header class="hero"><div class="wrap">
  <div class="pitch">
    <h1><span class="sr">ESTIN courses, inside your AI</span><span class="kicker" aria-hidden="true">ESTIN courses,</span>{word("INSIDE")}{word("YOUR AI")}</h1>
    <p class="lead">Claude, ChatGPT or your coding agent can read our lectures, TDs, TPs and past exams, and answer the way our professors teach.</p>
    <div class="address cut"><p id="address">{URL}</p><button class="btn" type="button" data-copy="address">Copy the address</button></div>
    <p class="status" role="status">Then <a href="#connect">add it to your app</a>. Free, with your @estin.dz account.</p>
  </div>
  {art("read", 1100, 1192, ' class="poster" fetchpriority="high"').replace('alt=""', 'alt="Woodcut of a robot reading a course book"')}
</div></header>
<main>
<section class="how wrap"><h2>Four steps</h2>
    {DEMO}
</section>
<section class="connect wrap" id="connect"><h2>Connect your app</h2>
  <div class="apps">
    <article class="cut dark"><h3>Claude</h3><p>Web, desktop and phone. Works on the Free plan.</p><ol><li>On the web, open <a href="https://claude.ai/customize/connectors">Connectors</a>, then Add, then Add custom connector.</li><li>Paste the address and click Continue.</li><li>Connect, and sign in with your school account.</li></ol></article>
    <article class="cut"><h3>ChatGPT</h3><p>On the web.</p><ol><li>Open <a href="https://chatgpt.com/plugins">Plugins</a>, click the plus button, then Add custom MCP server.</li><li>Enter a name, paste the address as the Server URL, and choose OAuth.</li><li>Create it as a plugin, install it, and sign in.</li><li>In a chat, type @ and pick it.</li></ol></article>
    <article class="cut"><h3>Claude Code</h3><p>Run this in a terminal, then type <code>/mcp</code> to sign in.</p><pre id="command">{command}</pre><button class="btn" type="button" data-copy="command">Copy the command</button></article>
    <article class="cut dark"><h3>Cursor, VS Code, OpenCode and others</h3><p>Add a remote (HTTP) MCP server with the address above. The sign-in page opens by itself.</p><p>If your app cannot open it, <a href="/token">create a token</a>.</p></article>
  </div>
</section>
<section class="inside wrap"><h2>2CS semester 1 is ready</h2><p>The other years and the specialities are not covered yet. <a href="/feedback">Have files to share?</a></p>
{coverage(documents)}
<details><summary>See the {subjects} modules</summary><div class="shelf">{modules(documents)}{art("books", 900, 675, LAZY)}</div></details></section>
<section class="security" id="security"><div class="wrap">{art("lock", 900, 1000, LAZY)}<div><h2>Security</h2><dl>
  <div><dt>Only ESTIN students</dt><dd>Google confirms your @estin.dz account. The server never sees your password.</dd></div>
  <div><dt>It can only read courses</dt><dd>It cannot change anything, and it gets no access to your email, Drive or Elearn.</dd></div>
  <div><dt>Your questions are not kept</dt><dd>The server keeps your school address with your connection, to manage access.</dd></div>
  <div><dt>Leave when you want</dt><dd><a href="/disconnect">Disconnect every app</a> and cancel your token.</dd></div>
</dl></div></div></section>
<section class="tell"><div class="wrap"><div><h2>Something wrong or missing?</h2><p>An AI can be wrong, and so can a course. Tell us, so we can fix it.</p></div><a class="btn" href="/feedback">Send feedback</a></div></section>
</main>
<footer><div class="wrap"><a href="{PORTFOLIO}">Portfolio</a><a href="{ELEARN}">estin-elearn</a><a href="/feedback">Feedback</a><a href="/token">Access token</a><a href="/disconnect">Disconnect</a></div></footer>
<script src="/copy.js" defer></script><script src="/demo.js" defer></script>
</body></html>
"""
    (OUT / "index.html").write_text(page, encoding="utf-8", newline="\n")
    print(f"Built {OUT / 'index.html'} with {len(documents)} documents")


main()
