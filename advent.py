"""Локальный просмотр статического PWA."""
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
FILES = {"index.html", "advent.js", "advent-goals.json", "manifest.webmanifest",
         "sw.js", "icons/icon-192.png", "icons/icon-512.png"}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        name = urlsplit(self.path).path.removeprefix("/") or "index.html"
        if name not in FILES:
            return self.send_error(404)
        data = (ROOT / name).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    print("http://127.0.0.1:8765/#advent", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
