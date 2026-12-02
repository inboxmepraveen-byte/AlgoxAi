import React, { useEffect, useRef } from 'react';
import { X, ExternalLink } from 'lucide-react';
import './TradingViewModal.css';

export default function TradingViewModal({ isOpen, onClose, symbol = 'NSE:NIFTY', title = 'NIFTY 50' }) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !containerRef.current) return;

    // Clear previous widget
    containerRef.current.innerHTML = '';

    // Create the official Free TradingView Embed Script
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: symbol,
      interval: "15",
      timezone: "Asia/Kolkata",
      theme: "dark",
      style: "1", // Candlesticks
      locale: "en",
      enable_publishing: false,
      allow_symbol_change: true,
      calendar: false,
      support_host: "https://www.tradingview.com",
      hide_top_toolbar: false,
      hide_legend: false,
      save_image: true,
      studies: [
        "RSI@tv-basicstudies",
        "MASimple@tv-basicstudies"
      ]
    });

    containerRef.current.appendChild(script);
  }, [isOpen, symbol]);

  if (!isOpen) return null;

  return (
    <div className="tv-modal-backdrop" onClick={onClose}>
      <div className="tv-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="tv-modal-header">
          <div className="tv-modal-title">
            <span className="live-pulse" />
            <h3>Live TradingView Chart: {title} ({symbol})</h3>
          </div>
          <button className="tv-close-btn" onClick={onClose} title="Close Chart">
            <X size={20} />
          </button>
        </div>

        {/* The Free TradingView Canvas */}
        <div className="tv-chart-wrapper" ref={containerRef} />
      </div>
    </div>
  );
}
