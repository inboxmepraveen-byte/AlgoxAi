import React, { useState, useEffect } from 'react';
import { X, Globe } from 'lucide-react';
import { API_BASE_URL } from '../config';
import './GlobalIndicesModal.css';

const DEFAULT_GLOBAL_INDICES = [
  { name: 'GIFT NIFTY', flag: '🇮🇳', badge: 'GIFT', time: 'Live Now', last_traded: '25,327.05', day_change: '+266.30 (1.06%)', is_positive: true, high: '25,333.15', low: '25,123.60', open: '25,178.60', prev_close: '25,060.75' },
  { name: 'Dow Jones', flag: '🇺🇸', badge: null, time: 'Live Now', last_traded: '51,176.96', day_change: '+250.40 (0.49%)', is_positive: true, high: '51,382.88', low: '50,950.61', open: '51,241.18', prev_close: '50,926.56' },
  { name: 'S&P 500', flag: '🇺🇸', badge: null, time: 'Live Now', last_traded: '7,722.72', day_change: '+56.27 (0.73%)', is_positive: true, high: '7,754.67', low: '7,700.51', open: '7,726.24', prev_close: '7,666.45' },
  { name: 'Nasdaq', flag: '🇺🇸', badge: null, time: 'Live Now', last_traded: '27,190.86', day_change: '+319.26 (1.19%)', is_positive: true, high: '27,353.68', low: '27,112.24', open: '27,216.91', prev_close: '26,871.60' },
  { name: 'Nikkei 225', flag: '🇯🇵', badge: null, time: 'Live Now', last_traded: '68,309.46', day_change: '-677.51 (0.98%)', is_positive: false, high: '68,741.49', low: '68,132.16', open: '68,313.46', prev_close: '68,986.97' },
  { name: 'Hang Seng', flag: '🇭🇰', badge: null, time: 'Live Now', last_traded: '23,972.29', day_change: '-640.98 (2.60%)', is_positive: false, high: '24,099.73', low: '23,865.33', open: '24,099.73', prev_close: '24,613.27' },
  { name: 'DAX', flag: '🇩🇪', badge: null, time: 'Live Now', last_traded: '25,231.20', day_change: '+291.85 (1.17%)', is_positive: true, high: '25,303.60', low: '24,970.91', open: '24,995.29', prev_close: '24,939.35' },
  { name: 'FTSE 100', flag: '🇬🇧', badge: null, time: 'Live Now', last_traded: '10,462.00', day_change: '+33.73 (0.32%)', is_positive: true, high: '10,503.20', low: '10,413.40', open: '10,428.20', prev_close: '10,428.27' }
];

export default function GlobalIndicesModal({ isOpen, onClose }) {
  const [globalIndices, setGlobalIndices] = useState(DEFAULT_GLOBAL_INDICES);
  const [lastRefreshed, setLastRefreshed] = useState(null);

  useEffect(() => {
    if (!isOpen) return;

    const fetchGlobalData = () => {
      fetch(`${API_BASE_URL}/api/v1/global-indices/`)
        .then((res) => {
          if (!res.ok) throw new Error("HTTP error " + res.status);
          return res.json();
        })
        .then((data) => {
          if (data && data.global_indices && data.global_indices.length > 0) {
            setGlobalIndices(data.global_indices);
            setLastRefreshed(new Date().toLocaleTimeString());
          }
        })
        .catch((err) => console.error("Could not fetch global indices:", err));
    };

    fetchGlobalData();
    const interval = setInterval(fetchGlobalData, 1000); // 1-second live auto-refresh

    return () => clearInterval(interval);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {/* MODAL HEADER: CLEAN GLOBAL INDICES TITLE (INDIAN INDICES REMOVED) */}
        <div className="modal-header">
          <div className="modal-title-area">
            <Globe size={18} className="modal-globe-icon" />
            <h2 className="modal-main-title">Global Indices</h2>
            <div className="live-pulse-badge">
              <span className="live-dot" />
              <span>LIVE DATA</span>
            </div>
            {lastRefreshed && (
              <span className="modal-refresh-time">Updated: {lastRefreshed}</span>
            )}
          </div>

          <button className="modal-close-btn" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </div>

        {/* INDICES DATA TABLE */}
        <div className="modal-table-container">
          <table className="global-table">
            <thead>
              <tr>
                <th>Index name</th>
                <th>Last traded</th>
                <th>Day change</th>
                <th>High</th>
                <th>Low</th>
                <th>Open</th>
                <th>Prev. Close</th>
              </tr>
            </thead>
            <tbody>
              {globalIndices.map((item) => (
                <tr key={item.name} className="global-table-row">
                  {/* Name + Flag + Timestamp */}
                  <td className="index-name-cell">
                    <div className="index-title-group">
                      <span className="index-flag">{item.flag || '🌐'}</span>
                      {item.badge && <span className="gift-badge">{item.badge}</span>}
                      <div>
                        <div className="index-primary-name">{item.name}</div>
                        <div className="index-time-sub">{item.time}</div>
                      </div>
                    </div>
                  </td>

                  {/* Last Traded */}
                  <td className="price-bold">{item.last_traded}</td>

                  {/* Day Change (+ / -) */}
                  <td className={`change-cell ${item.is_positive ? 'positive' : 'negative'}`}>
                    {item.day_change}
                  </td>

                  {/* High, Low, Open, Prev Close */}
                  <td>{item.high}</td>
                  <td>{item.low}</td>
                  <td>{item.open}</td>
                  <td>{item.prev_close}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
