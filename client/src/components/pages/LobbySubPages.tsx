import { useCallback, useEffect, useState } from 'react';
import type { AuthUser, HudSettings, PlayerSave } from '../../types/game';
import { apiUrl } from '../../config/api';
import { soundFx } from '../../game/audio/soundFx';
import { voicePack } from '../../game/audio/voicePack';
export { BattleRoomsPage } from './BattleRoomsPage';

interface FriendEntry {
  requestId: string;
  userId: string;
  username: string;
  displayName: string;
  playerCode: string;
  level: number;
  outfitId: string;
  regionName: string;
  online?: boolean;
}

interface PlayerSearchResult {
  id: string;
  playerCode: string;
  username: string;
  displayName: string;
  level: number;
  outfitId: string;
  regionName: string;
  online?: boolean;
}

export interface DmPartnerInfo {
  id: string;
  playerCode: string;
  username: string;
  displayName: string;
  level: number;
  online?: boolean;
}

interface FriendsPageProps {
  user: AuthUser;
  token: string | null;
  unreadDmCount?: number;
  onOpenDmChat?: (partner?: DmPartnerInfo) => void;
  onBack: () => void;
}

export function FriendsPage({ user, token, unreadDmCount = 0, onOpenDmChat, onBack }: FriendsPageProps) {
  const [query, setQuery] = useState('');
  const [allPlayers, setAllPlayers] = useState<PlayerSearchResult[]>([]);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incoming, setIncoming] = useState<FriendEntry[]>([]);
  const [outgoing, setOutgoing] = useState<FriendEntry[]>([]);
  const [optimisticPendingIds, setOptimisticPendingIds] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadFriends = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl('/api/friends'), { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = (await res.json()) as {
          friends?: FriendEntry[];
          incomingRequests?: FriendEntry[];
          outgoingRequests?: FriendEntry[];
        };
        setFriends(data.friends ?? []);
        setIncoming(data.incomingRequests ?? []);
        setOutgoing(data.outgoingRequests ?? []);
      }
    } catch {
      // ignore transient errors
    }
  }, [token]);

  const runSearch = useCallback(
    async (q: string) => {
      if (!token) return;
      try {
        const res = await fetch(apiUrl(`/api/players/search?q=${encodeURIComponent(q.trim())}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { players?: PlayerSearchResult[] };
          setAllPlayers(data.players ?? []);
        }
      } catch {
        // ignore
      }
    },
    [token]
  );

  useEffect(() => {
    void loadFriends();
    void runSearch('');
  }, [loadFriends, runSearch]);

  // Instant 0ms local filtering as user types (plus debounced refresh for brand-new accounts!)
  const qLower = query.trim().toLowerCase();
  const results = qLower
    ? allPlayers.filter(
        (p) =>
          p.username.toLowerCase().includes(qLower) ||
          p.displayName.toLowerCase().includes(qLower) ||
          p.playerCode.toLowerCase().includes(qLower)
      )
    : allPlayers;

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (query.trim().length > 0) void runSearch(query);
    }, 220);
    return () => window.clearTimeout(t);
  }, [query, runSearch]);

  const handleSendRequest = async (targetUserId: string, name: string) => {
    if (!token) return;
    setStatusMsg(null);
    // 0ms optimistic flip to Pending!
    setOptimisticPendingIds((prev) => ({ ...prev, [targetUserId]: true }));
    soundFx.playUiConfirm();
    setStatusMsg(`Friend request sent to ${name}!`);
    const res = await fetch(apiUrl('/api/friends/request'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ targetUserId }),
    });
    const data = (await res.json()) as { ok?: boolean; autoAccepted?: boolean; error?: string };
    if (!res.ok) {
      setOptimisticPendingIds((prev) => {
        const next = { ...prev };
        delete next[targetUserId];
        return next;
      });
      setStatusMsg(data.error || 'Could not send request.');
      return;
    }
    if (data.autoAccepted) setStatusMsg(`You and ${name} are now friends!`);
    void loadFriends();
  };

  const handleRespond = async (requestId: string, accept: boolean) => {
    if (!token) return;
    const res = await fetch(apiUrl('/api/friends/respond'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ requestId, action: accept ? 'accept' : 'decline' }),
    });
    if (res.ok) {
      soundFx.playUiConfirm();
      void loadFriends();
    }
  };

  const handleRemove = async (friendUserId: string) => {
    if (!token) return;
    await fetch(apiUrl(`/api/friends/${encodeURIComponent(friendUserId)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    void loadFriends();
  };

  const friendIds = new Set(friends.map((f) => f.userId));
  const pendingIds = new Set([
    ...incoming.map((f) => f.userId),
    ...outgoing.map((f) => f.userId),
    ...Object.keys(optimisticPendingIds),
  ]);

  return (
    <div className="subpage-shell">
      <header className="subpage-header">
        <button type="button" className="rpg-btn rpg-btn--gold" onClick={onBack}>
          ← Back to Lobby
        </button>
        <h1 className="subpage-title">👥 FRIENDS &amp; DM CHAT</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {onOpenDmChat && (
            <button type="button" className="rpg-btn rpg-btn--gold chat-hud-btn" onClick={() => onOpenDmChat()}>
              📩 DM Chat
              {unreadDmCount > 0 && <span className="chat-unread-badge">{unreadDmCount}</span>}
            </button>
          )}
          <span className="player-code">YOUR ID: {user.playerCode}</span>
        </div>
      </header>

      <main className="subpage-grid subpage-grid--2col subpage-grid--friends">
        {/* Left: Friends List + Incoming Requests */}
        <section className="lobby-panel">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <h2 className="panel-heading" style={{ margin: 0 }}>
              My Friends ({friends.length})
            </h2>
            <button
              type="button"
              className="rpg-btn"
              onClick={() => {
                navigator.clipboard?.writeText(user.playerCode).catch(() => {});
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? '✔ Copied ID' : `📋 ${user.playerCode}`}
            </button>
          </div>

          {incoming.length > 0 && (
            <div className="shop-list">
              <div className="inspector-subhead">🔔 Incoming Friend Requests ({incoming.length})</div>
              {incoming.map((req) => (
                <div key={req.requestId} className="shop-row" style={{ justifyContent: 'space-between', borderColor: '#facc15' }}>
                  <div className="shop-info">
                    <strong>
                      {req.displayName} <span className="level-badge">LV.{req.level}</span>
                    </strong>
                    <small>
                      @{req.username} · {req.playerCode}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="rpg-action-btn rpg-action-btn--accept"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.72rem' }}
                      onClick={() => void handleRespond(req.requestId, true)}
                    >
                      ✔ Accept
                    </button>
                    <button
                      type="button"
                      className="rpg-btn rpg-btn--danger"
                      onClick={() => void handleRespond(req.requestId, false)}
                    >
                      ✖
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="shop-list">
            {friends.length === 0 ? (
              <div className="phase-note" style={{ textAlign: 'center' }}>
                No friends added yet. Send a friend request from the player search!
              </div>
            ) : (
              friends.map((f) => (
                <div key={f.userId} className="shop-row" style={{ justifyContent: 'space-between' }}>
                  <div className="shop-info">
                    <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span className={`chat-dot ${f.online ? 'chat-dot--live' : ''}`} />
                      {f.displayName} <span className="level-badge">LV.{f.level}</span>
                    </strong>
                    <small>
                      {f.playerCode} · {f.online ? 'Online' : 'Offline'} · {f.regionName}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    {onOpenDmChat && (
                      <button
                        type="button"
                        className="rpg-btn rpg-btn--gold"
                        onClick={() =>
                          onOpenDmChat({
                            id: f.userId,
                            playerCode: f.playerCode,
                            username: f.username,
                            displayName: f.displayName,
                            level: f.level,
                            online: f.online,
                          })
                        }
                      >
                        📩 DM
                      </button>
                    )}
                    <button
                      type="button"
                      className="rpg-btn rpg-btn--danger"
                      onClick={() => void handleRemove(f.userId)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Search Registered Players & Send Friend Requests */}
        <section className="lobby-panel">
          <h2 className="panel-heading">Add Friends (Search Player ID or Name)</h2>
          <form
            className="name-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(query);
            }}
          >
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

          {statusMsg && <div className="phase-note" style={{ color: '#86efac' }}>{statusMsg}</div>}

          <div className="shop-list">
            {results.length === 0 ? (
              <div className="phase-note">No other players found.</div>
            ) : (
              results.map((p) => {
                const isFriend = friendIds.has(p.id);
                const isPending = pendingIds.has(p.id);
                return (
                  <div key={p.id} className="shop-row" style={{ justifyContent: 'space-between' }}>
                    <div className="shop-info">
                      <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span className={`chat-dot ${p.online ? 'chat-dot--live' : ''}`} />
                        {p.displayName} <span className="level-badge">LV.{p.level}</span>
                      </strong>
                      <small>
                        @{p.username} · {p.playerCode} · {p.online ? 'Online' : 'Offline'}
                      </small>
                    </div>
                    {isFriend ? (
                      <span className="type-chip" style={{ color: '#86efac' }}>
                        ✔ Friend
                      </span>
                    ) : isPending ? (
                      <span className="type-chip" style={{ color: '#fde047' }}>
                        Pending
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="rpg-btn rpg-btn--gold"
                        onClick={() => void handleSendRequest(p.id, p.displayName)}
                      >
                        + Add Friend
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

interface SettingsPageProps {
  user: AuthUser;
  save: PlayerSave;
  token: string | null;
  onUpdateHud: (patch: Partial<HudSettings>) => void;
  onResetHud: () => void;
  onLogout: () => void;
  onBack: () => void;
}

export function SettingsPage({ user, save, token, onUpdateHud, onResetHud, onLogout, onBack }: SettingsPageProps) {
  const [voiceEnabled, setVoiceEnabled] = useState(() => voicePack.isEnabled());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  useEffect(() => voicePack.subscribe(() => setVoiceEnabled(voicePack.isEnabled())), []);

  const handleDeleteAccount = async () => {
    if (!token || deleting) return;
    setDeleting(true);
    setDeleteErr(null);
    try {
      const res = await fetch(apiUrl('/api/auth/account'), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setDeleteErr(d.error || 'Could not delete account right now.');
        setDeleting(false);
        return;
      }
      onLogout();
    } catch {
      setDeleteErr('Server unreachable. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <div className="subpage-shell">
      <header className="subpage-header">
        <button type="button" className="rpg-btn rpg-btn--gold" onClick={onBack}>
          ← Back to Lobby
        </button>
        <h1 className="subpage-title">Settings, HUD &amp; Account</h1>
        <span className="player-code">@{user.username}</span>
      </header>

      <main className="subpage-grid subpage-grid--2col subpage-grid--friends">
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
              checked={save.hud.compactMode}
              onChange={(e) => onUpdateHud({ compactMode: e.target.checked })}
            />
            Compact HUD panels
          </label>
          <label className="setting-row">
            <input
              type="checkbox"
              checked={voiceEnabled}
              onChange={(e) => {
                voicePack.setEnabled(e.target.checked);
                if (e.target.checked) voicePack.playSample();
              }}
            />
            🔊 English Voice Pack (Character Battle Calls &amp; NPC Mission Speech)
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rpg-btn"
              onClick={() => {
                if (!voicePack.isEnabled()) voicePack.setEnabled(true);
                voicePack.playSample();
              }}
            >
              ▶ Test Voice Pack
            </button>
            <button type="button" className="rpg-btn rpg-btn--gold" onClick={onResetHud}>
              Reset HUD to Default
            </button>
          </div>
        </section>

        <section className="lobby-panel">
          <h2 className="panel-heading">Account &amp; Profile</h2>
          <div className="phase-note">
            <strong>Account:</strong> @{user.username} ({user.playerCode})
            <br />
            <strong>Saved Location:</strong> <code>{save.currentMap}</code> · Tile ({Math.floor(save.posX / 32)},{' '}
            {Math.floor(save.posY / 32)})
          </div>
          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="rpg-btn rpg-btn--danger" onClick={onLogout}>
              Logout Account
            </button>
            <a
              href="/privacy.html"
              target="_blank"
              rel="noreferrer"
              className="rpg-btn"
              style={{ textDecoration: 'none' }}
            >
              📜 Privacy Policy
            </a>
          </div>

          <div
            style={{
              marginTop: '1rem',
              paddingTop: '0.85rem',
              borderTop: '1px solid rgba(148, 163, 184, 0.22)',
            }}
          >
            {!confirmDelete ? (
              <button
                type="button"
                className="rpg-btn"
                style={{ borderColor: '#f87171', color: '#fca5a5', fontSize: '0.78rem' }}
                onClick={() => setConfirmDelete(true)}
              >
                🗑 Delete Account Permanently
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.82rem', color: '#fca5a5', fontWeight: 700 }}>
                  Are you sure? This permanently erases @{user.username}, all Ritmons, items, and progress!
                </div>
                {deleteErr && <div style={{ fontSize: '0.78rem', color: '#f87171' }}>{deleteErr}</div>}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="rpg-btn rpg-btn--danger"
                    disabled={deleting}
                    onClick={() => void handleDeleteAccount()}
                  >
                    {deleting ? 'Deleting...' : 'Yes, Delete Permanently'}
                  </button>
                  <button
                    type="button"
                    className="rpg-btn"
                    disabled={deleting}
                    onClick={() => {
                      setConfirmDelete(false);
                      setDeleteErr(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
