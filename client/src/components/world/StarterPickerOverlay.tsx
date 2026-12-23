import { useMemo } from 'react';
import type { MoveDef, RitmonSpecies } from '../../types/game';

interface StarterPickerOverlayProps {
  ritmons: RitmonSpecies[];
  moves: MoveDef[];
  onPickStarter: (speciesId: string) => void;
}

const STARTER_IDS = ['lilbloom', 'firebud', 'aquapup'];

export function StarterPickerOverlay({ ritmons, moves, onPickStarter }: StarterPickerOverlayProps) {
  const moveMap = useMemo(() => new Map(moves.map((m) => [m.id, m])), [moves]);
  const starters = useMemo(
    () => STARTER_IDS.map((id) => ritmons.find((r) => r.id === id)).filter((x): x is RitmonSpecies => Boolean(x)),
    [ritmons]
  );

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Choose your starter Ritmon">
      <section className="overlay-card overlay-card--wide">
        <div className="overlay-head">
          <div>
            <h2 className="dialog-title">Professor Elmwood · Choose Your First Ritmon!</h2>
            <p className="hud-sub" style={{ margin: '0.25rem 0 0' }}>
              Pick 1 of these 3 starter partners. It will join your team and stand beside you in the Lobby!
            </p>
          </div>
          <span className="level-badge">LV.5 STARTER</span>
        </div>

        <div className="starter-grid">
          {starters.map((sp) => (
            <div key={sp.id} className="starter-card">
              <img
                src={`/${sp.battleSprite.replace(/^public\//, '')}`}
                alt={sp.name}
                width={96}
                height={96}
                className="pixel-art"
              />
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#fde047' }}>{sp.name}</h3>
              <div style={{ display: 'flex', gap: '0.3rem' }}>
                {sp.types.map((t) => (
                  <span key={t} className="type-chip">
                    {t}
                  </span>
                ))}
              </div>
              <div className="hud-sub">
                HP {sp.stats.hp} · ATK {sp.stats.atk} · SPD {sp.stats.spe}
              </div>
              <div className="starter-moves">
                {sp.moves.slice(0, 4).map((mId) => {
                  const mv = moveMap.get(mId);
                  return (
                    <span key={mId} className="starter-move-pill">
                      {mv?.name ?? mId}
                    </span>
                  );
                })}
              </div>
              <button
                type="button"
                className="play-btn"
                style={{ padding: '0.55rem 1.1rem', fontSize: '0.9rem', inlineSize: '100%' }}
                onClick={() => onPickStarter(sp.id)}
              >
                Choose {sp.name}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
