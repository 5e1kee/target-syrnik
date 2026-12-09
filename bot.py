"""Telegram long polling. Требуется переменная окружения TELEGRAM_BOT_TOKEN."""
import json
import os
import re
import sys
import time
from contextlib import closing
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from advent import connect, initialize


def reward(update):
    msg = update.get("message", {})
    chat = msg.get("chat", {})
    text = msg.get("text", "").strip()
    if chat.get("type") != "private" or not re.fullmatch(r"SYR-[0-9A-F]{16}", text):
        return
    update_id = update["update_id"]
    with closing(connect()) as db, db:
        db.execute("""UPDATE progress SET telegram_update=?
                      WHERE code=? AND telegram_update IS NULL""", (update_id, text))
        row = db.execute("SELECT day FROM progress WHERE code=? AND telegram_update=?",
                         (text, update_id)).fetchone()
    if row:
        return {"chat_id": chat["id"], "text": f"🎁 Промокод за {row[0]} декабря принят!"}


def run(token):
    def api(method, **params):
        req = Request(f"https://api.telegram.org/bot{token}/{method}",
                      json.dumps(params).encode(), {"Content-Type": "application/json"})
        with urlopen(req, timeout=45) as response:
            return json.load(response)["result"]

    initialize()
    username = api("getMe")["username"]
    if username.lower() != "targetsyrnikbot":
        raise SystemExit("Нужен токен @TargetSyrnikBot. Получен токен другого бота.")
    with closing(connect()) as db, db:
        db.execute("INSERT OR REPLACE INTO bot_info(id, username) VALUES(1, ?)", (username,))
    print(f"Telegram: @{username}", flush=True)
    offset = 0
    while True:
        reply = None
        try:
            for update in api("getUpdates", offset=offset, timeout=25, allowed_updates=["message"]):
                reply = reward(update)
                if reply:
                    api("sendMessage", **reply)
                offset = update["update_id"] + 1
        except HTTPError as exc:
            print(f"Telegram HTTP {exc.code}", file=sys.stderr, flush=True)
            if exc.code in (401, 404, 409):
                raise SystemExit("Проверьте токен, webhook и другие запущенные копии бота.")
            if exc.code == 403 and reply:
                offset = update["update_id"] + 1
            time.sleep(5)
        except (URLError, TimeoutError, ConnectionError):
            time.sleep(5)


if __name__ == "__main__":
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if not token:
        raise SystemExit("Задайте TELEGRAM_BOT_TOKEN в окружении.")
    run(token)
