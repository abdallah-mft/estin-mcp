"""Write a rough transcript of each audio/video source to work/draft/<name>.md, locally.

uv run --no-project --with faster-whisper python -I scripts/transcribe.py
"""
import json
from pathlib import Path

from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parents[1]
jobs = json.loads((ROOT / "work/jobs.json").read_text(encoding="utf-8"))
model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
for job in jobs:
    if "media" not in job:
        continue
    segments, _ = model.transcribe(str(ROOT / job["media"]), vad_filter=True)
    out = ROOT / "work/draft" / Path(job["source"]).with_suffix(".md")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(s.text.strip() for s in segments), encoding="utf-8")
    print(job["source"], out.stat().st_size, flush=True)
