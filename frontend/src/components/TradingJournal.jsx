import React, { useState, useEffect } from 'react';
import { 
  Plus, Download, Trash2, Edit2, Filter, Search, TrendingUp, TrendingDown,
  DollarSign, CheckCircle2, XCircle, AlertCircle, Calendar, Clock, BookOpen,
  PieChart, Tag, ArrowUpRight, ArrowDownRight, RefreshCw, X
} from 'lucide-react';
import './TradingJournal.css';

// Initial baseline trades matching the exact user's reference Excel spreadsheet
const INITIAL_TRADES = [
  {
    id: 'tr-1',
    date: '01-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 06 OCT 22550 CALL',
    quantity: 65,
    entryTime: '09:37 AM',
    buyPrice: 145.3,
    buyValue: 9445,
    exitTime: '10:14 AM',
    sellPrice: 147.0,
    sellValue: 9555,
    pnl: 110,
    charges: 70,
    netPnl: 40,
    review: 'Mixed CPR',
    tag: 'cpr'
  },
  {
    id: 'tr-2',
    date: '06-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 13 OCT 22700 CALL',
    quantity: 65,
    entryTime: '09:57 AM',
    buyPrice: 172.7,
    buyValue: 11225,
    exitTime: '10:08 AM',
    sellPrice: 156.0,
    sellValue: 8619,
    pnl: -1157,
    charges: 72,
    netPnl: -1229,
    review: 'Entry taken before the candle close above the 10 EMA',
    tag: 'mistake'
  },
  {
    id: 'tr-3',
    date: '08-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 13 OCT 22450 PUT',
    quantity: 65,
    entryTime: '10:40 AM',
    buyPrice: 135.0,
    buyValue: 8775,
    exitTime: '11:22 AM',
    sellPrice: 154.0,
    sellValue: 10019,
    pnl: 1244,
    charges: 70,
    netPnl: 1174,
    review: 'Narrow CPR',
    tag: 'cpr'
  },
  {
    id: 'tr-4',
    date: '12-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 19 OCT 22500 CALL',
    quantity: 65,
    entryTime: '10:15 AM',
    buyPrice: 189.75,
    buyValue: 12334,
    exitTime: '10:29 AM',
    sellPrice: 176.0,
    sellValue: 11440,
    pnl: -969,
    charges: 75,
    netPnl: -1044,
    review: 'RB Market fell from R1 to the pivot, touched the 10 EMA',
    tag: 'mistake'
  },
  {
    id: 'tr-5',
    date: '14-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 19 OCT 22500 CALL',
    quantity: 65,
    entryTime: '09:45 AM',
    buyPrice: 169.25,
    buyValue: 11001,
    exitTime: '09:53 AM',
    sellPrice: 152.0,
    sellValue: 9880,
    pnl: -1192,
    charges: 71,
    netPnl: -1263,
    review: 'RB Market with cpr width of 144 points which is very wide',
    tag: 'mistake'
  },
  {
    id: 'tr-6',
    date: '15-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 19 OCT 22700 CALL',
    quantity: 65,
    entryTime: '09:29 AM',
    buyPrice: 156.4,
    buyValue: 10166,
    exitTime: '09:52 AM',
    sellPrice: 194.0,
    sellValue: 12610,
    pnl: 2444,
    charges: 75,
    netPnl: 2369,
    review: 'Narrow CPR',
    tag: 'cpr'
  },
  {
    id: 'tr-7',
    date: '19-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 27 OCT 23000 PUT',
    quantity: 65,
    entryTime: '09:29 AM',
    buyPrice: 201.2,
    buyValue: 13078,
    exitTime: '09:31 AM',
    sellPrice: 186.0,
    sellValue: 12084,
    pnl: -1070,
    charges: 76,
    netPnl: -1146,
    review: 'Took entry on the S1 breakout in RB with all confirmation',
    tag: 'mistake'
  },
  {
    id: 'tr-8',
    date: '21-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 27 OCT 23100 CALL',
    quantity: 65,
    entryTime: '09:37 AM',
    buyPrice: 178.3,
    buyValue: 11590,
    exitTime: '09:47 AM',
    sellPrice: 162.0,
    sellValue: 10530,
    pnl: -1132,
    charges: 73,
    netPnl: -1205,
    review: 'RB MARKET - Took trade in R1 breakout with all confirmation',
    tag: 'mistake'
  },
  {
    id: 'tr-9',
    date: '23-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 27 OCT 22600 PUT',
    quantity: 65,
    entryTime: '10:08 AM',
    buyPrice: 155.85,
    buyValue: 10130,
    exitTime: '10:17 AM',
    sellPrice: 206.95,
    sellValue: 13451,
    pnl: 3321,
    charges: 78,
    netPnl: 3243,
    review: 'Narrow CPR',
    tag: 'cpr'
  },
  {
    id: 'tr-10',
    date: '26-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 03 NOV 22700 CALL',
    quantity: 65,
    entryTime: '10:39 AM',
    buyPrice: 242.7,
    buyValue: 15775,
    exitTime: '11:00 AM',
    sellPrice: 245.0,
    sellValue: 15925,
    pnl: 149,
    charges: 84,
    netPnl: 65,
    review: 'Narrow CPR (Great move happened before this entry)',
    tag: 'cpr'
  },
  {
    id: 'tr-11',
    date: '28-10-2026',
    symbol: 'NIFTY',
    contract: 'NIFTY 03 NOV 22550 PUT',
    quantity: 65,
    entryTime: '10:07 AM',
    buyPrice: 219.0,
    buyValue: 14235,
    exitTime: '10:07 AM',
    sellPrice: 205.0,
    sellValue: 13325,
    pnl: -990,
    charges: 78,
    netPnl: -1068,
    review: 'Narrow CPR (Entry on S2 break)',
    tag: 'cpr'
  }
];

export default function TradingJournal({ theme }) {
  // Load trades from localStorage or use initial baseline
  const [trades, setTrades] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_trading_journal_v2');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn("Could not load saved journal:", e);
    }
    return INITIAL_TRADES;
  });

  // Filter States
  const [outcomeFilter, setOutcomeFilter] = useState('All'); // 'All', 'Wins', 'Losses', 'Breakeven'
  const [symbolFilter, setSymbolFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  // New Trade Form State
  const [formData, setFormData] = useState({
    date: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
    symbol: 'NIFTY',
    contract: '',
    quantity: 65,
    entryTime: '09:30 AM',
    buyPrice: '',
    exitTime: '09:50 AM',
    sellPrice: '',
    charges: 70,
    review: '',
    tag: 'cpr'
  });

  // Save trades to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('algox_trading_journal_v2', JSON.stringify(trades));
    } catch (e) {
      console.warn("Could not save journal:", e);
    }
  }, [trades]);

  // Derived Calculations
  const totalTrades = trades.length;
  const winningTrades = trades.filter(t => t.pnl > 200);
  const losingTrades = trades.filter(t => t.pnl < 0);
  const breakevenTrades = trades.filter(t => t.pnl >= 0 && t.pnl <= 200);

  const winCount = winningTrades.length;
  const lossCount = losingTrades.length;
  const winRate = totalTrades > 0 ? Math.round((winCount / totalTrades) * 100) : 0;

  const grossPnl = trades.reduce((acc, t) => acc + (t.pnl || 0), 0);
  const totalCharges = trades.reduce((acc, t) => acc + (t.charges || 0), 0);
  const netPnl = trades.reduce((acc, t) => acc + ((t.netPnl !== undefined ? t.netPnl : (t.pnl - t.charges)) || 0), 0);

  const grossWins = winningTrades.reduce((acc, t) => acc + t.pnl, 0);
  const grossLosses = Math.abs(losingTrades.reduce((acc, t) => acc + t.pnl, 0));
  const profitFactor = grossLosses > 0 ? (grossWins / grossLosses).toFixed(2) : grossWins > 0 ? '∞' : '0.00';

  const avgTrade = totalTrades > 0 ? Math.round(netPnl / totalTrades) : 0;

  // Filtered trades
  const filteredTrades = trades.filter((t) => {
    if (outcomeFilter === 'Wins' && t.pnl <= 200) return false;
    if (outcomeFilter === 'Losses' && t.pnl >= 0) return false;
    if (outcomeFilter === 'Breakeven' && (t.pnl < 0 || t.pnl > 200)) return false;

    if (symbolFilter !== 'All' && t.symbol !== symbolFilter) return false;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const contractMatch = t.contract && t.contract.toLowerCase().includes(q);
      const reviewMatch = t.review && t.review.toLowerCase().includes(q);
      const symbolMatch = t.symbol && t.symbol.toLowerCase().includes(q);
      if (!contractMatch && !reviewMatch && !symbolMatch) return false;
    }

    return true;
  });

  // Handle New Trade Submission
  const handleSaveTrade = (e) => {
    e.preventDefault();
    const qty = parseInt(formData.quantity, 10) || 65;
    const bp = parseFloat(formData.buyPrice) || 0;
    const sp = parseFloat(formData.sellPrice) || 0;
    const chg = parseFloat(formData.charges) || 70;

    const bVal = Math.round(qty * bp);
    const sVal = Math.round(qty * sp);
    const rawPnl = sVal - bVal;
    const net = rawPnl - chg;

    const newTrade = {
      id: 'tr-' + Date.now(),
      date: formData.date || '28-10-2026',
      symbol: formData.symbol.toUpperCase(),
      contract: formData.contract || `${formData.symbol} OPTION`,
      quantity: qty,
      entryTime: formData.entryTime,
      buyPrice: bp,
      buyValue: bVal,
      exitTime: formData.exitTime,
      sellPrice: sp,
      sellValue: sVal,
      pnl: rawPnl,
      charges: chg,
      netPnl: net,
      review: formData.review || 'Logged trade',
      tag: formData.tag || 'cpr'
    };

    setTrades([newTrade, ...trades]);
    setIsModalOpen(false);
    setFormData({
      date: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
      symbol: 'NIFTY',
      contract: '',
      quantity: 65,
      entryTime: '09:30 AM',
      buyPrice: '',
      exitTime: '09:50 AM',
      sellPrice: '',
      charges: 70,
      review: '',
      tag: 'cpr'
    });
  };

  const handleDeleteTrade = (id) => {
    if (window.confirm("Are you sure you want to delete this trade from your journal?")) {
      setTrades(trades.filter(t => t.id !== id));
    }
  };

  // Export to CSV matching the exact Excel format
  const exportToCSV = () => {
    const headers = [
      'DATE', 'SYMBOL', 'CONTRACT', 'QUANTITY', 'ENTRY TIME', 
      'BUY PRICE', 'BUY VALUE', 'EXIT TIME', 'SELL PRICE', 'SELL VALUE', 
      'P&L', 'CHARGES', 'NET P&L', 'REVIEW'
    ];
    const rows = trades.map(t => [
      `"${t.date}"`,
      `"${t.symbol}"`,
      `"${t.contract}"`,
      t.quantity,
      `"${t.entryTime}"`,
      t.buyPrice,
      t.buyValue,
      `"${t.exitTime}"`,
      t.sellPrice,
      t.sellValue,
      t.pnl,
      t.charges,
      t.netPnl !== undefined ? t.netPnl : (t.pnl - t.charges),
      `"${(t.review || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `AlgoX_Trading_Journal_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="trading-journal-page">
      {/* 🌟 1. JOURNAL HEADER BAR */}
      <div className="journal-header-row">
        <div className="journal-title-area">
          <div className="journal-breadcrumb">
            <BookOpen size={14} className="journal-icon" />
            <span>Markets & Tools / Trading Journal</span>
          </div>
          <div className="journal-heading-group">
            <h1 className="journal-h1">Trading Performance Journal</h1>
            <span className="journal-badge">{trades.length} Trades Logged</span>
          </div>
        </div>

        <div className="journal-header-actions">
          <button 
            className="journal-export-btn"
            onClick={exportToCSV}
            title="Download Excel CSV Spreadsheet"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button 
            className="journal-add-btn"
            onClick={() => setIsModalOpen(true)}
          >
            <Plus size={15} />
            <span>Log New Trade</span>
          </button>
        </div>
      </div>

      {/* 🌟 2. PERFORMANCE METRIC CARDS */}
      <div className="journal-metrics-grid">
        {/* Net P&L Card */}
        <div className={`metric-card ${netPnl >= 0 ? 'profit' : 'loss'}`}>
          <div className="metric-header">
            <span className="metric-title">Net Realized P&L</span>
            {netPnl >= 0 ? <TrendingUp size={16} className="trend-icon green" /> : <TrendingDown size={16} className="trend-icon red" />}
          </div>
          <div className="metric-value-row">
            <span className={`metric-main-val ${netPnl >= 0 ? 'positive' : 'negative'}`}>
              {netPnl >= 0 ? `+₹${netPnl.toLocaleString('en-IN')}` : `-₹${Math.abs(netPnl).toLocaleString('en-IN')}`}
            </span>
          </div>
          <div className="metric-sub-row">
            <span>Gross: ₹{grossPnl.toLocaleString('en-IN')} • Charges: ₹{totalCharges}</span>
          </div>
        </div>

        {/* Win Rate Card */}
        <div className="metric-card">
          <div className="metric-header">
            <span className="metric-title">Win Rate</span>
            <CheckCircle2 size={16} className="trend-icon green" />
          </div>
          <div className="metric-value-row">
            <span className="metric-main-val win-val">{winRate}%</span>
          </div>
          <div className="metric-sub-row">
            <span className="win-pill">{winCount} Wins</span>
            <span className="loss-pill">{lossCount} Losses</span>
            <span className="be-pill">{breakevenTrades.length} BE</span>
          </div>
        </div>

        {/* Profit Factor */}
        <div className="metric-card">
          <div className="metric-header">
            <span className="metric-title">Profit Factor</span>
            <PieChart size={16} className="trend-icon purple" />
          </div>
          <div className="metric-value-row">
            <span className="metric-main-val">{profitFactor}</span>
          </div>
          <div className="metric-sub-row">
            <span>Wins: ₹{grossWins.toLocaleString('en-IN')} / Losses: ₹{grossLosses.toLocaleString('en-IN')}</span>
          </div>
        </div>

        {/* Average Trade */}
        <div className="metric-card">
          <div className="metric-header">
            <span className="metric-title">Avg Return / Trade</span>
            <DollarSign size={16} className="trend-icon teal" />
          </div>
          <div className="metric-value-row">
            <span className={`metric-main-val ${avgTrade >= 0 ? 'positive' : 'negative'}`}>
              {avgTrade >= 0 ? `+₹${avgTrade}` : `-₹${Math.abs(avgTrade)}`}
            </span>
          </div>
          <div className="metric-sub-row">
            <span>Based on {totalTrades} completed executions</span>
          </div>
        </div>
      </div>

      {/* 🌟 3. FILTERS & SEARCH ROW */}
      <div className="journal-controls-bar">
        {/* Outcome Filter Chips */}
        <div className="outcome-chips">
          {['All', 'Wins', 'Losses', 'Breakeven'].map((opt) => (
            <button 
              key={opt}
              className={`outcome-chip ${outcomeFilter === opt ? 'active' : ''} ${opt.toLowerCase()}`}
              onClick={() => setOutcomeFilter(opt)}
            >
              <span>{opt}</span>
              {opt === 'All' && <span className="chip-count">{trades.length}</span>}
              {opt === 'Wins' && <span className="chip-count">{winCount}</span>}
              {opt === 'Losses' && <span className="chip-count">{lossCount}</span>}
              {opt === 'Breakeven' && <span className="chip-count">{breakevenTrades.length}</span>}
            </button>
          ))}
        </div>

        {/* Symbol Dropdown Filter */}
        <div className="symbol-filter-box">
          <span className="filter-label">Symbol:</span>
          <select 
            value={symbolFilter} 
            onChange={(e) => setSymbolFilter(e.target.value)}
            className="journal-select"
          >
            <option value="All">All Symbols</option>
            <option value="NIFTY">NIFTY</option>
            <option value="BANKNIFTY">BANKNIFTY</option>
            <option value="FINNIFTY">FINNIFTY</option>
            <option value="SENSEX">SENSEX</option>
          </select>
        </div>

        {/* Search Input */}
        <div className="journal-search-box">
          <Search size={14} className="journal-search-icon" />
          <input 
            type="text"
            placeholder="Search contracts, CPR setup, review..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="journal-search-input"
          />
          {searchQuery && (
            <button className="clear-search-btn" onClick={() => setSearchQuery('')}>✕</button>
          )}
        </div>
      </div>

      {/* 🌟 4. EXCEL REFERENCE SPREADSHEET TABLE */}
      <div className="journal-table-card">
        <div className="journal-table-scroll">
          <table className="journal-table">
            <thead>
              <tr className="excel-th-row">
                <th className="th-date">DATE</th>
                <th className="th-symbol">SYMBOL</th>
                <th className="th-contract">CONTRACT</th>
                <th className="th-num">QUANTITY</th>
                <th className="th-time">ENTRY TIME</th>
                <th className="th-num">BUY PRICE</th>
                <th className="th-num">BUY VALUE</th>
                <th className="th-time">EXIT TIME</th>
                <th className="th-num">SELL PRICE</th>
                <th className="th-num">SELL VALUE</th>
                <th className="th-pnl">P&L</th>
                <th className="th-num">CHARGES</th>
                <th className="th-num">NET P&L</th>
                <th className="th-review">REVIEW / SETUP / MISTAKES</th>
                <th className="th-actions">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {filteredTrades.length === 0 ? (
                <tr>
                  <td colSpan={15} className="empty-journal-td">
                    <div className="empty-state">
                      <AlertCircle size={28} className="empty-icon" />
                      <span>No trades match your active filters.</span>
                      <button 
                        className="reset-journal-filter-btn"
                        onClick={() => {
                          setOutcomeFilter('All');
                          setSymbolFilter('All');
                          setSearchQuery('');
                        }}
                      >
                        Reset Filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredTrades.map((t) => {
                  const net = t.netPnl !== undefined ? t.netPnl : (t.pnl - t.charges);
                  
                  // Color highlight logic matching user's Excel sheet:
                  // Profit (> 200) -> Solid Green
                  // Breakeven (0 to 200) -> Yellow
                  // Loss (< 0) -> Solid Red
                  let pnlCellClass = 'pnl-green';
                  if (t.pnl < 0) {
                    pnlCellClass = 'pnl-red';
                  } else if (t.pnl >= 0 && t.pnl <= 200) {
                    pnlCellClass = 'pnl-yellow';
                  }

                  const isMistake = t.review && (
                    t.review.toLowerCase().includes('entry taken before') ||
                    t.review.toLowerCase().includes('rb market') ||
                    t.pnl < 0
                  );

                  return (
                    <tr key={t.id} className="journal-row">
                      {/* DATE */}
                      <td className="td-date">{t.date}</td>

                      {/* SYMBOL */}
                      <td className="td-symbol">
                        <span className="symbol-badge">{t.symbol}</span>
                      </td>

                      {/* CONTRACT */}
                      <td className="td-contract">
                        <span className="contract-name">{t.contract}</span>
                      </td>

                      {/* QUANTITY */}
                      <td className="td-num tabular">{t.quantity}</td>

                      {/* ENTRY TIME */}
                      <td className="td-time tabular">{t.entryTime}</td>

                      {/* BUY PRICE */}
                      <td className="td-num tabular">₹{Number(t.buyPrice).toFixed(2)}</td>

                      {/* BUY VALUE */}
                      <td className="td-num tabular">₹{Number(t.buyValue).toLocaleString('en-IN')}</td>

                      {/* EXIT TIME */}
                      <td className="td-time tabular">{t.exitTime}</td>

                      {/* SELL PRICE */}
                      <td className="td-num tabular">₹{Number(t.sellPrice).toFixed(2)}</td>

                      {/* SELL VALUE */}
                      <td className="td-num tabular">₹{Number(t.sellValue).toLocaleString('en-IN')}</td>

                      {/* P&L (Solid Green / Yellow / Red from User's Excel) */}
                      <td className={`td-pnl ${pnlCellClass}`}>
                        <span className="pnl-text">
                          {t.pnl >= 0 ? `+${t.pnl}` : t.pnl}
                        </span>
                      </td>

                      {/* CHARGES */}
                      <td className="td-num tabular">₹{t.charges}</td>

                      {/* NET P&L */}
                      <td className="td-num tabular">
                        <span className={`net-pnl-val ${net >= 0 ? 'pos' : 'neg'}`}>
                          {net >= 0 ? `+₹${net}` : `-₹${Math.abs(net)}`}
                        </span>
                      </td>

                      {/* REVIEW */}
                      <td className="td-review">
                        <div className={`review-pill ${isMistake ? 'review-warning' : 'review-normal'}`}>
                          <span>{t.review}</span>
                        </div>
                      </td>

                      {/* ACTION */}
                      <td className="td-actions">
                        <button 
                          className="trade-delete-btn"
                          onClick={() => handleDeleteTrade(t.id)}
                          title="Delete trade entry"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 🌟 5. LOG NEW TRADE MODAL */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-box">
                <Plus size={16} className="modal-icon" />
                <h3>Log Trade in Journal</h3>
              </div>
              <button className="modal-close-btn" onClick={() => setIsModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveTrade} className="modal-form">
              <div className="form-grid">
                {/* Date */}
                <div className="form-group">
                  <label>Date (DD-MM-YYYY)</label>
                  <input 
                    type="text" 
                    value={formData.date} 
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                  />
                </div>

                {/* Symbol */}
                <div className="form-group">
                  <label>Symbol</label>
                  <select 
                    value={formData.symbol} 
                    onChange={(e) => setFormData({ ...formData, symbol: e.target.value })}
                  >
                    <option value="NIFTY">NIFTY</option>
                    <option value="BANKNIFTY">BANKNIFTY</option>
                    <option value="FINNIFTY">FINNIFTY</option>
                    <option value="SENSEX">SENSEX</option>
                  </select>
                </div>

                {/* Contract Name */}
                <div className="form-group full-width">
                  <label>Contract Name (e.g. NIFTY 03 NOV 22550 CALL)</label>
                  <input 
                    type="text" 
                    placeholder="e.g. NIFTY 03 NOV 22550 CALL"
                    value={formData.contract} 
                    onChange={(e) => setFormData({ ...formData, contract: e.target.value })}
                    required
                  />
                </div>

                {/* Quantity */}
                <div className="form-group">
                  <label>Quantity / Lots</label>
                  <input 
                    type="number" 
                    value={formData.quantity} 
                    onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                    required
                  />
                </div>

                {/* Charges */}
                <div className="form-group">
                  <label>Brokerage & Charges (₹)</label>
                  <input 
                    type="number" 
                    value={formData.charges} 
                    onChange={(e) => setFormData({ ...formData, charges: e.target.value })}
                    required
                  />
                </div>

                {/* Entry Time */}
                <div className="form-group">
                  <label>Entry Time (e.g. 09:37 AM)</label>
                  <input 
                    type="text" 
                    value={formData.entryTime} 
                    onChange={(e) => setFormData({ ...formData, entryTime: e.target.value })}
                    required
                  />
                </div>

                {/* Buy Price */}
                <div className="form-group">
                  <label>Buy Price (₹)</label>
                  <input 
                    type="number" 
                    step="0.05"
                    placeholder="145.30"
                    value={formData.buyPrice} 
                    onChange={(e) => setFormData({ ...formData, buyPrice: e.target.value })}
                    required
                  />
                </div>

                {/* Exit Time */}
                <div className="form-group">
                  <label>Exit Time (e.g. 10:14 AM)</label>
                  <input 
                    type="text" 
                    value={formData.exitTime} 
                    onChange={(e) => setFormData({ ...formData, exitTime: e.target.value })}
                    required
                  />
                </div>

                {/* Sell Price */}
                <div className="form-group">
                  <label>Sell Price (₹)</label>
                  <input 
                    type="number" 
                    step="0.05"
                    placeholder="147.00"
                    value={formData.sellPrice} 
                    onChange={(e) => setFormData({ ...formData, sellPrice: e.target.value })}
                    required
                  />
                </div>

                {/* Review Notes */}
                <div className="form-group full-width">
                  <label>Review / Strategy Notes / Mistakes</label>
                  <textarea 
                    rows="3"
                    placeholder="e.g. Narrow CPR entry on S2 break with EMA confirmation"
                    value={formData.review} 
                    onChange={(e) => setFormData({ ...formData, review: e.target.value })}
                  />
                </div>
              </div>

              {/* Live Preview Box */}
              {formData.buyPrice && formData.sellPrice && (
                <div className="form-preview-card">
                  <div className="preview-item">
                    <span>Buy Value:</span>
                    <strong>₹{Math.round((formData.quantity || 65) * formData.buyPrice).toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="preview-item">
                    <span>Sell Value:</span>
                    <strong>₹{Math.round((formData.quantity || 65) * formData.sellPrice).toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="preview-item">
                    <span>Gross P&L:</span>
                    <strong className={((formData.sellPrice - formData.buyPrice) * (formData.quantity || 65)) >= 0 ? 'pos' : 'neg'}>
                      {((formData.sellPrice - formData.buyPrice) * (formData.quantity || 65)) >= 0 ? '+' : ''}
                      ₹{Math.round((formData.sellPrice - formData.buyPrice) * (formData.quantity || 65)).toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>
              )}

              <div className="modal-actions">
                <button type="button" className="btn-cancel" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-submit">
                  Save to Journal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
