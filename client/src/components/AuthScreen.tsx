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
      <section className="auth-card" aria-label="Account sign in">
        <div className="auth-brand-col">
          <div className="auth-hero-strip" aria-hidden="true">
            <img src="/sprites/characters/portraits/dlicom_blue_full.png" alt="" width={68} height={68} className="pixel-art" />
            <img src="/sprites/ritmons/battle/firebud.png" alt="" width={58} height={58} className="pixel-art" />
            <img src="/sprites/ritmons/battle/aquapup.png" alt="" width={58} height={58} className="pixel-art" />
            <img src="/sprites/characters/portraits/dlicom_orange_full.png" alt="" width={68} height={68} className="pixel-art" />
          </div>

          <h1 className="brand-title">RITMON</h1>
          <p className="brand-subtitle">Sign in to load your adventurer &amp; Ritmons</p>
          <p className="auth-footnote auth-footnote--landscape">
            {mode === 'login'
              ? 'New player? Switch to Create Account to receive your permanent RTM Player ID.'
              : 'Your progress, character outfit, active Ritmons, and world coordinates save to your account.'}
          </p>
        </div>

        <div className="auth-form-col">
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
            <div className="form-field">
              <label htmlFor="auth-username">Username</label>
              <input
                id="auth-username"
                type="text"
                className="name-input"
                required
                minLength={3}
                maxLength={18}
                autoComplete="username"
                placeholder="e.g. AshDlicom"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="auth-password">Password</label>
              <div className="password-row">
                <input
                  id="auth-password"
                  type={showPass ? 'text' : 'password'}
                  className="name-input"
                  required
                  minLength={4}
                  maxLength={64}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="rpg-btn"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="play-btn auth-submit-btn" disabled={submitting}>
              {submitting ? 'Please wait...' : mode === 'login' ? 'LOGIN TO LOBBY' : 'CREATE ACCOUNT'}
            </button>
          </form>

          <p className="auth-footnote auth-footnote--portrait">
            {mode === 'login'
              ? 'New player? Switch to Create Account to receive your permanent RTM Player ID.'
              : 'Your progress, character outfit, active Ritmons, and world coordinates save to your account.'}
          </p>
        </div>
      </section>
    </main>
  );
}
