import React, { useEffect, useRef, useState } from 'react';
import { createChart, CandlestickSeries, ColorType } from 'lightweight-charts';
import { X } from 'lucide-react';
import { API_BASE_URL } from '../config';
import './InlineChartPanel.css';

export default function InlineChartPanel({ symbol = 'NIFTY', title = 'NIFTY 50', onClose }) {
  const chartContainerRef = useRef(null);
  const [period, setPeriod] = useState('1mo');
  const [loading, setLoading] = useState(true);
  const [latestPrice, setLatestPrice] = useState(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    setLoading(true);
    let chartInstance = null;

    fetch(`${API_BASE_URL}/api/v1/candles/?symbol=${encodeURIComponent(symbol)}&period=${period}`)
      .then((res) => res.json())
      .then((data) => {
        setLoading(false);
        const candleData = data.candles || [];

        if (!chartContainerRef.current) return;
        chartContainerRef.current.innerHTML = '';

        // Initialize TradingView Lightweight Chart Engine (v5)
        const chart = createChart(chartContainerRef.current, {
          width: chartContainerRef.current.clientWidth || 1100,
          height: 420,
          layout: {
            background: { type: ColorType.Solid, color: 'transparent' },
            textColor: '#8F96A3',
          },
          grid: {
            vertLines: { color: 'rgba(29, 35, 47, 0.6)' },
            horzLines: { color: 'rgba(29, 35, 47, 0.6)' },
          },
          crosshair: {
            mode: 1,
          },
          rightPriceScale: {
            borderColor: '#1D232F',
          },
          timeScale: {
            borderColor: '#1D232F',
            timeVisible: true,
          },
        });

        // 🌟 TradingView v5 API: addSeries(CandlestickSeries, ...)
        const candlestickSeries = chart.addSeries(CandlestickSeries, {
          upColor: '#00D09C',
          downColor: '#EB5757',
          borderVisible: false,
          wickUpColor: '#00D09C',
          wickDownColor: '#EB5757',
        });

        candlestickSeries.setData(candleData);

        if (candleData.length > 0) {
          const lastCandle = candleData[candleData.length - 1];
          setLatestPrice(lastCandle.close);
        }

        chart.timeScale().fitContent();
        chartInstance = chart;

        const handleResize = () => {
          if (chartContainerRef.current && chartInstance) {
            chartInstance.applyOptions({ width: chartContainerRef.current.clientWidth });
          }
        };
        window.addEventListener('resize', handleResize);

        return () => {
          window.removeEventListener('resize', handleResize);
          if (chartInstance) chartInstance.remove();
        };
      })
      .catch((err) => {
        console.error("Candle fetch error:", err);
        setLoading(false);
      });

    return () => {
      if (chartInstance) chartInstance.remove();
    };
  }, [symbol, period]);

  return (
    <div className="inline-chart-panel">
      {/* HEADER */}
      <div className="chart-panel-header">
        <div className="chart-title-area">
          <div className="chart-pulse-dot" />
          <h3 className="chart-symbol-name">{title || symbol}</h3>
          {latestPrice && (
            <span className="chart-current-price">₹{latestPrice.toLocaleString()}</span>
          )}
          <span className="chart-badge">LIVE NSE OHLC</span>
        </div>

        {/* Timeframe & Action Buttons */}
        <div className="chart-actions-area">
          <div className="timeframe-buttons">
            {['1mo', '3mo', '6mo', '1y'].map((p) => (
              <button
                key={p}
                className={`tf-btn ${period === p ? 'active' : ''}`}
                onClick={() => setPeriod(p)}
              >
                {p === '1mo' ? '1M' : p === '3mo' ? '3M' : p === '6mo' ? '6M' : '1Y'}
              </button>
            ))}
          </div>

          <button className="chart-close-icon-btn" onClick={onClose} title="Close Chart & Return to Overview">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* CHART CANVAS */}
      <div className="chart-body">
        {loading && <div className="chart-loading">Loading real-time candlesticks...</div>}
        <div ref={chartContainerRef} className="tradingview-canvas-wrapper" />
      </div>
    </div>
  );
}
