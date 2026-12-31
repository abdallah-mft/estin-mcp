"""Check every cleaned file and write data/index.json.

python -I scripts/check.py [claude|opencode]
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
TYPES = {"lecture", "td", "tp", "exam", "correction", "summary", "project", "syllabus"}
SUBJECTS = {"cloud-computing", "data-analysis", "data-science", "problem-complexity", "project-management",
            "software-engineering", "technical-english", "advanced-databases"}
KEYS = ["id", "title", "year", "semester", "subject", "type", "solved", "exam_year", "language", "source"]


def value(text: str):
    text = re.sub(r"\s+#.*$", "", text).strip()
    if text.startswith('"'):
        return text.strip('"')
    return {"null": None, "true": True, "false": False}.get(text, int(text) if text.isdigit() else text)


def front(text: str) -> tuple:
    match = re.match(r"---\n(.*?)\n---\n(.*)", text, re.S)
    if not match:
        return None, text
    meta, key = {}, None
    for line in match[1].splitlines():
        if line.lstrip().startswith("- "):
            meta.setdefault(key, []).append(value(line.lstrip()[2:]))
        elif ":" in line:
            key, rest = line.split(":", 1)
            meta[key] = value(rest) if rest.strip() else []
    return meta, match[2]


def words(text: str) -> set:
    flat = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return set(re.findall(r"[a-z]{4,}", flat))


def main() -> int:
    jobs = {j["source"]: j for j in json.loads((ROOT / "work" / "jobs.json").read_text(encoding="utf-8"))}
    owner = sys.argv[1] if len(sys.argv) > 1 else None
    index, errors, warnings, covered = [], [], [], set()
    for path in sorted(DATA.rglob("*.md")):
        name = path.relative_to(DATA).with_suffix("").as_posix()
        meta, body = front(path.read_text(encoding="utf-8"))
        if meta is None or [k for k in KEYS if k not in meta]:
            errors.append(f"{name}: front matter missing {KEYS if meta is None else [k for k in KEYS if k not in meta]}")
            continue
        sources = meta["source"]
        unknown = [s for s in sources if s not in jobs]
        covered.update(sources)
        if unknown:
            errors.append(f"{name}: unknown source {unknown}")
            continue
        if owner and jobs[sources[0]]["owner"] != owner:
            continue
        if meta["id"] != name:
            errors.append(f"{name}: id is {meta['id']}")
        if meta["type"] not in TYPES or meta["subject"] not in SUBJECTS or meta["subject"] != path.parent.name:
            errors.append(f"{name}: bad type or subject")
        if (meta["type"] in {"td", "tp", "exam", "correction"}) != isinstance(meta["solved"], bool):
            errors.append(f"{name}: solved must be true/false for td, tp, exam, correction, else null")
        pages = sum(jobs[s].get("pages", 1) for s in sources if not jobs[s]["source"].endswith(".txt"))
        found = {int(n) for n in re.findall(r"<!-- p\. (\d+) -->", body)}
        if missing := sorted(set(range(1, pages + 1)) - found):
            errors.append(f"{name}: no page marker for {missing}")
        original = "".join((ROOT / jobs[s]["draft"]).read_text(encoding="utf-8") for s in sources if "draft" in jobs[s])
        expected = words(original)
        if len(expected) > 40 and (match := len(expected & words(body)) / len(expected)) < 0.85:
            warnings.append(f"{name}: low word match {match:.0%}")
        index.append({k: meta[k] for k in KEYS if k != "source"} | {"file": path.relative_to(DATA).as_posix(), "source": sources})
    todo = [s for s, j in jobs.items() if s not in covered and "skip" not in j and (not owner or j["owner"] == owner)]
    if not owner:
        (DATA / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False), encoding="utf-8")
    for line in errors:
        print("ERROR", line)
    for line in warnings:
        print("WARN ", line)
    print(f"{len(index)} files checked, {len(errors)} errors, {len(warnings)} warnings, {len(todo)} sources still to do")
    for s in todo:
        print("TODO ", s)
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
