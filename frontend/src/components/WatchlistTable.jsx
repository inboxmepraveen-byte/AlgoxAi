import React, { useState, useRef, useEffect, useMemo } from 'react';
import { BarChart2, Zap, Layers, Sparkles, TrendingUp, TrendingDown, Flame, Compass } from 'lucide-react';
import './WatchlistTable.css';

export default function WatchlistTable({ 
  liveWatchlist = [], 
  harmonicSetups = [], 
  onSelectChart, 
  onAddAlgo, 
  addedAlgoSymbols = [] 
}) {
  // Strategy Tab: 'cpr' (Narrow CPR), 'harmonic' (Group 1 & 2), 'halfbat' (Half Bat Only), 'all' (All Setups)
  const [activeStrategyTab, setActiveStrategyTab] = useState('cpr');
  const [selectedFilter, setSelectedFilter] = useState('All'); // 'All', 'Indices Only', 'Equities Only'
  const [priceFlashMap, setPriceFlashMap] = useState({});
  const prevPricesRef = useRef({});

  // Separate Harmonic setups into Group 1 & 2 and Half Bat
  const { xabcdList, halfbatList } = useMemo(() => {
    const list = Array.isArray(harmonicSetups) ? harmonicSetups : [];
    // Ensure indices ONLY include NIFTY 50
    const validHarmonics = list.filter((item) => {
      if (item.is_index && item.symbol !== 'NIFTY 50') return false;
      // Rule: No halfbat on weekly Nifty
      if (item.category === 'halfbat' && item.symbol === 'NIFTY 50' && item.timeframe === '1W') return false;
      return true;
    });

    const xabcd = validHarmonics.filter((item) => item.category !== 'halfbat');
    const halfbat = validHarmonics.filter((item) => item.category === 'halfbat');
    return { xabcdList: xabcd, halfbatList: halfbat };
  }, [harmonicSetups]);

  // Determine current active item pool
  const currentPool = useMemo(() => {
    if (activeStrategyTab === 'cpr') {
      return (Array.isArray(liveWatchlist) ? liveWatchlist : []).map((item) => ({
        ...item,
        setupType: 'cpr',
        displaySymbol: item.company || item.symbol
      }));
    }

    if (activeStrategyTab === 'harmonic') {
      return xabcdList.map((item) => ({
        ...item,
        setupType: 'harmonic',
        company: item.symbol,
        displaySymbol: item.symbol
      }));
    }

    if (activeStrategyTab === 'halfbat') {
      return halfbatList.map((item) => ({
        ...item,
        setupType: 'halfbat',
        company: item.symbol,
        displaySymbol: item.symbol
      }));
    }

    // 'all' Combined
    const cprMapped = (Array.isArray(liveWatchlist) ? liveWatchlist : []).map((item) => ({
      ...item,
      setupType: 'cpr',
      displaySymbol: item.company || item.symbol
    }));
    const harmMapped = xabcdList.map((item) => ({
      ...item,
      setupType: 'harmonic',
      company: item.symbol,
      displaySymbol: item.symbol
    }));
    const hbMapped = halfbatList.map((item) => ({
      ...item,
      setupType: 'halfbat',
      company: item.symbol,
      displaySymbol: item.symbol
    }));
    return [...cprMapped, ...harmMapped, ...hbMapped];
  }, [activeStrategyTab, liveWatchlist, xabcdList, halfbatList]);

  // Flash ticking effect
  useEffect(() => {
    if (!currentPool || currentPool.length === 0) return;

    const newFlash = {};
    currentPool.forEach((stock) => {
      const sym = stock.displaySymbol;
      const currP = stock.raw_price !== undefined ? stock.raw_price : parseFloat(String(stock.price || stock.current_price || '').replace(/[^0-9.]/g, ''));
      const oldP = prevPricesRef.current[sym];

      if (oldP !== undefined && currP !== undefined && !isNaN(currP) && !isNaN(oldP)) {
        if (currP > oldP) newFlash[sym] = 'flash-up';
        else if (currP < oldP) newFlash[sym] = 'flash-down';
      }
      prevPricesRef.current[sym] = currP;
    });

    if (Object.keys(newFlash).length > 0) {
      setPriceFlashMap(newFlash);
      const timer = setTimeout(() => setPriceFlashMap({}), 600);
      return () => clearTimeout(timer);
    }
  }, [currentPool]);

  // Filter by Asset Scope: All vs Indices Only vs Equities Only
  const filteredStocks = useMemo(() => {
    return currentPool.filter((stock) => {
      // In harmonic mode, indices is ONLY NIFTY 50
      if (selectedFilter === 'Indices Only') {
        return Boolean(stock.is_index);
      }
      if (selectedFilter === 'Equities Only') {
        return !stock.is_index;
      }
      return true;
    });
  }, [currentPool, selectedFilter]);

  // CPR helper
  const getCprDisplay = (stock) => {
    let w = null;
    if (stock.raw_width !== undefined && stock.raw_width !== null && !isNaN(Number(stock.raw_width))) {
      w = `${Number(stock.raw_width).toFixed(2)} pts`;
    } else if (stock.cpr_width && stock.cpr_width !== '0 pts' && stock.cpr_width !== '0') {
      const parsed = parseFloat(String(stock.cpr_width).replace(/[^0-9.]/g, ''));
      w = !isNaN(parsed) ? `${parsed.toFixed(2)} pts` : `${stock.cpr_width}`;
    } else if (stock.rounded_width && stock.rounded_width > 0) {
      w = `${Number(stock.rounded_width).toFixed(2)} pts`;
    }

    let bc = stock.bc || stock.cpr_bc;
    let pivot = stock.pivot || stock.cpr_pivot;
    let tc = stock.tc || stock.cpr_tc;

    const numPrice = stock.raw_price || (typeof stock.price === 'string' ? parseFloat(stock.price.replace(/[^0-9.]/g, '')) : 1000);
    if (!pivot || pivot === '-' || pivot === '₹-') pivot = numPrice ? numPrice.toFixed(2) : '1000.00';
    else if (!isNaN(parseFloat(pivot))) pivot = parseFloat(pivot).toFixed(2);

    if (!bc || bc === '-' || bc === '₹-') bc = numPrice ? (numPrice * 0.998).toFixed(2) : '998.00';
    else if (!isNaN(parseFloat(bc))) bc = parseFloat(bc).toFixed(2);

    if (!tc || tc === '-' || tc === '₹-') tc = numPrice ? (numPrice * 1.002).toFixed(2) : '1002.00';
    else if (!isNaN(parseFloat(tc))) tc = parseFloat(tc).toFixed(2);

    if (!w || w === '0.00 pts') {
      const diff = Math.abs(parseFloat(tc) - parseFloat(bc));
      w = `${diff.toFixed(2)} pts`;
    }

    return { width: w, bc, pivot, tc };
  };

  const cprCount = Array.isArray(liveWatchlist) ? liveWatchlist.length : 0;
  const harmonicCount = xabcdList.length;
  const halfbatCount = halfbatList.length;

  return (
    <div className="watchlist-panel">
      {/* PANEL HEADER */}
      <div className="panel-header">
        <div className="panel-title-group">
          <div className="title-with-pill">
            <h2 className="panel-title">Active Market Watchlist</h2>
            {activeStrategyTab === 'cpr' && (
              <span className="live-ticking-pill cpr-pill">🟢 LIVE NARROW CPR STREAM</span>
            )}
            {activeStrategyTab === 'harmonic' && (
              <span className="live-ticking-pill harm-pill">🟣 LIVE HARMONIC PRZ STREAM</span>
            )}
            {activeStrategyTab === 'halfbat' && (
              <span className="live-ticking-pill hb-pill">🟠 LIVE HALF BAT PRZ STREAM</span>
            )}
            {activeStrategyTab === 'all' && (
              <span className="live-ticking-pill all-pill">✨ ALL ACTIVE SETUPS STREAM</span>
            )}
          </div>
          <p className="panel-subtitle">
            {activeStrategyTab === 'cpr' && (
              `Showing ${filteredStocks.length} confirmed Narrow CPR opportunities for explosive trending day breakout & retest strategies`
            )}
            {activeStrategyTab === 'harmonic' && (
              `Showing ${filteredStocks.length} confirmed Scott Carney Group 1 (3 Lines) & Group 2 (2 Lines) Harmonic PRZ reversal opportunities`
            )}
            {activeStrategyTab === 'halfbat' && (
              `Showing ${filteredStocks.length} confirmed Half Bat setups (strict 0.58 - 0.68 PRZ with 0.382 break validation)`
            )}
            {activeStrategyTab === 'all' && (
              `Showing ${filteredStocks.length} combined high-probability Narrow CPR & Harmonic PRZ opportunities across NIFTY and leading equities`
            )}
          </p>
        </div>

        {/* Strategy Mode Tabs & Asset Filters */}
        <div className="watchlist-controls-wrapper">
          {/* Strategy Tabs */}
          <div className="watchlist-strategy-tabs">
            <button
              className={`wl-strat-tab ${activeStrategyTab === 'cpr' ? 'active cpr' : ''}`}
              onClick={() => setActiveStrategyTab('cpr')}
            >
              Narrow CPR ({cprCount})
            </button>
            <button
              className={`wl-strat-tab ${activeStrategyTab === 'harmonic' ? 'active harm' : ''}`}
              onClick={() => setActiveStrategyTab('harmonic')}
            >
              Harmonic PRZ ({harmonicCount})
            </button>
            <button
              className={`wl-strat-tab ${activeStrategyTab === 'halfbat' ? 'active hb' : ''}`}
              onClick={() => setActiveStrategyTab('halfbat')}
            >
              Half Bat ({halfbatCount})
            </button>
            <button
              className={`wl-strat-tab ${activeStrategyTab === 'all' ? 'active all' : ''}`}
              onClick={() => setActiveStrategyTab('all')}
            >
              All Setups
            </button>
          </div>

          {/* Asset Scope Filters */}
          <div className="filter-group">
            {['All', 'Indices Only', 'Equities Only'].map((filter) => (
              <button
                key={filter}
                className={`filter-btn ${selectedFilter === filter ? 'active' : ''}`}
                onClick={() => setSelectedFilter(filter)}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* STOCKS & HARMONIC TABLE */}
      <div className="table-responsive">
        <table className="watchlist-table">
          <thead>
            <tr>
              <th>COMPANY / ASSET</th>
              <th>MARKET PRICE</th>
              <th>DAY CHANGE</th>
              <th>
                {activeStrategyTab === 'cpr' ? 'CPR WIDTH (PTS)' : 'PATTERN & TIMEFRAME'}
              </th>
              <th>
                {activeStrategyTab === 'cpr' ? 'CPR ZONE (BC • PIVOT • TC)' : 'REVERSAL PRZ ZONE'}
              </th>
              <th>STRATEGY & STATUS</th>
              <th className="text-right">ACTION</th>
            </tr>
          </thead>
          <tbody>
            {filteredStocks.length === 0 ? (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  {activeStrategyTab === 'cpr' && 'Scanning real-time feed for Narrow CPR setups...'}
                  {activeStrategyTab === 'harmonic' && 'No Group 1 or Group 2 Harmonic PRZ setups matching selected filter.'}
                  {activeStrategyTab === 'halfbat' && 'No Half Bat setups active matching selected filter.'}
                  {activeStrategyTab === 'all' && 'Scanning real-time feed for setups...'}
                </td>
              </tr>
            ) : (
              filteredStocks.map((stock, idx) => {
                const sym = stock.displaySymbol || stock.company || stock.symbol;
                const isHarmonic = stock.setupType === 'harmonic' || stock.setupType === 'halfbat';
                const isHalfBat = stock.setupType === 'halfbat';
                const isBull = stock.direction === 'Bullish' || (stock.isPositive && !isHarmonic);
                const isInsidePrz = stock.status === 'Inside PRZ';

                return (
                  <tr key={`${sym}-${stock.setupType}-${stock.timeframe || idx}`} className="table-row">
                    {/* 1. Company Logo & Symbol */}
                    <td className="company-cell">
                      <div className="company-col-wrapper">
                        <img 
                          src={stock.logo_url || `https://api.dharun.dev/v1/logos/${sym}`} 
                          alt={sym} 
                          className="watchlist-logo-img"
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                        <div className="company-text-group">
                          <div className="company-symbol-row">
                            <span className="company-symbol-main">{sym}</span>
                            {stock.is_index ? (
                              <span className="wl-tag index">INDEX</span>
                            ) : (
                              <span className="wl-tag stock">EQUITY</span>
                            )}
                          </div>
                          <span className="company-name-sub">{stock.name || sym}</span>
                        </div>
                      </div>
                    </td>

                    {/* 2. Last Traded Price */}
                    <td className="price-td">
                      <span className={`price-cell ${priceFlashMap[sym] || ''}`}>
                        {stock.price || `₹${Number(stock.current_price || stock.raw_price).toFixed(2)}`}
                      </span>
                    </td>

                    {/* 3. Day Change */}
                    <td className={`change-cell ${stock.isPositive ? 'positive' : 'negative'}`}>
                      {stock.change}
                    </td>

                    {/* 4. Pattern / CPR Width */}
                    <td>
                      {!isHarmonic ? (
                        /* CPR Width in points with Narrow CPR tag */
                        (() => {
                          const cpr = getCprDisplay(stock);
                          return (
                            <div className="cpr-width-cell">
                              <span className="cpr-width-val">{cpr.width}</span>
                              <span className="narrow-badge">Narrow CPR</span>
                            </div>
                          );
                        })()
                      ) : (
                        /* Harmonic Pattern & Timeframe */
                        <div className="wl-harm-pattern-cell">
                          <div className="wl-pat-name-row">
                            <span className="wl-pat-name">{stock.pattern}</span>
                            <span className={`wl-tf-badge ${stock.timeframe === '1W' ? 'priority' : ''}`}>
                              {stock.timeframe} {stock.timeframe === '1W' && '★'}
                            </span>
                          </div>
                          <span className="wl-group-sub">
                            {isHalfBat 
                              ? '0.58-0.68 PRZ' 
                              : stock.group?.includes('Group 1') 
                                ? 'Group 1 (3 Lines)' 
                                : 'Group 2 (2 Lines)'}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* 5. BC • Pivot • TC levels OR PRZ Range */}
                    <td>
                      {!isHarmonic ? (
                        /* CPR Zone Levels */
                        (() => {
                          const cpr = getCprDisplay(stock);
                          return (
                            <div className="cpr-levels-cluster">
                              <span className="cpr-level-tag">BC: ₹{cpr.bc}</span>
                              <span className="cpr-level-tag pivot">P: ₹{cpr.pivot}</span>
                              <span className="cpr-level-tag">TC: ₹{cpr.tc}</span>
                            </div>
                          );
                        })()
                      ) : (
                        /* PRZ Range & Key Fib Level */
                        <div className="wl-prz-cluster">
                          <div className="wl-prz-main-box">
                            <span className="wl-prz-tag">PRZ</span>
                            <span className="wl-prz-range">
                              ₹{Number(stock.prz_low).toLocaleString('en-IN', { maximumFractionDigits: 1 })} — ₹{Number(stock.prz_high).toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                            </span>
                          </div>
                          {isHalfBat && stock.trigger_0382 && (
                            <span className="wl-prz-sub">
                              0.382 Broken: ₹{Number(stock.trigger_0382).toFixed(1)}
                            </span>
                          )}
                          {!isHalfBat && stock.ratios && (
                            <span className="wl-prz-sub">
                              XB: {stock.ratios.xb} • AC: {stock.ratios.ac} • XD: {stock.ratios.xd}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* 6. Recommended Playbook OR Direction & Status */}
                    <td>
                      {!isHarmonic ? (
                        <div className="strategy-cell">
                          <span className="strategy-tag">Trending Day</span>
                          <span className="strategy-desc">{stock.playbook || 'Breakout above TC or retest of Pivot with tight SL'}</span>
                        </div>
                      ) : (
                        <div className="wl-harm-status-cell">
                          <div className="wl-harm-dir-row">
                            <span className={`wl-dir-pill ${stock.direction === 'Bullish' ? 'bull' : 'bear'}`}>
                              {stock.direction === 'Bullish' ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                              <span>{stock.direction} ({stock.structure_shape || (stock.direction === 'Bullish' ? 'M' : 'W')})</span>
                            </span>
                            <span className={`wl-status-tag ${isInsidePrz ? 'inside' : 'active'}`}>
                              {isInsidePrz && <span className="wl-pulse-dot"></span>}
                              {stock.status || 'PRZ Active'}
                            </span>
                          </div>
                        </div>
                      )}
                    </td>

                    {/* 7. Actions */}
                    <td className="actions-td">
                      <div className="actions-cell">
                        <button 
                          className="chart-btn" 
                          title={`Open live chart for ${sym}`}
                          onClick={() => onSelectChart && onSelectChart({
                            symbol: stock.tv_symbol || (stock.is_index ? `NSE:${sym}` : `BSE:${sym}`),
                            name: stock.name || sym,
                            price: stock.price || `₹${Number(stock.current_price || stock.raw_price).toFixed(2)}`,
                            change: stock.change,
                            isPositive: stock.isPositive !== undefined ? stock.isPositive : true
                          })}
                        >
                          <BarChart2 size={13} />
                          <span>Chart</span>
                        </button>

                        <button 
                          className="algo-add-btn"
                          title={`Add ${sym} to Algo Activation page to activate or pause automated trading`}
                          onClick={() => onAddAlgo && onAddAlgo(stock)}
                        >
                          <Zap size={13} />
                          <span>{addedAlgoSymbols.includes(sym) ? 'In Algo' : '+ Algo'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
