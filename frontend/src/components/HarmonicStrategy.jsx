import React, { useState, useEffect, useMemo } from 'react';
import { 
  TrendingUp, TrendingDown, Activity, Compass, 
  Search, BarChart2, CheckCircle2, AlertCircle, Info, 
  ArrowUpRight, ArrowDownRight, Sparkles, RefreshCw,
  Clock, ShieldCheck, Target, ChevronRight, Layers,
  ExternalLink, Eye, Flame, Check, X, Award
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import './HarmonicStrategy.css';

export default function HarmonicStrategy({ theme, onSelectChart }) {
  // 1. Data States from Live Backend Engine
  const [xabcdPatterns, setXabcdPatterns] = useState([]);
  const [halfbatPatterns, setHalfbatPatterns] = useState([]);
  const [summaryData, setSummaryData] = useState({
    total_xabcd: 0,
    total_halfbat: 0,
    active_przs: 0,
    stocks_halfbat: 0,
    indices_halfbat: 0
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [marketStatus, setMarketStatus] = useState({ is_open: true, status_text: 'LIVE (NSE)' });

  // 2. Navigation Mode: 'xabcd' (Group 1 & 2) vs 'halfbat' (Half Bat Only)
  const [activeStrategyTab, setActiveStrategyTab] = useState('xabcd'); // 'xabcd' or 'halfbat'

  // 3. Filters
  const [assetFilter, setAssetFilter] = useState('all'); // 'all', 'indices', 'stocks'
  const [timeframeFilter, setTimeframeFilter] = useState('all'); // 'all', '1W', '1D', '4H'
  const [directionFilter, setDirectionFilter] = useState('all'); // 'all', 'Bullish', 'Bearish'
  const [groupFilter, setGroupFilter] = useState('all'); // 'all', 'group1', 'group2'
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('cards'); // 'cards' or 'table'

  // Selected item for deep inspection
  const [selectedItem, setSelectedItem] = useState(null);

  // Fetch Live Real Data from Backend Engine
  const fetchHarmonicData = (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    fetch(`${API_BASE_URL}/api/v1/harmonic/`)
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then((data) => {
        if (data) {
          if (data.xabcd_patterns) setXabcdPatterns(data.xabcd_patterns);
          if (data.halfbat_patterns) setHalfbatPatterns(data.halfbat_patterns);
          if (data.summary) setSummaryData(data.summary);
          if (data.market_status) setMarketStatus(data.market_status);
          setIsScanning(Boolean(data.scanning));

          // Select first item if none selected
          if (!selectedItem) {
            if (activeStrategyTab === 'xabcd' && (data.xabcd_patterns || []).length > 0) {
              setSelectedItem(data.xabcd_patterns[0]);
            } else if (activeStrategyTab === 'halfbat' && (data.halfbat_patterns || []).length > 0) {
              setSelectedItem(data.halfbat_patterns[0]);
            }
          }
        }
        if (!isBackground) setIsLoading(false);
      })
      .catch((err) => {
        console.error("Could not fetch harmonic data:", err);
        if (!isBackground) setIsLoading(false);
      });
  };

  useEffect(() => {
    let active = true;
    let timerId = null;

    const pollHarmonics = (isBackground = false) => {
      if (!isBackground) setIsLoading(true);
      fetch(`${API_BASE_URL}/api/v1/harmonic/`)
        .then((res) => {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          if (data) {
            if (data.xabcd_patterns) setXabcdPatterns(data.xabcd_patterns);
            if (data.halfbat_patterns) setHalfbatPatterns(data.halfbat_patterns);
            if (data.summary) setSummaryData(data.summary);
            if (data.market_status) setMarketStatus(data.market_status);
            setIsScanning(Boolean(data.scanning));
          }
          if (!isBackground) setIsLoading(false);
          const hasData = (data?.xabcd_patterns?.length || 0) + (data?.halfbat_patterns?.length || 0) > 0;
          const nextDelay = !hasData ? 2500 : data?.market_status?.is_open ? 5000 : 20000;
          timerId = setTimeout(() => pollHarmonics(true), nextDelay);
        })
        .catch((err) => {
          console.error("Could not fetch harmonic data:", err);
          if (active) {
            if (!isBackground) setIsLoading(false);
            timerId = setTimeout(() => pollHarmonics(true), 6000);
          }
        });
    };

    pollHarmonics(false);
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  // Update selected item when switching tabs
  useEffect(() => {
    if (activeStrategyTab === 'xabcd' && xabcdPatterns.length > 0) {
      setSelectedItem(xabcdPatterns[0]);
    } else if (activeStrategyTab === 'halfbat' && halfbatPatterns.length > 0) {
      setSelectedItem(halfbatPatterns[0]);
    }
  }, [activeStrategyTab]);

  // Filtered XABCD Patterns (Group 1 & Group 2)
  const filteredXABCD = useMemo(() => {
    return xabcdPatterns.filter((item) => {
      // Asset filter
      if (assetFilter === 'indices' && !item.is_index) return false;
      if (assetFilter === 'stocks' && item.is_index) return false;

      // Timeframe filter
      if (timeframeFilter !== 'all' && item.timeframe !== timeframeFilter) return false;

      // Direction filter
      if (directionFilter !== 'all' && item.direction !== directionFilter) return false;

      // Group filter
      if (groupFilter === 'group1' && !item.group?.includes('Group 1')) return false;
      if (groupFilter === 'group2' && !item.group?.includes('Group 2')) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().replace(/[\s\-_.]/g, '');
        const sym = (item.symbol || '').toLowerCase().replace(/[\s\-_.]/g, '');
        const name = (item.name || '').toLowerCase().replace(/[\s\-_.]/g, '');
        const pat = (item.pattern || '').toLowerCase().replace(/[\s\-_.]/g, '');
        if (!sym.includes(q) && !name.includes(q) && !pat.includes(q)) return false;
      }

      return true;
    });
  }, [xabcdPatterns, assetFilter, timeframeFilter, directionFilter, groupFilter, searchQuery]);

  // Filtered Half Bat Patterns
  const filteredHalfBat = useMemo(() => {
    return halfbatPatterns.filter((item) => {
      // Asset filter
      if (assetFilter === 'indices' && !item.is_index) return false;
      if (assetFilter === 'stocks' && item.is_index) return false;

      // Timeframe filter
      if (timeframeFilter !== 'all' && item.timeframe !== timeframeFilter) return false;

      // Direction filter (Notice: stocks are already Bullish only in halfbat)
      if (directionFilter !== 'all' && item.direction !== directionFilter) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().replace(/[\s\-_.]/g, '');
        const sym = (item.symbol || '').toLowerCase().replace(/[\s\-_.]/g, '');
        const name = (item.name || '').toLowerCase().replace(/[\s\-_.]/g, '');
        if (!sym.includes(q) && !name.includes(q)) return false;
      }

      return true;
    });
  }, [halfbatPatterns, assetFilter, timeframeFilter, directionFilter, searchQuery]);

  return (
    <div className="harmonic-page-container">
      {/* 🌟 1. HERO HEADER */}
      <div className="harmonic-header-card">
        <div className="harmonic-header-left">
          <div className="harmonic-title-row">
            <div className="harmonic-title-icon-badge">
              <Compass size={26} />
            </div>
            <div>
              <div className="harmonic-h1-row">
                <h1 className="harmonic-h1">Harmonic Strategy Engine</h1>
                <span className="harmonic-live-pill">
                  <Sparkles size={12} />
                  <span>Real Candle Fibonacci Scanner</span>
                </span>
              </div>
              <p className="harmonic-subtitle">
                Geometric reversal trading engine with exact Potential Reversal Zones (PRZ), cascading targets on closed candle invalidations, and Half Bat 0.58 - 0.68 retracement validation.
              </p>
            </div>
          </div>
        </div>

        <div className="harmonic-header-right">
          <span className={`harmonic-status-badge ${marketStatus.is_open ? 'live' : 'closed'}`}>
            <span className="harmonic-status-pulse"></span>
            {marketStatus.status_text || 'LIVE (NSE)'}
          </span>

          <button 
            className="harmonic-refresh-btn" 
            onClick={() => fetchHarmonicData(false)} 
            title="Refresh real-time harmonic scanner"
          >
            <RefreshCw size={14} className={isLoading ? 'spinning' : ''} />
          </button>
        </div>
      </div>

      {/* 🌟 2. TOP METRIC SUMMARY CARDS */}
      <div className="harmonic-stat-strip">
        <div className="harmonic-stat-card">
          <span className="h-stat-label">Active PRZ Reversal Zones</span>
          <div className="h-stat-val purple">
            {summaryData.active_przs || 0}
            <span className="h-stat-unit">Zones</span>
          </div>
          <span className="h-stat-desc">Inside or within 1.5% of PRZ</span>
        </div>

        <div className="harmonic-stat-card">
          <span className="h-stat-label">Normal Patterns (Group 1 & 2)</span>
          <div className="h-stat-val cyan">
            {summaryData.total_xabcd || 0}
            <span className="h-stat-unit">Setups</span>
          </div>
          <span className="h-stat-desc">Bat, Butterfly, Crab, Shark, Cypher</span>
        </div>

        <div className="harmonic-stat-card">
          <span className="h-stat-label">Half Bat Setups (0.58 - 0.68)</span>
          <div className="h-stat-val gold">
            {summaryData.total_halfbat || 0}
            <span className="h-stat-unit">Setups</span>
          </div>
          <span className="h-stat-desc">1W Priority • 0.382 Break Validated</span>
        </div>

        <div className="harmonic-stat-card">
          <span className="h-stat-label">Stock vs Index Half Bats</span>
          <div className="h-stat-val teal">
            {summaryData.stocks_halfbat || 0} / {summaryData.indices_halfbat || 0}
          </div>
          <span className="h-stat-desc">Stocks (Bullish Longs) / Indices (Both)</span>
        </div>
      </div>

      {/* 🌟 3. STRATEGY SEPARATION TABS (Group 1 & 2 vs Half Bat) */}
      <div className="harmonic-nav-tabs-bar">
        <div className="harmonic-main-mode-tabs">
          <button
            className={`harmonic-mode-tab ${activeStrategyTab === 'xabcd' ? 'active' : ''}`}
            onClick={() => setActiveStrategyTab('xabcd')}
          >
            <Layers size={17} />
            <div className="mode-tab-text">
              <span className="mode-tab-title">Normal Patterns (Group 1 & 2)</span>
              <span className="mode-tab-sub">Group 1 (3 Lines) & Group 2 (2 Lines) • Cascading Targets</span>
            </div>
            <span className="mode-tab-counter">{filteredXABCD.length}</span>
          </button>

          <button
            className={`harmonic-mode-tab ${activeStrategyTab === 'halfbat' ? 'active' : ''}`}
            onClick={() => setActiveStrategyTab('halfbat')}
          >
            <Flame size={17} />
            <div className="mode-tab-text">
              <span className="mode-tab-title">Half Bat Setups</span>
              <span className="mode-tab-sub">Strict 0.58 - 0.68 PRZ • 0.382 Broken Validation • 1W Priority</span>
            </div>
            <span className="mode-tab-counter">{filteredHalfBat.length}</span>
          </button>
        </div>
      </div>

      {/* 🌟 4. FILTER CONTROLS BAR */}
      <div className="harmonic-filter-bar">
        {/* Asset Scope Filter */}
        <div className="filter-group">
          <span className="filter-label">Asset:</span>
          <div className="filter-pill-set">
            <button 
              className={`filter-pill ${assetFilter === 'all' ? 'active' : ''}`}
              onClick={() => setAssetFilter('all')}
            >
              All Assets
            </button>
            <button 
              className={`filter-pill ${assetFilter === 'indices' ? 'active' : ''}`}
              onClick={() => setAssetFilter('indices')}
            >
              Indices Only
            </button>
            <button 
              className={`filter-pill ${assetFilter === 'stocks' ? 'active' : ''}`}
              onClick={() => setAssetFilter('stocks')}
            >
              Stocks Only
            </button>
          </div>
        </div>

        {/* Timeframe Filter */}
        <div className="filter-group">
          <span className="filter-label">Timeframe:</span>
          <div className="filter-pill-set">
            <button 
              className={`filter-pill ${timeframeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setTimeframeFilter('all')}
            >
              All
            </button>
            <button 
              className={`filter-pill tf-priority ${timeframeFilter === '1W' ? 'active' : ''}`}
              onClick={() => setTimeframeFilter('1W')}
            >
              ★ 1W (Priority)
            </button>
            <button 
              className={`filter-pill ${timeframeFilter === '1D' ? 'active' : ''}`}
              onClick={() => setTimeframeFilter('1D')}
            >
              1D Daily
            </button>
            <button 
              className={`filter-pill ${timeframeFilter === '4H' ? 'active' : ''}`}
              onClick={() => setTimeframeFilter('4H')}
            >
              4H Intraday
            </button>
          </div>
        </div>

        {/* Direction Filter */}
        <div className="filter-group">
          <span className="filter-label">Direction:</span>
          <div className="filter-pill-set">
            <button 
              className={`filter-pill ${directionFilter === 'all' ? 'active' : ''}`}
              onClick={() => setDirectionFilter('all')}
            >
              All
            </button>
            <button 
              className={`filter-pill bull ${directionFilter === 'Bullish' ? 'active' : ''}`}
              onClick={() => setDirectionFilter('Bullish')}
            >
              Bullish (M)
            </button>
            <button 
              className={`filter-pill bear ${directionFilter === 'Bearish' ? 'active' : ''}`}
              onClick={() => setDirectionFilter('Bearish')}
            >
              Bearish (W)
            </button>
          </div>
        </div>

        {/* Group Filter (Only for XABCD) */}
        {activeStrategyTab === 'xabcd' && (
          <div className="filter-group">
            <span className="filter-label">Group:</span>
            <div className="filter-pill-set">
              <button 
                className={`filter-pill ${groupFilter === 'all' ? 'active' : ''}`}
                onClick={() => setGroupFilter('all')}
              >
                All
              </button>
              <button 
                className={`filter-pill ${groupFilter === 'group1' ? 'active' : ''}`}
                onClick={() => setGroupFilter('group1')}
              >
                Group 1 (AC &lt; 1.0)
              </button>
              <button 
                className={`filter-pill ${groupFilter === 'group2' ? 'active' : ''}`}
                onClick={() => setGroupFilter('group2')}
              >
                Group 2 (AC &gt; 1.0)
              </button>
            </div>
          </div>
        )}

        {/* Search Input */}
        <div className="harmonic-search-wrapper">
          <Search size={14} className="h-search-icon" />
          <input 
            type="text"
            placeholder="Search symbol (e.g. NIFTY, ASTERDM, RELIANCE)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="harmonic-search-field"
          />
          {searchQuery && (
            <button className="h-clear-btn" onClick={() => setSearchQuery('')}>✕</button>
          )}
        </div>

        {/* View mode toggle */}
        <div className="view-mode-toggle">
          <button 
            className={`view-mode-btn ${viewMode === 'cards' ? 'active' : ''}`}
            onClick={() => setViewMode('cards')}
            title="Card View"
          >
            Grid
          </button>
          <button 
            className={`view-mode-btn ${viewMode === 'table' ? 'active' : ''}`}
            onClick={() => setViewMode('table')}
            title="Table View"
          >
            Table
          </button>
        </div>
      </div>

      {/* 🌟 5A. VIEW 1: NORMAL HARMONIC PATTERNS (GROUP 1 & GROUP 2) */}
      {activeStrategyTab === 'xabcd' && (
        <div className="harmonic-content-container">
          {(isLoading || isScanning) && xabcdPatterns.length === 0 ? (
            <div className="harmonic-empty-state">
              <RefreshCw size={40} className="empty-icon spinning" />
              <h3>Scanning Live Market Candles for Harmonic Patterns...</h3>
              <p>Running Scott Carney Group 1 &amp; Group 2 detection across NIFTY 50 and leading stocks.</p>
            </div>
          ) : filteredXABCD.length === 0 ? (
            <div className="harmonic-empty-state">
              <Compass size={40} className="empty-icon" />
              <h3>No Normal Harmonic Patterns Matching Filter</h3>
              <p>Try resetting the timeframe, direction, or asset scope filters.</p>
            </div>
          ) : viewMode === 'cards' ? (
            /* Cards Grid */
            <div className="harmonic-cards-grid">
              {filteredXABCD.map((item, idx) => {
                const isBull = item.direction === 'Bullish';
                const isGroup1 = item.group?.includes('Group 1');
                const isInsidePrz = item.status === 'Inside PRZ';
                const isApproaching = item.status === 'Approaching PRZ';

                return (
                  <div 
                    key={`${item.symbol}-${item.timeframe}-${item.pattern}-${idx}`} 
                    className={`harmonic-pattern-card ${isInsidePrz ? 'in-prz-glow' : ''}`}
                  >
                    {/* Card Header */}
                    <div className="hp-card-header">
                      <div className="hp-asset-info">
                        {item.logo_url && (
                          <img 
                            src={item.logo_url} 
                            alt={item.symbol} 
                            className="hp-logo"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        )}
                        <div>
                          <div className="hp-symbol-row">
                            <span className="hp-symbol">{item.symbol}</span>
                            <span className={`hp-asset-tag ${item.is_index ? 'index' : 'stock'}`}>
                              {item.is_index ? 'INDEX' : 'EQUITY'}
                            </span>
                          </div>
                          <div className="hp-name">{item.name}</div>
                        </div>
                      </div>

                      <div className="hp-badges-col">
                        <span className={`hp-dir-badge ${isBull ? 'bullish' : 'bearish'}`}>
                          {isBull ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                          <span>{item.direction} ({item.structure_shape || (isBull ? 'M' : 'W')})</span>
                        </span>
                        <span className={`hp-tf-badge ${item.timeframe === '1W' ? 'priority' : ''}`}>
                          {item.timeframe} {item.timeframe === '1W' && '★'}
                        </span>
                      </div>
                    </div>

                    {/* Pattern & Group Subheader */}
                    <div className="hp-pattern-banner">
                      <div className="hp-pat-title">
                        <span className="hp-pat-name">{item.pattern} Pattern</span>
                        <span className={`hp-group-pill ${isGroup1 ? 'g1' : 'g2'}`}>
                          {isGroup1 ? 'Group 1 (AC < 1.0)' : 'Group 2 (AC > 1.0)'}
                        </span>
                      </div>
                      <span className={`hp-status-tag ${isInsidePrz ? 'inside' : isApproaching ? 'approaching' : 'bounced'}`}>
                        {isInsidePrz && <span className="pulse-dot"></span>}
                        {item.status}
                      </span>
                    </div>

                    {/* Coordinates & Ratios */}
                    <div className="hp-metrics-grid">
                      <div className="hp-metric-box">
                        <span className="hp-metric-label">XB Ratio</span>
                        <span className="hp-metric-val">{item.ratios?.xb || '-'}</span>
                        <span className="hp-metric-sub">XB Leg</span>
                      </div>
                      <div className="hp-metric-box">
                        <span className="hp-metric-label">AC Ratio</span>
                        <span className="hp-metric-val">{item.ratios?.ac || '-'}</span>
                        <span className="hp-metric-sub">{isGroup1 ? '< 1.0' : '> 1.0 Breach'}</span>
                      </div>
                      <div className="hp-metric-box highlight">
                        <span className="hp-metric-label">XD Ratio</span>
                        <span className="hp-metric-val">{item.ratios?.xd || '-'}</span>
                        <span className="hp-metric-sub">D Projection</span>
                      </div>
                      <div className="hp-metric-box">
                        <span className="hp-metric-label">Live Price</span>
                        <span className="hp-metric-val">₹{Number(item.current_price).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                        <span className={`hp-metric-sub ${item.isPositive ? 'pos' : 'neg'}`}>{item.change}</span>
                      </div>
                    </div>

                    {/* PRZ Lines (3 Lines for Group 1, 2 Lines for Group 2) */}
                    <div className="hp-prz-block">
                      <div className="hp-prz-header">
                        <span className="hp-prz-title">
                          Potential Reversal Zone ({isGroup1 ? '3 Lines' : '2 Lines'})
                        </span>
                        <span className="hp-prz-span">
                          ₹{Number(item.prz_low).toLocaleString('en-IN', { maximumFractionDigits: 2 })} — ₹{Number(item.prz_high).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="hp-prz-lines-list">
                        {(item.prz_lines || []).map((line, lidx) => (
                          <div key={lidx} className="hp-prz-line-row">
                            <span className="line-num-badge">Line {lidx + 1}</span>
                            <span className="line-label">{line.label}</span>
                            <span className="line-price">₹{Number(line.price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Cascading Target Progression */}
                    {item.target_progression && item.target_progression.length > 0 && (
                      <div className="hp-progression-block">
                        <span className="hp-prog-label">Cascading Extension Roll:</span>
                        <div className="hp-prog-pills">
                          {item.target_progression.map((prog, pidx) => (
                            <span 
                              key={pidx} 
                              className={`hp-prog-pill ${prog.failed ? 'failed' : prog.pattern === item.pattern ? 'active' : 'upcoming'}`}
                              title={prog.failed ? "Zone failed: closed candle breached PRZ" : `D target: ₹${prog.d_point}`}
                            >
                              {prog.pattern} ({prog.xd})
                              {prog.failed && <span className="failed-x">✕</span>}
                              {prog.pattern === item.pattern && !prog.failed && <span className="active-chk">✓</span>}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="hp-card-actions">
                      <button 
                        className="hp-chart-action-btn"
                        onClick={() => onSelectChart && onSelectChart({
                          symbol: item.tv_symbol || (item.is_index ? `NSE:${item.symbol}` : `BSE:${item.symbol}`),
                          name: item.name,
                          price: `₹${Number(item.current_price).toFixed(2)}`,
                          change: item.change,
                          isPositive: item.isPositive
                        })}
                      >
                        <BarChart2 size={14} />
                        <span>Open Live Chart</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Table View */
            <div className="harmonic-table-wrap">
              <table className="harmonic-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Pattern & Group</th>
                    <th>TF</th>
                    <th>Dir</th>
                    <th>XB Ratio</th>
                    <th>AC Ratio</th>
                    <th>XD Ratio</th>
                    <th>PRZ Zone (₹Low - ₹High)</th>
                    <th>PRZ Lines</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredXABCD.map((item, idx) => (
                    <tr key={`${item.symbol}-${idx}`}>
                      <td>
                        <div className="h-tbl-asset">
                          <strong>{item.symbol}</strong>
                          <span className="h-tbl-name">{item.name}</span>
                        </div>
                      </td>
                      <td>
                        <div className="h-tbl-pattern">
                          <span className="pat-nm">{item.pattern}</span>
                          <span className="grp-nm">{item.group?.includes('Group 1') ? 'Group 1' : 'Group 2'}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`h-tbl-tf ${item.timeframe === '1W' ? 'priority' : ''}`}>
                          {item.timeframe}
                        </span>
                      </td>
                      <td>
                        <span className={`h-tbl-dir ${item.direction?.toLowerCase()}`}>
                          {item.direction}
                        </span>
                      </td>
                      <td>{item.ratios?.xb || '-'}</td>
                      <td>{item.ratios?.ac || '-'}</td>
                      <td>{item.ratios?.xd || '-'}</td>
                      <td>
                        <span className="h-tbl-prz">
                          ₹{Number(item.prz_low).toFixed(1)} - ₹{Number(item.prz_high).toFixed(1)}
                        </span>
                      </td>
                      <td>
                        <span className="h-tbl-lines-cnt">{item.prz_lines?.length || 0} Lines</span>
                      </td>
                      <td>
                        <span className={`h-tbl-status ${item.status?.toLowerCase().replace(/\s+/g, '-')}`}>
                          {item.status}
                        </span>
                      </td>
                      <td>
                        <button 
                          className="h-tbl-btn"
                          onClick={() => onSelectChart && onSelectChart({
                            symbol: item.tv_symbol || `BSE:${item.symbol}`,
                            name: item.name,
                            price: `₹${Number(item.current_price).toFixed(2)}`,
                            change: item.change,
                            isPositive: item.isPositive
                          })}
                        >
                          <BarChart2 size={13} />
                          <span>Chart</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 🌟 5B. VIEW 2: HALF BAT SETUPS (0.58 - 0.68 PRZ STRICT) */}
      {activeStrategyTab === 'halfbat' && (
        <div className="harmonic-content-container">
          {(isLoading || isScanning) && halfbatPatterns.length === 0 ? (
            <div className="harmonic-empty-state">
              <RefreshCw size={40} className="empty-icon spinning" />
              <h3>Scanning Weekly &amp; Daily Charts for Half Bat Setups...</h3>
              <p>Analyzing continuous trend impulses and 0.58 - 0.68 PRZ zones.</p>
            </div>
          ) : filteredHalfBat.length === 0 ? (
            <div className="harmonic-empty-state">
              <Flame size={40} className="empty-icon" />
              <h3>No Half Bat Setups Matching Filter</h3>
              <p>Check Weekly (1W) timeframe or switch between Indices and Stocks.</p>
            </div>
          ) : viewMode === 'cards' ? (
            /* Cards Grid */
            <div className="harmonic-cards-grid">
              {filteredHalfBat.map((item, idx) => {
                const isBull = item.direction === 'Bullish';
                const isInsidePrz = item.status === 'Inside PRZ';
                const isApproaching = item.status === 'Approaching PRZ';

                return (
                  <div 
                    key={`${item.symbol}-${item.timeframe}-${idx}`} 
                    className={`harmonic-pattern-card halfbat-card ${isInsidePrz ? 'in-prz-glow' : ''}`}
                  >
                    {/* Header */}
                    <div className="hp-card-header">
                      <div className="hp-asset-info">
                        {item.logo_url && (
                          <img 
                            src={item.logo_url} 
                            alt={item.symbol} 
                            className="hp-logo"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        )}
                        <div>
                          <div className="hp-symbol-row">
                            <span className="hp-symbol">{item.symbol}</span>
                            <span className={`hp-asset-tag ${item.is_index ? 'index' : 'stock'}`}>
                              {item.is_index ? 'INDEX' : 'EQUITY'}
                            </span>
                          </div>
                          <div className="hp-name">{item.name}</div>
                        </div>
                      </div>

                      <div className="hp-badges-col">
                        <span className={`hp-dir-badge ${isBull ? 'bullish' : 'bearish'}`}>
                          {isBull ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                          <span>{item.direction}</span>
                        </span>
                        <span className={`hp-tf-badge ${item.timeframe === '1W' ? 'priority' : ''}`}>
                          {item.timeframe} {item.timeframe === '1W' && '★ (Priority 1)'}
                        </span>
                      </div>
                    </div>

                    {/* Half Bat Status Banner */}
                    <div className="hb-status-banner">
                      <div className="hb-val-pill">
                        <Check size={14} className="chk-icon" />
                        <span>0.382 Broken at ₹{Number(item.trigger_0382).toFixed(2)}</span>
                      </div>
                      <span className={`hp-status-tag ${isInsidePrz ? 'inside' : isApproaching ? 'approaching' : 'bounced'}`}>
                        {isInsidePrz && <span className="pulse-dot"></span>}
                        {item.status}
                      </span>
                    </div>

                    {/* Trend Impulse Coordinates */}
                    <div className="hb-impulse-box">
                      <div className="hb-impulse-header">
                        <span className="hb-imp-title">Continuous Trend Impulse Leg:</span>
                        <span className="hb-imp-range">
                          ₹{Number(item.trend_start).toLocaleString('en-IN', { maximumFractionDigits: 2 })} → ₹{Number(item.trend_peak).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="hb-impulse-sub">
                        <span>Current Price: <strong>₹{Number(item.current_price).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong></span>
                        <span className={item.isPositive ? 'pos' : 'neg'}>{item.change}</span>
                      </div>
                    </div>

                    {/* PRZ Zone (Strictly 0.58 - 0.68) */}
                    <div className="hp-prz-block hb-prz-block">
                      <div className="hp-prz-header">
                        <span className="hp-prz-title">
                          Strict PRZ Reversal Zone (0.58 — 0.68)
                        </span>
                        <span className="hp-prz-span hb-span">
                          ₹{Number(item.prz_low).toLocaleString('en-IN', { maximumFractionDigits: 2 })} — ₹{Number(item.prz_high).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="hp-prz-lines-list">
                        {(item.prz_lines || []).map((line, lidx) => (
                          <div key={lidx} className="hp-prz-line-row">
                            <span className="line-num-badge hb">Line {lidx + 1}</span>
                            <span className="line-label">{line.label}</span>
                            <span className="line-price">₹{Number(line.price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Targets & Invalidation */}
                    {item.targets && (
                      <div className="hb-targets-grid">
                        <div className="hb-target-chip sl">
                          <span className="tgt-lbl">Stop Loss (Below 0.68)</span>
                          <span className="tgt-val">₹{Number(item.targets.stop_loss).toFixed(2)}</span>
                        </div>
                        <div className="hb-target-chip t1">
                          <span className="tgt-lbl">Target 1 (0.382)</span>
                          <span className="tgt-val">₹{Number(item.targets.target_1).toFixed(2)}</span>
                        </div>
                        <div className="hb-target-chip t2">
                          <span className="tgt-lbl">Target 2 (Peak)</span>
                          <span className="tgt-val">₹{Number(item.targets.target_2).toFixed(2)}</span>
                        </div>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="hp-card-actions">
                      <button 
                        className="hp-chart-action-btn hb"
                        onClick={() => onSelectChart && onSelectChart({
                          symbol: item.tv_symbol || (item.is_index ? `NSE:${item.symbol}` : `BSE:${item.symbol}`),
                          name: item.name,
                          price: `₹${Number(item.current_price).toFixed(2)}`,
                          change: item.change,
                          isPositive: item.isPositive
                        })}
                      >
                        <BarChart2 size={14} />
                        <span>Open Live Chart</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Table View */
            <div className="harmonic-table-wrap">
              <table className="harmonic-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>TF</th>
                    <th>Dir</th>
                    <th>Trend Impulse (Start → Peak)</th>
                    <th>0.382 Broken</th>
                    <th>0.58 PRZ Line</th>
                    <th>0.68 PRZ Line</th>
                    <th>PRZ Zone</th>
                    <th>Live Price</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHalfBat.map((item, idx) => (
                    <tr key={`${item.symbol}-${idx}`}>
                      <td>
                        <div className="h-tbl-asset">
                          <strong>{item.symbol}</strong>
                          <span className="h-tbl-name">{item.name}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`h-tbl-tf ${item.timeframe === '1W' ? 'priority' : ''}`}>
                          {item.timeframe} {item.timeframe === '1W' && '★'}
                        </span>
                      </td>
                      <td>
                        <span className={`h-tbl-dir ${item.direction?.toLowerCase()}`}>
                          {item.direction}
                        </span>
                      </td>
                      <td>₹{Number(item.trend_start).toFixed(1)} → ₹{Number(item.trend_peak).toFixed(1)}</td>
                      <td>
                        <span className="hb-broken-chk">✓ ₹{Number(item.trigger_0382).toFixed(1)}</span>
                      </td>
                      <td>₹{Number(item.prz_lines?.[0]?.price || 0).toFixed(1)}</td>
                      <td>₹{Number(item.prz_lines?.[1]?.price || 0).toFixed(1)}</td>
                      <td>
                        <span className="h-tbl-prz hb">
                          ₹{Number(item.prz_low).toFixed(1)} - ₹{Number(item.prz_high).toFixed(1)}
                        </span>
                      </td>
                      <td>
                        <strong>₹{Number(item.current_price).toFixed(2)}</strong>
                      </td>
                      <td>
                        <span className={`h-tbl-status ${item.status?.toLowerCase().replace(/\s+/g, '-')}`}>
                          {item.status}
                        </span>
                      </td>
                      <td>
                        <button 
                          className="h-tbl-btn"
                          onClick={() => onSelectChart && onSelectChart({
                            symbol: item.tv_symbol || `BSE:${item.symbol}`,
                            name: item.name,
                            price: `₹${Number(item.current_price).toFixed(2)}`,
                            change: item.change,
                            isPositive: item.isPositive
                          })}
                        >
                          <BarChart2 size={13} />
                          <span>Chart</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
