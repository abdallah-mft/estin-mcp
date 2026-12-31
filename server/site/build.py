"""Build public/index.html: python -I server/site/build.py

Run it after adding documents: the page counts them from data/index.json.
The prints in public/art come from site/art (see the README there); the frames there are made here.
"""
import json
import random
import re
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


def ragged(points: list, rng, step: float = 13, depth: float = 1.2, still=lambda x, y: False) -> str:
    """An outline cut by hand: every edge gets small slips of the knife. still(x, y) marks points that must not move."""
    out = []
    for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
        parts = max(1, round(((bx - ax) ** 2 + (by - ay) ** 2) ** .5 / step))
        for i in range(parts):
            t = (i + (rng.uniform(-.3, .3) if i else 0)) / parts
            x, y = ax + (bx - ax) * t, ay + (by - ay) * t
            slip = 0 if still(x, y) else depth
            out.append(f"{x + rng.uniform(-slip, slip):.1f} {y + rng.uniform(-slip, slip):.1f}")
    return "M" + "L".join(out) + "Z"


def word(text: str) -> str:
    rng, x, paths = random.Random(7), 0, []
    for letter in text:
        if letter == " ":
            x += 36
            continue
        width, points, hole = LETTERS[letter]
        outline = [tuple(map(float, pair.split(","))) for pair in points.split()]
        numbers = list(map(float, re.findall(r"[\d.]+", hole)))
        path = ragged(outline, rng) + (ragged(list(zip(numbers[::2], numbers[1::2])), rng, 14, .8) if hole else "")
        paths.append(f'<path transform="translate({x})" d="{path}"/>')
        x += width + 11
    return f'<svg class="word" viewBox="-3 -3 {x - 5} 126" fill-rule="evenodd" aria-hidden="true">{"".join(paths)}</svg>'


def frame(name: str, fill: str) -> None:
    """A square frame for border-image: the corners stay, the sides repeat, so they start and end straight."""
    rng = random.Random(3)
    square = lambda a: [(a, a), (360 - a, a), (360 - a, 360 - a), (a, 360 - a)]
    joint = lambda x, y: any(abs(v - at) < 9 for v in (x, y) for at in (36, 324))
    outer, inner = ragged(square(5), rng, 19, 2.8, joint), ragged(square(18), rng, 17, 2.8, joint)
    (OUT / "art" / f"{name}.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360" width="360" height="360">'
        f'<path fill="{fill}" d="{outer}"/><path fill="#17110D" fill-rule="evenodd" d="{outer}{inner}"/></svg>', encoding="utf-8", newline="\n")


# ---- icons, on a 24 px grid ----
ICONS = {
    "copy": "M8 2 21 1 22 16 19 16 18 5 8 5ZM3 7 16 6 17 21 4 22Z",
    "plug": "M7 1h3v6h4V1h3v6h4l-1 7-5 4v5H9v-5l-5-4-1-7h4Z",
    "key": "M1 12 4 6 10 5 14 10 23 9 23 14 21 14 21 18 17 18 17 14 14 14 10 19 4 18ZM5 10v4h4v-4Z",
    "ask": "M2 3 22 2 21 17 12 17 6 22 7 17 2 17ZM6 6.5v2.4h12V6.500ZM6 11v2.400h8V11Z",
    "student": "M12 2 23.500 7.500 12 13 .5 7.500ZM5 12 12 15.400 19 12 18.500 18 12 21.500 5.500 18Z",
    "eye": "M.5 12 7 5 17 4.500 23.500 12 17 19.500 7 19ZM12 7.500a4.500 4.500 0 1 0 .01 0ZM12 10a2 2 0 1 0 .01 0Z",
    "quiet": "M2 3 22 2 21 17 12 17 6 22 7 17 2 17ZM8.200 5 6.500 6.700 10 10 6.500 13.200 8.200 15 12 11.700 15.800 15 17.500 13.200 14 10 17.500 6.700 15.800 5 12 8.400Z",
    "leave": "M3 2 14 1.500 14 7 11 7 11 5 6 5 6 19 11 19 11 17 14 17 14 22.500 3 22ZM9 10.300 16 10.300 16 6.500 23 12 16 17.500 16 13.700 9 13.700Z",
    "tell": "M2 3 22 2 21 17 12 17 6 22 7 17 2 17ZM10.300 4.500 13.700 4.500 13 11 11 11ZM11 12.500h2.200v2.300H11Z",
    "portfolio": "M7 6V2.500h10V6h5l-1 6.500H3L2 6ZM10 5v1h4V5ZM3 14.500h7v2h4v-2h7L20 22H4Z",
    "fetch": "M9.500 1.500h5V9H19l-7 8-7-8h4.500ZM2 15h3v4h14v-4h3v7H2Z",
    "book": "M1.500 4 11 6.500 11 21.500 2 19ZM13 6.500 22.500 4 22 19 13 21.500Z",
    "advanced-databases": "M3 4 12 1.500 21 4 21 7 12 9.500 3 7ZM3 9.500 12 12 21 9.500 21 13.500 12 16 3 13.500ZM3 16 12 18.500 21 16 21 20 12 22.500 3 20Z",
    "cloud-computing": "M6 20 1.500 17 1 12 5 9 8 4 15 3.500 18.500 8 23 11 22.500 17 19 20Z",
    "data-analysis": "M2 2h3v17h17v3H2ZM7.500 11h3.500v6H7.500ZM13 5.500h3.500V17H13ZM18.500 9H22v8h-3.500Z",
    "data-science": "M7.500 1.500h9V5H15v4l6.500 11-1.500 2.500H4L2.500 20 9 9V5H7.500ZM10.500 13 8 17.500h8L13.500 13Z",
    "problem-complexity": "M9 1.500h6v6h-2V11h7v5.500h2v6h-6v-6h2V13H6v3.500h2v6H2v-6h2V11h7V7.500H9Z",
    "project-management": "M1.500 3 13 2.500 13 7.500 1.500 7.500ZM6 9.500 18 9.500 18 14.500 6 14.500ZM11 16.500 22.500 16.500 22.500 21.500 11 21.500Z",
    "software-engineering": "M8 4 10.500 6.300 5 12 10.500 17.700 8 20 .5 12ZM16 4 13.500 6.300 19 12 13.500 17.700 16 20 23.500 12Z",
    "technical-english": "M9.500 2h5L21.500 22h-5L15 17H9L7.500 22h-5ZM10.200 13h3.600L12 7Z",
}


def icon(name: str) -> str:
    return f'<svg class="icon" width="24" height="24" viewBox="0 0 24 24" fill-rule="evenodd" aria-hidden="true"><path d="{ICONS.get(name, ICONS["book"])}"/></svg>'


def logo(name: str) -> str:
    """Inline a logo in the current text colour."""
    svg = (Path(__file__).parent / "logos" / f"{name}.svg").read_text(encoding="utf-8")
    box = re.search(r'viewBox="([^"]+)"', svg)[1]
    shapes = re.sub(r"<title>.*?</title>|</?svg[^>]*>", "", svg).strip()
    return f'<svg class="logo" width="36" height="36" viewBox="{box}" fill-rule="evenodd" aria-hidden="true">{shapes}</svg>'


# ---- apps: id, name, logo, who can use it, steps, text to copy ----
SITE = lambda url, text: f'<a href="{url}">{text}</a>'
MCP = json.dumps({"mcpServers": {"estin": {"url": URL}}}, indent=2)
APPS = (
    ("claude", "Claude", "claude", "Web, desktop and phone. Works on the Free plan.",
     (f'On the web, open {SITE("https://claude.ai/customize/connectors", "Connectors")}, then Add, then Add custom connector.', "Paste the address and click Continue.", "Connect, and sign in with your school account."), ""),
    ("chatgpt", "ChatGPT", "openai", "On the web.",
     (f'Open {SITE("https://chatgpt.com/plugins", "Plugins")}, click the plus button, then Add custom MCP server.', "Enter a name, paste the address as the Server URL, and choose OAuth.", "Create it as a plugin, install it, and sign in.", "In a chat, type @ and pick it."), ""),
    ("grok", "Grok", "grok", "On the web.",
     (f'Open {SITE("https://grok.com/connectors", "Connectors")}, click New Connector, then Custom.', "Paste the address.", "Sign in with your school account."), ""),
    ("gemini", "Gemini", "gemini", "The Gemini website accepts custom servers only from accounts in the US for now.",
     (f'In Algeria, use {SITE("#antigravity", "Antigravity")}, the coding agent made by Google.',), ""),
    ("mistral", "Mistral", "mistral", "Works on the Free plan.",
     ("Open Connectors, click Add Connector, then Custom MCP Connector.", "Name it estin, paste the address, and click Connect.", "Sign in with your school account."), ""),
    ("perplexity", "Perplexity", "perplexity", "Needs a paid plan.",
     ("In your settings, open Connectors and add a custom MCP connector.", "Name it estin and paste the address.", "Sign in with your school account."), ""),
    ("claude-code", "Claude Code", "claudecode", "In your terminal.",
     ("Run this command.", "Start Claude Code, type <code>/mcp</code>, pick estin and sign in."), f"claude mcp add --transport http estin {URL}"),
    ("codex", "Codex", "codex", "In your terminal.",
     ("Run these two commands.", "Sign in when your browser opens."), f"codex mcp add estin --url {URL}\ncodex mcp login estin"),
    ("cursor", "Cursor", "cursor", "In the editor.",
     ("Add this to the file <code>~/.cursor/mcp.json</code>.", "In the MCP settings, connect estin and sign in."), MCP),
    ("vscode", "VS Code", "vscode", "With GitHub Copilot.",
     ("Open the Command Palette and run <code>MCP: Add Server</code>.", "Choose HTTP, paste the address, and name it estin.", "Sign in when your browser opens."), ""),
    ("opencode", "OpenCode", "opencode", "In your terminal.",
     ("Run this command.", "Start OpenCode, type <code>/mcps</code>, pick estin and sign in."), f"opencode mcp add estin --global --url {URL}"),
    ("antigravity", "Antigravity", "antigravity", "The coding agent made by Google.",
     ("Add this to the file <code>~/.gemini/config/mcp_config.json</code>.", "Restart Antigravity and sign in."), MCP.replace('"url"', '"serverUrl"')),
)


def apps() -> str:
    sockets = "".join(f'<li><a href="#{key}">{logo(mark)}<span>{name}</span></a></li>' for key, name, mark, *_ in APPS)
    panels = []
    for key, name, mark, note, steps, code in APPS:
        listed = "<ol>" + "".join(f"<li>{step}</li>" for step in steps) + "</ol>" if len(steps) > 1 else f"<p>{steps[0]}</p>"
        copied = "address"
        box = ""
        if code:
            copied = f"code-{key}"
            box = f'<pre id="{copied}">{code}</pre>'
        label = "Copy the address" if not code else "Copy this"
        panels.append(f'<article id="{key}" class="cut light">{logo(mark)}<div><h3>{name}</h3><p>{note}</p>{listed}{box}'
                      + ("" if key == "gemini" else f'<button class="btn" type="button" data-copy="{copied}">{icon("copy")}<span>{label}</span></button>') + "</div></article>")
    cable = ('<svg class="lead-in" viewBox="0 0 120 120" aria-hidden="true"><path class="cable" d="M4 104C44 108 22 60 62 60"/>'
             '<g transform="translate(62 60)"><path d="M0-12 20-15 27-7 27 8 20 15 0 12Z"/><path d="M26-9h13v5H26ZM26 4h13v5H26Z"/></g></svg>')
    return f'<div class="strip">{cable}<ul class="sockets">{sockets}</ul></div><div class="panels">{"".join(panels)}</div>'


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
        rows.append(f"<li>{icon(subject)}<h3>{subject.replace('-', ' ').title()}</h3><p>{total} documents: {said}</p></li>")
    return f'<ul class="modules">{"".join(rows)}</ul>'


# ---- animated demo (demo.js plays it) ----
def art(name: str, width: int, height: int, extra: str = "") -> str:
    return f'<img src="/art/{name}.svg" width="{width}" height="{height}" alt=""{extra}>'


BAR = '<div class="bar"><i></i><i></i><i></i><span>{}</span></div>'
CHECK = '<svg class="check" viewBox="0 0 48 48"><path pathLength="1" d="M9 26 20 37 40 12"/></svg>'
SOURCE = f'<p class="source">{icon("book")}<span>{{}}</span></p>'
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
NAV = "".join(f'<button type="button">{icon(mark)}<span>{i}. {name}</span></button>' for i, ((name, _), mark) in enumerate(zip(STEPS, ("copy", "plug", "key", "ask")), 1))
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
        <div class="side" data-pose="give"><p class="say">Copy one address.</p><div class="bot-box">{art("give", 1650, 1950, ' class="give"')}{art("reader", 1500, 1950, ' class="reader"')}{art("away", 1500, 1950, ' class="away"')}</div></div>
        <div class="screen">
          <div class="pane p-copy"><p class="big-address">{URL.removeprefix("https://").replace("w-meftah", "<wbr>w-meftah").replace("/mcp", "<wbr>/mcp")}</p><span class="btn do-copy">{icon("copy")}<span>Copy the address</span></span></div>
          <div class="pane p-app win">{BAR.format("Your AI app")}<div class="in">
            <div class="marks">{"".join(map(logo, ("claude", "openai", "grok", "mistral", "cursor", "vscode")))}</div><h3>Add a connector</h3>
            <div class="field"><span>Name</span><p class="f-name"><code>ESTIN courses</code></p></div>
            <div class="field"><span>Server address</span><p class="f-url"><code>{URL.replace("workers.dev", "<wbr>workers.dev")}</code></p></div>
            <span class="btn do-add">Add</span></div></div>
          <div class="pane p-web win">{BAR.format("Your browser")}<div class="in">
            <div class="view v-consent"><h3>Connect to ESTIN courses?</h3><p>It can read the course material. It cannot change anything.</p><span class="btn do-continue">{logo("google")}Continue with Google</span></div>
            <div class="view v-account"><h3>Choose an account</h3><div class="account do-account"><i>S</i><span>Your school account<em>you@estin.dz</em></span></div></div>
            <div class="view v-done">{CHECK}<h3>Connected</h3></div></div></div>
          <div class="pane p-ask">
            <div class="asks"><span data-answer="sort">{icon("problem-complexity")}Explain the complexity of merge sort</span><span data-answer="exam">{icon("project-management")}Give me last year's project management exam</span><span data-answer="pca">{icon("data-analysis")}Check my PCA exercise</span></div>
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

def head(title: str, description: str) -> str:
    return (f'<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>'
            f'<meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}">'
            '<meta name="theme-color" content="#E8C394"><link rel="icon" href="/art/icon.svg"><link rel="preload" href="/fonts/Grenze.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css"></head>\n')


def main():
    documents = json.loads((ROOT / "data" / "index.json").read_text(encoding="utf-8"))
    for name, fill in (("frame", "none"), ("frame-light", "#F6E2C2")):
        frame(name, fill)
    page = head("ESTIN courses, inside your AI", "Connect Claude, ChatGPT or your coding agent to ESTIN lectures, TDs, TPs, past exams and corrections.") + f"""<body>
<header class="hero"><div class="wrap">
  <div class="pitch">
    <h1><span class="sr">ESTIN courses, inside your AI</span><span class="kicker" aria-hidden="true">ESTIN courses,</span>{word("INSIDE")}{word("YOUR AI")}</h1>
    <p class="lead">Your AI can read our lectures, TDs, TPs and past exams, and answer the way our professors teach.</p>
    <div class="address cut light"><p id="address">{URL}</p><button class="btn" type="button" data-copy="address">{icon("copy")}<span>Copy the address</span></button></div>
    <p class="fine">Free, with your @estin.dz account. 2CS semester 1 for now.</p>
  </div>
  {art("read", 1800, 2100, ' class="poster" fetchpriority="high"').replace('alt=""', 'alt="Woodcut of a robot sitting on a pile of books and reading"')}
</div></header>
<main>
<section class="connect wrap" id="connect"><h2>Plugs into your AI</h2>
  {apps()}
  <p class="fine">Another app? Add the address as a remote (HTTP) MCP server. If it cannot open the sign-in page, <a href="/token">create a token</a>.</p>
</section>
<section class="how wrap"><h2>Four steps</h2>
    {DEMO}
</section>
<section class="security" id="security"><div class="wrap">{art("lock", 1350, 1500, LAZY)}<div><h2>Security</h2><dl>
  <div>{icon("student")}<dt>Only ESTIN students</dt><dd>Google confirms your @estin.dz account. The server never sees your password.</dd></div>
  <div>{icon("eye")}<dt>It can only read courses</dt><dd>It cannot change anything, and it gets no access to your email, Drive or Elearn.</dd></div>
  <div>{icon("quiet")}<dt>Your questions are not kept</dt><dd>The server keeps your school address with your connection, to manage access.</dd></div>
  <div>{icon("leave")}<dt>Leave when you want</dt><dd><a href="/disconnect">Disconnect every app</a> and cancel your token.</dd></div>
</dl></div></div></section>
<section class="tell"><div class="wrap"><div><h2>Something wrong or missing?</h2><p>An AI can be wrong, and so can a course. Tell us, so we can fix it.</p></div><a class="btn" href="/feedback">{icon("tell")}<span>Send feedback</span></a></div>
<details class="wrap"><summary>{icon("book")}<span>Which courses are inside?</span></summary>
{coverage(documents)}
<p>The other years and the specialities are not covered yet. <a href="/feedback">Have files to share?</a></p>
{modules(documents)}</details></section>
</main>
<footer><div class="wrap"><a href="{PORTFOLIO}">{icon("portfolio")}Portfolio</a><a href="{ELEARN}">{icon("fetch")}estin-elearn</a><a href="/feedback">{icon("tell")}Feedback</a><a href="/token">{icon("key")}Access token</a><a href="/disconnect">{icon("leave")}Disconnect</a></div></footer>
<script src="/copy.js" defer></script><script src="/demo.js" defer></script>
</body></html>
"""
    (OUT / "index.html").write_text(page, encoding="utf-8", newline="\n")
    print(f"Built {OUT / 'index.html'} with {len(documents)} documents")


main()
