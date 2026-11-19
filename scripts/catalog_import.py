#!/usr/bin/env python3
"""
Phase 1 import preparation (see CATALOG_PLAN.md).

Reads the legacy website catalog (data/catalog.json: title + author only) and
produces files ready to be imported into Library Manager (SQLite):

  catalog-import/books_import.csv   one row per legacy record (nothing is merged)
  catalog-import/import_report.csv  issues for manual review (QA list)

Rules (agreed in the plan):
  * every legacy record stays a separate row; duplicates are only FLAGGED
  * public_code B-NNNNN is the 1-based position in the legacy file (stable)
  * "(Серія кн.N) Назва" is split into series / volume / title
  * original strings are kept in legacy_title / legacy_author
  * no availability data, no barcodes, no ISBN (ISBN is added by hand later)

Usage:  python3 scripts/catalog_import.py
"""
import csv
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "catalog.json"
OUT = ROOT / "catalog-import"

SERIES_RE = re.compile(r"^\(\s*([^()]*?)\s*[кК]н\.\s*(\d+)\s*\)\s*(.+)$")
GLUED_RE = re.compile(r"[а-яіїєґ][А-ЯІЇЄҐ][а-яіїєґ]")
APOS = str.maketrans({"'": "ʼ", "’": "ʼ", "`": "ʼ", "ʹ": "ʼ"})
FILE_EXT_RE = re.compile(r"\.(docx?|pdf|txt|rtf)$", re.I)


def clean(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "")
    return re.sub(r"\s+", " ", s).strip()


def norm_key(title: str, author: str) -> str:
    t = clean(title).lower().translate(APOS)
    a = clean(author).lower().translate(APOS).replace(",", "")
    t = re.sub(r"[^\w\s]", "", t)
    a = re.sub(r"[^\w\s]", "", a)
    t = re.sub(r"\s+", " ", t).strip()
    a = re.sub(r"\s+", " ", a).strip()
    return t + "|" + a


def main() -> None:
    legacy = json.loads(SRC.read_text(encoding="utf-8"))
    rows, issues = [], []
    groups = defaultdict(list)

    for i, rec in enumerate(legacy, start=1):
        code = f"B-{i:05d}"
        l_title, l_author = rec.get("title", ""), rec.get("author", "")
        title, author = clean(l_title), clean(l_author)
        series, volume = "", ""

        m = SERIES_RE.match(title)
        if m:
            series, volume, title = clean(m.group(1)), m.group(2), clean(m.group(3))

        flags = []
        if not title:
            flags.append("empty_title")
        if not author:
            flags.append("empty_author")
        if FILE_EXT_RE.search(author):
            flags.append("author_is_filename")
        if re.search(r"[A-Za-z]", author) and not re.search(r"[А-Яа-яІіЇїЄєҐґ]", author):
            flags.append("author_latin_only")
        if GLUED_RE.search(title):
            flags.append("possibly_glued_words")
        if series == "" and volume:
            flags.append("volume_without_series")

        key = norm_key(title, author) if title else ""
        if key:
            groups[key].append(code)

        rows.append({
            "public_code": code,
            "title": title,
            "author": author,
            "series": series,
            "volume": volume,
            "legacy_key": key,
            "legacy_title": l_title,
            "legacy_author": l_author,
            "duplicate_group": "",
            "flags": ";".join(flags),
        })

    dup_no = 0
    for key, codes in groups.items():
        if len(codes) > 1:
            dup_no += 1
            for r in rows:
                if r["public_code"] in codes:
                    r["duplicate_group"] = f"D{dup_no:03d}"
                    r["flags"] = ";".join(filter(None, [r["flags"], "possible_duplicate"]))

    for r in rows:
        for flag in filter(None, r["flags"].split(";")):
            issues.append({
                "public_code": r["public_code"],
                "issue": flag,
                "duplicate_group": r["duplicate_group"],
                "title": r["title"],
                "author": r["author"],
                "legacy_title": r["legacy_title"],
                "legacy_author": r["legacy_author"],
                "decision": "",  # librarian fills: copy / volume / fix / delete
            })

    OUT.mkdir(exist_ok=True)
    with (OUT / "books_import.csv").open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    issues.sort(key=lambda x: (x["issue"], x["duplicate_group"], x["author"], x["title"]))
    with (OUT / "import_report.csv").open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(issues[0].keys()))
        w.writeheader()
        w.writerows(issues)

    counts = defaultdict(int)
    for it in issues:
        counts[it["issue"]] += 1
    print(f"records: {len(rows)}  duplicate groups: {dup_no}")
    for k, v in sorted(counts.items()):
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
