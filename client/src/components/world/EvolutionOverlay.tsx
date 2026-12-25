import { useEffect, useState } from 'react';
import type { PendingEvolution, RitmonSpecies } from '../../types/game';
import { calcStatsForLevel } from '../../game/battle/ritmonMath';
import { soundFx } from '../../game/audio/soundFx';

interface EvolutionOverlayProps {
  evolution: PendingEvolution;
  fromSpecies: RitmonSpecies;
  toSpecies: RitmonSpecies;
  onContinue: () => void;
}

export function EvolutionOverlay({
  evolution,
  fromSpecies,
  toSpecies,
  onContinue,
}: EvolutionOverlayProps) {
  const [stage, setStage] = useState<'intro' | 'morph' | 'burst' | 'done'>('intro');
  const [showTo, setShowTo] = useState(false);

  useEffect(() => {
    soundFx.playSummon();
    const t1 = window.setTimeout(() => setStage('morph'), 950);
    const t2 = window.setTimeout(() => {
      setStage('burst');
      setShowTo(true);
      soundFx.playVictory();
    }, 3050);
    const t3 = window.setTimeout(() => setStage('done'), 3600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [evolution.instanceId]);

  // Rapidly alternate Base <-> Upgraded silhouettes during the morph climax!
  useEffect(() => {
    if (stage !== 'morph') return;
    let step = 0;
    const iv = window.setInterval(() => {
      step++;
      setShowTo(step % 2 === 1);
      if (step % 3 === 0) soundFx.playUiConfirm();
    }, 170);
    return () => window.clearInterval(iv);
  }, [stage]);

  const beforeStats = calcStatsForLevel(fromSpecies, Math.max(1, evolution.newLevel - 1), false);
  const afterStats = calcStatsForLevel(toSpecies, evolution.newLevel, true);
  const activeSprite = showTo ? toSpecies.battleSprite : fromSpecies.battleSprite;

  return (
    <div className="evo-fullscreen" role="dialog" aria-modal="true" aria-label="Level 50 Ritmon Evolution">
      <div className={`evo-stage-card evo-stage-card--${stage}`}>
        <div className="evo-cosmic-rings" aria-hidden="true">
          <div className="evo-ring evo-ring--outer" />
          <div className="evo-ring evo-ring--inner" />
        </div>

        {stage === 'burst' && <div className="evo-white-burst" aria-hidden="true" />}

        <span className="panel-badge" style={{ color: '#fde047', borderColor: '#facc15' }}>
          ★ LEVEL {evolution.newLevel} APEX EVOLUTION ★
        </span>

        <div className="evo-sprite-arena">
          <img
            src={`/${activeSprite.replace(/^public\//, '')}`}
            alt={showTo ? evolution.toName : evolution.fromName}
            width={stage === 'done' ? 168 : 146}
            height={stage === 'done' ? 168 : 146}
            className={`pixel-art evo-sprite ${
              stage === 'morph'
                ? 'evo-sprite--morph'
                : stage === 'done'
                  ? 'evo-sprite--revealed battle-mon-upgraded'
                  : 'evo-sprite--intro'
            }`}
          />
        </div>

        <h2 className="rpg-pixel-font evo-headline">
          {stage === 'intro' && `What?! ${evolution.fromName.toUpperCase()} is evolving!`}
          {stage === 'morph' && `Awakening Level 50 Apex Power...`}
          {stage === 'burst' && `★ TRANSFORMATION COMPLETE! ★`}
          {stage === 'done' && `${evolution.fromName} evolved into ★ ${evolution.toName}!`}
        </h2>

        {stage === 'done' && (
          <>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              {toSpecies.types.map((t) => (
                <span key={t} className="type-chip">
                  {t}
                </span>
              ))}
              {toSpecies.title && <span className="type-chip" style={{ color: '#fde047' }}>{toSpecies.title}</span>}
            </div>

            <div className="evo-stats-grid">
              {(
                [
                  ['HP', beforeStats.maxHp, afterStats.maxHp],
                  ['ATK', beforeStats.atk, afterStats.atk],
                  ['DEF', beforeStats.def, afterStats.def],
                  ['SPA', beforeStats.spa, afterStats.spa],
                  ['SPD', beforeStats.spd, afterStats.spd],
                  ['SPE', beforeStats.spe, afterStats.spe],
                ] as const
              ).map(([label, oldVal, newVal]) => (
                <div key={label} className="evo-stat-pill">
                  <span className="evo-stat-key">{label}</span>
                  <span className="evo-stat-old">{oldVal}</span>
                  <span>→</span>
                  <strong className="evo-stat-new">{newVal}</strong>
                  {newVal > oldVal && <span className="evo-stat-delta">+{newVal - oldVal}</span>}
                </div>
              ))}
            </div>

            <button
              type="button"
              className="stumble-play-btn"
              style={{ marginTop: '0.4rem' }}
              onClick={() => {
                soundFx.playUiConfirm();
                onContinue();
              }}
            >
              Awesome! Continue Adventure ▶
            </button>
          </>
        )}
      </div>
    </div>
  );
}
