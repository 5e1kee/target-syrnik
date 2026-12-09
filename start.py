"""Запускает календарь и Telegram-бота с общей базой."""
import os
from getpass import getpass
from threading import Thread

from advent import Handler, ThreadingHTTPServer, initialize
from bot import run


if __name__ == "__main__":
    token = os.environ.get("TELEGRAM_BOT_TOKEN") or getpass("Токен от BotFather: ").strip()
    if not token:
        raise SystemExit("Для запуска бота нужен токен.")
    initialize()
    server = ThreadingHTTPServer((os.getenv("HOST", "127.0.0.1"), int(os.getenv("PORT", "8765"))), Handler)
    Thread(target=server.serve_forever, daemon=True).start()
    print(f"Календарь: http://{server.server_address[0]}:{server.server_port}/#advent", flush=True)
    try:
        run(token)
    finally:
        server.shutdown()
        server.server_close()
