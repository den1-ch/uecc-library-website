#!/usr/bin/env python3
"""
Локальний dev-сервер сайту з підтримкою QA баг-репортера (без сторонніх залежностей).

Запуск:
  python3 tools/serve_local.py               # порт 8080, слухає 0.0.0.0 (LAN + localhost)
  python3 tools/serve_local.py --port 3000

Ендпоїнти QA:
  POST /__qa/log     -> дописує JSON-подію у .logs/qa-session.jsonl
  POST /__qa/report  -> створює bug-reports/bug-YYYYMMDD-HHMMSS/
                        (screenshot.png, report.json, SUMMARY.md)
                        та оновлює bug-reports/latest/
"""
import argparse
import base64
import json
import shutil
import socket
import threading
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
LOGS_DIR = ROOT / ".logs"
LOG_FILE = LOGS_DIR / "qa-session.jsonl"
REPORTS_DIR = ROOT / "bug-reports"
MAX_BODY_BYTES = 20 * 1024 * 1024  # 20 MB

_LOCK = threading.Lock()


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def decode_data_url(data_url: str) -> bytes:
    if not data_url or not isinstance(data_url, str):
        return b""
    if "," in data_url and data_url.startswith("data:"):
        _, b64 = data_url.split(",", 1)
    else:
        b64 = data_url
    try:
        return base64.b64decode(b64)
    except Exception:
        return b""


def build_summary_md(bug_id: str, report: dict, has_screenshot: bool) -> str:
    el = report.get("element") or {}
    rect = el.get("rect") or {}
    vp = report.get("viewport") or {}
    click = report.get("click") or {}
    crumbs = report.get("breadcrumbs") or []

    errors = [c for c in crumbs if c.get("type") in ("js_error", "unhandledrejection", "img_error")]
    recent = crumbs[-10:]

    lines = [
        f"# Баг-репорт `{bug_id}`",
        "",
        f"- **Час:** {report.get('ts', '—')}",
        f"- **Сторінка:** `{report.get('page', '—')}` ({report.get('url', '')})",
        f"- **Категорія:** {report.get('category', '—')}",
        f"- **Нотатка:** {report.get('note') or '_без коментаря_'}",
        f"- **Скріншот:** {'`screenshot.png` (з червоним прицілом 🎯)' if has_screenshot else '_відсутній_'}",
        f"- **Екран:** {vp.get('width', '?')}×{vp.get('height', '?')} (DPR {vp.get('dpr', 1)}, scroll {vp.get('scrollX', 0)},{vp.get('scrollY', 0)})",
        f"- **Точка кліку:** `({click.get('x', '?')}, {click.get('y', '?')})` (page `{click.get('pageX', '?')}, {click.get('pageY', '?')}`)",
        f"- **User-Agent:** `{report.get('userAgent', '—')}`",
        "",
        "## Елемент під кліком",
    ]
    if el:
        lines.extend([
            f"- **Тег:** `<{el.get('tag', '?')}>`",
            f"- **Селектор:** `{el.get('selector', '—')}`",
            f"- **ID / Класи:** `id=\"{el.get('id', '')}\"` / `class=\"{el.get('className', '')}\"`",
            f"- **Текст:** {el.get('text') or '_порожньо_'}",
            f"- **Rect:** `x={rect.get('x')}, y={rect.get('y')}, w={rect.get('width')}, h={rect.get('height')}`",
        ])
        if el.get("href"):
            lines.append(f"- **href:** `{el['href']}`")
        if el.get("src"):
            lines.append(f"- **src:** `{el['src']}`")
    else:
        lines.append("_Елемент не визначено._")

    lines.append("")
    lines.append(f"## Зафіксовані помилки у сесії ({len(errors)})")
    if errors:
        for e in errors[-10:]:
            d = e.get("data") or {}
            msg = d.get("message") or d.get("src") or json.dumps(d, ensure_ascii=False)
            lines.append(f"- `{e.get('ts', '')}` **[{e.get('type')}]** {msg}")
    else:
        lines.append("_Помилок не зафіксовано._")

    lines.append("")
    lines.append(f"## Останні дії користувача (breadcrumbs, {len(recent)} з {len(crumbs)})")
    for c in recent:
        d = c.get("data") or {}
        brief = d.get("text") or d.get("title") or d.get("message") or d.get("src") or d.get("hash") or ""
        lines.append(f"- `{c.get('ts', '')}` **{c.get('type')}** на `{c.get('page', '')}` {('— ' + str(brief)) if brief else ''}")

    lines.append("")
    return "\n".join(lines)


class QADevHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # Вимикаємо жорстке кешування для локального тестування
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status: int, obj: dict):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, "Invalid Content-Length"
        if length <= 0 or length > MAX_BODY_BYTES:
            return None, "Payload too large or empty"
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8")), None
        except Exception as exc:
            return None, f"Invalid JSON: {exc}"

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/__qa/log":
            self._handle_qa_log()
        elif path == "/__qa/report":
            self._handle_qa_report()
        else:
            self._send_json(404, {"ok": False, "error": "Not found"})

    def _handle_qa_log(self):
        data, err = self._read_json()
        if err:
            self._send_json(400, {"ok": False, "error": err})
            return
        data["serverTs"] = datetime.now().astimezone().isoformat(timespec="seconds")
        data["clientIp"] = self.client_address[0]
        with _LOCK:
            LOGS_DIR.mkdir(parents=True, exist_ok=True)
            with LOG_FILE.open("a", encoding="utf-8") as f:
                f.write(json.dumps(data, ensure_ascii=False) + "\n")
        self._send_json(200, {"ok": True})

    def _handle_qa_report(self):
        data, err = self._read_json()
        if err:
            self._send_json(400, {"ok": False, "error": err})
            return

        png_bytes = decode_data_url(data.pop("screenshotDataUrl", ""))
        now = datetime.now()
        base_id = "bug-" + now.strftime("%Y%m%d-%H%M%S")

        with _LOCK:
            REPORTS_DIR.mkdir(parents=True, exist_ok=True)
            bug_id = base_id
            suffix = 2
            while (REPORTS_DIR / bug_id).exists():
                bug_id = f"{base_id}-{suffix}"
                suffix += 1

            bug_dir = REPORTS_DIR / bug_id
            bug_dir.mkdir(parents=True, exist_ok=True)

            has_screenshot = bool(png_bytes)
            if has_screenshot:
                (bug_dir / "screenshot.png").write_bytes(png_bytes)

            clean_report = dict(data)
            clean_report["id"] = bug_id
            clean_report["savedAt"] = now.astimezone().isoformat(timespec="seconds")
            clean_report["clientIp"] = self.client_address[0]
            clean_report["screenshot"] = "screenshot.png" if has_screenshot else None

            (bug_dir / "report.json").write_text(
                json.dumps(clean_report, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            (bug_dir / "SUMMARY.md").write_text(
                build_summary_md(bug_id, clean_report, has_screenshot),
                encoding="utf-8",
            )

            latest_dir = REPORTS_DIR / "latest"
            if latest_dir.exists():
                shutil.rmtree(latest_dir)
            shutil.copytree(bug_dir, latest_dir)

        print(f"[QA] Збережено баг-репорт: bug-reports/{bug_id}/ ({clean_report.get('category', '')})")
        self._send_json(200, {"ok": True, "id": bug_id, "path": f"bug-reports/{bug_id}"})


def main():
    parser = argparse.ArgumentParser(description="Локальний dev-сервер із QA баг-репортером")
    parser.add_argument("--host", default="0.0.0.0", help="Адреса прив'язки (за замовчуванням 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8080, help="Порт (за замовчуванням 8080)")
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), QADevHandler)
    lan_ip = get_lan_ip()
    print("=" * 60)
    print("Локальний QA-сервер запущено!")
    print(f"  Комп'ютер : http://localhost:{args.port}/?qa=1")
    print(f"  Телефон   : http://{lan_ip}:{args.port}/?qa=1")
    print("  Вимкнути QA-кнопку: додайте ?qa=0 до URL")
    print("  Зупинити сервер: Ctrl+C")
    print("=" * 60)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер зупинено.")
        server.server_close()


if __name__ == "__main__":
    main()
