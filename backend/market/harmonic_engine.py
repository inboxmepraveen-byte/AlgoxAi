"""
Harmonic Pattern & PRZ Engine for AlgoX AI
Implements exact Scott Carney & User Rules:
1. Group 1 (AC < 1.0): 3 PRZ Lines (XA projection, nearest BC fib, nearest ABC trend extension)
2. Group 2 (AC > 1.0): 2 PRZ Lines (XA projection, nearest BC fib) based on BOTH XB and AC values
3. Cascading Target Progression: If a zone breaks down / closes beyond, advance to the next target
4. Half Bat Pattern: Continuous trend impulse, pullback MUST break 0.382, PRZ is 0.58 - 0.68 zone
   - Weekly (1W) highest priority, then 1D, 4H, etc.
   - Stocks: Bullish Half Bat ONLY. Indices: Both Bullish & Bearish.
"""

import threading
import time
import requests
import datetime

try:
    import yfinance as yf
except ImportError:
    yf = None

IST_TZ = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
_HTTP_SESSION = requests.Session()
_HTTP_SESSION.headers.update({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/json,text/plain,*/*',
    'Accept-Language': 'en-US,en;q=0.9',
})


def is_market_live_window():
    """Returns True during NSE live fetch window (09:00 - 15:45 IST, Mon-Fri)."""
    now_ist = datetime.datetime.now(IST_TZ)
    if now_ist.weekday() >= 5:
        return False
    mins = now_ist.hour * 60 + now_ist.minute
    return 540 <= mins <= 945


def current_closed_session_key():
    """Returns a stable key for the latest closed trading session."""
    now_ist = datetime.datetime.now(IST_TZ)
    d = now_ist.date()
    mins = now_ist.hour * 60 + now_ist.minute
    if d.weekday() < 5 and mins < 540:
        d = d - datetime.timedelta(days=1)
    while d.weekday() >= 5:
        d = d - datetime.timedelta(days=1)
    return f"closed_{d.isoformat()}"

# Standard Fibonacci ratios for BC projections and ABC trend extensions
FIB_BC_LEVELS = [1.13, 1.272, 1.414, 1.618, 2.0, 2.24, 2.618, 3.14, 3.618]
FIB_ABC_LEVELS = [0.618, 0.786, 1.0, 1.272, 1.414, 1.618, 2.0]

# Group 1 table mappings (XB -> list of (Pattern, XD target))
GROUP1_MAP = {
    0.382: [('Bat', 0.886), ('Alt Bat', 1.13), ('Butterfly', 1.272), ('Crab', 1.618)],
    0.500: [('Bat', 0.886), ('Alt Bat', 1.13), ('Butterfly', 1.272), ('Crab', 1.618)],
    0.618: [('Gartley', 0.786), ('Bat', 0.886), ('Butterfly', 1.272), ('Crab', 1.618)],
    0.786: [('Butterfly', 1.272), ('Crab', 1.618)],
    0.886: [('Crab', 1.618), ('Deep Crab', 2.618)]
}

def match_nearest_xb(val):
    ref_keys = [0.382, 0.500, 0.618, 0.786, 0.886]
    return min(ref_keys, key=lambda k: abs(k - val))

def match_group2_targets(xb, ac):
    """
    Checks BOTH XB and AC simultaneously:
    - 0.3 - 0.7 & 1.270 - 1.420 -> Cypher (0.786), Shark (0.886), Alt shark (1.13), Eshark (1.272), EEShark (1.618)
    - 0.3 - 0.7 & 1.0 - 3.618 -> Shark (0.886), Alt shark (1.13), Eshark (1.272), EEShark (1.618)
    - 0.7 - 0.98 & 1.0 - 3.618 -> Eshark (1.272), EEShark (1.618), DES (2.618)
    """
    if 0.30 <= xb <= 0.72:
        if 1.270 <= ac <= 1.420:
            return [('Cypher', 0.786), ('Shark', 0.886), ('Alt Shark', 1.13), ('EShark', 1.272), ('EEShark', 1.618)]
        elif 1.00 <= ac <= 3.80:
            return [('Shark', 0.886), ('Alt Shark', 1.13), ('EShark', 1.272), ('EEShark', 1.618)]
    elif 0.70 < xb <= 0.98:
        if 1.00 <= ac <= 3.80:
            return [('EShark', 1.272), ('EEShark', 1.618), ('DES', 2.618)]
    # Default fallback to Shark if close
    if ac >= 1.0:
        return [('Shark', 0.886), ('Alt Shark', 1.13), ('EShark', 1.272), ('EEShark', 1.618)]
    return None

def fetch_candles_direct(ticker, interval='1wk', range_='2y'):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?interval={interval}&range={range_}"
    try:
        resp = _HTTP_SESSION.get(url, timeout=6.0)
        if resp.status_code == 200:
            res = resp.json()['chart']['result'][0]
            q = res['indicators']['quote'][0]
            ts = res.get('timestamp', [])
            candles = []
            for t, o, h, l, c, v in zip(ts, q.get('open', []), q.get('high', []), q.get('low', []), q.get('close', []), q.get('volume', [0]*len(ts))):
                if h is not None and l is not None and c is not None and o is not None:
                    candles.append({
                        'time': t,
                        'open': round(float(o), 2),
                        'high': round(float(h), 2),
                        'low': round(float(l), 2),
                        'close': round(float(c), 2),
                        'volume': v or 0
                    })
            if candles:
                return candles
    except Exception:
        pass

    # Fallback via yfinance (handles Yahoo crumb/cookie/TLS on cloud servers)
    if yf is not None:
        try:
            df = yf.Ticker(ticker).history(period=range_, interval=interval, auto_adjust=False)
            if df is not None and not df.empty:
                candles = []
                for idx, row in df.iterrows():
                    o = row.get('Open')
                    h = row.get('High')
                    l = row.get('Low')
                    c = row.get('Close')
                    v = row.get('Volume', 0)
                    if o == o and h == h and l == l and c == c:
                        candles.append({
                            'time': int(idx.timestamp()) if hasattr(idx, 'timestamp') else 0,
                            'open': round(float(o), 2),
                            'high': round(float(h), 2),
                            'low': round(float(l), 2),
                            'close': round(float(c), 2),
                            'volume': int(v) if v == v else 0,
                        })
                return candles
        except Exception:
            pass
    return []

def find_swings(candles, left=2, right=2):
    """
    Identifies alternating swing highs and lows (Fractals).
    """
    n = len(candles)
    if n < (left + right + 1):
        return []

    pivots = []
    for i in range(left, n - right):
        h = candles[i]['high']
        l = candles[i]['low']
        is_high = all(candles[j]['high'] <= h for j in range(i - left, i + right + 1) if j != i)
        is_low = all(candles[j]['low'] >= l for j in range(i - left, i + right + 1) if j != i)

        if is_high and not is_low:
            pivots.append({'type': 'H', 'idx': i, 'price': h, 'candle': candles[i]})
        elif is_low and not is_high:
            pivots.append({'type': 'L', 'idx': i, 'price': l, 'candle': candles[i]})
        elif is_high and is_low:
            if candles[i]['close'] >= candles[i]['open']:
                pivots.append({'type': 'H', 'idx': i, 'price': h, 'candle': candles[i]})
            else:
                pivots.append({'type': 'L', 'idx': i, 'price': l, 'candle': candles[i]})

    # Keep alternating pivots
    filtered = []
    for p in pivots:
        if not filtered:
            filtered.append(p)
        elif filtered[-1]['type'] == p['type']:
            if p['type'] == 'H' and p['price'] > filtered[-1]['price']:
                filtered[-1] = p
            elif p['type'] == 'L' and p['price'] < filtered[-1]['price']:
                filtered[-1] = p
        else:
            filtered.append(p)

    return filtered

def detect_half_bat_patterns(candles, timeframe='1W', is_index=False, symbol=''):
    """
    Detects Half Bat Patterns:
    - Continuous trend impulse (X -> A)
    - Pullback MUST break 0.382 fib line
    - PRZ is strictly 0.58 - 0.68 zone
    - FAILS if the 0.68 zone breaks (candle breach/close past 0.68)
    - Stocks: Bullish ONLY. Indices: NIFTY 50 only (both Bullish and Bearish).
    - Rule: There is NO halfbat in weekly Nifty.
    """
    if len(candles) < 15:
        return []

    # Rule: No halfbat in weekly Nifty
    if symbol == "NIFTY 50" and timeframe == "1W":
        return []

    # Rule: For indices, only NIFTY 50 is scanned
    if is_index and symbol != "NIFTY 50":
        return []

    results = []
    n = len(candles)
    latest_candle = candles[-1]
    curr_price = latest_candle['close']

    # --- 1. BULLISH HALF BAT (Uptrend Low -> High, then pullback into 0.58 - 0.68) ---
    # Find local swing high in recent candles (e.g. within last 3 to 45 candles)
    for high_idx in range(n - 2, max(6, n - 45), -1):
        peak = candles[high_idx]['high']
        # Verify local peak
        left_h = max(candles[j]['high'] for j in range(max(0, high_idx - 3), high_idx)) if high_idx > 0 else peak
        right_h = max(candles[j]['high'] for j in range(high_idx + 1, min(n, high_idx + 3))) if high_idx + 1 < n else peak
        if peak < left_h or peak < right_h:
            continue

        # Preceding swing low
        start_low = None
        low_idx = -1
        for j in range(high_idx - 1, max(0, high_idx - 40), -1):
            vl = candles[j]['low']
            if start_low is None or vl < start_low:
                start_low = vl
                low_idx = j

        if start_low is None or start_low >= peak:
            continue

        move_pct = (peak - start_low) / start_low * 100.0
        min_move = 4.0 if is_index else 8.0
        if move_pct < min_move:
            continue

        diff = peak - start_low
        lvl_0382 = round(peak - (0.382 * diff), 2)
        lvl_058 = round(peak - (0.580 * diff), 2)
        lvl_068 = round(peak - (0.680 * diff), 2)

        subsequent = candles[high_idx + 1:]
        if not subsequent:
            continue

        min_pullback = min(c['low'] for c in subsequent)

        # STRICT RULE: Must break 0.382!
        if min_pullback >= lvl_0382:
            continue

        # FAILURE RULE: The halfbat fails if the 0.68 zone breaks!
        # If any candle breaks below 0.68 or current price is below 0.68, it has FAILED!
        if min_pullback < lvl_068 or curr_price < lvl_068:
            continue
        failed = any(c['low'] < lvl_068 or c['close'] < lvl_068 for c in subsequent)
        if failed:
            continue

        # Check if pullback reached PRZ zone (0.58 - 0.68)
        reached_prz = (min_pullback <= lvl_058) and (min_pullback >= lvl_068)

        if reached_prz:
            if lvl_068 <= curr_price <= lvl_058:
                status = "Inside PRZ"
                status_desc = "Testing PRZ Zone (0.58 - 0.68) • Watch for Reversal"
            elif curr_price > lvl_058:
                status = "PRZ Bounced"
                status_desc = "Bounced out of PRZ • Reversal Active"
            else:
                status = "Approaching PRZ"
                status_desc = "Brokethrough 0.382 • Heading into 0.58 - 0.68 PRZ"

            dist_prz = abs(curr_price - lvl_058) / lvl_058 * 100.0

            results.append({
                "pattern": "Half Bat",
                "pattern_type": "Half Bat (0.58 - 0.68)",
                "category": "halfbat",
                "direction": "Bullish",
                "structure_shape": "M",
                "timeframe": timeframe,
                "is_index": is_index,
                "symbol": symbol,
                "curr_price": curr_price,
                "trend_start": round(start_low, 2),
                "trend_peak": round(peak, 2),
                "trigger_0382": lvl_0382,
                "broken_0382": True,
                "prz_low": lvl_068,
                "prz_high": lvl_058,
                "prz_lines": [
                    {"label": "0.58 Fib (PRZ High)", "price": lvl_058},
                    {"label": "0.68 Fib (PRZ Low)", "price": lvl_068}
                ],
                "min_pullback": round(min_pullback, 2),
                "dist_to_prz_pct": round(dist_prz, 2),
                "status": status,
                "status_desc": status_desc,
                "targets": {
                    "t1": round(lvl_058 + (peak - lvl_058) * 0.382, 2),
                    "t2": round(lvl_058 + (peak - lvl_058) * 0.618, 2),
                    "sl": round(lvl_068 * 0.99, 2)
                }
            })
            break

    # --- 2. BEARISH HALF BAT (INDICES ONLY: Downtrend High -> Low, then bounce into 0.58 - 0.68) ---
    if is_index and symbol == "NIFTY 50" and timeframe != "1W":
        for low_idx in range(n - 2, max(6, n - 45), -1):
            trough = candles[low_idx]['low']
            left_l = min(candles[j]['low'] for j in range(max(0, low_idx - 3), low_idx)) if low_idx > 0 else trough
            right_l = min(candles[j]['low'] for j in range(low_idx + 1, min(n, low_idx + 3))) if low_idx + 1 < n else trough
            if trough > left_l or trough > right_l:
                continue

            start_high = None
            for j in range(low_idx - 1, max(0, low_idx - 40), -1):
                vh = candles[j]['high']
                if start_high is None or vh > start_high:
                    start_high = vh

            if start_high is None or start_high <= trough:
                continue

            diff = start_high - trough
            if (diff / start_high * 100.0) < 4.0:
                continue

            lvl_0382 = round(trough + (0.382 * diff), 2)
            lvl_058 = round(trough + (0.580 * diff), 2)
            lvl_068 = round(trough + (0.680 * diff), 2)

            subsequent = candles[low_idx + 1:]
            if not subsequent:
                continue

            max_bounce = max(c['high'] for c in subsequent)

            # Must break 0.382
            if max_bounce <= lvl_0382:
                continue

            # FAILURE RULE: The halfbat fails if the 0.68 zone breaks!
            if max_bounce > lvl_068 or curr_price > lvl_068:
                continue
            failed = any(c['high'] > lvl_068 or c['close'] > lvl_068 for c in subsequent)
            if failed:
                continue

            reached_prz = (max_bounce >= lvl_058) and (max_bounce <= lvl_068)

            if reached_prz:
                if lvl_058 <= curr_price <= lvl_068:
                    status = "Inside PRZ"
                    status_desc = "Testing PRZ Resistance (0.58 - 0.68) • Watch for Rejection"
                elif curr_price < lvl_058:
                    status = "PRZ Bounced"
                    status_desc = "Rejected from PRZ Resistance • Downward Reversal Active"
                else:
                    status = "Approaching PRZ"
                    status_desc = "Brokethrough 0.382 • Heading into 0.58 - 0.68 PRZ"

                dist_prz = abs(curr_price - lvl_058) / lvl_058 * 100.0

                results.append({
                    "pattern": "Half Bat",
                    "pattern_type": "Half Bat (0.58 - 0.68)",
                    "category": "halfbat",
                    "direction": "Bearish",
                    "structure_shape": "W",
                    "timeframe": timeframe,
                    "is_index": is_index,
                    "symbol": symbol,
                    "curr_price": curr_price,
                    "trend_start": round(start_high, 2),
                    "trend_peak": round(trough, 2),
                    "trigger_0382": lvl_0382,
                    "broken_0382": True,
                    "prz_low": lvl_058,
                    "prz_high": lvl_068,
                    "prz_lines": [
                        {"label": "0.58 Fib (PRZ Low)", "price": lvl_058},
                        {"label": "0.68 Fib (PRZ High)", "price": lvl_068}
                    ],
                    "min_pullback": round(max_bounce, 2),
                    "dist_to_prz_pct": round(dist_prz, 2),
                    "status": status,
                    "status_desc": status_desc,
                    "targets": {
                        "t1": round(lvl_058 - (lvl_058 - trough) * 0.382, 2),
                        "t2": round(lvl_058 - (lvl_058 - trough) * 0.618, 2),
                        "sl": round(lvl_068 * 1.01, 2)
                    }
                })
                break

    return results

def detect_xabcd_patterns(candles, timeframe='1W', is_index=False, symbol=''):
    """
    Detects Group 1 and Group 2 XABCD Harmonic Patterns from confirmed pivots.
    Applies cascading progression: if a PRZ target zone fails, rolls to next target.
    """
    pivots = find_swings(candles, left=2, right=2)
    if len(pivots) < 4:
        return []

    results = []
    latest_candle = candles[-1]
    curr_price = latest_candle['close']

    # Search the last few 4-pivot chains (X, A, B, C)
    # Direction:
    # - M-Pattern (Bullish): X is Low, A is High, B is Low, C is High -> D is Low (Buy)
    # - W-Pattern (Bearish): X is High, A is Low, B is High, C is Low -> D is High (Sell)
    for i in range(len(pivots) - 1, max(2, len(pivots) - 8), -1):
        if i < 3:
            break
        p_c = pivots[i]
        p_b = pivots[i - 1]
        p_a = pivots[i - 2]
        p_x = pivots[i - 3]

        is_bullish = (p_x['type'] == 'L' and p_a['type'] == 'H' and p_b['type'] == 'L' and p_c['type'] == 'H')
        is_bearish = (p_x['type'] == 'H' and p_a['type'] == 'L' and p_b['type'] == 'H' and p_c['type'] == 'L')

        if not is_bullish and not is_bearish:
            continue

        x_val = p_x['price']
        a_val = p_a['price']
        b_val = p_b['price']
        c_val = p_c['price']

        xa_len = abs(a_val - x_val)
        ab_len = abs(b_val - a_val)
        bc_len = abs(c_val - b_val)

        if xa_len <= 0 or ab_len <= 0:
            continue

        ratio_xb = round(ab_len / xa_len, 3)
        ratio_ac = round(bc_len / ab_len, 3)

        # Check Group 1 vs Group 2 by AC value
        if ratio_ac < 1.0:
            # --- GROUP 1 (AC < 1.0) ---
            nearest_xb = match_nearest_xb(ratio_xb)
            targets = GROUP1_MAP.get(nearest_xb, GROUP1_MAP[0.618])
            group_name = "Group 1 (AC < 1.0)"

            # Cascading target resolution
            active_target = None
            active_prz_lines = []
            target_progression = []

            for pat_name, xd_ratio in targets:
                # PRZ Line 1: D Point on XA leg
                if is_bullish:
                    d_lvl = round(a_val - (xd_ratio * xa_len), 2)
                else:
                    d_lvl = round(a_val + (xd_ratio * xa_len), 2)

                # PRZ Line 2: Nearest BC fib level to D point
                closest_bc_fib = None
                closest_bc_price = None
                min_bc_diff = float('inf')
                for r in FIB_BC_LEVELS:
                    price_bc = round(c_val - (r * bc_len) if is_bullish else c_val + (r * bc_len), 2)
                    diff = abs(price_bc - d_lvl)
                    if diff < min_bc_diff:
                        min_bc_diff = diff
                        closest_bc_fib = r
                        closest_bc_price = price_bc

                # PRZ Line 3: Nearest ABC trend extension (AB=CD) to D point
                closest_abc_fib = None
                closest_abc_price = None
                min_abc_diff = float('inf')
                for r in FIB_ABC_LEVELS:
                    price_abc = round(c_val - (r * ab_len) if is_bullish else c_val + (r * ab_len), 2)
                    diff = abs(price_abc - d_lvl)
                    if diff < min_abc_diff:
                        min_abc_diff = diff
                        closest_abc_fib = r
                        closest_abc_price = price_abc

                prz_l1 = d_lvl
                prz_l2 = closest_bc_price
                prz_l3 = closest_abc_price

                prz_low = min(prz_l1, prz_l2, prz_l3)
                prz_high = max(prz_l1, prz_l2, prz_l3)

                # Check failure/invalidation:
                subsequent = candles[p_c['idx'] + 1:]
                failed = False
                if subsequent:
                    if is_bullish:
                        failed = any(c['close'] < prz_low * 0.985 for c in subsequent)
                    else:
                        failed = any(c['close'] > prz_high * 1.015 for c in subsequent)

                target_progression.append({
                    "pattern": pat_name,
                    "xd": xd_ratio,
                    "d_point": d_lvl,
                    "failed": failed
                })

                if not failed:
                    active_target = (pat_name, xd_ratio, d_lvl, prz_low, prz_high)
                    active_prz_lines = [
                        {"label": f"PRZ 1 (XA {xd_ratio})", "price": prz_l1},
                        {"label": f"PRZ 2 (BC {closest_bc_fib})", "price": prz_l2},
                        {"label": f"PRZ 3 (AB=CD {closest_abc_fib})", "price": prz_l3}
                    ]
                    break

            if not active_target and targets:
                # If all failed, take the last one or alt
                pat_name, xd_ratio = targets[-1]
                active_target = (pat_name, xd_ratio, target_progression[-1]['d_point'], target_progression[-1]['d_point']*0.99, target_progression[-1]['d_point']*1.01)

            pat_name, xd_ratio, d_lvl, prz_low, prz_high = active_target

        else:
            # --- GROUP 2 (AC > 1.0) ---
            targets = match_group2_targets(ratio_xb, ratio_ac)
            if not targets:
                continue
            group_name = "Group 2 (AC > 1.0)"

            active_target = None
            active_prz_lines = []
            target_progression = []

            for pat_name, xd_ratio in targets:
                # Line 1: D Point on XA leg
                if is_bullish:
                    d_lvl = round(a_val - (xd_ratio * xa_len), 2)
                else:
                    d_lvl = round(a_val + (xd_ratio * xa_len), 2)

                # Line 2: Nearest BC fib level to D point
                closest_bc_fib = None
                closest_bc_price = None
                min_bc_diff = float('inf')
                for r in FIB_BC_LEVELS:
                    price_bc = round(c_val - (r * bc_len) if is_bullish else c_val + (r * bc_len), 2)
                    diff = abs(price_bc - d_lvl)
                    if diff < min_bc_diff:
                        min_bc_diff = diff
                        closest_bc_fib = r
                        closest_bc_price = price_bc

                prz_l1 = d_lvl
                prz_l2 = closest_bc_price

                prz_low = min(prz_l1, prz_l2)
                prz_high = max(prz_l1, prz_l2)

                subsequent = candles[p_c['idx'] + 1:]
                failed = False
                if subsequent:
                    if is_bullish:
                        failed = any(c['close'] < prz_low * 0.985 for c in subsequent)
                    else:
                        failed = any(c['close'] > prz_high * 1.015 for c in subsequent)

                target_progression.append({
                    "pattern": pat_name,
                    "xd": xd_ratio,
                    "d_point": d_lvl,
                    "failed": failed
                })

                if not failed:
                    active_target = (pat_name, xd_ratio, d_lvl, prz_low, prz_high)
                    active_prz_lines = [
                        {"label": f"PRZ 1 (XA {xd_ratio})", "price": prz_l1},
                        {"label": f"PRZ 2 (BC {closest_bc_fib})", "price": prz_l2}
                    ]
                    break

            if not active_target and targets:
                pat_name, xd_ratio = targets[-1]
                active_target = (pat_name, xd_ratio, target_progression[-1]['d_point'], target_progression[-1]['d_point']*0.99, target_progression[-1]['d_point']*1.01)

            pat_name, xd_ratio, d_lvl, prz_low, prz_high = active_target

        # Determine Status vs Current Price
        if prz_low <= curr_price <= prz_high:
            status = "Inside PRZ"
            status_desc = f"At D-Point PRZ Zone ({prz_low:,.2f} - {prz_high:,.2f}) • Reversal Watch"
        elif (is_bullish and curr_price > prz_high) or (not is_bullish and curr_price < prz_low):
            status = "PRZ Bounced"
            status_desc = f"Reversed from D-Point ({d_lvl:,.2f}) • Reversal Active"
        else:
            status = "Approaching PRZ"
            status_desc = f"Approaching D-Point PRZ ({prz_low:,.2f} - {prz_high:,.2f})"

        dist_pct = abs(curr_price - d_lvl) / d_lvl * 100.0 if d_lvl else 0.0

        results.append({
            "pattern": pat_name,
            "pattern_type": f"{pat_name} ({xd_ratio} XD)",
            "category": "xabcd",
            "group": group_name,
            "direction": "Bullish" if is_bullish else "Bearish",
            "structure_shape": "M" if is_bullish else "W",
            "timeframe": timeframe,
            "is_index": is_index,
            "symbol": symbol,
            "curr_price": curr_price,
            "points": {
                "x": round(x_val, 2),
                "a": round(a_val, 2),
                "b": round(b_val, 2),
                "c": round(c_val, 2),
                "d": round(d_lvl, 2)
            },
            "ratios": {
                "xb": ratio_xb,
                "ac": ratio_ac,
                "xd": xd_ratio
            },
            "prz_low": round(prz_low, 2),
            "prz_high": round(prz_high, 2),
            "prz_lines": active_prz_lines,
            "target_progression": target_progression,
            "dist_to_prz_pct": round(dist_pct, 2),
            "status": status,
            "status_desc": status_desc,
            "targets": {
                "t1": round(d_lvl + (a_val - d_lvl) * 0.382 if is_bullish else d_lvl - (d_lvl - a_val) * 0.382, 2),
                "t2": round(d_lvl + (a_val - d_lvl) * 0.618 if is_bullish else d_lvl - (d_lvl - a_val) * 0.618, 2),
                "sl": round(prz_low * 0.985 if is_bullish else prz_high * 1.015, 2)
            }
        })
        break

    return results

import concurrent.futures

_HARMONIC_SCAN_CACHE = {
    'xabcd': [],
    'halfbat': [],
    'timestamp': 0,
    'session_key': '',
    'is_scanning': False
}
_HARMONIC_SCAN_LOCK = threading.Lock()


def _load_harmonic_db_snapshot():
    try:
        from .models import MarketDataSnapshot
        snap = MarketDataSnapshot.objects.filter(key='harmonic_scan').first()
        if snap and isinstance(snap.payload, dict):
            return snap.payload.get('xabcd', []), snap.payload.get('halfbat', []), snap.session_key
    except Exception:
        pass
    return None, None, ''


def _save_harmonic_db_snapshot(xabcd_list, halfbat_list, session_key):
    try:
        from .models import MarketDataSnapshot
        MarketDataSnapshot.objects.update_or_create(
            key='harmonic_scan',
            defaults={
                'session_key': session_key,
                'payload': {
                    'xabcd': xabcd_list,
                    'halfbat': halfbat_list,
                }
            }
        )
    except Exception:
        pass

def _df_to_candles(df):
    """Converts a single-ticker yfinance OHLCV DataFrame into normalized candle dicts."""
    if df is None or getattr(df, 'empty', True):
        return []
    candles = []
    for idx, row in df.iterrows():
        o = row.get('Open')
        h = row.get('High')
        l = row.get('Low')
        c = row.get('Close')
        v = row.get('Volume', 0)
        try:
            if o != o or h != h or l != l or c != c:
                continue
            fo, fh, fl, fc = float(o), float(h), float(l), float(c)
            if fh <= 0 or fl <= 0:
                continue
            candles.append({
                'time': int(idx.timestamp()) if hasattr(idx, 'timestamp') else 0,
                'open': round(fo, 2),
                'high': round(fh, 2),
                'low': round(fl, 2),
                'close': round(fc, 2),
                'volume': int(v) if v == v and v is not None else 0,
            })
        except Exception:
            continue
    return candles


def fetch_batch_candles(tickers, interval='1wk', range_='2y'):
    """
    Batch-fetches OHLCV candles for multiple tickers in a single yf.download HTTP batch,
    dramatically cutting network requests and avoiding cloud timeout/rate-limits.
    """
    result = {}
    if not tickers or yf is None:
        return result
    try:
        df = yf.download(
            tickers=" ".join(tickers),
            period=range_,
            interval=interval,
            group_by='ticker',
            auto_adjust=False,
            progress=False,
            threads=True,
        )
        if df is None or getattr(df, 'empty', True):
            return result

        # MultiIndex columns when group_by='ticker'
        if hasattr(df.columns, 'nlevels') and df.columns.nlevels > 1:
            top_cols = set(df.columns.get_level_values(0))
            for tkr in tickers:
                if tkr in top_cols:
                    candles = _df_to_candles(df[tkr])
                    if candles:
                        result[tkr] = candles
        elif len(tickers) == 1:
            candles = _df_to_candles(df)
            if candles:
                result[tickers[0]] = candles
    except Exception:
        pass
    return result


HARMONIC_ASSETS = [
    {"symbol": "NIFTY 50", "name": "NIFTY 50 Benchmark", "ticker": "^NSEI", "tv_symbol": "NSE:NIFTY", "is_index": True},
    {"symbol": "ASTERDM", "name": "Aster DM Healthcare", "ticker": "ASTERDM.NS", "tv_symbol": "BSE:ASTERDM", "is_index": False},
    {"symbol": "RELIANCE", "name": "Reliance Industries Ltd.", "ticker": "RELIANCE.NS", "tv_symbol": "BSE:RELIANCE", "is_index": False},
    {"symbol": "HDFCBANK", "name": "HDFC Bank Limited", "ticker": "HDFCBANK.NS", "tv_symbol": "BSE:HDFCBANK", "is_index": False},
    {"symbol": "ICICIBANK", "name": "ICICI Bank Limited", "ticker": "ICICIBANK.NS", "tv_symbol": "BSE:ICICIBANK", "is_index": False},
    {"symbol": "TCS", "name": "Tata Consultancy Services", "ticker": "TCS.NS", "tv_symbol": "BSE:TCS", "is_index": False},
    {"symbol": "INFY", "name": "Infosys Limited", "ticker": "INFY.NS", "tv_symbol": "BSE:INFY", "is_index": False},
    {"symbol": "SBIN", "name": "State Bank of India", "ticker": "SBIN.NS", "tv_symbol": "BSE:SBIN", "is_index": False},
    {"symbol": "TITAN", "name": "Titan Company Limited", "ticker": "TITAN.NS", "tv_symbol": "BSE:TITAN", "is_index": False},
    {"symbol": "TATASTEEL", "name": "Tata Steel Limited", "ticker": "TATASTEEL.NS", "tv_symbol": "BSE:TATASTEEL", "is_index": False},
    {"symbol": "MARUTI", "name": "Maruti Suzuki India", "ticker": "MARUTI.NS", "tv_symbol": "BSE:MARUTI", "is_index": False},
    {"symbol": "BHARTIARTL", "name": "Bharti Airtel", "ticker": "BHARTIARTL.NS", "tv_symbol": "BSE:BHARTIARTL", "is_index": False},
    {"symbol": "LT", "name": "Larsen & Toubro", "ticker": "LT.NS", "tv_symbol": "BSE:LT", "is_index": False},
]


def is_harmonic_scanning():
    return bool(_HARMONIC_SCAN_CACHE.get('is_scanning'))


def _analyze_asset_candles(a, tf_candles_map):
    """Runs Half Bat & XABCD detection for one asset across pre-fetched timeframe candles."""
    sym = a['symbol']
    is_idx = a['is_index']
    if is_idx and sym != 'NIFTY 50':
        return [], []
    tkr = a['ticker']
    hb_found = []
    xabcd_found = []

    for tf_label, interval, rng in [('1W', '1wk', '2y'), ('1D', '1d', '1y'), ('4H', '60m', '3mo')]:
        candles = tf_candles_map.get(tf_label, {}).get(tkr)
        if not candles:
            candles = fetch_candles_direct(tkr, interval=interval, range_=rng)
        if not candles:
            continue

        hb_list = detect_half_bat_patterns(candles, timeframe=tf_label, is_index=is_idx, symbol=sym)
        for hb in hb_list:
            hb.update({
                "name": a['name'],
                "ticker": tkr,
                "tv_symbol": a['tv_symbol'],
                "logo_url": f"https://api.dharun.dev/v1/logos/{sym}"
            })
            if not any(x['direction'] == hb['direction'] and x['timeframe'] == hb['timeframe'] for x in hb_found):
                hb_found.append(hb)

        xabcd_list = detect_xabcd_patterns(candles, timeframe=tf_label, is_index=is_idx, symbol=sym)
        for xpat in xabcd_list:
            xpat.update({
                "name": a['name'],
                "ticker": tkr,
                "tv_symbol": a['tv_symbol'],
                "logo_url": f"https://api.dharun.dev/v1/logos/{sym}"
            })
            if not any(x['direction'] == xpat['direction'] and x['timeframe'] == xpat['timeframe'] for x in xabcd_found):
                xabcd_found.append(xpat)

    return hb_found, xabcd_found


def scan_single_asset(a):
    return _analyze_asset_candles(a, {})


def get_cached_harmonic_setups(allow_async=True):
    """
    Returns cached harmonic setups instantly (hydrating from DB on cold start
    and freezing updates once market closes until next open).
    When cold & uncached on cloud servers, triggers background scan immediately
    instead of blocking the HTTP request past Render's 30s timeout.
    """
    global _HARMONIC_SCAN_CACHE
    now = time.time()
    live_window = is_market_live_window()
    closed_key = current_closed_session_key()

    # 1. Fast memory hit
    if _HARMONIC_SCAN_CACHE['timestamp'] > 0 and (_HARMONIC_SCAN_CACHE['xabcd'] or _HARMONIC_SCAN_CACHE['halfbat']):
        if not live_window and _HARMONIC_SCAN_CACHE['session_key'] == closed_key:
            return _HARMONIC_SCAN_CACHE['xabcd'], _HARMONIC_SCAN_CACHE['halfbat']
        if live_window and (now - _HARMONIC_SCAN_CACHE['timestamp'] < 45.0):
            return _HARMONIC_SCAN_CACHE['xabcd'], _HARMONIC_SCAN_CACHE['halfbat']

    # 2. Hydrate from DB snapshot on cold start
    db_xabcd, db_halfbat, db_session = _load_harmonic_db_snapshot()
    if db_xabcd or db_halfbat:
        _HARMONIC_SCAN_CACHE['xabcd'] = db_xabcd
        _HARMONIC_SCAN_CACHE['halfbat'] = db_halfbat
        _HARMONIC_SCAN_CACHE['session_key'] = db_session
        _HARMONIC_SCAN_CACHE['timestamp'] = now
        if not live_window and db_session == closed_key:
            return db_xabcd, db_halfbat
        # If stale in live market or from older session, refresh in background without blocking request
        if not _HARMONIC_SCAN_CACHE['is_scanning']:
            threading.Thread(target=scan_all_harmonic_setups, kwargs={'force_refresh': True}, daemon=True).start()
        return db_xabcd, db_halfbat

    # 3. Cold DB & empty cache: run async for HTTP requests so Render never hits 30s timeout
    if allow_async:
        if not _HARMONIC_SCAN_CACHE['is_scanning']:
            threading.Thread(target=scan_all_harmonic_setups, kwargs={'force_refresh': True}, daemon=True).start()
        return _HARMONIC_SCAN_CACHE['xabcd'], _HARMONIC_SCAN_CACHE['halfbat']

    return scan_all_harmonic_setups(force_refresh=True)


def scan_all_harmonic_setups(force_refresh=False):
    """
    Scans exchange data across NIFTY 50 and leading stocks using 3 batched yf.download calls
    (1W, 1D, 4H) across all assets, eliminating per-ticker request overhead:
    1. Normal XABCD Patterns (Group 1 & Group 2)
    2. Half Bat Patterns (1W Priority)
    """
    global _HARMONIC_SCAN_CACHE
    now = time.time()
    live_window = is_market_live_window()
    closed_key = current_closed_session_key()

    if not force_refresh and _HARMONIC_SCAN_CACHE['timestamp'] > 0 and (_HARMONIC_SCAN_CACHE['xabcd'] or _HARMONIC_SCAN_CACHE['halfbat']):
        if not live_window and _HARMONIC_SCAN_CACHE['session_key'] == closed_key:
            return _HARMONIC_SCAN_CACHE['xabcd'], _HARMONIC_SCAN_CACHE['halfbat']
        if live_window and (now - _HARMONIC_SCAN_CACHE['timestamp'] < 45.0):
            return _HARMONIC_SCAN_CACHE['xabcd'], _HARMONIC_SCAN_CACHE['halfbat']

    if not _HARMONIC_SCAN_LOCK.acquire(blocking=False):
        return _HARMONIC_SCAN_CACHE['xabcd'], _HARMONIC_SCAN_CACHE['halfbat']

    _HARMONIC_SCAN_CACHE['is_scanning'] = True
    try:
        assets = HARMONIC_ASSETS
        tickers = [a['ticker'] for a in assets]

        # Batch fetch 3 timeframes in parallel (3 batch calls total instead of 39 single requests)
        timeframes = [('1W', '1wk', '2y'), ('1D', '1d', '1y'), ('4H', '60m', '3mo')]
        tf_candles_map = {}
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=3) as tf_exec:
                fut_map = {
                    tf_label: tf_exec.submit(fetch_batch_candles, tickers, interval, rng)
                    for tf_label, interval, rng in timeframes
                }
                for tf_label, fut in fut_map.items():
                    tf_candles_map[tf_label] = fut.result()
        except Exception:
            for tf_label, interval, rng in timeframes:
                tf_candles_map[tf_label] = fetch_batch_candles(tickers, interval, rng)

        all_xabcd = []
        all_halfbat = []

        # Analyze assets (using pre-fetched batch candles, falling back only for missing tickers)
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
                results = list(executor.map(lambda a: _analyze_asset_candles(a, tf_candles_map), assets))
                for hb_items, xabcd_items in results:
                    all_halfbat.extend(hb_items)
                    all_xabcd.extend(xabcd_items)
        except Exception:
            for a in assets:
                hb_items, xabcd_items = _analyze_asset_candles(a, tf_candles_map)
                all_halfbat.extend(hb_items)
                all_xabcd.extend(xabcd_items)

        if all_xabcd or all_halfbat:
            _HARMONIC_SCAN_CACHE['xabcd'] = all_xabcd
            _HARMONIC_SCAN_CACHE['halfbat'] = all_halfbat
            _HARMONIC_SCAN_CACHE['timestamp'] = time.time()
            _HARMONIC_SCAN_CACHE['session_key'] = 'live' if live_window else closed_key
            _save_harmonic_db_snapshot(all_xabcd, all_halfbat, _HARMONIC_SCAN_CACHE['session_key'])

        return _HARMONIC_SCAN_CACHE['xabcd'], _HARMONIC_SCAN_CACHE['halfbat']
    finally:
        _HARMONIC_SCAN_CACHE['is_scanning'] = False
        _HARMONIC_SCAN_LOCK.release()
