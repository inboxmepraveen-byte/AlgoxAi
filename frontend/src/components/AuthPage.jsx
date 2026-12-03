import React, { useState, useEffect } from 'react';
import {
  Lock, Mail, User, Eye, EyeOff, ArrowRight,
  TrendingUp, ShieldCheck, Activity, Sparkles, Sun, Moon, AlertCircle
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import './AuthPage.css';

export default function AuthPage({ onAuthSuccess, theme = 'dark', onToggleTheme }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [slowWarmup, setSlowWarmup] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Pre-wake backend & database as soon as Login page opens
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/v1/health/`).catch(() => {});
  }, []);

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'register') {
      if (!fullName.trim()) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setIsSubmitting(true);
    setSlowWarmup(false);

    const controller = new AbortController();
    const slowTimer = setTimeout(() => setSlowWarmup(true), 3500);
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    try {
      const endpoint = mode === 'login' ? '/api/v1/auth/login/' : '/api/v1/auth/register/';
      const payload =
        mode === 'login'
          ? { email: cleanEmail, password }
          : { full_name: fullName.trim(), email: cleanEmail, password };

      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Authentication failed. Please try again.');
        return;
      }

      if (data.token && data.user) {
        onAuthSuccess(data.token, data.user);
      } else {
        setErrorMsg('Unexpected response from authentication server.');
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        setErrorMsg('Server took too long to wake up. Please click Sign In again.');
      } else {
        setErrorMsg('Unable to reach the server. Please check your connection and try again.');
      }
    } finally {
      clearTimeout(slowTimer);
      clearTimeout(timeoutId);
      setSlowWarmup(false);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page" data-theme={theme}>
      <div className="auth-ambient-glow auth-glow-1" />
      <div className="auth-ambient-glow auth-glow-2" />

      {onToggleTheme && (
        <button
          type="button"
          className="auth-theme-toggle"
          onClick={onToggleTheme}
          title="Toggle Dark/Light Theme"
        >
          {theme === 'light' ? <Moon size={17} /> : <Sun size={17} color="#F59E0B" />}
        </button>
      )}

      <div className="auth-shell">
        {/* Left Feature Showcase */}
        <div className="auth-hero-panel">
          <div className="auth-brand-header">
            <img src="/logo.jpg" alt="AlgoX AI" className="auth-brand-logo" />
            <div>
              <span className="auth-brand-title">
                AlgoX<span className="auth-brand-accent">AI</span>
              </span>
              <span className="auth-brand-tag">Quantitative Market Terminal</span>
            </div>
          </div>

          <h1 className="auth-hero-heading">
            Precision Institutional Edge for <span className="auth-text-gradient">NSE &amp; BSE</span>
          </h1>
          <p className="auth-hero-desc">
            Real-time CPR breakout scanners, Scott Carney Harmonic PRZ detection, Half Bat setups, and automated NIFTY Telegram alerts in one workspace.
          </p>

          <div className="auth-features-list">
            <div className="auth-feature-item">
              <div className="auth-feature-icon teal">
                <TrendingUp size={18} />
              </div>
              <div>
                <strong>Live CPR &amp; Index Screener</strong>
                <span>Full NIFTY 50, Midcap 50, Next 50 &amp; NIFTY 500 constituents with session close freeze</span>
              </div>
            </div>

            <div className="auth-feature-item">
              <div className="auth-feature-icon purple">
                <Sparkles size={18} />
              </div>
              <div>
                <strong>Harmonic Group 1, 2 &amp; Half Bat</strong>
                <span>Multi-timeframe 1W, 1D &amp; 4H PRZ zones with 0.382 break and cascading roll rules</span>
              </div>
            </div>

            <div className="auth-feature-item">
              <div className="auth-feature-icon blue">
                <Activity size={18} />
              </div>
              <div>
                <strong>NSE 500 Sector Treemap</strong>
                <span>Live market-cap weighted sector breadth and instant stock drilldown</span>
              </div>
            </div>
          </div>

          <div className="auth-security-badge">
            <ShieldCheck size={16} />
            <span>Database-backed PBKDF2 encrypted credentials &amp; token session</span>
          </div>
        </div>

        {/* Right Authentication Form */}
        <div className="auth-card">
          <div className="auth-card-tabs">
            <button
              type="button"
              className={`auth-tab-btn ${mode === 'login' ? 'active' : ''}`}
              onClick={() => handleModeSwitch('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`auth-tab-btn ${mode === 'register' ? 'active' : ''}`}
              onClick={() => handleModeSwitch('register')}
            >
              Create Account
            </button>
          </div>

          <div className="auth-card-heading">
            <h2>{mode === 'login' ? 'Welcome back, Trader' : 'Open your AlgoX AI account'}</h2>
            <p>
              {mode === 'login'
                ? 'Sign in with your credentials to access live scanners & strategies.'
                : 'Register once — your account is securely stored in the database.'}
            </p>
          </div>

          {errorMsg && (
            <div className="auth-error-banner" role="alert">
              <AlertCircle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div className="auth-field">
                <label htmlFor="auth-fullname">Full Name</label>
                <div className="auth-input-wrap">
                  <User size={16} className="auth-input-icon" />
                  <input
                    id="auth-fullname"
                    type="text"
                    placeholder="e.g. Praveen Anand"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email">Email Address</label>
              <div className="auth-input-wrap">
                <Mail size={16} className="auth-input-icon" />
                <input
                  id="auth-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password">Password</label>
              <div className="auth-input-wrap">
                <Lock size={16} className="auth-input-icon" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div className="auth-field">
                <label htmlFor="auth-confirm-password">Confirm Password</label>
                <div className="auth-input-wrap">
                  <Lock size={16} className="auth-input-icon" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              className="auth-submit-btn"
              disabled={isSubmitting}
            >
              <span>
                {isSubmitting
                  ? slowWarmup
                    ? 'Waking cloud server, please wait...'
                    : mode === 'login'
                      ? 'Signing In...'
                      : 'Creating Account...'
                  : mode === 'login'
                    ? 'Sign In to Terminal'
                    : 'Create Account & Launch'}
              </span>
              {!isSubmitting && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="auth-footer-switch">
            {mode === 'login' ? (
              <span>
                New to AlgoX AI?{' '}
                <button type="button" onClick={() => handleModeSwitch('register')}>
                  Create an account
                </button>
              </span>
            ) : (
              <span>
                Already have an account?{' '}
                <button type="button" onClick={() => handleModeSwitch('login')}>
                  Sign in here
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

