import React, { useRef, useState, useEffect } from 'react';
import { Globe } from 'lucide-react';
import './TickerTape.css';

export default function TickerTape({ liveIndices, marketStatus, liveClock, activeChart, onOpenGlobalModal, onSelectChart, onCloseChart }) {
  const defaultIndices = [
    { symbol: 'NIFTY', tv_symbol: 'NSE:NIFTY', name: 'NIFTY 50', price: '25,343.55', raw_price: 25343.55, change: '+88.50', percent: '0.35%', isPositive: true, isExpiry: false },
    { symbol: 'SENSEX', tv_symbol: 'BSE:SENSEX', name: 'BSE SENSEX', price: '82,246.61', raw_price: 82246.61, change: '+367.21', percent: '0.45%', isPositive: true, isExpiry: false },
    { symbol: 'BANKNIFTY', tv_symbol: 'BSE:BANKEX', name: 'BANK NIFTY', price: '61,320.70', raw_price: 61320.70, change: '+528.30', percent: '0.87%', isPositive: true, isExpiry: false },
    { symbol: 'MIDCPNIFTY', tv_symbol: 'BSE:MIDCAP', name: 'NIFTY MIDCAP', price: '14,296.25', raw_price: 14296.25, change: '+102.70', percent: '0.72%', isPositive: true, isExpiry: false }
  ];

  const displayIndices = (liveIndices && liveIndices.length > 0) ? liveIndices : defaultIndices;

  const [priceFlashMap, setPriceFlashMap] = useState({});
  const prevPricesRef = useRef({});

  useEffect(() => {
    if (!displayIndices || displayIndices.length === 0) return;

    const newFlash = {};
    displayIndices.forEach((item) => {
      const sym = item.symbol;
      const currP = item.raw_price !== undefined ? item.raw_price : parseFloat(String(item.price).replace(/[^0-9.]/g, ''));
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
  }, [displayIndices]);

  // 🌟 When a chart is active: Show ONLY that focused stock/index with clean back button
  if (activeChart) {
    return (
      <div className="tickertape-container chart-active-strip">
        <div className="single-stock-focus">
          <button className="back-overview-btn" onClick={onCloseChart} title="Return to Overview (Cards & Watchlist)">
            ← Back to Overview
          </button>
          <div className="active-stock-pill">
            <span className="stock-focus-name">{activeChart.name || activeChart.symbol}</span>
            {activeChart.price && <span className="stock-focus-price">{activeChart.price}</span>}
            {activeChart.change && (
              <span className={`stock-focus-change ${activeChart.isPositive ? 'positive' : 'negative'}`}>
                {activeChart.change}
              </span>
            )}
            <span className="tv-live-pill">LIVE CHART</span>
          </div>
        </div>
        <button className="close-chart-btn" onClick={onCloseChart} title="Close Chart">
          ✕ Close Chart
        </button>
      </div>
    );
  }

  // 🌟 Normal Overview: Clean horizontal strip of indices + Live Exchange Badge + Globe modal button
  return (
    <div className="tickertape-container">
      <div className="tickertape-items">
        {displayIndices.map((item) => (
          <div 
            key={item.symbol} 
            className="tickertape-item clickable"
            onClick={() => onSelectChart && onSelectChart({
              symbol: item.tv_symbol || `BSE:${item.symbol}`,
              name: item.symbol,
              price: item.price,
              change: `${item.change} (${item.percent})`,
              isPositive: item.isPositive
            })}
            title={`Click to open live TradingView chart for ${item.symbol}`}
          >
            <div className="ticker-symbol-wrapper">
              <span className="ticker-symbol">{item.symbol}</span>
              {/* Expiry Tag is cleanly positioned right beside symbol; MIDCAP never has expiry tag */}
              {item.isExpiry && item.symbol !== 'MIDCPNIFTY' && <span className="expiry-tag">EXP</span>}
            </div>
            <span className={`ticker-price ${priceFlashMap[item.symbol] || ''}`}>
              {item.price}
            </span>
            <span className={`ticker-change ${item.isPositive ? 'positive' : 'negative'}`}>
              {item.change} ({item.percent})
            </span>
          </div>
        ))}
      </div>

      {/* RIGHT ACTIONS: Live Exchange Status Clock + Global Indices Modal Button */}
      <div className="tickertape-right-actions">
        <div 
          className={`live-stream-badge ${marketStatus?.is_open ? 'open' : 'closed'}`} 
          title={marketStatus?.is_open ? "Indian Markets (NSE/BSE) are LIVE" : "Indian Markets are CLOSED (Mon-Fri 9:15 AM - 3:30 PM IST)"}
        >
          <span className={`live-pulse-dot ${marketStatus?.is_open ? 'open' : 'closed'}`} />
          <span className="live-stream-text">
            {marketStatus?.status_text || (marketStatus?.is_open ? 'LIVE (NSE)' : 'CLOSED (NSE)')}
          </span>
          {liveClock && <span className="live-stream-clock">{liveClock}</span>}
        </div>

        <button 
          className="globe-btn" 
          onClick={onOpenGlobalModal} 
          title="View Global & Indian Indices"
        >
          <Globe size={15} />
        </button>
      </div>
    </div>
  );
}
