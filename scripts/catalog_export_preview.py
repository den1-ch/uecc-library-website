#!/usr/bin/env python3
"""
Phase 2 (website side): public catalog contract v2 — validator + interim generator.

  python3 scripts/catalog_export_preview.py build     # books_import.csv -> data/v2-preview/
  python3 scripts/catalog_export_preview.py validate  # validate data/v2-preview/ (or a given dir)

The Library Manager exporter (Java) must produce exactly the same layout; this
validator is the acceptance test for it:  validate <dir-with-catalog.json>

Layout:
  catalog.json            light index (list + search)
  books/<code>.json       full details per book
Privacy: no availability / copies / member / borrow fields are allowed anywhere.
"""
import csv
import json
import re
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_IN = ROOT / "catalog-import" / "books_import.csv"
DEFAULT_DIR = ROOT / "data" / "v2-preview"

INDEX_KEYS = {"c", "t", "a", "g", "y", "ci", "cv", "s", "v"}
INDEX_REQUIRED = {"c", "t", "a"}
DETAIL_KEYS = {"code", "isbn", "title", "author", "series", "volume", "publisher", "city",
               "year", "category", "description", "descriptionSourceUrl", "language",
               "cover", "addedAt"}
DETAIL_REQUIRED = {"code", "title", "author", "language"}
FORBIDDEN = re.compile(r"avail|copies|member|borrow|reader|loan|phone|email|contact", re.I)
CODE_RE = re.compile(r"^(B|LIB)-\d{5}$")
INDEX_GZIP_BUDGET = 100 * 1024


def build(out: Path) -> None:
    (out / "books").mkdir(parents=True, exist_ok=True)
    books, details = [], []
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    with CSV_IN.open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            if not r["title"]:
                continue  # empty titles wait for librarian fixes
            item = {"c": r["public_code"], "t": r["title"], "a": r["author"]}
            if r["series"]:
                item["s"] = r["series"]
            if r["volume"]:
                item["v"] = int(r["volume"])
            books.append(item)
            details.append({
                "code": r["public_code"], "isbn": None, "title": r["title"],
                "author": r["author"], "series": r["series"] or None,
                "volume": int(r["volume"]) if r["volume"] else None,
                "publisher": None, "city": None, "year": None, "category": None,
                "description": None, "descriptionSourceUrl": None,
                "language": "uk", "cover": None, "addedAt": now[:10],
            })
    (out / "catalog.json").write_text(json.dumps(
        {"schemaVersion": 2, "generatedAt": now, "genres": [], "books": books},
        ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for d in details:
        (out / "books" / f"{d['code']}.json").write_text(
            json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"built {len(books)} books -> {out}")


def validate(out: Path) -> int:
    errors = []
    idx = json.loads((out / "catalog.json").read_text(encoding="utf-8"))
    if idx.get("schemaVersion") != 2:
        errors.append("schemaVersion must be 2")
    if not isinstance(idx.get("genres"), list):
        errors.append("genres must be a list")
    seen = set()
    for i, b in enumerate(idx.get("books", [])):
        where = f"books[{i}] {b.get('c')}"
        if set(b) - INDEX_KEYS:
            errors.append(f"{where}: unknown keys {sorted(set(b) - INDEX_KEYS)}")
        if INDEX_REQUIRED - set(b):
            errors.append(f"{where}: missing {sorted(INDEX_REQUIRED - set(b))}")
        if not CODE_RE.match(str(b.get("c", ""))):
            errors.append(f"{where}: bad code")
        if b.get("c") in seen:
            errors.append(f"{where}: duplicate code")
        seen.add(b.get("c"))
        if not str(b.get("t", "")).strip():
            errors.append(f"{where}: empty title")
        g = b.get("g")
        if g is not None and not (isinstance(g, int) and 0 <= g < len(idx["genres"])):
            errors.append(f"{where}: genre index out of range")
        detail = out / "books" / f"{b.get('c')}.json"
        if not detail.exists():
            errors.append(f"{where}: missing detail file")
            continue
        d = json.loads(detail.read_text(encoding="utf-8"))
        if set(d) - DETAIL_KEYS:
            errors.append(f"{where}: detail unknown keys {sorted(set(d) - DETAIL_KEYS)}")
        if DETAIL_REQUIRED - set(d):
            errors.append(f"{where}: detail missing {sorted(DETAIL_REQUIRED - set(d))}")
        if d.get("description") and not d.get("descriptionSourceUrl"):
            errors.append(f"{where}: description without descriptionSourceUrl")
        if d.get("cover"):
            for k in ("thumb", "full"):
                if not (out.parent.parent / d["cover"].get(k, "")).exists() and not (out / d["cover"].get(k, "")).exists():
                    errors.append(f"{where}: cover file {k} not found")
    # privacy: forbidden key names anywhere in any file
    for p in [out / "catalog.json", *(out / "books").glob("*.json")]:
        def walk(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    if FORBIDDEN.search(k):
                        errors.append(f"{p.name}: forbidden key '{k}'")
                    walk(v)
            elif isinstance(o, list):
                for v in o:
                    walk(v)
        walk(json.loads(p.read_text(encoding="utf-8")))
    import gzip
    size = len(gzip.compress((out / "catalog.json").read_bytes()))
    print(f"index gzip size: {size/1024:.1f} KB (budget {INDEX_GZIP_BUDGET//1024} KB)")
    if size > INDEX_GZIP_BUDGET:
        errors.append("index exceeds gzip size budget")
    for e in errors[:50]:
        print("ERROR", e)
    print(f"{len(errors)} error(s), {len(seen)} books")
    return 1 if errors else 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_DIR
    if cmd == "build":
        build(target)
    elif cmd == "validate":
        sys.exit(validate(target))
    else:
        sys.exit("usage: build|validate [dir]")
