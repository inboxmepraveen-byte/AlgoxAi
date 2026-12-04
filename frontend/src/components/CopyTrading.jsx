import React, { useState } from 'react';
import {
  Users, UserPlus, AlertTriangle, Trash2, Play, Pause
} from 'lucide-react';
import './CopyTrading.css';

export default function CopyTrading() {
  const [clients, setClients] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_copy_clients_real');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [masterActive, setMasterActive] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [clientName, setClientName] = useState('');
  const [broker, setBroker] = useState('Zerodha Kite');
  const [clientId, setClientId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [multiplier, setMultiplier] = useState('1.0x');
  const [maxLoss, setMaxLoss] = useState('10000');

  const saveClients = (newClients) => {
    setClients(newClients);
    localStorage.setItem('algox_copy_clients_real', JSON.stringify(newClients));
  };

  const handleAddClient = (e) => {
    e.preventDefault();
    if (!clientName.trim() || !clientId.trim()) return;

    const newClient = {
      id: `c_${Date.now()}`,
      name: clientName.trim(),
      clientId: clientId.trim().toUpperCase(),
      broker,
      hasApiKey: Boolean(apiKey.trim()),
      multiplier,
      maxLoss: Number(maxLoss) || 10000,
      status: 'active'
    };

    saveClients([...clients, newClient]);
    setClientName('');
    setClientId('');
    setApiKey('');
    setIsAddModalOpen(false);
  };

  const toggleClientStatus = (id) => {
    const updated = clients.map((c) => {
      if (c.id !== id) return c;
      return { ...c, status: c.status === 'active' ? 'paused' : 'active' };
    });
    saveClients(updated);
  };

  const handleDeleteClient = (id) => {
    saveClients(clients.filter((c) => c.id !== id));
  };

  return (
    <div className="copy-page-container">
      {/* HEADER BANNER */}
      <div className="copy-master-banner-card">
        <div className="master-left-info">
          <div className={`master-icon-badge ${masterActive ? 'active' : 'paused'}`}>
            <Users size={22} />
          </div>
          <div>
            <div className="master-title-row">
              <h2 className="master-main-title">Copy Trading Bridge</h2>
              <span className={`master-status-tag ${masterActive ? 'active' : 'paused'}`}>
                {masterActive ? 'BRIDGE ARMED (UI)' : 'STANDBY'}
              </span>
              <span className="master-clients-count">
                {clients.length} Client Account{clients.length === 1 ? '' : 's'}
              </span>
            </div>
            <p className="master-sub-desc">
              Link child broker client IDs for configuration. Demo accounts, fake latency, and fake copied P&amp;L have been removed.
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
            {masterActive ? <Pause size={14} /> : <Play size={14} />}
            <span>{masterActive ? 'Pause Bridge' : 'Arm Bridge'}</span>
          </button>
        </div>
      </div>

      {/* HONEST NOTICE */}
      <div
        className="connection-status-msg"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '12px 16px',
          borderRadius: '10px',
          background: 'rgba(245, 158, 11, 0.1)',
          border: '1px solid rgba(245, 158, 11, 0.28)',
          color: '#fbbf24',
          fontSize: '13px'
        }}
      >
        <AlertTriangle size={16} style={{ flexShrink: 0 }} />
        <span>
          <strong>Heads up:</strong> Linking a Client ID here saves the account configuration in your browser only.
          Real cross-account trade mirroring requires server-side broker OAuth sessions and exchange order APIs.
        </span>
      </div>

      {/* LINKED CLIENT ACCOUNTS TABLE */}
      <div className="copy-clients-table-card">
        <div className="table-header-row">
          <div>
            <h3 className="clients-h3">Connected Child Broker Accounts</h3>
            <span className="clients-subtitle">Manage client IDs, brokers, capital multipliers, and daily drawdown limits</span>
          </div>
        </div>

        <div className="clients-table-wrapper">
          <table className="copy-table">
            <thead>
              <tr>
                <th>CLIENT NAME &amp; ID</th>
                <th>BROKER</th>
                <th>CAPITAL RATIO</th>
                <th>MAX LOSS LIMIT</th>
                <th>API CREDENTIAL</th>
                <th>STATUS</th>
                <th className="text-right">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {clients.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    No client accounts linked yet. Click <strong>+ Link Client Account</strong> above to add one.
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

                    <td>{client.hasApiKey ? 'Key Provided' : 'Client ID Only'}</td>

                    <td>
                      <span className={`client-status-badge ${client.status}`}>
                        {client.status === 'active' ? 'Active' : 'Paused'}
                      </span>
                    </td>

                    <td className="text-right">
                      <div className="action-buttons-cell">
                        <button
                          className={`toggle-client-btn ${client.status}`}
                          onClick={() => toggleClientStatus(client.id)}
                        >
                          {client.status === 'active' ? 'Pause' : 'Resume'}
                        </button>

                        <button
                          className="delete-client-btn"
                          onClick={() => handleDeleteClient(client.id)}
                          title="Remove this client account"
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

      {/* ADD CLIENT ACCOUNT MODAL */}
      {isAddModalOpen && (
        <div className="modal-overlay" onClick={() => setIsAddModalOpen(false)}>
          <div className="add-client-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="header-left">
                <UserPlus size={18} className="modal-icon" />
                <h3>Link Client Account</h3>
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
                <label>Client ID / Broker ID</label>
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
                  Save Client Link
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
