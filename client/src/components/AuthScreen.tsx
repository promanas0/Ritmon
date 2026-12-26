import { useState } from 'react';

interface AuthScreenProps {
  onSubmit: (mode: 'login' | 'register', username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSuccess: () => void;
}

export function AuthScreen({ onSubmit, onSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await onSubmit(mode, username, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not sign in.');
      return;
    }
    onSuccess();
  };

  return (
    <main className="auth-screen">
      {/* Pixel-Locked 16:9 Scenic Backdrop with Live Nano Banana Flowing Twin Waterfalls & Splash Mist! */}
      <div className="auth-bg-viewport" aria-hidden="true">
        <div className="auth-bg-stage">
          <img src="/sprites/ui/login_bg.jpg" alt="" className="auth-bg-img pixel-art" />
          {/* 3 Live Downward-Cascading Nano Banana Waterfall Streams */}
          <div className="wf-stream wf-stream--left pixel-art" />
          <div className="wf-stream wf-stream--upper pixel-art" />
          <div className="wf-stream wf-stream--right pixel-art" />
          {/* 2 Live Foaming Splash Clouds & Rising Spray Mist at Waterfall Bases */}
          <div className="wf-splash wf-splash--left pixel-art" />
          <div className="wf-splash wf-splash--right pixel-art" />
          <div className="wf-mist wf-mist--left" />
          <div className="wf-mist wf-mist--right" />
          {/* Subtle Shimmering River Ripples */}
          <div className="wf-glint wf-glint--1" />
          <div className="wf-glint wf-glint--2" />
          <div className="wf-glint wf-glint--3" />
        </div>
        <div className="auth-bg-vignette" />
      </div>

      <div className="auth-layout">
        {/* Left Scenic Spacer (lets the RITMON WORLD logo & Lilbloom mascot shine cleanly!) */}
        <div className="auth-scenic-spacer" aria-hidden="true" />

        {/* Right Emerald RPG Login / Create Account Card */}
        <section className="auth-card" aria-label="Account sign in">
          {/* Decorative RPG Corner Accents */}
          <span className="auth-corner auth-corner--tl" aria-hidden="true" />
          <span className="auth-corner auth-corner--tr" aria-hidden="true" />
          <span className="auth-corner auth-corner--bl" aria-hidden="true" />
          <span className="auth-corner auth-corner--br" aria-hidden="true" />

          {/* Glowing Green Leaf Emblem */}
          <div className="auth-leaf-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" width={22} height={22} fill="none">
              <path
                d="M12 2C12 2 5 7.5 5 14C5 17.87 8.13 21 12 21C15.87 21 19 17.87 19 14C19 7.5 12 2 12 2Z"
                fill="#63f57d"
              />
              <path d="M12 7V20" stroke="#0b151e" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>

          <h1 className="auth-welcome-title">{mode === 'login' ? 'Welcome' : 'Join World'}</h1>

          {/* Top 2-Section Tabs: Login | Create Account */}
          <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className="auth-tab"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Login
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className="auth-tab"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
            >
              Create Account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-input-wrap">
              <span className="auth-input-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor">
                  <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v2h20v-2c0-3.33-6.67-5-10-5z" />
                </svg>
              </span>
              <input
                id="auth-username"
                aria-label="Username"
                type="text"
                className="auth-pill-input"
                required
                minLength={3}
                maxLength={18}
                autoComplete="username"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            <div className="auth-input-wrap">
              <span className="auth-input-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor">
                  <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" />
                </svg>
              </span>
              <input
                id="auth-password"
                aria-label="Password"
                type={showPass ? 'text' : 'password'}
                className="auth-pill-input"
                required
                minLength={4}
                maxLength={64}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-eye-btn"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? (
                  <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.77 21.77 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A10.94 10.94 0 0 1 12 5c7 0 11 7 11 7a21.77 21.77 0 0 1-3.17 4.49" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                )}
              </button>
            </div>

            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="auth-green-submit" disabled={submitting}>
              <svg viewBox="0 0 24 24" width={19} height={19} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              <span>{submitting ? 'Please wait...' : mode === 'login' ? 'Login' : 'Create Account'}</span>
            </button>
          </form>

          <p className="auth-switch-line">
            {mode === 'login' ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  className="auth-switch-link"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                >
                  Create Account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  className="auth-switch-link"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                >
                  Login
                </button>
              </>
            )}
          </p>
        </section>
      </div>
    </main>
  );
}
