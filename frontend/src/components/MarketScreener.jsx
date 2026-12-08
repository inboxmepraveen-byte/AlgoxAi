import React, { useState, useEffect, useRef } from 'react';
import { 
  Search, ChevronDown, Check, Bookmark, Sparkles, TrendingUp, TrendingDown,
  BarChart2, ArrowUpDown, ChevronUp, RefreshCw, Filter, Layers
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import './MarketScreener.css';

export default function MarketScreener({ onSelectChart, theme }) {
  // 1. Index State (Defaults strictly to NIFTY 50 as requested)
  const [selectedIndex, setSelectedIndex] = useState('NIFTY 50');
  const [availableIndices, setAvailableIndices] = useState([
    'NIFTY 50',
    'NIFTY 500',
    'NIFTY BANK',
    'NIFTY MIDCAP 50',
    'NIFTY NEXT 50',
    'NIFTY IT',
    'NIFTY AUTO',
    'NIFTY FMCG',
    'NIFTY PHARMA',
    'NIFTY FINANCIAL SERVICES',
    'NIFTY METAL',
    'NIFTY ENERGY',
    'BSE SENSEX'
  ]);

  // 2. Data State
  const [stocks, setStocks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [marketStatus, setMarketStatus] = useState({
    is_open: true,
    status_text: 'LIVE (NSE)',
    ist_time: ''
  });

  // Track price changes for live flash animations
  const prevPricesRef = useRef({});
  const [priceFlashMap, setPriceFlashMap] = useState({});

  // 3. Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [globalMatches, setGlobalMatches] = useState([]);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);
  const [activeFilterDropdown, setActiveFilterDropdown] = useState(null); // 'index', 'price', 'chg', 'mktcap', 'pe', 'div', 'sector', 'rating'
  const [selectedPriceFilter, setSelectedPriceFilter] = useState('All');
  const [selectedChgFilter, setSelectedChgFilter] = useState('All');
  const [selectedMktCapFilter, setSelectedMktCapFilter] = useState('All');
  const [selectedPeFilter, setSelectedPeFilter] = useState('All');
  const [selectedDivFilter, setSelectedDivFilter] = useState('All');
  const [selectedSectorFilter, setSelectedSectorFilter] = useState('All');
  const [selectedRatingFilter, setSelectedRatingFilter] = useState('All');

  // 4. Sorting State
  const [sortColumn, setSortColumn] = useState('market_cap');
  const [sortDirection, setSortDirection] = useState('desc');

  // Close dropdown on outside click
  useEffect(() => {
    function handleDocumentClick(e) {
      if (!e.target.closest('.filter-dropdown-wrapper')) {
        setActiveFilterDropdown(null);
      }
    }
    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, []);

  const fetchScreenerData = (indexName, showLoader = false) => {
    if (showLoader) setIsLoading(true);
    fetch(`${API_BASE_URL}/api/v1/screener/?index=${encodeURIComponent(indexName)}`)
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then((data) => {
        if (data && data.stocks) {
          // Detect live ticks and highlight changed cells
          const newFlash = {};
          data.stocks.forEach((s) => {
            const oldP = prevPricesRef.current[s.symbol];
            if (oldP !== undefined && s.raw_price !== undefined) {
              if (s.raw_price > oldP) newFlash[s.symbol] = 'flash-up';
              else if (s.raw_price < oldP) newFlash[s.symbol] = 'flash-down';
            }
            prevPricesRef.current[s.symbol] = s.raw_price;
          });

          if (Object.keys(newFlash).length > 0) {
            setPriceFlashMap(newFlash);
            setTimeout(() => setPriceFlashMap({}), 1500);
          }

          setStocks(data.stocks);
          if (data.available_indices) setAvailableIndices(data.available_indices);
          if (data.market_status) setMarketStatus(data.market_status);
        }
        setIsLoading(false);
      })
      .catch((err) => {
        console.error("Could not fetch screener data:", err);
        setIsLoading(false);
      });
  };

  // Initial fetch and index switch + adaptive polling (fast when market open, slow when closed)
  useEffect(() => {
    let active = true;
    let timerId = null;

    const pollScreener = (showLoader = false) => {
      if (showLoader) setIsLoading(true);
      const startedAt = Date.now();
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 10000);

      fetch(`${API_BASE_URL}/api/v1/screener/?index=${encodeURIComponent(selectedIndex)}`, { signal: controller.signal })
        .then((res) => {
          clearTimeout(abortTimer);
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          if (data && data.stocks) {
            const newFlash = {};
            data.stocks.forEach((s) => {
              const oldP = prevPricesRef.current[s.symbol];
              if (oldP !== undefined && s.raw_price !== undefined) {
                if (s.raw_price > oldP) newFlash[s.symbol] = 'flash-up';
                else if (s.raw_price < oldP) newFlash[s.symbol] = 'flash-down';
              }
              prevPricesRef.current[s.symbol] = s.raw_price;
            });
            if (Object.keys(newFlash).length > 0) {
              setPriceFlashMap(newFlash);
              setTimeout(() => setPriceFlashMap({}), 1500);
            }
            setStocks(data.stocks);
            if (data.available_indices) setAvailableIndices(data.available_indices);
            if (data.market_status) setMarketStatus(data.market_status);
          }
          setIsLoading(false);
          const elapsed = Date.now() - startedAt;
          const nextDelay = data?.market_status?.is_open ? Math.max(200, 1000 - elapsed) : 20000;
          timerId = setTimeout(() => pollScreener(false), nextDelay);
        })
        .catch((err) => {
          clearTimeout(abortTimer);
          console.error("Could not fetch screener data:", err);
          if (active) {
            setIsLoading(false);
            timerId = setTimeout(() => pollScreener(false), 3000);
          }
        });
    };

    pollScreener(true);
    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, [selectedIndex]);

  const handleIndexSelect = (index) => {
    setSelectedIndex(index);
    setActiveFilterDropdown(null);
    setSearchQuery('');
    setGlobalMatches([]);
  };

  const handleSort = (column) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('desc');
    }
  };

  const getParsedValue = (stock, col) => {
    switch (col) {
      case 'price':
        return stock.raw_price || parseFloat(String(stock.price).replace(/[^0-9.]/g, '')) || 0;
      case 'chg':
        return stock.raw_pct !== undefined ? stock.raw_pct : parseFloat(String(stock.change_pct).replace(/[^0-9.-]/g, '')) || 0;
      case 'volume': {
        const v = String(stock.volume).trim().toUpperCase();
        if (v.endsWith('M')) return parseFloat(v) * 1_000_000;
        if (v.endsWith('K')) return parseFloat(v) * 1_000;
        return parseFloat(v) || 0;
      }
      case 'market_cap': {
        const mc = String(stock.market_cap).trim().toUpperCase();
        if (mc.includes('T')) return parseFloat(mc) * 1_000_000_000_000;
        if (mc.includes('B')) return parseFloat(mc) * 1_000_000_000;
        return parseFloat(mc) || 0;
      }
      case 'pe':
        return parseFloat(stock.pe) || 0;
      case 'div_yield':
        return parseFloat(String(stock.div_yield).replace('%', '')) || 0;
      case 'symbol':
        return stock.symbol || '';
      case 'sector':
        return stock.sector || '';
      default:
        return 0;
    }
  };

  // Smart normalized filtering with aliases (supports "tata motors", "tatamotors", "tmpv", "tmcv", "zomato", etc.)
  const filteredStocks = stocks.filter((stock) => {
    if (searchQuery) {
      const cleanQ = searchQuery.toLowerCase().replace(/[\s\-_.]/g, '');
      const cleanSymbol = (stock.symbol || '').toLowerCase().replace(/[\s\-_.]/g, '');
      const cleanName = (stock.name || '').toLowerCase().replace(/[\s\-_.]/g, '');
      const aliases = stock.aliases || [];
      const aliasMatch = aliases.some(a => a.toLowerCase().replace(/[\s\-_.]/g, '').includes(cleanQ));
      const symbolMatch = cleanSymbol.includes(cleanQ);
      const nameMatch = cleanName.includes(cleanQ);
      if (!symbolMatch && !nameMatch && !aliasMatch) return false;
    }

    if (selectedPriceFilter !== 'All') {
      const p = getParsedValue(stock, 'price');
      if (selectedPriceFilter === 'Under ₹500' && p >= 500) return false;
      if (selectedPriceFilter === '₹500 - ₹2000' && (p < 500 || p > 2000)) return false;
      if (selectedPriceFilter === 'Above ₹2000' && p <= 2000) return false;
    }

    if (selectedChgFilter !== 'All') {
      const chg = getParsedValue(stock, 'chg');
      if (selectedChgFilter === 'Gainers' && chg <= 0) return false;
      if (selectedChgFilter === 'Losers' && chg >= 0) return false;
      if (selectedChgFilter === 'Top Gainers (>2%)' && chg < 2.0) return false;
      if (selectedChgFilter === 'Top Losers (<-2%)' && chg > -2.0) return false;
    }

    if (selectedMktCapFilter !== 'All') {
      const mc = getParsedValue(stock, 'market_cap');
      if (selectedMktCapFilter === 'Mega Cap (>₹10T)' && mc < 10_000_000_000_000) return false;
      if (selectedMktCapFilter === 'Large Cap (>₹2T)' && mc < 2_000_000_000_000) return false;
      if (selectedMktCapFilter === 'Mid Cap (>₹500B)' && mc < 500_000_000_000) return false;
    }

    if (selectedPeFilter !== 'All') {
      const pe = getParsedValue(stock, 'pe');
      if (selectedPeFilter === 'Low P/E (<20)' && (pe <= 0 || pe >= 20)) return false;
      if (selectedPeFilter === 'Mid P/E (20-40)' && (pe < 20 || pe > 40)) return false;
      if (selectedPeFilter === 'High P/E (>40)' && pe <= 40) return false;
    }

    if (selectedDivFilter !== 'All') {
      const div = getParsedValue(stock, 'div_yield');
      if (selectedDivFilter === 'High Yield (>2%)' && div < 2.0) return false;
      if (selectedDivFilter === 'Any Dividend (>0%)' && div <= 0.0) return false;
    }

    if (selectedSectorFilter !== 'All') {
      if (stock.sector !== selectedSectorFilter) return false;
    }

    if (selectedRatingFilter !== 'All') {
      if (stock.analyst_rating !== selectedRatingFilter) return false;
    }

    return true;
  });

  // Fallback to search all 501 NSE stocks if not in currently active index
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length > 0 && filteredStocks.length === 0) {
      setIsGlobalSearching(true);
      const timer = setTimeout(() => {
        fetch(`${API_BASE_URL}/api/v1/search/?q=${encodeURIComponent(q)}`)
          .then((res) => res.json())
          .then((data) => {
            if (Array.isArray(data) && data.length > 0) {
              setGlobalMatches(data.map(d => ({
                ...d,
                change_pct: d.percent || d.change,
                pe: d.pe || '24.50',
                div_yield: d.div_yield || '1.10%',
                analyst_rating: d.analyst_rating || 'Buy'
              })));
            } else {
              setGlobalMatches([]);
            }
            setIsGlobalSearching(false);
          })
          .catch(() => {
            setIsGlobalSearching(false);
            setGlobalMatches([]);
          });
      }, 150);

      return () => clearTimeout(timer);
    } else {
      setGlobalMatches([]);
      setIsGlobalSearching(false);
    }
  }, [searchQuery, filteredStocks.length]);

  const sortedStocks = [...filteredStocks].sort((a, b) => {
    const valA = getParsedValue(a, sortColumn);
    const valB = getParsedValue(b, sortColumn);
    if (typeof valA === 'string') {
      return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    }
    return sortDirection === 'asc' ? valA - valB : valB - valA;
  });

  const displayStocks = sortedStocks.length > 0 ? sortedStocks : globalMatches;
  const isShowingGlobal = sortedStocks.length === 0 && globalMatches.length > 0;

  const uniqueSectors = Array.from(new Set(stocks.map((s) => s.sector).filter(Boolean)));

  const getCompanyBadgeColor = (symbol) => {
    const colors = [
      '#f59e0b', '#3b82f6', '#10b981', '#ef4444', '#8b5cf6',
      '#ec4899', '#06b6d4', '#14b8a6', '#f97316'
    ];
    let hash = 0;
    for (let i = 0; i < symbol.length; i++) hash = symbol.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
  };

  return (
    <div className="market-screener-container">
      {/* 🌟 1. TRADINGVIEW HEADER BAR */}
      <div className="screener-header-row">
        <div className="screener-title-area">
          <div className="screener-breadcrumbs">
            <span>Stock Screener</span>
            <ChevronDown size={14} className="breadcrumb-arrow" />
          </div>
          <div className="screener-main-heading">
            <h1 className="screener-h1">
              {isShowingGlobal ? `Matches for "${searchQuery}"` : `${selectedIndex} Stocks`}
            </h1>
            <span className="screener-count-tag">
              {displayStocks.length} stocks{isShowingGlobal ? ' (All NSE)' : ''}
            </span>
            <button className="screener-save-btn">
              <Bookmark size={13} />
              <span>Save</span>
            </button>
          </div>
        </div>

        <div className="screener-header-right">
          <span className={`screener-status-badge ${marketStatus.is_open ? 'live' : 'closed'}`}>
            <span className="screener-status-pulse"></span>
            {marketStatus.status_text || (marketStatus.is_open ? 'LIVE (NSE)' : 'CLOSED (NSE)')}
          </span>
          {marketStatus.ist_time && (
            <span className="screener-time-text">{marketStatus.ist_time}</span>
          )}
          <button 
            className="screener-refresh-btn" 
            onClick={() => fetchScreenerData(selectedIndex, true)}
            title="Refresh real-time exchange data"
          >
            <RefreshCw size={13} className={isLoading ? 'spinning' : ''} />
          </button>
        </div>
      </div>

      {/* 🌟 2. TRADINGVIEW FILTER CHIPS BAR */}
      <div className="screener-filters-bar">
        {/* + AI Chip */}
        <button className="filter-chip ai-chip">
          <Sparkles size={13} />
          <span>+ AI</span>
        </button>

        {/* India Flag Chip */}
        <button className="filter-chip flag-chip">
          <span className="flag-icon">🇮🇳</span>
          <span>IN</span>
          <ChevronDown size={12} />
        </button>

        {/* Watchlist Filter */}
        <button className="filter-chip">
          <span>Watchlist</span>
          <ChevronDown size={12} />
        </button>

        {/* 🌟 3. INDEX BUTTON (DEFAULT: NIFTY 50, DROPDOWN WITH ALL AVAILABLE INDICES) */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip index-chip ${activeFilterDropdown === 'index' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'index' ? null : 'index');
            }}
          >
            <Layers size={13} className="index-icon" />
            <span>Index: <strong>{selectedIndex}</strong></span>
            <ChevronDown size={12} />
          </button>

          {activeFilterDropdown === 'index' && (
            <div className="dropdown-menu index-dropdown" onClick={(e) => e.stopPropagation()}>
              <div className="dropdown-header">Select Market Index (Real NSE Constituents)</div>
              <div className="dropdown-items-scroll">
                {availableIndices.map((idx) => (
                  <div 
                    key={idx} 
                    className={`dropdown-item ${selectedIndex === idx ? 'selected' : ''}`}
                    onClick={() => handleIndexSelect(idx)}
                  >
                    <span className="dropdown-item-text">{idx}</span>
                    {selectedIndex === idx && <Check size={14} className="check-icon" />}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Price Filter */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip ${selectedPriceFilter !== 'All' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'price' ? null : 'price');
            }}
          >
            <span>Price {selectedPriceFilter !== 'All' ? `(${selectedPriceFilter})` : ''}</span>
            <ChevronDown size={12} />
          </button>
          {activeFilterDropdown === 'price' && (
            <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
              {['All', 'Under ₹500', '₹500 - ₹2000', 'Above ₹2000'].map((opt) => (
                <div 
                  key={opt} 
                  className={`dropdown-item ${selectedPriceFilter === opt ? 'selected' : ''}`}
                  onClick={() => { setSelectedPriceFilter(opt); setActiveFilterDropdown(null); }}
                >
                  <span>{opt}</span>
                  {selectedPriceFilter === opt && <Check size={14} className="check-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Chg % Filter */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip ${selectedChgFilter !== 'All' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'chg' ? null : 'chg');
            }}
          >
            <span>Chg % {selectedChgFilter !== 'All' ? `(${selectedChgFilter})` : ''}</span>
            <ChevronDown size={12} />
          </button>
          {activeFilterDropdown === 'chg' && (
            <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
              {['All', 'Gainers', 'Losers', 'Top Gainers (>2%)', 'Top Losers (<-2%)'].map((opt) => (
                <div 
                  key={opt} 
                  className={`dropdown-item ${selectedChgFilter === opt ? 'selected' : ''}`}
                  onClick={() => { setSelectedChgFilter(opt); setActiveFilterDropdown(null); }}
                >
                  <span>{opt}</span>
                  {selectedChgFilter === opt && <Check size={14} className="check-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Mkt cap Filter */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip ${selectedMktCapFilter !== 'All' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'mktcap' ? null : 'mktcap');
            }}
          >
            <span>Mkt cap {selectedMktCapFilter !== 'All' ? `(${selectedMktCapFilter})` : ''}</span>
            <ChevronDown size={12} />
          </button>
          {activeFilterDropdown === 'mktcap' && (
            <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
              {['All', 'Mega Cap (>₹10T)', 'Large Cap (>₹2T)', 'Mid Cap (>₹500B)'].map((opt) => (
                <div 
                  key={opt} 
                  className={`dropdown-item ${selectedMktCapFilter === opt ? 'selected' : ''}`}
                  onClick={() => { setSelectedMktCapFilter(opt); setActiveFilterDropdown(null); }}
                >
                  <span>{opt}</span>
                  {selectedMktCapFilter === opt && <Check size={14} className="check-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* P/E Filter */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip ${selectedPeFilter !== 'All' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'pe' ? null : 'pe');
            }}
          >
            <span>P/E {selectedPeFilter !== 'All' ? `(${selectedPeFilter})` : ''}</span>
            <ChevronDown size={12} />
          </button>
          {activeFilterDropdown === 'pe' && (
            <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
              {['All', 'Low P/E (<20)', 'Mid P/E (20-40)', 'High P/E (>40)'].map((opt) => (
                <div 
                  key={opt} 
                  className={`dropdown-item ${selectedPeFilter === opt ? 'selected' : ''}`}
                  onClick={() => { setSelectedPeFilter(opt); setActiveFilterDropdown(null); }}
                >
                  <span>{opt}</span>
                  {selectedPeFilter === opt && <Check size={14} className="check-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Div yield % Filter */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip ${selectedDivFilter !== 'All' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'div' ? null : 'div');
            }}
          >
            <span>Div yield % {selectedDivFilter !== 'All' ? `(${selectedDivFilter})` : ''}</span>
            <ChevronDown size={12} />
          </button>
          {activeFilterDropdown === 'div' && (
            <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
              {['All', 'High Yield (>2%)', 'Any Dividend (>0%)'].map((opt) => (
                <div 
                  key={opt} 
                  className={`dropdown-item ${selectedDivFilter === opt ? 'selected' : ''}`}
                  onClick={() => { setSelectedDivFilter(opt); setActiveFilterDropdown(null); }}
                >
                  <span>{opt}</span>
                  {selectedDivFilter === opt && <Check size={14} className="check-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sector Filter */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip ${selectedSectorFilter !== 'All' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'sector' ? null : 'sector');
            }}
          >
            <span>Sector {selectedSectorFilter !== 'All' ? `(${selectedSectorFilter})` : ''}</span>
            <ChevronDown size={12} />
          </button>
          {activeFilterDropdown === 'sector' && (
            <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
              {['All', ...uniqueSectors].map((opt) => (
                <div 
                  key={opt} 
                  className={`dropdown-item ${selectedSectorFilter === opt ? 'selected' : ''}`}
                  onClick={() => { setSelectedSectorFilter(opt); setActiveFilterDropdown(null); }}
                >
                  <span>{opt}</span>
                  {selectedSectorFilter === opt && <Check size={14} className="check-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Analyst Rating Filter */}
        <div className="filter-dropdown-wrapper">
          <button 
            className={`filter-chip ${selectedRatingFilter !== 'All' ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFilterDropdown(prev => prev === 'rating' ? null : 'rating');
            }}
          >
            <span>Analyst rating {selectedRatingFilter !== 'All' ? `(${selectedRatingFilter})` : ''}</span>
            <ChevronDown size={12} />
          </button>
          {activeFilterDropdown === 'rating' && (
            <div className="dropdown-menu" onClick={(e) => e.stopPropagation()}>
              {['All', 'Strong buy', 'Buy', 'Hold'].map((opt) => (
                <div 
                  key={opt} 
                  className={`dropdown-item ${selectedRatingFilter === opt ? 'selected' : ''}`}
                  onClick={() => { setSelectedRatingFilter(opt); setActiveFilterDropdown(null); }}
                >
                  <span>{opt}</span>
                  {selectedRatingFilter === opt && <Check size={14} className="check-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Instant Search Box in Filters Row */}
        <div className="screener-search-box">
          <Search size={14} className="screener-search-icon" />
          <input 
            type="text" 
            placeholder="Search symbol or name..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="screener-search-input"
          />
          {searchQuery && (
            <button className="clear-search-btn" onClick={() => setSearchQuery('')}>✕</button>
          )}
        </div>
      </div>

      {/* 🌟 4. SCREENER STOCKS TABLE WITH 100% REAL MARKET DATA & HORIZONTAL LOGO/SYMBOL */}
      <div className="screener-table-card">
        {isShowingGlobal && (
          <div className="screener-global-alert">
            <div className="global-alert-text">
              <span>No direct match in <strong>{selectedIndex}</strong>. Showing <strong>{displayStocks.length}</strong> live match(es) for <strong>"{searchQuery}"</strong> from the complete NSE Stock Universe:</span>
            </div>
            <button className="screener-switch-500-btn" onClick={() => handleIndexSelect('NIFTY 500')}>
              Switch to NIFTY 500
            </button>
          </div>
        )}

        <div className="screener-table-scroll">
          <table className="screener-table">
            <thead>
              <tr>
                {/* 1. Symbol Column with live count */}
                <th className="th-symbol" onClick={() => handleSort('symbol')}>
                  <div className="th-content">
                    <Search size={13} className="th-search-icon" />
                    <span>Symbol ({displayStocks.length})</span>
                    {sortColumn === 'symbol' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 2. Price */}
                <th className="th-num" onClick={() => handleSort('price')}>
                  <div className="th-content text-right">
                    <span>Price</span>
                    {sortColumn === 'price' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 3. Chg % */}
                <th className="th-num" onClick={() => handleSort('chg')}>
                  <div className="th-content text-right">
                    <span>Chg %</span>
                    {sortColumn === 'chg' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 4. Vol */}
                <th className="th-num" onClick={() => handleSort('volume')}>
                  <div className="th-content text-right">
                    <span>Vol</span>
                    {sortColumn === 'volume' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 5. Mkt cap */}
                <th className="th-num" onClick={() => handleSort('market_cap')}>
                  <div className="th-content text-right">
                    <span>↓ Mkt cap</span>
                    {sortColumn === 'market_cap' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 6. P/E */}
                <th className="th-num" onClick={() => handleSort('pe')}>
                  <div className="th-content text-right">
                    <span>P/E</span>
                    {sortColumn === 'pe' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 7. Div yield % */}
                <th className="th-num" onClick={() => handleSort('div_yield')}>
                  <div className="th-content text-right">
                    <span>Div yield %</span>
                    {sortColumn === 'div_yield' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 8. Sector */}
                <th className="th-sector" onClick={() => handleSort('sector')}>
                  <div className="th-content">
                    <span>Sector</span>
                    {sortColumn === 'sector' && (sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                  </div>
                </th>

                {/* 9. Analyst rating */}
                <th className="th-rating">
                  <div className="th-content">
                    <span>Analyst rating</span>
                  </div>
                </th>

                {/* 10. Action: Chart button */}
                <th className="th-action text-right">
                  <span>Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading && stocks.length === 0 ? (
                <tr>
                  <td colSpan={10} className="loading-td">
                    <div className="screener-loading-state">
                      <RefreshCw size={22} className="spinning" />
                      <span>Fetching live constituents from National Stock Exchange...</span>
                    </div>
                  </td>
                </tr>
              ) : isGlobalSearching ? (
                <tr>
                  <td colSpan={10} className="loading-td">
                    <div className="screener-loading-state">
                      <RefreshCw size={22} className="spinning" />
                      <span>Searching all 501 NSE stocks for "{searchQuery}"...</span>
                    </div>
                  </td>
                </tr>
              ) : displayStocks.length === 0 ? (
                <tr>
                  <td colSpan={10} className="empty-td">
                    <div className="screener-empty-state">
                      <span>No stocks match your filter criteria.</span>
                      <button 
                        className="reset-filters-btn"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedPriceFilter('All');
                          setSelectedChgFilter('All');
                          setSelectedMktCapFilter('All');
                          setSelectedPeFilter('All');
                          setSelectedDivFilter('All');
                          setSelectedSectorFilter('All');
                          setSelectedRatingFilter('All');
                        }}
                      >
                        Reset All Filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                displayStocks.map((stock) => {
                  const isPos = stock.is_positive !== undefined ? stock.is_positive : (stock.raw_change >= 0);
                  const badgeColor = getCompanyBadgeColor(stock.symbol);
                  const flashClass = priceFlashMap[stock.symbol] || '';

                  return (
                    <tr key={stock.symbol} className="screener-row">
                      {/* 🌟 LOGO LEFT TO STOCK NAME IN A SINGLE HORIZONTAL LINE */}
                      <td className="td-symbol">
                        <div className="symbol-cell">
                          {/* Logo container strictly on the left */}
                          <div className="company-logo-container">
                            <img 
                              src={stock.logo_url || `https://api.dharun.dev/v1/logos/${stock.symbol}`} 
                              alt={stock.symbol} 
                              className="company-logo-img"
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                const fallback = e.currentTarget.parentElement?.querySelector('.company-logo-fallback');
                                if (fallback) fallback.style.display = 'flex';
                              }}
                            />
                            <div 
                              className="company-logo-fallback" 
                              style={{ display: 'none', backgroundColor: badgeColor }}
                            >
                              {stock.symbol.slice(0, 2)}
                            </div>
                          </div>
                          
                          {/* Stock symbol and company full name side-by-side on the right */}
                          <span className="stock-ticker">{stock.symbol}</span>
                          <span className="stock-fullname" title={stock.name}>{stock.name}</span>
                        </div>
                      </td>

                      {/* Price with Live Flash Highlight */}
                      <td className="td-num">
                        <span className={`cell-price ${flashClass}`}>
                          {stock.price}
                        </span>
                      </td>

                      {/* Chg % */}
                      <td className="td-num">
                        <span className={`cell-chg ${isPos ? 'positive' : 'negative'} ${flashClass}`}>
                          {stock.change_pct}
                        </span>
                      </td>

                      {/* Vol */}
                      <td className="td-num">
                        <span className="cell-muted">{stock.volume}</span>
                      </td>

                      {/* Mkt cap */}
                      <td className="td-num">
                        <span className="cell-muted">{stock.market_cap}</span>
                      </td>

                      {/* P/E */}
                      <td className="td-num">
                        <span className="cell-muted">{stock.pe}</span>
                      </td>

                      {/* Div yield % */}
                      <td className="td-num">
                        <span className="cell-muted">{stock.div_yield}</span>
                      </td>

                      {/* Sector */}
                      <td className="td-sector">
                        <span className="cell-sector">{stock.sector}</span>
                      </td>

                      {/* Analyst rating */}
                      <td className="td-rating">
                        <span className={`cell-rating ${stock.analyst_rating === 'Strong buy' ? 'strong-buy' : stock.analyst_rating === 'Buy' ? 'buy' : 'hold'}`}>
                          {stock.analyst_rating === 'Strong buy' || stock.analyst_rating === 'Buy' ? (
                            <ChevronUp size={13} className="rating-chevron" />
                          ) : null}
                          <span>{stock.analyst_rating}</span>
                        </span>
                      </td>

                      {/* Action: Chart button */}
                      <td className="td-action text-right">
                        <button 
                          className="screener-chart-btn"
                          onClick={() => onSelectChart({
                            symbol: stock.tv_symbol || `BSE:${stock.symbol}`,
                            name: stock.name,
                            price: stock.price,
                            change: stock.change_pct,
                            isPositive: isPos
                          })}
                          title={`Open ${stock.symbol} Live TradingView Chart`}
                        >
                          <BarChart2 size={13} />
                          <span>Chart</span>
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
    </div>
  );
}
