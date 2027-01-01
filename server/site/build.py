"""Build public/index.html: python -I server/site/build.py

Run it after adding documents: the page counts them from data/index.json.
"""
import base64
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "server" / "public"
URL = "https://estin-mcp.pages.dev/mcp"
PORTFOLIO = "https://abdallah-mft.github.io/Portfolio/"
REPO = "https://github.com/abdallah-mft/estin-mcp"
ELEARN = "https://estin-elearn.w-meftah.workers.dev"

# Block letters on a 120 px tall grid: (width, outline points, hole).
LETTERS = {
    "A": (104, "30,3 73,0 104,117 66,120 61,99 42,98 38,117 0,120", "M52 36 62 73 43 75Z"),
    "D": (97, "0,0 70,3 95,24 92,98 72,118 2,120", "M37 34 55 37 58 83 39 87Z"),
    "E": (92, "0,0 90,3 88,35 43,38 44,47 78,46 77,73 44,75 43,84 92,81 90,120 2,117", ""),
    "I": (43, "0,3 40,0 43,117 2,120", ""),
    "L": (89, "0,0 39,3 41,83 87,77 89,120 2,117", ""),
    "M": (124, "0,3 38,0 62,50 86,3 124,0 121,120 86,117 88,66 63,104 37,64 39,117 2,120", ""),
    "N": (96, "0,3 37,0 60,54 57,3 96,0 93,117 62,120 36,64 39,117 2,120", ""),
    "O": (96, "15,0 80,3 96,17 94,104 80,120 14,117 0,102 2,15", "M39 37 58 31 60 83 36 89Z"),
    "R": (98, "2,0 78,3 94,18 92,58 77,71 98,118 58,120 42,85 41,120 0,117", "M37 31 63 35 57 51 38 48Z"),
    "S": (92, "14,0 88,3 90,38 40,35 40,46 78,47 92,60 90,106 76,120 2,117 0,82 52,85 52,74 14,73 0,60 2,13", ""),
    "T": (92, "0,0 91,3 90,39 64,36 67,120 27,117 30,36 2,41", ""),
    "U": (96, "0,0 39,3 36,70 48,85 59,70 57,3 96,0 93,104 80,120 14,117 0,102", ""),
    "Y": (102, "0,3 40,0 51,36 63,2 102,0 72,70 71,120 32,117 33,72", ""),
}


def letters(text: str) -> tuple[str, int]:
    x, paths = 0, []
    for letter in text:
        if letter == " ":
            x += 36
            continue
        width, points, hole = LETTERS[letter]
        paths.append(f'<path transform="translate({x})" style="--i:{len(paths)}" d="M{points.replace(" ", "L")}Z{hole}"/>')
        x += width + 11
    return "".join(paths), x - 11


# ---- the pattern inside the big letters, which title.js uncovers under the mouse ----
# Every letter has its own motif and every word its own border. A motif gets the letter's width
# and middle, stays between y = 26 and 94, and returns shapes by class: p1 to p3 are filled
# paths, s1 to s3 are (path, stroke width).
def poly(*points) -> str:
    return "M" + " ".join(f"{x:g} {y:g}" for x, y in points) + "Z"


def open_line(*points) -> str:
    return "M" + " ".join(f"{x:g} {y:g}" for x, y in points)


def lozenge(x, y, rx, ry=None) -> str:
    ry = ry or rx
    return poly((x, y - ry), (x + rx, y), (x, y + ry), (x - rx, y))


def triangle(x, y, half, height) -> str:
    """Base centered on (x, y), tip `height` lower."""
    return poly((x - half, y), (x + half, y), (x, y + height))


def box(x, y, width, height) -> str:
    return f"M{x:g} {y:g}h{width:g}v{height:g}h{-width:g}Z"


def corners(width, size) -> str:
    return "".join(poly((x, y), (x + sx * size, y), (x, y + sy * size)) for x, sx in ((0, 1), (width, -1)) for y, sy in ((26, 1), (94, -1)))


def fringed(w, c):
    sticks = "".join(f"M{c + sx * t:g} {60 + sy * (35 - t):g}l{sx * 7} {sy * 7}" for t in (4, 11, 18, 25, 32) for sx in (1, -1) for sy in (1, -1))
    return {"p1": lozenge(c, 60, 35) + lozenge(c, 60, 27), "s1": (sticks, 3), "p3": lozenge(c, 60, 20), "p2": lozenge(c, 60, 10) + corners(w, 17)}


def waves(w, c):
    line = lambda y: open_line(*((11 * k - 6, y + (8 if k % 2 else -8)) for k in range(12)))
    return {"s1": (line(37) + line(83), 7), "s2": (line(52.3), 7), "s3": (line(67.6), 7)}


def chain(w, c):
    return {"p1": "".join(lozenge(c, y, 17, 13) + lozenge(c, y, 10, 7.5) for y in (39, 65, 91)), "p3": "".join(lozenge(c, y, 6, 4.5) for y in (39, 65, 91)),
            "p2": "".join(poly((x, y - 11), (x + s * 13, y), (x, y + 11)) for x, s in ((c - 23, 1), (c + 23, -1)) for y in (26, 52, 78)),
            "s2": (f"M{c - 27} 0V40M{c + 27} 0V40", 4)}


def branch(w, c):
    return {"s1": (f"M{c} 28V94" + "".join(open_line((c - 17, y - 13), (c, y), (c + 17, y - 13)) for y in range(47, 95, 11)), 4.5),
            "p2": lozenge(c, 31, 7)}


def checks(w, c):
    spots = [(i, j) for i in range(-2, 3) for j in range(-2, 3)]
    tile = lambda i, j: lozenge(c + 7.4 * (i + j), 60 + 7.4 * (i - j), 7.4)
    return {"p1": "".join(tile(i, j) for i, j in spots if (i + j) % 2 == 0 and (i, j) != (0, 0)), "p2": "".join(tile(i, j) for i, j in spots if (i + j) % 2),
            "p3": tile(0, 0) + corners(w, 26) + corners(w, 14)}


def nested(w, c):
    line = lambda x: open_line((x + 40, 20), (x, 60), (x + 40, 100))
    return {"s1": (line(6) + line(57), 8), "s2": (line(23) + line(74), 8), "s3": (line(40) + line(91), 8)}


def stairs(w, c):
    def shape(n):
        side = [(9.6 * (n - k), 7 * (k + d)) for k in range(n) for d in (0, 1)]
        half = [(x, -y) for x, y in reversed(side)] + side
        return poly(*((c + x, 60 + y) for x, y in half), *((c - x, 60 + y) for x, y in reversed(half)))
    return {"p1": shape(5) + shape(4), "p2": shape(3), "p3": shape(1) + "".join(box(x, y, 9, 7) for x in (0, w - 9) for y in (26, 87))}


def ladders(w, c):
    line = lambda x: open_line(*((x + (5 if k % 2 else -5), 24 + 9 * k) for k in range(9)))
    xs = [9 + 13 * k for k in range(7)]
    return {f"s{n + 1}": ("".join(line(x) for x in xs[n::3]), 5.5) for n in range(3)}


def field(w, c):
    row = lambda y, shift: "".join(triangle(c + 18 * k + shift, y, 9, 15) for k in range(-3, 4))
    return {"p1": row(27, 0) + row(78, 9), "p2": row(44, 9), "p3": row(61, 0)}


def star(w, c):
    def shape(size):
        return poly(*((c + x * size, 60 + y * size) for x, y in ((0, -1), (.29, -.71), (.71, -.71), (.71, -.29), (1, 0), (.71, .29), (.71, .71), (.29, .71), (0, 1), (-.29, .71), (-.71, .71), (-.71, .29), (-1, 0), (-.71, -.29), (-.71, -.71), (-.29, -.71))))
    return {"p2": shape(36) + shape(25), "p1": lozenge(c, 60, 17) + lozenge(c, 60, 8), "p3": "".join(lozenge(c + x, 60 + y, 8) for x in (-38, 38) for y in (-26, 0, 26))}


def combs(w, c):
    teeth = lambda y: "".join(box(3 + 9 * k, y, 4, 11) for k in range(11))
    return {"p1": "".join(box(0, y, w, 5) for y in (27, 51, 75)), "p2": teeth(35) + teeth(83), "p3": teeth(59)}


def net(w, c):
    lines = "".join(f"M{c + x} {y1}l{s * 120} 120" for x in range(-168, 169, 24) for s, y1 in ((1, 0), (-1, 0)))
    spot = lambda x, y: lozenge(c + x, y, 6.5)
    return {"s1": (lines, 3.5), "p2": "".join(spot(24 * k, y) for k in (-2, -1, 0, 1, 2) for y in (36, 84)), "p3": "".join(spot(24 * k, 60) for k in (-2, -1, 0, 1, 2)) + "".join(spot(24 * k + 12, y) for k in (-2, -1, 0, 1) for y in (48, 72))}


def crossed(w, c):
    side = lambda s, x, size: poly((c + s * x, 60 - size), (c + s * x, 60 + size), (c + s * (x - size), 60))
    return {"s1": (f"M{c - 44} 16L{c + 44} 104M{c + 44} 16L{c - 44} 104", 9), "p2": triangle(c, 26, 23, 23) + triangle(c, 26, 11, 11) + triangle(c, 94, 23, -23) + triangle(c, 94, 11, -11),
            "p3": side(1, 48, 34) + side(1, 46, 18) + side(-1, 48, 34) + side(-1, 46, 18)}


def twins(w, c):
    return {"p3": "".join(lozenge(c, y, 34, 17) + lozenge(c, y, 23, 11.5) for y in (43, 77)), "p1": "".join(lozenge(c, y, 14, 7) for y in (43, 77)),
            "p2": "".join(poly((x, 46), (x + s * 27, 60), (x, 74)) + poly((x, 26), (x + s * 26, 26), (x, 39)) + poly((x, 94), (x + s * 26, 94), (x, 81)) for x, s in ((0, 1), (w, -1)))}


def snake(w, c):
    return {"s1": (open_line(*((c + (12 if k % 2 else -12), 14 + 15.4 * k) for k in range(7))), 8), "p3": "".join(lozenge(c + (16 if k % 2 else -16), 29.4 + 15.4 * k, 6) for k in range(5))}


def halves(w, c):
    at = lambda r: lozenge(0, 60, r) + lozenge(w, 60, r)
    return {"p1": at(44) + at(34), "p2": at(26), "p3": at(12) + triangle(c, 26, 15, 13) + triangle(c, 94, 15, -13)}


def pyramids(w, c):
    stack = lambda x, y, s: "".join(box(x - 4 * n, y + s * 7 * n - (7 if s < 0 else 0), 8 * n, 7) for n in range(4, 0, -1))
    return {"p1": "".join(stack(x, 94 + 7, -1) for x in (c - 36, c, c + 36)), "p2": "".join(stack(x, 26 - 7, 1) for x in (c - 36, c, c + 36)),
            "p3": "".join(lozenge(x, 60, 6) for x in (c - 36, c, c + 36)), "s3": (f"M{c - 27} 60h18M{c + 9} 60h18M{c - 60} 60h15M{c + 45} 60h15", 3)}


def columns(w, c):
    flags = lambda x, s: "".join(poly((x, y), (x + s * 13, y + 7), (x, y + 14)) for y in range(27, 92, 16))
    return {"p1": flags(4, 1) + flags(w - 4, -1), "p2": flags(36, -1) + flags(w - 36, 1), "s3": (f"M1.500 24V96M{w - 1.5} 24V96M39 24V96M{w - 39} 24V96", 4), "p3": lozenge(c, 87, 6)}


def hourglass(w, c):
    side = lambda s: poly((c + s * 51, 30), (c + s * 51, 90), (c + s * 14, 60)) + poly((c + s * 51, 45), (c + s * 51, 75), (c + s * 32, 60))
    return {"p1": triangle(c, 26, 36, 32) + triangle(c, 33, 19, 16) + triangle(c, 94, 36, -32) + triangle(c, 87, 19, -16), "p3": side(1) + side(-1) + triangle(c, 33, 9, 8) + triangle(c, 87, 9, -8), "p2": lozenge(c, 60, 8)}


def four(w, c):
    spots = [(x, y) for x in (c - 26, c + 26) for y in (43, 77)]
    return {"p2": "".join(lozenge(x, y, 22, 16) + lozenge(x, y, 14, 10) for x, y in spots), "p3": "".join(lozenge(x, y, 8, 6) for x, y in spots),
            "p1": "".join(lozenge(x, y, 5) for x in (c, c - 47, c + 47) for y in (27, 60, 93))}


def beads(w, c):
    row = lambda y, shift: "".join(lozenge(c + 15 * k + shift, y, 6.5) for k in range(-4, 5))
    return {"p1": row(35, 0) + row(85, 0), "p3": row(60, 7.5), "s2": ("".join(f"M0 {y}H{w}" for y in (45, 50, 70, 75)), 2.5)}


def tiles(w, c):
    spots = [(i, j) for i in range(10) for j in range(6) if (i + j) % 2]
    tile = lambda i, j: box(c - 55 + 11 * i, 27 + 11 * j, 11, 11)
    return {"p1": "".join(tile(i, j) for i, j in spots if (i - j) % 4 == 1), "p2": "".join(tile(i, j) for i, j in spots if (i - j) % 4 == 3)}


def tent(w, c):
    line = lambda y: open_line((c - 60, y + 78), (c, y), (c + 60, y + 78))
    return {"s1": (line(14) + line(68), 9), "s2": (line(32) + line(86), 9), "s3": (line(50), 9)}


def spears(w, c):
    return {"p1": triangle(c, 27, 17, 15) + triangle(c, 63, 17, 15), "p3": triangle(c, 45, 17, 15) + triangle(c, 81, 17, 15), "p2": "".join(lozenge(c + s * 17, y, 5) for s in (1, -1) for y in (42, 60, 78))}


def bows(w, c):
    bow = lambda x, y, r: poly((x - r, y - r * .6), (x, y), (x - r, y + r * .6)) + poly((x + r, y - r * .6), (x, y), (x + r, y + r * .6))
    column = lambda x, ys: "".join(bow(x, y, 17) for y in ys)
    return {"p1": column(20, (37, 83)) + column(w - 20, (37, 83)) + column(c, (60,)), "p3": column(20, (60,)) + column(w - 20, (60,)) + column(c, (37, 83)),
            "p2": "".join(lozenge(x, y, 5) for x in (20, c, w - 20) for y in (48.5, 71.5))}


def stripes(w, c):
    line = lambda x: f"M{x} 104l90 -90"
    return {"s1": (line(-74) + line(-26) + line(22) + line(70), 9), "s3": (line(-50) + line(-2) + line(46), 3.5),
            "p2": "".join(lozenge(x + t, 104 - t, 6) for x in (-50, -2, 46) for t in (8, 26, 44, 62, 80))}


def border(kind: str, width: int, x: int):
    """The band at the top of a letter, mirrored at the bottom. It runs on from one letter to the next."""
    both = lambda draw: draw(lambda y: y) + draw(lambda y: 120 - y)
    steps = lambda size: ((k, k * size - x % (2 * size)) for k in range(int(width / size) + 4))
    bars = lambda *ys: both(lambda f: "".join(poly((0, f(a)), (width, f(a)), (width, f(b)), (0, f(b))) for a, b in ys))
    if kind == "teeth":
        return {"p1": bars((3, 6), (20, 23)), "p2": both(lambda f: "".join(poly((at, f(9)), (at + 8, f(9)), (at + 4, f(18))) for _, at in steps(8)))}
    if kind == "zigzag":
        return {"p3": bars((2, 5), (20, 22)), "s2": (both(lambda f: open_line(*((at, f(9 if k % 2 else 16)) for k, at in steps(7)))), 3.5)}
    if kind == "checks":
        return {"p1": bars((2, 5), (19, 22)), "p3": both(lambda f: "".join(poly((at, f(y)), (at + 5, f(y)), (at + 5, f(y + 5)), (at, f(y + 5))) for k, at in steps(5) for y in (7 + 5 * (k % 2),)))}
    if kind == "slashes":
        return {"p3": bars((3, 5), (20, 22)), "p2": both(lambda f: "".join(poly((at, f(18)), (at + 5, f(18)), (at + 11, f(7)), (at + 6, f(7))) for _, at in steps(11)))}
    return {"p2": bars((3, 6), (20, 22)), "p1": both(lambda f: "".join(lozenge(at, f(13), 5) for _, at in steps(12)))}


BELTS = {
    "ESTIN": [("teeth", fringed), ("teeth", waves), ("teeth", hourglass), ("teeth", branch), ("teeth", checks)],
    "MATERIALS": [("zigzag", bows), ("zigzag", nested), ("zigzag", ladders), ("zigzag", combs), ("zigzag", star), ("zigzag", field), ("zigzag", net), ("zigzag", stripes), ("zigzag", stairs)],
    "INSIDE": [("checks", chain), ("checks", crossed), ("checks", twins), ("checks", snake), ("checks", halves), ("checks", pyramids)],
    "YOUR AI": [("slashes", beads), ("slashes", four), ("slashes", columns), ("slashes", tiles), ("beads", tent), ("beads", spears)],
}


def cuts() -> str:
    """The shape of each letter, used to cut its motif."""
    return "".join(f'<clipPath id="cut-{name}"><path clip-rule="evenodd" d="M{points.replace(" ", "L")}Z{hole}"/></clipPath>' for name, (_, points, hole) in LETTERS.items())


PATTERNS: list[str] = []  # one per word, kept apart because title.js adds them only when they are needed


def word(text: str) -> str:
    paths, width = letters(text)
    svg = f'viewBox="0 0 {width} 120" fill-rule="evenodd" aria-hidden="true"'
    x, belt, motifs = 0, "", iter(BELTS[text])
    for letter in text:
        if letter == " ":
            x += 36
            continue
        wide = LETTERS[letter][0]
        edge, motif = next(motifs)
        shapes = ""
        for part in (motif(wide, wide / 2), border(edge, wide, x)):
            if shapes:  # the border covers what runs out of the motif
                shapes += f'<path d="{box(0, 0, wide, 24)}{box(0, 96, wide, 24)}"/>'
            for name, d in part.items():
                shapes += f'<path class="{name}" d="{d}"/>' if isinstance(d, str) else f'<path class="{name}" stroke-width="{d[1]}" d="{d[0]}"/>'
        belt += f'<g transform="translate({x})" clip-path="url(#cut-{letter})">{shapes}</g>'
        x += wide + 11
    PATTERNS.append(f'<svg class="weave" {svg}>{belt}</svg>')
    return f'<span class="word"><svg {svg}>{paths}</svg></span>'


# ---- the small signs behind the page ----
# Each sign is about 2 * r wide, centered on (x, y), and returns its filled shapes and its lines.
def sign_eye(x, y, r):
    return lozenge(x, y, r * .3), lozenge(x, y, r) + lozenge(x, y, r * .62)


def sign_branch(x, y, r):
    return lozenge(x, y - r * .95, r * .16), open_line((x, y - r * .7), (x, y + r)) + "".join(open_line((x - r * .55, y + k * r - r * .42), (x, y + k * r), (x + r * .55, y + k * r - r * .42)) for k in (-.2, .15, .5, .85))


def sign_waves(x, y, r):
    return "", "".join(open_line(*((x - r * 1.25 + k * r * .5, y + d + (-r * .28 if k % 2 else r * .28)) for k in range(6))) for d in (-r * .5, 0, r * .5))


def sign_cross(x, y, r):
    return "".join(lozenge(x + a * r * .72, y + b * r * .72, r * .15) for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0))), open_line((x - r * .7, y - r * .7), (x + r * .7, y + r * .7)) + open_line((x + r * .7, y - r * .7), (x - r * .7, y + r * .7))


def sign_glass(x, y, r):
    return triangle(x, y - r * .72, r * .34, r * .42) + triangle(x, y + r * .72, r * .34, -r * .42), poly((x - r * .8, y - r), (x + r * .8, y - r), (x - r * .8, y + r), (x + r * .8, y + r))


def sign_comb(x, y, r):
    return "", open_line((x - r, y), (x + r, y)) + "".join(open_line((x + k * r * .4, y - r * .6), (x + k * r * .4, y + r * .6)) for k in range(-2, 3))


def sign_fringed(x, y, r):
    return lozenge(x, y, r * .24), lozenge(x, y, r * .66) + "".join(open_line((x + a * t * r, y + b * (.66 - t) * r), (x + a * (t + .24) * r, y + b * (.9 - t) * r)) for t in (.1, .33, .56) for a in (1, -1) for b in (1, -1))


def sign_roof(x, y, r):
    return lozenge(x, y - r * .85, r * .14), "".join(open_line((x - r * .8, y + d + r * .45), (x, y + d - r * .25), (x + r * .8, y + d + r * .45)) for d in (-r * .25, r * .12, r * .49))


def sign_steps(x, y, r):
    side = [(3, 0), (3, 1), (2, 1), (2, 2), (1, 2), (1, 3)]
    outline = side + [(-a, b) for a, b in reversed(side)] + [(-a, -b) for a, b in side] + [(a, -b) for a, b in reversed(side)]
    return lozenge(x, y, r * .22), poly(*((x + a * r / 3, y + b * r / 3) for a, b in outline))


def signs() -> str:
    """A tile of scattered signs for the background, as a CSS url()."""
    spots = ((sign_eye, 65, 65), (sign_waves, 238, 88), (sign_branch, 410, 60), (sign_cross, 150, 205), (sign_steps, 330, 222), (sign_comb, 476, 196),
             (sign_glass, 60, 345), (sign_fringed, 236, 352), (sign_roof, 408, 372), (sign_waves, 140, 470), (sign_eye, 322, 486), (sign_cross, 480, 490))
    fills, lines = zip(*(sign(x, y, 21) for sign, x, y in spots))
    tile = ("<svg xmlns='http://www.w3.org/2000/svg' width='520' height='520'>"
            f"<path fill-rule='evenodd' d='{''.join(fills)}'/><path fill='none' stroke='#000' stroke-width='2.2' d='{''.join(lines)}'/></svg>")
    return 'url("data:image/svg+xml,' + tile.replace("#", "%23").replace("<", "%3C").replace(">", "%3E") + '")'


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
    "github": "M3.500 1.500h6v6H8v9h1.500v6h-6v-6H5v-9H3.500ZM15 3.500h6v6h-1.500v4L8 17.500v-3.300l8.500-2.900V9.500H15Z",
    "site": "M2 3 22 2.500 21.500 21 2.500 21.500ZM5 9.500v8.500l13.500-.3V9.300Z",
    "server": "M2 3 22 2 21.500 10.500 2.500 11ZM5 5.500v2.500h3.500V5.500ZM2.500 13 21.500 13.500 22 22 2 21ZM5 15.700v2.500h3.500v-2.500Z",
    "computer": "M4 3 20 2.500 20.500 15 3.500 15ZM6.500 5.500v7h11v-7ZM1.500 17 22.500 17 21 21.500 3 21.500Z",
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


def pane(name: str, seed: int) -> str:
    """An icon in a window of the school: blue glass in a dark frame, on a brick-red ledge."""
    glass = "".join(f'<path class="g{"2" if tone == 0 else "3" if tone == 1 else "1"}" style="--i:{column + row}" d="{box(40 * column + 1.5, 42 * row + 1.5, 37, 39)}"/>'
                    for row in range(4) for column in range(6) for tone in ((3 * column + 5 * row + column * row + 2 * seed) % 5,))
    return (f'<svg class="window" viewBox="-9 0 258 188" aria-hidden="true"><g clip-path="url(#frame)"><path class="frame" d="M0 0H240V168H0Z"/>{glass}</g>'
            f'<path class="ledge" d="M-8 172 248 170.500 249 179.500-9 181Z"/><g transform="translate(74 38) scale(3.830)"><path class="sign {name}" fill-rule="evenodd" d="{ICONS[name]}"/></g></svg>')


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
        panels.append(f'<article id="{key}"><h3>{logo(mark)}{name}</h3><p>{note}</p>{listed}{box}'
                      + ("" if key == "gemini" else f'<button class="btn" type="button" data-copy="{copied}">{icon("copy")}<span>{label}</span></button>') + "</article>")
    return f'<ul class="sockets">{sockets}</ul><div class="panels">{"".join(panels)}</div>'


# ---- modules ----
KINDS = (("lecture", "Lectures"), ("td", "TD"), ("tp", "TP"), ("exam", "Exams"), ("correction", "Corrections"))


def modules(documents) -> str:
    count = Counter((d["subject"], d["type"]) for d in documents)
    cell = lambda n: f"<td>{n}</td>" if n else '<td class="none">0</td>'
    rows = "".join(f'<tr><th scope="row"><span>{icon(subject)}{subject.replace("-", " ").title()}</span></th>'
                   + "".join(cell(count[subject, kind]) for kind, _ in KINDS) + "</tr>"
                   for subject in sorted({d["subject"] for d in documents}))
    heads = "".join(f'<th scope="col">{name}</th>' for _, name in KINDS)
    return f'<table><thead><tr><th scope="col">2CS, semester 1</th>{heads}</tr></thead><tbody>{rows}</tbody></table>'


# ---- animated demo (demo.js plays it) ----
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

PAUSE = '<button type="button" class="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="bars-icon" d="M5 3h5v18H5ZM14 3h5v18h-5Z"/><path class="play-icon" d="M6 2 21 12 6 22Z"/></svg><span>Pause</span></button>'

DEMO = f"""<ol class="plain">{PLAIN}</ol>
    <div id="demo" class="demo" role="group" aria-label="Animated demo" hidden>
      <div class="demo-top">
        <div class="steps-nav">{NAV}</div>
        <div class="controls">
          {PAUSE}
          <button type="button" class="sound" aria-pressed="false"><svg viewBox="0 0 30 24" aria-hidden="true"><path d="M2 8h6l7-6v20l-7-6H2Z"/><path class="waves" d="M19 8q3 4 0 8M23 4q7 8 0 16"/><path class="mute" d="M20 8l8 8M28 8l-8 8"/></svg><span>Sound off</span></button>
        </div>
      </div>
      <div class="stage" aria-hidden="true">
        <p class="say">Copy one address.</p>
        <div class="screen">
          <div class="pane p-copy"><p class="big-address">{URL.removeprefix("https://").replace("/mcp", "<wbr>/mcp")}</p><span class="btn do-copy">{icon("copy")}<span>Copy the address</span></span></div>
          <div class="pane p-app win">{BAR.format("Your AI app")}<div class="in">
            <div class="marks">{"".join(map(logo, ("claude", "openai", "grok", "mistral", "cursor", "vscode")))}</div><h3>Add a connector</h3>
            <div class="field"><span>Name</span><p class="f-name"><code>ESTIN materials</code></p></div>
            <div class="field"><span>Server address</span><p class="f-url"><code>{URL.replace("workers.dev", "<wbr>workers.dev")}</code></p></div>
            <span class="btn do-add">Add</span></div></div>
          <div class="pane p-web win">{BAR.format("Your browser")}<div class="in">
            <div class="view v-consent"><h3>Connect to ESTIN materials?</h3><p>It can read the course material.<br>It cannot change anything.</p><span class="btn do-continue">{logo("google")}Continue with Google</span></div>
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
        <svg class="hint" viewBox="0 0 40 48"><path d="M5 3 36 27 21 29 29 44 21 47 14 32 4 42Z"/></svg>
      </div>
      <p class="fine">Demo with sample answers.</p>
    </div>"""

# ---- the map of the service (map.js plays it) ----
WIRES = ("app door", "door server", "server database", "server google", "computer database")
# name, icon, boxes on the way, where on the way each step happens, steps
ROUTES = (
    ("You ask", "ask", "app door server database server door app", "0 1 2 3",
     ("Your AI sends its search to our address.", "The relay passes it to the server.", "The server checks its key, then runs one of three tools: search, list or read.",
      "The database finds the best pages. Your AI gets them with the document and page number.")),
    ("You sign in", "key", "app door server google server door app", "0 3 4 6",
     ("Once, your AI app opens our sign-in page.", "You choose your school account at Google. Your password stays there.", "The server checks that Google confirmed an @estin.dz account.",
      "Your app gets its own key. You can cancel it when you want.")),
    ("We add a course", "book", "computer database", "0 0 1",
     ("PDFs, slides, scans and recordings become clean text, page by page, with their formulas, tables and code.", "A script checks every file.",
      "Only what is new or changed goes to the database. Your AI can find it at once.")),
)


def service_map(documents: int, pages: int) -> str:
    boxes = (("app", "".join(map(logo, ("claude", "openai", "cursor"))), "Your AI", "Claude, ChatGPT or a coding agent", ""),
             ("door", icon("site"), "Website and relay", "estin-mcp.pages.dev", "Cloudflare Pages"),
             ("server", icon("server"), "Server", "Three tools, all read-only", "Cloudflare Worker"),
             ("database", icon("advanced-databases"), "Database", f"{documents} documents, {pages:,} pages", "Cloudflare D1"),
             ("google", logo("google"), "Google", "Only for the sign-in", ""),
             ("computer", icon("computer"), "Our computer", "Where courses are prepared", ""))
    drawn = "".join(f'<div class="box" data-box="{key}"><span class="badges" aria-hidden="true"></span><p class="signs">{mark}</p><h3>{name}</h3><p>{text}</p>{f"<small>{host}</small>" if host else ""}</div>'
                    for key, mark, name, text, host in boxes)
    wires = "".join(f'<path class="wire" data-ends="{ends}"/>' for ends in WIRES)
    nav = "".join(f'<button type="button">{icon(mark)}<span>{name}</span></button>' for name, mark, *_ in ROUTES)
    routes = "".join(f'<div class="route" data-path="{path}" data-stops="{stops}"><h3>{name}</h3><ol>{"".join(f"<li>{step}</li>" for step in steps)}</ol></div>' for name, _, path, stops, steps in ROUTES)
    return f"""<div id="map" class="map" role="group" aria-label="Map of the service">
    <div class="demo-top" hidden><div class="steps-nav">{nav}</div><div class="controls">{PAUSE}</div></div>
    <div class="board"><svg class="wires" aria-hidden="true">{wires}<path class="packet" d="M-8-10H4L9-5V11H-8Z"/></svg>{drawn}<div class="routes">{routes}</div></div>
  </div>"""


def assets() -> tuple[str, str, str]:
    """Writes the scripts and the headers. Returns the styles and the theme script, which go inside the page, and the name of the script file."""
    read = lambda path: (HERE / path).read_text(encoding="utf-8")
    style = re.sub(r"/\*.*?\*/", "", read("style.css"), flags=re.S).strip().replace("url(signs.svg)", signs())
    theme = read("scripts/theme.js").strip()
    (OUT / "theme.js").write_text(theme + "\n", encoding="utf-8", newline="\n")  # for the sign-in pages
    script = '"use strict";\n' + "".join(f"(() => {{\n{read(f'scripts/{name}.js')}}})();\n" for name in ("title", "copy", "demo", "map", "feedback", "building"))
    # The name changes with the content, so browsers can keep the file for a year.
    name = f"site.{hashlib.sha256(script.encode()).hexdigest()[:10]}.js"
    for old in (OUT / "assets").glob("site.*.js"):
        old.unlink()
    (OUT / "assets" / name).write_text(script, encoding="utf-8", newline="\n")
    allow = lambda text: f"'sha256-{base64.b64encode(hashlib.sha256(text.encode()).digest()).decode()}'"
    (OUT / "_headers").write_text(read("headers.txt").format(script=allow(theme), style=allow(style)), encoding="utf-8", newline="\n")
    return style, theme, name


def head(title: str, description: str) -> str:
    style, theme, script = assets()
    return (f'<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title>'
            f'<meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}">'
            '<meta name="theme-color" content="#FFFFFF"><link rel="icon" href="/icon.svg"><link rel="preload" href="/fonts/DarkerGrotesque-600-900.woff2" as="font" type="font/woff2" crossorigin>'
            f'<style>{style}</style><script>{theme}</script><script src="/assets/{script}" defer></script></head>\n')


def main():
    documents = json.loads((ROOT / "data" / "index.json").read_text(encoding="utf-8"))
    pages = sum(path.read_text(encoding="utf-8").count("<!-- p. ") for path in (ROOT / "data").rglob("*.md"))
    mark, _ = letters("E")
    (OUT / "icon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><path fill="#1C4A9E" d="M12 0H172L192 24V180L176 192H0V14Z"/>'
                                  f'<g fill="#F6F2EB" transform="translate(50 36)">{mark}</g></svg>', encoding="utf-8", newline="\n")
    page = head("ESTIN materials, inside your AI", "Connect Claude, ChatGPT or your coding agent to ESTIN lectures, TDs, TPs, past exams and corrections.") + f"""<body>
<header class="hero wrap">
  <svg class="defs" aria-hidden="true"><clipPath id="frame"><path d="M1 3 239 0 240 166 0 168Z"/></clipPath></svg>
  <button class="theme" type="button" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 2.5a9.5 9.5 0 0 1 0 19Z"/></svg><b class="sr">Colors: </b><span>Black</span></button>
  <h1><span class="sr">ESTIN materials, inside your AI</span><span class="words first">{word("ESTIN")}{word("MATERIALS")}</span><span class="words">{word("INSIDE")}{word("YOUR AI")}</span></h1>
  <p class="lead">Your AI can read our lectures, TDs, TPs and past exams, and answer the way our professors teach.</p>
  <div class="address"><p id="address">{URL}</p><button class="btn" type="button" data-copy="address">{icon("copy")}<span>Copy the address</span></button></div>
  <p class="fine">100% free, with your @estin.dz account.</p>
</header>
<main>
<section class="connect wrap" id="connect"><h2>Plugs into your AI</h2>
  {apps()}
  <p class="fine">Another app? Add the address as a remote (HTTP) MCP server. If it cannot open the sign-in page, <a href="/token">create a token</a>.</p>
</section>
<section class="how wrap"><h2>Four steps</h2>
    {DEMO}
</section>
<section class="courses wrap"><details><summary><span>See the modules</span><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6 12 17 22 6"/></svg></summary>
{modules(documents)}
<p>The other years and the specialities are not covered yet. <a href="#feedback">Have files to share?</a></p></details></section>
<svg class="roof" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true"><path class="wall" d="M0 11Q720 65 1440 7V80H0Z"/><path class="ledge" d="M0 4Q720 58 1440 0V14Q720 73 0 18Z"/></svg>
<section class="security" id="security"><div class="wrap"><h2>Security</h2><dl>
  <div>{pane("student", 0)}<dt>Only ESTIN students</dt><dd>Google confirms your @estin.dz account. The server never sees your password.</dd></div>
  <div>{pane("eye", 1)}<dt>It can only read</dt><dd>It cannot change anything, and it gets no access to your email, Drive or Elearn.</dd></div>
  <div>{pane("quiet", 2)}<dt>Your questions are not kept</dt><dd>The server keeps your school address with your connection, and counts its use without names.</dd></div>
  <div>{pane("leave", 3)}<dt>Leave when you want</dt><dd><a href="/disconnect">Disconnect every app</a> and cancel your token.</dd></div>
</dl></div></section>
<section class="inside wrap" id="inside"><h2>How it works inside</h2>
  {service_map(len(documents), pages)}
  <p class="fine">The online part runs on Cloudflare's free plan. <a href="{REPO}">Read the code on GitHub</a>.</p>
</section>
<section class="tell wrap" id="feedback"><details><summary class="btn">{icon("tell")}<span>Send feedback</span></summary>
<h2>Something wrong or missing?</h2><p>An AI can be wrong, and so can a course. Tell us, so we can fix it.</p>
<form action="/feedback" method="post">
  <label>What is it about?<select name="kind" required><option value="mistake">A mistake in a course or exam</option><option value="missing">A missing document</option><option value="files">I have files to share</option><option value="problem">Something does not work</option><option value="idea">An idea</option></select></label>
  <label>Course or document <small>(optional)</small><input name="about" maxlength="200"></label>
  <label class="wide">Message<textarea name="message" required minlength="5" maxlength="2000"></textarea></label>
  <label class="wide">How to reach you <small>(optional)</small><input name="contact" maxlength="100"></label>
  <div class="trap" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
  <button class="btn wide">{icon("tell")}<span>Send</span></button>
  <p class="sent wide" role="status"></p>
</form></details></section>
</main>
<footer class="wrap"><a href="{PORTFOLIO}">{icon("portfolio")}Portfolio</a><a href="{REPO}">{icon("github")}GitHub</a><a href="{ELEARN}">{icon("fetch")}elearn-mcp</a><a href="#feedback">{icon("tell")}Feedback</a><a href="/token">{icon("key")}Access token</a><a href="/disconnect">{icon("leave")}Disconnect</a></footer>
<template id="weave"><svg class="defs" aria-hidden="true">{cuts()}</svg>{"".join(PATTERNS)}</template>
</body></html>
"""
    (OUT / "index.html").write_text(page, encoding="utf-8", newline="\n")
    print(f"Built {OUT / 'index.html'} with {len(documents)} documents")


main()
