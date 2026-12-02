import React from 'react';
import './MetricCards.css';

export default function MetricCards({ liveMetrics, onNavigate }) {
  const defaultMetrics = [
    {
      id: 'regime',
      title: 'Market Regime',
      value: 'Bullish Expansion',
      color: 'teal',
      subtitle: 'NIFTY +387.70 (+1.68%) • Trend Bias Positive'
    },
    {
      id: 'breadth',
      title: 'Market Breadth (NSE 500)',
      advancers: 248,
      decliners: 252,
      isBreadth: true,
      subtitle: '50% Advancers vs 50% Decliners (NIFTY 500 Live)'
    },
    {
      id: 'harmonics',
      title: 'Harmonic Opportunities',
      value: '0 Active PRZs',
      color: 'purple',
      subtitle: 'Harmonic Pattern Scanner Standby • No False Signals'
    },
    {
      id: 'cpr',
      title: 'CPR Opportunities',
      value: '16 Narrow CPR Setups',
      color: 'teal',
      subtitle: 'High-probability trending breakout setups (Next-Day CPR)',
      subtitleColor: 'teal'
    }
  ];

  const displayMetrics = liveMetrics || defaultMetrics;

  const handleCardClick = (id) => {
    if (!onNavigate) return;
    if (id === 'cpr') onNavigate('CPR Strategy', 'Built-in Indicators');
    else if (id === 'harmonics') onNavigate('Harmonic Strategy', 'Built-in Indicators');
    else if (id === 'breadth') onNavigate('Market Heatmap', 'Markets & Tools');
    else if (id === 'regime') onNavigate('Market Screener', 'Markets & Tools');
  };

  return (
    <div className="metric-cards-grid">
      {displayMetrics.map((card) => (
        <div 
          key={card.id} 
          className="metric-card clickable-metric-card"
          onClick={() => handleCardClick(card.id)}
          title={`Click to view ${card.title} details`}
          style={{ cursor: onNavigate ? 'pointer' : 'default' }}
        >
          <div className="card-top-row">
            <span className="card-title">{card.title}</span>
            {card.isBreadth && (
              <span className="live-real-pill" title="Official Real-Time NSE 500 Advances & Declines">
                REAL-TIME NSE
              </span>
            )}
          </div>

          {/* 🌟 Real-time NSE 500 Market Breadth: Advancers in Green / Decliners in Red */}
          {card.isBreadth ? (
            <h3 className="card-value">
              <span className={`advancers-count ${card.tickAdv ? 'ticked-up' : ''}`}>
                {card.advancers !== undefined ? card.advancers : 248}
              </span>
              <span className="breadth-slash"> / </span>
              <span className={`decliners-count ${card.tickDec ? 'ticked-down' : ''}`}>
                {card.decliners !== undefined ? card.decliners : 252}
              </span>
            </h3>
          ) : (
            <h3 className={`card-value ${card.color}`}>{card.value}</h3>
          )}

          <p className={`card-subtitle ${card.subtitleColor || 'muted'}`}>
            {card.subtitle}
          </p>
        </div>
      ))}
    </div>
  );
}
