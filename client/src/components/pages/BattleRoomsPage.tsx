import { useCallback, useEffect, useState } from 'react';
import type { AuthUser, PlayerSave } from '../../types/game';
import { soundFx } from '../../game/audio/soundFx';
import { apiUrl } from '../../config/api';

export type BattleRoomMode = '1v1' | '2v2' | '4v4' | '20p';
export type RoomHpMode = 'default' | '100' | '200' | '500' | 'double';
export type RoomTotalRounds = 5 | 7 | 9 | 11 | 14;

export interface RoomLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  playerCode: string;
  team: 'A' | 'B';
  wins: number;
  losses: number;
  points: number;
}

export interface BattleRoomState {
  code: string;
  hostId: string;
  status: 'lobby' | 'in_progress' | 'completed';
  arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
  maxPlayers: number;
  currentRound: number;
  teamAScore: number;
  teamBScore: number;
  eliminatedUserIds?: string[];
  winnerTeam: 'A' | 'B' | 'DRAW' | null;
  winnerUserId: string | null;
  settings: {
    roomName: string;
    mode: BattleRoomMode;
    totalRounds: RoomTotalRounds;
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
    wins?: number;
    losses?: number;
  }[];
  leaderboard?: RoomLeaderboardEntry[];
  spawnsByUserId?: Record<string, { x: number; y: number; facing: 'left' | 'right' | 'up' | 'down' }>;
  createdAt: string;
}

export interface ArenaLaunchPayload {
  roomCode: string;
  arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
  mode: BattleRoomMode;
  totalRounds: RoomTotalRounds;
  currentRound: number;
  teamAScore: number;
  teamBScore: number;
  team: 'A' | 'B';
  slot: number;
  spawn?: { x: number; y: number; facing: 'left' | 'right' | 'up' | 'down' };
  settings: BattleRoomState['settings'];
}

interface BattleRoomsPageProps {
  user: AuthUser;
  token: string | null;
  save: PlayerSave;
  initialRoomCode?: string | null;
  initialRoomView?: 'room' | 'leaderboard';
  onClearInitialRoom?: () => void;
  onEnterArena: (payload: ArenaLaunchPayload) => void;
  onBack: () => void;
}

const MODE_INFO: Record<
  BattleRoomMode,
  { label: string; players: number; desc: string; arena: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p' }
> = {
  '1v1': {
    label: '1v1 DUEL',
    players: 2,
    desc: 'Championship Duel Stadium (36×26) — 2 Players + Side Heal Platforms.',
    arena: 'arena_1v1',
  },
  '2v2': {
    label: '2v2 ARENA',
    players: 4,
    desc: 'Twin-Bridge River Colosseum (50×36) — 4 Players + Side Heal Platforms.',
    arena: 'arena_2v2',
  },
  '4v4': {
    label: '4v4 SQUAD',
    players: 8,
    desc: 'Grand Four-Pillar Colosseum (66×48) — 8 Players + Corner Heal Platforms.',
    arena: 'arena_4v4',
  },
  '20p': {
    label: '20 PLAYERS SOLO',
    players: 20,
    desc: 'Emperor 20-Player Solo FFA Arena (96×72) — No teams! Defeat opponents to climb the Leaderboard.',
    arena: 'arena_20p',
  },
};

export function BattleRoomsPage({
  user,
  token,
  save,
  initialRoomCode,
  initialRoomView = 'room',
  onClearInitialRoom,
  onEnterArena,
  onBack,
}: BattleRoomsPageProps) {
  const [view, setView] = useState<'browse' | 'create' | 'room' | 'leaderboard'>('browse');
  const [rooms, setRooms] = useState<BattleRoomState[]>([]);
  const [activeRoom, setActiveRoom] = useState<BattleRoomState | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [roomName, setRoomName] = useState(`${save.displayName}'s Battle Room`);
  const [mode, setMode] = useState<BattleRoomMode>('1v1');
  const [totalRounds, setTotalRounds] = useState<RoomTotalRounds>(5);
  const [useMainLevel, setUseMainLevel] = useState(true);
  const [hpMode, setHpMode] = useState<RoomHpMode>('default');
  const [maxRitmons, setMaxRitmons] = useState<1 | 2 | 3 | 6>(3);
  const [allowItems, setAllowItems] = useState(true);
  const [joinCode, setJoinCode] = useState('');

  const launchIntoArena = useCallback(
    (room: BattleRoomState) => {
      const me = room.participants.find((p) => p.userId === user.id);
      const assignedSpawn = room.spawnsByUserId?.[user.id];
      onEnterArena({
        roomCode: room.code,
        arenaMapKey: room.arenaMapKey,
        mode: room.settings.mode,
        totalRounds: room.settings.totalRounds ?? 5,
        currentRound: room.currentRound ?? 1,
        teamAScore: room.teamAScore ?? 0,
        teamBScore: room.teamBScore ?? 0,
        team: me?.team ?? 'A',
        slot: me?.slot ?? 1,
        spawn: assignedSpawn,
        settings: room.settings,
      });
    },
    [onEnterArena, user.id]
  );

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

  // Auto-restore the player's Room Page immediately when returning from an Arena match!
  useEffect(() => {
    if (!initialRoomCode || !token) return;
    let alive = true;
    fetch(apiUrl(`/api/rooms/${encodeURIComponent(initialRoomCode)}`), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { room?: BattleRoomState } | null) => {
        if (!alive) return;
        if (data?.room) {
          setActiveRoom(data.room);
          setView(initialRoomView === 'leaderboard' ? 'leaderboard' : 'room');
        } else {
          setActiveRoom(null);
          setView('browse');
        }
        onClearInitialRoom?.();
      })
      .catch(() => {
        if (alive) onClearInitialRoom?.();
      });
    return () => {
      alive = false;
    };
  }, [initialRoomCode, initialRoomView, onClearInitialRoom, token]);

  const activeRoomCode = activeRoom?.code ?? null;

  useEffect(() => {
    if (!activeRoomCode) void fetchRooms();
    const timer = window.setInterval(() => {
      if (activeRoomCode && token) {
        fetch(apiUrl(`/api/rooms/${encodeURIComponent(activeRoomCode)}`), {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then((r) => {
            if (r.status === 404) {
              // Host cancelled the room — drop back to Browse Rooms & clear!
              setActiveRoom(null);
              setView('browse');
              setStatusMsg('Room was cancelled by the host.');
              void fetchRooms();
              return null;
            }
            return r.ok ? r.json() : null;
          })
          .then((data: { room?: BattleRoomState } | null) => {
            if (!data?.room) return;
            const stillIn = data.room.participants.some((p) => p.userId === user.id);
            if (!stillIn) {
              setActiveRoom(null);
              setView('browse');
              setStatusMsg('You were removed from the room.');
              void fetchRooms();
              return;
            }
            setActiveRoom(data.room);
            if (data.room.status === 'in_progress' && view !== 'leaderboard') {
              launchIntoArena(data.room);
            }
          })
          .catch(() => {});
      } else {
        void fetchRooms();
      }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [activeRoomCode, fetchRooms, launchIntoArena, token, user.id, view]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setStatusMsg(null);
    const res = await fetch(apiUrl('/api/rooms'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ roomName, mode, totalRounds, useMainLevel, hpMode, maxRitmons, allowItems }),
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
    const data = (await res.json()) as { room?: BattleRoomState; error?: string; closed?: boolean; cancelled?: boolean };
    if (!res.ok) {
      setStatusMsg(data.error || 'Action failed.');
      return;
    }
    if (endpoint === 'leave' || endpoint === 'cancel') {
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
        launchIntoArena(data.room);
      }
    }
  };

  const updateLiveRoomSettings = async (patch: Partial<BattleRoomState['settings']>) => {
    if (!token || !activeRoom || activeRoom.hostId !== user.id || activeRoom.status !== 'lobby') return;
    soundFx.playUiConfirm();
    setStatusMsg(null);
    const prevRoom = activeRoom;
    // Instant optimistic highlight so every button feels 0ms snappy!
    setActiveRoom((cur) => (cur ? { ...cur, settings: { ...cur.settings, ...patch } } : cur));
    try {
      const res = await fetch(apiUrl(`/api/rooms/${encodeURIComponent(activeRoom.code)}/settings`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { room?: BattleRoomState; error?: string };
      if (!res.ok || !data.room) {
        setActiveRoom(prevRoom);
        setStatusMsg(data.error || 'Could not update room rule.');
        return;
      }
      setActiveRoom(data.room);
    } catch {
      setActiveRoom(prevRoom);
      setStatusMsg('Network error while saving room settings.');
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
          <span className="panel-badge">CODE JOIN</span>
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
                  placeholder="Room Name"
                />
              </label>

              <div className="form-field">
                <span>Battle Match Mode</span>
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
              </div>

              <div className="form-field">
                <span>Total Match Rounds (Auto-Swap Spawns Every Round!)</span>
                <div className="ff-pill-row">
                  {([5, 7, 9, 11, 14] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`ff-option-pill ${totalRounds === r ? 'is-selected' : ''}`}
                      onClick={() => {
                        soundFx.playUiConfirm();
                        setTotalRounds(r);
                      }}
                    >
                      <strong>{r} ROUNDS</strong>
                      <small>{mode === '20p' ? '20P Rank' : `First to ${Math.floor(r / 2) + 1}`}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field">
                <span>Ritmon Level Rule</span>
                <div className="ff-pill-row">
                  <button
                    type="button"
                    className={`ff-option-pill ${useMainLevel ? 'is-selected' : ''}`}
                    onClick={() => {
                      soundFx.playUiConfirm();
                      setUseMainLevel(true);
                    }}
                  >
                    <strong>YES · Main Level</strong>
                    <small>Real Lv. stats</small>
                  </button>
                  <button
                    type="button"
                    className={`ff-option-pill ${!useMainLevel ? 'is-selected' : ''}`}
                    onClick={() => {
                      soundFx.playUiConfirm();
                      setUseMainLevel(false);
                    }}
                  >
                    <strong>NO · Equalized</strong>
                    <small>All Fair Lv.50</small>
                  </button>
                </div>
              </div>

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
                      onClick={() => {
                        soundFx.playUiConfirm();
                        setHpMode(val);
                      }}
                    >
                      <strong>{label}</strong>
                    </button>
                  ))}
                </div>
              </div>

              <div className="ff-field-grid">
                <div className="form-field">
                  <span>Allowed Ritmons per Player</span>
                  <div className="ff-pill-row">
                    {([1, 2, 3, 6] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`ff-option-pill ${maxRitmons === n ? 'is-selected' : ''}`}
                        onClick={() => {
                          soundFx.playUiConfirm();
                          setMaxRitmons(n);
                        }}
                      >
                        <strong>{n}</strong>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-field">
                  <span>Allow Items?</span>
                  <div className="ff-pill-row">
                    <button
                      type="button"
                      className={`ff-option-pill ${allowItems ? 'is-selected' : ''}`}
                      onClick={() => {
                        soundFx.playUiConfirm();
                        setAllowItems(true);
                      }}
                    >
                      <strong>🧪 YES</strong>
                    </button>
                    <button
                      type="button"
                      className={`ff-option-pill ${!allowItems ? 'is-selected' : ''}`}
                      onClick={() => {
                        soundFx.playUiConfirm();
                        setAllowItems(false);
                      }}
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

  // ==================== DEDICATED SEPARATE ROOM LEADERBOARD PAGE ====================
  if (view === 'leaderboard' && activeRoom) {
    const entries: RoomLeaderboardEntry[] =
      activeRoom.leaderboard && activeRoom.leaderboard.length > 0
        ? activeRoom.leaderboard
        : activeRoom.participants.map((p, idx) => ({
            rank: idx + 1,
            userId: p.userId,
            displayName: p.displayName,
            playerCode: p.playerCode,
            team: p.team,
            wins: p.wins ?? 0,
            losses: p.losses ?? 0,
            points: (p.wins ?? 0) * 100,
          }));
    const is20p = activeRoom.settings.mode === '20p';
    const topWinner = entries[0];

    return (
      <div className="subpage-shell">
        <header className="subpage-header">
          <button
            type="button"
            className="rpg-btn rpg-btn--gold"
            onClick={() => {
              soundFx.playUiConfirm();
              setView('room');
            }}
          >
            ← Back to Room
          </button>
          <h1 className="subpage-title">🏆 ROOM LEADERBOARD</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {activeRoom.status === 'in_progress' && (
              <button
                type="button"
                className="rpg-action-btn rpg-action-btn--accept"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.72rem' }}
                onClick={() => launchIntoArena(activeRoom)}
              >
                ⚔ Return to Arena ▶
              </button>
            )}
            <span className="panel-badge">{activeRoom.code}</span>
          </div>
        </header>

        <main
          className="subpage-grid"
          style={{ gridTemplateColumns: '1fr', maxInlineSize: '980px', marginInline: 'auto', inlineSize: '100%' }}
        >
          <section className="lobby-panel">
            <div className="lb-score-banner">
              <div>
                <h2 className="dialog-title" style={{ margin: 0 }}>
                  {activeRoom.settings.roomName}
                </h2>
                <div className="hud-sub" style={{ marginTop: '0.2rem' }}>
                  {MODE_INFO[activeRoom.settings.mode].label} · Round {activeRoom.currentRound ?? 1} /{' '}
                  {activeRoom.settings.totalRounds ?? 5}
                </div>
              </div>

              {is20p ? (
                <div className="lb-team-score-pill">
                  <span>👑 #1 LEADER:</span>
                  <strong style={{ color: '#fde047' }}>
                    {topWinner ? `${topWinner.displayName} (${topWinner.wins} Defeats)` : 'Waiting for battles'}
                  </strong>
                </div>
              ) : (
                <div className="lb-team-score-pill">
                  <span style={{ color: '#38bdf8', fontWeight: 900 }}>TEAM A: {activeRoom.teamAScore ?? 0}</span>
                  <span>—</span>
                  <span style={{ color: '#fb7185', fontWeight: 900 }}>TEAM B: {activeRoom.teamBScore ?? 0}</span>
                  {activeRoom.winnerTeam && (
                    <span className="order-pill order-pill--lead">
                      🏆 {activeRoom.winnerTeam === 'DRAW' ? 'DRAW' : `TEAM ${activeRoom.winnerTeam} WINS!`}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="leaderboard-table">
              <div className="lb-row lb-row--head">
                <span>POS</span>
                <span>PLAYER</span>
                <span>{is20p ? 'STATUS' : 'TEAM'}</span>
                <span>DEFEATED</span>
                <span>LOSSES</span>
                <span>POINTS</span>
              </div>

              {entries.map((row) => {
                const isMe = row.userId === user.id;
                const medal = row.rank === 1 ? '🥇 #1' : row.rank === 2 ? '🥈 #2' : row.rank === 3 ? '🥉 #3' : `#${row.rank}`;
                return (
                  <div
                    key={row.userId}
                    className={`lb-row ${row.rank <= 3 ? `lb-rank-${row.rank}` : ''} ${isMe ? 'lb-row--me' : ''}`}
                  >
                    <strong className="rpg-pixel-font">{medal}</strong>
                    <div>
                      <strong>
                        {row.displayName}{' '}
                        {isMe && <span className="type-chip" style={{ color: '#38bdf8' }}>YOU</span>}
                      </strong>
                      <div className="hud-sub">{row.playerCode}</div>
                    </div>
                    <span>
                      {is20p ? (
                        <span className="type-chip" style={{ color: row.rank === 1 ? '#fde047' : '#cbd5e1' }}>
                          {row.rank === 1 ? '👑 Champion' : 'Fighter'}
                        </span>
                      ) : (
                        <span
                          className="type-chip"
                          style={{ color: row.team === 'A' ? '#38bdf8' : '#fb7185' }}
                        >
                          TEAM {row.team}
                        </span>
                      )}
                    </span>
                    <strong style={{ color: '#4ade80' }}>{row.wins}</strong>
                    <span style={{ color: '#fda4af' }}>{row.losses}</span>
                    <strong style={{ color: '#fde047' }}>{row.points} PTS</strong>
                  </div>
                );
              })}
            </div>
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {view === 'room' && activeRoom && (
            <button
              type="button"
              className="rpg-action-btn rpg-action-btn--gold"
              style={{ padding: '0.35rem 0.85rem', fontSize: '0.76rem' }}
              onClick={() => {
                soundFx.playUiConfirm();
                setView('leaderboard');
              }}
            >
              🏆 Leaderboard
            </button>
          )}
          <span className="panel-badge">TEAM: {save.activeTeamIds.length}/3 READY</span>
        </div>
      </header>

      {/* ==================== INSIDE ACTIVE ROOM LOBBY ==================== */}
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
                  Room Code:{' '}
                  <strong style={{ color: '#fde047', fontSize: '1.05rem', letterSpacing: '0.06em' }}>
                    {activeRoom.code}
                  </strong>{' '}
                  · {MODE_INFO[activeRoom.settings.mode].label} ({activeRoom.participants.length}/
                  {activeRoom.maxPlayers})
                </div>
              </div>

              <div className="room-rules-chips">
                <span className="type-chip" style={{ color: '#fde047' }}>
                  🔄 {activeRoom.settings.totalRounds ?? 5} Rounds
                </span>
                <span className="type-chip">
                  {activeRoom.settings.useMainLevel ? '📈 Main Levels' : '⚖ Fair Lv.50'}
                </span>
                <span className="type-chip">
                  ❤️ HP: {activeRoom.settings.hpMode === 'default' ? 'Stat HP' : activeRoom.settings.hpMode.toUpperCase()}
                </span>
                <span className="type-chip">🐾 Max {activeRoom.settings.maxRitmons}</span>
                <span className="type-chip">
                  {activeRoom.settings.allowItems ? '🧪 Items ON' : '🚫 Items OFF'}
                </span>
              </div>
            </div>

            {statusMsg && <div className="auth-error">{statusMsg}</div>}

            {/* LIVE INTERACTIVE ROOM SETTINGS — Host can toggle EVERY rule live right inside the Room! */}
            <div className="room-live-settings">
              <div className="room-live-settings-head">
                <strong className="rpg-pixel-font" style={{ color: '#fde047', fontSize: '0.78rem' }}>
                  ⚙ ROOM MATCH RULES
                </strong>
                <span className="hud-sub">
                  {isHost && activeRoom.status === 'lobby'
                    ? 'Tap any option to update rules live'
                    : 'Controlled by Room Host'}
                </span>
              </div>

              <div className="room-live-settings-grid">
                <div className="room-rule-group">
                  <span className="room-rule-label">Mode</span>
                  <div className="ff-pill-row">
                    {(['1v1', '2v2', '4v4', '20p'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={!isHost || activeRoom.status !== 'lobby'}
                        className={`ff-option-pill ff-option-pill--sm ${activeRoom.settings.mode === m ? 'is-selected' : ''}`}
                        onClick={() => void updateLiveRoomSettings({ mode: m })}
                      >
                        <strong>{m.toUpperCase()}</strong>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="room-rule-group">
                  <span className="room-rule-label">Rounds</span>
                  <div className="ff-pill-row">
                    {([5, 7, 9, 11, 14] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={!isHost || activeRoom.status !== 'lobby'}
                        className={`ff-option-pill ff-option-pill--sm ${activeRoom.settings.totalRounds === r ? 'is-selected' : ''}`}
                        onClick={() => void updateLiveRoomSettings({ totalRounds: r })}
                      >
                        <strong>{r}</strong>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="room-rule-group">
                  <span className="room-rule-label">Level Rule</span>
                  <div className="ff-pill-row">
                    <button
                      type="button"
                      disabled={!isHost || activeRoom.status !== 'lobby'}
                      className={`ff-option-pill ff-option-pill--sm ${activeRoom.settings.useMainLevel ? 'is-selected' : ''}`}
                      onClick={() => void updateLiveRoomSettings({ useMainLevel: true })}
                    >
                      <strong>📈 Main Lv</strong>
                    </button>
                    <button
                      type="button"
                      disabled={!isHost || activeRoom.status !== 'lobby'}
                      className={`ff-option-pill ff-option-pill--sm ${!activeRoom.settings.useMainLevel ? 'is-selected' : ''}`}
                      onClick={() => void updateLiveRoomSettings({ useMainLevel: false })}
                    >
                      <strong>⚖ Fair Lv.50</strong>
                    </button>
                  </div>
                </div>

                <div className="room-rule-group">
                  <span className="room-rule-label">HP Rule</span>
                  <div className="ff-pill-row">
                    {(
                      [
                        ['default', 'Default'],
                        ['100', '100'],
                        ['200', '200'],
                        ['500', '500'],
                        ['double', '2×'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        disabled={!isHost || activeRoom.status !== 'lobby'}
                        className={`ff-option-pill ff-option-pill--sm ${activeRoom.settings.hpMode === val ? 'is-selected' : ''}`}
                        onClick={() => void updateLiveRoomSettings({ hpMode: val })}
                      >
                        <strong>{label}</strong>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="room-rule-group">
                  <span className="room-rule-label">Ritmons in Match</span>
                  <div className="ff-pill-row">
                    {([1, 2, 3, 6] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={!isHost || activeRoom.status !== 'lobby'}
                        className={`ff-option-pill ff-option-pill--sm ${activeRoom.settings.maxRitmons === n ? 'is-selected' : ''}`}
                        onClick={() => void updateLiveRoomSettings({ maxRitmons: n })}
                      >
                        <strong>{n}</strong>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="room-rule-group">
                  <span className="room-rule-label">Allow Items</span>
                  <div className="ff-pill-row">
                    <button
                      type="button"
                      disabled={!isHost || activeRoom.status !== 'lobby'}
                      className={`ff-option-pill ff-option-pill--sm ${activeRoom.settings.allowItems ? 'is-selected' : ''}`}
                      onClick={() => void updateLiveRoomSettings({ allowItems: true })}
                    >
                      <strong>🧪 YES</strong>
                    </button>
                    <button
                      type="button"
                      disabled={!isHost || activeRoom.status !== 'lobby'}
                      className={`ff-option-pill ff-option-pill--sm ${!activeRoom.settings.allowItems ? 'is-selected' : ''}`}
                      onClick={() => void updateLiveRoomSettings({ allowItems: false })}
                    >
                      <strong>🚫 NO</strong>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 20P Solo Free-For-All Roster (NO Team A / Team B!) vs Team A / Team B for 1v1 / 2v2 / 4v4 */}
            {activeRoom.settings.mode === '20p' ? (
              <div className="room-team-box" style={{ borderColor: 'var(--border-gold)' }}>
                <div className="room-team-header">
                  <strong className="rpg-pixel-font" style={{ color: '#fde047' }}>
                    ⚔ 20-PLAYER SOLO FREE-FOR-ALL ({activeRoom.participants.length}/20) — NO TEAMS
                  </strong>
                  <span className="hud-sub">Defeated players spectate until round ends</span>
                </div>
                <div className="room-slots-list room-slots-grid-20p">
                  {Array.from({ length: 20 }).map((_, idx) => {
                    const teamKey: 'A' | 'B' = idx < 10 ? 'A' : 'B';
                    const slotNum = (idx % 10) + 1;
                    const displayPos = idx + 1;
                    const member = activeRoom.participants.find((m) => m.team === teamKey && m.slot === slotNum);
                    const isMe = member?.userId === user.id;

                    if (member) {
                      return (
                        <div key={displayPos} className={`room-slot-row is-filled ${isMe ? 'is-me' : ''}`}>
                          <span style={{ fontWeight: 800 }}>
                            <span className="slot-num-badge">#{displayPos}</span>{' '}
                            {member.userId === activeRoom.hostId ? '👑 ' : ''}
                            {member.displayName}{' '}
                            {isMe && <span className="type-chip" style={{ color: '#38bdf8' }}>YOU</span>}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span className="level-badge">LV.{member.level}</span>
                            <span className="type-chip" style={{ color: member.ready ? '#86efac' : '#fde047' }}>
                              {member.ready ? '✔' : '…'}
                            </span>
                            {isHost && !isMe && (
                              <button
                                type="button"
                                className="rpg-btn rpg-btn--danger"
                                style={{ padding: '0.12rem 0.4rem', fontSize: '0.68rem' }}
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
                        key={displayPos}
                        type="button"
                        className="room-slot-row room-slot-open-btn"
                        onClick={() => void roomAction('slot', { team: teamKey, slot: slotNum })}
                      >
                        <span>
                          <span className="slot-num-badge">#{displayPos}</span> Open Spot
                        </span>
                        <span className="slot-move-hint">⇄ Join Spot</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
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
                          Switch → Team {teamKey}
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
                            <div key={slotNum} className={`room-slot-row is-filled ${isMe ? 'is-me' : ''}`}>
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
                            <span className="slot-move-hint">⇄ Move Here</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            {/* Room Footer Controls:
                - Joined non-host players ONLY see READY + Leave Room!
                - Host sees CANCEL ROOM + START ARENA! */}
            <div className="room-footer-actions">
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {isHost ? (
                  <button
                    type="button"
                    className="rpg-btn rpg-btn--danger"
                    onClick={() => void roomAction('cancel')}
                  >
                    ✖ Cancel Room
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rpg-btn rpg-btn--danger"
                    onClick={() => void roomAction('leave')}
                  >
                    Leave Room
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                {!isHost ? (
                  <button
                    type="button"
                    className={`rpg-action-btn ${myMember?.ready ? 'rpg-action-btn--neutral' : 'rpg-action-btn--gold'}`}
                    onClick={() => void roomAction('ready')}
                  >
                    {myMember?.ready ? '✔ READY (Cancel)' : '⚡ PRESS READY'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rpg-action-btn rpg-action-btn--accept"
                    onClick={() => void roomAction('start')}
                  >
                    ⚔ START {activeRoom.settings.mode.toUpperCase()} ARENA ▶
                  </button>
                )}
              </div>
            </div>
          </section>
        </main>
      ) : (
        /* ==================== MAIN BATTLE ROOMS HUB ==================== */
        <main className="subpage-grid subpage-grid--2col">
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
                <div className="phase-note" style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-muted)' }}>
                  No active rooms yet.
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
                        {r.settings.useMainLevel ? 'Main Lv' : 'Fair Lv.50'} · HP {r.settings.hpMode}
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

          <section className="lobby-panel">
            <h2 className="panel-heading">
              Join Room by Code <span className="panel-badge">CODE ONLY</span>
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
                Join Room ▶
              </button>
            </form>

            {statusMsg && <div className="auth-error">{statusMsg}</div>}
          </section>
        </main>
      )}
    </div>
  );
}
