import { useEffect, useRef, useState } from 'react';
import type { GlobalChatMessage, WorldServerInfo } from '../../state/useGlobalChat';
import { soundFx } from '../../game/audio/soundFx';
import { apiUrl } from '../../config/api';

export interface DmPlayer {
  id: string;
  playerCode: string;
  username: string;
  displayName: string;
  level: number;
  online?: boolean;
}

interface GlobalChatPanelProps {
  token: string | null;
  myUserId: string;
  myPlayerCode: string;
  messages: GlobalChatMessage[];
  serverMessages: GlobalChatMessage[];
  dmMessages: Record<string, GlobalChatMessage[]>;
  worldServerInfo?: WorldServerInfo | null;
  onlineCount: number;
  connected: boolean;
  errorMsg: string | null;
  defaultTab?: 'global' | 'server' | 'dm';
  dmOnly?: boolean;
  isAdmin?: boolean;
  initialPartner?: DmPlayer | null;
  currentLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null;
  onSendGlobal: (
    body: string,
    sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null
  ) => void;
  onSendServer: (
    body: string,
    sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null
  ) => void;
  onDeleteMessage?: (channel: 'global' | 'server', id: string) => void;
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
  serverMessages,
  dmMessages,
  worldServerInfo,
  onlineCount,
  connected,
  errorMsg,
  defaultTab = 'global',
  dmOnly = false,
  isAdmin = false,
  initialPartner = null,
  currentLocation,
  onSendGlobal,
  onSendServer,
  onDeleteMessage,
  onLoadDm,
  onSendDm,
  onClose,
}: GlobalChatPanelProps) {
  const [tab, setTab] = useState<'global' | 'server' | 'dm'>(dmOnly ? 'dm' : defaultTab === 'dm' ? 'global' : defaultTab);
  const [draft, setDraft] = useState('');
  const [playerQuery, setPlayerQuery] = useState('');
  const [allPlayers, setAllPlayers] = useState<DmPlayer[]>([]);
  const [activePartner, setActivePartner] = useState<DmPlayer | null>(initialPartner);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialPartner) {
      setActivePartner(initialPartner);
      onLoadDm(initialPartner.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPartner?.id]);

  const qLower = playerQuery.trim().toLowerCase();
  const players = qLower
    ? allPlayers.filter(
        (p) =>
          p.displayName.toLowerCase().includes(qLower) ||
          p.username.toLowerCase().includes(qLower) ||
          p.playerCode.toLowerCase().includes(qLower)
      )
    : allPlayers;

  const activeThread = activePartner ? dmMessages[activePartner.id] ?? [] : [];
  const visibleMessages = tab === 'global' ? messages : tab === 'server' ? serverMessages : activeThread;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visibleMessages.length, tab, activePartner?.id]);

  useEffect(() => {
    if (tab !== 'dm' || !token) return;
    let alive = true;
    const t = window.setTimeout(() => {
      fetch(apiUrl(`/api/players/search?q=${encodeURIComponent(playerQuery.trim())}`), {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { players?: DmPlayer[] } | null) => {
          if (alive && data?.players) setAllPlayers(data.players);
        })
        .catch(() => {});
    }, playerQuery ? 180 : 0);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [tab, playerQuery, token]);

  const selectPartner = (p: DmPlayer) => {
    setActivePartner(p);
    onLoadDm(p.id);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    soundFx.playUiConfirm();
    if (tab === 'global') {
      onSendGlobal(draft);
    } else if (tab === 'server') {
      onSendServer(draft);
    } else if (activePartner) {
      onSendDm(activePartner.id, draft);
    }
    setDraft('');
  };

  const handleShareLocation = () => {
    if (!currentLocation) return;
    soundFx.playUiConfirm();
    const text = `Meet me at ${currentLocation.areaName} (${currentLocation.tileX}, ${currentLocation.tileY})!`;
    if (tab === 'global') onSendGlobal(text, currentLocation);
    else if (tab === 'server') onSendServer(text, currentLocation);
    else if (activePartner) onSendDm(activePartner.id, text, currentLocation);
  };

  const serverDisabled = tab === 'server' && !worldServerInfo;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="RITMON Chat">
      <section className="overlay-card chat-modal-card chat-modal-card--wide">
        <div className="overlay-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <h2 className="dialog-title">{dmOnly ? '📩 FRIENDS DM CHAT' : '💬 RITMON CHAT'}</h2>
            <span className="chat-online-pill">
              <span className={`chat-dot ${connected ? 'chat-dot--live' : ''}`} />
              {onlineCount} Online
              {!dmOnly && worldServerInfo ? ` · ${worldServerInfo.serverName} (${worldServerInfo.count}/${worldServerInfo.maxPlayers})` : ''}
            </span>
          </div>
          <button type="button" className="rpg-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        {/* Clean tabs: DM lives inside Friends; World Chat shows Global & Server */}
        {!dmOnly && (
          <div className="auth-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', maxInlineSize: '380px' }}>
            <button type="button" className="auth-tab" aria-selected={tab === 'global'} onClick={() => setTab('global')}>
              🌍 Global ({messages.length})
            </button>
            <button type="button" className="auth-tab" aria-selected={tab === 'server'} onClick={() => setTab('server')}>
              🖥 Server ({serverMessages.length})
            </button>
          </div>
        )}

        {tab === 'dm' ? (
          <div className="dm-split-layout">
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
                    No other players found.
                  </div>
                ) : (
                  players.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`dm-player-btn ${activePartner?.id === p.id ? 'is-selected' : ''}`}
                      onClick={() => selectPartner(p)}
                    >
                      <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <span className={`chat-dot ${p.online ? 'chat-dot--live' : ''}`} />
                        {p.displayName}
                      </strong>
                      <small>
                        {p.playerCode} · LV.{p.level}
                      </small>
                    </button>
                  ))
                )}
              </div>
            </aside>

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
                        No messages with <strong>{activePartner.displayName}</strong> yet.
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
                  Select any player on the left to start a private Direct Chat.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div ref={listRef} className="chat-feed" aria-live="polite">
            {tab === 'server' && !worldServerInfo ? (
              <div className="phase-note" style={{ textAlign: 'center' }}>
                Press <strong>PLAY ▶</strong> to join a 12-player Server Channel and chat with everyone in your server!
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="phase-note" style={{ textAlign: 'center' }}>
                {tab === 'server'
                  ? `Welcome to ${worldServerInfo?.serverName ?? 'Server Chat'}! Messages here are visible to everyone in your server.`
                  : 'Global Chat is live across all servers (7-day cloud history).'}
              </div>
            ) : (
              visibleMessages.map((m) => {
                const isMine = m.senderCode === myPlayerCode;
                return (
                  <div key={m.id} className={`chat-bubble ${isMine ? 'chat-bubble--mine' : ''}`}>
                    <div className="chat-bubble-meta">
                      <strong style={{ color: isMine ? '#fde047' : tab === 'server' ? '#86efac' : '#38bdf8' }}>
                        {m.senderName}
                      </strong>
                      <span className="chat-code-tag">{m.senderCode}</span>
                      <span className="chat-time">{formatTime(m.createdAt)}</span>
                      {isAdmin && onDeleteMessage && (tab === 'global' || tab === 'server') && (
                        <button
                          type="button"
                          className="dm-quick-btn"
                          style={{ borderColor: '#f43f5e', color: '#fda4af', background: 'rgba(244,63,94,0.16)' }}
                          title="Delete message (Admin)"
                          onClick={() => onDeleteMessage(tab, m.id)}
                        >
                          🗑
                        </button>
                      )}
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
          {currentLocation && (tab !== 'dm' || activePartner) && !serverDisabled && (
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
            disabled={(tab === 'dm' && !activePartner) || serverDisabled}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              tab === 'global'
                ? 'Type in Global Chat...'
                : tab === 'server'
                  ? worldServerInfo
                    ? `Type in ${worldServerInfo.serverName} Chat...`
                    : 'Enter World to use Server Chat...'
                  : activePartner
                    ? `Direct message ${activePartner.displayName}...`
                    : 'Select a player on the left first...'
            }
            autoFocus
          />
          <button
            type="submit"
            className="rpg-btn rpg-btn--gold"
            disabled={!draft.trim() || (tab === 'dm' && !activePartner) || serverDisabled}
          >
            Send ▶
          </button>
        </form>
      </section>
    </div>
  );
}
