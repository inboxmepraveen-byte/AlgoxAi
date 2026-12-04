import React, { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import './ActualTradingViewChart.css';

export default function ActualTradingViewChart({
  symbol = 'BSE:SENSEX',
  chartInfo = null,
  theme = 'dark',
  onBack = null
}) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const widgetId = `tv_chart_${Math.random().toString(36).substring(7)}`;
    const div = document.createElement('div');
    div.id = widgetId;
    div.style.width = '100%';
    div.style.height = '100%';
    containerRef.current.appendChild(div);

    const mountWidget = () => {
      if (!window.TradingView || !document.getElementById(widgetId)) return;
      new window.TradingView.widget({
        autosize: true,
        symbol: symbol || 'BSE:SENSEX',
        interval: 'D',
        timezone: 'Asia/Kolkata',
        theme: theme === 'light' ? 'light' : 'dark',
        style: '1', // Candlesticks
        locale: 'en',
        toolbar_bg: theme === 'light' ? '#ffffff' : '#11151C',
        enable_publishing: false,
        allow_symbol_change: true,
        container_id: widgetId,
        hide_side_toolbar: false,
        hide_volume: false,
        studies: [] // Keep default Volume only (RSI & MA removed)
      });
    };

    if (window.TradingView) {
      mountWidget();
      return undefined;
    }

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/tv.js';
    script.async = true;
    script.onload = mountWidget;
    document.head.appendChild(script);

    return () => {
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };
  }, [symbol, theme]);

  const displaySymbol = symbol ? symbol.replace(/^(BSE:|NSE:)/, '') : 'SENSEX';

  return (
    <div className="actual-tv-chart-wrapper">
      <div className="actual-tv-chart-topbar">
        <div className="tv-topbar-left">
          {onBack && (
            <button type="button" className="tv-chart-back-btn" onClick={onBack}>
              <ArrowLeft size={15} />
              <span>Back</span>
            </button>
          )}
          <div className="tv-chart-title-group">
            <span className="tv-chart-symbol">{displaySymbol}</span>
            {chartInfo?.name && chartInfo.name !== displaySymbol && (
              <span className="tv-chart-name">{chartInfo.name}</span>
            )}
            <span className="tv-chart-tf-badge">1D Default • Volume Only</span>
          </div>
        </div>
        {chartInfo?.price && chartInfo.price !== '--' && (
          <div className="tv-topbar-right">
            <span className="tv-chart-price">{chartInfo.price}</span>
            {chartInfo.change && chartInfo.change !== 'Open Chart' && (
              <span className={`tv-chart-change ${chartInfo.isPositive !== false ? 'pos' : 'neg'}`}>
                {chartInfo.change}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="actual-tv-chart-container">
        <div ref={containerRef} className="tv-widget-embed-box" />
      </div>
    </div>
  );
}
