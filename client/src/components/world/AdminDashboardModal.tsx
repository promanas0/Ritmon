import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Direction, RitmonSpecies } from '../../types/game';
import type { GlobalChatMessage } from '../../state/useGlobalChat';
import { apiUrl } from '../../config/api';
import { soundFx } from '../../game/audio/soundFx';
import { renderRealTiledMapPreview } from './WorldMapOverlay';

interface AdminPlayerRow {
  id: string;
  username: string;
  displayName: string;
  playerCode: string;
  isAdmin: boolean;
  online: boolean;
  level: number;
  coins: number;
  currentMap: string;
  regionName: string;
  ritmonCount: number;
  ritmons: { instanceId: string; speciesId: string; level: number }[];
  banned: boolean;
  banReason: string;
  timeoutUntil: string | null;
  timeoutRemainingMins: number;
}

interface AdminDashboardModalProps {
  token: string | null;
  ritmons: RitmonSpecies[];
  currentMapKey: string;
  onTeleport: (mapKey: string, tileX: number, tileY: number, facing?: Direction) => void;
  onSyncSave?: (rawSave: Record<string, unknown>) => void;
  onDeleteChat: (channel: 'global' | 'server', id: string) => void;
  onClose: () => void;
}

interface TeleportSpot {
  key: string;
  label: string;
  group: 'Outdoor' | 'Caves & Interiors' | 'Arenas';
  x: number;
  y: number;
}

const TELEPORT_MAPS: TeleportSpot[] = [
  { key: 'pehla', label: 'Map 1 · Green Valley Village', group: 'Outdoor', x: 32, y: 21 },
  { key: 'pehla2', label: 'Map 2 · Forest Maze', group: 'Outdoor', x: 8, y: 21 },
  { key: 'pehla3', label: 'Map 3 · Item Shop Village', group: 'Outdoor', x: 26, y: 27 },
  { key: 'pehla4', label: 'Map 4 · Mountain Pass', group: 'Outdoor', x: 22, y: 17 },
  { key: 'pehla4_5', label: 'Map 4.5 · Crownvale Royal Kingdom', group: 'Outdoor', x: 41, y: 26 },
  { key: 'pehla5', label: 'Map 5 · Dense Jungle & Gate', group: 'Outdoor', x: 44, y: 25 },
  { key: 'pehla6', label: 'Map 6 · Giant Underground Cave', group: 'Outdoor', x: 42, y: 50 },
  { key: 'pehla7', label: 'Map 7 · Ancient Ruins & Temple', group: 'Outdoor', x: 42, y: 30 },
  { key: 'pehla8', label: 'Map 8 · Riverside Village', group: 'Outdoor', x: 32, y: 26 },
  { key: 'pehla9', label: 'Map 9 · Giant Temple Jungle', group: 'Outdoor', x: 48, y: 36 },
  { key: 'pehla10', label: 'Map 10 · Deep Cave Part 1', group: 'Outdoor', x: 63, y: 88 },
  { key: 'pehla11', label: 'Map 11 · Deep Cave Part 2', group: 'Outdoor', x: 72, y: 100 },
  { key: 'pehla_lab', label: 'Map 1 · Ritmon Lab', group: 'Caves & Interiors', x: 7, y: 8 },
  { key: 'pehla_inn', label: 'Map 1 · Green Valley Inn (Heal)', group: 'Caves & Interiors', x: 6, y: 7 },
  { key: 'pehla3_itemshop', label: 'Map 3 · Grand Item Shop', group: 'Caves & Interiors', x: 7, y: 9 },
  { key: 'pehla3_inn', label: 'Map 3 · Shop Village Inn (Heal)', group: 'Caves & Interiors', x: 6, y: 7 },
  { key: 'pehla4_hiddencave', label: 'Map 4 · Hidden Cave (Ghost & Chest)', group: 'Caves & Interiors', x: 7, y: 9 },
  { key: 'pehla4_5_kingdom_f1', label: 'Map 4.5 · Royal Castle (1F Ground Hall)', group: 'Caves & Interiors', x: 24, y: 34 },
  { key: 'pehla4_5_kingdom_f2', label: 'Map 4.5 · Royal Castle (2F Throne Room)', group: 'Caves & Interiors', x: 24, y: 27 },
  { key: 'pehla4_5_inn', label: 'Map 4.5 · Crownvale Royal Inn (Heal)', group: 'Caves & Interiors', x: 7, y: 8 },
  { key: 'pehla4_5_shop', label: 'Map 4.5 · Crownvale Royal Shop', group: 'Caves & Interiors', x: 7, y: 8 },
  { key: 'pehla7_temple', label: 'Map 7 · Lost Temple Interior', group: 'Caves & Interiors', x: 8, y: 12 },
  { key: 'pehla8_healing', label: 'Map 8 · Ritmon Healing Centre', group: 'Caves & Interiors', x: 7, y: 9 },
  { key: 'pehla8_itemshop', label: 'Map 8 · Riverside Item Shop', group: 'Caves & Interiors', x: 6, y: 8 },
  { key: 'pehla9_temple', label: 'Map 9 · Giant Temple Interior', group: 'Caves & Interiors', x: 10, y: 14 },
  { key: 'arena_1v1', label: 'Arena · 1v1 Duel Stadium', group: 'Arenas', x: 18, y: 13 },
  { key: 'arena_2v2', label: 'Arena · 2v2 River Colosseum', group: 'Arenas', x: 25, y: 18 },
  { key: 'arena_4v4', label: 'Arena · 4v4 Grand Colosseum', group: 'Arenas', x: 33, y: 24 },
  { key: 'arena_20p', label: 'Arena · 20P Emperor Colosseum', group: 'Arenas', x: 48, y: 36 },
];

export function AdminDashboardModal({
  token,
  ritmons,
  currentMapKey,
  onTeleport,
  onSyncSave,
  onDeleteChat,
  onClose,
}: AdminDashboardModalProps) {
  const [tab, setTab] = useState<'teleport' | 'players' | 'gift' | 'chat'>('teleport');
  const [players, setPlayers] = useState<AdminPlayerRow[]>([]);
  const [globalMsgs, setGlobalMsgs] = useState<GlobalChatMessage[]>([]);
  const [serverMsgs, setServerMsgs] = useState<GlobalChatMessage[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Teleport state + interactive click-on-map preview
  const initialSpot = TELEPORT_MAPS.find((m) => m.key === currentMapKey) ?? TELEPORT_MAPS[0];
  const [tpMapKey, setTpMapKey] = useState(initialSpot.key);
  const [tpX, setTpX] = useState(initialSpot.x);
  const [tpY, setTpY] = useState(initialSpot.y);
  const [tpPreview, setTpPreview] = useState<{ dataUrl: string; width: number; height: number } | null>(null);

  // Player management state
  const [playerQuery, setPlayerQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [playerLvInput, setPlayerLvInput] = useState('');
  const [allRitmonLvInput, setAllRitmonLvInput] = useState('');
  const [coinsInput, setCoinsInput] = useState('');
  const [modReason, setModReason] = useState('');
  const [singleInstId, setSingleInstId] = useState('');
  const [singleInstLv, setSingleInstLv] = useState('50');

  // Gift Ritmon state
  const [giftSpeciesSearch, setGiftSpeciesSearch] = useState('');
  const [giftSpeciesId, setGiftSpeciesId] = useState(ritmons[0]?.id ?? 'drago');
  const [giftLevel, setGiftLevel] = useState('50');

  const spMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);

  const loadOverview = useCallback(async (searchText = '') => {
    if (!token) return;
    try {
      const qs = searchText.trim() ? `?q=${encodeURIComponent(searchText.trim())}` : '';
      const res = await fetch(apiUrl(`/api/admin/overview${qs}`), { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const data = (await res.json()) as {
        players?: AdminPlayerRow[];
        globalMessages?: GlobalChatMessage[];
        serverMessages?: GlobalChatMessage[];
      };
      const list = data.players ?? [];
      setPlayers(list);
      setGlobalMsgs(data.globalMessages ?? []);
      setServerMsgs(data.serverMessages ?? []);
      setSelectedUserId((cur) => (list.some((p) => p.id === cur) ? cur : list[0]?.id || ''));
    } catch {
      // ignore
    }
  }, [token]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadOverview(playerQuery), playerQuery.trim() ? 280 : 0);
    return () => window.clearTimeout(t);
  }, [loadOverview, playerQuery]);

  useEffect(() => {
    let alive = true;
    setTpPreview(null);
    void renderRealTiledMapPreview(tpMapKey).then((res) => {
      if (alive && res) setTpPreview(res);
    });
    return () => {
      alive = false;
    };
  }, [tpMapKey]);

  const selectedPlayer = players.find((p) => p.id === selectedUserId) ?? players[0] ?? null;

  useEffect(() => {
    if (!selectedPlayer) return;
    setPlayerLvInput(String(selectedPlayer.level));
    setCoinsInput(String(selectedPlayer.coins));
    setSingleInstId(selectedPlayer.ritmons[0]?.instanceId ?? '');
    setSingleInstLv(String(selectedPlayer.ritmons[0]?.level ?? 50));
  }, [selectedPlayer?.id]);

  const filteredPlayers = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.username.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q) ||
        p.playerCode.toLowerCase().includes(q)
    );
  }, [playerQuery, players]);

  const filteredRitmons = useMemo(() => {
    const q = giftSpeciesSearch.trim().toLowerCase();
    if (!q) return ritmons;
    return ritmons.filter((r) => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  }, [giftSpeciesSearch, ritmons]);

  const adminPost = async (endpoint: string, body: Record<string, unknown>, okMsg: string) => {
    if (!token) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; save?: Record<string, unknown> };
      if (!res.ok) {
        setNotice(`❌ ${data.error || 'Admin action failed.'}`);
      } else {
        soundFx.playQuestComplete();
        setNotice(`✔ ${okMsg}`);
        if (endpoint === '/api/admin/sync-all-ritmons' && data.save) onSyncSave?.(data.save);
        await loadOverview();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Admin Dashboard">
      <section className="overlay-card overlay-card--wide admin-modal-card">
        <div className="overlay-head">
          <div>
            <h2 className="dialog-title" style={{ margin: 0 }}>
              🛡 ADMIN DASHBOARD · @promanas
            </h2>
            <p className="hud-sub" style={{ margin: '0.18rem 0 0' }}>
              Full World Teleport · All 70 Ritmons · Levels · Gift · Ban/Timeout · Chat Moderation
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="rpg-btn rpg-btn--gold"
              disabled={busy}
              onClick={() => void adminPost('/api/admin/sync-all-ritmons', {}, 'All 70 Ritmons synced to Admin!')}
            >
              🐾 Sync All 70
            </button>
            <button type="button" className="rpg-btn" onClick={onClose}>
              ✕ Close
            </button>
          </div>
        </div>

        {/* 4 Admin Tabs */}
        <div className="auth-tabs" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <button type="button" className="auth-tab" aria-selected={tab === 'teleport'} onClick={() => setTab('teleport')}>
            🧭 Teleport
          </button>
          <button type="button" className="auth-tab" aria-selected={tab === 'players'} onClick={() => setTab('players')}>
            👥 Players ({players.length})
          </button>
          <button type="button" className="auth-tab" aria-selected={tab === 'gift'} onClick={() => setTab('gift')}>
            🎁 Gift Ritmon
          </button>
          <button type="button" className="auth-tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>
            🗑 Chat Mod
          </button>
        </div>

        {notice && (
          <div className="phase-note" style={{ padding: '0.45rem 0.7rem', color: notice.startsWith('❌') ? '#fda4af' : '#86efac' }}>
            {notice}
          </div>
        )}

        {/* ==================== TAB 1: VISUAL TELEPORT ANYWHERE ==================== */}
        {tab === 'teleport' && (
          <div className="admin-split-grid">
            <div className="admin-list-col">
              {(['Outdoor', 'Caves & Interiors', 'Arenas'] as const).map((grp) => (
                <div key={grp} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <div className="inspector-subhead">{grp}</div>
                  {TELEPORT_MAPS.filter((m) => m.group === grp).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      className={`dm-player-btn ${tpMapKey === m.key ? 'is-selected' : ''}`}
                      onClick={() => {
                        soundFx.playUiConfirm();
                        setTpMapKey(m.key);
                        setTpX(m.x);
                        setTpY(m.y);
                      }}
                    >
                      <strong>{m.label}</strong>
                      <small>
                        {m.key} · ({m.x}, {m.y})
                      </small>
                    </button>
                  ))}
                </div>
              ))}
            </div>

            <div className="admin-detail-col">
              <div className="hud-sub">Tap anywhere on the map preview to choose exact landing tile, then Teleport!</div>
              <div className="map-real-frame" style={{ blockSize: 'min(36dvh, 290px)', minBlockSize: '170px' }}>
                {tpPreview ? (
                  <div
                    className="map-real-stage"
                    style={{ aspectRatio: `${tpPreview.width} / ${tpPreview.height}`, cursor: 'crosshair' }}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                      setTpX(Math.max(1, Math.min(tpPreview.width - 2, Math.floor(rx * tpPreview.width))));
                      setTpY(Math.max(1, Math.min(tpPreview.height - 2, Math.floor(ry * tpPreview.height))));
                    }}
                  >
                    <img src={tpPreview.dataUrl} alt={tpMapKey} className="map-real-img" draggable={false} />
                    <div
                      className="map-player-blip"
                      style={{
                        left: `${((tpX + 0.5) / Math.max(1, tpPreview.width)) * 100}%`,
                        top: `${((tpY + 0.5) / Math.max(1, tpPreview.height)) * 100}%`,
                      }}
                    />
                  </div>
                ) : (
                  <div className="phase-note" style={{ margin: 'auto' }}>Loading map preview...</div>
                )}
              </div>

              <div className="name-input-row" style={{ flexWrap: 'wrap' }}>
                <label className="hud-sub" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  Tile X:
                  <input
                    type="number"
                    className="name-input"
                    style={{ inlineSize: '74px' }}
                    value={tpX}
                    onChange={(e) => setTpX(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <label className="hud-sub" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  Tile Y:
                  <input
                    type="number"
                    className="name-input"
                    style={{ inlineSize: '74px' }}
                    value={tpY}
                    onChange={(e) => setTpY(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--accept"
                  style={{ marginInlineStart: 'auto' }}
                  onClick={() => {
                    soundFx.playSummon();
                    onTeleport(tpMapKey, tpX, tpY, 'down');
                    onClose();
                  }}
                >
                  ⚡ Teleport to {tpMapKey} ({tpX}, {tpY})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: PLAYERS — LEVELS, BAN & TIMEOUT ==================== */}
        {tab === 'players' && (
          <div className="admin-split-grid">
            <div className="admin-list-col">
              <input
                type="search"
                className="name-input"
                placeholder="Search player or @username..."
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
              />
              {filteredPlayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`dm-player-btn ${selectedPlayer?.id === p.id ? 'is-selected' : ''}`}
                  onClick={() => setSelectedUserId(p.id)}
                >
                  <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <span className={`chat-dot ${p.online ? 'chat-dot--live' : ''}`} />
                    {p.displayName} {p.isAdmin ? '🛡' : ''}
                    {p.banned && <span className="type-chip" style={{ color: '#fda4af' }}>BANNED</span>}
                    {p.timeoutRemainingMins > 0 && (
                      <span className="type-chip" style={{ color: '#fde047' }}>⏳ {p.timeoutRemainingMins}m</span>
                    )}
                  </strong>
                  <small>
                    @{p.username} · LV.{p.level} · {p.ritmonCount} Ritmons · {p.currentMap}
                  </small>
                </button>
              ))}
            </div>

            <div className="admin-detail-col">
              {selectedPlayer ? (
                <>
                  <div className="dm-thread-head">
                    <strong>
                      {selectedPlayer.displayName} (@{selectedPlayer.username}) · {selectedPlayer.playerCode}
                    </strong>
                    <span className="level-badge">LV.{selectedPlayer.level}</span>
                  </div>

                  {/* Level Up / Level Down & Coins Editor */}
                  <div className="admin-box">
                    <div className="inspector-subhead">📈 Change Player &amp; Ritmon Levels (Up or Down)</div>
                    <div className="admin-inline-grid">
                      <label className="hud-sub">
                        Trainer Level (1–100)
                        <input
                          type="number"
                          min={1}
                          max={100}
                          className="name-input"
                          value={playerLvInput}
                          onChange={(e) => setPlayerLvInput(e.target.value)}
                        />
                      </label>
                      <label className="hud-sub">
                        Coins
                        <input
                          type="number"
                          min={0}
                          className="name-input"
                          value={coinsInput}
                          onChange={(e) => setCoinsInput(e.target.value)}
                        />
                      </label>
                      <label className="hud-sub">
                        Set ALL Ritmons Lv (optional)
                        <input
                          type="number"
                          min={1}
                          max={100}
                          placeholder="e.g. 50"
                          className="name-input"
                          value={allRitmonLvInput}
                          onChange={(e) => setAllRitmonLvInput(e.target.value)}
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      className="rpg-btn rpg-btn--gold"
                      disabled={busy}
                      onClick={() =>
                        void adminPost(
                          `/api/admin/player/${encodeURIComponent(selectedPlayer.id)}/level`,
                          {
                            playerLevel: playerLvInput,
                            coins: coinsInput,
                            allRitmonsLevel: allRitmonLvInput || undefined,
                          },
                          `Updated levels/coins for ${selectedPlayer.displayName}!`
                        )
                      }
                    >
                      ✔ Apply Levels &amp; Coins
                    </button>

                    {selectedPlayer.ritmons.length > 0 && (
                      <div className="name-input-row" style={{ marginTop: '0.45rem', flexWrap: 'wrap' }}>
                        <select
                          className="name-input"
                          style={{ flex: 1 }}
                          value={singleInstId}
                          onChange={(e) => {
                            setSingleInstId(e.target.value);
                            const found = selectedPlayer.ritmons.find((r) => r.instanceId === e.target.value);
                            if (found) setSingleInstLv(String(found.level));
                          }}
                        >
                          {selectedPlayer.ritmons.map((r) => (
                            <option key={r.instanceId} value={r.instanceId}>
                              {spMap.get(r.speciesId)?.name ?? r.speciesId} (LV.{r.level})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          className="name-input"
                          style={{ inlineSize: '72px' }}
                          value={singleInstLv}
                          onChange={(e) => setSingleInstLv(e.target.value)}
                        />
                        <button
                          type="button"
                          className="rpg-btn"
                          disabled={busy || !singleInstId}
                          onClick={() =>
                            void adminPost(
                              `/api/admin/player/${encodeURIComponent(selectedPlayer.id)}/level`,
                              { instanceId: singleInstId, ritmonLevel: singleInstLv },
                              `Set Ritmon to LV.${singleInstLv}!`
                            )
                          }
                        >
                          Set 1 Ritmon Lv
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Moderation: Timeout & Ban */}
                  {!selectedPlayer.isAdmin && (
                    <div className="admin-box">
                      <div className="inspector-subhead">🔨 Moderation (Timeout &amp; Ban)</div>
                      <input
                        type="text"
                        className="name-input"
                        placeholder="Optional reason (e.g. Spam / Cheating)..."
                        value={modReason}
                        onChange={(e) => setModReason(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {[5, 15, 60, 1440].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            className="rpg-btn"
                            disabled={busy}
                            onClick={() =>
                              void adminPost(
                                `/api/admin/player/${encodeURIComponent(selectedPlayer.id)}/timeout`,
                                { minutes: mins, reason: modReason },
                                `Timed out ${selectedPlayer.displayName} for ${mins >= 60 ? `${mins / 60}h` : `${mins}m`}!`
                              )
                            }
                          >
                            ⏳ {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                          </button>
                        ))}
                        {selectedPlayer.timeoutRemainingMins > 0 && (
                          <button
                            type="button"
                            className="rpg-btn rpg-btn--gold"
                            disabled={busy}
                            onClick={() =>
                              void adminPost(
                                `/api/admin/player/${encodeURIComponent(selectedPlayer.id)}/timeout`,
                                { minutes: 0 },
                                `Cleared timeout for ${selectedPlayer.displayName}!`
                              )
                            }
                          >
                            ✔ Clear Timeout
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.35rem' }}>
                        <button
                          type="button"
                          className={`rpg-btn ${selectedPlayer.banned ? 'rpg-btn--gold' : 'rpg-btn--danger'}`}
                          disabled={busy}
                          onClick={() =>
                            void adminPost(
                              `/api/admin/player/${encodeURIComponent(selectedPlayer.id)}/ban`,
                              { banned: !selectedPlayer.banned, reason: modReason },
                              selectedPlayer.banned
                                ? `Unbanned ${selectedPlayer.displayName}!`
                                : `Banned & kicked ${selectedPlayer.displayName}!`
                            )
                          }
                        >
                          {selectedPlayer.banned ? '✔ Unban Account' : '🚫 Ban Account'}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="phase-note">Select a player on the left.</div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 3: GIFT ANY RITMON TO ANY PLAYER ==================== */}
        {tab === 'gift' && (
          <div className="admin-split-grid">
            <div className="admin-list-col">
              <div className="inspector-subhead">1. Select Recipient</div>
              {players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`dm-player-btn ${selectedPlayer?.id === p.id ? 'is-selected' : ''}`}
                  onClick={() => setSelectedUserId(p.id)}
                >
                  <strong>{p.displayName}</strong>
                  <small>
                    @{p.username} · {p.playerCode}
                  </small>
                </button>
              ))}
            </div>

            <div className="admin-detail-col">
              <div className="inspector-subhead">
                2. Pick Ritmon &amp; Level for {selectedPlayer?.displayName ?? '...'}
              </div>
              <div className="name-input-row">
                <input
                  type="search"
                  className="name-input"
                  placeholder="Search Ritmon (70 total)..."
                  value={giftSpeciesSearch}
                  onChange={(e) => setGiftSpeciesSearch(e.target.value)}
                />
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="name-input"
                  style={{ inlineSize: '82px' }}
                  value={giftLevel}
                  onChange={(e) => setGiftLevel(e.target.value)}
                  title="Gift Level (1-100)"
                />
                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--accept"
                  disabled={busy || !selectedPlayer || !giftSpeciesId}
                  onClick={() =>
                    selectedPlayer &&
                    void adminPost(
                      `/api/admin/player/${encodeURIComponent(selectedPlayer.id)}/gift-ritmon`,
                      { speciesId: giftSpeciesId, level: Number(giftLevel) || 15 },
                      `Gifted Lv.${giftLevel} ${spMap.get(giftSpeciesId)?.name ?? giftSpeciesId} to ${selectedPlayer.displayName}!`
                    )
                  }
                >
                  🎁 Send Gift
                </button>
              </div>

              <div className="profile-avatar-grid">
                {filteredRitmons.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className={`profile-avatar-tile ${giftSpeciesId === sp.id ? 'is-selected' : ''}`}
                    onClick={() => {
                      soundFx.playUiConfirm();
                      setGiftSpeciesId(sp.id);
                    }}
                  >
                    <img
                      src={`/${sp.battleSprite.replace(/^public\//, '')}`}
                      alt={sp.name}
                      width={46}
                      height={46}
                      className="pixel-art"
                    />
                    <small>{sp.name}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: DELETE GLOBAL & SERVER CHAT MESSAGES ==================== */}
        {tab === 'chat' && (
          <div className="admin-split-grid">
            <div className="admin-list-col">
              <div className="inspector-subhead">🌍 Global Chat ({globalMsgs.length})</div>
              {globalMsgs.slice().reverse().map((m) => (
                <div key={m.id} className="shop-row" style={{ justifyContent: 'space-between', padding: '0.45rem 0.6rem' }}>
                  <div className="shop-info">
                    <strong style={{ fontSize: '0.78rem' }}>{m.senderName}</strong>
                    <small>{m.body}</small>
                  </div>
                  <button
                    type="button"
                    className="rpg-btn rpg-btn--danger"
                    style={{ padding: '0.2rem 0.45rem', fontSize: '0.7rem' }}
                    onClick={() => {
                      onDeleteChat('global', m.id);
                      setGlobalMsgs((prev) => prev.filter((x) => x.id !== m.id));
                    }}
                  >
                    🗑
                  </button>
                </div>
              ))}
            </div>

            <div className="admin-list-col">
              <div className="inspector-subhead">🖥 Server Chat ({serverMsgs.length})</div>
              {serverMsgs.length === 0 ? (
                <div className="phase-note">No active Server Chat messages.</div>
              ) : (
                serverMsgs.slice().reverse().map((m) => (
                  <div key={m.id} className="shop-row" style={{ justifyContent: 'space-between', padding: '0.45rem 0.6rem' }}>
                    <div className="shop-info">
                      <strong style={{ fontSize: '0.78rem' }}>{m.senderName}</strong>
                      <small>{m.body}</small>
                    </div>
                    <button
                      type="button"
                      className="rpg-btn rpg-btn--danger"
                      style={{ padding: '0.2rem 0.45rem', fontSize: '0.7rem' }}
                      onClick={() => {
                        onDeleteChat('server', m.id);
                        setServerMsgs((prev) => prev.filter((x) => x.id !== m.id));
                      }}
                    >
                      🗑
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
