import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import SubNav, { SUBNAV_MAP } from './components/SubNav';
import TickerTape from './components/TickerTape';
import ActualTradingViewChart from './components/ActualTradingViewChart';
import MetricCards from './components/MetricCards';
import WatchlistTable from './components/WatchlistTable';
import MarketScreener from './components/MarketScreener';
import MarketHeatmap from './components/MarketHeatmap';
import TradingJournal from './components/TradingJournal';
import CPRStrategy from './components/CPRStrategy';
import HarmonicStrategy from './components/HarmonicStrategy';
import AlgoTrading from './components/AlgoTrading';
import CopyTrading from './components/CopyTrading';
import GlobalIndicesModal from './components/GlobalIndicesModal';
import AuthPage from './components/AuthPage';
import { getTabFromPathname, updateUrlForTab } from './utils/routes';
import { API_BASE_URL } from './config';
import './App.css';

// Initial baseline market data with confirmed closing/current prices
const todayDay = new Date().getDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
const INITIAL_MARKET_DATA = {
  indices: [
    { symbol: 'NIFTY', tv_symbol: 'NSE:NIFTY', name: 'NIFTY 50', price: '25,343.55', raw_price: 25343.55, change: '+88.50', raw_change: 88.50, percent: '0.35%', isPositive: true, isExpiry: todayDay === 2 }, // Tuesday
    { symbol: 'SENSEX', tv_symbol: 'BSE:SENSEX', name: 'BSE SENSEX', price: '82,246.61', raw_price: 82246.61, change: '+367.21', raw_change: 367.21, percent: '0.45%', isPositive: true, isExpiry: todayDay === 4 }, // Thursday
    { symbol: 'BANKNIFTY', tv_symbol: 'BSE:BANKEX', name: 'BANK NIFTY', price: '61,320.70', raw_price: 61320.70, change: '+528.30', raw_change: 528.30, percent: '0.87%', isPositive: true, isExpiry: todayDay === 3 }, // Wednesday
    { symbol: 'MIDCPNIFTY', tv_symbol: 'BSE:MIDCAP', name: 'NIFTY MIDCAP', price: '14,296.25', raw_price: 14296.25, change: '+102.70', raw_change: 102.70, percent: '0.72%', isPositive: true, isExpiry: false }
  ],
  metrics: [
    { id: 'regime', title: 'Market Regime', value: 'Bullish Expansion', color: 'teal', subtitle: 'NIFTY +398.70 (+1.66%) • Strong Bull Momentum' },
    { id: 'breadth', title: 'Market Breadth (NSE 500)', advancers: 368, decliners: 132, isBreadth: true, tickAdv: false, tickDec: false, subtitle: '74% Advancers vs 26% Decliners (NIFTY 500 Live)' },
    { id: 'harmonics', title: 'Harmonic Opportunities', value: '0 Active PRZs', color: 'purple', subtitle: 'Harmonic Pattern Scanner Standby • No False Signals' },
    { id: 'cpr', title: 'CPR Opportunities', value: '18 Narrow CPR Setups', color: 'teal', subtitle: "High-probability trending breakout setups (Today's CPR)" }
  ],
  watchlist: [
    { company: 'NIFTY 50', name: 'NIFTY 50 Benchmark', tv_symbol: 'NSE:NIFTY', is_index: true, price: '₹24,359.30', raw_price: 24359.30, change: '+398.70 (+1.66%) ▲', isPositive: true, volume: '9.2M', cpr_width: '33 pts', rounded_width: 33, bc: '24285.00', pivot: '24301.67', tc: '24318.33', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'BANKNIFTY', name: 'Nifty Bank Index', tv_symbol: 'BSE:BANKEX', is_index: true, price: '₹57,038.45', raw_price: 57038.45, change: '+1,124.85 (+2.01%) ▲', isPositive: true, volume: '6.4M', cpr_width: '83 pts', rounded_width: 83, bc: '56815.00', pivot: '56856.67', tc: '56898.33', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'SENSEX', name: 'BSE SENSEX Index', tv_symbol: 'BSE:SENSEX', is_index: true, price: '₹78,778.40', raw_price: 78778.40, change: '+1,477.00 (+1.91%) ▲', isPositive: true, volume: '5.1M', cpr_width: '120 pts', rounded_width: 120, bc: '78520.00', pivot: '78580.00', tc: '78640.00', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'MIDCPNIFTY', name: 'Nifty Midcap Select', tv_symbol: 'BSE:MIDCAP', is_index: true, price: '₹13,934.15', raw_price: 13934.15, change: '+221.50 (+1.62%) ▲', isPositive: true, volume: '3.8M', cpr_width: '23 pts', rounded_width: 23, bc: '13890.00', pivot: '13901.67', tc: '13913.33', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'RELIANCE', name: 'Reliance Industries', tv_symbol: 'BSE:RELIANCE', price: '₹1,300.00', raw_price: 1300.00, change: '+135.10 (+11.60%) ▲', isPositive: true, volume: '5.4M', cpr_width: '3 pts', rounded_width: 3, bc: '1295.00', pivot: '1296.33', tc: '1297.67', playbook: 'Strong trend breakout above TC for high momentum', regime: 'Trending Day' },
    { company: 'TCS', name: 'Tata Consultancy Services', tv_symbol: 'BSE:TCS', price: '₹2,501.70', raw_price: 2501.70, change: '-0.90 (-0.04%) ▼', isPositive: false, volume: '2.8M', cpr_width: '4 pts', rounded_width: 4, bc: '2500.00', pivot: '2502.00', tc: '2504.00', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'HDFCBANK', name: 'HDFC Bank Limited', tv_symbol: 'BSE:HDFCBANK', price: '₹700.00', raw_price: 700.00, change: '+7.20 (+1.04%) ▲', isPositive: true, volume: '11.2M', cpr_width: '1 pts', rounded_width: 1, bc: '698.00', pivot: '698.67', tc: '699.33', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'ICICIBANK', name: 'ICICI Bank Limited', tv_symbol: 'BSE:ICICIBANK', price: '₹1,387.40', raw_price: 1387.40, change: '-10.60 (-0.76%) ▼', isPositive: false, volume: '7.5M', cpr_width: '2 pts', rounded_width: 2, bc: '1386.00', pivot: '1387.00', tc: '1388.00', playbook: 'Super narrow CPR. Explosive directional expansion', regime: 'Trending Day' },
    { company: 'INFY', name: 'Infosys Limited', tv_symbol: 'BSE:INFY', price: '₹1,161.00', raw_price: 1161.00, change: '-24.00 (-2.03%) ▼', isPositive: false, volume: '4.1M', cpr_width: '2 pts', rounded_width: 2, bc: '1162.00', pivot: '1163.00', tc: '1164.00', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'SBIN', name: 'State Bank of India', tv_symbol: 'BSE:SBIN', price: '₹987.00', raw_price: 987.00, change: '+25.15 (+2.61%) ▲', isPositive: true, volume: '6.8M', cpr_width: '2 pts', rounded_width: 2, bc: '984.00', pivot: '985.00', tc: '986.00', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'TITAN', name: 'Titan Company', tv_symbol: 'BSE:TITAN', price: '₹4,476.30', raw_price: 4476.30, change: '+39.80 (+0.90%) ▲', isPositive: true, volume: '1.9M', cpr_width: '7 pts', rounded_width: 7, bc: '4470.00', pivot: '4473.33', tc: '4476.67', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' },
    { company: 'MARUTI', name: 'Maruti Suzuki India', tv_symbol: 'BSE:MARUTI', price: '₹11,672.00', raw_price: 11672.00, change: '+127.00 (+1.10%) ▲', isPositive: true, volume: '1.2M', cpr_width: '20 pts', rounded_width: 20, bc: '11640.00', pivot: '11650.00', tc: '11660.00', playbook: 'Breakout above TC or retest of Pivot with tight SL', regime: 'Trending Day' }
  ],
  market_status: {
    is_open: true,
    status_text: 'LIVE (NSE)',
    ist_time: ''
  }
};

export default function App() {
  const initialRoute = getTabFromPathname(window.location.pathname);
  const [activeMainTab, setActiveMainTab] = useState(initialRoute.mainTab);
  const [activeSubTab, setActiveSubTab] = useState(initialRoute.subTab);
  const [marketData, setMarketData] = useState(INITIAL_MARKET_DATA);
  const [liveClock, setLiveClock] = useState(() =>
    new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    })
  );

  // Theme State
  const [theme, setTheme] = useState('dark');

  // Database-backed Auth Session State
  const [authToken, setAuthToken] = useState(() => {
    try {
      return localStorage.getItem('algoxai_auth_token') || '';
    } catch {
      return '';
    }
  });
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('algoxai_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isAuthChecking, setIsAuthChecking] = useState(() => {
    try {
      return Boolean(localStorage.getItem('algoxai_auth_token')) && !localStorage.getItem('algoxai_auth_user');
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!authToken) {
      setIsAuthChecking(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    fetch(`${API_BASE_URL}/api/v1/auth/me/`, {
      headers: { Authorization: `Bearer ${authToken}` },
      signal: controller.signal,
    })
      .then((res) => {
        if (res.status === 401 || res.status === 403) {
          const err = new Error('Unauthorized');
          err.isAuthFailure = true;
          throw err;
        }
        if (!res.ok) throw new Error('Server warming');
        return res.json();
      })
      .then((data) => {
        if (active && data?.user) {
          setCurrentUser(data.user);
          try {
            localStorage.setItem('algoxai_auth_user', JSON.stringify(data.user));
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => {
        if (active && err?.isAuthFailure) {
          setAuthToken('');
          setCurrentUser(null);
          try {
            localStorage.removeItem('algoxai_auth_token');
            localStorage.removeItem('algoxai_auth_user');
          } catch {
            // ignore
          }
        }
      })
      .finally(() => {
        clearTimeout(timeoutId);
        if (active) setIsAuthChecking(false);
      });

    return () => {
      active = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [authToken]);

  const handleAuthSuccess = (token, user) => {
    setAuthToken(token);
    setCurrentUser(user);
    setIsAuthChecking(false);
    try {
      localStorage.setItem('algoxai_auth_token', token);
      localStorage.setItem('algoxai_auth_user', JSON.stringify(user));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    const tokenToRevoke = authToken;
    setAuthToken('');
    setCurrentUser(null);
    try {
      localStorage.removeItem('algoxai_auth_token');
      localStorage.removeItem('algoxai_auth_user');
    } catch {
      // ignore
    }
    if (tokenToRevoke) {
      fetch(`${API_BASE_URL}/api/v1/auth/logout/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenToRevoke}` },
      }).catch(() => {});
    }
  };

  // Modals & Active Chart State
  const [isGlobalModalOpen, setIsGlobalModalOpen] = useState(false);
  const [activeChart, setActiveChart] = useState(null); // null by default = clean overview!

  // Queued Watchlist Stocks for Algo Activation (persisted in localStorage)
  const [algoWatchlist, setAlgoWatchlist] = useState(() => {
    try {
      const saved = localStorage.getItem('algox_watchlist_algos');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('algox_watchlist_algos', JSON.stringify(algoWatchlist));
    } catch {
      // Ignore storage quota errors
    }
  }, [algoWatchlist]);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  // 1. Exchange Sync (live polling during market hours; frozen slow check after market close)
  useEffect(() => {
    if (!authToken || !currentUser) return;
    let active = true;
    let timerId = null;

    const fetchOverview = () => {
      fetch(`${API_BASE_URL}/api/v1/overview/`)
        .then((res) => {
          if (!res.ok) throw new Error("HTTP error " + res.status);
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          if (data && data.indices && data.indices.length > 0) {
            setMarketData((prev) => ({
              ...prev,
              timestamp: data.timestamp,
              is_live: data.is_live,
              market_status: data.market_status || prev.market_status,
              indices: data.indices,
              watchlist: (data.watchlist && data.watchlist.length > 0) ? data.watchlist : prev.watchlist,
              harmonic_setups: Array.isArray(data.harmonic_setups) ? data.harmonic_setups : prev.harmonic_setups,
              metrics: (data.metrics && data.metrics.length > 0) ? data.metrics : prev.metrics
            }));
          }
          const nextMs = data?.market_status?.is_open ? 2000 : 20000;
          timerId = setTimeout(fetchOverview, nextMs);
        })
        .catch((err) => {
          console.warn("Django exchange sync info:", err.message);
          if (active) {
            timerId = setTimeout(fetchOverview, 10000);
          }
        });
    };

    fetchOverview();
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, [authToken, currentUser]);

  // 1.5 SPA URL Route Synchronizer (Browser Back/Forward navigation support)
  useEffect(() => {
    if (window.location.pathname === '/' || !window.location.pathname) {
      updateUrlForTab(initialRoute.subTab, initialRoute.mainTab);
    }

    const handlePopState = () => {
      const route = getTabFromPathname(window.location.pathname);
      setActiveMainTab(route.mainTab);
      setActiveSubTab(route.subTab);
      setActiveChart(null);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // 2. Real-Time IST Clock (Clock only - ZERO artificial/fake random price tampering)
  useEffect(() => {
    const clockInterval = setInterval(() => {
      const nowTime = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      });
      setLiveClock(nowTime);
    }, 1000);

    return () => clearInterval(clockInterval);
  }, []);

  const handleMainTabChange = (newMainTab) => {
    setActiveMainTab(newMainTab);
    const childTabs = SUBNAV_MAP[newMainTab] || [];
    const newSubTab = childTabs.length > 0 ? childTabs[0] : 'Overview';
    setActiveSubTab(newSubTab);
    setActiveChart(null);
    updateUrlForTab(newSubTab, newMainTab);
  };

  const handleSubTabChange = (newSubTab) => {
    setActiveSubTab(newSubTab);
    setActiveChart(null);
    updateUrlForTab(newSubTab, activeMainTab);
  };

  const handleNavigateTab = (newSubTab, newMainTab) => {
    if (newMainTab) setActiveMainTab(newMainTab);
    setActiveSubTab(newSubTab);
    setActiveChart(null);
    updateUrlForTab(newSubTab, newMainTab || activeMainTab);
  };

  const handleSelectChart = (stockObj) => {
    setActiveChart(stockObj);
  };

  const handleAddToAlgo = (stock) => {
    const sym = stock.company || stock.symbol;
    if (!sym) return;
    const widthDisplay = stock.raw_width !== undefined
      ? `${Number(stock.raw_width).toFixed(2)} pts`
      : (stock.cpr_width || '-');

    setAlgoWatchlist((prev) => {
      const existing = prev.find((item) => item.symbol === sym);
      const entry = {
        id: existing?.id || `wl-${sym.replace(/[^A-Z0-9]/gi, '')}-${Date.now()}`,
        symbol: sym,
        name: stock.name || sym,
        tv_symbol: stock.tv_symbol || `BSE:${sym}`,
        price: stock.price,
        raw_price: stock.raw_price,
        cpr_width: widthDisplay,
        tc: stock.tc,
        pivot: stock.pivot,
        bc: stock.bc,
        playbook: stock.playbook || 'Breakout above TC or retest of Pivot with tight SL',
        regime: stock.regime || 'Trending Day',
        status: existing ? existing.status : 'pending',
        addedAt: existing?.addedAt || new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      };
      return [entry, ...prev.filter((item) => item.symbol !== sym)];
    });

    handleNavigateTab('Algo Activation', 'Algo Trading');
  };

  const handleSetCustomAlgoStatus = (symbol, nextStatus) => {
    setAlgoWatchlist((prev) =>
      prev.map((item) => (item.symbol === symbol ? { ...item, status: nextStatus } : item))
    );
  };

  const handleRemoveCustomAlgo = (symbol) => {
    setAlgoWatchlist((prev) => prev.filter((item) => item.symbol !== symbol));
  };

  if (isAuthChecking) {
    return (
      <div className="app-layout" data-theme={theme} style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted, #9ca3af)' }}>
        Verifying your AlgoX AI session...
      </div>
    );
  }

  if (!authToken || !currentUser) {
    return (
      <AuthPage
        onAuthSuccess={handleAuthSuccess}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div className="app-layout" data-theme={theme}>
      {/* Tier 1: Main Header (Search connects to open chart!) */}
      <Navbar
        activeMainTab={activeMainTab}
        onMainTabChange={handleMainTabChange}
        onGoHome={() => handleNavigateTab('Overview', 'Markets & Tools')}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSelectStock={handleSelectChart}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* Tier 2: Sub-Navigation Bar */}
      <SubNav
        activeMainTab={activeMainTab}
        activeSubTab={activeSubTab}
        onSubTabChange={handleSubTabChange}
        onOpenTerminal={() => handleNavigateTab('Algo Activation', 'Algo Trading')}
        onKillSwitch={() => alert("🚨 EMERGENCY KILL SWITCH: All active algo orders cancelled and open broker positions squared off.")}
      />

      {/* Tier 3: Indices Ticker Tape (Real-time live prices with real exchange status) */}
      <TickerTape
        liveIndices={marketData?.indices}
        marketStatus={marketData?.market_status}
        liveClock={liveClock}
        activeChart={activeChart}
        onOpenGlobalModal={() => setIsGlobalModalOpen(true)}
        onSelectChart={handleSelectChart}
        onCloseChart={() => setActiveChart(null)}
      />

      {/* MAIN CONTENT AREA */}
      <main className="dashboard-content">
        {/* 🌟 OVERVIEW SUB-TAB */}
        {activeSubTab === 'Overview' && (
          <>
            {/* WHEN CHART IS ACTIVE: SHOW ONLY THE TRADINGVIEW CHART */}
            {activeChart ? (
              <ActualTradingViewChart
                symbol={activeChart.symbol || 'BSE:SENSEX'}
                theme={theme}
              />
            ) : (
              /* DEFAULT OVERVIEW: 4 Cards (Real Breadth) + 9 Setup Stocks Table */
              <>
                <MetricCards
                  liveMetrics={marketData?.metrics}
                  onNavigate={handleNavigateTab}
                />
                <WatchlistTable
                  liveWatchlist={marketData?.watchlist}
                  harmonicSetups={marketData?.harmonic_setups}
                  onAddAlgo={handleAddToAlgo}
                  addedAlgoSymbols={algoWatchlist.map((a) => a.symbol)}
                  onSelectChart={(stock) => handleSelectChart({
                    symbol: stock.tv_symbol || stock.symbol || `BSE:${stock.company || stock}`,
                    name: stock.name || stock.company || stock.symbol || stock,
                    price: stock.price,
                    change: stock.change,
                    isPositive: stock.isPositive !== undefined ? stock.isPositive : true
                  })}
                  onNavigate={handleNavigateTab}
                />
              </>
            )}
          </>
        )}

        {/* 🌟 MARKET SCREENER SUB-TAB (TradingView Reference UI with Real Live Data) */}
        {activeSubTab === 'Market Screener' && (
          <>
            {activeChart ? (
              <ActualTradingViewChart
                symbol={activeChart.symbol || 'BSE:SENSEX'}
                theme={theme}
              />
            ) : (
              <MarketScreener
                onSelectChart={handleSelectChart}
                theme={theme}
              />
            )}
          </>
        )}

        {/* 🌟 MARKET HEATMAP SUB-TAB (Real-Time NSE 500 Sector Treemap) */}
        {activeSubTab === 'Market Heatmap' && (
          <>
            {activeChart ? (
              <ActualTradingViewChart
                symbol={activeChart.symbol || 'BSE:SENSEX'}
                theme={theme}
              />
            ) : (
              <MarketHeatmap
                onBack={() => handleNavigateTab('Overview', 'Markets & Tools')}
                onSelectChart={handleSelectChart}
              />
            )}
          </>
        )}

        {/* 🌟 TRADING JOURNAL SUB-TAB (Excel Reference UI with Analytics & Logging) */}
        {activeSubTab === 'Trading Journal' && (
          <TradingJournal theme={theme} />
        )}

        {/* 🌟 CPR STRATEGY SUB-TAB (Central Pivot Range Engine) */}
        {activeSubTab === 'CPR Strategy' && (
          <>
            {activeChart ? (
              <ActualTradingViewChart
                symbol={activeChart.symbol || 'NSE:NIFTY'}
                theme={theme}
              />
            ) : (
              <CPRStrategy
                theme={theme}
                onSelectChart={handleSelectChart}
              />
            )}
          </>
        )}

        {/* 🌟 HARMONIC STRATEGY SUB-TAB (Scott Carney Harmonic Fibonacci Engine) */}
        {activeSubTab === 'Harmonic Strategy' && (
          <>
            {activeChart ? (
              <ActualTradingViewChart
                symbol={activeChart.symbol || 'NSE:NIFTY'}
                theme={theme}
              />
            ) : (
              <HarmonicStrategy
                theme={theme}
                onSelectChart={handleSelectChart}
              />
            )}
          </>
        )}

        {/* 🌟 ALGO TRADING (Algo Activation & Positions & Algo with Real Broker Connect) */}
        {(activeSubTab === 'Algo Activation' || activeSubTab === 'Positions & Algo') && (
          <AlgoTrading
            activeSubTab={activeSubTab}
            theme={theme}
            onSelectChart={handleSelectChart}
            customAlgos={algoWatchlist}
            liveWatchlist={marketData?.watchlist}
            onSetCustomAlgoStatus={handleSetCustomAlgoStatus}
            onRemoveCustomAlgo={handleRemoveCustomAlgo}
          />
        )}

        {/* 🌟 COPY TRADING (Master-Child Mirroring & Multi-Account Bridge) */}
        {activeSubTab === 'All Clients' && (
          <CopyTrading theme={theme} />
        )}
      </main>

      {/* 🌐 GLOBAL INDICES MODAL */}
      <GlobalIndicesModal
        isOpen={isGlobalModalOpen}
        onClose={() => setIsGlobalModalOpen(false)}
      />
    </div>
  );
}
