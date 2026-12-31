"""List every source file with page counts and how many pages need to be read as images.

uv run --no-project --with pymupdf python -I scripts/survey.py
"""
import hashlib
import json
from pathlib import Path

import pymupdf

root = Path(__file__).parents[1]
rows, seen = [], {}
for path in sorted((root / "raw").rglob("*")):
    if not path.is_file():
        continue
    row = {"source": path.relative_to(root / "raw").as_posix(), "kb": round(path.stat().st_size / 1024)}
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest in seen:
        row["duplicate_of"] = seen[digest]
    else:
        seen[digest] = row["source"]
    if path.suffix.lower() == ".pdf":
        with pymupdf.open(path) as doc:
            row["pages"] = doc.page_count
            row["scanned"] = [n + 1 for n, page in enumerate(doc) if len(page.get_text().strip()) < 80 and page.get_images()]
    rows.append(row)
(root / "work" / "survey.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False), encoding="utf-8")
for r in rows:
    print(f"{r['source']} | {r.get('pages', '-')}p | scan {len(r.get('scanned', []))}" + (f" | DUP {r['duplicate_of']}" if "duplicate_of" in r else ""))
