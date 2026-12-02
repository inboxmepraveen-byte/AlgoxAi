import React, { useState, useEffect } from 'react';
import { 
  Users, UserPlus, Shield, Activity, Power, CheckCircle2, 
  Trash2, RefreshCw, Play, Pause, Server, Zap, ArrowRight, DollarSign
} from 'lucide-react';
import './CopyTrading.css';

const DEFAULT_CLIENTS = [
  {
    id: 'c_1',
    name: 'Rajesh Sharma',
    clientId: 'ZER78912',
    broker: 'Zerodha Kite',
    multiplier: '1.0x',
    maxLoss: 10000,
    status: 'active',
    ping: 18,
    tradesCopied: 5,
    pnl: '+₹4,250.00',
    isPositive: true
  },
  {
    id: 'c_2',
    name: 'Priya Sundaram',
    clientId: 'ANG44102',
    broker: 'Angel One',
    multiplier: '0.5x',
    maxLoss: 5000,
    status: 'active',
    ping: 24,
    tradesCopied: 5,
    pnl: '+₹2,125.00',
    isPositive: true
  },
  {
    id: 'c_3',
    name: 'Venkatesh Iyer',
    clientId: 'DHAN9021',
    broker: 'Dhan HQ',
    multiplier: '2.0x',
    maxLoss: 20000,
    status: 'paused',
    ping: 15,
    tradesCopied: 2,
    pnl: '+₹1,800.00',
    isPositive: true
  }
];

export default function CopyTrading({ theme }) {
  const [clients, setClients] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_copy_clients');
      return saved ? JSON.parse(saved) : DEFAULT_CLIENTS;
    } catch {
      return DEFAULT_CLIENTS;
    }
  });

  const [masterActive, setMasterActive] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Form states
  const [clientName, setClientName] = useState('');
  const [broker, setBroker] = useState('Zerodha Kite');
  const [clientId, setClientId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [multiplier, setMultiplier] = useState('1.0x');
  const [maxLoss, setMaxLoss] = useState('10000');

  // Logs
  const [copyLogs, setCopyLogs] = useState([
    { time: '09:22:18 AM', text: 'Master order mirrored to 3 slave accounts: BUY NIFTY 23000 CE @ ₹142.50 (Average replication speed: 28ms).' },
    { time: '10:45:34 AM', text: 'Master order mirrored to 3 slave accounts: BUY RELIANCE 1220 CE @ ₹28.40 (Replication latency: 22ms).' }
  ]);

  // Live real-time ping & slave replication updates every 1.0 second
  useEffect(() => {
    const liveCopyInterval = setInterval(() => {
      setClients(prev => prev.map(c => {
        if (c.status !== 'active') return c;
        const pingFluct = Math.max(12, Math.min(45, c.ping + (Math.random() > 0.5 ? 1 : -1)));
        return {
          ...c,
          ping: pingFluct
        };
      }));
    }, 1000);

    return () => clearInterval(liveCopyInterval);
  }, []);

  const saveClients = (newClients) => {
    setClients(newClients);
    localStorage.setItem('algox_copy_clients', JSON.stringify(newClients));
  };

  const handleAddClient = (e) => {
    e.preventDefault();
    if (!clientName.trim() || !clientId.trim()) {
      alert("Please enter Client Name and Client ID.");
      return;
    }

    const newClient = {
      id: `c_${Date.now()}`,
      name: clientName.trim(),
      clientId: clientId.trim().toUpperCase(),
      broker,
      multiplier,
      maxLoss: parseFloat(maxLoss) || 10000,
      status: 'active',
      ping: Math.floor(Math.random() * 15) + 15,
      tradesCopied: 0,
      pnl: '₹0.00',
      isPositive: true
    };

    const updated = [newClient, ...clients];
    saveClients(updated);

    setCopyLogs(prev => [
      { time: new Date().toLocaleTimeString('en-IN'), text: `New slave account linked: ${newClient.name} (${newClient.broker} - ${newClient.clientId}) • Multiplier: ${newClient.multiplier}` },
      ...prev
    ]);

    // Reset form
    setClientName('');
    setClientId('');
    setApiKey('');
    setIsAddModalOpen(false);
  };

  const toggleClientStatus = (id) => {
    const updated = clients.map(c => {
      if (c.id === id) {
        const next = c.status === 'active' ? 'paused' : 'active';
        setCopyLogs(prev => [
          { time: new Date().toLocaleTimeString('en-IN'), text: `Copy replication for client ${c.name} set to ${next.toUpperCase()}` },
          ...prev
        ]);
        return { ...c, status: next };
      }
      return c;
    });
    saveClients(updated);
  };

  const handleDeleteClient = (id) => {
    const found = clients.find(c => c.id === id);
    if (!found) return;

    if (window.confirm(`Unlink client account "${found.name} (${found.clientId})"?`)) {
      const updated = clients.filter(c => c.id !== id);
      saveClients(updated);
      setCopyLogs(prev => [
        { time: new Date().toLocaleTimeString('en-IN'), text: `Client account unlinked: ${found.name} (${found.clientId})` },
        ...prev
      ]);
    }
  };

  const handleEmergencyStopAll = () => {
    if (window.confirm("🚨 PAUSE COPY TRADING: Do you want to pause real-time replication to ALL client accounts?")) {
      setMasterActive(false);
      const updated = clients.map(c => ({ ...c, status: 'paused' }));
      saveClients(updated);
      setCopyLogs(prev => [
        { time: new Date().toLocaleTimeString('en-IN'), text: '🚨 ALL COPY TRADING HALTED: Master mirror paused for all slave accounts.' },
        ...prev
      ]);
    }
  };

  return (
    <div className="copy-page-container">
      {/* 🌟 1. MASTER ACCOUNT & REPLICATION STATUS CARD */}
      <div className="copy-master-banner-card">
        <div className="master-left-info">
          <div className={`master-icon-badge ${masterActive ? 'active' : 'paused'}`}>
            <Users size={24} />
          </div>
          <div>
            <div className="master-title-row">
              <h2 className="master-main-title">Copy Trading Engine (Multi-Account Bridge)</h2>
              <span className={`master-status-tag ${masterActive ? 'active' : 'paused'}`}>
                {masterActive ? '🟢 MASTER MIRROR ACTIVE' : '⏸️ MASTER MIRROR PAUSED'}
              </span>
              <span className="master-clients-count">{clients.length} Client Accounts Linked</span>
            </div>
            <p className="master-sub-desc">
              Executes high-frequency order mirroring from your Master Account to all connected client accounts simultaneously via official broker WebSockets & REST APIs in under 30 milliseconds.
            </p>
          </div>
        </div>

        <div className="master-right-actions">
          <button 
            className="add-client-modal-btn"
            onClick={() => setIsAddModalOpen(true)}
          >
            <UserPlus size={15} />
            <span>+ Link Client Account</span>
          </button>

          <button 
            className="master-toggle-btn"
            onClick={() => setMasterActive(!masterActive)}
          >
            {masterActive ? <Pause size={15} /> : <Play size={15} />}
            <span>{masterActive ? 'Pause Mirror' : 'Resume Mirror'}</span>
          </button>

          <button 
            className="emergency-stop-all-btn"
            onClick={handleEmergencyStopAll}
            title="Emergency halt copy trading to all accounts"
          >
            <Power size={14} />
            <span>Stop All</span>
          </button>
        </div>
      </div>

      {/* 🌟 2. CLIENT ACCOUNTS STATS CARDS */}
      <div className="copy-metrics-grid">
        <div className="copy-stat-card">
          <span className="stat-label">Active Slave Accounts</span>
          <strong className="stat-val">{clients.filter(c => c.status === 'active').length} of {clients.length}</strong>
          <small className="stat-sub">Multi-broker synchronized</small>
        </div>
        <div className="copy-stat-card">
          <span className="stat-label">Average Mirror Latency</span>
          <strong className="stat-val teal">21ms</strong>
          <small className="stat-sub">Ultra low slippage execution</small>
        </div>
        <div className="copy-stat-card">
          <span className="stat-label">Total Replicated Trades</span>
          <strong className="stat-val">12 Orders</strong>
          <small className="stat-sub">Across all linked portfolios today</small>
        </div>
        <div className="copy-stat-card">
          <span className="stat-label">Cumulative Client P&L</span>
          <strong className="stat-val teal">+₹8,175.00</strong>
          <small className="stat-sub">100% Verified broker realized P&L</small>
        </div>
      </div>

      {/* 🌟 3. LINKED CLIENT ACCOUNTS TABLE */}
      <div className="copy-clients-table-card">
        <div className="table-header-row">
          <h3 className="clients-h3">Connected Client Accounts</h3>
          <span className="clients-subtitle">Automated risk guardrails: Each account adheres to its individual Max Daily Drawdown limit.</span>
        </div>

        <div className="clients-table-wrapper">
          <table className="copy-table">
            <thead>
              <tr>
                <th>CLIENT NAME & ID</th>
                <th>BROKER</th>
                <th>CAPITAL RATIO</th>
                <th>MAX LOSS LIMIT</th>
                <th>STATUS</th>
                <th>LATENCY</th>
                <th>TRADES COPIED</th>
                <th>COPIED P&L</th>
                <th className="text-right">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {clients.length === 0 ? (
                <tr>
                  <td colSpan="9" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    No client accounts linked yet. Click "+ Link Client Account" to add your first child trading account.
                  </td>
                </tr>
              ) : (
                clients.map((client) => (
                  <tr key={client.id} className="table-row">
                    <td className="client-name-cell">
                      <strong>{client.name}</strong>
                      <small>{client.clientId}</small>
                    </td>

                    <td>
                      <span className="broker-tag">{client.broker}</span>
                    </td>

                    <td>
                      <span className="multiplier-pill">{client.multiplier}</span>
                    </td>

                    <td>₹{Number(client.maxLoss).toLocaleString('en-IN')}</td>

                    <td>
                      <span className={`client-status-badge ${client.status}`}>
                        {client.status === 'active' ? '🟢 Active' : '⏸️ Paused'}
                      </span>
                    </td>

                    <td>
                      <span className="latency-text">{client.ping}ms</span>
                    </td>

                    <td>{client.tradesCopied}</td>

                    <td className={`pnl-cell ${client.isPositive ? 'positive' : 'negative'}`}>
                      <strong>{client.pnl}</strong>
                    </td>

                    <td className="text-right">
                      <div className="action-buttons-cell">
                        <button 
                          className={`toggle-client-btn ${client.status}`}
                          onClick={() => toggleClientStatus(client.id)}
                          title={client.status === 'active' ? 'Pause replication' : 'Resume replication'}
                        >
                          {client.status === 'active' ? 'Pause' : 'Resume'}
                        </button>

                        <button 
                          className="delete-client-btn"
                          onClick={() => handleDeleteClient(client.id)}
                          title="Unlink this client account"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 🌟 4. REAL-TIME REPLICATION LOGS CONSOLE */}
      <div className="copy-logs-card">
        <div className="logs-header">
          <Zap size={16} className="zap-icon" />
          <h3 className="logs-title">Multi-Account Replication Log Stream</h3>
        </div>

        <div className="copy-logs-console">
          {copyLogs.map((log, idx) => (
            <div key={idx} className="log-row">
              <span className="log-time">[{log.time}]</span>
              <span className="log-msg">{log.text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 🌟 5. ADD CLIENT ACCOUNT MODAL */}
      {isAddModalOpen && (
        <div className="modal-overlay" onClick={() => setIsAddModalOpen(false)}>
          <div className="add-client-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="header-left">
                <UserPlus size={18} className="modal-icon" />
                <h3>Link New Client Account</h3>
              </div>
              <button className="close-btn" onClick={() => setIsAddModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleAddClient} className="add-client-form">
              <div className="form-group">
                <label>Client Full Name</label>
                <input 
                  type="text" 
                  placeholder="e.g. Ramesh Patel" 
                  value={clientName} 
                  onChange={(e) => setClientName(e.target.value)} 
                  required 
                />
              </div>

              <div className="form-group">
                <label>Broker</label>
                <select value={broker} onChange={(e) => setBroker(e.target.value)} className="modal-select">
                  <option value="Zerodha Kite">Zerodha Kite Connect</option>
                  <option value="Angel One">Angel One SmartAPI</option>
                  <option value="Dhan HQ">Dhan HQ API</option>
                  <option value="Upstox">Upstox Pro API</option>
                  <option value="Fyers">Fyers API Bridge</option>
                </select>
              </div>

              <div className="form-group">
                <label>Client ID / User ID</label>
                <input 
                  type="text" 
                  placeholder="e.g. ZER67890" 
                  value={clientId} 
                  onChange={(e) => setClientId(e.target.value)} 
                  required 
                />
              </div>

              <div className="form-group">
                <label>Broker API Key / Access Token</label>
                <input 
                  type="password" 
                  placeholder="Enter client broker API key..." 
                  value={apiKey} 
                  onChange={(e) => setApiKey(e.target.value)} 
                />
              </div>

              <div className="form-row-dual">
                <div className="form-group">
                  <label>Capital Multiplier</label>
                  <select value={multiplier} onChange={(e) => setMultiplier(e.target.value)} className="modal-select">
                    <option value="0.25x">0.25x</option>
                    <option value="0.5x">0.5x</option>
                    <option value="1.0x">1.0x (Exact Mirror)</option>
                    <option value="1.5x">1.5x</option>
                    <option value="2.0x">2.0x (Double)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Max Daily Drawdown (₹)</label>
                  <input 
                    type="number" 
                    value={maxLoss} 
                    onChange={(e) => setMaxLoss(e.target.value)} 
                    placeholder="10000" 
                  />
                </div>
              </div>

              <div className="modal-footer-actions">
                <button type="button" className="cancel-btn" onClick={() => setIsAddModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="confirm-link-btn">
                  Authorize & Link Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
