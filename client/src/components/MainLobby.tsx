import { useMemo } from 'react';
import type { AppScreen, AuthUser, CharacterOutfit, PlayerSave, RitmonSpecies } from '../types/game';
import { MapStagePreview } from './MapStagePreview';

interface MainLobbyProps {
  user: AuthUser;
  save: PlayerSave;
  currentOutfit: CharacterOutfit;
  ritmons: RitmonSpecies[];
  onNavigate: (screen: AppScreen) => void;
  onOpenProfile?: () => void;
  onOpenAdmin?: () => void;
  onTestSheruArena?: () => void;
  unreadDmCount?: number;
  onLogout: () => void;
  onPlay: () => void;
}

export function MainLobby({
  user,
  save,
  currentOutfit,
  ritmons,
  onNavigate,
  onOpenProfile,
  onOpenAdmin,
  onTestSheruArena,
  unreadDmCount = 0,
  onLogout,
  onPlay,
}: MainLobbyProps) {
  const speciesMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);

  const activeSlots = [0, 1, 2].map((slotIdx) => {
    const instId = save.activeTeamIds[slotIdx];
    const owned = save.collection.find((c) => c.instanceId === instId);
    const species = owned ? speciesMap.get(owned.speciesId) : undefined;
    return { slotIdx, owned, species };
  });

  const leadPartner = activeSlots[0]?.species;

  return (
    <div className="stumble-lobby">
      {/* FULL-SCREEN Live Green Valley Map Stage — Drag anywhere to spin Hero 360° */}
      <MapStagePreview outfit={currentOutfit} partnerRitmon={leadPartner} fullscreen />

      {/* Floating Stumble-Style Arcade UI Layer */}
      <div className="stumble-ui-layer">
        {/* Top Bar */}
        <header className="stumble-top">
          <button
            type="button"
            className="stumble-profile-pill"
            onClick={onOpenProfile}
            title="Edit Profile Picture & Name"
            style={{ cursor: 'pointer', textAlign: 'start', color: 'inherit' }}
          >
            <img
              src={save.profileAvatar || currentOutfit.portrait}
              alt={save.displayName}
              width={48}
              height={48}
              className="pixel-art profile-avatar"
            />
            <div className="profile-meta">
              <div className="profile-name-row">
                <span className="profile-name">{save.displayName}</span>
                <span className="level-badge">LV.{save.level}</span>
              </div>
              <span className="player-code">
                @{user.username} · {save.playerCode} · XP {save.xp}
              </span>
            </div>
          </button>

          <div className="stumble-brand-center">
            <h1 className="brand-title stumble-logo">RITMON</h1>
            <span className="stage-region-pill">{save.regionName}</span>
          </div>

          <div className="stumble-top-right">
            <div className="stumble-currency-pill">
              <img src="/sprites/icons/coin.png" alt="Coins" width={24} height={24} className="pixel-art" />
              <span>{save.coins}</span>
            </div>
            {onOpenAdmin && (
              <button
                type="button"
                className="stumble-icon-btn"
                style={{ borderColor: '#facc15', color: '#fde047' }}
                onClick={onOpenAdmin}
              >
                🛡 Admin
              </button>
            )}
            <button type="button" className="stumble-icon-btn" onClick={() => onNavigate('settings')}>
              ⚙ Settings
            </button>
            <button type="button" className="stumble-icon-btn stumble-icon-btn--red" onClick={onLogout}>
              Logout
            </button>
          </div>
        </header>

        {/* Middle Floating Left & Right Stumble Docks (Center stays 100% open & draggable!) */}
        <div className="stumble-middle">
          <nav className="stumble-dock stumble-dock--left" aria-label="Primary lobby pages">
            <button
              type="button"
              className="stumble-tile-btn stumble-tile-btn--cyan"
              onClick={() => onNavigate('characters')}
            >
              <img src={currentOutfit.portrait} alt="" width={42} height={42} className="pixel-art" />
              <span>CHARACTERS</span>
            </button>

            <button
              type="button"
              className="stumble-tile-btn stumble-tile-btn--green"
              onClick={() => onNavigate('ritmons')}
            >
              <img
                src={
                  leadPartner
                    ? `/${leadPartner.overworldSprite.replace(/^public\//, '')}`
                    : '/sprites/icons/rit_orb.png'
                }
                alt=""
                width={42}
                height={42}
                className="pixel-art"
              />
              <span>RITMONS ({save.collection.length})</span>
            </button>

            <button
              type="button"
              className="stumble-tile-btn stumble-tile-btn--purple chat-hud-btn"
              onClick={() => onNavigate('friends')}
            >
              <span className="stumble-tile-glyph" aria-hidden="true">👥</span>
              <span>FRIENDS &amp; DM</span>
              {unreadDmCount > 0 && <span className="chat-unread-badge">{unreadDmCount}</span>}
            </button>
          </nav>

          <div className="stumble-dock stumble-dock--right">
            <button
              type="button"
              className="stumble-tile-btn stumble-tile-btn--orange"
              onClick={() => onNavigate('battle_rooms')}
            >
              <span className="stumble-tile-glyph" aria-hidden="true">⚔</span>
              <span>BATTLE ROOMS</span>
              <small>1v1 · 2v2 · 4v4 · 20P</small>
            </button>

            {onTestSheruArena && (
              <button
                type="button"
                className="stumble-tile-btn stumble-tile-btn--cyan"
                onClick={onTestSheruArena}
                title="Test Ritmon_01 Sheru HD Prototype in Real-Time Grass Arena"
              >
                <img
                  src="/ritmons/Ritmon_01/reference.png"
                  alt="Sheru"
                  width={42}
                  height={42}
                  style={{ objectFit: 'contain' }}
                />
                <span>SHERU ARENA</span>
                <small>Real-Time HD Demo</small>
              </button>
            )}

            <div className="stumble-team-card">
              <div className="stumble-team-head">
                <span>ACTIVE TEAM</span>
                <strong>{save.activeTeamIds.length}/3</strong>
              </div>
              <div className="stumble-team-row">
                {activeSlots.map(({ slotIdx, owned, species }) => (
                  <button
                    key={slotIdx}
                    type="button"
                    className={`stumble-mini-slot ${owned ? 'stumble-mini-slot--filled' : ''}`}
                    onClick={() => onNavigate('ritmons')}
                    title={species ? `${species.name} Lv.${owned?.level}` : 'Empty Team Slot'}
                  >
                    {owned && species ? (
                      <>
                        <img
                          src={`/${species.overworldSprite.replace(/^public\//, '')}`}
                          alt={species.name}
                          width={34}
                          height={34}
                          className="pixel-art"
                        />
                        <small>Lv.{owned.level}</small>
                      </>
                    ) : (
                      <small style={{ color: 'var(--text-muted)' }}>—</small>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Floating Footer with Massive Stumble PLAY Button */}
        <footer className="stumble-bottom" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="stumble-play-btn" onClick={onPlay}>
            PLAY ▶
          </button>
        </footer>
      </div>
    </div>
  );
}
