import React, { useState } from 'react';
import {
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  Package,
  Bell
} from 'lucide-react';
import { apiRequest, setAdminSession } from '../api';

const s = {
  card: {
    width: '100%',
    maxWidth: 'none',
    background: 'transparent',
    borderRadius: 0,
    border: 'none',
    boxShadow: 'none',
    padding: 0
  },
  fieldGroup: {
    marginBottom: 16
  },
  label: {
    display: 'block',
    fontSize: 12.5,
    fontWeight: 700,
    color: '#334155',
    marginBottom: 7
  },
  inputWrap: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center'
  },
  iconLeft: {
    position: 'absolute',
    left: 13,
    color: '#94a3b8',
    pointerEvents: 'none'
  },
  input: {
    width: '100%',
    padding: '13px 42px 13px 40px',
    borderRadius: 12,
    border: '1.5px solid #e2e8f0',
    fontSize: 14.5,
    color: '#0f172a',
    background: '#ffffff',
    fontFamily: 'inherit',
    outline: 'none'
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    border: 'none',
    background: 'none',
    color: '#94a3b8',
    cursor: 'pointer',
    display: 'grid',
    placeItems: 'center',
    padding: 0
  },
  submitBtn: {
    width: '100%',
    marginTop: 6,
    padding: '13px 18px',
    borderRadius: 12,
    border: 'none',
    background: 'linear-gradient(135deg, #FF5200 0%, #FF6D00 100%)',
    color: '#ffffff',
    fontWeight: 800,
    fontSize: 14.5,
    fontFamily: 'inherit',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    boxShadow: '0 12px 24px rgba(255, 82, 0, 0.25)'
  },
  errorBox: {
    background: '#fef2f2',
    border: '1px solid #fecaca',
    color: '#dc2626',
    padding: '10px 13px',
    borderRadius: 11,
    fontSize: 12.5,
    fontWeight: 600,
    marginBottom: 14
  },
  footNote: {
    marginTop: 20,
    paddingTop: 15,
    borderTop: '1px solid #f1f5f9',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    fontSize: 12,
    color: '#64748b',
    fontWeight: 600
  }
};

export default function AdminLogin({ onLoginSuccess }) {
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify({ password })
      });
      setAdminSession(res.token, res.user);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-split-shell">
        <aside className="login-hero-panel">
          <div className="login-brand-lockup">
            <img className="login-brand-mark" src={`${import.meta.env.BASE_URL}radha-swami-logo.jpg`} alt="Radha Swami Sweets" />
            <span>Radha Swami POS</span>
          </div>
          <div className="hero-pill-tag">OPERATIONS &amp; KITCHEN TERMINAL</div>
          <h1>Store command<br /><span>control center.</span></h1>
          <p>Dedicated point-of-sale, KDS ticket queue, inventory matrix &amp; billing terminal for Tansen Complex, Rewa.</p>
          <div className="hero-feature-stack">
            <div className="hero-feat-row"><Bell size={18} /> Real-time KOT alerts &amp; 4-digit handover PIN</div>
            <div className="hero-feat-row"><Package size={18} /> Multi-variant pricing &amp; live stock sync</div>
            <div className="hero-feat-row"><ShieldCheck size={18} /> Encrypted operator workstation session</div>
          </div>
          <p className="login-hero-footer">Radha Swami Operations Suite • Workstation v2.0</p>
        </aside>

        <section className="login-form-panel">
          <div style={s.card}>
            <div className="login-form-heading">
              <h2>Operator Sign In</h2>
              <p>Authenticate to unlock the Radha Swami POS &amp; Order Management software.</p>
            </div>

            {error && <div style={s.errorBox}>{error}</div>}

            <form onSubmit={handleSubmit}>
              <div style={s.fieldGroup}>
                <label htmlFor="admin-password-input" style={s.label}>Operator Password</label>
                <div style={s.inputWrap}>
                  <Lock size={17} style={s.iconLeft} />
                  <input
                    id="admin-password-input"
                    style={s.input}
                    type={showPass ? 'text' : 'password'}
                    placeholder="Enter operator password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    autoFocus
                    required
                  />
                  <button
                    type="button"
                    style={s.eyeBtn}
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button type="submit" style={s.submitBtn} disabled={loading}>
                <span>{loading ? 'Authenticating...' : 'Unlock Operations Terminal'}</span>
                <ArrowRight size={17} />
              </button>
            </form>

            <div style={s.footNote}>
              <ShieldCheck size={15} color="#FF5200" />
              <span>Radha Swami POS • Internal Store Workstation</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
