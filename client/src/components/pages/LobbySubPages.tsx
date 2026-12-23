import { useState } from 'react';
import type { AuthUser, HudSettings, PlayerSave } from '../../types/game';
import { apiUrl } from '../../config/api';
export { BattleRoomsPage } from './BattleRoomsPage';

interface FriendsPageProps {
  user: AuthUser;
  token: string | null;
  onBack: () => void;
}

interface PlayerSearchResult {
  playerCode: string;
  username: string;
  displayName: string;
  level: number;
  outfitId: string;
  regionName: string;
}

export function FriendsPage({ user, token, onBack }: FriendsPageProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlayerSearchResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || !token) return;
    try {
      const res = await fetch(apiUrl(`/api/players/search?q=${encodeURIComponent(query.trim())}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { players: PlayerSearchResult[] };
        setResults(data.players ?? []);
      }
    } finally {
      setSearched(true);
    }
  };

  return (
    <div className="subpage-shell">
      <header className="subpage-header">
        <button type="button" className="rpg-btn rpg-btn--gold" onClick={onBack}>
          ← Back to Lobby
        </button>
        <h1 className="subpage-title">Friends &amp; Player Lookup</h1>
        <span className="player-code">YOUR ID: {user.playerCode}</span>
      </header>

      <main className="subpage-grid subpage-grid--2col">
        <section className="lobby-panel">
          <h2 className="panel-heading">Your Permanent Player ID</h2>
          <div className="phase-note" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
            <div>
              <strong style={{ fontSize: '1.15rem', color: '#fde047' }}>{user.playerCode}</strong>
              <div className="hud-sub">Username: @{user.username}</div>
            </div>
            <button
              type="button"
              className="rpg-btn"
              onClick={() => {
                navigator.clipboard?.writeText(user.playerCode).catch(() => {});
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? 'Copied!' : 'Copy ID'}
            </button>
          </div>
          <div className="phase-note">
            Friend requests, accept/decline, online status, and private chat unlock in <strong>Phase 4</strong>. Live
            player search by RTM ID or username is already active on the right!
          </div>
        </section>

        <section className="lobby-panel">
          <h2 className="panel-heading">Search Registered Players</h2>
          <form className="name-input-row" onSubmit={handleSearch}>
            <input
              type="search"
              className="name-input"
              placeholder="Search RTM-XXXXXX or username..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" className="rpg-btn rpg-btn--gold">
              Search
            </button>
          </form>

          {searched && results.length === 0 && (
            <div className="phase-note">No other registered players matched "{query}".</div>
          )}

          <div className="moves-list">
            {results.map((p) => (
              <div key={p.playerCode} className="move-row">
                <div className="move-row-top">
                  <strong>
                    {p.displayName} (@{p.username})
                  </strong>
                  <span className="level-badge">LV.{p.level}</span>
                </div>
                <div className="move-row-meta">
                  <span>{p.playerCode}</span>
                  <span>Region: {p.regionName}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

interface SettingsPageProps {
  user: AuthUser;
  save: PlayerSave;
  onUpdateHud: (patch: Partial<HudSettings>) => void;
  onResetHud: () => void;
  onLogout: () => void;
  onBack: () => void;
}

export function SettingsPage({ user, save, onUpdateHud, onResetHud, onLogout, onBack }: SettingsPageProps) {
  return (
    <div className="subpage-shell">
      <header className="subpage-header">
        <button type="button" className="rpg-btn rpg-btn--gold" onClick={onBack}>
          ← Back to Lobby
        </button>
        <h1 className="subpage-title">Settings, HUD &amp; Account</h1>
        <span className="player-code">@{user.username}</span>
      </header>

      <main className="subpage-grid subpage-grid--2col">
        <section className="lobby-panel">
          <h2 className="panel-heading">In-Game HUD Preferences</h2>
          <label className="setting-row">
            <input
              type="checkbox"
              checked={save.hud.showCoordinates}
              onChange={(e) => onUpdateHud({ showCoordinates: e.target.checked })}
            />
            Show virtual map &amp; tile coordinates
          </label>
          <label className="setting-row">
            <input
              type="checkbox"
              checked={save.hud.showControlsHint}
              onChange={(e) => onUpdateHud({ showControlsHint: e.target.checked })}
            />
            Show controls helper bar
          </label>
          <label className="setting-row">
            <input
              type="checkbox"
              checked={save.hud.compactMode}
              onChange={(e) => onUpdateHud({ compactMode: e.target.checked })}
            />
            Compact HUD panels
          </label>
          <div>
            <button type="button" className="rpg-btn rpg-btn--gold" onClick={onResetHud}>
              Reset HUD to Default
            </button>
          </div>
        </section>

        <section className="lobby-panel">
          <h2 className="panel-heading">Account &amp; Controls</h2>
          <div className="phase-note">
            <strong>Account:</strong> @{user.username} ({user.playerCode})
            <br />
            <strong>Saved Location:</strong> <code>{save.currentMap}</code> · Tile ({Math.floor(save.posX / 32)},{' '}
            {Math.floor(save.posY / 32)})
            <br />
            <strong>PC Controls:</strong> WASD / Arrow Keys to move, Shift to sprint, E / Space to interact.
            <br />
            <strong>Mobile Controls:</strong> On-screen joystick + RUN / ACT touch buttons.
          </div>
          <div>
            <button type="button" className="rpg-btn rpg-btn--danger" onClick={onLogout}>
              Logout Account
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
