import { useCallback, useEffect, useState } from 'react';
import type { AuthUser, PlayerSave } from '../../types/game';
import { soundFx } from '../../game/audio/soundFx';
import { apiUrl } from '../../config/api';

export type BattleRoomMode = '1v1' | '2v2' | '4v4' | '20p';
export type RoomHpMode = 'default' | '100' | '200' | '500' | 'double';

export interface BattleRoomState {
  code: string;
  hostId: string;
  status: 'lobby' | 'in_progress' | 'completed';
  arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
  maxPlayers: number;
  settings: {
    roomName: string;
    mode: BattleRoomMode;
    useMainLevel: boolean;
    hpMode: RoomHpMode;
    maxRitmons: 1 | 2 | 3 | 6;
    allowItems: boolean;
    hasPassword: boolean;
  };
  participants: {
    userId: string;
    username: string;
    displayName: string;
    playerCode: string;
    outfitId: string;
    level: number;
    team: 'A' | 'B';
    slot: number;
    ready: boolean;
  }[];
  createdAt: string;
}

interface BattleRoomsPageProps {
  user: AuthUser;
  token: string | null;
  save: PlayerSave;
  onEnterArena: (arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p') => void;
  onBack: () => void;
}

const MODE_INFO: Record<BattleRoomMode, { label: string; players: number; desc: string; arena: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p' }> = {
  '1v1': {
    label: '1v1 DUEL',
    players: 2,
    desc: 'Championship Duel Stadium (34×24) — Direct 2-player Ritmon showdown.',
    arena: 'arena_1v1',
  },
  '2v2': {
    label: '2v2 ARENA',
    players: 4,
    desc: 'Twin-Bridge River Colosseum (48×34) — 4 players roam & challenge freely.',
    arena: 'arena_2v2',
  },
  '4v4': {
    label: '4v4 SQUAD',
    players: 8,
    desc: 'Grand Four-Pillar Colosseum (64×46) — 8 players (Team A vs Team B) simultaneous duels.',
    arena: 'arena_4v4',
  },
  '20p': {
    label: '20P GRAND ARENA',
    players: 20,
    desc: 'EPIC 96×72 Emperor Colosseum (10v10 / 20 Players) — Multi-biome Jungle, Crystal Ruins, River Island & Canyon!',
    arena: 'arena_20p',
  },
};

export function BattleRoomsPage({ user, token, save, onEnterArena, onBack }: BattleRoomsPageProps) {
  const [view, setView] = useState<'browse' | 'create' | 'room'>('browse');
  const [rooms, setRooms] = useState<BattleRoomState[]>([]);
  const [activeRoom, setActiveRoom] = useState<BattleRoomState | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Free Fire-Style Custom Room Creator Fields!
  const [roomName, setRoomName] = useState(`${save.displayName}'s Battle Room`);
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<BattleRoomMode>('20p');
  const [useMainLevel, setUseMainLevel] = useState(true);
  const [hpMode, setHpMode] = useState<RoomHpMode>('default');
  const [maxRitmons, setMaxRitmons] = useState<1 | 2 | 3 | 6>(3);
  const [allowItems, setAllowItems] = useState(true);

  // Join by Code + Password
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');

  const fetchRooms = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl('/api/rooms'), { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = (await res.json()) as { rooms?: BattleRoomState[] };
        setRooms(data.rooms ?? []);
      }
    } catch {
      // ignore
    }
  }, [token]);

  useEffect(() => {
    void fetchRooms();
    const timer = window.setInterval(() => {
      if (activeRoom && token) {
        fetch(apiUrl(`/api/rooms/${encodeURIComponent(activeRoom.code)}`), {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { room?: BattleRoomState } | null) => {
            if (data?.room) {
              setActiveRoom(data.room);
              if (data.room.status === 'in_progress') {
                onEnterArena(data.room.arenaMapKey);
              }
            }
          })
          .catch(() => {});
      } else {
        void fetchRooms();
      }
    }, 2200);
    return () => window.clearInterval(timer);
  }, [activeRoom, fetchRooms, onEnterArena, token]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setStatusMsg(null);
    const res = await fetch(apiUrl('/api/rooms'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        roomName,
        password,
        mode,
        useMainLevel,
        hpMode,
        maxRitmons,
        allowItems,
      }),
    });
    const data = (await res.json()) as { room?: BattleRoomState; error?: string };
    if (!res.ok || !data.room) {
      setStatusMsg(data.error || 'Could not create room.');
      return;
    }
    soundFx.playQuestComplete();
    setActiveRoom(data.room);
    setView('room');
  };

  const handleJoinRoom = async (codeToJoin: string, passToTry: string) => {
    if (!token || !codeToJoin.trim()) return;
    setStatusMsg(null);
    const res = await fetch(apiUrl(`/api/rooms/${encodeURIComponent(codeToJoin.trim())}/join`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: passToTry }),
    });
    const data = (await res.json()) as { room?: BattleRoomState; error?: string };
    if (!res.ok || !data.room) {
      setStatusMsg(data.error || 'Failed to join room.');
      return;
    }
    soundFx.playUiConfirm();
    setActiveRoom(data.room);
    setView('room');
  };

  const roomAction = async (endpoint: string, body?: Record<string, unknown>) => {
    if (!token || !activeRoom) return;
    const res = await fetch(apiUrl(`/api/rooms/${encodeURIComponent(activeRoom.code)}/${endpoint}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body ?? {}),
    });
    const data = (await res.json()) as { room?: BattleRoomState; error?: string; closed?: boolean };
    if (!res.ok) {
      setStatusMsg(data.error || 'Action failed.');
      return;
    }
    if (endpoint === 'leave') {
      setActiveRoom(null);
      setView('browse');
      void fetchRooms();
      return;
    }
    if (data.room) {
      setActiveRoom(data.room);
      if (endpoint === 'start') {
        soundFx.playVictory();
        onEnterArena(data.room.arenaMapKey);
      }
    }
  };

  const isHost = activeRoom?.hostId === user.id;
  const myMember = activeRoom?.participants.find((p) => p.userId === user.id);

  return (
    <div className="subpage-shell">
      <header className="subpage-header">
        <button
          type="button"
          className="rpg-btn rpg-btn--gold"
          onClick={() => {
            if (activeRoom) void roomAction('leave');
            onBack();
          }}
        >
          ← Back to Lobby
        </button>
        <h1 className="subpage-title">⚔ CUSTOM BATTLE ROOMS (1v1 · 2v2 · 4v4 · 20P)</h1>
        <span className="panel-badge">TEAM: {save.activeTeamIds.length}/3 READY</span>
      </header>

      {/* ==================== INSIDE ACTIVE FREE FIRE-STYLE ROOM LOBBY ==================== */}
      {view === 'room' && activeRoom ? (
        <main className="subpage-grid" style={{ gridTemplateColumns: '1fr', maxInlineSize: '1180px', marginInline: 'auto', inlineSize: '100%' }}>
          <section className="lobby-panel">
            <div className="room-lobby-top">
              <div>
                <h2 className="dialog-title" style={{ margin: 0 }}>
                  {activeRoom.settings.hasPassword ? '🔒 ' : ''}
                  {activeRoom.settings.roomName}
                </h2>
                <div className="hud-sub" style={{ marginTop: '0.25rem' }}>
                  Room Code: <strong style={{ color: '#fde047', fontSize: '0.95rem' }}>{activeRoom.code}</strong> · Mode:{' '}
                  <strong>{MODE_INFO[activeRoom.settings.mode].label}</strong> ({activeRoom.participants.length}/
                  {activeRoom.maxPlayers})
                </div>
              </div>

              <div className="room-rules-chips">
                <span className="type-chip">
                  {activeRoom.settings.useMainLevel ? '📈 Main Levels ON' : '⚖ Fair Lv.50'}
                </span>
                <span className="type-chip">
                  ❤️ HP: {activeRoom.settings.hpMode === 'default' ? 'Stat HP' : activeRoom.settings.hpMode.toUpperCase()}
                </span>
                <span className="type-chip">🐾 Max {activeRoom.settings.maxRitmons} Ritmons</span>
                <span className="type-chip">
                  {activeRoom.settings.allowItems ? '🧪 Items ON' : '🚫 Items OFF'}
                </span>
              </div>
            </div>

            {statusMsg && <div className="auth-error">{statusMsg}</div>}

            {/* Team A vs Team B Roster Grids (Scales cleanly up to 10v10 = 20 Players!) */}
            <div className="room-teams-grid">
              {(['A', 'B'] as const).map((teamKey) => {
                const perTeam = activeRoom.maxPlayers / 2;
                const members = activeRoom.participants.filter((p) => p.team === teamKey);
                return (
                  <div key={teamKey} className={`room-team-box room-team-box--${teamKey.toLowerCase()}`}>
                    <div className="room-team-header">
                      <strong className="rpg-pixel-font">
                        TEAM {teamKey} ({members.length}/{perTeam})
                      </strong>
                      {myMember?.team !== teamKey && (
                        <button
                          type="button"
                          className="rpg-btn"
                          onClick={() => void roomAction('team', { team: teamKey })}
                        >
                          Switch to Team {teamKey}
                        </button>
                      )}
                    </div>

                    <div className="room-slots-list">
                      {Array.from({ length: perTeam }).map((_, idx) => {
                        const member = members[idx];
                        return (
                          <div key={idx} className={`room-slot-row ${member ? 'is-filled' : ''}`}>
                            {member ? (
                              <>
                                <span style={{ fontWeight: 800 }}>
                                  {member.userId === activeRoom.hostId ? '👑 ' : ''}
                                  {member.displayName}{' '}
                                  <small style={{ color: 'var(--text-muted)' }}>({member.playerCode})</small>
                                </span>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                                  <span className="level-badge">LV.{member.level}</span>
                                  <span
                                    className="type-chip"
                                    style={{ color: member.ready ? '#86efac' : '#fde047' }}
                                  >
                                    {member.ready ? '✔ READY' : 'WAITING'}
                                  </span>
                                  {isHost && member.userId !== user.id && (
                                    <button
                                      type="button"
                                      className="rpg-btn rpg-btn--danger"
                                      style={{ padding: '0.15rem 0.45rem', fontSize: '0.7rem' }}
                                      onClick={() => void roomAction('kick', { userId: member.userId })}
                                    >
                                      Kick
                                    </button>
                                  )}
                                </span>
                              </>
                            ) : (
                              <span className="hud-sub">Slot {idx + 1} · Open</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Room Footer Controls */}
            <div className="room-footer-actions">
              <button
                type="button"
                className="rpg-btn rpg-btn--danger"
                onClick={() => void roomAction('leave')}
              >
                Leave Room
              </button>

              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`rpg-action-btn ${myMember?.ready ? 'rpg-action-btn--neutral' : 'rpg-action-btn--gold'}`}
                  onClick={() => void roomAction('ready')}
                >
                  {myMember?.ready ? '✔ READY (Cancel)' : '⚡ PRESS READY'}
                </button>

                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--accept"
                  onClick={() => {
                    if (isHost) {
                      void roomAction('start');
                    } else {
                      onEnterArena(activeRoom.arenaMapKey);
                    }
                  }}
                >
                  {isHost ? `⚔ START ${activeRoom.settings.mode.toUpperCase()} ARENA ▶` : '🏟 Enter Arena'}
                </button>
              </div>
            </div>
          </section>
        </main>
      ) : (
        /* ==================== ROOM BROWSER + FREE FIRE CUSTOM ROOM CREATOR ==================== */
        <main className="subpage-grid subpage-grid--2col">
          {/* Left: Mode Toggle + Free Fire Custom Room Creator OR Open Rooms */}
          <section className="lobby-panel">
            <div className="auth-tabs" style={{ maxInlineSize: '360px' }}>
              <button
                type="button"
                className="auth-tab"
                aria-selected={view === 'create'}
                onClick={() => setView('create')}
              >
                ✚ Create Custom Room
              </button>
              <button
                type="button"
                className="auth-tab"
                aria-selected={view === 'browse'}
                onClick={() => setView('browse')}
              >
                🏟 Live Rooms ({rooms.length})
              </button>
            </div>

            {view === 'create' ? (
              <form className="ff-room-form" onSubmit={handleCreateRoom}>
                <div className="ff-field-grid">
                  <label className="form-field">
                    Room Name
                    <input
                      type="text"
                      className="name-input"
                      maxLength={32}
                      required
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="e.g. Grand 20P Tournament"
                    />
                  </label>

                  <label className="form-field">
                    Room Password (Optional)
                    <input
                      type="text"
                      className="name-input"
                      maxLength={24}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Leave empty for public room"
                    />
                  </label>
                </div>

                {/* Game Mode Selector: 1v1, 2v2, 4v4, 20P */}
                <div className="form-field">
                  <span>Battle Arena Mode</span>
                  <div className="ff-pill-row">
                    {(['1v1', '2v2', '4v4', '20p'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`ff-option-pill ${mode === m ? 'is-selected' : ''}`}
                        onClick={() => setMode(m)}
                      >
                        <strong>{MODE_INFO[m].label}</strong>
                        <small>{MODE_INFO[m].players} Players</small>
                      </button>
                    ))}
                  </div>
                  <div className="phase-note" style={{ marginTop: '0.2rem' }}>
                    {MODE_INFO[mode].desc}
                  </div>
                </div>

                {/* Rule 1: Use Player Main Levels? */}
                <div className="form-field">
                  <span>Use Player&apos;s Main Ritmon Level?</span>
                  <div className="ff-pill-row">
                    <button
                      type="button"
                      className={`ff-option-pill ${useMainLevel ? 'is-selected' : ''}`}
                      onClick={() => setUseMainLevel(true)}
                    >
                      <strong>YES · Main Level</strong>
                      <small>Real Lv. stats</small>
                    </button>
                    <button
                      type="button"
                      className={`ff-option-pill ${!useMainLevel ? 'is-selected' : ''}`}
                      onClick={() => setUseMainLevel(false)}
                    >
                      <strong>NO · Equalized</strong>
                      <small>All Fair Lv.50</small>
                    </button>
                  </div>
                </div>

                {/* Rule 2: Starting HP */}
                <div className="form-field">
                  <span>Player Ritmon HP Rule</span>
                  <div className="ff-pill-row">
                    {(
                      [
                        ['default', 'Default HP'],
                        ['100', '100 HP'],
                        ['200', '200 HP'],
                        ['500', '500 HP'],
                        ['double', '2× Double HP'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`ff-option-pill ${hpMode === val ? 'is-selected' : ''}`}
                        onClick={() => setHpMode(val)}
                      >
                        <strong>{label}</strong>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rule 3 & 4: Allowed Ritmons & Items ON/OFF */}
                <div className="ff-field-grid">
                  <div className="form-field">
                    <span>Allowed Ritmons per Player</span>
                    <div className="ff-pill-row">
                      {([1, 2, 3, 6] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`ff-option-pill ${maxRitmons === n ? 'is-selected' : ''}`}
                          onClick={() => setMaxRitmons(n)}
                        >
                          <strong>{n}</strong>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="form-field">
                    <span>Allow Heal Bottles / Items?</span>
                    <div className="ff-pill-row">
                      <button
                        type="button"
                        className={`ff-option-pill ${allowItems ? 'is-selected' : ''}`}
                        onClick={() => setAllowItems(true)}
                      >
                        <strong>🧪 YES</strong>
                      </button>
                      <button
                        type="button"
                        className={`ff-option-pill ${!allowItems ? 'is-selected' : ''}`}
                        onClick={() => setAllowItems(false)}
                      >
                        <strong>🚫 NO</strong>
                      </button>
                    </div>
                  </div>
                </div>

                {statusMsg && <div className="auth-error">{statusMsg}</div>}

                <button type="submit" className="stumble-play-btn" style={{ inlineSize: '100%', padding: '0.8rem' }}>
                  ✚ CREATE {MODE_INFO[mode].label} ROOM ▶
                </button>
              </form>
            ) : (
              <div className="shop-list">
                {rooms.length === 0 ? (
                  <div className="phase-note" style={{ textAlign: 'center' }}>
                    Abhi koi open custom room nahi hai — upar <strong>&quot;✚ Create Custom Room&quot;</strong> dabao
                    aur apna Free Fire style 1v1 / 2v2 / 4v4 / 20P room banao!
                  </div>
                ) : (
                  rooms.map((r) => (
                    <div key={r.code} className="shop-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                      <div className="shop-info">
                        <strong>
                          {r.settings.hasPassword ? '🔒 ' : ''}
                          {r.settings.roomName} <span className="chat-code-tag">{r.code}</span>
                        </strong>
                        <small>
                          {MODE_INFO[r.settings.mode].label} · {r.participants.length}/{r.maxPlayers} Players ·{' '}
                          {r.settings.useMainLevel ? 'Main Lv' : 'Fair Lv.50'} · HP {r.settings.hpMode} · Max{' '}
                          {r.settings.maxRitmons} Ritmons · Items {r.settings.allowItems ? 'ON' : 'OFF'}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="rpg-btn rpg-btn--gold"
                        onClick={() => {
                          if (r.settings.hasPassword) {
                            setJoinCode(r.code);
                            setStatusMsg(`Room ${r.code} is password-locked — enter password on the right to join!`);
                          } else {
                            void handleJoinRoom(r.code, '');
                          }
                        }}
                      >
                        Join ▶
                      </button>
                    </div>
                  ))
                )}

                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--accept"
                  onClick={() => setView('create')}
                >
                  ✚ Create New Custom Room
                </button>
              </div>
            )}
          </section>

          {/* Right: Join by Code + Instant Preview of All 4 Tiled Battle Arenas! */}
          <section className="lobby-panel">
            <h2 className="panel-heading">
              Join Room by Code <span className="panel-badge">CODE + PASSWORD</span>
            </h2>
            <form
              className="ff-room-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleJoinRoom(joinCode, joinPassword);
              }}
            >
              <input
                type="text"
                className="name-input"
                maxLength={12}
                placeholder="Room Code (e.g. RM-4821)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <input
                type="password"
                className="name-input"
                maxLength={24}
                placeholder="Room Password (if locked)"
                value={joinPassword}
                onChange={(e) => setJoinPassword(e.target.value)}
              />
              <button type="submit" className="rpg-btn rpg-btn--gold">
                Join Room ▶
              </button>
            </form>

            {statusMsg && <div className="auth-error">{statusMsg}</div>}

            <h2 className="panel-heading" style={{ marginTop: '0.6rem' }}>
              Explore Tiled Battle Arenas <span className="panel-badge">4 MAPS READY</span>
            </h2>
            <div className="arena-preview-grid">
              {(['1v1', '2v2', '4v4', '20p'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className="arena-preview-card"
                  onClick={() => {
                    soundFx.playUiConfirm();
                    onEnterArena(MODE_INFO[m].arena);
                  }}
                >
                  <strong className="rpg-pixel-font" style={{ color: m === '20p' ? '#fde047' : '#38bdf8' }}>
                    {MODE_INFO[m].label}
                  </strong>
                  <small>{MODE_INFO[m].desc}</small>
                  <span className="equip-pill equip-pill--active">🏟 Enter Arena Map ▶</span>
                </button>
              ))}
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
