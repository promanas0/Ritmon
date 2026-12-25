import { useMemo, useState } from 'react';
import type { AuthUser, CharacterOutfit, PlayerSave, RitmonSpecies } from '../../types/game';
import { soundFx } from '../../game/audio/soundFx';

interface ProfileModalProps {
  user: AuthUser;
  save: PlayerSave;
  outfits: CharacterOutfit[];
  currentOutfit: CharacterOutfit;
  ritmons: RitmonSpecies[];
  onChangeName: (name: string) => void;
  onChangeAvatar: (avatarUrl: string) => void;
  onClose: () => void;
}

export function ProfileModal({
  user,
  save,
  outfits,
  currentOutfit,
  ritmons,
  onChangeName,
  onChangeAvatar,
  onClose,
}: ProfileModalProps) {
  const [nameDraft, setNameDraft] = useState(save.displayName);
  const [avatarTab, setAvatarTab] = useState<'characters' | 'ritmons'>('characters');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const activeAvatar = save.profileAvatar || currentOutfit.portrait;

  // Unique Ritmon species actually owned by this player!
  const ownedRitmonSpecies = useMemo(() => {
    const seen = new Set<string>();
    const spMap = new Map(ritmons.map((r) => [r.id, r]));
    const list: RitmonSpecies[] = [];
    for (const c of save.collection) {
      if (seen.has(c.speciesId)) continue;
      const sp = spMap.get(c.speciesId);
      if (sp) {
        seen.add(c.speciesId);
        list.push(sp);
      }
    }
    return list;
  }, [ritmons, save.collection]);

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Edit Player Profile">
      <section className="overlay-card overlay-card--wide profile-modal-card">
        <div className="overlay-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <img
              src={activeAvatar}
              alt={save.displayName}
              width={52}
              height={52}
              className="pixel-art profile-avatar"
            />
            <div>
              <h2 className="dialog-title" style={{ margin: 0 }}>
                {save.displayName} <span className="level-badge">LV.{save.level}</span>
              </h2>
              <p className="hud-sub" style={{ margin: '0.18rem 0 0' }}>
                🔒 Username: <strong>@{user.username}</strong> (Locked) · ID: <strong>{save.playerCode}</strong>
              </p>
            </div>
          </div>
          <button type="button" className="rpg-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        {/* Display Name Edit (Username stays permanently locked!) */}
        <form
          className="name-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            soundFx.playUiConfirm();
            onChangeName(nameDraft);
            setSavedMsg('Display name updated!');
            window.setTimeout(() => setSavedMsg(null), 1800);
          }}
        >
          <input
            type="text"
            className="name-input"
            maxLength={18}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Enter display name..."
          />
          <button type="submit" className="rpg-btn rpg-btn--gold">
            Save Name
          </button>
        </form>

        {savedMsg && (
          <div className="phase-note" style={{ color: '#86efac', padding: '0.4rem 0.65rem' }}>
            ✔ {savedMsg}
          </div>
        )}

        {/* Avatar Picker Tabs: Characters vs Owned Ritmons */}
        <div className="auth-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', maxInlineSize: '340px' }}>
          <button
            type="button"
            className="auth-tab"
            aria-selected={avatarTab === 'characters'}
            onClick={() => setAvatarTab('characters')}
          >
            🧑 Characters ({outfits.length})
          </button>
          <button
            type="button"
            className="auth-tab"
            aria-selected={avatarTab === 'ritmons'}
            onClick={() => setAvatarTab('ritmons')}
          >
            🐾 My Ritmons ({ownedRitmonSpecies.length})
          </button>
        </div>

        <div className="profile-avatar-grid">
          {avatarTab === 'characters' ? (
            outfits.map((o) => {
              const selected = activeAvatar === o.portrait;
              return (
                <button
                  key={o.id}
                  type="button"
                  className={`profile-avatar-tile ${selected ? 'is-selected' : ''}`}
                  onClick={() => {
                    soundFx.playUiConfirm();
                    onChangeAvatar(o.portrait);
                    setSavedMsg(`Profile picture changed to ${o.name}!`);
                  }}
                >
                  <img src={o.portrait} alt={o.name} width={54} height={54} className="pixel-art" />
                  <small>{o.name}</small>
                </button>
              );
            })
          ) : ownedRitmonSpecies.length === 0 ? (
            <div className="phase-note" style={{ gridColumn: '1 / -1', textAlign: 'center' }}>
              You haven&apos;t recruited any Ritmons yet! Pick your starter in the Lab first.
            </div>
          ) : (
            ownedRitmonSpecies.map((sp) => {
              const url = `/${sp.battleSprite.replace(/^public\//, '')}`;
              const selected = activeAvatar === url;
              return (
                <button
                  key={sp.id}
                  type="button"
                  className={`profile-avatar-tile ${selected ? 'is-selected' : ''}`}
                  onClick={() => {
                    soundFx.playUiConfirm();
                    onChangeAvatar(url);
                    setSavedMsg(`Profile picture changed to ${sp.name}!`);
                  }}
                >
                  <img src={url} alt={sp.name} width={54} height={54} className="pixel-art" />
                  <small>{sp.name}</small>
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
