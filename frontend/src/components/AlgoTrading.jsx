import React, { useState } from 'react';
import {
  Shield, Zap, Power, CheckCircle2, AlertTriangle,
  RefreshCw, Play, Pause, Lock, Key,
  Server, Activity, Trash2
} from 'lucide-react';
import './AlgoTrading.css';

const SUPPORTED_BROKERS = [
  { id: 'zerodha', name: 'Zerodha Kite Connect', tag: 'Kite API v3' },
  { id: 'angelone', name: 'Angel One SmartAPI', tag: 'SmartAPI' },
  { id: 'dhan', name: 'Dhan HQ API', tag: 'DhanHQ v2' },
  { id: 'upstox', name: 'Upstox Pro API', tag: 'Upstox v2' },
  { id: 'fyers', name: 'Fyers API Bridge', tag: 'Fyers v3' }
];

export default function AlgoTrading({
  activeSubTab = 'Algo Activation',
  onSelectChart,
  customAlgos = [],
  liveWatchlist = [],
  onSetCustomAlgoStatus,
  onRemoveCustomAlgo
}) {
  const [brokerSession, setBrokerSession] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_broker_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [selectedBroker, setSelectedBroker] = useState('zerodha');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [clientId, setClientId] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState('');
  const [executionMode, setExecutionMode] = useState('paper');

  const handleConnectBroker = (e) => {
    e.preventDefault();
    if (!apiKey.trim() || !clientId.trim()) {
      setConnectionMessage('Please enter a valid Client ID and API Key.');
      return;
    }

    setIsConnecting(true);
    setConnectionMessage('');

    const brokerObj = SUPPORTED_BROKERS.find((b) => b.id === selectedBroker);
    const sessionData = {
      brokerId: selectedBroker,
      brokerName: brokerObj ? brokerObj.name : selectedBroker,
      clientId: clientId.trim(),
      apiKeyPrefix: `${apiKey.trim().slice(0, 4)}****`,
      hasSecret: Boolean(apiSecret.trim()),
      connectedAt: new Date().toLocaleTimeString('en-IN'),
      status: 'SAVED_LOCAL'
    };

    localStorage.setItem('algox_broker_session', JSON.stringify(sessionData));
    setBrokerSession(sessionData);
    setApiKey('');
    setApiSecret('');
    setIsConnecting(false);
    setConnectionMessage(
      `Saved ${sessionData.brokerName} credentials locally for Client ID ${sessionData.clientId}. Live broker order placement requires backend OAuth/API integration.`
    );
  };

  const handleDisconnectBroker = () => {
    localStorage.removeItem('algox_broker_session');
    setBrokerSession(null);
    setExecutionMode('paper');
    setConnectionMessage('Broker configuration cleared from browser storage.');
  };

  const handleCustomAlgoDecision = (item, decision) => {
    if (!onSetCustomAlgoStatus) return;
    onSetCustomAlgoStatus(item.symbol, decision);
  };

  const handleRemoveQueuedAlgo = (item) => {
    if (!onRemoveCustomAlgo) return;
    onRemoveCustomAlgo(item.symbol);
  };

  const handleKillSwitch = () => {
    customAlgos.forEach((a) => {
      if (a.status === 'active' && onSetCustomAlgoStatus) {
        onSetCustomAlgoStatus(a.symbol, 'paused');
      }
    });
    setExecutionMode('paper');
    setConnectionMessage('Emergency Kill Switch triggered: all queued watchlist algorithms set to paused.');
  };

  return (
    <div className="algo-page-container">
      {/* BROKER SESSION BANNER */}
      <div className="broker-session-banner-card">
        <div className="banner-left-info">
          <div className={`broker-status-icon-circle ${brokerSession ? 'connected' : 'disconnected'}`}>
            {brokerSession ? <CheckCircle2 size={22} /> : <Server size={22} />}
          </div>
          <div>
            <div className="broker-headline-row">
              <h2 className="broker-main-title">
                {brokerSession
                  ? `${brokerSession.brokerName} (${brokerSession.clientId})`
                  : 'Broker API Connection'}
              </h2>
              <span className={`broker-status-tag ${brokerSession ? 'connected' : 'disconnected'}`}>
                {brokerSession ? 'CONFIG SAVED (UI ONLY)' : 'NOT CONFIGURED'}
              </span>
            </div>
            <p className="broker-sub-desc">
              {brokerSession
                ? `Saved at ${brokerSession.connectedAt}. Note: Real live order routing requires connecting your broker's OAuth backend API.`
                : 'Connect your Indian stock broker API details below. No demo positions or simulated P&L are shown.'}
            </p>
          </div>
        </div>

        <div className="banner-right-actions">
          <div className="mode-toggle-pill">
            <button
              className={`mode-btn ${executionMode === 'paper' ? 'active' : ''}`}
              onClick={() => setExecutionMode('paper')}
              title="Paper watchlist queue only"
            >
              Paper Mode
            </button>
            <button
              className={`mode-btn live ${executionMode === 'live' ? 'active' : ''}`}
              onClick={() => {
                if (!brokerSession) {
                  setConnectionMessage('Save your broker API configuration first before selecting Live Mode.');
                  return;
                }
                setExecutionMode('live');
              }}
              title="Requires backend broker OAuth integration for live orders"
            >
              Live Broker
            </button>
          </div>

          {brokerSession && (
            <button className="disconnect-broker-btn" onClick={handleDisconnectBroker}>
              Disconnect
            </button>
          )}

          <button className="algo-kill-switch-btn" onClick={handleKillSwitch} title="Pause queued items">
            <Power size={14} />
            <span>KILL SWITCH</span>
          </button>
        </div>
      </div>

      {/* HONEST INTEGRATION NOTICE */}
      <div
        className="connection-status-msg"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          background: 'rgba(245, 158, 11, 0.1)',
          border: '1px solid rgba(245, 158, 11, 0.28)',
          color: '#fbbf24'
        }}
      >
        <AlertTriangle size={16} style={{ flexShrink: 0 }} />
        <span>
          <strong>Heads up:</strong> Broker connection here stores API fields in your browser for UI setup only.
          Real live order execution with Zerodha, Angel One, Dhan, Upstox, or Fyers is not active until official OAuth/order APIs are integrated on the backend.
        </span>
      </div>

      {/* BROKER CONNECT FORM */}
      {!brokerSession && (
        <div className="broker-connect-form-card">
          <div className="form-header">
            <div className="header-icon-box">
              <Key size={18} />
            </div>
            <div>
              <h3 className="form-title">Connect Your Broker Account</h3>
              <p className="form-sub">Enter your Broker Client ID, API Key, and optional API Secret / TOTP.</p>
            </div>
          </div>

          <form onSubmit={handleConnectBroker} className="broker-connect-grid">
            <div className="form-group">
              <label>Select Broker</label>
              <select
                value={selectedBroker}
                onChange={(e) => setSelectedBroker(e.target.value)}
                className="broker-select"
              >
                {SUPPORTED_BROKERS.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.tag})</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Client ID / Broker ID</label>
              <input
                type="text"
                placeholder="e.g. ZER1234 / ANGEL9876"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>API Key</label>
              <input
                type="text"
                placeholder="Enter broker API key..."
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>API Secret / TOTP Token</label>
              <input
                type="password"
                placeholder="Enter API secret or TOTP..."
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
              />
            </div>

            <div className="form-submit-group">
              <button type="submit" className="connect-submit-btn" disabled={isConnecting}>
                {isConnecting ? (
                  <>
                    <RefreshCw size={14} className="spinning" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Lock size={14} />
                    <span>Save Broker Config</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {connectionMessage && <div className="connection-status-msg">{connectionMessage}</div>}
        </div>
      )}

      {brokerSession && connectionMessage && (
        <div className="connection-status-msg">{connectionMessage}</div>
      )}

      {/* SUB-TAB 1: ALGO ACTIVATION WATCHLIST QUEUE (NO DUMMY STRATEGIES) */}
      {(activeSubTab === 'Algo Activation' || activeSubTab === 'AI Strategy Generator') && (
        <div className="watchlist-algo-queue-card">
          <div className="section-title-bar">
            <div className="title-left">
              <Zap size={18} className="zap-icon" />
              <div>
                <h3 className="section-h3">Watchlist Algo Queue</h3>
                <p className="queue-sub-text">
                  Real symbols you add from Overview (+ Algo) appear here with live market CPR data.
                </p>
              </div>
            </div>
            <span className="live-running-badge">
              {customAlgos.filter((a) => a.status === 'active').length} / {customAlgos.length} Marked Active
            </span>
          </div>

          {customAlgos.length === 0 ? (
            <div className="empty-algo-queue-box">
              No symbols queued yet. Go to <strong>Markets &amp; Tools → Overview</strong> and click <strong>+ Algo</strong> on any live stock row to queue it here.
            </div>
          ) : (
            <div className="queued-algos-grid">
              {customAlgos.map((item) => {
                const liveMatch = (liveWatchlist || []).find(
                  (w) => w.company === item.symbol || w.symbol === item.symbol
                );
                const displayPrice = liveMatch?.price || item.price || '-';
                const displayWidth = liveMatch?.raw_width !== undefined
                  ? `${Number(liveMatch.raw_width).toFixed(2)} pts`
                  : (liveMatch?.cpr_width || item.cpr_width || '-');
                const displayBc = liveMatch?.bc || item.bc || '-';
                const displayPivot = liveMatch?.pivot || item.pivot || '-';
                const displayTc = liveMatch?.tc || item.tc || '-';
                const isActivated = item.status === 'active';
                const isPaused = item.status === 'paused';

                return (
                  <div key={item.id || item.symbol} className={`queued-algo-item ${item.status || 'pending'}`}>
                    <div className="queued-item-header">
                      <div>
                        <div className="queued-sym-row">
                          <h4
                            className="queued-symbol"
                            style={{ cursor: onSelectChart ? 'pointer' : 'default' }}
                            onClick={() => onSelectChart && onSelectChart({
                              symbol: item.tv_symbol || `BSE:${item.symbol}`,
                              name: item.name,
                              price: displayPrice
                            })}
                          >
                            {item.symbol}
                          </h4>
                          <span className={`queued-status-pill ${item.status || 'pending'}`}>
                            {isActivated ? 'ACTIVE' : isPaused ? 'PAUSED' : 'QUEUED'}
                          </span>
                        </div>
                        <span className="queued-company-name">{item.name} • Added {item.addedAt}</span>
                      </div>
                      <div className="queued-price-block">
                        <strong>{displayPrice}</strong>
                        <small>CPR Width: {displayWidth}</small>
                      </div>
                    </div>

                    <div className="queued-cpr-strip">
                      <span>BC: ₹{displayBc}</span>
                      <span>P: ₹{displayPivot}</span>
                      <span>TC: ₹{displayTc}</span>
                    </div>

                    <p className="queued-playbook">{item.playbook}</p>

                    <div className="queued-actions-row">
                      <button
                        className={`queue-action-btn activate ${isActivated ? 'selected' : ''}`}
                        onClick={() => handleCustomAlgoDecision(item, 'active')}
                      >
                        <Play size={13} />
                        <span>{isActivated ? 'Activated' : 'Mark Active'}</span>
                      </button>
                      <button
                        className={`queue-action-btn deactivate ${isPaused ? 'selected' : ''}`}
                        onClick={() => handleCustomAlgoDecision(item, 'paused')}
                      >
                        <Pause size={13} />
                        <span>{isPaused ? 'Paused' : 'Pause'}</span>
                      </button>
                      <button
                        className="queue-remove-btn"
                        title={`Remove ${item.symbol} from queue`}
                        onClick={() => handleRemoveQueuedAlgo(item)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: POSITIONS (NO DUMMY ORDERS) */}
      {activeSubTab === 'Positions & Algo' && (
        <div className="positions-table-card">
          <div className="section-title-bar">
            <div className="title-left">
              <Activity size={18} className="activity-icon" />
              <h3 className="section-h3">Live Broker Positions</h3>
            </div>
          </div>
          <div className="empty-algo-queue-box">
            {brokerSession
              ? `No open broker orders for ${brokerSession.brokerName} (${brokerSession.clientId}). Live broker API order placement and position sync require backend OAuth integration.`
              : 'Connect a broker account with official backend API integration to view real open positions and orders.'}
          </div>
        </div>
      )}
    </div>
  );
}
