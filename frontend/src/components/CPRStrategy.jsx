import React, { useState, useEffect, useMemo } from 'react';
import { 
  Layers, TrendingUp, TrendingDown, Activity, Compass, 
  Search, BarChart2, CheckCircle2, AlertCircle, Info, 
  ArrowUpRight, ArrowDownRight, Sparkles, Calculator, RefreshCw, ChevronRight,
  Clock, Calendar, Moon, Sun, AlertTriangle
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import './CPRStrategy.css';

export default function CPRStrategy({ theme, onSelectChart }) {
  // 1. Data States
  const [cprAssets, setCprAssets] = useState([]);
  const [selectedSymbol, setSelectedSymbol] = useState('NIFTY 50');
  const [selectedAssetData, setSelectedAssetData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [marketStatus, setMarketStatus] = useState({ is_open: true, status_text: 'LIVE (NSE)' });
  const [timingInfo, setTimingInfo] = useState({
    is_after_4pm: false,
    cpr_mode: 'today',
    mode_title: "Today's CPR",
    applicable_date: "28 Oct 2026",
    timing_badge: "Today's Active CPR (05 Nov 2026)",
    timing_note: "Active till 03:40 PM IST: Today's CPR width calculated from previous trading day's confirmed candle. After 03:40 PM IST, the engine automatically calculates Next-Day CPR using today's completed candle."
  });

  // 2. Filter & Search States
  const [activeFilter, setActiveFilter] = useState('All'); // 'All', 'Narrow CPR', 'Mixed CPR', 'Wider CPR'
  const [tableSearch, setTableSearch] = useState('');
  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  // 3. Calculator Simulator States
  const [calcHigh, setCalcHigh] = useState('23960.60');
  const [calcLow, setCalcLow] = useState('23696.15');
  const [calcClose, setCalcClose] = useState('23960.60');

  // Fetch full CPR scanner data from Django API
  const fetchCprData = (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    fetch(`${API_BASE_URL}/api/v1/cpr/`)
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then((data) => {
        if (data) {
          if (data.assets) setCprAssets(data.assets);
          if (data.market_status) setMarketStatus(data.market_status);
          if (data.timing) setTimingInfo(data.timing);

          // Default selection to NIFTY 50 if available
          const found = (data.assets || []).find(a => a.symbol === selectedSymbol) || (data.assets || [])[0];
          if (found && !isBackground) {
            setSelectedAssetData(found);
            setCalcHigh(String(found.high || ''));
            setCalcLow(String(found.low || ''));
            setCalcClose(String(found.close || ''));
          } else if (found && isBackground) {
            setSelectedAssetData(found);
          }
        }
        if (!isBackground) setIsLoading(false);
      })
      .catch((err) => {
        console.error("Could not fetch CPR data:", err);
        if (!isBackground) setIsLoading(false);
      });
  };

  useEffect(() => {
    let active = true;
    let timerId = null;

    const pollCpr = (isBackground = false) => {
      if (!isBackground) setIsLoading(true);
      const startedAt = Date.now();
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 8000);

      fetch(`${API_BASE_URL}/api/v1/cpr/`, { signal: controller.signal })
        .then((res) => {
          clearTimeout(abortTimer);
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          if (data) {
            if (data.assets) setCprAssets(data.assets);
            if (data.market_status) setMarketStatus(data.market_status);
            if (data.timing) setTimingInfo(data.timing);

            const found = (data.assets || []).find(a => a.symbol === selectedSymbol) || (data.assets || [])[0];
            if (found && !isBackground) {
              setSelectedAssetData(found);
              setCalcHigh(String(found.high || ''));
              setCalcLow(String(found.low || ''));
              setCalcClose(String(found.close || ''));
            } else if (found && isBackground) {
              setSelectedAssetData(found);
            }
          }
          if (!isBackground) setIsLoading(false);
          const elapsed = Date.now() - startedAt;
          const nextDelay = data?.market_status?.is_open ? Math.max(150, 1000 - elapsed) : 20000;
          timerId = setTimeout(() => pollCpr(true), nextDelay);
        })
        .catch((err) => {
          clearTimeout(abortTimer);
          console.error("Could not fetch CPR data:", err);
          if (active) {
            if (!isBackground) setIsLoading(false);
            timerId = setTimeout(() => pollCpr(true), 2500);
          }
        });
    };

    pollCpr(false);
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  // When selectedSymbol changes, update selectedAssetData
  const handleSelectAsset = (sym) => {
    setSelectedSymbol(sym);
    const existing = cprAssets.find(a => a.symbol === sym);
    if (existing) {
      setSelectedAssetData(existing);
      setCalcHigh(String(existing.high || ''));
      setCalcLow(String(existing.low || ''));
      setCalcClose(String(existing.close || ''));
    } else {
      // Fetch custom asset from backend on-demand
      fetch(`${API_BASE_URL}/api/v1/cpr/?symbol=${encodeURIComponent(sym)}`)
        .then((res) => res.json())
        .then((data) => {
          setSelectedAssetData(data);
          setCalcHigh(String(data.high || ''));
          setCalcLow(String(data.low || ''));
          setCalcClose(String(data.close || ''));
        })
        .catch(console.error);
    }
  };

  // Quick live search across all 501 NSE stocks
  useEffect(() => {
    if (!quickSearchQuery.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const timer = setTimeout(() => {
      fetch(`${API_BASE_URL}/api/v1/search/?q=${encodeURIComponent(quickSearchQuery)}`)
        .then((res) => res.json())
        .then((data) => {
          setSearchResults(Array.isArray(data) ? data : []);
          setIsSearching(false);
        })
        .catch(() => setIsSearching(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [quickSearchQuery]);

  // Exact 2-decimal number formatters (preserves trailing zeros like 3.20)
  const fmt2 = (v) => {
    const n = parseFloat(v);
    return isNaN(n) ? (v ?? '-') : n.toFixed(2);
  };

  const fmtWidth = (d) => {
    if (!d) return '0.00';
    const raw = d.raw_width !== undefined && d.raw_width !== null ? d.raw_width : d.cpr_width;
    const n = parseFloat(String(raw).replace(/[^0-9.]/g, ''));
    return isNaN(n) ? '0.00' : n.toFixed(2);
  };

  // Next-Day CPR Simulator Calculation based on User's Exact Rules (Rounded Value Scale)
  const simulatedCpr = useMemo(() => {
    const h = parseFloat(calcHigh) || 0;
    const l = parseFloat(calcLow) || 0;
    const c = parseFloat(calcClose) || 0;

    if (!h || !l || !c) return null;

    const p = (h + l + c) / 3.0;
    const rawBc = (h + l) / 2.0;
    const rawTc = 2.0 * p - rawBc;
    const tc = Math.max(rawTc, rawBc);
    const bc = Math.min(rawTc, rawBc);
    const width = Math.abs(tc - bc);
    const roundedWidth = Math.round(width);
    const widthPct = p ? (width / p) * 100.0 : 0.0;

    const isNifty = selectedSymbol === 'NIFTY 50' || selectedSymbol === 'NIFTY' || selectedAssetData?.symbol === 'NIFTY 50' || selectedAssetData?.symbol === 'NIFTY';
    let cprType = 'Mixed CPR';
    let strategy = 'Reversal & Rejection Strategy (V/U Turn)';
    let sentiment = 'reversal';
    let playbook = 'Look for turning points like V-bottom or U-bottom rejections at S1/R1 or CPR boundaries.';

    if (isNifty) {
      // User's strict rule specifically for NIFTY:
      // 1 - 40 pts: Narrow CPR
      // 41 - 70 pts: Mixed CPR
      // Above 70 pts: Wider CPR
      if (roundedWidth <= 40) {
        cprType = 'Narrow CPR';
        strategy = 'Breakout or Retest Strategy (Trending Day)';
        sentiment = 'trending';
        playbook = 'Explosive trend expected. Trade in direction of breakout above TC or retest of Pivot/BC with tight SL.';
      } else if (roundedWidth <= 70) {
        cprType = 'Mixed CPR';
        strategy = 'Reversal & Rejection Strategy (V/U Turn)';
        sentiment = 'reversal';
        playbook = 'Enter on turning points like V-bottom and U-bottom reversals. Fade initial false breakouts back into CPR.';
      } else {
        cprType = 'Wider CPR';
        strategy = 'Rangebound / Fade Extremes Strategy';
        sentiment = 'rangebound';
        playbook = 'Sideways consolidation expected inside S1-R1 boundaries. Avoid buying breakouts. Fade extremes.';
      }
    } else {
      // For all other stocks and indices: integer point CPR width with standard width % classification
      if (widthPct <= 0.25) {
        cprType = 'Narrow CPR';
        strategy = 'Breakout or Retest Strategy (Trending Day)';
        sentiment = 'trending';
        playbook = 'Explosive trend expected. Trade in direction of breakout above TC or retest of Pivot/BC with tight SL.';
      } else if (widthPct <= 0.50) {
        cprType = 'Mixed CPR';
        strategy = 'Reversal & Rejection Strategy (V/U Turn)';
        sentiment = 'reversal';
        playbook = 'Enter on turning points like V-bottom and U-bottom reversals. Fade initial false breakouts back into CPR.';
      } else {
        cprType = 'Wider CPR';
        strategy = 'Rangebound / Fade Extremes Strategy';
        sentiment = 'rangebound';
        playbook = 'Sideways consolidation expected inside S1-R1 boundaries. Avoid buying breakouts. Fade extremes.';
      }
    }

    const r1 = 2.0 * p - l;
    const s1 = 2.0 * p - h;
    const r2 = p + (h - l);
    const s2 = p - (h - l);
    const r3 = r1 + (h - l);
    const s3 = s1 - (h - l);
    const r4 = r3 + (h - l);
    const s4 = s3 - (h - l);

    return {
      pivot: p.toFixed(2),
      tc: tc.toFixed(2),
      bc: bc.toFixed(2),
      width: width.toFixed(2),
      roundedWidth: roundedWidth,
      widthPct: widthPct.toFixed(2),
      cprType,
      strategy,
      sentiment,
      playbook,
      r1: r1.toFixed(2),
      s1: s1.toFixed(2),
      r2: r2.toFixed(2),
      s2: s2.toFixed(2),
      r3: r3.toFixed(2),
      s3: s3.toFixed(2),
      r4: r4.toFixed(2),
      s4: s4.toFixed(2),
    };
  }, [calcHigh, calcLow, calcClose, selectedSymbol, selectedAssetData]);

  // Filtered assets for scanner table
  const filteredAssets = useMemo(() => {
    return cprAssets.filter((a) => {
      if (activeFilter === 'Narrow CPR' && a.cpr_type !== 'Narrow CPR') return false;
      if (activeFilter === 'Mixed CPR' && a.cpr_type !== 'Mixed CPR') return false;
      if (activeFilter === 'Wider CPR' && a.cpr_type !== 'Wider CPR') return false;

      if (tableSearch) {
        const q = tableSearch.toLowerCase().replace(/[\s\-_.]/g, '');
        const sym = (a.symbol || '').toLowerCase().replace(/[\s\-_.]/g, '');
        const nm = (a.name || '').toLowerCase().replace(/[\s\-_.]/g, '');
        if (!sym.includes(q) && !nm.includes(q)) return false;
      }
      return true;
    });
  }, [cprAssets, activeFilter, tableSearch]);

  const quickPills = [
    'NIFTY 50', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'SENSEX',
    'TMPV', 'RELIANCE', 'HDFCBANK', 'TCS', 'INFY', 'SBIN', 'TITAN'
  ];

  return (
    <div className="cpr-page-container">
      {/* 🌟 1. HERO HEADER WITH MARKET CONTEXT */}
      <div className="cpr-header-card">
        <div className="cpr-header-left">
          <div className="cpr-title-row">
            <div className={`cpr-title-icon-badge ${timingInfo.is_after_4pm ? 'next-day' : 'today'}`}>
              <Layers size={22} />
            </div>
            <div>
              <div className="cpr-h1-row">
                <h1 className="cpr-h1">
                  {timingInfo.is_after_4pm 
                    ? "Central Pivot Range (CPR) Next-Day Strategy Engine" 
                    : "Central Pivot Range (CPR) Strategy Engine"}
                </h1>
                <span className={`cpr-mode-indicator-pill ${timingInfo.is_after_4pm ? 'next-day' : 'today'}`}>
                  {timingInfo.is_after_4pm ? <Moon size={12} /> : <Clock size={12} />}
                  <span>{timingInfo.is_after_4pm ? `Next-Day Matrix (${timingInfo.applicable_date})` : `Today's Matrix (${timingInfo.applicable_date})`}</span>
                </span>
              </div>
              <p className="cpr-subtitle">
                {timingInfo.is_after_4pm
                  ? `Calculated post 03:40 PM IST market close: Daily H, L, C confirmed from today's session to forecast Next-Day CPR levels for ${timingInfo.applicable_date}.`
                  : `Intraday Active CPR: Width & Key Pivot levels calculated from yesterday's confirmed candle. Valid for today (${timingInfo.applicable_date}) until 03:40 PM IST market close.`}
              </p>
            </div>
          </div>
        </div>

        <div className="cpr-header-right">
          <div className={`cpr-calc-badge ${timingInfo.is_after_4pm ? 'next-day' : 'today'}`} title={timingInfo.timing_note}>
            {timingInfo.is_after_4pm ? <Moon size={14} className="info-icon" /> : <Calendar size={14} className="info-icon" />}
            <span>{timingInfo.timing_badge}</span>
          </div>

          <span className={`cpr-status-badge ${marketStatus.is_open ? 'live' : 'closed'}`}>
            <span className="cpr-status-pulse"></span>
            {marketStatus.status_text || 'LIVE (NSE)'}
          </span>

          <button className="cpr-refresh-btn" onClick={fetchCprData} title="Refresh real-time CPR calculations">
            <RefreshCw size={14} className={isLoading ? 'spinning' : ''} />
          </button>
        </div>
      </div>

      {/* 🌟 2. QUICK ASSET SELECTOR BAR & SEARCH */}
      <div className="cpr-quick-bar">
        <div className="quick-pills-scroll">
          {quickPills.map((sym) => (
            <button
              key={sym}
              className={`quick-pill-btn ${selectedSymbol === sym ? 'active' : ''}`}
              onClick={() => handleSelectAsset(sym)}
            >
              {sym === 'TMPV' ? 'TMPV (Tata Motors)' : sym}
            </button>
          ))}
        </div>

        {/* Quick Search Dropdown to load ANY stock */}
        <div className="cpr-quick-search-wrapper">
          <Search size={14} className="search-icon" />
          <input
            type="text"
            placeholder="Search any stock (e.g. ZOMATO, SUZLON, TRENT)..."
            value={quickSearchQuery}
            onChange={(e) => setQuickSearchQuery(e.target.value)}
            className="cpr-quick-search-input"
          />
          {quickSearchQuery && (
            <button className="cpr-clear-search-btn" onClick={() => setQuickSearchQuery('')}>✕</button>
          )}

          {searchResults.length > 0 && (
            <div className="cpr-search-dropdown-menu">
              {searchResults.slice(0, 6).map((stock) => (
                <div
                  key={stock.symbol}
                  className="cpr-search-result-item"
                  onClick={() => {
                    handleSelectAsset(stock.symbol);
                    setQuickSearchQuery('');
                  }}
                >
                  <img 
                    src={stock.logo_url || `https://api.dharun.dev/v1/logos/${stock.symbol}`} 
                    alt={stock.symbol} 
                    className="cpr-dropdown-logo"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                  <div className="cpr-dropdown-info">
                    <strong>{stock.symbol}</strong>
                    <span>{stock.name}</span>
                  </div>
                  <span className="cpr-dropdown-price">{stock.price}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 🌟 2.5 SESSION TIMING BANNER (CLEAR RULES & APPLICABILITY) */}
      <div className={`cpr-session-banner ${timingInfo.is_after_4pm ? 'next-day' : 'today'}`}>
        <div className="banner-left-content">
          <div className="banner-icon-box">
            {timingInfo.is_after_4pm ? <Moon size={18} /> : <Clock size={18} />}
          </div>
          <div className="banner-text-group">
            <div className="banner-headline">
              <strong>{timingInfo.is_after_4pm ? "🌙 Next-Day CPR Mode Active" : "☀️ Today's CPR Width Active"}</strong>
              <span className="banner-dot">•</span>
              <span className="banner-date-highlight">Belongs to: <strong>{selectedAssetData?.applicable_date || timingInfo.applicable_date}</strong></span>
              <span className="banner-dot">•</span>
              <span className="banner-source-highlight">Calculated from: <strong>{selectedAssetData?.source_label || (timingInfo.is_after_4pm ? "Today's Confirmed Candle" : "Yesterday's Candle")}</strong></span>
            </div>
            <p className="banner-subnote">
              {timingInfo.is_after_4pm
                ? `Indian markets closed post 03:40 PM IST. CPR width and key pivot levels are derived from today's confirmed session High, Low, and Close for next trading day execution.`
                : `Active session matrix valid until 03:40 PM IST today. CPR width is derived from yesterday's confirmed candle. After 03:40 PM IST, the engine automatically calculates CPR for the next trading day.`}
            </p>
          </div>
        </div>
        <div className="banner-right-badge">
          <span className="timing-countdown-pill">
            {timingInfo.is_after_4pm ? "Next Session Ready" : "Active Till 3:40 PM IST"}
          </span>
        </div>
      </div>

      {/* 🌟 3. FEATURED ASSET CPR DASHBOARD CARD */}
      {selectedAssetData && (
        <div className="cpr-featured-grid">
          {/* LEFT: Core Metrics, Strategy Playbook & Explanation */}
          <div className="cpr-featured-card">
            <div className="featured-asset-header">
              <div className="featured-left-info">
                <img 
                  src={selectedAssetData.logo_url || `https://api.dharun.dev/v1/logos/${selectedAssetData.symbol}`} 
                  alt={selectedAssetData.symbol} 
                  className="featured-logo"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                />
                <div>
                  <div className="featured-title-row">
                    <h2 className="featured-symbol">{selectedAssetData.symbol}</h2>
                    <span className="featured-name">{selectedAssetData.name}</span>
                    <span className="featured-cpr-date-pill">
                      <Calendar size={11} />
                      <span>CPR Date: <strong>{selectedAssetData.applicable_date || timingInfo.applicable_date}</strong></span>
                    </span>
                  </div>
                  <div className="featured-price-row">
                    <span className="featured-price">{selectedAssetData.price}</span>
                    <span className={`featured-change ${selectedAssetData.isPositive ? 'positive' : 'negative'}`}>
                      {selectedAssetData.change}
                    </span>
                    <span className={`featured-position-tag ${selectedAssetData.position_type}`}>
                      {selectedAssetData.position}
                    </span>
                  </div>
                </div>
              </div>

              {/* CPR Type Prominent Badge */}
              <div className={`cpr-type-hero-badge ${selectedAssetData.sentiment}`}>
                <div className="badge-glow-dot"></div>
                <div>
                  <div className="badge-main-text">{selectedAssetData.cpr_type}</div>
                  <div className="badge-sub-text">{selectedAssetData.market_nature}</div>
                </div>
              </div>
            </div>

            {/* 4 KPI Metrics */}
            <div className="cpr-kpi-grid">
              <div className="cpr-kpi-box">
                <span className="kpi-label">CPR Width (Points)</span>
                <span className="kpi-value">{fmtWidth(selectedAssetData)} pts</span>
                <span className="kpi-sub">
                  {(selectedSymbol === 'NIFTY 50' || selectedSymbol === 'NIFTY' || selectedAssetData?.symbol === 'NIFTY 50' || selectedAssetData?.symbol === 'NIFTY')
                    ? ((selectedAssetData.rounded_width || Math.round(selectedAssetData.raw_width ?? selectedAssetData.cpr_width)) <= 40 ? 'Narrow (1-40 pts)' : (selectedAssetData.rounded_width || Math.round(selectedAssetData.raw_width ?? selectedAssetData.cpr_width)) <= 70 ? 'Mixed (41-70 pts)' : 'Wider (>70 pts)')
                    : `${selectedAssetData.cpr_type || 'Calculated CPR'} (${fmtWidth(selectedAssetData)} pts)`
                  }
                </span>
              </div>

              <div className="cpr-kpi-box">
                <span className="kpi-label">CPR Width %</span>
                <span className="kpi-value">{fmt2(selectedAssetData.cpr_width_pct)}%</span>
                <span className="kpi-sub">
                  {selectedAssetData.cpr_width_pct <= 0.25 ? 'Narrow (0.01-0.25%)' : selectedAssetData.cpr_width_pct <= 0.50 ? 'Mixed (0.26-0.50%)' : 'Wider (>0.50%)'}
                </span>
              </div>

              <div className="cpr-kpi-box">
                <span className="kpi-label">Central Pivot Range (TC - P - BC)</span>
                <div className="cpr-levels-inline">
                  <span className="level-chip tc">TC: ₹{fmt2(selectedAssetData.tc)}</span>
                  <span className="level-chip pivot">P: ₹{fmt2(selectedAssetData.pivot)}</span>
                  <span className="level-chip bc">BC: ₹{fmt2(selectedAssetData.bc)}</span>
                </div>
                <span className="kpi-sub">Core intraday magnet and value zone</span>
              </div>

              <div className="cpr-kpi-box">
                <div className="kpi-header-with-badge">
                  <span className="kpi-label">Source Candle ({selectedAssetData.source_date || (timingInfo.is_after_4pm ? 'Today' : 'Yesterday')})</span>
                  <span className="candle-source-badge">{timingInfo.is_after_4pm ? 'Today Confirmed' : 'Yesterday Confirmed'}</span>
                </div>
                <div className="cpr-levels-inline">
                  <span className="level-chip">H: ₹{fmt2(selectedAssetData.high)}</span>
                  <span className="level-chip">L: ₹{fmt2(selectedAssetData.low)}</span>
                  <span className="level-chip">C: ₹{fmt2(selectedAssetData.close)}</span>
                </div>
                <span className="kpi-sub">
                  {timingInfo.is_after_4pm 
                    ? `Confirmed session candle for Next-Day CPR (${selectedAssetData.applicable_date || timingInfo.applicable_date})`
                    : `Yesterday's confirmed session for Today's CPR (${selectedAssetData.applicable_date || timingInfo.applicable_date})`}
                </span>
              </div>
            </div>

            {/* Trading Strategy Playbook */}
            <div className={`cpr-playbook-card ${selectedAssetData.sentiment}`}>
              <div className="playbook-header">
                <div className="playbook-title-row">
                  <Compass size={18} className="compass-icon" />
                  <h3>Strategy Playbook: {selectedAssetData.strategy}</h3>
                </div>
                <button
                  className="open-chart-action-btn"
                  onClick={() => onSelectChart({
                    symbol: selectedAssetData.tv_symbol || `BSE:${selectedAssetData.symbol}`,
                    name: selectedAssetData.name,
                    price: selectedAssetData.price,
                    change: selectedAssetData.change,
                    isPositive: selectedAssetData.isPositive
                  })}
                >
                  <BarChart2 size={14} />
                  <span>View Live Chart</span>
                </button>
              </div>

              <p className="playbook-desc">{selectedAssetData.playbook}</p>

              <div className="playbook-action-tips">
                <div className="tip-item">
                  <strong>Expected Action:</strong> 
                  <span>{selectedAssetData.market_nature}</span>
                </div>
                <div className="tip-item">
                  <strong>Execution Rule:</strong>
                  <span>
                    {selectedAssetData.sentiment === 'trending' 
                      ? 'Trade breakouts in the direction of the opening 15-minute candle or enter pullback retests at TC/Pivot.'
                      : selectedAssetData.sentiment === 'reversal'
                      ? 'Watch for V-bottom turnaround at S1 or U-turn rejection at R1/TC. Avoid chasing early spikes.'
                      : 'Sideways / consolidation day. Buy near S1 support, sell near R1 resistance. Fade all breakout attempts.'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Visual Price Ladder Gauge */}
          <div className="cpr-ladder-card">
            <div className="ladder-header">
              <h3 className="ladder-title">Vertical Price Ladder & Key Levels</h3>
              <span className="ladder-subtitle">
                {timingInfo.is_after_4pm 
                  ? `Next Trading Session Matrix (${selectedAssetData.applicable_date || timingInfo.applicable_date})` 
                  : `Today's Trading Session Matrix (${selectedAssetData.applicable_date || timingInfo.applicable_date})`}
              </span>
            </div>

            <div className="ladder-stack">
              {/* R4 */}
              <div className="ladder-row resistance">
                <span className="ladder-tag">R4 Resistance</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.r4)}</span>
              </div>

              {/* R3 */}
              <div className="ladder-row resistance">
                <span className="ladder-tag">R3 Resistance</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.r3)}</span>
              </div>

              {/* R2 */}
              <div className="ladder-row resistance">
                <span className="ladder-tag">R2 Resistance</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.r2)}</span>
              </div>

              {/* R1 */}
              <div className="ladder-row resistance">
                <span className="ladder-tag">R1 Resistance</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.r1)}</span>
              </div>

              {/* CPR ZONE (TC, PIVOT, BC) */}
              <div className="ladder-cpr-zone">
                <div className="cpr-zone-badge">
                  <span>CENTRAL PIVOT RANGE (CPR) • {selectedAssetData.cpr_type} ({fmtWidth(selectedAssetData)} pts)</span>
                </div>

                <div className="cpr-zone-row tc">
                  <span className="cpr-level-name">TC (Top Central)</span>
                  <span className="cpr-level-val">₹{fmt2(selectedAssetData.tc)}</span>
                </div>

                <div className="cpr-zone-row pivot">
                  <span className="cpr-level-name">Pivot (Central)</span>
                  <span className="cpr-level-val">₹{fmt2(selectedAssetData.pivot)}</span>
                </div>

                <div className="cpr-zone-row bc">
                  <span className="cpr-level-name">BC (Bottom Central)</span>
                  <span className="cpr-level-val">₹{fmt2(selectedAssetData.bc)}</span>
                </div>
              </div>

              {/* S1 */}
              <div className="ladder-row support">
                <span className="ladder-tag">S1 Support</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.s1)}</span>
              </div>

              {/* S2 */}
              <div className="ladder-row support">
                <span className="ladder-tag">S2 Support</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.s2)}</span>
              </div>

              {/* S3 */}
              <div className="ladder-row support">
                <span className="ladder-tag">S3 Support</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.s3)}</span>
              </div>

              {/* S4 */}
              <div className="ladder-row support">
                <span className="ladder-tag">S4 Support</span>
                <span className="ladder-price">₹{fmt2(selectedAssetData.levels?.s4)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 4. CPR CALCULATOR SIMULATOR */}
      <div className="cpr-calculator-card">
        <div className="calc-header-row">
          <div className="calc-title-group">
            <Calculator size={18} className="calc-icon" />
            <div>
              <h2 className="calc-h2">{timingInfo.is_after_4pm ? "Next-Day CPR Calculator Simulator" : "CPR Calculator Simulator"}</h2>
              <p className="calc-sub">
                Enter High, Low, and Close from {timingInfo.is_after_4pm ? "today's closed session to simulate Next-Day CPR" : "yesterday's session to simulate Today's CPR width"} and trading strategy.
              </p>
            </div>
          </div>

          <div className="calc-mode-indicator-badge">
            <Sparkles size={14} className="sparkle-icon" />
            <span>Rounded Value Rule: 40.6 → 41 = Mixed CPR</span>
          </div>
        </div>

        <div className="calc-inputs-grid">
          <div className="calc-input-group">
            <label>{timingInfo.is_after_4pm ? "Today High (H)" : "Yesterday High (H)"}</label>
            <input 
              type="number" 
              step="0.05"
              value={calcHigh} 
              onChange={(e) => setCalcHigh(e.target.value)}
              placeholder="e.g. 22829.75"
            />
          </div>

          <div className="calc-input-group">
            <label>{timingInfo.is_after_4pm ? "Today Low (L)" : "Yesterday Low (L)"}</label>
            <input 
              type="number" 
              step="0.05"
              value={calcLow} 
              onChange={(e) => setCalcLow(e.target.value)}
              placeholder="e.g. 22636.85"
            />
          </div>

          <div className="calc-input-group">
            <label>{timingInfo.is_after_4pm ? "Today Close (C)" : "Yesterday Close (C)"}</label>
            <input 
              type="number" 
              step="0.05"
              value={calcClose} 
              onChange={(e) => setCalcClose(e.target.value)}
              placeholder="e.g. 22749.75"
            />
          </div>
        </div>

        {simulatedCpr && (
          <div className="calc-results-panel">
            <div className="calc-result-badge-row">
              <span className={`simulated-type-badge ${simulatedCpr.sentiment}`}>
                {simulatedCpr.cprType} • {simulatedCpr.strategy}
              </span>
              <span className="simulated-width-metric">
                CPR Width: <strong>{simulatedCpr.width} pts</strong> (Rounded: <strong>{simulatedCpr.roundedWidth} pts</strong>)
              </span>
            </div>

            <div className="calc-pivots-row">
              <div className="res-stat-chip">
                <span>Top Central (TC):</span>
                <strong>₹{simulatedCpr.tc}</strong>
              </div>
              <div className="res-stat-chip pivot">
                <span>Central Pivot (P):</span>
                <strong>₹{simulatedCpr.pivot}</strong>
              </div>
              <div className="res-stat-chip">
                <span>Bottom Central (BC):</span>
                <strong>₹{simulatedCpr.bc}</strong>
              </div>
              <div className="res-stat-chip">
                <span>Key Range:</span>
                <strong>S1: ₹{simulatedCpr.s1} • R1: ₹{simulatedCpr.r1}</strong>
              </div>
            </div>

            <div className="simulated-playbook-note">
              <Sparkles size={14} className="sparkle-icon" />
              <span>{simulatedCpr.playbook}</span>
            </div>
          </div>
        )}
      </div>

      {/* 🌟 5. MARKET-WIDE CPR SCANNER & STRATEGY TABLE */}
      <div className="cpr-scanner-section">
        <div className="scanner-header-row">
          <div className="scanner-title-group">
            <h2 className="scanner-h2">
              {timingInfo.is_after_4pm 
                ? `Next-Day CPR Market Scanner (${timingInfo.applicable_date})` 
                : `Today's CPR Market Scanner (${timingInfo.applicable_date})`}
            </h2>
            <span className="scanner-count-tag">{filteredAssets.length} assets scanned</span>
            <span className="scanner-mode-tag">
              {timingInfo.is_after_4pm ? '🌙 Post-Market Calculation' : '☀️ Active Session (From Yesterday\'s Candle)'}
            </span>
          </div>

          <div className="scanner-controls-right">
            {/* Filter Pills */}
            <div className="scanner-filter-pills">
              {['All', 'Narrow CPR', 'Mixed CPR', 'Wider CPR'].map((f) => (
                <button
                  key={f}
                  className={`scanner-filter-btn ${activeFilter === f ? 'active' : ''}`}
                  onClick={() => setActiveFilter(f)}
                >
                  {f === 'Narrow CPR' ? 'Narrow CPR (Trending)' : f === 'Mixed CPR' ? 'Mixed CPR (Reversals)' : f === 'Wider CPR' ? 'Wider CPR (Rangebound)' : 'All Setups'}
                </button>
              ))}
            </div>

            {/* In-table search */}
            <div className="scanner-search-box">
              <Search size={13} className="search-icon" />
              <input
                type="text"
                placeholder="Filter symbols..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="scanner-search-input"
              />
            </div>
          </div>
        </div>

        {/* CPR Scanner Table */}
        <div className="cpr-table-container">
          <table className="cpr-table">
            <thead>
              <tr>
                <th className="th-asset">Symbol / Asset</th>
                <th className="th-num">Last Price</th>
                <th className="th-num">{timingInfo.is_after_4pm ? "Today's H / L / C" : "Yesterday's H / L / C"}</th>
                <th className="th-num">BC • Pivot • TC</th>
                <th className="th-num">Width (Pts)</th>
                <th className="th-num">Width %</th>
                <th className="th-type">CPR Type</th>
                <th className="th-strat">Recommended Strategy</th>
                <th className="th-levels">Key Supports</th>
                <th className="th-levels">Key Resistances</th>
                <th className="th-action">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={11} className="empty-cpr-td">
                    <span>No stocks match your filter criteria.</span>
                  </td>
                </tr>
              ) : (
                filteredAssets.map((asset) => {
                  const isNarrow = asset.cpr_type === 'Narrow CPR';
                  const isMixed = asset.cpr_type === 'Mixed CPR';
                  const isWider = asset.cpr_type === 'Wider CPR';

                  return (
                    <tr 
                      key={asset.symbol} 
                      className={`cpr-row ${selectedSymbol === asset.symbol ? 'selected' : ''}`}
                      onClick={() => handleSelectAsset(asset.symbol)}
                    >
                      {/* 1. Symbol & Logo */}
                      <td className="td-asset">
                        <div className="cpr-symbol-cell">
                          <img 
                            src={asset.logo_url || `https://api.dharun.dev/v1/logos/${asset.symbol}`} 
                            alt={asset.symbol} 
                            className="cpr-stock-logo"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                          <div className="cpr-stock-texts">
                            <span className="cpr-ticker">{asset.symbol}</span>
                            <span className="cpr-name">{asset.name}</span>
                          </div>
                        </div>
                      </td>

                      {/* 2. Last Price & Change */}
                      <td className="td-num">
                        <div className="price-cell">
                          <span className="cpr-price">{asset.price}</span>
                          <span className={`cpr-chg ${asset.isPositive ? 'positive' : 'negative'}`}>
                            {asset.change}
                          </span>
                        </div>
                      </td>

                      {/* 3. Day H / L / C */}
                      <td className="td-num">
                        <div className="cpr-sublevels">
                          <span>H: {fmt2(asset.high)}</span>
                          <span>L: {fmt2(asset.low)}</span>
                          <span>C: {fmt2(asset.close)}</span>
                        </div>
                        <span className="cpr-source-date-tag">{asset.source_date || (timingInfo.is_after_4pm ? 'Today' : 'Yesterday')}</span>
                      </td>

                      {/* 4. BC - P - TC */}
                      <td className="td-num">
                        <div className="cpr-sublevels">
                          <span className="level-tc">TC: {fmt2(asset.tc)}</span>
                          <span className="level-p">P: {fmt2(asset.pivot)}</span>
                          <span className="level-bc">BC: {fmt2(asset.bc)}</span>
                        </div>
                      </td>

                      {/* 5. CPR Width Pts */}
                      <td className="td-num">
                        <span className={`width-points-badge ${isNarrow ? 'narrow' : isMixed ? 'mixed' : 'wider'}`}>
                          {fmtWidth(asset)} pts
                        </span>
                      </td>

                      {/* 6. CPR Width % */}
                      <td className="td-num">
                        <span className="width-pct-text">{fmt2(asset.cpr_width_pct)}%</span>
                      </td>

                      {/* 7. CPR Type Badge */}
                      <td className="td-type">
                        <span className={`table-cpr-type-badge ${asset.sentiment}`}>
                          {asset.cpr_type}
                        </span>
                        <span className="table-cpr-date-micro">{asset.applicable_date || timingInfo.applicable_date}</span>
                      </td>

                      {/* 8. Strategy Playbook */}
                      <td className="td-strat">
                        <span className="table-strat-text" title={asset.playbook}>
                          {asset.strategy}
                        </span>
                      </td>

                      {/* 9. Key Supports */}
                      <td className="td-levels">
                        <div className="cpr-sublevels support">
                          <span>S1: ₹{fmt2(asset.levels?.s1)}</span>
                          <span>S2: ₹{fmt2(asset.levels?.s2)}</span>
                        </div>
                      </td>

                      {/* 10. Key Resistances */}
                      <td className="td-levels">
                        <div className="cpr-sublevels resistance">
                          <span>R1: ₹{fmt2(asset.levels?.r1)}</span>
                          <span>R2: ₹{fmt2(asset.levels?.r2)}</span>
                        </div>
                      </td>

                      {/* 11. Chart Button */}
                      <td className="td-action">
                        <button
                          className="table-chart-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectChart({
                              symbol: asset.tv_symbol || `BSE:${asset.symbol}`,
                              name: asset.name,
                              price: asset.price,
                              change: asset.change,
                              isPositive: asset.isPositive
                            });
                          }}
                          title={`Open ${asset.symbol} live chart`}
                        >
                          <BarChart2 size={13} />
                          <span>Chart</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 🌟 6. CPR RULES REFERENCE & LEGEND GUIDE */}
      <div className="cpr-rules-legend-card">
        <div className="legend-header">
          <Activity size={18} className="legend-icon" />
          <h3>CPR Width Classification & Trading Rules (Standard Playbook)</h3>
        </div>

        <div className="rules-grid">
          {/* Rule 1: Narrow CPR */}
          <div className="rule-card narrow">
            <div className="rule-card-header">
              <span className="rule-dot narrow"></span>
              <h4>Narrow CPR</h4>
              <span className="rule-range-tag">1 - 40 pts</span>
            </div>
            <div className="rule-content">
              <p><strong>Expected Market:</strong> Trending Day</p>
              <p><strong>Strategy:</strong> Breakout or Retest Strategy</p>
              <p className="rule-desc">
                High probability of strong directional continuation. Look for Opening Range Breakouts (ORB) above TC or below BC. Enter on pullbacks to the CPR band with tight stop loss.
              </p>
            </div>
          </div>

          {/* Rule 2: Mixed CPR */}
          <div className="rule-card mixed">
            <div className="rule-card-header">
              <span className="rule-dot mixed"></span>
              <h4>Mixed CPR</h4>
              <span className="rule-range-tag">41 - 70 pts</span>
            </div>
            <div className="rule-content">
              <p><strong>Expected Market:</strong> Reversal & Rejection Day</p>
              <p><strong>Strategy:</strong> Reversal & Rejection Strategy</p>
              <p className="rule-desc">
                Two-way market motion. Look for turning points like V-bottom dip buys near S1, U-turn rejections at R1/TC, or double bottom / double top formations.
              </p>
            </div>
          </div>

          {/* Rule 3: Wider CPR */}
          <div className="rule-card wider">
            <div className="rule-card-header">
              <span className="rule-dot wider"></span>
              <h4>Wider CPR</h4>
              <span className="rule-range-tag">Above 70 pts</span>
            </div>
            <div className="rule-content">
              <p><strong>Expected Market:</strong> Rangebound / Sideways Market</p>
              <p><strong>Strategy:</strong> Mean Reversion / Fade Extremes</p>
              <p className="rule-desc">
                The wide central band acts as a thick ceiling and floor. Price tends to chop between S1 and R1. Avoid buying breakouts; sell near R1/R2 and buy near S1/S2.
              </p>
            </div>
          </div>
        </div>

        {/* Decimal Rounding Rule Explanation */}
        <div className="boundary-rule-note">
          <AlertCircle size={15} className="alert-icon" />
          <span>
            <strong>Asset Classification Rule:</strong> For <strong>NIFTY 50</strong>, classification strictly follows point boundaries: <strong>1 - 40 pts</strong> (Narrow CPR), <strong>41 - 70 pts</strong> (Mixed CPR), and <strong>&gt;70 pts</strong> (Wider CPR). For all other stocks and indices, CPR width is rounded to integer points and classified via CPR width percentage (≤0.25% Narrow, 0.26% - 0.50% Mixed, &gt;0.50% Wider).
          </span>
        </div>
      </div>
    </div>
  );
}
