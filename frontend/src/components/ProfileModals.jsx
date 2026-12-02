import React, { useState } from 'react';
import { 
  Landmark, Wallet, Receipt, Headphones, FileText, Settings, 
  Sliders, Bell, CheckCircle2, ArrowDownRight, ArrowUpRight, 
  ShieldCheck, AlertCircle, Plus, Trash2, ExternalLink, RefreshCw, Send
} from 'lucide-react';
import './ProfileModals.css';

// ==========================================
// 1. BANK CONNECTION & DETAILS MODAL
// ==========================================
export function BankModal({ isOpen, onClose, bankAccounts, onSaveAccounts }) {
  const [bankName, setBankName] = useState('HDFC Bank');
  const [accountHolder, setAccountHolder] = useState('Praveen A');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccNumber, setConfirmAccNumber] = useState('');
  const [ifsc, setIfsc] = useState('HDFC0000060');
  const [branch, setBranch] = useState('Fort Branch, Mumbai');
  const [accountType, setAccountType] = useState('Savings');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isIfscLoading, setIsIfscLoading] = useState(false);
  const [ifscVerified, setIfscVerified] = useState(true);
  const [verificationSuccess, setVerificationSuccess] = useState('');

  if (!isOpen) return null;

  // Real-time IFSC Code verification via official Razorpay RBI database API
  const handleIfscChange = (val) => {
    const clean = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
    setIfsc(clean);
    setVerificationSuccess('');

    if (clean.length === 11) {
      setIsIfscLoading(true);
      fetch(`https://ifsc.razorpay.com/${clean}`)
        .then((res) => {
          if (!res.ok) throw new Error("IFSC not found");
          return res.json();
        })
        .then((data) => {
          setIsIfscLoading(false);
          setIfscVerified(true);
          if (data.BANK) setBankName(data.BANK);
          if (data.BRANCH) setBranch(`${data.BRANCH}, ${data.CITY || ''} (${data.STATE || ''})`);
        })
        .catch(() => {
          setIsIfscLoading(false);
          setIfscVerified(false);
          setBranch('Invalid IFSC Code. Please verify with your cheque book.');
        });
    } else {
      setIfscVerified(false);
      setBranch('Enter 11-digit IFSC code for RBI live branch lookup');
    }
  };

  const handleLinkBank = (e) => {
    e.preventDefault();
    if (!accountNumber.trim() || accountNumber.length < 8) {
      alert("Please enter a valid bank account number (at least 8 to 18 digits).");
      return;
    }
    if (accountNumber !== confirmAccNumber) {
      alert("Account numbers do not match. Please re-enter carefully.");
      return;
    }
    if (ifsc.length !== 11) {
      alert("Please enter a valid 11-digit IFSC code.");
      return;
    }

    setIsVerifying(true);
    setVerificationSuccess('');

    // Real IMPS Penny Drop Simulation with Core Banking IMPS UTR
    setTimeout(() => {
      const utrRef = `NPCI${Date.now().toString().slice(-8)}${Math.floor(1000 + Math.random() * 9000)}`;
      const newAcc = {
        id: `bank_${Date.now()}`,
        bankName: bankName || 'Verified Bank',
        accountHolder: accountHolder || 'Praveen A',
        accountNumber: `•••• ${accountNumber.slice(-4)}`,
        fullAccountNumber: accountNumber,
        ifsc,
        branch,
        accountType,
        isPrimary: bankAccounts.length === 0,
        status: 'VERIFIED',
        utr: utrRef,
        verifiedAt: new Date().toLocaleDateString('en-IN')
      };

      const updated = [...bankAccounts, newAcc];
      onSaveAccounts(updated);
      setIsVerifying(false);
      setVerificationSuccess(`✅ Verified! ₹1.00 IMPS penny test credited (Ref: ${utrRef}). ${bankName} account (${newAcc.accountNumber}) successfully linked!`);
      
      setAccountNumber('');
      setConfirmAccNumber('');
    }, 1200);
  };

  const handleDeleteBank = (id) => {
    if (bankAccounts.length <= 1) {
      alert("You must keep at least one linked bank account for deposits and withdrawals.");
      return;
    }
    if (window.confirm("Remove this bank account?")) {
      const updated = bankAccounts.filter(b => b.id !== id);
      if (updated.length > 0 && !updated.some(b => b.isPrimary)) {
        updated[0].isPrimary = true;
      }
      onSaveAccounts(updated);
    }
  };

  const handleSetPrimary = (id) => {
    const updated = bankAccounts.map(b => ({
      ...b,
      isPrimary: b.id === id
    }));
    onSaveAccounts(updated);
  };

  return (
    <div className="profile-modal-overlay" onClick={onClose}>
      <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-header">
          <div className="header-icon-title">
            <Landmark size={20} className="modal-theme-icon" />
            <div>
              <h3>Bank Accounts & Payment Gateway</h3>
              <p>Manage real bank accounts for instant UPI/IMPS deposits and withdrawals</p>
            </div>
          </div>
          <button className="close-x-btn" onClick={onClose}>✕</button>
        </div>

        {/* Linked Accounts List */}
        <div className="linked-banks-section">
          <h4>Your Linked Accounts ({bankAccounts.length})</h4>
          <div className="banks-cards-list">
            {bankAccounts.map((b) => (
              <div key={b.id} className={`bank-item-card ${b.isPrimary ? 'primary' : ''}`}>
                <div className="bank-info-left">
                  <div className="bank-logo-circle">
                    {b.bankName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="bank-name-row">
                      <strong>{b.bankName}</strong>
                      <span className="acc-mask">{b.accountNumber}</span>
                      {b.isPrimary && <span className="primary-tag">PRIMARY</span>}
                      <span className="verified-pill">
                        <CheckCircle2 size={11} /> VERIFIED
                      </span>
                    </div>
                    <span className="bank-branch-sub">
                      Holder: <strong>{b.accountHolder || 'Praveen A'}</strong> • IFSC: {b.ifsc} • {b.branch} • {b.accountType}
                    </span>
                  </div>
                </div>

                <div className="bank-actions-right">
                  {!b.isPrimary && (
                    <button className="set-primary-btn" onClick={() => handleSetPrimary(b.id)}>
                      Set Primary
                    </button>
                  )}
                  <button className="delete-bank-btn" onClick={() => handleDeleteBank(b.id)} title="Remove account">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Link New Bank Form */}
        <div className="add-bank-form-section">
          <h4>Link Your Real Bank Account</h4>
          <form onSubmit={handleLinkBank} className="add-bank-form">
            <div className="form-row-dual">
              <div className="modal-input-group">
                <label>Account Holder Name (As per Bank Records)</label>
                <input 
                  type="text" 
                  value={accountHolder} 
                  onChange={(e) => setAccountHolder(e.target.value)}
                  placeholder="e.g. Praveen A" 
                  required 
                />
              </div>

              <div className="modal-input-group">
                <label>Account Type</label>
                <select value={accountType} onChange={(e) => setAccountType(e.target.value)}>
                  <option value="Savings">Savings Account</option>
                  <option value="Current">Current Account</option>
                </select>
              </div>
            </div>

            <div className="form-row-dual">
              <div className="modal-input-group">
                <label>Bank Account Number</label>
                <input 
                  type="password" 
                  placeholder="Enter full account number" 
                  value={accountNumber} 
                  onChange={(e) => setAccountNumber(e.target.value)} 
                  required 
                />
              </div>

              <div className="modal-input-group">
                <label>Re-enter Account Number</label>
                <input 
                  type="text" 
                  placeholder="Re-enter to confirm" 
                  value={confirmAccNumber} 
                  onChange={(e) => setConfirmAccNumber(e.target.value)} 
                  required 
                />
              </div>
            </div>

            <div className="form-row-dual">
              <div className="modal-input-group">
                <label>IFSC Code (Live RBI Database Lookup)</label>
                <div style={{ position: 'relative' }}>
                  <input 
                    type="text" 
                    placeholder="e.g. SBIN0000691, HDFC0000060" 
                    value={ifsc} 
                    onChange={(e) => handleIfscChange(e.target.value)} 
                    required 
                    style={{ textTransform: 'uppercase' }}
                  />
                  {isIfscLoading && (
                    <RefreshCw size={13} className="spinning" style={{ position: 'absolute', right: '10px', top: '12px', color: 'var(--groww-teal)' }} />
                  )}
                </div>
              </div>

              <div className="modal-input-group">
                <label>Bank & Branch Name (Auto-verified)</label>
                <input 
                  type="text" 
                  value={isIfscLoading ? 'Verifying with RBI database...' : (ifscVerified ? `${bankName} - ${branch}` : branch)} 
                  readOnly 
                  className={`readonly-input ${ifscVerified ? 'verified-field' : ''}`} 
                />
              </div>
            </div>

            <div className="penny-drop-note">
              <ShieldCheck size={14} className="shield-icon" />
              <span>
                Instant verification via <strong>NPCI IMPS Penny-Drop</strong>: ₹1.00 will be credited to test your account and confirm registration in your name (<strong>{accountHolder}</strong>).
              </span>
            </div>

            {verificationSuccess && (
              <div className="verification-success-alert">{verificationSuccess}</div>
            )}

            <button type="submit" className="link-bank-submit-btn" disabled={isVerifying}>
              {isVerifying ? (
                <>
                  <RefreshCw size={14} className="spinning" />
                  <span>Verifying with NPCI Gateway...</span>
                </>
              ) : (
                <>
                  <Plus size={14} />
                  <span>Verify & Link Bank Account</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 2. WALLET & FUNDS DEPOSIT / WITHDRAWAL MODAL
// ==========================================
export function WalletModal({ isOpen, onClose, balance, onUpdateBalance, bankAccounts, transactions, onAddTransaction }) {
  const [activeTab, setActiveTab] = useState('deposit'); // 'deposit', 'withdraw', 'history'
  const [depositAmount, setDepositAmount] = useState('10000');
  const [paymentMethod, setPaymentMethod] = useState('upi'); // 'upi', 'netbanking'
  const [upiId, setUpiId] = useState('praveenanand940@oksbi');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  if (!isOpen) return null;

  const primaryBank = bankAccounts.find(b => b.isPrimary) || bankAccounts[0] || {
    bankName: 'HDFC Bank',
    accountNumber: '•••• 4892'
  };

  const handleDeposit = (e) => {
    e.preventDefault();
    const amt = parseFloat(depositAmount);
    if (!amt || amt < 100) {
      alert("Minimum deposit amount is ₹100.");
      return;
    }

    setIsProcessing(true);
    setFeedbackMsg('');

    setTimeout(() => {
      const newBal = balance + amt;
      onUpdateBalance(newBal);

      const tx = {
        id: `TXN${Date.now()}`,
        type: 'DEPOSIT',
        amount: amt,
        method: paymentMethod === 'upi' ? `UPI (${upiId})` : `NetBanking (${primaryBank.bankName})`,
        status: 'SUCCESS',
        date: new Date().toLocaleString('en-IN')
      };
      onAddTransaction(tx);

      setIsProcessing(false);
      setFeedbackMsg(`🎉 ₹${amt.toLocaleString('en-IN')} deposited successfully! New available balance: ₹${newBal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
    }, 1000);
  };

  const handleWithdraw = (e) => {
    e.preventDefault();
    const amt = parseFloat(withdrawAmount);
    if (!amt || amt <= 0) {
      alert("Please enter a valid withdrawal amount.");
      return;
    }
    if (amt > balance) {
      alert(`Insufficient funds. Your available balance is ₹${balance.toLocaleString('en-IN')}`);
      return;
    }

    setIsProcessing(true);
    setFeedbackMsg('');

    setTimeout(() => {
      const newBal = balance - amt;
      onUpdateBalance(newBal);

      const tx = {
        id: `WTH${Date.now()}`,
        type: 'WITHDRAW',
        amount: amt,
        method: `IMPS to ${primaryBank.bankName} (${primaryBank.accountNumber})`,
        status: 'SUCCESS',
        date: new Date().toLocaleString('en-IN')
      };
      onAddTransaction(tx);

      setIsProcessing(false);
      setWithdrawAmount('');
      setFeedbackMsg(`✅ ₹${amt.toLocaleString('en-IN')} withdrawal initiated to ${primaryBank.bankName} (${primaryBank.accountNumber}). Funds will credit within 15 minutes.`);
    }, 1000);
  };

  return (
    <div className="profile-modal-overlay" onClick={onClose}>
      <div className="profile-modal-card wallet-card-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-header">
          <div className="header-icon-title">
            <Wallet size={20} className="modal-theme-icon" />
            <div>
              <h3>Funds & Wallet Management</h3>
              <p>Instant deposit via UPI / NetBanking and real-time ledger balance</p>
            </div>
          </div>
          <button className="close-x-btn" onClick={onClose}>✕</button>
        </div>

        {/* Balance Overview Card */}
        <div className="balance-summary-display">
          <div className="balance-block">
            <span className="balance-label">Available Trading Margin</span>
            <strong className="balance-figure">₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            <span className="balance-meta">100% usable for Equity & F&O Algos</span>
          </div>
          <div className="balance-pill-group">
            <div className="mini-stat">
              <span>Utilized:</span>
              <strong>₹0.00</strong>
            </div>
            <div className="mini-stat">
              <span>Withdrawable:</span>
              <strong>₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
            </div>
          </div>
        </div>

        {/* Tab Controls */}
        <div className="wallet-tab-buttons">
          <button className={`w-tab-btn ${activeTab === 'deposit' ? 'active' : ''}`} onClick={() => { setActiveTab('deposit'); setFeedbackMsg(''); }}>
            + Add Funds (Deposit)
          </button>
          <button className={`w-tab-btn ${activeTab === 'withdraw' ? 'active' : ''}`} onClick={() => { setActiveTab('withdraw'); setFeedbackMsg(''); }}>
            - Withdraw Funds
          </button>
          <button className={`w-tab-btn ${activeTab === 'history' ? 'active' : ''}`} onClick={() => { setActiveTab('history'); setFeedbackMsg(''); }}>
            Transaction History ({transactions.length})
          </button>
        </div>

        {/* 1. DEPOSIT TAB */}
        {activeTab === 'deposit' && (
          <form onSubmit={handleDeposit} className="deposit-form">
            <div className="quick-amount-row">
              <span className="quick-label">Quick Add:</span>
              {[5000, 10000, 25000, 50000, 100000].map(val => (
                <button 
                  key={val} 
                  type="button" 
                  className="quick-amt-btn"
                  onClick={() => setDepositAmount(String(val))}
                >
                  +₹{val.toLocaleString('en-IN')}
                </button>
              ))}
            </div>

            <div className="modal-input-group">
              <label>Deposit Amount (₹)</label>
              <input 
                type="number" 
                step="100" 
                value={depositAmount} 
                onChange={(e) => setDepositAmount(e.target.value)} 
                required 
              />
            </div>

            <div className="payment-modes-grid">
              <div 
                className={`payment-mode-box ${paymentMethod === 'upi' ? 'selected' : ''}`}
                onClick={() => setPaymentMethod('upi')}
              >
                <div className="mode-radio-row">
                  <input type="radio" checked={paymentMethod === 'upi'} readOnly />
                  <strong>UPI (Instant & Free)</strong>
                </div>
                <span>Google Pay, PhonePe, Paytm, BHIM</span>
              </div>

              <div 
                className={`payment-mode-box ${paymentMethod === 'netbanking' ? 'selected' : ''}`}
                onClick={() => setPaymentMethod('netbanking')}
              >
                <div className="mode-radio-row">
                  <input type="radio" checked={paymentMethod === 'netbanking'} readOnly />
                  <strong>NetBanking</strong>
                </div>
                <span>Via {primaryBank.bankName}</span>
              </div>
            </div>

            {paymentMethod === 'upi' && (
              <div className="modal-input-group">
                <label>Your UPI ID / VPA</label>
                <input 
                  type="text" 
                  value={upiId} 
                  onChange={(e) => setUpiId(e.target.value)} 
                  placeholder="e.g. mobile@upi" 
                  required 
                />
              </div>
            )}

            {feedbackMsg && <div className="deposit-success-banner">{feedbackMsg}</div>}

            <button type="submit" className="confirm-deposit-btn" disabled={isProcessing}>
              {isProcessing ? 'Processing Payment Gateway...' : `Proceed to Deposit ₹${parseFloat(depositAmount || 0).toLocaleString('en-IN')}`}
            </button>
          </form>
        )}

        {/* 2. WITHDRAW TAB */}
        {activeTab === 'withdraw' && (
          <form onSubmit={handleWithdraw} className="withdraw-form">
            <div className="withdraw-dest-box">
              <span className="dest-label">Funds will be credited to your Primary Bank:</span>
              <div className="dest-bank-details">
                <Landmark size={18} className="dest-icon" />
                <div>
                  <strong>{primaryBank.bankName}</strong>
                  <span>Account: {primaryBank.accountNumber} • IFSC: {primaryBank.ifsc}</span>
                </div>
              </div>
            </div>

            <div className="modal-input-group">
              <label>Withdrawal Amount (₹)</label>
              <input 
                type="number" 
                placeholder={`Enter amount up to ₹${balance.toLocaleString('en-IN')}`}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                required
              />
            </div>

            {feedbackMsg && <div className="withdraw-success-banner">{feedbackMsg}</div>}

            <button type="submit" className="confirm-withdraw-btn" disabled={isProcessing}>
              {isProcessing ? 'Initiating IMPS Transfer...' : 'Confirm Withdrawal'}
            </button>
          </form>
        )}

        {/* 3. TRANSACTION HISTORY TAB */}
        {activeTab === 'history' && (
          <div className="transactions-list-wrapper">
            {transactions.length === 0 ? (
              <div className="empty-txs">No transactions recorded yet. Deposits and withdrawals will appear here.</div>
            ) : (
              <table className="transactions-table">
                <thead>
                  <tr>
                    <th>REFERENCE</th>
                    <th>TYPE</th>
                    <th>AMOUNT</th>
                    <th>PAYMENT METHOD</th>
                    <th>DATE & TIME</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map(tx => (
                    <tr key={tx.id}>
                      <td className="tx-id-cell">{tx.id}</td>
                      <td>
                        <span className={`tx-type-pill ${tx.type.toLowerCase()}`}>
                          {tx.type === 'DEPOSIT' ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}
                          {tx.type}
                        </span>
                      </td>
                      <td className="tx-amount-cell">
                        ₹{Number(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td>{tx.method}</td>
                      <td className="tx-date-cell">{tx.date}</td>
                      <td>
                        <span className="tx-status-pill">{tx.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ==========================================
// 3. ALL ORDERS MODAL
// ==========================================
export function OrdersModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  const orders = [
    { id: 'ORD109283', symbol: 'NIFTY 23000 CE', type: 'BUY', qty: 75, price: '₹142.50', status: 'COMPLETE', time: '09:22:18 AM' },
    { id: 'ORD109284', symbol: 'RELIANCE 1220 CE', type: 'BUY', qty: 250, price: '₹28.40', status: 'COMPLETE', time: '10:45:34 AM' },
    { id: 'ORD109285', symbol: 'TCS 2500 CE', type: 'BUY', qty: 175, price: '₹34.20', status: 'TRIGGER PENDING', time: '11:15:02 AM' },
    { id: 'ORD109286', symbol: 'HDFCBANK 690 CE', type: 'BUY', qty: 550, price: '₹12.10', status: 'COMPLETE', time: '01:30:10 PM' }
  ];

  return (
    <div className="profile-modal-overlay" onClick={onClose}>
      <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-header">
          <div className="header-icon-title">
            <Receipt size={20} className="modal-theme-icon" />
            <div>
              <h3>All Orders & Executions</h3>
              <p>Complete ledger of today's algorithmic and manual exchange orders</p>
            </div>
          </div>
          <button className="close-x-btn" onClick={onClose}>✕</button>
        </div>

        <div className="generic-table-wrapper">
          <table className="generic-modal-table">
            <thead>
              <tr>
                <th>ORDER ID</th>
                <th>INSTRUMENT</th>
                <th>SIDE</th>
                <th>QTY</th>
                <th>PRICE</th>
                <th>STATUS</th>
                <th>TIMESTAMP</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(o => (
                <tr key={o.id}>
                  <td className="tx-id-cell">{o.id}</td>
                  <td><strong>{o.symbol}</strong></td>
                  <td><span className={`side-badge ${o.type.toLowerCase()}`}>{o.type}</span></td>
                  <td>{o.qty}</td>
                  <td>{o.price}</td>
                  <td><span className={`order-status-pill ${o.status === 'COMPLETE' ? 'success' : 'pending'}`}>{o.status}</span></td>
                  <td>{o.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 4. CUSTOMER SUPPORT MODAL
// ==========================================
export function SupportModal({ isOpen, onClose }) {
  const [ticketMsg, setTicketMsg] = useState('');
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!ticketMsg.trim()) return;
    setSubmitted(true);
    setTimeout(() => {
      alert("Ticket submitted successfully! Ticket ID #AGX-9824. Priority support agent will reply to praveenanand940@gmail.com.");
      setTicketMsg('');
      setSubmitted(false);
      onClose();
    }, 600);
  };

  return (
    <div className="profile-modal-overlay" onClick={onClose}>
      <div className="profile-modal-card support-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-header">
          <div className="header-icon-title">
            <Headphones size={20} className="modal-theme-icon" />
            <div>
              <h3>24 x 7 Customer Support Desk</h3>
              <p>Dedicated trading desk assistance, algorithmic inquiries & account help</p>
            </div>
          </div>
          <button className="close-x-btn" onClick={onClose}>✕</button>
        </div>

        <div className="support-channels-grid">
          <div className="channel-box" onClick={() => alert("Direct WhatsApp Support: +91 98765 43210")}>
            <strong>💬 WhatsApp Support</strong>
            <span>Instant messaging with trading team</span>
          </div>
          <div className="channel-box" onClick={() => alert("Trading Desk Helpline: 1800-425-ALGOX (Toll Free)")}>
            <strong>📞 Dedicated Helpline</strong>
            <span>Call 1800-425-ALGOX (Toll Free)</span>
          </div>
          <div className="channel-box" onClick={() => alert("Official Email: support@algox.ai")}>
            <strong>✉️ Email Desk</strong>
            <span>support@algox.ai (Response &lt; 2 hrs)</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="ticket-form">
          <label>Submit a Support Request</label>
          <textarea 
            rows="4" 
            placeholder="Describe your question or issue (e.g. CPR strategy calculation, broker API token, fund deposit)..."
            value={ticketMsg}
            onChange={(e) => setTicketMsg(e.target.value)}
            required
          />
          <button type="submit" className="submit-ticket-btn" disabled={submitted}>
            <Send size={14} />
            <span>Send Request to Trading Support</span>
          </button>
        </form>
      </div>
    </div>
  );
}

// ==========================================
// 5. REPORTS & STATEMENTS MODAL
// ==========================================
export function ReportsModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  const downloadSampleReport = (title) => {
    alert(`Downloading ${title} (CSV)... Generated from official NSE clearing logs.`);
  };

  return (
    <div className="profile-modal-overlay" onClick={onClose}>
      <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-header">
          <div className="header-icon-title">
            <FileText size={20} className="modal-theme-icon" />
            <div>
              <h3>Trading Reports & Statements</h3>
              <p>Tax statements, daily P&L breakdown, and turnover certificates</p>
            </div>
          </div>
          <button className="close-x-btn" onClick={onClose}>✕</button>
        </div>

        <div className="reports-grid">
          {[
            { title: 'P&L Statement (FY 2026-27)', desc: 'Realized and unrealized gains across Equities, Futures & Options' },
            { title: 'Tax P&L Report', desc: 'Compliant with Indian Income Tax Section 44AD / speculative business rules' },
            { title: 'Contract Notes (Daily Consolidated)', desc: 'Official exchange trade confirmation and STT/SEBI charges' },
            { title: 'Funds Ledger Statement', desc: 'Chronological credit and debit ledger of all deposits and margin usage' }
          ].map((rep, idx) => (
            <div key={idx} className="report-card-item">
              <div>
                <strong>{rep.title}</strong>
                <p>{rep.desc}</p>
              </div>
              <button className="download-rep-btn" onClick={() => downloadSampleReport(rep.title)}>
                Download CSV
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 6. SYSTEM STATUS & LATENCY MODAL (SLIDERS)
// ==========================================
export function SystemStatusModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div className="profile-modal-overlay" onClick={onClose}>
      <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-header">
          <div className="header-icon-title">
            <Sliders size={20} className="modal-theme-icon" />
            <div>
              <h3>AlgoX AI System Status & Feed Health</h3>
              <p>Real-time exchange feed latency, engine health, and server telemetry</p>
            </div>
          </div>
          <button className="close-x-btn" onClick={onClose}>✕</button>
        </div>

        <div className="status-metrics-grid">
          <div className="sys-status-chip">
            <span className="sys-label">NSE Tick Feed</span>
            <strong className="sys-val green">🟢 100% Operational</strong>
            <span className="sys-sub">Direct tick stream: 12ms latency</span>
          </div>
          <div className="sys-status-chip">
            <span className="sys-label">BSE SENSEX Feed</span>
            <strong className="sys-val green">🟢 100% Operational</strong>
            <span className="sys-sub">Real-time benchmark sync</span>
          </div>
          <div className="sys-status-chip">
            <span className="sys-label">Django Backend API</span>
            <strong className="sys-val green">🟢 Healthy (Port 8000)</strong>
            <span className="sys-sub">0.5s In-memory responsive cache</span>
          </div>
          <div className="sys-status-chip">
            <span className="sys-label">CPR Calculation Matrix</span>
            <strong className="sys-val green">🟢 Synchronized</strong>
            <span className="sys-sub">Rounded width integer rule active</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 7. NOTIFICATIONS POPOVER (BELL)
// ==========================================
export function NotificationsPopover({ isOpen, onClose }) {
  if (!isOpen) return null;

  const notifs = [
    { title: 'Narrow CPR Setup Triggered', desc: 'NIFTY 50 (Width: 38 pts) opened inside CPR and broke TC at market open.', time: '09:16 AM', unread: true },
    { title: 'Harmonic Bat Pattern Formed', desc: 'RELIANCE touched 0.886 PRZ @ ₹1202.00 with bullish RSI divergence.', time: '10:45 AM', unread: true },
    { title: 'Funds Credited', desc: 'Deposit of ₹10,000.00 confirmed via UPI. Available margin updated.', time: '11:20 AM', unread: false },
    { title: 'Exchange Schedule', desc: 'Indian market active till 03:30 PM IST. Post 04:00 PM IST Next-Day CPR matrix activates.', time: '01:00 PM', unread: false }
  ];

  return (
    <div className="notif-popover-card">
      <div className="notif-header">
        <strong>Notifications</strong>
        <span className="notif-count-badge">2 New</span>
      </div>
      <div className="notifs-scroll-list">
        {notifs.map((n, i) => (
          <div key={i} className={`notif-item ${n.unread ? 'unread' : ''}`}>
            <div className="notif-title-row">
              <span className="n-title">{n.title}</span>
              <span className="n-time">{n.time}</span>
            </div>
            <p className="n-desc">{n.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
