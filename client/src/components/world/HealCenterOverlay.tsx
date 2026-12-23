import { useMemo, useState } from 'react';
import type { PlayerSave, RitmonSpecies } from '../../types/game';
import { soundFx } from '../../game/audio/soundFx';

interface HealCenterOverlayProps {
  save: PlayerSave;
  ritmons: RitmonSpecies[];
  nurseTitle: string;
  onHealAll: () => void;
  onClose: () => void;
}

export function HealCenterOverlay({ save, ritmons, nurseTitle, onHealAll, onClose }: HealCenterOverlayProps) {
  const [healing, setHealing] = useState(false);
  const [healed, setHealed] = useState(false);
  const spMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);

  const handleHeal = () => {
    setHealing(true);
    soundFx.playHeal();
    window.setTimeout(() => {
      onHealAll();
      setHealing(false);
      setHealed(true);
    }, 850);
  };

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Ritmon Healing Centre">
      <section className="overlay-card">
        <div className="overlay-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <img src="/sprites/icons/heal_heart.png" alt="" width={38} height={38} className="pixel-art" />
            <div>
              <h2 className="dialog-title">{nurseTitle}</h2>
              <p className="hud-sub" style={{ margin: '0.2rem 0 0' }}>
                {healing
                  ? 'Restoring your Ritmons to 100% HP...'
                  : healed
                    ? 'All your Ritmons are fully healed and ready to battle!'
                    : 'Hand over your Ritmons and I will heal every single one for free!'}
              </p>
            </div>
          </div>
          <button type="button" className="rpg-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="shop-list">
          {save.collection.length === 0 ? (
            <div className="phase-note">You don&apos;t have any Ritmons yet! Visit the Research Lab first.</div>
          ) : (
            save.collection.map((inst) => {
              const sp = spMap.get(inst.speciesId);
              const pct = Math.round((inst.currentHp / Math.max(1, inst.maxHp)) * 100);
              return (
                <div key={inst.instanceId} className={`shop-row ${healing ? 'heal-pulse' : ''}`}>
                  {sp && (
                    <img
                      src={`/${sp.overworldSprite.replace(/^public\//, '')}`}
                      alt={sp.name}
                      width={36}
                      height={36}
                      className="pixel-art"
                    />
                  )}
                  <div className="shop-info">
                    <strong>
                      {sp?.name ?? inst.speciesId} · Lv.{inst.level}
                    </strong>
                    <div className="hp-bar-track">
                      <div className="hp-bar-fill" style={{ inlineSize: `${pct}%` }} />
                    </div>
                    <span className="hud-sub">
                      HP {inst.currentHp} / {inst.maxHp}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
          <button
            type="button"
            className="play-btn"
            style={{ padding: '0.65rem 1.4rem', fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            disabled={healing || save.collection.length === 0}
            onClick={handleHeal}
          >
            <img src="/sprites/icons/heal_heart.png" alt="" width={22} height={22} className="pixel-art" />
            {healing ? 'Healing...' : healed ? 'Heal Again (FREE)' : 'Hand Over & Heal All (FREE)'}
          </button>
        </div>
      </section>
    </div>
  );
}
