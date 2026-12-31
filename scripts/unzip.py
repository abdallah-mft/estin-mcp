"""Unpack the zips into raw/, refusing paths that would leave it. Run: python -I scripts/unzip.py SOURCE"""
import sys
import zipfile
from pathlib import Path

raw = (Path(__file__).parents[1] / "raw").resolve()
for archive in sorted(Path(sys.argv[1]).glob("*.zip")):
    target = raw / archive.stem
    with zipfile.ZipFile(archive) as z:
        for info in z.infolist():
            if not (target / info.filename).resolve().is_relative_to(target):
                raise SystemExit(f"unsafe path in {archive.name}: {info.filename}")
        z.extractall(target)
        print(archive.name, len(z.namelist()))
