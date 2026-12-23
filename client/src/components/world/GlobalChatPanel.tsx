import { useEffect, useRef, useState } from 'react';
import type { GlobalChatMessage } from '../../state/useGlobalChat';
import { soundFx } from '../../game/audio/soundFx';
import { apiUrl } from '../../config/api';

interface DmPlayer {
  id: string;
  playerCode: string;
  username: string;
  displayName: string;
  level: number;
}

interface GlobalChatPanelProps {
  token: string | null;
  myUserId: string;
  myPlayerCode: string;
  messages: GlobalChatMessage[];
  dmMessages: Record<string, GlobalChatMessage[]>;
  onlineCount: number;
  connected: boolean;
  errorMsg: string | null;
  currentLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null;
  onSendGlobal: (
    body: string,
    sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null
  ) => void;
  onLoadDm: (partnerId: string) => void;
  onSendDm: (
    targetUserId: string,
    body: string,
    sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null
  ) => void;
  onClose: () => void;
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function GlobalChatPanel({
  token,
  myUserId,
  myPlayerCode,
  messages,
  dmMessages,
  onlineCount,
  connected,
  errorMsg,
  currentLocation,
  onSendGlobal,
  onLoadDm,
  onSendDm,
  onClose,
}: GlobalChatPanelProps) {
  const [tab, setTab] = useState<'global' | 'dm'>('global');
  const [draft, setDraft] = useState('');
  const [playerQuery, setPlayerQuery] = useState('');
  const [players, setPlayers] = useState<DmPlayer[]>([]);
  const [activePartner, setActivePartner] = useState<DmPlayer | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const activeThread = activePartner ? dmMessages[activePartner.id] ?? [] : [];
  const visibleMessages = tab === 'global' ? messages : activeThread;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visibleMessages.length, tab, activePartner?.id]);

  // Fetch player list when Direct Chat tab is opened or search changes
  useEffect(() => {
    if (tab !== 'dm' || !token) return;
    let alive = true;
    fetch(apiUrl(`/api/players/search?q=${encodeURIComponent(playerQuery.trim())}`), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { players?: DmPlayer[] } | null) => {
        if (alive && data?.players) setPlayers(data.players);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab, playerQuery, token]);

  const selectPartner = (p: DmPlayer) => {
    setActivePartner(p);
    onLoadDm(p.id);
  };

  const openDmFromGlobalSender = (m: GlobalChatMessage) => {
    if (m.senderId === myUserId) return;
    const partner: DmPlayer = {
      id: m.senderId,
      playerCode: m.senderCode,
      username: m.senderName,
      displayName: m.senderName,
      level: 1,
    };
    setTab('dm');
    selectPartner(partner);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    soundFx.playUiConfirm();
    if (tab === 'global') {
      onSendGlobal(draft);
    } else if (activePartner) {
      onSendDm(activePartner.id, draft);
    }
    setDraft('');
  };

  const handleShareLocation = () => {
    if (!currentLocation) return;
    soundFx.playUiConfirm();
    const text = `Meet me at ${currentLocation.areaName} (${currentLocation.tileX}, ${currentLocation.tileY})!`;
    if (tab === 'global') {
      onSendGlobal(text, currentLocation);
    } else if (activePartner) {
      onSendDm(activePartner.id, text, currentLocation);
    }
  };

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="RITMON Global and Direct Chat">
      <section className="overlay-card chat-modal-card chat-modal-card--wide">
        <div className="overlay-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <h2 className="dialog-title">💬 RITMON CHAT</h2>
            <span className="chat-online-pill">
              <span className={`chat-dot ${connected ? 'chat-dot--live' : ''}`} />
              {onlineCount} Online · 7-Day Cloud History
            </span>
          </div>
          <button type="button" className="rpg-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        {/* Switch between Global Chat (All Players) & Direct Private Chat (1-on-1 DM) */}
        <div className="auth-tabs" style={{ maxInlineSize: '360px' }}>
          <button type="button" className="auth-tab" aria-selected={tab === 'global'} onClick={() => setTab('global')}>
            🌍 Global Chat ({messages.length})
          </button>
          <button type="button" className="auth-tab" aria-selected={tab === 'dm'} onClick={() => setTab('dm')}>
            📩 Direct Chat (DM)
          </button>
        </div>

        {tab === 'dm' ? (
          <div className="dm-split-layout">
            {/* Left Sidebar: Pick any player to Direct Message */}
            <aside className="dm-players-col">
              <input
                type="search"
                className="name-input"
                placeholder="Search player or RTM ID..."
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
              />
              <div className="dm-players-list">
                {players.length === 0 ? (
                  <div className="hud-sub" style={{ padding: '0.5rem' }}>
                    No other players found yet.
                  </div>
                ) : (
                  players.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`dm-player-btn ${activePartner?.id === p.id ? 'is-selected' : ''}`}
                      onClick={() => selectPartner(p)}
                    >
                      <strong>{p.displayName}</strong>
                      <small>
                        {p.playerCode} · LV.{p.level}
                      </small>
                    </button>
                  ))
                )}
              </div>
            </aside>

            {/* Right Column: Private DM Thread */}
            <div className="dm-thread-col">
              {activePartner ? (
                <>
                  <div className="dm-thread-head">
                    <strong>📩 Direct Chat with {activePartner.displayName}</strong>
                    <span className="chat-code-tag">{activePartner.playerCode}</span>
                  </div>
                  <div ref={listRef} className="chat-feed" aria-live="polite">
                    {activeThread.length === 0 ? (
                      <div className="phase-note" style={{ textAlign: 'center' }}>
                        Start a private direct chat with <strong>{activePartner.displayName}</strong>!
                      </div>
                    ) : (
                      activeThread.map((m) => {
                        const isMine = m.senderCode === myPlayerCode;
                        return (
                          <div key={m.id} className={`chat-bubble ${isMine ? 'chat-bubble--mine' : ''}`}>
                            <div className="chat-bubble-meta">
                              <strong style={{ color: isMine ? '#fde047' : '#38bdf8' }}>{m.senderName}</strong>
                              <span className="chat-time">{formatTime(m.createdAt)}</span>
                            </div>
                            <div className="chat-bubble-body">{m.body}</div>
                            {m.sharedLocation && (
                              <div className="chat-loc-chip">
                                📍 {m.sharedLocation.areaName} ({m.sharedLocation.tileX}, {m.sharedLocation.tileY})
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <div className="phase-note" style={{ margin: 'auto', textAlign: 'center' }}>
                  Left side se kisi bhi user ko select karo Direct Private Chat karne ke liye!
                </div>
              )}
            </div>
          </div>
        ) : (
          <div ref={listRef} className="chat-feed" aria-live="polite">
            {messages.length === 0 ? (
              <div className="phase-note" style={{ textAlign: 'center' }}>
                Global Chat hamesha chalu rehta hai (7 days cloud save)! Kuch bhi &quot;hi&quot; likho — sabhi online users ko dikhega!
              </div>
            ) : (
              messages.map((m) => {
                const isMine = m.senderCode === myPlayerCode;
                return (
                  <div key={m.id} className={`chat-bubble ${isMine ? 'chat-bubble--mine' : ''}`}>
                    <div className="chat-bubble-meta">
                      <strong style={{ color: isMine ? '#fde047' : '#38bdf8' }}>{m.senderName}</strong>
                      <span className="chat-code-tag">{m.senderCode}</span>
                      {!isMine && (
                        <button
                          type="button"
                          className="dm-quick-btn"
                          title={`Direct Message ${m.senderName}`}
                          onClick={() => openDmFromGlobalSender(m)}
                        >
                          📩 DM
                        </button>
                      )}
                      <span className="chat-time">{formatTime(m.createdAt)}</span>
                    </div>
                    <div className="chat-bubble-body">{m.body}</div>
                    {m.sharedLocation && (
                      <div className="chat-loc-chip">
                        📍 {m.sharedLocation.areaName} ({m.sharedLocation.tileX}, {m.sharedLocation.tileY})
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {errorMsg && <div className="auth-error">{errorMsg}</div>}

        <form className="chat-input-row" onSubmit={handleSubmit}>
          {currentLocation && (tab === 'global' || activePartner) && (
            <button
              type="button"
              className="rpg-btn"
              title="Share your current virtual game location"
              onClick={handleShareLocation}
            >
              📍 Pos
            </button>
          )}
          <input
            type="text"
            className="name-input"
            maxLength={240}
            disabled={tab === 'dm' && !activePartner}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              tab === 'global'
                ? 'Type in Global Chat (all players see for 7 days)...'
                : activePartner
                  ? `Direct message ${activePartner.displayName}...`
                  : 'Select a player on the left first...'
            }
            autoFocus
          />
          <button
            type="submit"
            className="rpg-btn rpg-btn--gold"
            disabled={!draft.trim() || (tab === 'dm' && !activePartner)}
          >
            Send ▶
          </button>
        </form>
      </section>
    </div>
  );
}
