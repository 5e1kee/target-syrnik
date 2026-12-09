"""Локальный сервер календаря. Запуск: python advent.py"""
import json
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
DB = Path(os.environ.get("ADVENT_DB", ROOT / "advent.sqlite3"))
MSK = timezone(timedelta(hours=3))
GOALS = json.loads((ROOT / 'advent-goals.json').read_text('utf-8'))


def connect():
    return sqlite3.connect(DB, timeout=10)


def initialize():
    with closing(connect()) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS bot_info (id INTEGER PRIMARY KEY, username TEXT)")
        db.execute("""CREATE TABLE IF NOT EXISTS progress (
            visitor TEXT, year INTEGER, day INTEGER, mask INTEGER DEFAULT 0,
            code TEXT UNIQUE, telegram_update INTEGER, PRIMARY KEY(visitor,year,day))""")


def calendar(db, visitor, today):
    unlocked = today.day if today.month == 12 else 0
    saved = {day: (mask, code, claimed) for day, mask, code, claimed in db.execute(
        "SELECT day,mask,code,telegram_update FROM progress WHERE visitor=? AND year=?",
        (visitor, today.year))}
    days = []
    for day in range(1, unlocked + 1):
        mask, code, claimed = saved.get(day, (0, None, None))
        days.append(dict(day=day, goals=[GOALS[day-1], GOALS[(day+12) % 31]],
                         mask=mask, code=code, redeemed=claimed is not None))
    bot = db.execute("SELECT username FROM bot_info WHERE id=1").fetchone()
    return dict(year=today.year, days=days, bot=bot[0] if bot else None)


STATIC = {"/": ("index.html", "text/html"), "/index.html": ("index.html", "text/html"),
          "/advent-config.json": ("advent-config.json", "application/json"),
          "/advent-goals.json": ("advent-goals.json", "application/json"),
          "/sw.js": ("sw.js", "text/javascript"), "/advent.js": ("advent.js", "text/javascript"),
          "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
          **{f"/icons/icon-{s}.png": (f"icons/icon-{s}.png", "image/png") for s in (192, 512)}}


class Handler(BaseHTTPRequestHandler):
    def end_headers(self):
        if self.headers.get("Origin") == "https://5e1kee.github.io":
            self.send_header("Access-Control-Allow-Origin", "https://5e1kee.github.io")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            if self.headers.get("Access-Control-Request-Private-Network") == "true":
                self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Vary", "Origin")
        super().end_headers()

    def do_OPTIONS(self):
        self.reply(204, b"", "text/plain")

    def reply(self, status, data, mime, cookie=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        if cookie:
            self.send_header("Set-Cookie", f"advent_id={cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000")
        self.end_headers()
        self.wfile.write(data)

    def visitor(self):
        auth = re.fullmatch(r"Bearer ([a-f0-9]{64})", self.headers.get("Authorization", ""))
        if auth:
            return auth.group(1)
        cookie = SimpleCookie()
        cookie.load(self.headers.get("Cookie", ""))
        entry = cookie.get("advent_id")
        if entry and re.fullmatch(r"[a-f0-9]{64}", entry.value):
            return entry.value

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/advent":
            visitor = self.visitor() or secrets.token_hex(32)
            with closing(connect()) as db:
                body = calendar(db, visitor, datetime.now(MSK).date())
            self.reply(200, json.dumps(body).encode(), "application/json", visitor)
        elif path in STATIC:
            file, mime = STATIC[path]
            self.reply(200, (ROOT / file).read_bytes(), mime)
        else:
            self.send_error(404)

    def do_POST(self):
        if urlsplit(self.path).path != "/api/advent":
            return self.send_error(404)
        visitor = self.visitor()
        if not visitor or self.headers.get_content_type() != "application/json":
            return self.send_error(403)
        today = datetime.now(MSK).date()
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size < 512:
                raise ValueError()
            obj = json.loads(self.rfile.read(size))
            day, task, year = (obj[k] for k in ("day", "task", "year"))
            if (any(type(i) is not int for i in (day, task, year)) or year != today.year
                    or today.month != 12 or not 1 <= day <= today.day or task not in (0, 1)):
                raise ValueError()
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        with closing(connect()) as db, db:
            key = (visitor, year, day)
            db.execute("INSERT OR IGNORE INTO progress(visitor,year,day) VALUES(?,?,?)", key)
            db.execute("UPDATE progress SET mask=mask|? WHERE visitor=? AND year=? AND day=?", (1 << task, *key))
            db.execute("""UPDATE progress SET code=? WHERE visitor=? AND year=? AND day=?
                          AND mask=3 AND code IS NULL""", ("SYR-" + secrets.token_hex(8).upper(), *key))
            body = calendar(db, visitor, today)
        self.reply(200, json.dumps(body).encode(), "application/json")


if __name__ == "__main__":
    initialize()
    server = ThreadingHTTPServer((os.getenv("HOST", "127.0.0.1"), int(os.getenv("PORT", "8765"))), Handler)
    print(f"http://127.0.0.1:{server.server_port}/#advent", flush=True)
    server.serve_forever()
