import { useEffect, useState } from 'react';
import { apiUrl } from '../../config/api';
import { soundFx } from '../../game/audio/soundFx';

interface InvitablePlayer {
  id: string;
  displayName: string;
  username: string;
  playerCode: string;
  level: number;
  online?: boolean;
  isFriend?: boolean;
}

interface InvitePlayersModalProps {
  token: string | null;
  areaName: string;
  onInvite: (targetUserId: string, displayName: string) => void;
  onClose: () => void;
}

export function InvitePlayersModal({ token, areaName, onInvite, onClose }: InvitePlayersModalProps) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState<InvitablePlayer[]>([]);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!token) return;
    let alive = true;
    Promise.all([
      fetch(apiUrl('/api/friends'), { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : { friends: [] }))
        .catch(() => ({ friends: [] })),
      fetch(apiUrl(`/api/players/search?q=${encodeURIComponent(query.trim())}`), {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : { players: [] }))
        .catch(() => ({ players: [] })),
    ]).then(([fData, pData]) => {
      if (!alive) return;
      const map = new Map<string, InvitablePlayer>();
      for (const f of (fData.friends ?? []) as {
        userId: string;
        displayName: string;
        username: string;
        playerCode: string;
        level: number;
        online?: boolean;
      }[]) {
        map.set(f.userId, {
          id: f.userId,
          displayName: f.displayName,
          username: f.username,
          playerCode: f.playerCode,
          level: f.level,
          online: f.online,
          isFriend: true,
        });
      }
      for (const p of (pData.players ?? []) as InvitablePlayer[]) {
        if (!map.has(p.id)) map.set(p.id, p);
      }
      const sorted = Array.from(map.values()).sort((a, b) => Number(Boolean(b.online)) - Number(Boolean(a.online)));
      setList(sorted);
    });
    return () => {
      alive = false;
    };
  }, [query, token]);

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Invite Players to Current Map">
      <section className="overlay-card">
        <div className="overlay-head">
          <div>
            <h2 className="dialog-title">📨 INVITE TO {areaName.toUpperCase()}</h2>
            <p className="hud-sub" style={{ margin: '0.2rem 0 0' }}>
              Invited players will spawn right next to you on this map when they click Join!
            </p>
          </div>
          <button type="button" className="rpg-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        <input
          type="search"
          className="name-input"
          placeholder="Search friend or player ID..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className="shop-list" style={{ maxBlockSize: '340px', overflowY: 'auto' }}>
          {list.length === 0 ? (
            <div className="phase-note" style={{ textAlign: 'center' }}>
              No other players found.
            </div>
          ) : (
            list.map((p) => {
              const sent = Boolean(invitedIds[p.id]);
              return (
                <div key={p.id} className="shop-row" style={{ justifyContent: 'space-between' }}>
                  <div className="shop-info">
                    <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span className={`chat-dot ${p.online ? 'chat-dot--live' : ''}`} />
                      {p.displayName} {p.isFriend && <span className="type-chip">FRIEND</span>}
                    </strong>
                    <small>
                      {p.playerCode} · LV.{p.level} · {p.online ? 'Online' : 'Offline'}
                    </small>
                  </div>
                  <button
                    type="button"
                    className={`rpg-btn ${sent ? '' : 'rpg-btn--gold'}`}
                    disabled={sent}
                    onClick={() => {
                      soundFx.playUiConfirm();
                      setInvitedIds((prev) => ({ ...prev, [p.id]: true }));
                      onInvite(p.id, p.displayName);
                    }}
                  >
                    {sent ? '✔ Invited' : '📨 Invite'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
