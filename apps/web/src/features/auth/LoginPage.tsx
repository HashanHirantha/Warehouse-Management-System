import React, { useState } from 'react';
import { Leaf, ShieldCheck } from 'lucide-react';
import { useApp } from '../../store/AppContext';

const DEMO_USERS = [
  { username: 'admin', label: 'S. Perera', role: 'ADMIN — Full Access + Layout Designer' },
  { username: 'supervisor', label: 'N. Silva', role: 'SUPERVISOR — Count Dashboard & Planner' },
  { username: 'kamal', label: 'Kamal Bandara', role: 'COUNTER — Floor Scanner & Stock Count' },
  { username: 'viewer', label: 'Loading Team', role: 'VIEWER — Find Stock (Read-Only)' },
];

export const LoginPage: React.FC = () => {
  const { login } = useApp();
  const [username, setUsername] = useState('admin');
  const [pin, setPin] = useState('1234');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(username, pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card stack">
        <div className="row" style={{ gap: 12 }}>
          <div className="brand-mark" style={{ width: 44, height: 44 }}>
            <Leaf size={24} />
          </div>
          <div>
            <h1 className="page-title" style={{ fontSize: '1.35rem' }}>
              Basilur WMS
            </h1>
            <p className="text-muted text-xs">
              Basilur Tea Export (Pvt) Ltd · Finished Goods Warehouse
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="stack">
          <div className="field">
            <label htmlFor="wms-username">Username</label>
            <input
              id="wms-username"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="wms-pin">PIN</label>
            <input
              id="wms-pin"
              className="input mono-code"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          {error && <div className="badge badge-danger">{error}</div>}

          <button type="submit" className="btn btn-primary btn-touch" disabled={loading}>
            <ShieldCheck size={18} />
            <span>{loading ? 'Signing in...' : 'Sign In to Warehouse'}</span>
          </button>
        </form>

        <div className="stack-sm" style={{ borderTop: '1px solid var(--color-border-subtle)', paddingTop: 16 }}>
          <span className="label-sm">Quick Demo Sign-In (PIN: 1234)</span>
          <div className="grid-2">
            {DEMO_USERS.map((u) => (
              <button
                key={u.username}
                type="button"
                className="quick-role-btn"
                onClick={() => {
                  setUsername(u.username);
                  setPin('1234');
                  void login(u.username, '1234');
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>{u.label}</div>
                <div className="text-muted" style={{ fontSize: 11 }}>
                  {u.role}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
