import { useState } from 'react';
import type { CharacterOutfit, PlayerSave, RitmonSpecies } from '../../types/game';
import { MapStagePreview } from '../MapStagePreview';

interface CharactersPageProps {
  save: PlayerSave;
  outfits: CharacterOutfit[];
  currentOutfit: CharacterOutfit;
  partnerRitmon?: RitmonSpecies;
  onSelectOutfit: (id: string) => void;
  onChangeName: (name: string) => void;
  onBack: () => void;
}

export function CharactersPage({
  save,
  outfits,
  currentOutfit,
  partnerRitmon,
  onSelectOutfit,
  onChangeName,
  onBack,
}: CharactersPageProps) {
  const [nameDraft, setNameDraft] = useState(save.displayName);
  const [savedNotice, setSavedNotice] = useState(false);

  return (
    <div className="subpage-shell">
      <header className="subpage-header">
        <button type="button" className="rpg-btn rpg-btn--gold" onClick={onBack}>
          ← Back to Lobby
        </button>
        <h1 className="subpage-title">Character Wardrobe &amp; Customization</h1>
        <span className="player-code">ID: {save.playerCode}</span>
      </header>

      <main className="subpage-grid subpage-grid--2col">
        {/* Left: Live rotatable map stage + display name */}
        <section className="lobby-panel stage-panel">
          <h2 className="panel-heading" style={{ inlineSize: '100%' }}>
            Live Preview <span className="panel-badge">DRAG TO ROTATE</span>
          </h2>

          <MapStagePreview outfit={currentOutfit} partnerRitmon={partnerRitmon} compact />

          <div style={{ inlineSize: '100%', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <strong style={{ color: currentOutfit.accentHex, fontSize: '1rem' }}>{currentOutfit.name}</strong>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>{currentOutfit.tagline}</p>

            <form
              className="name-input-row"
              onSubmit={(e) => {
                e.preventDefault();
                onChangeName(nameDraft);
                setSavedNotice(true);
                window.setTimeout(() => setSavedNotice(false), 1800);
              }}
            >
              <label htmlFor="char-display-name" style={{ position: 'absolute', left: '-9999px' }}>
                Adventurer Name
              </label>
              <input
                id="char-display-name"
                type="text"
                className="name-input"
                maxLength={18}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Adventurer name"
              />
              <button type="submit" className="rpg-btn rpg-btn--gold">
                {savedNotice ? 'Saved!' : 'Save Name'}
              </button>
            </form>
          </div>
        </section>

        {/* Right: Character Outfit Roster */}
        <section className="lobby-panel">
          <h2 className="panel-heading">
            Select Character Outfit <span className="panel-badge">{outfits.length} AVAILABLE</span>
          </h2>

          <div className="character-roster-grid">
            {outfits.map((outfit) => {
              const selected = save.outfitId === outfit.id;
              return (
                <button
                  key={outfit.id}
                  type="button"
                  className={`character-card ${selected ? 'character-card--selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => onSelectOutfit(outfit.id)}
                >
                  <img
                    src={outfit.fullArt}
                    alt={outfit.name}
                    width={104}
                    height={104}
                    className="pixel-art"
                  />
                  <strong style={{ color: outfit.accentHex }}>{outfit.name}</strong>
                  <span className="character-card-desc">{outfit.tagline}</span>
                  <span className={`equip-pill ${selected ? 'equip-pill--active' : ''}`}>
                    {selected ? '★ EQUIPPED' : 'SELECT OUTFIT'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
