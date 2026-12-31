"""Make a rough Markdown draft and page images for every source, and the job list.

uv run --no-project --with pymupdf4llm==0.0.27 --with python-pptx python -I scripts/draft.py
"""
import json
import shutil
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW, WORK = ROOT / "raw", ROOT / "work"
OPENCODE = ("Cloud Computing/", "Fundamentals of Data Science/", "Project Management/", "Software Engineering/", "Technical English 2/")


def one(row: dict) -> dict:
    import pymupdf
    import pymupdf4llm

    source, path = row["source"], RAW / row["source"]
    kind = path.suffix.lower()
    job = {"source": source, "owner": "opencode" if source.startswith(OPENCODE + ("BDDA-Bouglimina/",)) or "Study-guide" in source else "claude"}
    stem = Path(source).with_suffix("")
    draft = WORK / "draft" / f"{stem.as_posix()}.md"
    draft.parent.mkdir(parents=True, exist_ok=True)
    if kind == ".pdf":
        pages = WORK / "pages" / stem
        pages.mkdir(parents=True, exist_ok=True)
        with pymupdf.open(path) as doc:
            job["pages"] = doc.page_count
            for n, page in enumerate(doc, 1):
                zoom = min(100 / 72, 1500 / max(page.rect.width, page.rect.height))
                page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom)).save(pages / f"p{n:03}.png")
            chunks = pymupdf4llm.to_markdown(doc, page_chunks=True, show_progress=False, ignore_images=True, graphics_limit=2000)
        text = "\n".join(f"<!-- p. {n} -->\n{c['text']}" for n, c in enumerate(chunks, 1))
        job["images"] = pages.relative_to(ROOT).as_posix()
    elif kind == ".pptx":
        from pptx import Presentation

        slides = Presentation(path).slides
        job["pages"] = len(slides)
        text = "\n".join(f"<!-- p. {n} -->\n" + "\n".join(s.text_frame.text for s in slide.shapes if s.has_text_frame) for n, slide in enumerate(slides, 1))
    elif kind == ".txt":
        text = path.read_text(encoding="utf-8", errors="replace")
    elif kind in (".jpg", ".png"):
        target = WORK / "pages" / source
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
        return job | {"images": target.relative_to(ROOT).as_posix()}
    else:
        return job | {"owner": "claude", "media": path.relative_to(ROOT).as_posix()}
    draft.write_text(text, encoding="utf-8")
    return job | {"draft": draft.relative_to(ROOT).as_posix()}


if __name__ == "__main__":
    rows = json.loads((WORK / "survey.json").read_text(encoding="utf-8"))
    with ProcessPoolExecutor(6) as pool:
        jobs = list(pool.map(one, rows))
    (WORK / "jobs.json").write_text(json.dumps(jobs, indent=1, ensure_ascii=False), encoding="utf-8")
    for owner in ("claude", "opencode"):
        mine = [j for j in jobs if j["owner"] == owner and "skip" not in j]
        print(owner, len(mine), "files,", sum(j.get("pages", 1) for j in mine), "pages")
