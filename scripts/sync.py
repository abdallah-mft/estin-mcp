"""Send new, changed and removed documents to the server's database. Unchanged ones are skipped.

    python -I scripts/check.py            (rebuilds data/index.json first)
    python -I scripts/sync.py             (the live database)
    python -I scripts/sync.py --local     (the database of `npm run dev`)
    python -I scripts/sync.py --dry-run   (only say what would change)
"""

import argparse
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT / "server"
DATA = ROOT / "data"
PART = 40_000  # characters returned by one get_document call: AI apps cut longer answers
PAGE_MAX = 20_000  # a longer page is stored in pieces: one SQL statement is limited to 100 KB
BATCH = 500_000  # characters sent to the database at once
FORMAT = "1"  # change it to send every document again after changing how they are stored


def wrangler(*args):
    command = ["node", str(SERVER / "node_modules/wrangler/bin/wrangler.js"), "d1", "execute", "DB", *args]
    done = subprocess.run(command, cwd=SERVER, capture_output=True, text=True, encoding="utf-8")
    if done.returncode:
        sys.exit(f"wrangler failed:\n{done.stdout[-2000:]}\n{done.stderr[-2000:]}")
    return done.stdout


def quote(value):
    if value is None:
        return "NULL"
    if isinstance(value, (bool, int)):
        return str(int(value))
    return "'" + str(value).replace("'", "''").replace("\0", "") + "'"


def pieces(text):
    """Split an oversized page, at a blank line when there is one."""
    while len(text) > PAGE_MAX:
        cut = text.rfind("\n\n", PAGE_MAX // 2, PAGE_MAX)
        cut = cut if cut > 0 else PAGE_MAX
        yield text[:cut].strip()
        text = text[cut:]
    yield text.strip()


def pages(markdown):
    """[(page number, part, text)] from a cleaned file."""
    body = re.sub(r"\A---\n.*?\n---\n", "", markdown, count=1, flags=re.S)
    chunks = re.split(r"<!-- p\. (\d+) -->", body)
    found = [(1, chunks[0])] if chunks[0].strip() else []
    found += [(int(number), text) for number, text in zip(chunks[1::2], chunks[2::2])]
    out, part, size = [], 1, 0
    for number, text in found:
        for piece in pieces(text):
            if not piece:
                continue
            if size and size + len(piece) > PART:
                part, size = part + 1, 0
            size += len(piece)
            out.append((number, part, piece))
    return out


def insert(doc, digest, markdown):
    rows = pages(markdown)
    if not rows:
        sys.exit(f"{doc['id']} has no text")
    columns = ("id", "title", "year", "semester", "subject", "type", "solved", "exam_year", "language")
    values = [doc[c] for c in columns] + [rows[-1][1], digest]
    yield f"INSERT INTO documents ({', '.join(columns)}, parts, hash) VALUES ({', '.join(map(quote, values))});"
    keywords = " ".join(filter(None, [doc["title"], doc["subject"].replace("-", " "), doc["type"], doc["exam_year"]]))
    for number, part, text in rows:
        values = ", ".join(map(quote, (doc["id"], part, number, keywords, text)))
        yield f"INSERT INTO pages (doc_id, part, page, keywords, body) VALUES ({values});"


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument("--local", action="store_true")
    options.add_argument("--dry-run", action="store_true")
    options.add_argument("--allow-removal", action="store_true", help="accept removing more than a tenth of the documents")
    options = options.parse_args()
    target = "--local" if options.local else "--remote"

    local = {}
    for doc in json.loads((DATA / "index.json").read_text(encoding="utf-8")):
        markdown = (DATA / doc["file"]).read_text(encoding="utf-8")
        meta = json.dumps(doc, sort_keys=True, ensure_ascii=False)
        local[doc["id"]] = (doc, hashlib.sha256(f"{FORMAT}\n{meta}\n{markdown}".encode()).hexdigest(), markdown)

    answer = json.loads(wrangler(target, "--json", "--command", "SELECT id, hash FROM documents"))
    live = {row["id"]: row["hash"] for row in answer[0]["results"]}

    new = [i for i in local if i not in live]
    changed = [i for i in local if i in live and live[i] != local[i][1]]
    removed = [i for i in live if i not in local]
    print(f"{len(new)} new, {len(changed)} changed, {len(removed)} removed, {len(local) - len(new) - len(changed)} unchanged")
    for label, ids in (("new", new), ("changed", changed), ("removed", removed)):
        for i in ids[:20]:
            print(f"  {label}: {i}")
        if len(ids) > 20:
            print(f"  ... and {len(ids) - 20} more")
    if options.dry_run or not (new or changed or removed):
        return
    if len(removed) > max(3, len(live) // 10) and not options.allow_removal:
        sys.exit("Too many documents would be removed. Check data/, or add --allow-removal.")

    # The database does not answer while it imports a file, so a big change goes in small files with a pause between
    # them. A document is never cut in two. If this stops halfway, run it again: it continues with what is missing.
    batches, size = [[]], 0
    for i in removed + changed + new:
        sql = [] if i in new else [f"DELETE FROM pages WHERE doc_id = {quote(i)};", f"DELETE FROM documents WHERE id = {quote(i)};"]
        sql += insert(*local[i]) if i in local else []
        length = sum(map(len, sql))
        if size and size + length > BATCH:
            batches.append([])
            size = 0
        batches[-1] += sql
        size += length
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "sync.sql"
        for number, sql in enumerate(batches, 1):
            if number > 1 and not options.local:
                time.sleep(3)
            file.write_text("\n".join(sql), encoding="utf-8", newline="\n")
            wrangler(target, "--yes", "--file", str(file))
            print(f"  sent {number} of {len(batches)}")
    print("Done.")


main()
