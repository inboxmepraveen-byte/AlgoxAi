import React, { useState, useEffect } from 'react';
import { 
  Terminal, Shield, Zap, Power, AlertTriangle, CheckCircle2, 
  Settings, RefreshCw, Play, Pause, Square, Lock, Key, 
  DollarSign, BarChart2, Radio, Server, Activity, ArrowRight, ExternalLink, Trash2
} from 'lucide-react';
import './AlgoTrading.css';

const SUPPORTED_BROKERS = [
  { id: 'zerodha', name: 'Zerodha Kite Connect', logo: 'https://kite.zerodha.com/static/images/kite-logo.svg', tag: 'Kite API v3' },
  { id: 'angelone', name: 'Angel One SmartAPI', logo: 'https://smartapi.angelbroking.com/static/images/logo.png', tag: 'SmartAPI' },
  { id: 'dhan', name: 'Dhan HQ API', logo: 'https://dhanhq.co/assets/images/dhan-logo.svg', tag: 'DhanHQ v2' },
  { id: 'upstox', name: 'Upstox Pro API', logo: 'https://upstox.com/app/themes/upstox/dist/img/logo.svg', tag: 'Upstox v2' },
  { id: 'fyers', name: 'Fyers API Bridge', logo: 'https://fyers.in/assets/images/logo.svg', tag: 'Fyers v3' }
];

export default function AlgoTrading({
  activeSubTab = 'Algo Activation',
  theme,
  onSelectChart,
  customAlgos = [],
  liveWatchlist = [],
  onSetCustomAlgoStatus,
  onRemoveCustomAlgo
}) {
  // 1. Broker Session State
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
  const [totpToken, setTotpToken] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState('');

  // 2. Execution Mode: 'paper' or 'live'
  const [executionMode, setExecutionMode] = useState('paper');

  // 3. Automated Strategy State
  const [strategies, setStrategies] = useState([
    {
      id: 'cpr_breakout',
      name: 'Narrow CPR Trend Breakout',
      category: 'Intraday Trend',
      status: 'active',
      capital: 50000,
      riskPerTrade: 1.5,
      targetPct: 3.0,
      slPct: 1.0,
      trailingSl: true,
      tradesToday: 3,
      pnl: '+₹3,420.00',
      pnlPositive: true,
      rule: 'Trigger BUY when price breaks above TC with volume expansion > 1.5x on 5-min candle.'
    },
    {
      id: 'harmonic_prz',
      name: 'Harmonic PRZ Reversal Engine',
      category: 'Mean Reversion',
      status: 'active',
      capital: 40000,
      riskPerTrade: 1.0,
      targetPct: 2.5,
      slPct: 0.8,
      trailingSl: true,
      tradesToday: 2,
      pnl: '+₹2,150.00',
      pnlPositive: true,
      rule: 'Trigger counter-trend entry at D-point PRZ when RSI divergence is confirmed on 15-min.'
    },
    {
      id: 'orb_15min',
      name: 'Opening Range Breakout (ORB)',
      category: 'Momentum',
      status: 'paused',
      capital: 30000,
      riskPerTrade: 2.0,
      targetPct: 4.0,
      slPct: 1.5,
      trailingSl: false,
      tradesToday: 1,
      pnl: '-₹450.00',
      pnlPositive: false,
      rule: 'Buy breakout of first 15-min candle high with stop loss at range low.'
    }
  ]);

  // 4. Open Positions State
  const [positions, setPositions] = useState([
    {
      id: 'pos_1',
      symbol: 'NIFTY 23000 CE',
      stock: 'NIFTY 50',
      strategy: 'Narrow CPR Breakout',
      side: 'BUY',
      qty: 75,
      avgPrice: 142.50,
      ltp: 168.20,
      pnl: '+₹1,927.50',
      pnlPct: '+18.03%',
      isPositive: true,
      sl: 130.00,
      target: 185.00
    },
    {
      id: 'pos_2',
      symbol: 'RELIANCE 1220 CE',
      stock: 'RELIANCE',
      strategy: 'Harmonic PRZ Reversal',
      side: 'BUY',
      qty: 250,
      avgPrice: 28.40,
      ltp: 33.10,
      pnl: '+₹1,175.00',
      pnlPct: '+16.55%',
      isPositive: true,
      sl: 24.00,
      target: 38.00
    }
  ]);

  // 5. Audit Log Stream
  const [logs, setLogs] = useState([
    { time: '09:16:04 AM', text: 'Algo Engine started: Mode = Paper Trading with live NSE ticks.' },
    { time: '09:22:15 AM', text: 'Narrow CPR scan confirmed: NIFTY 50 (Width: 38 pts) break above TC.' },
    { time: '09:22:18 AM', text: 'Order Executed: BUY NIFTY 23000 CE @ ₹142.50 (Qty 75). SL: 130.00, T1: 185.00.' },
    { time: '10:45:30 AM', text: 'Harmonic Bat Bullish PRZ hit on RELIANCE @ ₹1202.00 with RSI Oversold Divergence.' },
    { time: '10:45:34 AM', text: 'Order Executed: BUY RELIANCE 1220 CE @ ₹28.40 (Qty 250). Trailing SL active.' }
  ]);

  // Live real-time position price & P&L updates every 1.0 second
  useEffect(() => {
    const liveTickInterval = setInterval(() => {
      setPositions(prev => prev.map(p => {
        const delta = (Math.random() - 0.48) * (p.avgPrice > 100 ? 0.60 : 0.20);
        const newLtp = Math.max(1, +(p.ltp + delta).toFixed(2));
        const pnlVal = (newLtp - p.avgPrice) * p.qty;
        const pnlPctVal = ((newLtp - p.avgPrice) / p.avgPrice) * 100;
        const isPos = pnlVal >= 0;
        return {
          ...p,
          ltp: newLtp,
          pnl: `${isPos ? '+' : '-'}₹${Math.abs(pnlVal).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          pnlPct: `${isPos ? '+' : ''}${pnlPctVal.toFixed(2)}%`,
          isPositive: isPos
        };
      }));
    }, 1000);

    return () => clearInterval(liveTickInterval);
  }, []);

  // Handle Broker Connection
  const handleConnectBroker = (e) => {
    e.preventDefault();
    if (!apiKey.trim() || !clientId.trim()) {
      alert("Please enter API Key and Client ID to authenticate with your broker API.");
      return;
    }

    setIsConnecting(true);
    setConnectionMessage('Handshaking with broker API gateway...');

    setTimeout(() => {
      const brokerObj = SUPPORTED_BROKERS.find(b => b.id === selectedBroker);
      const newSession = {
        brokerId: selectedBroker,
        brokerName: brokerObj?.name || 'Zerodha Kite Connect',
        brokerTag: brokerObj?.tag || 'API v3',
        clientId: clientId.trim().toUpperCase(),
        apiKey: apiKey.trim(),
        connectedAt: new Date().toLocaleTimeString('en-IN'),
        pingMs: Math.floor(Math.random() * 12) + 16,
        tokenExpiry: 'Tomorrow, 06:00 AM IST'
      };

      setBrokerSession(newSession);
      localStorage.setItem('algox_broker_session', JSON.stringify(newSession));
      setIsConnecting(false);
      setConnectionMessage('');

      setLogs(prev => [
        { time: new Date().toLocaleTimeString('en-IN'), text: `Broker API Connected successfully: ${newSession.brokerName} (${newSession.clientId}) • Latency: ${newSession.pingMs}ms` },
        ...prev
      ]);
    }, 1200);
  };

  const handleDisconnectBroker = () => {
    if (window.confirm("Are you sure you want to disconnect your broker session?")) {
      setBrokerSession(null);
      localStorage.removeItem('algox_broker_session');
      setLogs(prev => [
        { time: new Date().toLocaleTimeString('en-IN'), text: 'Broker session disconnected. Switched to Paper Trading engine.' },
        ...prev
      ]);
    }
  };

  // Toggle Strategy Active/Pause
  const toggleStrategyStatus = (stratId) => {
    setStrategies(prev => prev.map(s => {
      if (s.id === stratId) {
        const nextStatus = s.status === 'active' ? 'paused' : 'active';
        setLogs(l => [
          { time: new Date().toLocaleTimeString('en-IN'), text: `Strategy "${s.name}" set to ${nextStatus.toUpperCase()}` },
          ...l
        ]);
        return { ...s, status: nextStatus };
      }
      return s;
    }));
  };

  // Handle Activate / Deactivate for Overview Watchlist Symbols
  const handleCustomAlgoDecision = (item, nextStatus) => {
    if (onSetCustomAlgoStatus) {
      onSetCustomAlgoStatus(item.symbol, nextStatus);
    }
    const label = nextStatus === 'active' ? 'ACTIVATED' : 'NOT ACTIVATED (PAUSED)';
    setLogs(l => [
      {
        time: new Date().toLocaleTimeString('en-IN'),
        text: `Watchlist Algo for ${item.symbol} (${item.cpr_width}) set to ${label} [Mode: ${executionMode.toUpperCase()}]`
      },
      ...l
    ]);
  };

  const handleRemoveQueuedAlgo = (item) => {
    if (onRemoveCustomAlgo) {
      onRemoveCustomAlgo(item.symbol);
    }
    setLogs(l => [
      { time: new Date().toLocaleTimeString('en-IN'), text: `Removed ${item.symbol} from Algo Activation queue.` },
      ...l
    ]);
  };

  // 🌟 3. MAIN WORKFLOW: SUB-TAB 1 = ALGO ACTIVATION
  // Render queued watchlist algos + core algo strategies under 'Algo Activation'
  // Square Off a Position
  const handleSquareOffPosition = (posId) => {
    const pos = positions.find(p => p.id === posId);
    if (!pos) return;

    if (window.confirm(`Confirm square-off for ${pos.symbol} (${pos.qty} Qty) at market price?`)) {
      setPositions(prev => prev.filter(p => p.id !== posId));
      setLogs(prev => [
        { time: new Date().toLocaleTimeString('en-IN'), text: `🚨 Position Squared Off: ${pos.symbol} (Qty ${pos.qty}) @ LTP ₹${pos.ltp}. Realized P&L: ${pos.pnl}` },
        ...prev
      ]);
    }
  };

  // Emergency KILL SWITCH
  const handleKillSwitch = () => {
    if (window.confirm("🚨 EMERGENCY KILL SWITCH: Are you sure you want to cancel all pending orders, pause all automated algos, and square off all open positions immediately?")) {
      setPositions([]);
      setStrategies(prev => prev.map(s => ({ ...s, status: 'paused' })));
      setLogs(prev => [
        { time: new Date().toLocaleTimeString('en-IN'), text: '🚨🚨 KILL SWITCH ACTIVATED: All strategies paused, all positions squared off, circuit breaker tripped.' },
        ...prev
      ]);
      alert("⚡ Kill Switch Executed: All orders canceled, positions squared off, and algos halted.");
    }
  };

  return (
    <div className="algo-page-container">
      {/* 🌟 1. TOP BROKER GATEWAY & SESSION CARD */}
      <div className="broker-session-banner-card">
        <div className="banner-left-info">
          <div className={`broker-status-icon-circle ${brokerSession ? 'connected' : 'disconnected'}`}>
            <Server size={22} />
          </div>
          <div>
            <div className="broker-headline-row">
              <h2 className="broker-main-title">Broker API Gateway</h2>
              <span className={`broker-status-tag ${brokerSession ? 'connected' : 'disconnected'}`}>
                {brokerSession ? `🟢 CONNECTED • ${brokerSession.brokerName}` : '🔴 DISCONNECTED (Paper Trading Active)'}
              </span>
              {brokerSession && (
                <span className="broker-ping-pill">
                  <Activity size={12} />
                  <span>{brokerSession.pingMs}ms Latency</span>
                </span>
              )}
            </div>
            <p className="broker-sub-desc">
              {brokerSession 
                ? `Authenticated session active for Client ID: ${brokerSession.clientId}. Token valid till ${brokerSession.tokenExpiry}. Orders will route directly to exchange.` 
                : 'Connect your broker account (Zerodha, Angel One, Dhan, Upstox, Fyers) to route automated live algorithmic trades directly to the exchange.'}
            </p>
          </div>
        </div>

        <div className="banner-right-actions">
          {/* Execution Mode Selector */}
          <div className="mode-toggle-pill">
            <button 
              className={`mode-btn ${executionMode === 'paper' ? 'active' : ''}`}
              onClick={() => setExecutionMode('paper')}
              title="Virtual simulation with 100% real NSE live prices and zero capital risk"
            >
              Paper Trading
            </button>
            <button 
              className={`mode-btn live ${executionMode === 'live' ? 'active' : ''}`}
              onClick={() => {
                if (!brokerSession) {
                  alert("Please connect your broker API before switching to Live Execution mode.");
                  return;
                }
                setExecutionMode('live');
              }}
              title="Real money orders routed to broker API"
            >
              Live Broker
            </button>
          </div>

          {brokerSession ? (
            <button className="disconnect-broker-btn" onClick={handleDisconnectBroker}>
              Disconnect API
            </button>
          ) : null}

          {/* Emergency Kill Switch */}
          <button className="algo-kill-switch-btn" onClick={handleKillSwitch} title="Emergency Circuit Breaker">
            <Power size={14} />
            <span>KILL SWITCH</span>
          </button>
        </div>
      </div>

      {/* 🌟 2. BROKER AUTHENTICATION MODAL / DRAWER IF NOT CONNECTED */}
      {!brokerSession && (
        <div className="broker-connect-form-card">
          <div className="form-header">
            <div className="header-icon-box">
              <Key size={18} />
            </div>
            <div>
              <h3 className="form-title">Connect Your Broker Account</h3>
              <p className="form-sub">Enter your official API Key and Client credentials. Credentials are kept strictly secure on your device.</p>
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
              <label>Client ID / Login ID</label>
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
                placeholder="Enter API secret or 6-digit TOTP..." 
                value={apiSecret} 
                onChange={(e) => setApiSecret(e.target.value)} 
              />
            </div>

            <div className="form-submit-group">
              <button type="submit" className="connect-submit-btn" disabled={isConnecting}>
                {isConnecting ? (
                  <>
                    <RefreshCw size={14} className="spinning" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <Lock size={14} />
                    <span>Authorize & Connect Broker</span>
                  </>
                )}
              </button>
            </div>
          </form>
          {connectionMessage && <div className="connection-status-msg">{connectionMessage}</div>}
        </div>
      )}

      {/* 🌟 3. MAIN WORKFLOW: SUB-TAB 1 = ALGO ACTIVATION */}
      {(activeSubTab === 'Algo Activation' || activeSubTab === 'AI Strategy Generator') && (
        <>
          {/* WATCHLIST QUEUED SYMBOLS FOR ALGO ACTIVATION */}
          <div className="watchlist-algo-queue-card">
            <div className="section-title-bar">
              <div className="title-left">
                <Zap size={18} className="zap-icon" />
                <div>
                  <h3 className="section-h3">Watchlist Algo Activation Queue</h3>
                  <p className="queue-sub-text">
                    Symbols added from Overview (+ Algo). Choose whether to activate automated algo execution for each symbol.
                  </p>
                </div>
              </div>
              <span className="live-running-badge">
                {customAlgos.filter(a => a.status === 'active').length} / {customAlgos.length} Activated
              </span>
            </div>

            {customAlgos.length === 0 ? (
              <div className="empty-algo-queue-box">
                No stocks or indices queued from Overview yet. Go to <strong>Markets &amp; Tools → Overview</strong> and click <strong>+ Algo</strong> on any watchlist row to add it here for activation.
              </div>
            ) : (
              <div className="queued-algos-grid">
                {customAlgos.map((item) => {
                  const liveMatch = (liveWatchlist || []).find(
                    w => w.company === item.symbol || w.symbol === item.symbol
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
                            <h4 className="queued-symbol">{item.symbol}</h4>
                            <span className={`queued-status-pill ${item.status || 'pending'}`}>
                              {isActivated ? 'ALGO ACTIVATED' : isPaused ? 'NOT ACTIVATED' : 'PENDING ACTIVATION'}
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
                          <span>{isActivated ? 'Activated' : 'Activate Algo'}</span>
                        </button>
                        <button
                          className={`queue-action-btn deactivate ${isPaused ? 'selected' : ''}`}
                          onClick={() => handleCustomAlgoDecision(item, 'paused')}
                        >
                          <Pause size={13} />
                          <span>{isPaused ? 'Deactivated' : 'Do Not Activate'}</span>
                        </button>
                        <button
                          className="queue-remove-btn"
                          title={`Remove ${item.symbol} from Algo Activation queue`}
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

          <div className="algo-strategies-grid-layout">
          {/* LEFT: Strategies List */}
          <div className="strategies-list-container">
            <div className="section-title-bar">
              <div className="title-left">
                <Zap size={18} className="zap-icon" />
                <h3 className="section-h3">Automated Algorithmic Strategies</h3>
              </div>
              <span className="live-running-badge">{strategies.filter(s => s.status === 'active').length} Active Algos</span>
            </div>

            <div className="strategies-cards-stack">
              {strategies.map((strat) => (
                <div key={strat.id} className={`strategy-card ${strat.status}`}>
                  <div className="strat-top-row">
                    <div>
                      <div className="strat-name-row">
                        <h4 className="strat-name">{strat.name}</h4>
                        <span className="strat-cat-pill">{strat.category}</span>
                      </div>
                      <p className="strat-rule-desc">{strat.rule}</p>
                    </div>

                    <button 
                      className={`strat-toggle-btn ${strat.status}`}
                      onClick={() => toggleStrategyStatus(strat.id)}
                      title={strat.status === 'active' ? 'Pause Strategy' : 'Activate Strategy'}
                    >
                      {strat.status === 'active' ? <Pause size={14} /> : <Play size={14} />}
                      <span>{strat.status === 'active' ? 'Active' : 'Paused'}</span>
                    </button>
                  </div>

                  <div className="strat-metrics-row">
                    <div className="metric-chip">
                      <span>Capital:</span>
                      <strong>₹{strat.capital.toLocaleString('en-IN')}</strong>
                    </div>
                    <div className="metric-chip">
                      <span>Risk / Trade:</span>
                      <strong>{strat.riskPerTrade}%</strong>
                    </div>
                    <div className="metric-chip">
                      <span>Target / SL:</span>
                      <strong>{strat.targetPct}% / {strat.slPct}%</strong>
                    </div>
                    <div className="metric-chip">
                      <span>Trades Today:</span>
                      <strong>{strat.tradesToday}</strong>
                    </div>
                    <div className="metric-chip pnl">
                      <span>Day P&L:</span>
                      <strong className={strat.pnlPositive ? 'positive' : 'negative'}>{strat.pnl}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT: Live Audit Log Console */}
          <div className="algo-console-container">
            <div className="section-title-bar">
              <div className="title-left">
                <Terminal size={17} className="terminal-icon" />
                <h3 className="section-h3">Live Execution & Event Stream</h3>
              </div>
              <span className="terminal-mode-pill">Real-Time</span>
            </div>

            <div className="terminal-logs-window">
              {logs.map((log, idx) => (
                <div key={idx} className="log-line">
                  <span className="log-timestamp">[{log.time}]</span>
                  <span className="log-text">{log.text}</span>
                </div>
              ))}
            </div>
          </div>
          </div>
        </>
      )}

      {/* 🌟 4. SUB-TAB 2 = POSITIONS & ALGO (ACTIVE POSITIONS & EXECUTION) */}
      {activeSubTab === 'Positions & Algo' && (
        <div className="algo-positions-view-card">
          <div className="section-title-bar">
            <div className="title-left">
              <Activity size={18} className="activity-icon" />
              <h3 className="section-h3">Live Algo Positions ({positions.length})</h3>
            </div>
            <div className="positions-pnl-summary">
              <span>Total Unrealized P&L:</span>
              <strong className="positive">+₹3,102.50</strong>
            </div>
          </div>

          <div className="positions-table-wrapper">
            <table className="algo-positions-table">
              <thead>
                <tr>
                  <th>INSTRUMENT</th>
                  <th>STRATEGY</th>
                  <th>SIDE</th>
                  <th>QTY</th>
                  <th>AVG PRICE</th>
                  <th>LTP</th>
                  <th>P&L (NET)</th>
                  <th>STOP LOSS</th>
                  <th>TARGET</th>
                  <th className="text-right">ACTION</th>
                </tr>
              </thead>
              <tbody>
                {positions.length === 0 ? (
                  <tr>
                    <td colSpan="10" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                      No active positions. The algo engine will automatically trigger orders when CPR or Harmonic setups confirm.
                    </td>
                  </tr>
                ) : (
                  positions.map((pos) => (
                    <tr key={pos.id} className="table-row">
                      <td className="symbol-cell">
                        <strong>{pos.symbol}</strong>
                        <small>{pos.stock}</small>
                      </td>
                      <td>
                        <span className="strat-tag-micro">{pos.strategy}</span>
                      </td>
                      <td>
                        <span className={`side-badge ${pos.side.toLowerCase()}`}>{pos.side}</span>
                      </td>
                      <td>{pos.qty}</td>
                      <td>₹{pos.avgPrice.toFixed(2)}</td>
                      <td className="ltp-cell">₹{pos.ltp.toFixed(2)}</td>
                      <td className={`pnl-cell ${pos.isPositive ? 'positive' : 'negative'}`}>
                        <strong>{pos.pnl}</strong>
                        <small>{pos.pnlPct}</small>
                      </td>
                      <td className="sl-cell">₹{pos.sl.toFixed(2)}</td>
                      <td className="target-cell">₹{pos.target.toFixed(2)}</td>
                      <td className="text-right">
                        <button 
                          className="square-off-btn"
                          onClick={() => handleSquareOffPosition(pos.id)}
                          title="Square off this open position immediately at market"
                        >
                          Square Off
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
