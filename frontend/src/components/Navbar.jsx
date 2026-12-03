import React, { useState, useEffect, useRef } from 'react';
import { 
  Search, Moon, Sun, Bell, Sliders, Settings, 
  Wallet, Receipt, Landmark, Headphones, FileText, ChevronRight 
} from 'lucide-react';
import { 
  BankModal, WalletModal, OrdersModal, SupportModal, 
  ReportsModal, SystemStatusModal, NotificationsPopover 
} from './ProfileModals';
import { API_BASE_URL } from '../config';
import './Navbar.css';

const DEFAULT_BANK_ACCOUNTS = [
  {
    id: 'bank_1',
    bankName: 'HDFC Bank',
    accountNumber: '•••• 4892',
    fullAccountNumber: '5010029841892',
    ifsc: 'HDFC0000060',
    branch: 'Fort Branch, Mumbai',
    accountType: 'Savings',
    isPrimary: true,
    status: 'VERIFIED',
    verifiedAt: '01 Nov 2026'
  }
];

const DEFAULT_TRANSACTIONS = [
  {
    id: 'TXN109823',
    type: 'DEPOSIT',
    amount: 25000,
    method: 'UPI (praveenanand940@oksbi)',
    status: 'SUCCESS',
    date: '01 Nov 2026, 09:15 AM'
  }
];

export default function Navbar({ activeMainTab, onMainTabChange, onGoHome, theme, onToggleTheme, onSelectStock, currentUser, onLogout }) {
  const displayName = (currentUser?.full_name || 'Trader').trim();
  const displayEmail = currentUser?.email || '';
  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'AL';
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  // Profile Modals State
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [isOrdersModalOpen, setIsOrdersModalOpen] = useState(false);
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);
  const [isReportsModalOpen, setIsReportsModalOpen] = useState(false);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);

  // Persistent User Funds & Bank Accounts
  const [walletBalance, setWalletBalance] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_user_wallet');
      return saved ? parseFloat(saved) : 25000.00;
    } catch {
      return 25000.00;
    }
  });

  const [bankAccounts, setBankAccounts] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_bank_accounts');
      return saved ? JSON.parse(saved) : DEFAULT_BANK_ACCOUNTS;
    } catch {
      return DEFAULT_BANK_ACCOUNTS;
    }
  });

  const [transactions, setTransactions] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_wallet_txs');
      return saved ? JSON.parse(saved) : DEFAULT_TRANSACTIONS;
    } catch {
      return DEFAULT_TRANSACTIONS;
    }
  });

  const primaryBank = bankAccounts.find(b => b.isPrimary) || bankAccounts[0];

  const handleUpdateBalance = (newBal) => {
    setWalletBalance(newBal);
    localStorage.setItem('algox_user_wallet', String(newBal));
  };

  const handleSaveBankAccounts = (newAccounts) => {
    setBankAccounts(newAccounts);
    localStorage.setItem('algox_bank_accounts', JSON.stringify(newAccounts));
  };

  const handleAddTransaction = (newTx) => {
    const updated = [newTx, ...transactions];
    setTransactions(updated);
    localStorage.setItem('algox_wallet_txs', JSON.stringify(updated));
  };

  const searchRef = useRef(null);
  const inputRef = useRef(null);
  const profileRef = useRef(null);

  const navTabs = [
    'Markets & Tools',
    'Built-in Indicators',
    'Algo Trading',
    'Copy Trading'
  ];

  // 1. Live Stock Search across all 501+ NSE Stocks with Debounce
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setIsSearchOpen(false);
      setIsSearching(false);
      setHighlightedIndex(-1);
      return;
    }

    setIsSearching(true);
    const debounceTimer = setTimeout(() => {
      fetch(`${API_BASE_URL}/api/v1/search/?q=${encodeURIComponent(searchQuery)}`)
        .then((res) => {
          if (!res.ok) throw new Error("Search failed: " + res.status);
          return res.json();
        })
        .then((data) => {
          setSearchResults(Array.isArray(data) ? data : []);
          setIsSearchOpen(true);
          setIsSearching(false);
          setHighlightedIndex(-1);
        })
        .catch((err) => {
          console.error("Search error:", err);
          setIsSearching(false);
        });
    }, 150);

    return () => clearTimeout(debounceTimer);
  }, [searchQuery]);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Click outside to close popups
  useEffect(() => {
    function handleClickOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setIsProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleStockClick = (stock) => {
    setSearchQuery('');
    setIsSearchOpen(false);
    if (onSelectStock) {
      onSelectStock({
        symbol: stock.tv_symbol || `BSE:${stock.symbol}`,
        name: stock.name || stock.symbol,
        price: stock.price,
        change: stock.change,
        isPositive: stock.isPositive
      });
    }
  };

  const handleInputKeyDown = (e) => {
    if (!isSearchOpen || searchResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? searchResults.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < searchResults.length) {
        handleStockClick(searchResults[highlightedIndex]);
      } else if (searchResults.length > 0) {
        handleStockClick(searchResults[0]);
      }
    } else if (e.key === 'Escape') {
      setIsSearchOpen(false);
    }
  };

  return (
    <header className="navbar-container">
      {/* LEFT: Logo & Tier 1 Domain Tabs */}
      <div className="navbar-left">
        <div
          className="logo-badge"
          title="AlgoX AI — Go to Overview"
          role="button"
          tabIndex={0}
          style={{ cursor: 'pointer' }}
          onClick={() => onGoHome && onGoHome()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && onGoHome) {
              e.preventDefault();
              onGoHome();
            }
          }}
        >
          <img src="/logo.jpg" alt="AlgoX AI Bear and Bull Logo" className="logo-img" />
          <span className="logo-brand-text">AlgoX<span className="logo-accent">AI</span></span>
        </div>

        <nav className="navbar-tabs">
          {navTabs.map((tab) => (
            <button
              key={tab}
              className={`nav-tab-btn ${activeMainTab === tab ? 'active' : ''}`}
              onClick={() => onMainTabChange(tab)}
            >
              {tab}
            </button>
          ))}
        </nav>
      </div>

      {/* CENTER: Live Stock Search with Dropdown Recommendations & Logo */}
      <div className="navbar-center" ref={searchRef}>
        <div className="search-bar-wrapper">
          <Search size={15} className="navbar-search-icon" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search stocks, indices, F&O, algorithms..."
            className="search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => searchQuery && setIsSearchOpen(true)}
            onKeyDown={handleInputKeyDown}
          />
          {searchQuery ? (
            <button 
              className="navbar-search-clear" 
              onClick={() => { setSearchQuery(''); setIsSearchOpen(false); }}
              title="Clear search"
            >
              ✕
            </button>
          ) : (
            <kbd className="search-shortcut">Ctrl+K</kbd>
          )}
        </div>

        {/* Live Search Recommendations */}
        {isSearchOpen && (
          <div className="search-dropdown">
            <div className="search-dropdown-header">
              <span>{isSearching ? 'Searching Live Exchanges...' : `Matches for "${searchQuery}"`}</span>
              <span className="search-count-badge">{searchResults.length} results</span>
            </div>

            {searchResults.length === 0 && !isSearching ? (
              <div className="search-empty-state">
                <span>No live NSE stocks or indices matching <strong>"{searchQuery}"</strong></span>
              </div>
            ) : (
              searchResults.map((stock, idx) => {
                const isSelected = highlightedIndex === idx;
                const isPos = stock.isPositive !== undefined ? stock.isPositive : (stock.raw_change >= 0);
                
                return (
                  <div 
                    key={stock.symbol + idx} 
                    className={`search-result-item ${isSelected ? 'highlighted' : ''}`}
                    onClick={() => handleStockClick(stock)}
                  >
                    <div className="search-result-left">
                      {/* Logo on Left */}
                      <div className="search-logo-container">
                        <img 
                          src={stock.logo_url || `https://api.dharun.dev/v1/logos/${stock.symbol}`} 
                          alt={stock.symbol} 
                          className="search-logo-img"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            const fallback = e.currentTarget.parentElement?.querySelector('.search-logo-fallback');
                            if (fallback) fallback.style.display = 'flex';
                          }}
                        />
                        <div className="search-logo-fallback">
                          {stock.symbol.slice(0, 2)}
                        </div>
                      </div>

                      {/* Stock Symbol & Company Full Name */}
                      <div className="stock-info">
                        <div className="stock-symbol-row">
                          <span className="stock-symbol">{stock.symbol}</span>
                          <span className="stock-setup-tag">{stock.setup || stock.sector}</span>
                        </div>
                        <span className="stock-company">{stock.name}</span>
                      </div>
                    </div>

                    {/* Stock Price & Live Change on Right */}
                    <div className="stock-meta">
                      <span className="stock-price">{stock.price}</span>
                      <span className={`stock-change ${isPos ? 'positive' : 'negative'}`}>
                        {stock.change}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* RIGHT: Actions, Theme Switcher & Profile Dropdown */}
      <div className="navbar-right">
        {/* Real Bank Account Quick Action Pill */}
        <button 
          className="bank-quick-pill-btn"
          title="Manage linked real bank account & payment gateway"
          onClick={() => setIsBankModalOpen(true)}
        >
          <Landmark size={14} className="bank-pill-icon" />
          <span className="bank-pill-text">
            {primaryBank ? `${primaryBank.bankName} (${primaryBank.accountNumber})` : 'Link Bank Account'}
          </span>
          <span className="bank-pill-badge">VERIFIED</span>
        </button>

        <button 
          className="icon-btn" 
          title="System Diagnostics & Server Status"
          onClick={() => setIsStatusModalOpen(true)}
        >
          <Sliders size={17} />
        </button>

        {/* 🌙 Theme Switcher (Moon / Sun) */}
        <button className="icon-btn" onClick={onToggleTheme} title="Toggle Dark/Light Mode">
          {theme === 'light' ? <Sun size={17} color="#F59E0B" /> : <Moon size={17} />}
        </button>

        <button 
          className="icon-btn notification-btn" 
          title="Real-time Alerts & Notifications"
          onClick={() => setIsNotifOpen(!isNotifOpen)}
        >
          <Bell size={17} />
          <span className="notification-dot" />
        </button>

        {/* Profile Avatar */}
        <div className="profile-wrapper" ref={profileRef}>
          <div 
            className="user-avatar" 
            title={`${displayName} - Trading Account`} 
            onClick={() => setIsProfileOpen(!isProfileOpen)}
          >
            {avatarInitials}
          </div>

          {/* PROFILE DROPDOWN */}
          {isProfileOpen && (
            <div className="profile-dropdown-card">
              <div className="profile-header">
                <div>
                  <h3 className="profile-name">{displayName}</h3>
                  <p className="profile-email">{displayEmail}</p>
                </div>
                <button 
                  className="profile-settings-btn" 
                  title="Account Settings & Bank Connection"
                  onClick={() => {
                    setIsProfileOpen(false);
                    setIsBankModalOpen(true);
                  }}
                >
                  <Settings size={18} />
                </button>
              </div>

              <div className="profile-divider" />

              <div 
                className="profile-menu-item balance-item"
                onClick={() => {
                  setIsProfileOpen(false);
                  setIsWalletModalOpen(true);
                }}
                title="View Deposited Funds & Transactions"
              >
                <div className="menu-item-left">
                  <Wallet size={18} className="menu-icon" />
                  <div>
                    <div className="wallet-amount">
                      ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="wallet-sub">Live Trading & Margin Balance</div>
                  </div>
                </div>
                <ChevronRight size={16} className="chevron-icon" />
              </div>

              <div 
                className="profile-menu-item"
                onClick={() => {
                  setIsProfileOpen(false);
                  setIsOrdersModalOpen(true);
                }}
                title="View Execution Log & All Orders"
              >
                <div className="menu-item-left">
                  <Receipt size={18} className="menu-icon" />
                  <span>All Orders & F&O Fills</span>
                </div>
                <ChevronRight size={16} className="chevron-icon" />
              </div>

              <div 
                className="profile-menu-item"
                onClick={() => {
                  setIsProfileOpen(false);
                  setIsBankModalOpen(true);
                }}
                title="Link Bank Account via IMPS Penny-Drop"
              >
                <div className="menu-item-left">
                  <Landmark size={18} className="menu-icon" />
                  <span>Bank Accounts & Mandates</span>
                </div>
                <ChevronRight size={16} className="chevron-icon" />
              </div>

              <div 
                className="profile-menu-item"
                onClick={() => {
                  setIsProfileOpen(false);
                  setIsSupportModalOpen(true);
                }}
                title="24x7 Priority Support & Desk Help"
              >
                <div className="menu-item-left">
                  <Headphones size={18} className="menu-icon" />
                  <span>24 x 7 Customer Support</span>
                </div>
                <ChevronRight size={16} className="chevron-icon" />
              </div>

              <div 
                className="profile-menu-item"
                onClick={() => {
                  setIsProfileOpen(false);
                  setIsReportsModalOpen(true);
                }}
                title="Download Tax P&L and Trade Reports"
              >
                <div className="menu-item-left">
                  <FileText size={18} className="menu-icon" />
                  <span>Tax P&L & Trade Reports</span>
                </div>
                <ChevronRight size={16} className="chevron-icon" />
              </div>

              <div className="profile-footer">
                <button className="footer-theme-btn" onClick={onToggleTheme} title="Toggle theme">
                  {theme === 'light' ? <Sun size={17} color="#F59E0B" /> : <Moon size={17} />}
                </button>

                <button 
                  className="footer-logout-btn"
                  onClick={() => {
                    setIsProfileOpen(false);
                    if (onLogout) onLogout();
                  }}
                >
                  Log out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Bank & Account Modals */}
      <BankModal
        isOpen={isBankModalOpen}
        onClose={() => setIsBankModalOpen(false)}
        bankAccounts={bankAccounts}
        onSaveAccounts={handleSaveBankAccounts}
      />

      <WalletModal
        isOpen={isWalletModalOpen}
        onClose={() => setIsWalletModalOpen(false)}
        balance={walletBalance}
        onUpdateBalance={handleUpdateBalance}
        bankAccounts={bankAccounts}
        transactions={transactions}
        onAddTransaction={handleAddTransaction}
      />

      <OrdersModal
        isOpen={isOrdersModalOpen}
        onClose={() => setIsOrdersModalOpen(false)}
      />

      <SupportModal
        isOpen={isSupportModalOpen}
        onClose={() => setIsSupportModalOpen(false)}
      />

      <ReportsModal
        isOpen={isReportsModalOpen}
        onClose={() => setIsReportsModalOpen(false)}
      />

      <SystemStatusModal
        isOpen={isStatusModalOpen}
        onClose={() => setIsStatusModalOpen(false)}
      />

      <NotificationsPopover
        isOpen={isNotifOpen}
        onClose={() => setIsNotifOpen(false)}
      />
    </header>
  );
}
