"""Turn the layers from render.mjs into two-tone woodcut prints, as vector shapes: python woodcut.py <layers folder> <output folder> <names>"""
import json
import sys
from pathlib import Path

import numpy as np
import potrace
from PIL import Image

SCALE = .75  # of the size of the layers
FINE = {"lock": 17, "books": 17}  # carved lines per unit of the scene; fewer when the camera is far
GRAIN = {"read"}  # drawings printed on a block with a wood background


def resize(a, shape, method=Image.BICUBIC):
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize((shape[1], shape[0]), method))


def blur(a, sigma):
    a = a.astype(np.float32)
    reach = max(1, int(sigma * 3 + .5))
    kernel = np.exp(-np.arange(-reach, reach + 1) ** 2 / (2 * sigma**2)).astype(np.float32)
    kernel /= kernel.sum()
    for axis in (0, 1):
        wide = np.pad(a, [(reach, reach) if i == axis else (0, 0) for i in (0, 1)], mode="edge")
        size = a.shape[axis]
        a = sum(k * wide.take(range(i, i + size), axis) for i, k in enumerate(kernel))
    return a


def spread(a, best=np.maximum, corners=True):
    """Largest value among each pixel and its neighbours."""
    wide = np.pad(a, 1, mode="edge")
    out = a
    for y, x in ((0, 1), (2, 1), (1, 0), (1, 2)) + (((0, 0), (0, 2), (2, 0), (2, 2)) if corners else ()):
        out = best(out, wide[y:y + a.shape[0], x:x + a.shape[1]])
    return out


def distance(mask, limit):
    """Distance to the mask, measured up to a limit, by growing it one pixel at a time."""
    far = np.where(mask, 0, limit).astype(np.float32)
    grown = mask
    for step in range(1, int(limit)):
        bigger = spread(grown, np.logical_or, corners=step % 2 == 0)
        far[bigger & ~grown] = step * .92
        grown = bigger
    return far


def noise(shape, cell, seed, octaves=3):
    """Smooth noise in -1..1. cell is (vertical, horizontal) size of its features."""
    rng = np.random.default_rng(seed)
    out = np.zeros(shape, np.float32)
    for o in range(octaves):
        small = [max(2, round(n / c * 2**o)) for n, c in zip(shape, cell)]
        out += resize(rng.standard_normal(small), shape) / 2**o
    return out / np.abs(out).max()


def wave(phase):
    """0 on a carved line, 1 between two."""
    return np.abs((phase % 1) * 2 - 1)


def load(folder, name):
    size = json.loads((folder / f"{name}.json").read_text())
    raw = np.frombuffer((folder / f"{name}.raw").read_bytes(), np.uint8).reshape(4, size["h"], size["w"], 4)[:, ::-1].astype(np.float32)
    tone, ident = raw[0, ..., 0] / 255, np.round(raw[0, ..., 1] / 255 * 32)
    carve = ((raw[1, ..., 0] + raw[1, ..., 1] / 255) / 255 - .5) * 8
    depth = (raw[2, ..., 0] + raw[2, ..., 1] / 255) / 255 * 14
    return tone, ident, carve, depth, raw[3, ..., :3] / 127.5 - 1, raw[0, ..., 2] > 0


def wood(shape, seed=5):
    """Vertical grain with two knots. True where there is ink."""
    h, w = shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x = x + noise(shape, (h / 2.2, w / 5), seed) * w * .035
    field = x / w * 40
    for cx, cy, size in ((.1, .24, .035), (.91, .13, .028)):  # the grain flows around each knot
        dx, dy = (x - cx * w) / (size * w), (y - cy * h) / (size * w * 1.9)
        r = np.hypot(dx, dy) + 1e-6
        field = np.where(r < 1, r * 2.6 + .3, field - dx * size * 40 / np.maximum(r, 1) ** 2)
    line = wave(field)
    width = .30 + .26 * noise(shape, (h / 7, w / 60), seed + 1) + .12 * noise(shape, (h / 60, w / 90), seed + 2)
    return line > width


def cut(folder, name):
    tone, ident, carve, depth, normal, solid = load(folder, name)
    size = [int(n * SCALE) for n in tone.shape]
    zoom = lambda a, method=Image.BILINEAR: resize(a, size, method)
    # Edges first, on the clean layers at half size.
    mask, ident2, depth, normal = (a[::2, ::2] for a in (solid, ident, depth, normal))
    part = (spread(ident2) != spread(ident2, np.minimum)) & mask
    jump = (spread(depth) - spread(depth, np.minimum)) > .09
    fold = sum(spread(normal[..., i]) - spread(normal[..., i], np.minimum) for i in range(3)) > 1.1
    edge = zoom(blur(((part | jump | fold) & mask).astype(np.float32), 1.0))
    solid = zoom(solid.astype(np.float32)) > .5
    tone = zoom(blur(tone, 2.4))
    bright = zoom((ident == 4).astype(np.float32)) > .5
    dark = zoom((ident == 3).astype(np.float32)) > .5
    carve = zoom(carve, Image.NEAREST)
    shape = tone.shape
    unit = shape[1] / 1000  # sizes below are for a print 1000 wide

    # A gouge leaves tapered cuts: line width follows the light, and breaks up along the way.
    phase = carve * FINE.get(name, 11) + noise(shape, (90 * unit, 90 * unit), 1) * .5
    rough = noise(shape, (26 * unit, 26 * unit), 2) * .16 + noise(shape, (7 * unit, 7 * unit), 3) * .06
    light = np.clip((tone + rough - .20) / .42, 0, 1)
    paper = wave(phase) < light * 1.08
    paper |= light > .93
    paper &= light > .10

    line = blur(edge, 1.6 * unit)
    paper &= ~(line > .13 + .07 * noise(shape, (30 * unit, 30 * unit), 4))
    # Where both sides are black, the edge itself is carved, so shapes stay readable in the dark.
    black = blur(paper.astype(np.float32), 9 * unit) < .16
    paper |= black & (line > .42 + .12 * noise(shape, (30 * unit, 30 * unit), 11))
    paper = (paper | bright) & ~dark

    # Paper left around the figure, then the block.
    far = distance(solid, 34 * unit)
    outline = far < (4.5 + 2 * noise(shape, (40 * unit, 40 * unit), 6)) * unit
    if name in GRAIN:
        halo = far < (21 + 8 * noise(shape, (60 * unit, 60 * unit), 7)) * unit
        around = halo | ~wood(shape)
    else:
        around = np.ones(shape, bool)
    paper = np.where(solid, paper, around & ~outline)

    # Uneven ink and soft wood: ragged edges, pinholes, stray specks.
    soft = blur(paper.astype(np.float32), 1.5 * unit)
    grit = noise(shape, (3.2 * unit, 3.2 * unit), 8, 2)
    streak = noise(shape, (60 * unit, 2.6 * unit), 9, 2)
    ink = soft < .5 + grit * .20
    ink &= ~((grit > .62) & (streak > .12))
    ink = np.clip((blur(ink, .7) - .5) * 2.2 + .5, 0, 1)
    if name in GRAIN:  # the block's own ragged border
        y, x = np.mgrid[0:shape[0], 0:shape[1]]
        border = np.minimum.reduce([x, y, shape[1] - 1 - x, shape[0] - 1 - y]) / unit
        shown = border > 5 + 4 * noise(shape, (25 * unit, 25 * unit), 10)
    else:  # the figure with a rim of paper, so it can stand on black
        shown = far < (15 + 5 * noise(shape, (60 * unit, 60 * unit), 7)) * unit
    return ink, blur(shown, .7)


INK, PAPER = "#17110D", "#E8C394"


def trace(mask, smallest):
    """Outline a mask as one SVG path, in whole pixels relative to the last point."""
    out = []
    for curve in potrace.Bitmap(~mask).trace(turdsize=smallest, alphamax=1.0, opttolerance=.5):
        x, y = round(curve.start_point.x), round(curve.start_point.y)
        out.append(f"M{x} {y}")
        for segment in curve.segments:
            points = (segment.c,) if segment.is_corner else (segment.c1, segment.c2)
            steps = [(round(p.x) - x, round(p.y) - y) for p in (*points, segment.end_point)]
            if segment.is_corner:
                (ax, ay), (bx, by) = steps
                steps = [(ax, ay), (bx - ax, by - ay)]
            out.append(("l" if segment.is_corner else "c") + " ".join(f"{a} {b}" for a, b in steps).replace(" -", "-"))
            x, y = round(segment.end_point.x), round(segment.end_point.y)
        out.append("z")
    return "".join(out)


def save(path, ink, shown):
    height, width = ink.shape
    ink, shown = ink > .5, shown > .5
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" fill-rule="evenodd">'
                    f'<path fill="{PAPER}" d="{trace(shown, 40)}"/><path fill="{INK}" d="{trace(ink & shown, 7)}"/></svg>', encoding="utf-8", newline="\n")
    print(path.name, width, height, path.stat().st_size // 1024, "KB")


def main():
    source, target = Path(sys.argv[1]), Path(sys.argv[2])
    for name in sys.argv[3:]:
        if name == "grain":  # a bare block, for backgrounds
            block = blur(wood((1500, 1000), 12).astype(np.float32), 1.2)
            save(target / "grain.svg", block, np.ones(block.shape))
        elif name == "icon":  # the robot's head
            ink, shown = (layer[30:560, 480:1010].copy() for layer in cut(source, "give"))
            shown[-24:] = 0  # the neck
            save(target / "icon.svg", ink, shown)
        else:
            save(target / f"{name}.svg", *cut(source, name))


main()
