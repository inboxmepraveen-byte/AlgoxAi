import datetime
import json
import logging
import os
from pathlib import Path
import threading
import requests

logger = logging.getLogger(__name__)

IST_TZ = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BACKEND_DIR / ".env"
STATE_PATH = Path(__file__).resolve().parent / "telegram_state.json"
_SEND_LOCK = threading.Lock()


def _read_env_file():
    values = {}
    if not ENV_PATH.exists():
        return values
    try:
        for raw_line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    except Exception as exc:
        logger.warning("Failed reading %s: %s", ENV_PATH, exc)
    return values


def get_config_value(key, default=""):
    val = os.environ.get(key, "").strip()
    if val:
        return val
    return _read_env_file().get(key, default).strip()


def load_telegram_config():
    """
    Loads TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID from environment variables
    or backend/.env file.
    """
    return get_config_value("TELEGRAM_BOT_TOKEN"), get_config_value("TELEGRAM_CHAT_ID")


def _load_state():
    # Primary: persistent DB state (survives Render/cloud redeploys & sleep)
    try:
        from .models import TelegramAlertLog
        latest = TelegramAlertLog.objects.order_by("-sent_at").first()
        if latest:
            return {
                "last_sent_target_date": latest.target_date,
                "last_sent_candle_date": latest.candle_date,
                "last_sent_at_ist": latest.sent_at.astimezone(IST_TZ).isoformat(),
            }
    except Exception:
        pass

    if not STATE_PATH.exists():
        return {}
    try:
        return json.loads(STATE_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _is_already_sent(target_date_iso, candle_date_iso=None):
    try:
        from .models import TelegramAlertLog
        if TelegramAlertLog.objects.filter(target_date=target_date_iso).exists():
            return f"Already sent for {target_date_iso}"
        if candle_date_iso and TelegramAlertLog.objects.filter(candle_date=candle_date_iso).exists():
            return f"No new NIFTY candle since {candle_date_iso}"
        return None
    except Exception:
        state = _load_state()
        if state.get("last_sent_target_date") == target_date_iso:
            return f"Already sent for {target_date_iso}"
        if candle_date_iso and state.get("last_sent_candle_date") == candle_date_iso:
            return f"No new NIFTY candle since {candle_date_iso}"
        return None


def _save_state(target_date_iso, candle_date_iso, cpr_width_str, now_ist):
    try:
        from .models import TelegramAlertLog
        TelegramAlertLog.objects.update_or_create(
            target_date=target_date_iso,
            defaults={
                "candle_date": candle_date_iso,
                "cpr_width": cpr_width_str,
            },
        )
    except Exception as exc:
        logger.warning("Failed writing TelegramAlertLog DB row: %s", exc)

    try:
        STATE_PATH.write_text(
            json.dumps(
                {
                    "last_sent_target_date": target_date_iso,
                    "last_sent_candle_date": candle_date_iso,
                    "last_sent_at_ist": now_ist.isoformat(),
                },
                indent=2,
            ),
            encoding="utf-8",
        )
    except Exception as exc:
        logger.warning("Failed writing %s: %s", STATE_PATH, exc)


def _next_trading_day(d):
    nxt = d + datetime.timedelta(days=1)
    while nxt.weekday() >= 5:
        nxt += datetime.timedelta(days=1)
    return nxt


def get_active_nifty_window(now_ist=None):
    """
    Returns the active post-close notification session if current IST time is
    between 4:00 PM (16:00) and 9:00 AM (09:00) next morning:
    - Mon-Fri 16:00..23:59 -> next trading day
    - Mon-Sat 00:00..08:59 -> today (if weekday) else next trading day
    Returns None between 09:00 and 15:59 IST.
    """
    if now_ist is None:
        now_ist = datetime.datetime.now(IST_TZ)

    hour = now_ist.hour
    today = now_ist.date()

    # Window part 1: At or after 4:00 PM IST on a weekday (Mon-Fri)
    if hour >= 16 and today.weekday() < 5:
        target_date = _next_trading_day(today)
        return {
            "target_date_iso": target_date.isoformat(),
            "target_date_str": target_date.strftime("%d %b %Y (%a)"),
            "expected_candle_date": today.strftime("%d %b %Y"),
        }

    # Window part 2: After midnight until 9:00 AM IST (Mon-Sat morning after weekday close)
    yesterday = today - datetime.timedelta(days=1)
    if hour < 9 and (today.weekday() < 5 or yesterday.weekday() < 5):
        target_date = today if today.weekday() < 5 else _next_trading_day(today)
        return {
            "target_date_iso": target_date.isoformat(),
            "target_date_str": target_date.strftime("%d %b %Y (%a)"),
            "expected_candle_date": None,
        }

    return None


def fetch_nifty_confirmed_candle():
    """
    Fetches the latest confirmed daily candle (H, L, C) for NIFTY 50 (^NSEI)
    from Yahoo Finance, falling back to TradingView India Scanner if Yahoo is throttled.
    """
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
    url = "https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1d&range=10d"
    try:
        resp = requests.get(url, headers=headers, timeout=8)
        resp.raise_for_status()
        result = resp.json()["chart"]["result"][0]
        quote = result["indicators"]["quote"][0]
        timestamps = result["timestamp"]

        valid = []
        for ts, h, l, c in zip(timestamps, quote["high"], quote["low"], quote["close"]):
            if h is not None and l is not None and c is not None:
                dt = datetime.datetime.fromtimestamp(ts, tz=IST_TZ)
                valid.append({
                    "date_iso": dt.date().isoformat(),
                    "date": dt.strftime("%d %b %Y"),
                    "h": round(float(h), 2),
                    "l": round(float(l), 2),
                    "c": round(float(c), 2),
                })

        if valid:
            return valid[-1]
    except Exception as exc:
        logger.warning("Yahoo NIFTY candle fetch failed (%s); falling back to TradingView", exc)

    # Cloud-safe fallback via TradingView India Scanner
    try:
        tv_resp = requests.post(
            "https://scanner.tradingview.com/india/scan",
            headers={
                "User-Agent": "Mozilla/5.0",
                "Origin": "https://www.tradingview.com",
                "Referer": "https://www.tradingview.com/",
                "Content-Type": "application/json",
            },
            json={"symbols": {"tickers": ["NSE:NIFTY"]}, "columns": ["name", "high", "low", "close"]},
            timeout=6,
        )
        if tv_resp.status_code == 200:
            rows = tv_resp.json().get("data", [])
            if rows and len(rows[0].get("d", [])) >= 4:
                d = rows[0]["d"]
                if d[1] is not None and d[2] is not None and d[3] is not None:
                    now_ist = datetime.datetime.now(IST_TZ)
                    return {
                        "date_iso": now_ist.date().isoformat(),
                        "date": now_ist.strftime("%d %b %Y"),
                        "h": round(float(d[1]), 2),
                        "l": round(float(d[2]), 2),
                        "c": round(float(d[3]), 2),
                    }
    except Exception:
        pass
    return None


def format_nifty_cpr_message(candle, cpr_pack, target_date_str):
    lvl = cpr_pack["levels"]
    cpr_type = cpr_pack["cpr_type"]
    badge = "🟢" if "Narrow" in cpr_type else ("🟡" if "Mixed" in cpr_type else "🔴")

    return (
        f"📊 <b>NIFTY 50 — Tomorrow's CPR Alert</b>\n"
        f"📅 Session: <b>{target_date_str}</b>\n\n"
        f"{badge} <b>CPR Type:</b> {cpr_type}\n"
        f"📏 <b>CPR Width:</b> <b>{cpr_pack['cpr_width_str']} pts</b> "
        f"(~{cpr_pack['rounded_width']} pts | {cpr_pack['cpr_width_pct']}%)\n\n"
        f"<b>Key CPR Levels:</b>\n"
        f"• TC: <code>{lvl['tc']:,.2f}</code>\n"
        f"• Pivot: <code>{lvl['pivot']:,.2f}</code>\n"
        f"• BC: <code>{lvl['bc']:,.2f}</code>\n\n"
        f"<b>Key Support / Resistance:</b>\n"
        f"• R2: <code>{lvl['r2']:,.2f}</code> | R1: <code>{lvl['r1']:,.2f}</code>\n"
        f"• S1: <code>{lvl['s1']:,.2f}</code> | S2: <code>{lvl['s2']:,.2f}</code>\n\n"
        f"🧭 <b>Outlook:</b> {cpr_pack['market_nature']} — {cpr_pack['strategy']}\n"
        f"🕯 <i>From NIFTY close ({candle['date']}): H {candle['h']:,.2f} | L {candle['l']:,.2f} | C {candle['c']:,.2f}</i>"
    )


def send_telegram_message(text, token=None, chat_id=None):
    cfg_token, cfg_chat_id = load_telegram_config()
    token = token or cfg_token
    chat_id = chat_id or cfg_chat_id

    if not token or not chat_id:
        return False, "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID"

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    resp = requests.post(url, json=payload, timeout=10)
    data = resp.json()
    if resp.status_code == 200 and data.get("ok"):
        return True, "Sent"
    return False, data.get("description", f"HTTP {resp.status_code}")


def check_and_send_nifty_cpr(force=False):
    """
    Checks whether we are inside the 4:00 PM - 9:00 AM IST window and sends
    tomorrow's NIFTY 50 CPR width to Telegram once per session.
    """
    with _SEND_LOCK:
        token, chat_id = load_telegram_config()
        if not token or not chat_id:
            return {"sent": False, "reason": "Telegram credentials not configured"}

        now_ist = datetime.datetime.now(IST_TZ)
        window = get_active_nifty_window(now_ist)
        if not window and not force:
            return {"sent": False, "reason": "Outside 4:00 PM - 9:00 AM IST window"}

        if not window and force:
            target_date = _next_trading_day(now_ist.date()) if now_ist.hour >= 16 else now_ist.date()
            window = {
                "target_date_iso": target_date.isoformat(),
                "target_date_str": target_date.strftime("%d %b %Y (%a)"),
                "expected_candle_date": None,
            }

        if not force:
            dup_reason = _is_already_sent(window["target_date_iso"])
            if dup_reason:
                return {"sent": False, "reason": dup_reason}

        candle = fetch_nifty_confirmed_candle()
        if not candle:
            return {"sent": False, "reason": "Could not fetch NIFTY 50 daily candle"}

        # After 4:00 PM on a trading day, wait until today's confirmed candle is published
        if not force and window.get("expected_candle_date") and candle["date"] != window["expected_candle_date"]:
            return {
                "sent": False,
                "reason": f"Waiting for {window['expected_candle_date']} NIFTY candle (latest: {candle['date']})",
            }

        # Avoid re-sending a previous trading day's candle on a weekday market holiday
        if not force:
            dup_reason = _is_already_sent(window["target_date_iso"], candle["date_iso"])
            if dup_reason:
                return {"sent": False, "reason": dup_reason}

        from .views import calculate_cpr_package
        cpr_pack = calculate_cpr_package(
            candle["h"], candle["l"], candle["c"],
            current_price=candle["c"], is_index=True, symbol="NIFTY 50"
        )
        msg = format_nifty_cpr_message(candle, cpr_pack, window["target_date_str"])

        ok, detail = send_telegram_message(msg, token=token, chat_id=chat_id)
        if ok:
            if not force:
                _save_state(window["target_date_iso"], candle["date_iso"], cpr_pack["cpr_width_str"], now_ist)
            logger.info("Sent NIFTY 50 Next-Day CPR alert to Telegram for %s", window["target_date_iso"])
            return {"sent": True, "target_date": window["target_date_iso"], "cpr_width": cpr_pack["cpr_width_str"]}

        logger.warning("Telegram send failed: %s", detail)
        return {"sent": False, "reason": detail}


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(BACKEND_DIR))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")
    try:
        import django
        django.setup()
    except Exception:
        pass
    res = check_and_send_nifty_cpr()
    print(json.dumps(res, indent=2))
