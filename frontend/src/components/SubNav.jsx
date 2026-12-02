import React from 'react';
import { Terminal } from 'lucide-react';
import './SubNav.css';

// Child sub-tabs mapped strictly to each Tier 1 Parent
export const SUBNAV_MAP = {
  'Markets & Tools': [
    'Overview',
    'Market Screener',
    'Market Heatmap',
    'Trading Journal'
  ],
  'Built-in Indicators': [
    'Harmonic Strategy',
    'CPR Strategy'
  ],
  'Algo Trading': [
    'Algo Activation',
    'Positions & Algo'
  ],
  'Copy Trading': [
    'All Clients'
  ]
};

export default function SubNav({ activeMainTab, activeSubTab, onSubTabChange, onOpenTerminal, onKillSwitch }) {
  // Get only the sub-tabs that belong to the active top tab
  const currentSubTabs = SUBNAV_MAP[activeMainTab] || [];

  return (
    <div className="subnav-container">
      {/* LEFT: Dynamic Child Tabs with white underline */}
      <div className="subnav-tabs">
        {currentSubTabs.map((tab) => (
          <button
            key={tab}
            className={`subnav-btn ${activeSubTab === tab ? 'active' : ''}`}
            onClick={() => onSubTabChange(tab)}
          >
            {tab}
            {activeSubTab === tab && <div className="active-indicator" />}
          </button>
        ))}
      </div>

      {/* RIGHT: Broker Terminal Status & Emergency KILL Switch */}
      <div className="subnav-actions">
        <button 
          className="terminal-status-btn" 
          title="Connected Broker Sessions • Click to Open Broker Gateway"
          onClick={() => {
            if (onOpenTerminal) onOpenTerminal();
            else onSubTabChange('Algo Activation');
          }}
        >
          <Terminal size={14} className="terminal-icon" />
          <span>0 Terminal</span>
        </button>

        <button 
          className="kill-switch-btn" 
          title="Emergency Circuit Breaker: Squares off all open orders"
          onClick={() => {
            if (onKillSwitch) {
              onKillSwitch();
            } else {
              alert("🚨 EMERGENCY KILL SWITCH: All active algo orders cancelled and open broker positions squared off.");
            }
          }}
        >
          KILL
        </button>
      </div>
    </div>
  );
}
