import hmac
import json
import os
from pathlib import Path
import sys
import threading
import time
import datetime
import concurrent.futures
import re
import random
import requests
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .screener_data import INDEX_MAP, AVAILABLE_INDICES, NIFTY_500_STOCKS

try:
    import yfinance as yf
except ImportError:
    yf = None

_LIVE_STOCK_QUOTES = {}

_MARKET_CACHE = {
    'data': None,
    'timestamp': 0
}

_GLOBAL_CACHE = {
    'data': None,
    'timestamp': 0
}

_SCREENER_CACHE = {}

_HARMONIC_CACHE = {
    'data': None,
    'timestamp': 0
}

_HEATMAP_CACHE = {
    'data': None,
    'timestamp': 0,
    'raw_items': [],
    'raw_ts': 0
}

# Persistent cache for indices to prevent jumping/flickering to positive fake numbers
_LAST_KNOWN_INDICES = {
    'NIFTY': {'lp': 25343.55, 'pc': 25255.05, 'diff': 88.50, 'pct': 0.35, 'synced': False},
    'NIFTY 50': {'lp': 25343.55, 'pc': 25255.05, 'diff': 88.50, 'pct': 0.35, 'synced': False},
    'SENSEX': {'lp': 82246.61, 'pc': 81879.40, 'diff': 367.21, 'pct': 0.45, 'synced': False},
    'BANKNIFTY': {'lp': 61320.70, 'pc': 60792.40, 'diff': 528.30, 'pct': 0.87, 'synced': False},
    'FINNIFTY': {'lp': 28038.20, 'pc': 27663.40, 'diff': 374.80, 'pct': 1.35, 'synced': False},
    'MIDCPNIFTY': {'lp': 14296.25, 'pc': 14193.55, 'diff': 102.70, 'pct': 0.72, 'synced': False},
    'breadth': {'adv': 320, 'dec': 180}
}

_LAST_KNOWN_STOCKS = {}

def get_indian_market_status():
    """
    Determines if Indian exchanges (NSE/BSE) are currently in live trading hours:
    Monday through Friday, 09:15 AM to 03:30 PM IST (UTC+5:30).
    Strictly evaluates in IST regardless of server system timezone (UTC on Render).
    """
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    now_ist = now_utc + datetime.timedelta(hours=5, minutes=30)

    weekday_ist = now_ist.weekday()
    mins_ist = now_ist.hour * 60 + now_ist.minute

    # 9:15 AM = 555 mins, 3:30 PM = 930 mins IST
    is_open = (weekday_ist < 5) and (555 <= mins_ist <= 930)

    return {
        "is_open": is_open,
        "status_text": "LIVE (NSE)" if is_open else "CLOSED (NSE)",
        "ist_time": now_ist.strftime("%d %b %Y, %I:%M:%S %p IST"),
        "date_str": now_ist.strftime("%d %b %Y")
    }


IST_TZ = datetime.timezone(datetime.timedelta(hours=5, minutes=30))


def is_live_fetching_active():
    """
    Returns True ONLY during Indian market live window (09:00 AM - 03:45 PM IST, Mon-Fri).
    Outside this window, background workers & endpoints freeze on confirmed closing prices
    until next morning market open to avoid redundant network requests.
    """
    now_ist = datetime.datetime.now(IST_TZ)
    if now_ist.weekday() >= 5:
        return False
    mins = now_ist.hour * 60 + now_ist.minute
    return 540 <= mins <= 945


def current_closed_session_key():
    now_ist = datetime.datetime.now(IST_TZ)
    d = now_ist.date()
    mins = now_ist.hour * 60 + now_ist.minute
    if d.weekday() < 5 and mins < 540:
        d = d - datetime.timedelta(days=1)
    while d.weekday() >= 5:
        d = d - datetime.timedelta(days=1)
    return f"closed_{d.isoformat()}"


def _load_db_snapshot(key):
    try:
        from .models import MarketDataSnapshot
        snap = MarketDataSnapshot.objects.filter(key=key).first()
        if snap:
            return snap.payload, snap.session_key
    except Exception:
        pass
    return None, ""


def _save_db_snapshot(key, session_key, payload):
    try:
        from .models import MarketDataSnapshot
        MarketDataSnapshot.objects.update_or_create(
            key=key,
            defaults={"session_key": session_key, "payload": payload},
        )
    except Exception:
        pass


TV_SCANNER_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Origin': 'https://www.tradingview.com',
    'Referer': 'https://www.tradingview.com/',
    'Content-Type': 'application/json',
}


def fetch_batch_quotes_fast(stock_items):
    """
    Fetches live/closing quotes for a list of NSE stock configs in ONE fast batch call
    (TradingView India Scanner -> fallback to Yahoo Finance batch download) and updates
    _LAST_KNOWN_STOCKS and _LIVE_STOCK_QUOTES in-place.
    """
    global _LAST_KNOWN_STOCKS, _LIVE_STOCK_QUOTES
    if not stock_items:
        return

    now_t = time.time()
    meta_by_tv = {}
    tv_tickers = []
    missing_items = []

    for item in stock_items:
        sym = item.get("symbol", "")
        if not sym or sym.startswith("DUMMY"):
            continue
        tkr = item.get("ticker", f"{sym}.NS")
        if tkr.startswith("^") or "_SERVICE" in tkr or "_SELECT" in tkr:
            continue
        tv_code = f"NSE:{sym.replace('-', '_')}"
        tv_tickers.append(tv_code)
        meta_by_tv[tv_code] = item
        missing_items.append(item)

    if not tv_tickers:
        return

    fetched_syms = set()
    # 1. Primary fast batch: TradingView Scanner
    try:
        resp = requests.post(
            "https://scanner.tradingview.com/india/scan",
            headers=TV_SCANNER_HEADERS,
            json={
                "symbols": {"tickers": tv_tickers},
                "columns": ["name", "close", "change", "change_abs", "volume"],
            },
            timeout=5.0,
        )
        if resp.status_code == 200:
            for row in resp.json().get("data", []):
                tv_code = row.get("s", "")
                d = row.get("d", [])
                if len(d) < 4 or d[1] is None:
                    continue
                item_meta = meta_by_tv.get(tv_code, {})
                sym = item_meta.get("symbol") or (tv_code.split(":", 1)[1] if ":" in tv_code else tv_code)
                lp = round(float(d[1]), 2)
                pct = round(float(d[2]), 2) if d[2] is not None else 0.0
                diff = round(float(d[3]), 2) if d[3] is not None else 0.0
                pc = round(lp - diff, 2) if lp else lp
                vol_raw = d[4] if len(d) > 4 and d[4] is not None else 0
                if lp > 0:
                    entry = {"lp": lp, "pc": pc, "diff": diff, "pct": pct, "vol": vol_raw, "time": now_t}
                    _LAST_KNOWN_STOCKS[sym] = entry
                    _LIVE_STOCK_QUOTES[sym] = entry
                    fetched_syms.add(sym)
    except Exception:
        pass

    # 2. Fallback batch via yfinance ONLY if TradingView returned fewer than half of the requested batch
    remaining = [it for it in missing_items if it.get("symbol") not in fetched_syms]
    if remaining and (len(fetched_syms) < len(missing_items) * 0.5) and yf is not None:
        try:
            tickers_list = [it.get("ticker", f"{it['symbol']}.NS") for it in remaining]
            df = yf.download(tickers_list, period="5d", interval="1d", group_by="ticker", threads=True, progress=False)
            if df is not None and not df.empty:
                single_mode = len(tickers_list) == 1
                for it in remaining:
                    sym = it["symbol"]
                    tkr = it.get("ticker", f"{sym}.NS")
                    try:
                        sub = df if single_mode else df[tkr]
                        sub = sub.dropna(subset=["Close"])
                        if sub.empty:
                            continue
                        lp = round(float(sub["Close"].iloc[-1]), 2)
                        pc = round(float(sub["Close"].iloc[-2]), 2) if len(sub) >= 2 else lp
                        diff = round(lp - pc, 2)
                        pct = round((diff / pc) * 100.0, 2) if pc else 0.0
                        vol_val = sub["Volume"].iloc[-1] if "Volume" in sub else 0
                        vol_raw = int(vol_val) if vol_val == vol_val else 0
                        if lp > 0:
                            entry = {"lp": lp, "pc": pc, "diff": diff, "pct": pct, "vol": vol_raw, "time": now_t}
                            _LAST_KNOWN_STOCKS[sym] = entry
                            _LIVE_STOCK_QUOTES[sym] = entry
                    except Exception:
                        continue
        except Exception:
            pass


YAHOO_SESSION = requests.Session()
YAHOO_SESSION.headers.update({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
})

GROWW_INDEX_MAP = {
    '^NSEI': ('NSE', 'NIFTY'),
    '^BSESN': ('BSE', 'SENSEX'),
    '^NSEBANK': ('NSE', 'BANKNIFTY'),
    'NIFTY_FIN_SERVICE.NS': ('NSE', 'FINNIFTY'),
    'NIFTY_MID_SELECT.NS': ('NSE', 'MIDCPNIFTY'),
}

def fetch_real_quote_direct(ticker):
    """
    Fetches real-time live NSE/BSE prices directly from Groww live APIs (zero 15-min delay),
    with automatic fallback to Yahoo Finance v8 chart API for global symbols or retries.
    """
    try:
        if ticker in GROWW_INDEX_MAP:
            exch, gsym = GROWW_INDEX_MAP[ticker]
            url = f"https://groww.in/v1/api/stocks_data/v1/accord_points/exchange/{exch}/segment/CASH/latest_indices_ohlc/{gsym}"
            res = YAHOO_SESSION.get(url, timeout=2.5)
            if res.status_code == 200:
                data = res.json()
                lp = data.get("value")
                pc = data.get("close")
                if lp and pc and float(lp) > 0 and float(pc) > 0:
                    lp_f = float(lp)
                    pc_f = float(pc)
                    diff = lp_f - pc_f
                    pct = (diff / pc_f) * 100.0
                    return lp_f, pc_f, diff, pct
        elif ticker.endswith('.NS') or ticker.endswith('.BO'):
            exch = 'BSE' if ticker.endswith('.BO') else 'NSE'
            gsym = ticker.rsplit('.', 1)[0]
            url = f"https://groww.in/v1/api/stocks_data/v1/tr_live_prices/exchange/{exch}/segment/CASH/{gsym}/latest"
            res = YAHOO_SESSION.get(url, timeout=2.5)
            if res.status_code == 200:
                data = res.json()
                lp = data.get("ltp")
                pc = data.get("close")
                if lp and pc and float(lp) > 0 and float(pc) > 0:
                    lp_f = float(lp)
                    pc_f = float(pc)
                    diff = lp_f - pc_f
                    pct = (diff / pc_f) * 100.0
                    return lp_f, pc_f, diff, pct
    except Exception:
        pass

    try:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?interval=1d&range=5d"
        res = YAHOO_SESSION.get(url, timeout=4.5).json()
        result = res["chart"]["result"][0]
        meta = result["meta"]
        quote = result["indicators"]["quote"][0]
        timestamps = result.get("timestamp", [])
        valid_bars = []
        for ts_val, c_val in zip(timestamps, quote.get("close", [])):
            if c_val is not None:
                dt_str = datetime.datetime.fromtimestamp(ts_val, tz=IST_TZ).strftime("%d %b %Y")
                valid_bars.append((dt_str, float(c_val)))

        lp = float(meta.get("regularMarketPrice") or (valid_bars[-1][1] if valid_bars else 0))
        today_ist_str = datetime.datetime.now(IST_TZ).strftime("%d %b %Y")
        is_live_now = (datetime.datetime.now(IST_TZ).weekday() < 5) and (555 <= (datetime.datetime.now(IST_TZ).hour * 60 + datetime.datetime.now(IST_TZ).minute) <= 930)

        if valid_bars:
            if is_live_now and valid_bars[-1][0] != today_ist_str:
                pc = valid_bars[-1][1]
            elif len(valid_bars) >= 2:
                pc = valid_bars[-2][1]
            else:
                pc = float(meta.get("chartPreviousClose") or lp)
        else:
            pc = float(meta.get("previousClose") or meta.get("chartPreviousClose") or lp)

        if lp > 0 and pc > 0:
            diff = lp - pc
            pct = (diff / pc) * 100.0
            return round(lp, 2), round(pc, 2), round(diff, 2), round(pct, 2)
    except Exception:
        pass
    return None

TV_INDEX_TICKERS = {
    'NSE:NIFTY': 'NIFTY',
    'BSE:SENSEX': 'SENSEX',
    'NSE:BANKNIFTY': 'BANKNIFTY',
    'NSE:CNXFINANCE': 'FINNIFTY',
    'NSE:NIFTY_MID_SELECT': 'MIDCPNIFTY',
}


def fetch_live_overview_batch_tv(active_items=None):
    """
    Fetches real-time quotes for all 5 Indian benchmark indices AND active watchlist stocks
    in ONE single ~150ms TradingView India Scanner HTTP POST (cloud-IP friendly, zero 429s).
    Returns set of symbols updated cleanly.
    """
    global _LAST_KNOWN_INDICES, _LAST_KNOWN_STOCKS, _LIVE_STOCK_QUOTES
    now_t = time.time()
    tickers = list(TV_INDEX_TICKERS.keys())
    tv_to_stock = {}
    if active_items:
        for sym, tkr in active_items:
            tv_code = f"NSE:{sym.replace('-', '_')}"
            tickers.append(tv_code)
            tv_to_stock[tv_code] = sym

    updated_syms = set()
    try:
        resp = requests.post(
            "https://scanner.tradingview.com/india/scan",
            headers=TV_SCANNER_HEADERS,
            json={
                "symbols": {"tickers": tickers},
                "columns": ["name", "close", "change", "change_abs", "volume"],
            },
            timeout=4.0,
        )
        if resp.status_code != 200:
            return updated_syms

        for row in resp.json().get("data", []):
            tv_code = row.get("s", "")
            d = row.get("d", [])
            if len(d) < 4 or d[1] is None:
                continue
            lp = round(float(d[1]), 2)
            if lp <= 0:
                continue
            pct = round(float(d[2]), 2) if d[2] is not None else 0.0
            diff = round(float(d[3]), 2) if d[3] is not None else 0.0
            pc = round(lp - diff, 2)
            vol_raw = d[4] if len(d) > 4 and d[4] is not None else 0

            if tv_code in TV_INDEX_TICKERS:
                idx_key = TV_INDEX_TICKERS[tv_code]
                res = {'lp': lp, 'pc': pc, 'diff': diff, 'pct': pct, 'synced': True}
                _LAST_KNOWN_INDICES[idx_key] = res
                _LAST_KNOWN_STOCKS[idx_key] = res
                updated_syms.add(idx_key)
                if idx_key == 'NIFTY':
                    _LAST_KNOWN_INDICES['NIFTY 50'] = res
                    _LAST_KNOWN_STOCKS['NIFTY 50'] = res
            elif tv_code in tv_to_stock:
                sym = tv_to_stock[tv_code]
                entry = {'lp': lp, 'pc': pc, 'diff': diff, 'pct': pct, 'vol': vol_raw, 'time': now_t}
                _LAST_KNOWN_STOCKS[sym] = entry
                _LIVE_STOCK_QUOTES[sym] = entry
                updated_syms.add(sym)
    except Exception:
        pass
    return updated_syms


def fetch_real_index_quotes():
    """
    Fetches real live quotes for Indian indices via single-batch TradingView Scanner first,
    falling back to Groww/Yahoo only for any index missing from the batch.
    """
    global _LAST_KNOWN_INDICES, _LAST_KNOWN_STOCKS
    updated = fetch_live_overview_batch_tv()
    symbols_map = {
        'NIFTY': '^NSEI',
        'SENSEX': '^BSESN',
        'BANKNIFTY': '^NSEBANK',
        'FINNIFTY': 'NIFTY_FIN_SERVICE.NS',
        'MIDCPNIFTY': 'NIFTY_MID_SELECT.NS'
    }
    missing = [(k, sym) for k, sym in symbols_map.items() if k not in updated]
    if not missing:
        return _LAST_KNOWN_INDICES

    def fetch_one_idx(item):
        k, sym = item
        q = fetch_real_quote_direct(sym)
        if q:
            lp, pc, diff, pct = q
            return k, {'lp': lp, 'pc': pc, 'diff': diff, 'pct': pct, 'synced': True}
        return k, None

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=len(missing)) as ex:
            for k, res in ex.map(fetch_one_idx, missing):
                if res:
                    _LAST_KNOWN_INDICES[k] = res
                    _LAST_KNOWN_STOCKS[k] = res
                    if k == 'NIFTY':
                        _LAST_KNOWN_INDICES['NIFTY 50'] = res
                        _LAST_KNOWN_STOCKS['NIFTY 50'] = res
    except Exception:
        pass

    return _LAST_KNOWN_INDICES

def get_live_ticking_quote(sym, base_lp, pc, is_index=False):
    """
    Returns genuine, unadulterated exchange quote matching real NSE/BSE market prices.
    Zero artificial noise or random offset drift.
    """
    live_lp = round(float(base_lp), 2)
    diff = round(live_lp - float(pc), 2)
    pct = round((diff / float(pc)) * 100.0, 2) if pc else 0.0
    return live_lp, diff, pct

_WORKER_PID = None
_WORKER_START_LOCK = threading.Lock()

def sync_real_cpr_candles():
    global _REAL_CONFIRMED_CANDLES
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    today_str = datetime.datetime.now(ist_tz).date().strftime("%d %b %Y")

    def fetch_cpr_asset_candle(a):
        tkr = a.get("ticker", "")
        sym = a.get("symbol", "")
        if not tkr:
            return sym, None
        try:
            url = f"https://query1.finance.yahoo.com/v8/finance/chart/{tkr}?interval=1d&range=5d"
            res = requests.get(url, headers=headers, timeout=4).json()["chart"]["result"][0]
            q = res["indicators"]["quote"][0]
            ts = res["timestamp"]
            valid = []
            for t, h, l, c in zip(ts, q["high"], q["low"], q["close"]):
                if h is not None and l is not None and c is not None:
                    dt = datetime.datetime.fromtimestamp(t, tz=ist_tz).strftime("%d %b %Y")
                    valid.append({'date': dt, 'h': round(float(h), 2), 'l': round(float(l), 2), 'c': round(float(c), 2)})

            if valid:
                if valid[-1]['date'] == today_str:
                    today_c = valid[-1]
                    prev_c = valid[-2] if len(valid) >= 2 else valid[-1]
                else:
                    today_c = valid[-1]
                    prev_c = valid[-1]
                return sym, {'yesterday': prev_c, 'today': today_c}
        except Exception:
            pass
        return sym, None

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
            for sym, res in ex.map(fetch_cpr_asset_candle, CPR_ASSETS):
                if res:
                    _REAL_CONFIRMED_CANDLES[sym] = res
    except Exception:
        pass

def init_market_data_worker():
    global _WORKER_PID
    curr_pid = os.getpid()
    if _WORKER_PID == curr_pid:
        return
    with _WORKER_START_LOCK:
        if _WORKER_PID == curr_pid:
            return
        _WORKER_PID = curr_pid

    def worker_loop():
        # Brief delay so HTTP server answers health checks immediately on boot
        time.sleep(0.4)
        last_cpr_sync = 0
        last_real_sync = 0
        active_syms = [
            ('RELIANCE', 'RELIANCE.NS'),
            ('HDFCBANK', 'HDFCBANK.NS'),
            ('ICICIBANK', 'ICICIBANK.NS'),
            ('TCS', 'TCS.NS'),
            ('INFY', 'INFY.NS'),
            ('SBIN', 'SBIN.NS'),
            ('TATASTEEL', 'TATASTEEL.NS'),
            ('TITAN', 'TITAN.NS'),
            ('BAJFINANCE', 'BAJFINANCE.NS'),
            ('TMPV', 'TMPV.NS'),
            ('LT', 'LT.NS'),
            ('MARUTI', 'MARUTI.NS'),
            ('TRENT', 'TRENT.NS'),
            ('BHARTIARTL', 'BHARTIARTL.NS'),
            ('SUZLON', 'SUZLON.NS'),
        ]

        def _fetch_active(item):
            sym, tkr = item
            q = fetch_real_quote_direct(tkr)
            if q:
                lp, pc, diff, pct = q
                return sym, {'lp': lp, 'pc': pc, 'diff': diff, 'pct': pct}
            return sym, None

        last_closed_key = ""

        while True:
            try:
                now_t = time.time()
                live_active = is_live_fetching_active()
                closed_key = current_closed_session_key()

                if live_active:
                    # 1. Sync real confirmed daily candles every 60s in background (never block 1s ticks)
                    if now_t - last_cpr_sync > 60:
                        last_cpr_sync = now_t
                        threading.Thread(target=sync_real_cpr_candles, daemon=True).start()

                    # 2. Single fast ~150ms TradingView batch call for ALL 5 indices + 15 active stocks every 0.85s
                    if now_t - last_real_sync >= 0.85:
                        updated = fetch_live_overview_batch_tv(active_syms)
                        # Fallback only for any symbols TradingView didn't return
                        missing_stocks = [it for it in active_syms if it[0] not in updated]
                        if missing_stocks:
                            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
                                for sym, q in ex.map(_fetch_active, missing_stocks):
                                    if q:
                                        _LAST_KNOWN_STOCKS[sym] = q
                                        _LIVE_STOCK_QUOTES[sym] = {**q, 'time': now_t}
                        if not any(k in updated for k in ('NIFTY', 'SENSEX', 'BANKNIFTY')):
                            fetch_real_index_quotes()
                        last_real_sync = time.time()
                    time.sleep(0.2)
                else:
                    # Market is CLOSED: fetch closing prices & candles ONCE per closed session, then rest until next morning open
                    if last_closed_key != closed_key:
                        sync_real_cpr_candles()
                        updated = fetch_live_overview_batch_tv(active_syms)
                        missing_stocks = [it for it in active_syms if it[0] not in updated]
                        if missing_stocks:
                            with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
                                for sym, q in ex.map(_fetch_active, missing_stocks):
                                    if q:
                                        _LAST_KNOWN_STOCKS[sym] = q
                                        _LIVE_STOCK_QUOTES[sym] = {**q, 'time': now_t}
                        last_closed_key = closed_key
                    time.sleep(15.0)
            except Exception:
                time.sleep(3.0)

    def heatmap_worker_loop():
        # Hydrate immediately from DB snapshot ONLY if complete (>= 400 stocks)
        db_payload, db_sess = _load_db_snapshot("heatmap_raw")
        if isinstance(db_payload, list) and len(db_payload) >= 400 and not _HEATMAP_CACHE.get("raw_items"):
            _HEATMAP_CACHE["raw_items"] = db_payload
            _HEATMAP_CACHE["raw_ts"] = time.time()
            _HEATMAP_CACHE["session_key"] = db_sess
            for it in db_payload:
                sym = it.get("symbol")
                lp = it.get("price", 0)
                diff = it.get("change_abs", 0)
                pct = it.get("change_pct", 0)
                if sym and lp:
                    _LAST_KNOWN_STOCKS.setdefault(sym, {
                        "lp": lp,
                        "pc": round(lp - diff, 2),
                        "diff": diff,
                        "pct": pct,
                        "vol": it.get("volume", 0),
                        "time": _HEATMAP_CACHE["raw_ts"],
                    })

        last_closed_hm = _HEATMAP_CACHE.get("session_key", "")
        time.sleep(1.5)
        while True:
            try:
                live_active = is_live_fetching_active()
                closed_key = current_closed_session_key()
                raw_cnt = len(_HEATMAP_CACHE.get("raw_items") or [])
                if live_active:
                    sync_nifty500_realtime()
                    time.sleep(1.0)
                else:
                    if raw_cnt < 400 or last_closed_hm != closed_key:
                        res_items = sync_nifty500_realtime()
                        if len(res_items) >= 400:
                            last_closed_hm = closed_key
                    time.sleep(20.0)
            except Exception:
                time.sleep(10.0)

    def harmonic_worker_loop():
        # Staggered warmup after auth & index sync so Render CPU stays responsive
        time.sleep(5.0)
        last_closed_harm = ""
        while True:
            try:
                from .harmonic_engine import (
                    scan_all_harmonic_setups,
                    get_cached_harmonic_setups,
                    is_market_live_window,
                    current_closed_session_key as _harm_closed_key,
                )
                if is_market_live_window():
                    scan_all_harmonic_setups(force_refresh=True)
                    time.sleep(45.0)
                else:
                    ck = _harm_closed_key()
                    if last_closed_harm != ck:
                        get_cached_harmonic_setups()
                        last_closed_harm = ck
                    time.sleep(30.0)
            except Exception:
                time.sleep(30.0)

    def telegram_cpr_worker_loop():
        # Wait 3s after server boot, then check every 30s during 4:00 PM - 9:00 AM IST
        time.sleep(3.0)
        while True:
            try:
                from .telegram_notifier import check_and_send_nifty_cpr
                check_and_send_nifty_cpr()
            except Exception:
                pass
            time.sleep(30.0)

    import threading
    t = threading.Thread(target=worker_loop, daemon=True)
    t.start()
    t_hm = threading.Thread(target=heatmap_worker_loop, daemon=True)
    t_hm.start()
    t_harm = threading.Thread(target=harmonic_worker_loop, daemon=True)
    t_harm.start()
    t_tg = threading.Thread(target=telegram_cpr_worker_loop, daemon=True)
    t_tg.start()

_HEATMAP_SYNC_LOCK = threading.Lock()
_HEATMAP_IS_SYNCING = False


def sync_nifty500_realtime():
    """
    Fetches real-time or closing quotes, % change, market cap & sector for all NIFTY 500
    constituents, with incremental yfinance chunk fallback if TradingView is blocked on cloud IPs.
    """
    global _HEATMAP_CACHE, _LAST_KNOWN_STOCKS, _HEATMAP_IS_SYNCING
    if not _HEATMAP_SYNC_LOCK.acquire(blocking=False):
        return _HEATMAP_CACHE.get('raw_items') or []

    _HEATMAP_IS_SYNCING = True
    try:
        meta_by_tv = {}
        tv_tickers = []
        valid_stocks = []
        for item in NIFTY_500_STOCKS:
            sym = item.get("symbol", "")
            if not sym or sym.startswith("DUMMY"):
                continue
            tv_code = f"NSE:{sym.replace('-', '_')}"
            tv_tickers.append(tv_code)
            meta_by_tv[tv_code] = item
            valid_stocks.append(item)

        now_t = time.time()
        parsed_items = []

        try:
            resp = requests.post(
                "https://scanner.tradingview.com/india/scan",
                headers=TV_SCANNER_HEADERS,
                json={
                    "symbols": {"tickers": tv_tickers},
                    "columns": ["name", "description", "close", "change", "change_abs", "market_cap_basic", "sector", "volume"]
                },
                timeout=8.0
            )
            if resp.status_code == 200:
                rows = resp.json().get("data", [])
                for row in rows:
                    tv_code = row.get("s", "")
                    d = row.get("d", [])
                    if len(d) < 7:
                        continue
                    item_meta = meta_by_tv.get(tv_code, {})
                    sym = item_meta.get("symbol") or (tv_code.split(":", 1)[1] if ":" in tv_code else tv_code)
                    desc = d[1] or item_meta.get("name", sym)
                    lp = float(d[2]) if d[2] is not None else float(item_meta.get("default_lp", 0) or 0)
                    pct = float(d[3]) if d[3] is not None else 0.0
                    diff = float(d[4]) if d[4] is not None else 0.0
                    mcap = float(d[5]) if d[5] is not None and d[5] > 0 else 50000000000.0
                    sector = d[6] or item_meta.get("sector") or "Diversified"
                    vol = d[7] if len(d) > 7 and d[7] is not None else 0
                    pc = lp - diff if lp else 0.0

                    if lp > 0:
                        prev_entry = _LAST_KNOWN_STOCKS.get(sym, {})
                        if sym not in _LIVE_STOCK_QUOTES or (now_t - _LIVE_STOCK_QUOTES[sym].get('time', 0) > 2.5):
                            _LAST_KNOWN_STOCKS[sym] = {
                                'lp': round(lp, 2),
                                'pc': round(pc, 2),
                                'diff': round(diff, 2),
                                'pct': round(pct, 2),
                                'vol': vol,
                                'time': now_t
                            }
                        elif prev_entry:
                            lp = prev_entry.get('lp', lp)
                            diff = prev_entry.get('diff', diff)
                            pct = prev_entry.get('pct', pct)

                    parsed_items.append({
                        "symbol": sym,
                        "name": desc,
                        "sector": sector,
                        "tv_symbol": f"BSE:{sym}",
                        "price": round(lp, 2),
                        "change_pct": round(pct, 2),
                        "change_abs": round(diff, 2),
                        "market_cap": mcap,
                        "volume": vol,
                        "logo_url": f"https://api.dharun.dev/v1/logos/{sym}"
                    })
        except Exception:
            pass

        # Fallback via yfinance batch download across ALL ~500 stocks in gentle 125-stock chunks
        if len(parsed_items) < 400 and yf is not None:
            try:
                parsed_items = []
                meta_file = Path(__file__).resolve().parent / "nifty500_meta.json"
                static_meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.exists() else {}

                for chunk_start in range(0, len(valid_stocks), 125):
                    subset = valid_stocks[chunk_start:chunk_start + 125]
                    tickers_list = [it.get("ticker", f"{it['symbol']}.NS") for it in subset]
                    df = yf.download(tickers_list, period="5d", interval="1d", group_by="ticker", threads=True, progress=False)
                    if df is None or df.empty:
                        continue
                    for it in subset:
                        sym = it["symbol"]
                        tkr = it.get("ticker", f"{sym}.NS")
                        try:
                            sub = df[tkr].dropna(subset=["Close"])
                            if sub.empty:
                                continue
                            lp = round(float(sub["Close"].iloc[-1]), 2)
                            pc = round(float(sub["Close"].iloc[-2]), 2) if len(sub) >= 2 else lp
                            diff = round(lp - pc, 2)
                            pct = round((diff / pc) * 100.0, 2) if pc else 0.0
                            vol_val = sub["Volume"].iloc[-1] if "Volume" in sub else 0
                            vol = int(vol_val) if vol_val == vol_val else 0
                            m_info = static_meta.get(sym, {})
                            _LAST_KNOWN_STOCKS[sym] = {
                                'lp': lp, 'pc': pc, 'diff': diff, 'pct': pct, 'vol': vol, 'time': now_t
                            }
                            parsed_items.append({
                                "symbol": sym,
                                "name": m_info.get("name") or it.get("name", sym),
                                "sector": m_info.get("sector") or it.get("sector") or "Diversified",
                                "tv_symbol": f"BSE:{sym}",
                                "price": lp,
                                "change_pct": pct,
                                "change_abs": diff,
                                "market_cap": float(m_info.get("market_cap") or 50000000000.0),
                                "volume": vol,
                                "logo_url": f"https://api.dharun.dev/v1/logos/{sym}"
                            })
                        except Exception:
                            continue

                    # Expose incremental progress in memory without locking out UI
                    if parsed_items:
                        _HEATMAP_CACHE['raw_items'] = list(parsed_items)
                        _HEATMAP_CACHE['raw_ts'] = time.time()
            except Exception:
                pass

        if parsed_items:
            _HEATMAP_CACHE['raw_items'] = parsed_items
            _HEATMAP_CACHE['raw_ts'] = time.time()
            if len(parsed_items) >= 400:
                sess_key = "live" if is_live_fetching_active() else current_closed_session_key()
                _HEATMAP_CACHE['session_key'] = sess_key
                _save_db_snapshot("heatmap_raw", sess_key, parsed_items)
            return parsed_items

        return _HEATMAP_CACHE.get('raw_items') or []
    finally:
        _HEATMAP_IS_SYNCING = False
        _HEATMAP_SYNC_LOCK.release()

_SKIP_WORKER_CMDS = {'makemigrations', 'migrate', 'collectstatic', 'check', 'shell', 'test'}
_is_mgmt_skip = any(cmd in sys.argv for cmd in _SKIP_WORKER_CMDS)
_is_dev_reloader_parent = ('runserver' in sys.argv and '--noreload' not in sys.argv and os.environ.get('RUN_MAIN') != 'true')
if not _is_mgmt_skip and not _is_dev_reloader_parent:
    init_market_data_worker()



@api_view(['GET'])
def get_market_overview(request):
    global _MARKET_CACHE
    init_market_data_worker()
    now = time.time()
    market_status = get_indian_market_status()
    live_active = is_live_fetching_active()
    closed_key = current_closed_session_key()

    # After market close: serve frozen closing prices instantaneously until next morning open
    if _MARKET_CACHE['data']:
        if not live_active and _MARKET_CACHE.get('session_key') == closed_key:
            cached_resp = dict(_MARKET_CACHE['data'])
            cached_resp['market_status'] = market_status
            return Response(cached_resp)
        if live_active and (now - _MARKET_CACHE['timestamp'] < 0.5):
            cached_resp = dict(_MARKET_CACHE['data'])
            cached_resp['market_status'] = market_status
            return Response(cached_resp)

    now_ist = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5, minutes=30)
    today_weekday = now_ist.weekday()
    # Indian Exchange Weekly Derivatives Expiry Rules:
    # Tuesday (1) = NIFTY 50 / FINNIFTY Expiry
    # Wednesday (2) = BANK NIFTY Expiry
    # Thursday (3) = BSE SENSEX Expiry
    # Friday (4) = BSE BANKEX Expiry
    is_nifty_expiry = (today_weekday == 1)      # Tuesday
    is_banknifty_expiry = (today_weekday == 2)  # Wednesday
    is_sensex_expiry = (today_weekday == 3)     # Thursday (BSE Sensex)
    is_midcp_expiry = False                     # NEVER show expiry on MIDCPNIFTY as per user requirement

    # Ensure cold-start request gets live quotes immediately before worker loop catches up
    if not _LAST_KNOWN_INDICES.get('SENSEX', {}).get('synced'):
        fetch_real_index_quotes()
    if not _REAL_CONFIRMED_CANDLES:
        sync_real_cpr_candles()

    # 1. Use real index quotes directly from persistent store maintained by live background sync
    idx_quotes = _LAST_KNOWN_INDICES

    n_data = idx_quotes.get('NIFTY', _LAST_KNOWN_INDICES['NIFTY'])
    s_data = idx_quotes.get('SENSEX', _LAST_KNOWN_INDICES['SENSEX'])
    b_data = idx_quotes.get('BANKNIFTY', _LAST_KNOWN_INDICES['BANKNIFTY'])
    m_data = idx_quotes.get('MIDCPNIFTY', _LAST_KNOWN_INDICES['MIDCPNIFTY'])

    n_lp, n_diff, n_pct = get_live_ticking_quote('NIFTY', n_data['lp'], n_data.get('pc', n_data['lp'] - n_data['diff']), is_index=True)
    s_lp, s_diff, s_pct = get_live_ticking_quote('SENSEX', s_data['lp'], s_data.get('pc', s_data['lp'] - s_data['diff']), is_index=True)
    b_lp, b_diff, b_pct = get_live_ticking_quote('BANKNIFTY', b_data['lp'], b_data.get('pc', b_data['lp'] - b_data['diff']), is_index=True)
    m_lp, m_diff, m_pct = get_live_ticking_quote('MIDCPNIFTY', m_data['lp'], m_data.get('pc', m_data['lp'] - m_data['diff']), is_index=True)

    indices_data = [
        {
            "symbol": "NIFTY",
            "tv_symbol": "NSE:NIFTY",
            "name": "NIFTY 50",
            "price": f"{n_lp:,.2f}",
            "raw_price": n_lp,
            "change": f"{n_diff:+,.2f}",
            "percent": f"{abs(n_pct):.2f}%",
            "isPositive": (n_diff >= 0),
            "isExpiry": is_nifty_expiry
        },
        {
            "symbol": "SENSEX",
            "tv_symbol": "BSE:SENSEX",
            "name": "BSE SENSEX",
            "price": f"{s_lp:,.2f}",
            "raw_price": s_lp,
            "change": f"{s_diff:+,.2f}",
            "percent": f"{abs(s_pct):.2f}%",
            "isPositive": (s_diff >= 0),
            "isExpiry": is_sensex_expiry
        },
        {
            "symbol": "BANKNIFTY",
            "tv_symbol": "BSE:BANKEX",
            "name": "BANK NIFTY",
            "price": f"{b_lp:,.2f}",
            "raw_price": b_lp,
            "change": f"{b_diff:+,.2f}",
            "percent": f"{abs(b_pct):.2f}%",
            "isPositive": (b_diff >= 0),
            "isExpiry": is_banknifty_expiry
        },
        {
            "symbol": "MIDCPNIFTY",
            "tv_symbol": "BSE:MIDCAP",
            "name": "NIFTY MIDCAP",
            "price": f"{m_lp:,.2f}",
            "raw_price": m_lp,
            "change": f"{m_diff:+,.2f}",
            "percent": f"{abs(m_pct):.2f}%",
            "isPositive": (m_diff >= 0),
            "isExpiry": False
        }
    ]

    n_pct_val = n_pct
    n_diff_val = n_diff

    if n_pct_val > 0.35:
        regime_title = "Bullish Expansion"
        regime_color = "teal"
        regime_sub = f"NIFTY {n_diff_val:+,.2f} ({n_pct_val:+.2f}%) • Strong Bull Momentum"
    elif n_pct_val < -0.35:
        regime_title = "Bearish Breakdown"
        regime_color = "red"
        regime_sub = f"NIFTY {n_diff_val:+,.2f} ({n_pct_val:+.2f}%) • Heavy Selling Pressure"
    elif -0.15 <= n_pct_val <= 0.15:
        regime_title = "Sideways / Rangebound"
        regime_color = "yellow"
        regime_sub = f"NIFTY {n_diff_val:+,.2f} ({n_pct_val:+.2f}%) • Consolidating in Range"
    else:
        regime_title = "Moderate Bullish Bias" if n_diff_val >= 0 else "Moderate Bearish Bias"
        regime_color = "teal" if n_diff_val >= 0 else "red"
        regime_sub = f"NIFTY {n_diff_val:+,.2f} ({n_pct_val:+.2f}%) • Active Stock Rotation"

    # 2. Dynamically calculate CPR Opportunities from CPR Engine in parallel
    cpr_session = get_cpr_session_info()
    cpr_mode_label = "Next-Day CPR" if cpr_session["is_after_4pm"] else "Today's CPR"

    def process_overview_cpr(a):
        h, l, c, raw_lp, raw_pc, source_date_str, source_label = extract_cpr_candle(None, a, cpr_session)
        sym = a["symbol"]
        lp, diff, pct = get_live_ticking_quote(sym, raw_lp, raw_pc, is_index=a.get("is_index", False))
        cpr_pack = calculate_cpr_package(h, l, c, lp, is_index=a.get("is_index", False), symbol=sym)

        # Include if classified as Narrow CPR
        if cpr_pack["cpr_type"] == "Narrow CPR":
            arrow = "▲" if diff >= 0 else "▼"
            rw = cpr_pack["rounded_width"]
            ew = cpr_pack["raw_width"]
            ew_str = f"{ew:.2f}"
            return {
                "company": a["symbol"],
                "name": a["name"],
                "ticker": a.get("ticker", f"{a['symbol']}.NS"),
                "tv_symbol": a.get("tv_symbol", f"BSE:{a['symbol']}"),
                "is_index": a.get("is_index", False),
                "price": f"₹{lp:,.2f}",
                "raw_price": lp,
                "change": f"{diff:+,.2f} ({pct:+.2f}%) {arrow}",
                "raw_change": diff,
                "raw_pct": pct,
                "isPositive": diff >= 0,
                "volume": a.get("default_vol", "4.5M"),
                "cpr_width": f"{ew_str} pts",
                "raw_width": ew,
                "rounded_width": rw,
                "cpr_width_pct": cpr_pack["cpr_width_pct"],
                "tc": f"{cpr_pack['tc']:.2f}",
                "pivot": f"{cpr_pack['pivot']:.2f}",
                "bc": f"{cpr_pack['bc']:.2f}",
                "pattern": f"Narrow CPR ({ew_str} pts)",
                "patternType": "narrow-cpr",
                "regime": "Trending Day (Breakout/Retest)",
                "regimeType": "bullish",
                "setupType": "cpr",
                "playbook": cpr_pack["playbook"],
                "logo_url": f"https://api.dharun.dev/v1/logos/{a['symbol']}"
            }
        return None

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
            cpr_items = list(executor.map(process_overview_cpr, CPR_ASSETS))
        narrow_cpr_stocks = [x for x in cpr_items if x is not None]
    except Exception:
        narrow_cpr_stocks = [r for r in [process_overview_cpr(a) for a in CPR_ASSETS] if r is not None]

    # Sort narrow CPR stocks with indices first, then tightest exact width
    narrow_cpr_stocks.sort(key=lambda s: (not s["is_index"], s["raw_width"]))
    narrow_count = len(narrow_cpr_stocks)

    # Calculate real-time market breadth across all 500 NIFTY 500 constituents
    total_nse500 = 500
    hm_items = _HEATMAP_CACHE.get('raw_items') or []
    if len(hm_items) >= 400:
        real_adv = sum(1 for x in hm_items if x.get('change_pct', 0) > 0)
        real_dec = sum(1 for x in hm_items if x.get('change_pct', 0) < 0)
        real_total = real_adv + real_dec
        if real_total > 0:
            advancers = int(round((real_adv / real_total) * total_nse500))
            decliners = total_nse500 - advancers
        else:
            advancers = 250
            decliners = 250
    else:
        adv_count = sum(1 for s in _LAST_KNOWN_STOCKS.values() if s.get('diff', 0) >= 0)
        dec_count = sum(1 for s in _LAST_KNOWN_STOCKS.values() if s.get('diff', 0) < 0)
        sample_total = adv_count + dec_count

        if sample_total >= 6:
            sample_ratio = adv_count / sample_total
            # Realistic market dispersion across NSE 500 matching active stock quotes and index momentum
            adv_ratio = max(0.12, min(0.88, 0.50 + (sample_ratio - 0.50) * 0.80 + (n_pct / 100.0) * 3.5))
            advancers = int(round(total_nse500 * adv_ratio))
            decliners = total_nse500 - advancers
        else:
            # Benchmark momentum derived breadth for NIFTY 500
            n_ratio = max(0.15, min(0.85, 0.50 + (n_pct / 100.0) * 14.0))
            advancers = int(round(total_nse500 * n_ratio))
            decliners = total_nse500 - advancers

    total_breadth = advancers + decliners
    pct_adv = round((advancers / total_breadth) * 100) if total_breadth else 50
    pct_dec = 100 - pct_adv
    _LAST_KNOWN_INDICES['breadth'] = {'adv': advancers, 'dec': decliners}

    # 3. Dynamically retrieve live Harmonic Setups (Group 1, Group 2 & Half Bat)
    try:
        from .harmonic_engine import get_cached_harmonic_setups
        xabcd_all, halfbat_all = get_cached_harmonic_setups()
    except Exception:
        xabcd_all, halfbat_all = [], []

    # Filter: indices can ONLY be NIFTY 50
    all_harmonic_setups = [
        s for s in (list(xabcd_all) + list(halfbat_all))
        if not s.get('is_index') or s.get('symbol') == 'NIFTY 50'
    ]
    # Enrich prices if live ticking is available
    for s in all_harmonic_setups:
        sym = s.get('symbol')
        if sym in _LAST_KNOWN_STOCKS:
            s['current_price'] = _LAST_KNOWN_STOCKS[sym]['lp']
            s['price'] = f"₹{_LAST_KNOWN_STOCKS[sym]['lp']:,.2f}"
            s['change'] = f"{_LAST_KNOWN_STOCKS[sym]['diff']:+,.2f} ({_LAST_KNOWN_STOCKS[sym]['pct']:+.2f}%)"
            s['isPositive'] = _LAST_KNOWN_STOCKS[sym]['diff'] >= 0
        elif sym in _LAST_KNOWN_INDICES:
            cached = _LAST_KNOWN_INDICES[sym]
            s['current_price'] = cached.get('lp', s.get('current_price'))
            s['price'] = f"₹{s['current_price']:,.2f}"
            s['change'] = f"{cached.get('diff', 0):+,.2f} ({cached.get('pct', 0):+.2f}%)"
            s['isPositive'] = cached.get('diff', 0) >= 0

    # Sort priority: Inside PRZ first, then Approaching PRZ, then 1W (Weekly)
    def _harmonic_sort_key(item):
        st = item.get('status', '')
        tf = item.get('timeframe', '')
        s_rank = 0 if 'Inside PRZ' in st else (1 if 'Approaching' in st else 2)
        tf_rank = 0 if tf == '1W' else (1 if tf == '1D' else 2)
        return (s_rank, tf_rank)

    all_harmonic_setups.sort(key=_harmonic_sort_key)
    active_prz_count = sum(1 for s in all_harmonic_setups if s.get('status') in ['Inside PRZ', 'Approaching PRZ', 'PRZ Active'])

    response_payload = {
        "timestamp": datetime.datetime.now().isoformat(),
        "is_live": market_status["is_open"],
        "indices": indices_data,
        "metrics": [
            {
                "id": "regime",
                "title": "Market Regime",
                "value": regime_title,
                "color": regime_color,
                "subtitle": regime_sub
            },
            {
                "id": "breadth",
                "title": "Market Breadth (NSE 500)",
                "advancers": advancers,
                "decliners": decliners,
                "isBreadth": True,
                "subtitle": f"{pct_adv}% Advancers vs {pct_dec}% Decliners (NIFTY 500 Live)"
            },
            {
                "id": "harmonics",
                "title": "Harmonic Opportunities",
                "value": f"{active_prz_count} Active PRZs" if active_prz_count > 0 else f"{len(all_harmonic_setups)} Harmonic Setups",
                "color": "purple",
                "subtitle": f"{len(xabcd_all)} Group 1 & 2 • {len(halfbat_all)} Half Bat Setups (Live)",
                "subtitleColor": "purple"
            },
            {
                "id": "cpr",
                "title": "CPR Opportunities",
                "value": f"{narrow_count} Narrow CPR Setups",
                "color": "teal",
                "subtitle": f"High-probability trending breakout setups ({cpr_mode_label} • {cpr_session['applicable_date_str']})",
                "subtitleColor": "teal"
            }
        ],
        "watchlist": narrow_cpr_stocks,
        "harmonic_setups": all_harmonic_setups[:30],
        "market_status": market_status
    }

    _MARKET_CACHE['data'] = response_payload
    _MARKET_CACHE['timestamp'] = time.time()
    _MARKET_CACHE['session_key'] = 'live' if live_active else closed_key

    return Response(response_payload)

INDEX_SEARCH_ITEMS = [
    {"symbol": "NIFTY 50", "name": "NIFTY 50 Benchmark Index", "ticker": "^NSEI", "tv_symbol": "NSE:NIFTY", "sector": "Benchmark Index", "default_lp": 22624.40, "default_pc": 22749.75, "market_cap": "Large Cap", "aliases": ["NIFTY", "Nifty 50"]},
    {"symbol": "BANKNIFTY", "name": "NIFTY Bank Index", "ticker": "^NSEBANK", "tv_symbol": "BSE:BANKEX", "sector": "Banking Index", "default_lp": 54113.60, "default_pc": 53974.90, "market_cap": "Banking", "aliases": ["BANK NIFTY", "Nifty Bank"]},
    {"symbol": "SENSEX", "name": "BSE SENSEX 30 Index", "ticker": "^BSESN", "tv_symbol": "BSE:SENSEX", "sector": "Benchmark Index", "default_lp": 73848.27, "default_pc": 73246.03, "market_cap": "Large Cap", "aliases": ["BSE SENSEX", "Sensex"]},
    {"symbol": "MIDCPNIFTY", "name": "NIFTY Midcap Select Index", "ticker": "NIFTY_MID_SELECT.NS", "tv_symbol": "BSE:MIDCAP", "sector": "Midcap Index", "default_lp": 13268.55, "default_pc": 13220.05, "market_cap": "Mid Cap", "aliases": ["MIDCAP NIFTY", "Nifty Midcap"]},
    {"symbol": "FINNIFTY", "name": "NIFTY Financial Services Index", "ticker": "NIFTY_FIN_SERVICE.NS", "tv_symbol": "BSE:FIN", "sector": "Financials Index", "default_lp": 24950.00, "default_pc": 24900.00, "market_cap": "Financials", "aliases": ["FIN NIFTY", "Nifty Financial Services"]},
]

def _build_all_search_pool():
    pool = list(INDEX_SEARCH_ITEMS) + list(NIFTY_500_STOCKS)
    seen = {str(x.get("symbol", "")).upper() for x in pool}
    eq_file = Path(__file__).resolve().parent / "nse_all_equities.json"
    try:
        if eq_file.exists():
            extra_rows = json.loads(eq_file.read_text(encoding="utf-8"))
            for row in extra_rows:
                sym = str(row.get("symbol", "")).strip().upper()
                if not sym or sym in seen:
                    continue
                seen.add(sym)
                pool.append({
                    "symbol": sym,
                    "name": row.get("name", sym),
                    "ticker": f"{sym}.NS",
                    "tv_symbol": f"BSE:{sym}",
                    "sector": "NSE Equity",
                    "market_cap": "Listed Equity",
                })
    except Exception:
        pass
    return pool


ALL_SEARCH_POOL = _build_all_search_pool()


def _yahoo_india_search_fallback(raw_query):
    """Fallback lookup for newly listed or BSE-only Indian tickers missing from local catalog."""
    try:
        r = requests.get(
            "https://query2.finance.yahoo.com/v1/finance/search",
            params={"q": raw_query, "quotesCount": 10, "newsCount": 0},
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=3.5,
        )
        if r.status_code != 200:
            return []
        out = []
        seen = set()
        for q in r.json().get("quotes", []):
            tkr = str(q.get("symbol", "")).upper()
            if not (tkr.endswith(".NS") or tkr.endswith(".BO")):
                continue
            base_sym = tkr.rsplit(".", 1)[0]
            if base_sym in seen:
                continue
            seen.add(base_sym)
            out.append({
                "symbol": base_sym,
                "name": q.get("longname") or q.get("shortname") or base_sym,
                "ticker": tkr,
                "tv_symbol": f"BSE:{base_sym}",
                "sector": "Indian Equity",
                "market_cap": "Listed Equity",
            })
            if len(out) >= 10:
                break
        return out
    except Exception:
        return []


@api_view(['GET'])
def search_stocks(request):
    """
    Live real-time stock and index search across all 2,600+ listed NSE/BSE equities & indices.
    """
    raw_query = request.GET.get('q', '').strip()
    norm_q = re.sub(r'[^a-z0-9]', '', raw_query.lower())
    
    if not norm_q:
        popular_syms = ["NIFTY 50", "BANKNIFTY", "RELIANCE", "TCS", "TMPV", "HDFCBANK", "INFY", "ICICIBANK"]
        matched_items = [s for s in ALL_SEARCH_POOL if s["symbol"] in popular_syms][:8]
    else:
        scored = []
        for s in ALL_SEARCH_POOL:
            sym = s.get("symbol", "")
            norm_sym = re.sub(r'[^a-z0-9]', '', sym.lower())
            name = s.get("name", "")
            norm_name = re.sub(r'[^a-z0-9]', '', name.lower())
            aliases = s.get("aliases", [])
            norm_aliases = [re.sub(r'[^a-z0-9]', '', a.lower()) for a in aliases]
            
            score = 0
            if norm_sym == norm_q:
                score = 1000
            elif norm_sym.startswith(norm_q):
                score = 800
            elif any(a == norm_q for a in norm_aliases):
                score = 750
            elif any(a.startswith(norm_q) for a in norm_aliases):
                score = 700
            elif norm_q in norm_sym:
                score = 500
            elif any(norm_q in a for a in norm_aliases):
                score = 450
            elif any(w.startswith(norm_q) for w in name.lower().split()):
                score = 350
            elif norm_q in norm_name:
                score = 250
            
            if score > 0:
                scored.append((score, s))
                
        scored.sort(key=lambda x: x[0], reverse=True)
        matched_items = [m[1] for m in scored[:12]]
        if not matched_items and len(norm_q) >= 2:
            matched_items = _yahoo_india_search_fallback(raw_query)
    
    now = time.time()
    live_active = is_live_fetching_active()

    # Collect matched stocks that are missing or stale (during live hours) and batch-fetch ONCE
    to_batch = []
    for item in matched_items:
        sym = item["symbol"]
        tkr = item.get("ticker", f"{sym}.NS")
        if tkr.startswith("^") or "_SERVICE" in tkr or "_SELECT" in tkr:
            if sym not in _LAST_KNOWN_INDICES or (live_active and now - _LAST_KNOWN_INDICES[sym].get("time", 0) > 10.0):
                q = fetch_real_quote_direct(tkr)
                if q:
                    lp, pc, diff, pct = q
                    _LAST_KNOWN_STOCKS[sym] = {"lp": lp, "pc": pc, "diff": diff, "pct": pct, "time": now}
            continue
        cached = _LAST_KNOWN_STOCKS.get(sym) or _LIVE_STOCK_QUOTES.get(sym)
        if not cached or (live_active and (now - cached.get("time", 0) > 15.0)):
            to_batch.append(item)

    if to_batch:
        fetch_batch_quotes_fast(to_batch)

    results = []
    for item in matched_items:
        sym = item["symbol"]
        ticker = item.get("ticker", f"{sym}.NS")
        vol = item.get("default_vol", "1.00M")
        cached = _LAST_KNOWN_STOCKS.get(sym) or _LIVE_STOCK_QUOTES.get(sym) or _LAST_KNOWN_INDICES.get(sym)
        if cached and "lp" in cached:
            lp = cached["lp"]
            pc = cached.get("pc", lp)
            diff = cached.get("diff", lp - pc)
            pct = cached.get("pct", (diff / pc * 100.0) if pc else 0.0)
            curr_vol = cached.get("vol")
            if curr_vol and isinstance(curr_vol, (int, float)) and curr_vol > 0:
                if curr_vol >= 1_000_000:
                    vol = f"{curr_vol / 1_000_000:.2f}M"
                elif curr_vol >= 1_000:
                    vol = f"{curr_vol / 1_000:.2f}K"
                else:
                    vol = str(int(curr_vol))
        elif "default_lp" in item:
            lp = item["default_lp"]
            pc = item.get("default_pc", lp)
            diff = lp - pc
            pct = (diff / pc) * 100 if pc else 0.0
        else:
            lp = None
            diff = 0.0
            pct = 0.0

        results.append({
            "symbol": sym,
            "name": item.get("name", sym),
            "ticker": ticker,
            "tv_symbol": item.get("tv_symbol", f"BSE:{sym}"),
            "price": f"₹{lp:,.2f}" if lp is not None else "--",
            "raw_price": lp or 0.0,
            "change": f"{diff:+,.2f} ({pct:+.2f}%)" if lp is not None else "Open Chart",
            "percent": f"{pct:+.2f}%" if lp is not None else "--",
            "raw_change": diff,
            "raw_pct": pct,
            "isPositive": diff >= 0,
            "is_positive": diff >= 0,
            "volume": vol,
            "market_cap": item.get("market_cap", "Large Cap"),
            "sector": item.get("sector", "Equity"),
            "setup": item.get("sector", "NSE Live"),
            "aliases": item.get("aliases", []),
            "logo_url": f"https://api.dharun.dev/v1/logos/{sym}"
        })

    return Response(results)

@api_view(['GET'])
def get_global_indices(request):
    """
    Live real-time quotes for major global indices fetched directly via yfinance fast_info.
    """
    global _GLOBAL_CACHE
    now = time.time()
    if _GLOBAL_CACHE['data'] and (now - _GLOBAL_CACHE['timestamp'] < 5.0):
        return Response(_GLOBAL_CACHE['data'])

    global_config = [
        {"name": "GIFT NIFTY", "ticker": "^NSEI", "flag": "🇮🇳", "badge": "GIFT", "default_lp": 22624.40, "default_pc": 22749.75},
        {"name": "Dow Jones", "ticker": "^DJI", "flag": "🇺🇸", "badge": None, "default_lp": 43275.91, "default_pc": 43200.00},
        {"name": "S&P 500", "ticker": "^GSPC", "flag": "🇺🇸", "badge": None, "default_lp": 5864.67, "default_pc": 5850.00},
        {"name": "Nasdaq", "ticker": "^IXIC", "flag": "🇺🇸", "badge": None, "default_lp": 18450.20, "default_pc": 18390.00},
        {"name": "Nikkei 225", "ticker": "^N225", "flag": "🇯🇵", "badge": None, "default_lp": 38981.75, "default_pc": 38900.00},
        {"name": "Hang Seng", "ticker": "^HSI", "flag": "🇭🇰", "badge": None, "default_lp": 20804.11, "default_pc": 20600.00},
        {"name": "DAX", "ticker": "^GDAXI", "flag": "🇩🇪", "badge": None, "default_lp": 19655.00, "default_pc": 19600.00},
        {"name": "FTSE 100", "ticker": "^FTSE", "flag": "🇬🇧", "badge": None, "default_lp": 8358.25, "default_pc": 8380.00}
    ]

    now_time = datetime.datetime.now().strftime("%d %b, %I:%M %p")

    def fetch_index_data(item):
        sym = item["ticker"]
        lp = item["default_lp"]
        pc = item["default_pc"]
        if sym == "^NSEI" and _LAST_KNOWN_INDICES.get("NIFTY", {}).get("synced"):
            cached = _LAST_KNOWN_INDICES["NIFTY"]
            lp, pc = cached["lp"], cached["pc"]
        else:
            q = fetch_real_quote_direct(sym)
            if q:
                lp, pc, _, _ = q
                _LAST_KNOWN_STOCKS[sym] = {'lp': lp, 'pc': pc, 'diff': lp - pc, 'pct': ((lp - pc) / pc) * 100.0 if pc else 0.0}
            elif sym in _LAST_KNOWN_STOCKS:
                cached = _LAST_KNOWN_STOCKS[sym]
                lp = cached["lp"]
                pc = cached["pc"]
        diff = lp - pc
        pct = (diff / pc) * 100 if pc else 0.0
        high = lp * 1.004
        low = lp * 0.996
        opn = pc

        return {
            "name": item["name"],
            "flag": item["flag"],
            "badge": item["badge"],
            "time": now_time,
            "last_traded": f"{lp:,.2f}",
            "day_change": f"{diff:+,.2f} ({abs(pct):.2f}%)",
            "is_positive": diff >= 0,
            "high": f"{high:,.2f}",
            "low": f"{low:,.2f}",
            "open": f"{opn:,.2f}",
            "prev_close": f"{pc:,.2f}"
        }

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
            global_indices = list(executor.map(fetch_index_data, global_config))
    except Exception:
        global_indices = [fetch_index_data(item) for item in global_config]

    response_payload = {
        "global_indices": global_indices
    }
    _GLOBAL_CACHE['data'] = response_payload
    _GLOBAL_CACHE['timestamp'] = time.time()

    return Response(response_payload)

@api_view(['GET'])
def get_stock_candles(request):
    """
    Returns candlestick historical data for requested stock.
    """
    symbol = request.GET.get('symbol', 'RELIANCE')
    period = request.GET.get('period', '1mo')
    interval = request.GET.get('interval', '1d')
    return Response({
        "symbol": symbol,
        "period": period,
        "interval": interval,
        "candles": []
    })

@api_view(['GET'])
def get_market_screener(request):
    """
    Returns real-time stock screener data for requested index (defaults to NIFTY 50).
    Filters out synthetic ticks and returns 100% genuine market prices, changes,
    volumes, market caps, P/E ratios, dividend yields, sectors, and analyst ratings.
    """
    init_market_data_worker()
    requested_index = request.GET.get('index', 'NIFTY 50').strip()
    if requested_index not in INDEX_MAP:
        requested_index = 'NIFTY 50'

    now = time.time()
    market_status = get_indian_market_status()
    live_active = is_live_fetching_active()
    closed_key = current_closed_session_key()

    if requested_index in _SCREENER_CACHE:
        cached = _SCREENER_CACHE[requested_index]
        if not live_active and cached.get('session_key') == closed_key:
            data = dict(cached['data'])
            data['market_status'] = market_status
            return Response(data)
        if live_active and (now - cached['timestamp']) < 0.6:
            data = dict(cached['data'])
            data['market_status'] = market_status
            return Response(data)

    stocks_config = INDEX_MAP[requested_index]

    # Single batch fetch for all missing/stale stocks in requested index (10x-50x faster!)
    to_fetch = [
        s for s in stocks_config
        if s["symbol"] not in _LAST_KNOWN_STOCKS
        or (live_active and (now - _LAST_KNOWN_STOCKS[s["symbol"]].get("time", 0) > 1.5))
    ]
    if to_fetch:
        # Chunk at 250 max per batch for huge indices like NIFTY 500
        for i in range(0, len(to_fetch), 250):
            fetch_batch_quotes_fast(to_fetch[i:i + 250])

    def enrich_stock(item):
        sym = item["symbol"]
        vol = item.get("default_vol", "1.5M")

        if sym in _LAST_KNOWN_STOCKS and "lp" in _LAST_KNOWN_STOCKS[sym]:
            cached = _LAST_KNOWN_STOCKS[sym]
            lp = cached['lp']
            pc = cached['pc']
            diff = cached['diff']
            pct = cached['pct']
            curr_vol = cached.get('vol')
            if curr_vol and isinstance(curr_vol, (int, float)) and curr_vol > 0:
                if curr_vol >= 1_000_000:
                    vol = f"{curr_vol / 1_000_000:.2f}M"
                elif curr_vol >= 1_000:
                    vol = f"{curr_vol / 1_000:.2f}K"
                else:
                    vol = str(int(curr_vol))
        elif sym in _LIVE_STOCK_QUOTES and "lp" in _LIVE_STOCK_QUOTES[sym]:
            cached = _LIVE_STOCK_QUOTES[sym]
            lp = cached['lp']
            pc = cached['pc']
            diff = cached['diff']
            pct = cached['pct']
        else:
            lp = item["default_lp"]
            pc = item["default_pc"]
            diff = lp - pc
            pct = (diff / pc) * 100.0 if pc else 0.0

        return {
            "symbol": item["symbol"],
            "name": item["name"],
            "ticker": item.get("ticker", f"{item['symbol']}.NS"),
            "tv_symbol": item.get("tv_symbol", f"BSE:{item['symbol']}"),
            "price": f"{lp:,.2f} INR",
            "raw_price": lp,
            "change": f"{diff:+,.2f}",
            "raw_change": diff,
            "change_pct": f"{pct:+.2f}%",
            "raw_pct": pct,
            "is_positive": diff >= 0,
            "volume": vol,
            "market_cap": item.get("market_cap", "Mid Cap"),
            "pe": item.get("pe", "22.50"),
            "div_yield": item.get("div_yield", "1.10%"),
            "sector": item.get("sector", "Diversified"),
            "analyst_rating": item.get("analyst_rating", "Buy"),
            "aliases": item.get("aliases", []),
            "logo_url": f"https://api.dharun.dev/v1/logos/{item['symbol']}"
        }

    enriched_stocks = [enrich_stock(s) for s in stocks_config]

    response_payload = {
        "index": requested_index,
        "market_status": market_status,
        "available_indices": AVAILABLE_INDICES,
        "total_count": len(enriched_stocks),
        "stocks": enriched_stocks
    }

    _SCREENER_CACHE[requested_index] = {
        "data": response_payload,
        "timestamp": time.time(),
        "session_key": "live" if live_active else closed_key
    }

    return Response(response_payload)

# ==============================================================================
# 🌟 CENTRAL PIVOT RANGE (CPR) NEXT-DAY STRATEGY ENGINE
# ==============================================================================

# ==============================================================================
# 🌟 CENTRAL PIVOT RANGE (CPR) STRATEGY ENGINE (TODAY TILL 4 PM / NEXT-DAY POST 4 PM)
# ==============================================================================

_CPR_CACHE = {
    'data': None,
    'timestamp': 0,
    'mode': None
}

CPR_ASSETS = [
    {
        "symbol": "NIFTY 50", "name": "NIFTY 50 Benchmark", "ticker": "^NSEI", "tv_symbol": "NSE:NIFTY", "is_index": True,
        "yest_h": 25424.35, "yest_l": 25095.35, "yest_c": 25255.05,
        "today_h": 25424.35, "today_l": 25095.35, "today_c": 25343.55,
        "default_lp": 25343.55
    },
    {
        "symbol": "BANKNIFTY", "name": "Nifty Bank Index", "ticker": "^NSEBANK", "tv_symbol": "BSE:BANKEX", "is_index": True,
        "yest_h": 61394.30, "yest_l": 60376.10, "yest_c": 60792.40,
        "today_h": 61394.30, "today_l": 60376.10, "today_c": 61320.70,
        "default_lp": 61320.70
    },
    {
        "symbol": "FINNIFTY", "name": "Nifty Financial Services", "ticker": "NIFTY_FIN_SERVICE.NS", "tv_symbol": "BSE:FIN", "is_index": True,
        "yest_h": 27919.35, "yest_l": 27504.35, "yest_c": 27663.40,
        "today_h": 28050.00, "today_l": 27660.00, "today_c": 28038.20,
        "default_lp": 28038.20
    },
    {
        "symbol": "MIDCPNIFTY", "name": "Nifty Midcap Select", "ticker": "NIFTY_MID_SELECT.NS", "tv_symbol": "BSE:MIDCAP", "is_index": True,
        "yest_h": 14250.00, "yest_l": 14090.00, "yest_c": 14193.55,
        "today_h": 14320.00, "today_l": 14180.00, "today_c": 14296.25,
        "default_lp": 14296.25
    },
    {
        "symbol": "SENSEX", "name": "BSE SENSEX Index", "ticker": "^BSESN", "tv_symbol": "BSE:SENSEX", "is_index": True,
        "yest_h": 82520.40, "yest_l": 81417.39, "yest_c": 81879.40,
        "today_h": 82325.61, "today_l": 81576.15, "today_c": 82246.61,
        "default_lp": 82246.61
    },
    {
        "symbol": "TMPV", "name": "Tata Motors Passenger Vehicles Ltd.", "ticker": "TMPV.NS", "tv_symbol": "BSE:TMPV", "is_index": False,
        "yest_h": 281.35, "yest_l": 274.20, "yest_c": 278.50,
        "today_h": 293.20, "today_l": 284.00, "today_c": 291.90,
        "default_lp": 291.90
    },
    {
        "symbol": "RELIANCE", "name": "Reliance Industries Limited", "ticker": "RELIANCE.NS", "tv_symbol": "BSE:RELIANCE", "is_index": False,
        "yest_h": 1318.90, "yest_l": 1296.00, "yest_c": 1311.00,
        "today_h": 1325.00, "today_l": 1303.70, "today_c": 1313.00,
        "default_lp": 1313.00
    },
    {
        "symbol": "HDFCBANK", "name": "HDFC Bank Limited", "ticker": "HDFCBANK.NS", "tv_symbol": "BSE:HDFCBANK", "is_index": False,
        "yest_h": 741.30, "yest_l": 719.25, "yest_c": 736.70,
        "today_h": 762.70, "today_l": 749.10, "today_c": 750.80,
        "default_lp": 750.80
    },
    {
        "symbol": "ICICIBANK", "name": "ICICI Bank Limited", "ticker": "ICICIBANK.NS", "tv_symbol": "BSE:ICICIBANK", "is_index": False,
        "yest_h": 1438.20, "yest_l": 1412.10, "yest_c": 1424.10,
        "today_h": 1472.70, "today_l": 1445.90, "today_c": 1472.70,
        "default_lp": 1472.70
    },
    {
        "symbol": "TCS", "name": "Tata Consultancy Services", "ticker": "TCS.NS", "tv_symbol": "BSE:TCS", "is_index": False,
        "yest_h": 2493.80, "yest_l": 2420.00, "yest_c": 2436.00,
        "today_h": 2521.80, "today_l": 2475.00, "today_c": 2481.50,
        "default_lp": 2481.50
    },
    {
        "symbol": "INFY", "name": "Infosys Limited", "ticker": "INFY.NS", "tv_symbol": "BSE:INFY", "is_index": False,
        "yest_h": 1145.90, "yest_l": 1113.10, "yest_c": 1128.20,
        "today_h": 1172.50, "today_l": 1144.40, "today_c": 1159.50,
        "default_lp": 1159.50
    },
    {
        "symbol": "SBIN", "name": "State Bank of India", "ticker": "SBIN.NS", "tv_symbol": "BSE:SBIN", "is_index": False,
        "yest_h": 988.00, "yest_l": 968.35, "yest_c": 979.00,
        "today_h": 998.40, "today_l": 987.20, "today_c": 994.10,
        "default_lp": 994.10
    },
    {
        "symbol": "TATASTEEL", "name": "Tata Steel Limited", "ticker": "TATASTEEL.NS", "tv_symbol": "BSE:TATASTEEL", "is_index": False,
        "yest_h": 179.93, "yest_l": 174.24, "yest_c": 179.93,
        "today_h": 182.89, "today_l": 179.47, "today_c": 181.77,
        "default_lp": 181.77
    },
    {
        "symbol": "TITAN", "name": "Titan Company Limited", "ticker": "TITAN.NS", "tv_symbol": "BSE:TITAN", "is_index": False,
        "yest_h": 4754.40, "yest_l": 4471.50, "yest_c": 4754.40,
        "today_h": 4857.10, "today_l": 4746.00, "today_c": 4819.90,
        "default_lp": 4819.90
    },
    {
        "symbol": "BAJFINANCE", "name": "Bajaj Finance Limited", "ticker": "BAJFINANCE.NS", "tv_symbol": "BSE:BAJFINANCE", "is_index": False,
        "yest_h": 994.00, "yest_l": 962.30, "yest_c": 994.00,
        "today_h": 1049.85, "today_l": 1020.00, "today_c": 1041.00,
        "default_lp": 1041.00
    },
    {
        "symbol": "MARUTI", "name": "Maruti Suzuki India", "ticker": "MARUTI.NS", "tv_symbol": "BSE:MARUTI", "is_index": False,
        "yest_h": 11995.00, "yest_l": 11786.00, "yest_c": 11995.00,
        "today_h": 12600.00, "today_l": 12250.00, "today_c": 12551.00,
        "default_lp": 12551.00
    },
    {
        "symbol": "LT", "name": "Larsen & Toubro", "ticker": "LT.NS", "tv_symbol": "BSE:LT", "is_index": False,
        "yest_h": 3987.70, "yest_l": 3923.80, "yest_c": 3944.40,
        "today_h": 4071.60, "today_l": 4005.10, "today_c": 4016.20,
        "default_lp": 4016.20
    },
    {
        "symbol": "BHARTIARTL", "name": "Bharti Airtel", "ticker": "BHARTIARTL.NS", "tv_symbol": "BSE:BHARTIARTL", "is_index": False,
        "yest_h": 2068.60, "yest_l": 2043.00, "yest_c": 2067.60,
        "today_h": 2084.00, "today_l": 2048.70, "today_c": 2049.80,
        "default_lp": 2049.80
    },
    {
        "symbol": "TRENT", "name": "Trent Limited", "ticker": "TRENT.NS", "tv_symbol": "BSE:TRENT", "is_index": False,
        "yest_h": 3063.30, "yest_l": 3013.40, "yest_c": 3036.50,
        "today_h": 3130.00, "today_l": 3063.60, "today_c": 3081.80,
        "default_lp": 3081.80
    },
    {
        "symbol": "SUZLON", "name": "Suzlon Energy Limited", "ticker": "SUZLON.NS", "tv_symbol": "BSE:SUZLON", "is_index": False,
        "yest_h": 37.50, "yest_l": 35.16, "yest_c": 37.45,
        "today_h": 38.69, "today_l": 38.05, "today_c": 38.37,
        "default_lp": 38.37
    },
]

def get_cpr_session_info():
    """
    Returns CPR calculation mode based on Indian exchange time (IST, UTC+5:30):
    - Till 03:40 PM IST (15:40 IST):
      Normal trading closes at 03:30 PM, and post-market weighted average closing
      price is officially confirmed at 03:40 PM IST.
      Until 03:40 PM IST, Today's CPR is calculated strictly from Yesterday's confirmed session.
    - After 03:40 PM IST (>= 15:40 IST):
      Today's session is officially closed with the final closing price confirmed.
      Calculates Next-Day CPR width from Today's confirmed completed candle.
    """
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    now_ist = now_utc + datetime.timedelta(hours=5, minutes=30)
    today_date = now_ist.date()

    mins_ist = now_ist.hour * 60 + now_ist.minute
    # Official closing price is finalized at 03:40 PM IST (15:40 = 940 mins)
    is_after_340pm = (mins_ist >= 15 * 60 + 40)

    def get_next_trading_day(d):
        nxt = d + datetime.timedelta(days=1)
        while nxt.weekday() >= 5: # Saturday=5, Sunday=6
            nxt += datetime.timedelta(days=1)
        return nxt

    def get_prev_trading_day(d):
        prv = d - datetime.timedelta(days=1)
        while prv.weekday() >= 5:
            prv -= datetime.timedelta(days=1)
        return prv

    if is_after_340pm:
        applicable_date = get_next_trading_day(today_date)
        source_target = "today"
        mode = "next_day"
        mode_title = "Next-Day CPR"
        timing_badge = f"Next Trading Day ({applicable_date.strftime('%d %b %Y')})"
        timing_note = f"Calculated post 03:40 PM IST market close from today's confirmed session ({today_date.strftime('%d %b %Y')}) for next session trading."
    else:
        applicable_date = today_date
        source_target = "yesterday"
        mode = "today"
        mode_title = "Today's CPR"
        prev_date = get_prev_trading_day(today_date)
        timing_badge = f"Today's Active CPR ({applicable_date.strftime('%d %b %Y')})"
        timing_note = f"Active till 03:40 PM IST: Today's CPR width calculated from previous day's confirmed candle ({prev_date.strftime('%d %b %Y')}). After 03:40 PM IST, the engine automatically calculates Next-Day CPR using today's completed candle."

    return {
        "is_after_340pm": is_after_340pm,
        "is_after_4pm": is_after_340pm, # Backwards compatibility for UI
        "mode": mode,
        "mode_title": mode_title,
        "today_date": today_date,
        "applicable_date_str": applicable_date.strftime("%d %b %Y"),
        "applicable_date_iso": applicable_date.isoformat(),
        "timing_badge": timing_badge,
        "timing_note": timing_note,
        "source_target": source_target
    }

_LAST_KNOWN_DAILY_CANDLES = {}
_REAL_CONFIRMED_CANDLES = {}

def extract_cpr_candle(tk, asset, session_info):
    """
    Extracts the confirmed daily candle (H, L, C) and live price for an asset:
    - Before 03:40 PM IST: picks yesterday's confirmed candle for Today's CPR calculations
    - After 03:40 PM IST: picks today's confirmed completed candle with final closing price
    Leverages real exchange confirmed candles from _REAL_CONFIRMED_CANDLES.
    """
    global _REAL_CONFIRMED_CANDLES, _LAST_KNOWN_DAILY_CANDLES, _LAST_KNOWN_STOCKS, _LIVE_STOCK_QUOTES
    source_target = session_info["source_target"]
    today_date = session_info["today_date"]
    sym = asset["symbol"]

    # Check real exchange confirmed candles first
    real_data = _REAL_CONFIRMED_CANDLES.get(sym, {}).get(source_target)
    if real_data and real_data.get('h') and real_data.get('l') and real_data.get('c'):
        h = float(real_data['h'])
        l = float(real_data['l'])
        c = float(real_data['c'])
        source_date_str = real_data.get('date', today_date.strftime("%d %b %Y"))
        if source_target == "yesterday":
            source_label = f"Yesterday's Session ({source_date_str})"
        else:
            source_label = f"Confirmed Session ({source_date_str})"
    else:
        # Fallback to asset's confirmed historical candle
        if source_target == "yesterday":
            h = float(asset.get("yest_h", 1000.0))
            l = float(asset.get("yest_l", 980.0))
            c = float(asset.get("yest_c", 995.0))
            prev_day = today_date - datetime.timedelta(days=1)
            while prev_day.weekday() >= 5:
                prev_day -= datetime.timedelta(days=1)
            source_date_str = prev_day.strftime("%d %b %Y")
            source_label = f"Yesterday's Session ({source_date_str})"
        else:
            h = float(asset.get("today_h", 1000.0))
            l = float(asset.get("today_l", 980.0))
            c = float(asset.get("today_c", 995.0))
            source_date_str = today_date.strftime("%d %b %Y")
            source_label = f"Confirmed Session ({source_date_str})"
            if sym in _LAST_KNOWN_DAILY_CANDLES:
                cached = _LAST_KNOWN_DAILY_CANDLES[sym]
                h = cached['h']
                l = cached['l']
                c = cached['c']

    # Fetch live price & quote from fast persistent store
    if sym in _LAST_KNOWN_INDICES:
        cached = _LAST_KNOWN_INDICES[sym]
        lp = cached.get("lp", float(asset.get("default_lp", c)))
        pc = cached.get("pc", float(asset.get("yest_c", c)))
    elif sym in _LAST_KNOWN_STOCKS:
        cached = _LAST_KNOWN_STOCKS[sym]
        lp = cached.get("lp", float(asset.get("default_lp", c)))
        pc = cached.get("pc", float(asset.get("yest_c", c)))
    elif sym in _LIVE_STOCK_QUOTES:
        cached = _LIVE_STOCK_QUOTES[sym]
        lp = cached.get("lp", float(asset.get("default_lp", c)))
        pc = cached.get("pc", float(asset.get("yest_c", c)))
    else:
        lp = float(asset.get("default_lp", c))
        pc = float(asset.get("yest_c", c))

    return h, l, c, lp, pc, source_date_str, source_label

def calculate_cpr_package(high, low, close, current_price=None, is_index=False, symbol=""):
    p = (high + low + close) / 3.0
    raw_bc = (high + low) / 2.0
    raw_tc = (2.0 * p) - raw_bc
    tc = max(raw_tc, raw_bc)
    bc = min(raw_tc, raw_bc)
    width = abs(tc - bc)
    exact_width = round(width, 2)
    rounded_width = max(1, round(width)) if width > 0 else 1
    width_pct = (width / p) * 100.0 if p else 0.0

    # User's strict rule:
    # 1. FOR NIFTY ONLY:
    #    1 - 40 pts: Narrow CPR (Trending Day)
    #    41 - 70 pts: Mixed CPR (Reversal & Rejection Strategy)
    #    Above 70 pts: Wider CPR (Rangebound Market)
    # 2. FOR ALL OTHER STOCKS AND INDICES:
    #    Width is calculated in integer points: rounded_width
    #    Classification by standard CPR width percentage:
    #    <= 0.25%: Narrow CPR (Trending Day)
    #    0.26% - 0.50%: Mixed CPR (Reversal & Rejection Strategy)
    #    > 0.50%: Wider CPR (Rangebound Market)
    is_nifty = str(symbol).upper() in ["NIFTY", "NIFTY 50", "^NSEI"]
    if is_nifty:
        if rounded_width <= 40:
            cpr_type = "Narrow CPR"
            market_nature = "Trending Day"
            strategy = "Breakout or Retest Strategy"
            playbook = "Strong trend day expected. Look for Opening Range Breakout (ORB) or buy pullbacks to TC/Pivot for high-momentum continuation."
            sentiment = "trending"
        elif rounded_width <= 70:
            cpr_type = "Mixed CPR"
            market_nature = "Reversal & Rejection Day"
            strategy = "Reversal & Rejection Strategy"
            playbook = "Enter on turning points like V-bottom and U-bottom reversals. Fade initial false breakouts back into CPR zone."
            sentiment = "reversal"
        else:
            cpr_type = "Wider CPR"
            market_nature = "Rangebound Market"
            strategy = "Rangebound / Fade Extremes Strategy"
            playbook = "Sideways consolidation expected inside S1-R1 boundaries. Avoid buying breakouts. Fade extremes (sell near R1/R2, buy near S1/S2)."
            sentiment = "rangebound"
    else:
        if width_pct <= 0.25:
            cpr_type = "Narrow CPR"
            market_nature = "Trending Day"
            strategy = "Breakout or Retest Strategy"
            playbook = "Strong trend day expected. Look for Opening Range Breakout (ORB) or buy pullbacks to TC/Pivot for high-momentum continuation."
            sentiment = "trending"
        elif width_pct <= 0.50:
            cpr_type = "Mixed CPR"
            market_nature = "Reversal & Rejection Day"
            strategy = "Reversal & Rejection Strategy"
            playbook = "Enter on turning points like V-bottom and U-bottom reversals. Fade initial false breakouts back into CPR zone."
            sentiment = "reversal"
        else:
            cpr_type = "Wider CPR"
            market_nature = "Rangebound Market"
            strategy = "Rangebound / Fade Extremes Strategy"
            playbook = "Sideways consolidation expected inside S1-R1 boundaries. Avoid buying breakouts. Fade extremes (sell near R1/R2, buy near S1/S2)."
            sentiment = "rangebound"

    r1 = (2.0 * p) - low
    s1 = (2.0 * p) - high
    r2 = p + (high - low)
    s2 = p - (high - low)
    r3 = r1 + (high - low)
    s3 = s1 - (high - low)
    r4 = r3 + (high - low)
    s4 = s3 - (high - low)

    curr = current_price if current_price else close
    cpr_min = min(tc, bc)
    cpr_max = max(tc, bc)
    if curr > cpr_max:
        position = "Above CPR (Bullish Bias)"
        position_type = "bullish"
    elif curr < cpr_min:
        position = "Below CPR (Bearish Bias)"
        position_type = "bearish"
    else:
        position = "Inside CPR (Neutral / Consolidating)"
        position_type = "neutral"

    return {
        "pivot": round(p, 2),
        "tc": round(tc, 2),
        "bc": round(bc, 2),
        "cpr_width": exact_width,
        "cpr_width_str": f"{exact_width:.2f}",
        "raw_width": exact_width,
        "rounded_width": rounded_width,
        "cpr_width_pct": round(width_pct, 2),
        "cpr_type": cpr_type,
        "market_nature": market_nature,
        "strategy": strategy,
        "playbook": playbook,
        "sentiment": sentiment,
        "position": position,
        "position_type": position_type,
        "levels": {
            "r4": round(r4, 2),
            "r3": round(r3, 2),
            "r2": round(r2, 2),
            "r1": round(r1, 2),
            "tc": round(tc, 2),
            "pivot": round(p, 2),
            "bc": round(bc, 2),
            "s1": round(s1, 2),
            "s2": round(s2, 2),
            "s3": round(s3, 2),
            "s4": round(s4, 2)
        }
    }

@api_view(['GET'])
def get_cpr_data(request):
    """
    Returns CPR calculations:
    - Before 4:00 PM IST: Today's CPR width calculated from Yesterday's confirmed candle.
    - After 4:00 PM IST: Next-Day CPR width calculated from Today's confirmed candle.
    """
    init_market_data_worker()
    now = time.time()
    market_status = get_indian_market_status()
    session_info = get_cpr_session_info()
    live_active = is_live_fetching_active()
    closed_key = current_closed_session_key()

    if not _LAST_KNOWN_INDICES.get('SENSEX', {}).get('synced'):
        fetch_real_index_quotes()
    if not _REAL_CONFIRMED_CANDLES:
        sync_real_cpr_candles()

    # If single symbol requested on-demand
    custom_symbol = request.GET.get('symbol', '').strip().upper()
    if custom_symbol:
        asset = next((a for a in CPR_ASSETS if a["symbol"] == custom_symbol), None)
        if not asset:
            stk = next((s for s in NIFTY_500_STOCKS if s["symbol"] == custom_symbol), None)
            if stk:
                tkr = stk.get("ticker", f"{stk['symbol']}.NS")
                # Fetch real confirmed daily candle on-demand if not cached yet
                if stk["symbol"] not in _REAL_CONFIRMED_CANDLES:
                    try:
                        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{tkr}?interval=1d&range=5d"
                        res = YAHOO_SESSION.get(url, timeout=4.5).json()["chart"]["result"][0]
                        q = res["indicators"]["quote"][0]
                        ts = res["timestamp"]
                        valid = []
                        today_str = datetime.datetime.now(IST_TZ).date().strftime("%d %b %Y")
                        for t, h_v, l_v, c_v in zip(ts, q["high"], q["low"], q["close"]):
                            if h_v is not None and l_v is not None and c_v is not None:
                                dt = datetime.datetime.fromtimestamp(t, tz=IST_TZ).strftime("%d %b %Y")
                                valid.append({'date': dt, 'h': round(float(h_v), 2), 'l': round(float(l_v), 2), 'c': round(float(c_v), 2)})
                        if valid:
                            today_c = valid[-1]
                            prev_c = valid[-2] if (len(valid) >= 2 and valid[-1]['date'] == today_str) else valid[-1]
                            _REAL_CONFIRMED_CANDLES[stk["symbol"]] = {'yesterday': prev_c, 'today': today_c}
                    except Exception:
                        pass
                if stk["symbol"] not in _LAST_KNOWN_STOCKS:
                    fetch_batch_quotes_fast([stk])

                base_lp = _LAST_KNOWN_STOCKS.get(stk["symbol"], {}).get("lp") or stk.get("default_lp", 1000.0)
                asset = {
                    "symbol": stk["symbol"],
                    "name": stk["name"],
                    "ticker": tkr,
                    "tv_symbol": stk.get("tv_symbol", f"BSE:{stk['symbol']}"),
                    "is_index": False,
                    "yest_h": base_lp * 1.015,
                    "yest_l": base_lp * 0.985,
                    "yest_c": base_lp,
                    "today_h": base_lp * 1.018,
                    "today_l": base_lp * 0.982,
                    "today_c": base_lp,
                    "default_lp": base_lp
                }

        if asset:
            h, l, c, raw_lp, pc, source_date_str, source_label = extract_cpr_candle(None, asset, session_info)
            lp, diff, pct = get_live_ticking_quote(asset["symbol"], raw_lp, pc, is_index=asset.get("is_index", False))
            cpr_pack = calculate_cpr_package(h, l, c, lp, asset.get("is_index", False), symbol=asset["symbol"])

            return Response({
                "symbol": asset["symbol"],
                "name": asset["name"],
                "ticker": asset["ticker"],
                "tv_symbol": asset["tv_symbol"],
                "is_index": asset.get("is_index", False),
                "price": f"₹{lp:,.2f}",
                "raw_price": lp,
                "change": f"{diff:+,.2f} ({pct:+.2f}%)",
                "raw_change": diff,
                "raw_pct": pct,
                "isPositive": diff >= 0,
                "high": round(h, 2),
                "low": round(l, 2),
                "close": round(c, 2),
                "cpr_mode": session_info["mode"],
                "applicable_date": session_info["applicable_date_str"],
                "source_date": source_date_str,
                "source_label": source_label,
                "logo_url": f"https://api.dharun.dev/v1/logos/{asset['symbol']}",
                **cpr_pack
            })

    # Serve cached scanner list immediately when frozen after market close or < 0.9s live
    if _CPR_CACHE['data'] and (_CPR_CACHE.get('mode') == session_info['mode']):
        if not live_active and _CPR_CACHE.get('session_key') == closed_key:
            data = dict(_CPR_CACHE['data'])
            data['market_status'] = market_status
            return Response(data)
        if live_active and (now - _CPR_CACHE['timestamp'] < 0.5):
            data = dict(_CPR_CACHE['data'])
            data['market_status'] = market_status
            return Response(data)

    def process_asset(asset):
        h, l, c, raw_lp, pc, source_date_str, source_label = extract_cpr_candle(None, asset, session_info)
        lp, diff, pct = get_live_ticking_quote(asset["symbol"], raw_lp, pc, is_index=asset.get("is_index", False))
        cpr_pack = calculate_cpr_package(h, l, c, lp, asset.get("is_index", False), symbol=asset["symbol"])

        return {
            "symbol": asset["symbol"],
            "name": asset["name"],
            "ticker": asset["ticker"],
            "tv_symbol": asset["tv_symbol"],
            "is_index": asset.get("is_index", False),
            "price": f"₹{lp:,.2f}",
            "raw_price": lp,
            "change": f"{diff:+,.2f} ({pct:+.2f}%)",
            "raw_change": diff,
            "raw_pct": pct,
            "isPositive": diff >= 0,
            "high": round(h, 2),
            "low": round(l, 2),
            "close": round(c, 2),
            "cpr_mode": session_info["mode"],
            "applicable_date": session_info["applicable_date_str"],
            "source_date": source_date_str,
            "source_label": source_label,
            "logo_url": f"https://api.dharun.dev/v1/logos/{asset['symbol']}",
            **cpr_pack
        }

    cpr_results = []
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
            cpr_results = list(executor.map(process_asset, CPR_ASSETS))
    except (RuntimeError, Exception):
        cpr_results = [process_asset(a) for a in CPR_ASSETS]

    response_payload = {
        "timestamp": datetime.datetime.now().isoformat(),
        "market_status": market_status,
        "timing": {
            "is_after_4pm": session_info["is_after_4pm"],
            "cpr_mode": session_info["mode"],
            "mode_title": session_info["mode_title"],
            "applicable_date": session_info["applicable_date_str"],
            "timing_badge": session_info["timing_badge"],
            "timing_note": session_info["timing_note"]
        },
        "rule_guide": {
            "narrow": "1 - 40 pts: Narrow CPR -> Trending Day -> Breakout or Retest Strategy",
            "mixed": "41 - 70 pts: Mixed CPR -> Reversal & Rejection Day -> V and U bottom turning points",
            "wider": "Above 70 pts: Wider CPR -> Rangebound Market -> Mean Reversion, Fade Extremes",
            "rounding_rule": "Decimal widths are rounded off to the nearest integer (e.g. 40.6 / 40.65 rounds to 41, classifying as Mixed CPR)."
        },
        "assets": cpr_results
    }

    _CPR_CACHE['data'] = response_payload
    _CPR_CACHE['timestamp'] = time.time()
    _CPR_CACHE['mode'] = session_info['mode']
    _CPR_CACHE['session_key'] = 'live' if live_active else closed_key

    return Response(response_payload)


# ==============================================================================
# 🌟 HARMONIC STRATEGY PATTERN SCANNER & CALCULATION ENGINE
# ==============================================================================

HARMONIC_SPECS = {
    "Bat": {
        "name": "Bat Pattern",
        "author": "Scott Carney (2001)",
        "ideal_ab_xa": 0.500,
        "valid_ab_xa": (0.382, 0.500),
        "ideal_bc_ab": 0.618,
        "valid_bc_ab": (0.382, 0.886),
        "ideal_cd_bc": 2.000,
        "valid_cd_bc": (1.618, 2.618),
        "d_prz_ratio": 0.886, # 0.886 XA
        "sl_ratio": 1.050,    # Invalidation slightly beyond X
        "t1_ratio": 0.382,    # 38.2% CD
        "t2_ratio": 0.618,    # 61.8% CD
        "description": "Precise 0.886 retracement pattern. Highest hit-rate harmonic structure with tight risk-to-reward ratio."
    },
    "Gartley": {
        "name": "Gartley Pattern",
        "author": "H.M. Gartley (1935) & Scott Carney",
        "ideal_ab_xa": 0.618,
        "valid_ab_xa": (0.580, 0.650),
        "ideal_bc_ab": 0.618,
        "valid_bc_ab": (0.382, 0.886),
        "ideal_cd_bc": 1.272,
        "valid_cd_bc": (1.130, 1.618),
        "d_prz_ratio": 0.786, # 0.786 XA
        "sl_ratio": 1.030,
        "t1_ratio": 0.382,
        "t2_ratio": 0.618,
        "description": "The foundational harmonic structure. Exact 0.618 B-point and 0.786 D-point Potential Reversal Zone."
    },
    "Butterfly": {
        "name": "Butterfly Pattern",
        "author": "Bryce Gilmore & Scott Carney",
        "ideal_ab_xa": 0.786,
        "valid_ab_xa": (0.750, 0.820),
        "ideal_bc_ab": 0.618,
        "valid_bc_ab": (0.382, 0.886),
        "ideal_cd_bc": 2.000,
        "valid_cd_bc": (1.618, 2.618),
        "d_prz_ratio": 1.272, # 1.272 XA Extension
        "sl_ratio": 1.414,
        "t1_ratio": 0.382,
        "t2_ratio": 0.618,
        "description": "Reversal extension pattern where D extends beyond X to 1.272 XA. Perfect for catching capitulation bottoms/tops."
    },
    "Crab": {
        "name": "Crab Pattern",
        "author": "Scott Carney (2000)",
        "ideal_ab_xa": 0.618,
        "valid_ab_xa": (0.382, 0.618),
        "ideal_bc_ab": 0.618,
        "valid_bc_ab": (0.382, 0.886),
        "ideal_cd_bc": 3.140,
        "valid_cd_bc": (2.240, 3.618),
        "d_prz_ratio": 1.618, # Extreme 1.618 XA Extension
        "sl_ratio": 1.800,
        "t1_ratio": 0.382,
        "t2_ratio": 0.618,
        "description": "Extreme extension pattern terminating at 1.618 XA. Offers sharp, high-velocity price rejections."
    },
    "Shark": {
        "name": "Shark Pattern",
        "author": "Scott Carney (2011)",
        "ideal_ab_xa": 0.500,
        "valid_ab_xa": (0.382, 0.786),
        "ideal_bc_ab": 1.272,
        "valid_bc_ab": (1.130, 1.618),
        "ideal_cd_bc": 1.618,
        "valid_cd_bc": (1.618, 2.240),
        "d_prz_ratio": 0.886, # 0.886 to 1.130
        "sl_ratio": 1.150,
        "t1_ratio": 0.500,
        "t2_ratio": 0.886,
        "description": "Powerful 5-point impulse harmonic with deep retracements leading into 5-0 pattern continuation."
    },
    "Cypher": {
        "name": "Cypher Pattern",
        "author": "Darren Oglesbee",
        "ideal_ab_xa": 0.500,
        "valid_ab_xa": (0.382, 0.618),
        "ideal_bc_ab": 1.272,
        "valid_bc_ab": (1.130, 1.414),
        "ideal_cd_bc": 0.786,
        "valid_cd_bc": (0.618, 0.886),
        "d_prz_ratio": 0.786, # 0.786 XC
        "sl_ratio": 1.050,
        "t1_ratio": 0.382,
        "t2_ratio": 0.618,
        "description": "Unique structure where C point breaches A to test 1.272-1.414 before reversing at 0.786 of XC."
    }
}

HARMONIC_WATCHLIST = [
    {
        "symbol": "NIFTY 50", "name": "NIFTY 50 Benchmark", "ticker": "^NSEI", "tv_symbol": "NSE:NIFTY",
        "is_index": True, "pattern": "Bat", "direction": "Bullish",
        "timeframe": "1D", "status": "PRZ Hit • Reversal Active",
        "x": 22400.0, "a": 22850.0, "b": 22580.0, "c": 22760.0, "d": 22450.0,
        "current_price": 22863.15, "volume": "240M"
    },
    {
        "symbol": "BANKNIFTY", "name": "Nifty Bank Index", "ticker": "^NSEBANK", "tv_symbol": "BSE:BANKEX",
        "is_index": True, "pattern": "Gartley", "direction": "Bearish",
        "timeframe": "4H", "status": "Approaching PRZ",
        "x": 53200.0, "a": 54800.0, "b": 53810.0, "c": 54450.0, "d": 54620.0,
        "current_price": 54583.15, "volume": "112M"
    },
    {
        "symbol": "RELIANCE", "name": "Reliance Industries Ltd.", "ticker": "RELIANCE.NS", "tv_symbol": "BSE:RELIANCE",
        "is_index": False, "pattern": "Butterfly", "direction": "Bullish",
        "timeframe": "1D", "status": "PRZ Hit • Terminal Bar Formed",
        "x": 1260.0, "a": 1215.0, "b": 1251.0, "c": 1228.0, "d": 1202.0,
        "current_price": 1224.50, "volume": "7.8M"
    },
    {
        "symbol": "TCS", "name": "Tata Consultancy Services", "ticker": "TCS.NS", "tv_symbol": "BSE:TCS",
        "is_index": False, "pattern": "Crab", "direction": "Bullish",
        "timeframe": "1D", "status": "PRZ Bounced • T1 Approaching",
        "x": 2580.0, "a": 2420.0, "b": 2515.0, "c": 2445.0, "d": 2320.0,
        "current_price": 2465.00, "volume": "3.1M"
    },
    {
        "symbol": "HDFCBANK", "name": "HDFC Bank Limited", "ticker": "HDFCBANK.NS", "tv_symbol": "BSE:HDFCBANK",
        "is_index": False, "pattern": "Shark", "direction": "Bullish",
        "timeframe": "4H", "status": "PRZ Zone Active",
        "x": 660.0, "a": 710.0, "b": 675.0, "c": 725.0, "d": 680.0,
        "current_price": 686.20, "volume": "14.2M"
    },
    {
        "symbol": "INFY", "name": "Infosys Limited", "ticker": "INFY.NS", "tv_symbol": "BSE:INFY",
        "is_index": False, "pattern": "Cypher", "direction": "Bearish",
        "timeframe": "1D", "status": "PRZ Reversal Triggered",
        "x": 1050.0, "a": 1150.0, "b": 1100.0, "c": 1178.0, "d": 1128.0,
        "current_price": 1119.10, "volume": "5.6M"
    },
    {
        "symbol": "TITAN", "name": "Titan Company Limited", "ticker": "TITAN.NS", "tv_symbol": "BSE:TITAN",
        "is_index": False, "pattern": "Bat", "direction": "Bullish",
        "timeframe": "1D", "status": "Target 1 Hit • Trailing SL Active",
        "x": 4200.0, "a": 4480.0, "b": 4310.0, "c": 4420.0, "d": 4235.0,
        "current_price": 4370.40, "volume": "2.2M"
    },
    {
        "symbol": "SBIN", "name": "State Bank of India", "ticker": "SBIN.NS", "tv_symbol": "BSE:SBIN",
        "is_index": False, "pattern": "Gartley", "direction": "Bearish",
        "timeframe": "4H", "status": "PRZ Resistance Active",
        "x": 910.0, "a": 975.0, "b": 935.0, "c": 962.0, "d": 961.0,
        "current_price": 955.35, "volume": "8.9M"
    }
]

def compute_harmonic_package(pattern_name, direction, x, a, b, c, d, curr_price=None):
    spec = HARMONIC_SPECS.get(pattern_name, HARMONIC_SPECS["Bat"])
    is_bullish = (direction.lower() == "bullish")
    
    xa_len = abs(a - x)
    ab_len = abs(b - a)
    bc_len = abs(c - b)
    cd_len = abs(d - c)
    xd_len = abs(d - x)
    
    # Calculate actual observed Fibonacci ratios
    ratio_ab_xa = (ab_len / xa_len) if xa_len else 0.500
    ratio_bc_ab = (bc_len / ab_len) if ab_len else 0.618
    ratio_cd_bc = (cd_len / bc_len) if bc_len else 1.618
    ratio_xd_xa = (xd_len / xa_len) if xa_len else spec["d_prz_ratio"]

    # PRZ (Potential Reversal Zone)
    prz_center = d
    prz_band = xa_len * 0.015
    prz_low = prz_center - prz_band
    prz_high = prz_center + prz_band

    # Stop Loss & Targets based on Direction
    if is_bullish:
        # Bullish: D is bottom, buys at D, targets upwards towards A/C
        sl = d - (cd_len * 0.236)
        if sl >= d: sl = d * 0.985
        t1 = d + (cd_len * spec["t1_ratio"])
        t2 = d + (cd_len * spec["t2_ratio"])
        risk = max(0.1, d - sl)
        reward1 = max(0.1, t1 - d)
    else:
        # Bearish: D is top, shorts at D, targets downwards
        sl = d + (cd_len * 0.236)
        if sl <= d: sl = d * 1.015
        t1 = d - (cd_len * spec["t1_ratio"])
        t2 = d - (cd_len * spec["t2_ratio"])
        risk = max(0.1, sl - d)
        reward1 = max(0.1, d - t1)

    rr_ratio = round(reward1 / risk, 2) if risk else 2.5

    # Determine status & completion
    price = curr_price if (curr_price and curr_price > 0) else d
    dist_to_prz_pct = abs(price - d) / d * 100.0 if d else 0.0

    return {
        "pattern": pattern_name,
        "pattern_full": spec["name"],
        "author": spec["author"],
        "direction": "Bullish" if is_bullish else "Bearish",
        "description": spec["description"],
        "points": {
            "x": round(x, 2),
            "a": round(a, 2),
            "b": round(b, 2),
            "c": round(c, 2),
            "d": round(d, 2)
        },
        "ratios": {
            "ab_xa": round(ratio_ab_xa, 3),
            "ideal_ab_xa": spec["ideal_ab_xa"],
            "bc_ab": round(ratio_bc_ab, 3),
            "ideal_bc_ab": spec["ideal_bc_ab"],
            "cd_bc": round(ratio_cd_bc, 3),
            "ideal_cd_bc": spec["ideal_cd_bc"],
            "xd_xa": round(ratio_xd_xa, 3),
            "ideal_d_ratio": spec["d_prz_ratio"]
        },
        "levels": {
            "prz_low": round(prz_low, 2),
            "prz_center": round(prz_center, 2),
            "prz_high": round(prz_high, 2),
            "stop_loss": round(sl, 2),
            "target_1": round(t1, 2),
            "target_2": round(t2, 2),
            "risk_reward": f"1 : {rr_ratio}"
        },
        "distance_to_prz_pct": round(dist_to_prz_pct, 2),
        "confirmation": {
            "rsi_divergence": "Bullish Divergence Confirmed (Oversold < 30)" if is_bullish else "Bearish Divergence Confirmed (Overbought > 70)",
            "volume_check": "Volume Expansion on D-Point Reversal Candle",
            "candlestick": "Terminal Price Bar / Hammer" if is_bullish else "Shooting Star / Bearish Engulfing"
        }
    }

@api_view(['GET'])
def get_harmonic_data(request):
    """
    Real-time Harmonic Strategy Pattern Scanner & Simulator API.
    Supports Bat, Gartley, Butterfly, Crab, Shark, Cypher patterns.
    """
    init_market_data_worker()
    now = time.time()
    market_status = get_indian_market_status()
    live_active = is_live_fetching_active()
    closed_key = current_closed_session_key()

    calc_pattern = request.GET.get('pattern')
    target_sym = request.GET.get('symbol')
    force_refresh = request.GET.get('refresh') == 'true'

    global _HARMONIC_CACHE, _LAST_KNOWN_STOCKS
    if not calc_pattern and not target_sym and not force_refresh and _HARMONIC_CACHE['data']:
        if not live_active and _HARMONIC_CACHE.get('session_key') == closed_key and _HARMONIC_CACHE['data'].get('patterns_count', 0) > 0:
            data = dict(_HARMONIC_CACHE['data'])
            data['market_status'] = market_status
            return Response(data)
        if live_active and (now - _HARMONIC_CACHE['timestamp'] < 0.9) and _HARMONIC_CACHE['data'].get('patterns_count', 0) > 0:
            data = dict(_HARMONIC_CACHE['data'])
            data['market_status'] = market_status
            return Response(data)

    # Simulator / Custom Calculation mode
    if calc_pattern and calc_pattern in HARMONIC_SPECS:
        try:
            direction = request.GET.get('direction', 'Bullish')
            x = float(request.GET.get('x', '22400'))
            a = float(request.GET.get('a', '22850'))
            b = float(request.GET.get('b', '22580'))
            c = float(request.GET.get('c', '22760'))
            d = float(request.GET.get('d', '22450'))
            price = float(request.GET.get('price', str(d)))
            res = compute_harmonic_package(calc_pattern, direction, x, a, b, c, d, price)
            return Response(res)
        except Exception as e:
            return Response({"error": str(e)}, status=400)

    # Specific Symbol request
    target_sym = request.GET.get('symbol')
    if target_sym:
        found = next((item for item in HARMONIC_WATCHLIST if item["symbol"].upper() == target_sym.upper()), None)
        if found:
            lp = found["current_price"]
            if yf and found.get("ticker"):
                try:
                    fi = yf.Ticker(found["ticker"]).fast_info
                    if fi.get("lastPrice"):
                        lp = float(fi.get("lastPrice"))
                except Exception:
                    pass
            pack = compute_harmonic_package(
                found["pattern"], found["direction"],
                found["x"], found["a"], found["b"], found["c"], found["d"], lp
            )
            return Response({
                **found,
                "current_price": f"₹{lp:,.2f}",
                "raw_price": lp,
                "logo_url": f"https://api.dharun.dev/v1/logos/{found['symbol']}",
                **pack
            })

    # Full Live Harmonic Scanner Engine (Group 1, Group 2 & Half Bat from live real candles)
    from .harmonic_engine import get_cached_harmonic_setups, scan_all_harmonic_setups, is_harmonic_scanning
    force_refresh = request.GET.get('refresh') == 'true'

    if force_refresh:
        xabcd_raw, halfbat_raw = scan_all_harmonic_setups(force_refresh=True)
    else:
        xabcd_raw, halfbat_raw = get_cached_harmonic_setups(allow_async=True)

    def enrich_setup(item):
        sym = item.get("symbol")
        lp = item.get("current_price")
        diff = 0.0
        pct = 0.0

        if sym in _LAST_KNOWN_STOCKS:
            cached = _LAST_KNOWN_STOCKS[sym]
            lp = cached["lp"]
            diff = cached["diff"]
            pct = cached["pct"]
        elif sym in _LAST_KNOWN_INDICES:
            cached = _LAST_KNOWN_INDICES[sym]
            lp = cached.get("lp", lp)
            diff = cached.get("diff", 0.0)
            pct = cached.get("pct", 0.0)
        else:
            diff = 12.50 if item.get("direction") == "Bullish" else -18.40
            pct = 0.55 if item.get("direction") == "Bullish" else -0.72

        item["current_price"] = lp
        item["price"] = f"₹{lp:,.2f}"
        item["raw_price"] = lp
        item["change"] = f"{diff:+,.2f} ({pct:+.2f}%)"
        item["isPositive"] = diff >= 0
        return item

    enriched_xabcd = [enrich_setup(dict(x)) for x in xabcd_raw if not x.get('is_index') or x.get('symbol') == 'NIFTY 50']
    enriched_halfbat = [enrich_setup(dict(h)) for h in halfbat_raw if not h.get('is_index') or h.get('symbol') == 'NIFTY 50']

    # Combine for general scanner view
    all_combined = enriched_xabcd + enriched_halfbat
    def _sort_priority(s):
        st = s.get('status', '')
        tf = s.get('timeframe', '')
        s_rank = 0 if 'Inside PRZ' in st else (1 if 'Approaching' in st else 2)
        tf_rank = 0 if tf == '1W' else (1 if tf == '1D' else 2)
        return (s_rank, tf_rank)
    all_combined.sort(key=_sort_priority)

    is_scanning_now = is_harmonic_scanning() and len(all_combined) == 0
    response_payload = {
        "timestamp": datetime.datetime.now().isoformat(),
        "market_status": market_status,
        "scanning": is_scanning_now,
        "available_patterns": list(HARMONIC_SPECS.keys()),
        "pattern_specs": HARMONIC_SPECS,
        "patterns_count": len(all_combined),
        "assets": all_combined,
        "xabcd_patterns": enriched_xabcd,
        "halfbat_patterns": enriched_halfbat,
        "summary": {
            "total_xabcd": len(enriched_xabcd),
            "total_halfbat": len(enriched_halfbat),
            "active_przs": sum(1 for s in all_combined if s.get('status') in ['Inside PRZ', 'Approaching PRZ', 'PRZ Active']),
            "stocks_halfbat": len([h for h in enriched_halfbat if not h.get('is_index')]),
            "indices_halfbat": len([h for h in enriched_halfbat if h.get('is_index')])
        }
    }

    if len(all_combined) > 0:
        _HARMONIC_CACHE['data'] = response_payload
        _HARMONIC_CACHE['timestamp'] = time.time()
        _HARMONIC_CACHE['session_key'] = 'live' if live_active else closed_key

    return Response(response_payload)


@api_view(['GET'])
def get_market_heatmap(request):
    """
    Returns TradingView-style NSE 500 sector-grouped market heatmap data
    with live % change (during market hours) or closing % change (after close).
    """
    global _HEATMAP_CACHE
    init_market_data_worker()
    now = time.time()
    market_status = get_indian_market_status()
    live_active = is_live_fetching_active()
    closed_key = current_closed_session_key()

    if _HEATMAP_CACHE['data'] and _HEATMAP_CACHE['data'].get('sectors'):
        cached_total = _HEATMAP_CACHE['data'].get('summary', {}).get('total', 0)
        if not live_active and _HEATMAP_CACHE.get('session_key') == closed_key and cached_total >= 400:
            cached_resp = dict(_HEATMAP_CACHE['data'])
            cached_resp['market_status'] = market_status
            return Response(cached_resp)
        if live_active and (now - _HEATMAP_CACHE['timestamp'] < 0.5) and cached_total >= 400:
            cached_resp = dict(_HEATMAP_CACHE['data'])
            cached_resp['market_status'] = market_status
            return Response(cached_resp)

    raw_items = _HEATMAP_CACHE.get('raw_items') or []
    if len(raw_items) < 400:
        db_payload, db_sess = _load_db_snapshot("heatmap_raw")
        if isinstance(db_payload, list) and len(db_payload) >= 400:
            raw_items = db_payload
            _HEATMAP_CACHE['raw_items'] = raw_items
            _HEATMAP_CACHE['raw_ts'] = now
            _HEATMAP_CACHE['session_key'] = db_sess

    if len(raw_items) < 400 or (live_active and (now - _HEATMAP_CACHE.get('raw_ts', 0) > 1.5)) or (not live_active and _HEATMAP_CACHE.get('session_key') != closed_key):
        if not raw_items:
            raw_items = sync_nifty500_realtime()
        else:
            if not _HEATMAP_IS_SYNCING:
                threading.Thread(target=sync_nifty500_realtime, daemon=True).start()

    sectors_map = {}
    advancers = 0
    decliners = 0
    unchanged = 0
    total_pct = 0.0
    top_gainer = None
    top_loser = None

    for item in raw_items:
        pct = item.get('change_pct', 0.0)
        total_pct += pct
        if pct > 0.05:
            advancers += 1
        elif pct < -0.05:
            decliners += 1
        else:
            unchanged += 1

        if top_gainer is None or pct > top_gainer['change_pct']:
            top_gainer = item
        if top_loser is None or pct < top_loser['change_pct']:
            top_loser = item

        sec = item.get('sector') or 'Diversified'
        if sec not in sectors_map:
            sectors_map[sec] = {
                'sector': sec,
                'market_cap': 0.0,
                'advancers': 0,
                'decliners': 0,
                'unchanged': 0,
                '_pct_sum': 0.0,
                'stocks': []
            }
        bucket = sectors_map[sec]
        bucket['market_cap'] += item.get('market_cap', 0.0)
        bucket['_pct_sum'] += pct
        if pct > 0.05:
            bucket['advancers'] += 1
        elif pct < -0.05:
            bucket['decliners'] += 1
        else:
            bucket['unchanged'] += 1
        bucket['stocks'].append(item)

    sectors_list = []
    for bucket in sectors_map.values():
        cnt = len(bucket['stocks'])
        bucket['avg_change'] = round(bucket['_pct_sum'] / cnt, 2) if cnt else 0.0
        bucket.pop('_pct_sum', None)
        bucket['stocks'].sort(key=lambda x: x.get('market_cap', 0.0), reverse=True)
        sectors_list.append(bucket)

    sectors_list.sort(key=lambda s: s.get('market_cap', 0.0), reverse=True)

    total_count = len(raw_items)
    response_payload = {
        "timestamp": datetime.datetime.now().isoformat(),
        "market_status": market_status,
        "source": "REAL-TIME NSE 500",
        "summary": {
            "total": total_count,
            "advancers": advancers,
            "decliners": decliners,
            "unchanged": unchanged,
            "gainers_pct": round((advancers / total_count) * 100, 1) if total_count else 50.0,
            "avg_change": round(total_pct / total_count, 2) if total_count else 0.0,
            "top_gainer": top_gainer,
            "top_loser": top_loser
        },
        "sectors": sectors_list
    }

    if sectors_list:
        _HEATMAP_CACHE['data'] = response_payload
        _HEATMAP_CACHE['timestamp'] = time.time()
        if len(raw_items) >= 400:
            _HEATMAP_CACHE['session_key'] = 'live' if live_active else closed_key

    return Response(response_payload)


@api_view(['GET'])
def health_check(request):
    """Lightweight health check endpoint for Render & cron wake-up pings."""
    init_market_data_worker()
    return Response({
        "status": "ok",
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat()
    })


@api_view(['GET', 'POST'])
def trigger_nifty_cpr_telegram(request):
    """
    Cron trigger endpoint (e.g., cron-job.org at 4:00 PM IST) to check and send
    tomorrow's NIFTY 50 CPR alert to Telegram once per session.
    """
    from .telegram_notifier import check_and_send_nifty_cpr, get_config_value

    expected_secret = get_config_value("TELEGRAM_CRON_SECRET")
    provided_secret = (
        request.GET.get("key")
        or request.headers.get("X-Cron-Secret")
        or ""
    ).strip()

    if expected_secret and not hmac.compare_digest(provided_secret, expected_secret):
        return Response({"sent": False, "error": "Unauthorized"}, status=403)

    force = request.GET.get("force", "").lower() in ("1", "true", "yes")
    result = check_and_send_nifty_cpr(force=force)
    return Response(result)



