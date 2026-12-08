import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft, Search, ZoomIn, ZoomOut, Maximize2,
  TrendingUp, TrendingDown, RefreshCw, Activity
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import './MarketHeatmap.css';

/**
 * Bruls-Huizing-van Wijk Squarified Treemap layout algorithm.
 * Maps items with numeric `weight` cleanly into pixel rects within `{ x, y, w, h }`.
 */
function computeSquarifiedLayout(items, bounds) {
  if (!items || items.length === 0 || bounds.w <= 0 || bounds.h <= 0) return [];

  const totalWeight = items.reduce((sum, it) => sum + Math.max(0.0001, it.weight), 0);
  if (totalWeight <= 0) return [];

  const totalArea = bounds.w * bounds.h;
  const scaled = items
    .map((it) => ({
      ...it,
      area: (Math.max(0.0001, it.weight) / totalWeight) * totalArea
    }))
    .sort((a, b) => b.area - a.area);

  const results = [];

  const worstRatio = (row, shortSide) => {
    if (!row.length || shortSide <= 0) return Infinity;
    const sum = row.reduce((s, r) => s + r.area, 0);
    const maxA = Math.max(...row.map((r) => r.area));
    const minA = Math.min(...row.map((r) => r.area));
    if (minA <= 0) return Infinity;
    const s2 = shortSide * shortSide;
    const sum2 = sum * sum;
    return Math.max((s2 * maxA) / sum2, sum2 / (s2 * minA));
  };

  const layoutRow = (row, rect) => {
    const sum = row.reduce((s, r) => s + r.area, 0);
    if (rect.w >= rect.h) {
      // Vertical column along left edge of rect
      const colW = rect.h > 0 ? sum / rect.h : 0;
      let curY = rect.y;
      for (const r of row) {
        const h = colW > 0 ? r.area / colW : 0;
        results.push({ x: rect.x, y: curY, w: colW, h, data: r });
        curY += h;
      }
      return { x: rect.x + colW, y: rect.y, w: Math.max(0, rect.w - colW), h: rect.h };
    } else {
      // Horizontal row along top edge of rect
      const rowH = rect.w > 0 ? sum / rect.w : 0;
      let curX = rect.x;
      for (const r of row) {
        const w = rowH > 0 ? r.area / rowH : 0;
        results.push({ x: curX, y: rect.y, w, h: rowH, data: r });
        curX += w;
      }
      return { x: rect.x, y: rect.y + rowH, w: rect.w, h: Math.max(0, rect.h - rowH) };
    }
  };

  let remaining = [...scaled];
  let rect = { ...bounds };
  let row = [];

  while (remaining.length > 0) {
    const next = remaining[0];
    const shortSide = Math.min(rect.w, rect.h);
    if (row.length === 0 || worstRatio([...row, next], shortSide) <= worstRatio(row, shortSide)) {
      row.push(next);
      remaining.shift();
    } else {
      rect = layoutRow(row, rect);
      row = [];
    }
  }

  if (row.length > 0) {
    layoutRow(row, rect);
  }

  return results;
}

function getHeatmapColor(pct) {
  if (pct >= 3.0) return '#086e34';
  if (pct >= 1.75) return '#0d8c45';
  if (pct >= 0.75) return '#15ad58';
  if (pct > 0.08) return '#2f9e66';
  if (pct >= -0.08) return '#6b7280';
  if (pct > -0.75) return '#c25b5b';
  if (pct > -1.75) return '#db4c48';
  if (pct > -3.0) return '#c22925';
  return '#8a1414';
}

function formatMarketCap(mcap) {
  if (!mcap || isNaN(mcap)) return '-';
  if (mcap >= 1e12) return `₹${(mcap / 1e12).toFixed(2)}T`;
  if (mcap >= 1e9) return `₹${(mcap / 1e7).toFixed(0)} Cr`;
  return `₹${(mcap / 1e7).toFixed(1)} Cr`;
}

export default function MarketHeatmap({ onBack, onSelectChart }) {
  const [heatmapData, setHeatmapData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSector, setSelectedSector] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState('ALL'); // ALL, ADV, DEC, MOVERS
  const [zoomLevel, setZoomLevel] = useState(1);
  const [hoveredStock, setHoveredStock] = useState(null);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
  const [canvasSize, setCanvasSize] = useState({ width: 1280, height: 680 });

  const containerRef = useRef(null);

  // Measure treemap viewport continuously for crisp responsive sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setCanvasSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Poll NIFTY 500 heatmap: 1-second cadence during market hours, slow after market close
  useEffect(() => {
    let active = true;
    let timerId = null;

    const fetchHeatmap = () => {
      const startedAt = Date.now();
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 10000);

      fetch(`${API_BASE_URL}/api/v1/heatmap/`, { signal: controller.signal })
        .then((res) => {
          clearTimeout(abortTimer);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          if (data && Array.isArray(data.sectors) && data.sectors.length > 0) {
            setHeatmapData(data);
            setIsLoading(false);
          }
          const isOpen = data?.market_status?.is_open;
          const totalLoaded = data?.summary?.total || 0;
          const hasFullHeatmap = totalLoaded >= 400;
          const elapsed = Date.now() - startedAt;
          const nextDelay = !hasFullHeatmap ? 2000 : isOpen ? Math.max(200, 1000 - elapsed) : 20000;
          timerId = setTimeout(fetchHeatmap, nextDelay);
        })
        .catch(() => {
          clearTimeout(abortTimer);
          if (active) {
            setIsLoading(false);
            timerId = setTimeout(fetchHeatmap, 2500);
          }
        });
    };

    fetchHeatmap();
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  // Filter sectors & stocks by search, sentiment, and sector zoom
  const filteredSectors = useMemo(() => {
    if (!heatmapData?.sectors) return [];
    const q = searchQuery.trim().toLowerCase();

    return heatmapData.sectors
      .filter((sec) => !selectedSector || sec.sector === selectedSector)
      .map((sec) => {
        const stocks = sec.stocks.filter((st) => {
          if (sentimentFilter === 'ADV' && st.change_pct <= 0.05) return false;
          if (sentimentFilter === 'DEC' && st.change_pct >= -0.05) return false;
          if (sentimentFilter === 'MOVERS' && Math.abs(st.change_pct) < 2.0) return false;
          if (q) {
            const matchesSym = (st.symbol || '').toLowerCase().includes(q);
            const matchesName = (st.name || '').toLowerCase().includes(q);
            const matchesSec = (sec.sector || '').toLowerCase().includes(q);
            if (!matchesSym && !matchesName && !matchesSec) return false;
          }
          return true;
        });

        const totalMcap = stocks.reduce((s, st) => s + Math.max(1e9, st.market_cap || 1e10), 0);
        return { ...sec, stocks, totalMcap };
      })
      .filter((sec) => sec.stocks.length > 0);
  }, [heatmapData, selectedSector, searchQuery, sentimentFilter]);

  // Compute 2-level squarified treemap coordinates (Sector -> Stocks)
  const treemapSectors = useMemo(() => {
    const w = canvasSize.width * zoomLevel;
    const h = canvasSize.height * zoomLevel;
    if (!filteredSectors.length || w <= 0 || h <= 0) return [];

    const sectorItems = filteredSectors.map((sec) => ({
      ...sec,
      // Dampen huge sector weights slightly so smaller NSE 500 sectors stay legible
      weight: Math.pow(Math.max(1e10, sec.totalMcap), selectedSector ? 1 : 0.78)
    }));

    const outerRects = computeSquarifiedLayout(sectorItems, { x: 0, y: 0, w, h });

    return outerRects.map((sr) => {
      const headerH = sr.h > 42 ? 22 : 0;
      const innerPad = 2;
      const innerBounds = {
        x: innerPad,
        y: headerH,
        w: Math.max(0, sr.w - innerPad * 2),
        h: Math.max(0, sr.h - headerH - innerPad)
      };

      const stockItems = sr.data.stocks.map((st) => ({
        ...st,
        weight: Math.pow(Math.max(1e9, st.market_cap || 1e10), 0.72)
      }));

      const stockRects = computeSquarifiedLayout(stockItems, innerBounds);
      return {
        sector: sr.data.sector,
        avgChange: sr.data.avg_change,
        advancers: sr.data.advancers,
        decliners: sr.data.decliners,
        count: sr.data.stocks.length,
        x: sr.x,
        y: sr.y,
        w: sr.w,
        h: sr.h,
        headerH,
        stocks: stockRects
      };
    });
  }, [filteredSectors, canvasSize, zoomLevel, selectedSector]);

  const summary = heatmapData?.summary || {
    total: 0,
    advancers: 0,
    decliners: 0,
    unchanged: 0,
    gainers_pct: 50,
    avg_change: 0
  };

  return (
    <div className="heatmap-page">
      {/* TOP BAR WITH LIVE BREADTH SUMMARY */}
      <div className="heatmap-header-bar">
        <div className="heatmap-header-left">
          <button className="heatmap-back-btn" onClick={onBack} title="Return to Overview">
            <ArrowLeft size={15} />
            <span>Overview</span>
          </button>

          <div className="heatmap-title-group">
            <div className="heatmap-title-row">
              <h2 className="heatmap-title">NIFTY 500 Real-Time Sector Heatmap</h2>
              <span className="heatmap-live-pill">
                <span className="live-dot-pulse" />
                LIVE 1s STREAM • {summary.total} STOCKS
              </span>
            </div>

            <div className="heatmap-breadth-strip">
              <span className="hb-pill adv">
                <TrendingUp size={12} />
                {summary.advancers} Advancers ({summary.gainers_pct}%)
              </span>
              <span className="hb-pill dec">
                <TrendingDown size={12} />
                {summary.decliners} Decliners
              </span>
              <span className="hb-pill neutral">
                {summary.unchanged} Flat
              </span>
              {summary.top_gainer && (
                <span className="hb-mover gainer">
                  Top Gainer: <strong>{summary.top_gainer.symbol}</strong> +{summary.top_gainer.change_pct.toFixed(2)}%
                </span>
              )}
              {summary.top_loser && (
                <span className="hb-mover loser">
                  Top Loser: <strong>{summary.top_loser.symbol}</strong> {summary.top_loser.change_pct.toFixed(2)}%
                </span>
              )}
            </div>
          </div>
        </div>

        {/* CONTROLS: SECTOR BREADCRUMB, FILTER PILLS, SEARCH */}
        <div className="heatmap-controls-right">
          {selectedSector && (
            <button
              className="sector-reset-chip"
              onClick={() => setSelectedSector(null)}
              title="Zoom back out to all NIFTY 500 sectors"
            >
              All Sectors × <span className="sector-selected-name">{selectedSector}</span>
            </button>
          )}

          <div className="heatmap-filter-pills">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'ADV', label: 'Advancers' },
              { id: 'DEC', label: 'Decliners' },
              { id: 'MOVERS', label: '±2% Movers' }
            ].map((f) => (
              <button
                key={f.id}
                className={`hm-filter-btn ${sentimentFilter === f.id ? 'active' : ''}`}
                onClick={() => setSentimentFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="heatmap-search-box">
            <Search size={13} className="hm-search-icon" />
            <input
              type="text"
              placeholder="Search stock or sector..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className="hm-clear-btn" onClick={() => setSearchQuery('')}>✕</button>
            )}
          </div>
        </div>
      </div>

      {/* COLOR SCALE LEGEND */}
      <div className="heatmap-legend-bar">
        <div className="legend-scale">
          <span className="legend-label">-3%+</span>
          <span className="legend-swatch" style={{ background: '#8a1414' }} />
          <span className="legend-swatch" style={{ background: '#c22925' }} />
          <span className="legend-swatch" style={{ background: '#db4c48' }} />
          <span className="legend-swatch" style={{ background: '#c25b5b' }} />
          <span className="legend-swatch" style={{ background: '#6b7280' }} />
          <span className="legend-swatch" style={{ background: '#2f9e66' }} />
          <span className="legend-swatch" style={{ background: '#15ad58' }} />
          <span className="legend-swatch" style={{ background: '#0d8c45' }} />
          <span className="legend-swatch" style={{ background: '#086e34' }} />
          <span className="legend-label">+3%+</span>
        </div>
        <div className="legend-tip">
          <span>Sized by Market Cap • Colored by Real-Time % Change • Click any Sector header to zoom or any Stock tile for Live Chart</span>
        </div>
      </div>

      {/* SQUARIFIED TREEMAP CANVAS */}
      <div className="heatmap-viewport" ref={containerRef}>
        {!heatmapData || (heatmapData?.sectors?.length || 0) === 0 ? (
          <div className="heatmap-loading-state">
            <RefreshCw size={22} className="spinning" />
            <span>Loading NIFTY 500 market heatmap data...</span>
          </div>
        ) : treemapSectors.length === 0 ? (
          <div className="heatmap-loading-state">
            <Activity size={22} />
            <span>No stocks match your current filter.</span>
          </div>
        ) : (
          <div
            className="heatmap-canvas-inner"
            style={{
              width: `${canvasSize.width * zoomLevel}px`,
              height: `${canvasSize.height * zoomLevel}px`
            }}
          >
            {treemapSectors.map((sec) => (
              <div
                key={sec.sector}
                className="treemap-sector-box"
                style={{
                  left: `${sec.x}px`,
                  top: `${sec.y}px`,
                  width: `${sec.w}px`,
                  height: `${sec.h}px`
                }}
              >
                {sec.headerH > 0 && (
                  <div
                    className="treemap-sector-header"
                    onClick={() => setSelectedSector(selectedSector === sec.sector ? null : sec.sector)}
                    title={`${sec.sector} (${sec.count} stocks • Avg ${sec.avgChange >= 0 ? '+' : ''}${sec.avgChange}%) — Click to ${selectedSector === sec.sector ? 'show all sectors' : 'zoom in'}`}
                  >
                    <span className="sector-header-name">{sec.sector} &rsaquo;</span>
                    {sec.w > 180 && (
                      <span className={`sector-header-pct ${sec.avgChange >= 0 ? 'pos' : 'neg'}`}>
                        {sec.avgChange >= 0 ? '+' : ''}{sec.avgChange.toFixed(2)}%
                      </span>
                    )}
                  </div>
                )}

                {sec.stocks.map((st) => {
                  const item = st.data;
                  const pct = Number(item.change_pct || 0);
                  const bg = getHeatmapColor(pct);
                  const showLogo = st.w >= 92 && st.h >= 72;
                  const showSym = st.w >= 46 && st.h >= 34;
                  const showPct = st.w >= 34 && st.h >= 20;

                  return (
                    <div
                      key={item.symbol}
                      className="treemap-stock-tile"
                      style={{
                        left: `${st.x}px`,
                        top: `${st.y}px`,
                        width: `${st.w}px`,
                        height: `${st.h}px`,
                        backgroundColor: bg
                      }}
                      onClick={() => onSelectChart && onSelectChart({
                        symbol: item.tv_symbol || `BSE:${item.symbol}`,
                        name: item.name || item.symbol,
                        price: `₹${item.price.toLocaleString('en-IN')}`,
                        change: `${item.change_abs >= 0 ? '+' : ''}${item.change_abs.toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
                        isPositive: pct >= 0
                      })}
                      onMouseEnter={(e) => {
                        setHoveredStock(item);
                        setCursorPos({ x: e.clientX, y: e.clientY });
                      }}
                      onMouseMove={(e) => setCursorPos({ x: e.clientX, y: e.clientY })}
                      onMouseLeave={() => setHoveredStock(null)}
                    >
                      {showLogo && (
                        <div className="tile-logo-wrap">
                          <img
                            src={item.logo_url}
                            alt=""
                            className="tile-logo-img"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        </div>
                      )}
                      {showSym && (
                        <span
                          className="tile-symbol"
                          style={{
                            fontSize: st.w >= 130 && st.h >= 100 ? '14px' : st.w >= 80 ? '11.5px' : '9.5px'
                          }}
                        >
                          {item.symbol}
                        </span>
                      )}
                      {showPct && (
                        <span
                          className="tile-pct"
                          style={{
                            fontSize: st.w >= 130 && st.h >= 100 ? '13px' : st.w >= 80 ? '11px' : '9px'
                          }}
                        >
                          {pct >= 0 ? '+' : ''}{pct.toFixed(2)}%
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {/* FLOATING TRADINGVIEW-STYLE ZOOM CONTROLS */}
        <div className="heatmap-zoom-controls">
          <button
            onClick={() => setZoomLevel((z) => Math.min(3, +(z + 0.35).toFixed(2)))}
            title="Zoom in heatmap"
          >
            <ZoomIn size={15} />
          </button>
          <button
            onClick={() => setZoomLevel((z) => Math.max(1, +(z - 0.35).toFixed(2)))}
            title="Zoom out heatmap"
          >
            <ZoomOut size={15} />
          </button>
          <button
            onClick={() => {
              setZoomLevel(1);
              setSelectedSector(null);
            }}
            title="Reset zoom & sector view"
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </div>

      {/* FLOATING HOVER TOOLTIP */}
      {hoveredStock && (
        <div
          className="heatmap-floating-tooltip"
          style={{
            left: `${Math.min(window.innerWidth - 260, cursorPos.x + 14)}px`,
            top: `${Math.min(window.innerHeight - 150, cursorPos.y + 14)}px`
          }}
        >
          <div className="tt-top">
            <img
              src={hoveredStock.logo_url}
              alt=""
              className="tt-logo"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
            <div>
              <strong>{hoveredStock.symbol}</strong>
              <span className="tt-name">{hoveredStock.name}</span>
            </div>
          </div>
          <div className="tt-sector">{hoveredStock.sector}</div>
          <div className="tt-metrics">
            <div>
              <span>LTP</span>
              <strong>₹{Number(hoveredStock.price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
            </div>
            <div>
              <span>Change</span>
              <strong className={hoveredStock.change_pct >= 0 ? 'pos' : 'neg'}>
                {hoveredStock.change_abs >= 0 ? '+' : ''}{Number(hoveredStock.change_abs).toFixed(2)} ({hoveredStock.change_pct >= 0 ? '+' : ''}{Number(hoveredStock.change_pct).toFixed(2)}%)
              </strong>
            </div>
            <div>
              <span>Mkt Cap</span>
              <strong>{formatMarketCap(hoveredStock.market_cap)}</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

