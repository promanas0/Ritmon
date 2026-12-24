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

const MODE_INFO: Record<
  BattleRoomMode,
  { label: string; players: number; desc: string; arena: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p' }
> = {
  '1v1': {
    label: '1v1 DUEL',
    players: 2,
    desc: 'Championship Duel Stadium (36×26) — 2 Players + 2 Side Heal Platforms.',
    arena: 'arena_1v1',
  },
  '2v2': {
    label: '2v2 ARENA',
    players: 4,
    desc: 'Twin-Bridge River Colosseum (50×36) — 4 Players + 4 Side Heal Platforms.',
    arena: 'arena_2v2',
  },
  '4v4': {
    label: '4v4 SQUAD',
    players: 8,
    desc: 'Grand Four-Pillar Colosseum (66×48) — 8 Players + 4 Corner Heal Platforms.',
    arena: 'arena_4v4',
  },
  '20p': {
    label: '20 PLAYERS MATCH',
    players: 20,
    desc: 'Emperor 20-Player Colosseum (96×72) — 10v10 + 6 Side Sanctuary Heal Platforms!',
    arena: 'arena_20p',
  },
};

export function BattleRoomsPage({ user, token, save, onEnterArena, onBack }: BattleRoomsPageProps) {
  const [view, setView] = useState<'browse' | 'create' | 'room'>('browse');
  const [rooms, setRooms] = useState<BattleRoomState[]>([]);
  const [activeRoom, setActiveRoom] = useState<BattleRoomState | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Separate Create Room Page State (Passwordless — join strictly by Room Code!)
  const [roomName, setRoomName] = useState(`${save.displayName}'s Battle Room`);
  const [mode, setMode] = useState<BattleRoomMode>('1v1');
  const [useMainLevel, setUseMainLevel] = useState(true);
  const [hpMode, setHpMode] = useState<RoomHpMode>('default');
  const [maxRitmons, setMaxRitmons] = useState<1 | 2 | 3 | 6>(3);
  const [allowItems, setAllowItems] = useState(true);

  // Code-Only Join Field
  const [joinCode, setJoinCode] = useState('');

  const fetchRooms = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl('/api/rooms'), { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = (await res.json()) as { rooms?: BattleRoomState[] };
        setRooms(data.rooms ?? []);
      }
    } catch {
      // ignore transient network errors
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
    }, 2000);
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

  const handleJoinRoom = async (codeToJoin: string) => {
    if (!token || !codeToJoin.trim()) return;
    setStatusMsg(null);
    const res = await fetch(apiUrl(`/api/rooms/${encodeURIComponent(codeToJoin.trim())}/join`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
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
    setStatusMsg(null);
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
      if (endpoint === 'slot' || endpoint === 'team' || endpoint === 'ready') {
        soundFx.playUiConfirm();
      }
      if (endpoint === 'start') {
        soundFx.playVictory();
        onEnterArena(data.room.arenaMapKey);
      }
    }
  };

  const isHost = activeRoom?.hostId === user.id;
  const myMember = activeRoom?.participants.find((p) => p.userId === user.id);

  // ==================== DEDICATED SEPARATE "CREATE ROOM" PAGE ====================
  if (view === 'create') {
    return (
      <div className="subpage-shell">
        <header className="subpage-header">
          <button
            type="button"
            className="rpg-btn rpg-btn--gold"
            onClick={() => {
              setStatusMsg(null);
              setView('browse');
            }}
          >
            ← Back to Rooms
          </button>
          <h1 className="subpage-title">✚ CREATE CUSTOM BATTLE ROOM</h1>
          <span className="panel-badge">CODE JOIN ONLY · NO PASSWORD</span>
        </header>

        <main
          className="subpage-grid"
          style={{ gridTemplateColumns: '1fr', maxInlineSize: '920px', marginInline: 'auto', inlineSize: '100%' }}
        >
          <section className="lobby-panel">
            <form className="ff-room-form" onSubmit={handleCreateRoom}>
              <label className="form-field">
                Room Name
                <input
                  type="text"
                  className="name-input"
                  maxLength={32}
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="e.g. Champions 1v1 / 2v2 / 20P Arena"
                />
              </label>

              {/* Match Mode Selection: 1v1, 2v2, 4v4, 20 Players */}
              <div className="form-field">
                <span>Select Battle Match Mode</span>
                <div className="ff-pill-row">
                  {(['1v1', '2v2', '4v4', '20p'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`ff-option-pill ${mode === m ? 'is-selected' : ''}`}
                      onClick={() => {
                        soundFx.playUiConfirm();
                        setMode(m);
                      }}
                    >
                      <strong>{MODE_INFO[m].label}</strong>
                      <small>{MODE_INFO[m].players} Players</small>
                    </button>
                  ))}
                </div>
                <div className="phase-note" style={{ marginTop: '0.2rem' }}>
                  🏟 {MODE_INFO[mode].desc}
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
                <span>Ritmon HP Rule</span>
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

              <button type="submit" className="stumble-play-btn" style={{ inlineSize: '100%', padding: '0.9rem' }}>
                ✚ CREATE {MODE_INFO[mode].label} ROOM ▶
              </button>
            </form>
          </section>
        </main>
      </div>
    );
  }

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
        <h1 className="subpage-title">⚔ BATTLE ROOMS (1v1 · 2v2 · 4v4 · 20P)</h1>
        <span className="panel-badge">TEAM: {save.activeTeamIds.length}/3 READY</span>
      </header>

      {/* ==================== INSIDE ACTIVE ROOM LOBBY WITH CLICKABLE SLOT SWITCHING ==================== */}
      {view === 'room' && activeRoom ? (
        <main
          className="subpage-grid"
          style={{ gridTemplateColumns: '1fr', maxInlineSize: '1180px', marginInline: 'auto', inlineSize: '100%' }}
        >
          <section className="lobby-panel">
            <div className="room-lobby-top">
              <div>
                <h2 className="dialog-title" style={{ margin: 0 }}>
                  {activeRoom.settings.roomName}
                </h2>
                <div className="hud-sub" style={{ marginTop: '0.25rem' }}>
                  Share Room Code:{' '}
                  <strong style={{ color: '#fde047', fontSize: '1.05rem', letterSpacing: '0.06em' }}>
                    {activeRoom.code}
                  </strong>{' '}
                  · Mode: <strong>{MODE_INFO[activeRoom.settings.mode].label}</strong> (
                  {activeRoom.participants.length}/{activeRoom.maxPlayers})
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

            <div className="phase-note" style={{ padding: '0.45rem 0.7rem' }}>
              💡 <strong>Slot Switch:</strong> Kisi bhi khali <strong>Open Slot</strong> par click karo — turant us
              slot ya Team A / Team B me shift ho jaoge!
            </div>

            {statusMsg && <div className="auth-error">{statusMsg}</div>}

            {/* Team A vs Team B Interactive Slot Grid (1v1 -> 10v10 = 20 Players) */}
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
                      {myMember?.team !== teamKey && members.length < perTeam && (
                        <button
                          type="button"
                          className="rpg-btn"
                          onClick={() => void roomAction('team', { team: teamKey })}
                        >
                          Quick Switch → Team {teamKey}
                        </button>
                      )}
                    </div>

                    <div className="room-slots-list">
                      {Array.from({ length: perTeam }).map((_, idx) => {
                        const slotNum = idx + 1;
                        const member = members.find((m) => m.slot === slotNum);
                        const isMe = member?.userId === user.id;

                        if (member) {
                          return (
                            <div
                              key={slotNum}
                              className={`room-slot-row is-filled ${isMe ? 'is-me' : ''}`}
                            >
                              <span style={{ fontWeight: 800 }}>
                                <span className="slot-num-badge">#{slotNum}</span>{' '}
                                {member.userId === activeRoom.hostId ? '👑 ' : ''}
                                {member.displayName}{' '}
                                {isMe && <span className="type-chip" style={{ color: '#38bdf8' }}>YOU</span>}{' '}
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
                                {isHost && !isMe && (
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
                            </div>
                          );
                        }

                        return (
                          <button
                            key={slotNum}
                            type="button"
                            className="room-slot-row room-slot-open-btn"
                            onClick={() => void roomAction('slot', { team: teamKey, slot: slotNum })}
                          >
                            <span>
                              <span className="slot-num-badge">#{slotNum}</span> Open Slot
                            </span>
                            <span className="slot-move-hint">⇄ Click to Move Here</span>
                          </button>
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
        /* ==================== MAIN BATTLE ROOMS HUB (CREATE BUTTON + LIVE ROOMS + CODE JOIN) ==================== */
        <main className="subpage-grid subpage-grid--2col">
          {/* Left: Big Create Room Button + Live Rooms List */}
          <section className="lobby-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h2 className="panel-heading" style={{ margin: 0 }}>
                🏟 Open Battle Rooms <span className="panel-badge">{rooms.length} LIVE</span>
              </h2>
              <button
                type="button"
                className="rpg-action-btn rpg-action-btn--accept"
                onClick={() => {
                  soundFx.playUiConfirm();
                  setStatusMsg(null);
                  setView('create');
                }}
              >
                ✚ CREATE ROOM
              </button>
            </div>

            <div className="shop-list">
              {rooms.length === 0 ? (
                <div className="phase-note" style={{ textAlign: 'center', padding: '1.2rem' }}>
                  Abhi koi live room nahi hai — upar <strong>&quot;✚ CREATE ROOM&quot;</strong> button dabao! Alag page
                  khulega jisme <strong>1v1, 2v2, 4v4, 20 Players</strong> sab options milenge.
                </div>
              ) : (
                rooms.map((r) => (
                  <div
                    key={r.code}
                    className="shop-row"
                    style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}
                  >
                    <div className="shop-info">
                      <strong>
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
                      onClick={() => void handleJoinRoom(r.code)}
                    >
                      Join ▶
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Right: Join by Code ONLY (No Password!) + All 4 Tiled Battle Arenas with Side Heal Pads */}
          <section className="lobby-panel">
            <h2 className="panel-heading">
              Join Room by Code <span className="panel-badge">NO PASSWORD NEEDED</span>
            </h2>
            <form
              className="ff-room-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleJoinRoom(joinCode);
              }}
            >
              <input
                type="text"
                className="name-input"
                maxLength={12}
                placeholder="Enter Room Code (e.g. RM-4821)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <button type="submit" className="rpg-btn rpg-btn--gold">
                Join Room with Code ▶
              </button>
            </form>

            {statusMsg && <div className="auth-error">{statusMsg}</div>}

            <h2 className="panel-heading" style={{ marginTop: '0.6rem' }}>
              Explore Battle Arenas <span className="panel-badge">SIDE HEAL PADS</span>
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
