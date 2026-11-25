#!/usr/bin/env python3
"""
Phase 3: generate static book pages (Ukrainian only) from the v2 catalog.

  python3 scripts/build_book_pages.py                      # data/v2-preview -> build-preview/
  python3 scripts/build_book_pages.py --data data --out .  # real publish: writes ./book/*.html,
                                                           #   ./sitemap-books.xml, sets bookPages=true

Input : <data>/catalog.json + <data>/books/<code>.json   (contract v2, see CATALOG_PLAN.md)
Output: <out>/book/<code>.html, <out>/sitemap-books.xml

Nav + footer are copied from books.html so every page stays in sync with the site.
Pages with only title+author (enrichment_status raw) get <meta robots noindex>.
Availability is never shown (by design).
"""
import argparse
import html
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://uecclibrary.org"
E = html.escape


def chunk(src: str, start: str, end: str) -> str:
    a = src.index(start)
    b = src.index(end, a)
    return src[a:b]


def hue(title: str, author: str) -> int:
    h = 0
    for ch in title + author:
        h = (h * 31 + ord(ch)) % 360
    return h


def placeholder(d: dict) -> str:
    h = hue(d["title"], d["author"])
    return (f'<div class="w-full h-full flex items-center justify-center p-6 text-center text-lg font-semibold text-white" '
            f'style="background:linear-gradient(135deg,hsl({h},35%,38%),hsl({(h + 40) % 360},40%,28%))">{E(d["title"][:80])}</div>')


def unique(items: list, me: dict, limit: int) -> list:
    """Drop the book itself and same-title copies (possible duplicates awaiting review)."""
    seen, out = {me["title"].strip().lower()}, []
    for x in items:
        key = x["title"].strip().lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(x)
    return out[:limit]


def link_item(b: dict) -> str:
    sub = f' <span class="text-slate-500">· кн. {b["volume"]}</span>' if b.get("volume") else ""
    return (f'<li><a class="text-[#5c9435] hover:underline" href="book/{E(b["code"])}.html">{E(b["title"])}</a>{sub}'
            f'<div class="text-xs text-slate-500">{E(b["author"])}</div></li>')


def render(d: dict, genres: list, nav: str, footer: str, same_author: list, same_series: list) -> str:
    code, title, author = d["code"], d["title"], d["author"]
    url = f"{SITE}/book/{code}.html"
    rich = bool(d.get("description") or d.get("cover") or d.get("year") or d.get("isbn"))
    desc = (d.get("description") or f"{author}. «{title}». Книга з фонду Української Бібліотеки УОКЦ у Пенсильванії.")[:200]
    full_title = f"{title} — {author} | Українська Бібліотека УОКЦ"
    img = (f"{SITE}/{d['cover']['full']}" if d.get("cover") else f"{SITE}/images/library-logo.jpg")

    ld = {"@context": "https://schema.org", "@type": "Book", "name": title,
          "author": {"@type": "Person", "name": author}, "inLanguage": d.get("language", "uk"), "url": url}
    if d.get("publisher"):
        ld["publisher"] = {"@type": "Organization", "name": d["publisher"]}
    if d.get("year"):
        ld["datePublished"] = str(d["year"])
    if d.get("isbn"):
        ld["isbn"] = d["isbn"]
    if d.get("cover"):
        ld["image"] = img
    if d.get("description"):
        ld["description"] = d["description"]

    ld_json = json.dumps(ld, ensure_ascii=False).replace("</", "<\\/")
    robots = "" if rich else '<meta name="robots" content="noindex">'
    rows = []
    for label, val in [("Видавництво", d.get("publisher")), ("Місто", d.get("city")), ("Рік видання", d.get("year")),
                       ("Мова", {"uk": "українська", "en": "англійська"}.get(d.get("language"), d.get("language"))),
                       ("ISBN", d.get("isbn")), ("Код у каталозі", code)]:
        if val:
            rows.append(f'<div class="flex py-2 border-b border-slate-100"><dt class="w-40 text-slate-500 text-sm">{label}</dt>'
                        f'<dd class="text-sm text-slate-900 font-medium">{E(str(val))}</dd></div>')

    cover = (f'<img src="{E(d["cover"]["full"])}" alt="Обкладинка: {E(title)}" width="900" height="1350" class="w-full h-full object-cover">'
             if d.get("cover") else placeholder(d))
    genre = ""
    if d.get("category"):
        genre = f'<span class="inline-block mt-3 px-3 py-1 text-xs font-medium rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">{E(d["category"])}</span>'
    series = ""
    if d.get("series") or d.get("volume"):
        t = f'{d["series"]}{", " if d.get("series") and d.get("volume") else ""}{"кн. " + str(d["volume"]) if d.get("volume") else ""}'
        series = f'<p class="mt-1 text-sm text-slate-500">Серія: {E(t)}</p>'
    annotation = ""
    if d.get("description"):
        src = (f' <a class="underline" href="{E(d["descriptionSourceUrl"])}" rel="noopener nofollow" target="_blank">Джерело</a>'
               if d.get("descriptionSourceUrl") else "")
        annotation = (f'<section class="mt-8"><h2 class="text-lg font-bold text-slate-900 mb-2">Анотація</h2>'
                      f'<p class="text-slate-700 leading-relaxed whitespace-pre-line">{E(d["description"])}</p>'
                      f'<p class="text-xs text-slate-400 mt-2">{src}</p></section>')
    more = ""
    if same_series:
        more += ('<section class="mt-8"><h2 class="text-lg font-bold text-slate-900 mb-2">Інші книги серії</h2><ul class="space-y-2">'
                 + "".join(link_item(b) for b in same_series) + "</ul></section>")
    if same_author:
        more += ('<section class="mt-8"><h2 class="text-lg font-bold text-slate-900 mb-2">Інші книги автора</h2><ul class="space-y-2">'
                 + "".join(link_item(b) for b in same_author) + "</ul>"
                 f'<a class="inline-block mt-3 text-sm text-[#5c9435] hover:underline" href="books.html?q={quote(author)}">Усі книги автора →</a></section>')

    return f'''<!DOCTYPE html>
<html lang="uk">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<base href="../">
	<title>{E(full_title)}</title>
	<meta name="description" content="{E(desc)}">
	{robots}
	<link rel="canonical" href="{url}">
	<meta property="og:type" content="book">
	<meta property="og:site_name" content="Українська Бібліотека УОКЦ">
	<meta property="og:title" content="{E(title)} — {E(author)}">
	<meta property="og:description" content="{E(desc)}">
	<meta property="og:url" content="{url}">
	<meta property="og:image" content="{E(img)}">
	<meta property="og:locale" content="uk_UA">
	<script type="application/ld+json">{ld_json}</script>
	<script src="https://cdn.tailwindcss.com"></script>
	<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet">
	<style>body{{font-family:'Inter',-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}}h1,h2,h3{{font-family:'Plus Jakarta Sans','Inter',sans-serif}}</style>
</head>
<body class="bg-slate-50 text-slate-800 min-h-screen flex flex-col justify-between">

{nav}
	<main class="flex-grow max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8">
		<nav class="text-sm text-slate-500 mb-6" aria-label="Навігація"><a class="hover:underline" href="books.html">Каталог</a> <span class="mx-1">›</span> <span>{E(title[:70])}</span></nav>
		<article class="grid grid-cols-1 md:grid-cols-3 gap-8">
			<div class="md:col-span-1">
				<div class="aspect-[2/3] rounded-xl overflow-hidden shadow border border-slate-200 bg-slate-100 max-w-xs mx-auto md:max-w-none">{cover}</div>
			</div>
			<div class="md:col-span-2">
				<h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">{E(title)}</h1>
				<p class="mt-2 text-lg text-slate-700"><a class="hover:underline" href="books.html?q={quote(author)}">{E(author)}</a></p>
				{series}{genre}
				<dl class="mt-6">{"".join(rows)}</dl>
				{annotation}
				<div class="mt-8 flex flex-wrap gap-3">
					<button type="button" id="share" class="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50">Поділитися</button>
					<a href="membership.html" class="px-4 py-2 text-sm font-medium rounded-lg bg-[#77b748] text-white hover:bg-[#5c9435]">Як стати читачем</a>
				</div>
				{more}
			</div>
		</article>
	</main>

{footer}
	<script>
	document.getElementById('share').addEventListener('click', function () {{
		var data = {{ title: document.title, url: location.href }};
		if (navigator.share) {{ navigator.share(data).catch(function () {{}}); }}
		else if (navigator.clipboard) {{ navigator.clipboard.writeText(location.href); this.textContent = 'Посилання скопійовано'; }}
	}});
	</script>
	<script src="qa-bridge.js" defer></script>
</body>
</html>
'''


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/v2-preview")
    ap.add_argument("--out", default="build-preview")
    args = ap.parse_args()
    data_dir, out = ROOT / args.data, ROOT / args.out

    idx = json.loads((data_dir / "catalog.json").read_text(encoding="utf-8"))
    genres = idx.get("genres", [])
    books = [{"code": b["c"], "title": b["t"], "author": b["a"], "series": b.get("s", ""), "volume": b.get("v")}
             for b in idx["books"]]
    by_author, by_series = {}, {}
    for b in books:
        by_author.setdefault(b["author"], []).append(b)
        if b["series"]:
            by_series.setdefault((b["author"], b["series"]), []).append(b)

    src = (ROOT / "books.html").read_text(encoding="utf-8")
    nav = chunk(src, "\t<!-- Site Navigation -->", "\t<!-- Main Catalog Area -->")
    footer = chunk(src, "\t<!-- Site Footer -->", "\t<!-- Catalog Interactive Script -->")

    (out / "book").mkdir(parents=True, exist_ok=True)
    today = date.today().isoformat()
    urls = []
    for b in books:
        d = json.loads((data_dir / "books" / f"{b['code']}.json").read_text(encoding="utf-8"))
        authors = unique([x for x in by_author[b["author"]] if not (b["series"] and x["series"] == b["series"])], b, 6)
        series = unique(sorted(by_series.get((b["author"], b["series"]), []), key=lambda x: x["volume"] or 0), b, 12) if b["series"] else []
        (out / "book" / f"{b['code']}.html").write_text(render(d, genres, nav, footer, authors, series), encoding="utf-8")
        if d.get("description") or d.get("cover") or d.get("year") or d.get("isbn"):
            urls.append(f"  <url><loc>{SITE}/book/{b['code']}.html</loc><lastmod>{today}</lastmod></url>")
    (out / "sitemap-books.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls) + "\n</urlset>\n", encoding="utf-8")

    if out == ROOT:  # real publish: tell the catalog UI that pages exist
        idx["bookPages"] = True
        (data_dir / "catalog.json").write_text(json.dumps(idx, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"pages: {len(books)}  in sitemap: {len(urls)}  -> {out}")


if __name__ == "__main__":
    main()
