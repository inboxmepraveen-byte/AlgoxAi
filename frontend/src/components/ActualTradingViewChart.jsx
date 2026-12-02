import React, { useEffect, useRef } from 'react';
import './ActualTradingViewChart.css';

export default function ActualTradingViewChart({ symbol = 'BSE:SENSEX', theme = 'dark' }) {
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

    // Load TradingView's official script
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/tv.js';
    script.async = true;
    script.onload = () => {
      if (window.TradingView) {
        new window.TradingView.widget({
          autosize: true,
          symbol: symbol || 'BSE:SENSEX',
          interval: '15',
          timezone: 'Asia/Kolkata',
          theme: theme === 'light' ? 'light' : 'dark',
          style: '1', // Candlesticks
          locale: 'en',
          toolbar_bg: theme === 'light' ? '#ffffff' : '#11151C',
          enable_publishing: false,
          allow_symbol_change: true,
          container_id: widgetId,
          hide_side_toolbar: false,
          studies: [
            'RSI@tv-basicstudies',
            'MASimple@tv-basicstudies'
          ]
        });
      }
    };
    document.head.appendChild(script);

    return () => {
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };
  }, [symbol, theme]);

  return (
    <div className="actual-tv-chart-container">
      <div ref={containerRef} className="tv-widget-embed-box" />
    </div>
  );
}
